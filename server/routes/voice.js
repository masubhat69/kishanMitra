const router = require('express').Router();
const multer = require('multer');
const auth = require('../middleware/auth');
const User = require('../models/User');
const VoiceCallSession = require('../models/VoiceCallSession');
const groqWhisper = require('../services/groqWhisper');
const ollamaClient = require('../services/ollamaClient');
const elevenLabsTts = require('../services/elevenLabsTts');
const orchestrator = require('../services/voiceOrchestrator');

// In-memory audio upload (max 15 MB) — never persisted to public /uploads
const audioUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ok =
      /^(audio|video\/webm)/i.test(file.mimetype || '') ||
      /\.(webm|m4a|mp4|wav|ogg|mp3)$/i.test(file.originalname || '');
    cb(ok ? null : new Error('Unsupported audio format.'), ok);
  },
});

// Status check (no secrets exposed)
router.get('/health', async (req, res) => {
  const ollama = await ollamaClient.checkOllamaHealth();
  const stt = groqWhisper.getStatus();
  const tts = elevenLabsTts.getTtsStatus();
  res.json({
    ok: true,
    stt: { ok: stt.configured, ...stt },
    llm: ollama,
    tts,
    time: new Date().toISOString(),
  });
});

// Transcribe-only endpoint using Groq Whisper (whisper-large-v3) so farmers can inspect/edit transcript
router.post('/transcribe', auth(), audioUpload.single('audio'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: 'Upload an audio recording first.', code: 'NO_AUDIO' });
    }
    const langParam = req.body?.sttLanguage || req.body?.language || 'ne';
    const sttInfo = await groqWhisper.transcribeWithGroq({
      buffer: req.file.buffer,
      mimeType: req.file.mimetype || 'audio/webm',
      originalName: req.file.originalname || '',
      language: langParam === 'en' ? 'en' : 'ne',
    });
    if (!sttInfo.text) {
      return res.status(400).json({
        message: langParam === 'en' ? 'No speech was detected. Please try again.' : 'आवाज सुनिएन। कृपया फेरि बोल्नुहोस्।',
        code: 'EMPTY_TRANSCRIPT',
      });
    }
    res.json(sttInfo);
  } catch (err) {
    res.status(err.status || 502).json({
      message: err.message || 'Speech transcription failed.',
      code: err.code || 'GROQ_STT_ERROR',
    });
  }
});

// Start a live website voice call (creates session + generates Nepali AI greeting with ElevenLabs TTS)
router.post('/call/start', auth(), async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select('name role district municipality language').lean();
    if (!user) return res.status(404).json({ message: 'User account not found.' });

    const requestedLang = req.body?.language === 'en' ? 'en' : 'ne';
    const result = await orchestrator.startVoiceCall({
      farmerId: req.user.id,
      farmerName: user.name || '',
      language: requestedLang,
      farmerDistrict: user.district,
      farmerMunicipality: user.municipality,
      synthesizeTts: req.body?.synthesizeTts !== false,
    });

    res.json(result);
  } catch (err) {
    res.status(500).json({ message: err.message || 'Could not start voice call.' });
  }
});

// End a live website voice call and record duration
router.post('/sessions/:sessionId/end', auth(), async (req, res) => {
  try {
    const result = await orchestrator.endVoiceCall({
      sessionId: req.params.sessionId,
      farmerId: req.user.id,
      durationSeconds: req.body?.durationSeconds,
    });
    if (!result.ok) {
      return res.status(result.status || 404).json({ message: result.error });
    }
    res.json(result);
  } catch (err) {
    res.status(500).json({ message: err.message || 'Could not end voice call.' });
  }
});

// Create or resume a browser voice session for the authenticated user
router.post('/sessions', auth(), async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select('name role district municipality language').lean();
    if (!user) return res.status(404).json({ message: 'User account not found.' });

    const session = await orchestrator.createOrResumeSession({
      farmerId: req.user.id,
      sessionId: req.body?.sessionId || null,
      language: req.body?.language || user.language || 'ne',
      farmerDistrict: user.district,
      farmerMunicipality: user.municipality,
    });

    res.json({
      sessionId: session.callId,
      state: session.state,
      language: session.language,
      draftListing: session.draftListing,
      pendingAction: session.pendingAction || null,
      confirmationSummary: session.confirmationSummary,
      messages: session.messages,
      listingId: session.listing ? String(session.listing) : null,
    });
  } catch (err) {
    res.status(500).json({ message: err.message || 'Could not start voice session.' });
  }
});

// Main voice/text turn: audio (Groq Whisper large-v3) OR text -> Ollama (Qwen 2.5 7B) -> Services/DB -> ElevenLabs TTS
router.post('/turn', auth(), audioUpload.single('audio'), async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select('name role district municipality language').lean();
    if (!user) return res.status(404).json({ message: 'User account not found.' });

    const requestedLang = req.body?.language === 'en' ? 'en' : 'ne';
    const session = await orchestrator.createOrResumeSession({
      farmerId: req.user.id,
      sessionId: req.body?.sessionId || null,
      language: requestedLang,
      farmerDistrict: user.district,
      farmerMunicipality: user.municipality,
    });

    let transcript = String(req.body?.text || '').trim();
    let sttInfo = null;

    if (req.file) {
      try {
        const sttLang = req.body?.sttLanguage || 'ne';
        sttInfo = await groqWhisper.transcribeWithGroq({
          buffer: req.file.buffer,
          mimeType: req.file.mimetype || 'audio/webm',
          originalName: req.file.originalname || '',
          language: sttLang === 'en' ? 'en' : 'ne',
        });
        transcript = sttInfo.text;
      } catch (err) {
        return res.status(err.status || 502).json({
          message: err.message,
          code: err.code || 'GROQ_STT_ERROR',
          sessionId: session.callId,
        });
      }
    }

    if (!transcript) {
      return res.status(400).json({
        message: requestedLang === 'en' ? 'No speech was detected. Please try again.' : 'आवाज सुनिएन। कृपया फेरि बोल्नुहोस्।',
        code: 'EMPTY_TRANSCRIPT',
        sessionId: session.callId,
      });
    }

    const result = await orchestrator.handleConversationTurn({
      session,
      farmer: { ...user, id: String(user._id) },
      userText: transcript,
      language: requestedLang,
      io: req.app.get('io'),
      synthesizeTts: req.body?.synthesizeTts !== 'false',
    });

    res.json({
      sessionId: session.callId,
      transcript,
      stt: sttInfo,
      ...result,
    });
  } catch (err) {
    console.error('[voice/turn]', err.message);
    res.status(err.status || 500).json({ message: err.message || 'Voice turn failed.' });
  }
});

// Explicit confirmation button endpoint (executes staged listing, product order, demand, or cancellation idempotently)
router.post('/sessions/:sessionId/confirm', auth(), async (req, res) => {
  try {
    const session = await VoiceCallSession.findOne({ callId: req.params.sessionId, farmer: req.user.id });
    if (!session) return res.status(404).json({ message: 'Voice session not found.' });

    const user = await User.findById(req.user.id).select('name role district municipality language').lean();
    const result = await orchestrator.confirmAndPublishSession({
      session,
      farmerId: req.user.id,
      userRole: user?.role || req.user.role || 'farmer',
      io: req.app.get('io'),
      lang: req.body?.language || session.language || 'ne',
    });

    const tts = await elevenLabsTts.synthesizeSpeech({ text: result.replyText });
    if (!result.ok) {
      return res.status(result.status || 409).json({ ...result, sessionId: session.callId, sessionState: session.state, tts });
    }

    res.json({
      ...result,
      sessionId: session.callId,
      sessionState: session.state,
      tts,
    });
  } catch (err) {
    res.status(500).json({ message: err.message || 'Could not confirm action.' });
  }
});

// Cancel the staged draft/pending action without modifying marketplace records
router.post('/sessions/:sessionId/cancel', auth(), async (req, res) => {
  try {
    const session = await VoiceCallSession.findOne({ callId: req.params.sessionId, farmer: req.user.id });
    if (!session) return res.status(404).json({ message: 'Voice session not found.' });

    const result = await orchestrator.cancelSessionDraft({
      session,
      lang: req.body?.language || session.language || 'ne',
    });

    res.json({
      ...result,
      sessionId: session.callId,
      sessionState: session.state,
    });
  } catch (err) {
    res.status(500).json({ message: err.message || 'Could not cancel draft.' });
  }
});

// Replay / synthesize text on demand (server-side ElevenLabs key)
router.post('/tts', auth(), async (req, res) => {
  const text = String(req.body?.text || '').trim();
  if (!text) return res.status(400).json({ message: 'Text is required.' });
  const tts = await elevenLabsTts.synthesizeSpeech({ text });
  res.json(tts);
});

// Deterministically stage a BUY_PRODUCT confirmation from a selected product card + quantity
router.post('/sessions/:sessionId/select-product', auth(), async (req, res) => {
  try {
    const Product = require('../models/Product');
    const { calculateOrderPricing } = require('../services/pricingService');
    const session = await VoiceCallSession.findOne({ callId: req.params.sessionId, farmer: req.user.id });
    if (!session) return res.status(404).json({ message: 'Voice session not found.' });

    const { productId, quantity } = req.body;
    const qty = Number(quantity);
    if (!productId || !Number.isFinite(qty) || qty <= 0) {
      return res.status(400).json({ message: 'Valid product and quantity are required.' });
    }

    const product = await Product.findById(productId)
      .populate('vendor', 'name businessName')
      .lean();
    if (!product || product.status !== 'active' || product.availableQty < qty) {
      return res.status(409).json({ message: 'Selected product is unavailable or insufficient stock.' });
    }

    const pricing = calculateOrderPricing({
      unitPrice: product.pricePerUnit,
      quantity: qty,
      quotedLogisticsFee: product.logisticsFee ?? null,
      logisticsNote: product.logisticsNote || '',
    });

    const vendorName = product.vendor?.businessName || product.vendor?.name || 'Vendor';
    const action = {
      type: 'BUY_PRODUCT',
      productId: String(product._id),
      productName: product.name,
      vendorName,
      unit: product.unit || 'bag',
      quantity: qty,
      pricing,
    };

    const lang = req.body?.language === 'en' ? 'en' : session.language || 'ne';
    const logisticsText =
      pricing.logisticsFee !== null
        ? lang === 'en'
          ? `Logistics fee: NPR ${pricing.logisticsFee}`
          : `ढुवानी शुल्क: रु ${pricing.logisticsFee}`
        : lang === 'en'
        ? 'Logistics fee: Delivery fee pending'
        : 'ढुवानी शुल्क: डेलिभरी शुल्क बाँकी (Delivery fee pending)';
    const totalText =
      pricing.totalAmount !== null
        ? lang === 'en'
          ? `Total payable: NPR ${pricing.totalAmount}`
          : `जम्मा तिर्नुपर्ने: रु ${pricing.totalAmount}`
        : lang === 'en'
        ? `Subtotal + 2% fee (excluding delivery): NPR ${pricing.payableSubtotalPlusFee}`
        : `सामान + २% शुल्क (ढुवानी बाहेक): रु ${pricing.payableSubtotalPlusFee}`;

    const summary =
      lang === 'en'
        ? `Please confirm your order: ${qty} ${action.unit} of ${action.productName} from ${vendorName}. Product subtotal: NPR ${pricing.productSubtotal}, ${logisticsText}, 2% platform fee: NPR ${pricing.transactionFee}, ${totalText}.`
        : `कृपया अर्डर पुष्टि गर्नुहोस्: ${vendorName} बाट ${action.productName} (${qty} ${action.unit})। सामानको मूल्य: रु ${pricing.productSubtotal}, ${logisticsText}, २% प्लेटफर्म शुल्क: रु ${pricing.transactionFee}, ${totalText}।`;

    session.pendingAction = action;
    session.state = 'awaiting_confirmation';
    session.confirmationRequestedAt = new Date();
    session.confirmationSummary = summary;
    await session.save();

    const tts = await elevenLabsTts.synthesizeSpeech({ text: summary });
    res.json({
      sessionId: session.callId,
      sessionState: session.state,
      pendingAction: action,
      confirmationSummary: summary,
      replyText: summary,
      tts,
    });
  } catch (err) {
    res.status(500).json({ message: err.message || 'Could not select product.' });
  }
});

module.exports = router;
