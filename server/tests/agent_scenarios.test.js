const test = require('node:test');
const assert = require('node:assert/strict');

const { calculateOrderPricing } = require('../services/pricingService');
const { transcribeWithGroq, GroqWhisperError } = require('../services/groqWhisper');
const {
  handleConversationTurn,
  confirmAndPublishSession,
  startVoiceCall,
} = require('../services/voiceOrchestrator');
const { normalizeProductQuery } = require('../utils/productAlias');

function makeSession(overrides = {}) {
  return {
    callId: 'web_scenario_test_1',
    provider: 'web_voice',
    channel: 'web_browser',
    language: 'ne',
    state: 'active',
    draftListing: { district: 'Morang', municipality: 'Biratnagar' },
    pendingAction: null,
    confirmationSummary: '',
    confirmedAt: null,
    listing: null,
    messages: [],
    async save() {
      return this;
    },
    ...overrides,
  };
}

const farmer = {
  _id: '507f1f77bcf86cd799439011',
  role: 'farmer',
  name: 'Sita Rai',
  district: 'Morang',
  municipality: 'Biratnagar',
};

const vendor = {
  _id: '507f1f77bcf86cd799439022',
  role: 'vendor',
  name: 'Koshi Fresh',
  district: 'Morang',
  municipality: 'Biratnagar',
};

// --- Transparent pricing & logistics fee rules ---
test('calculateOrderPricing computes subtotal, 2% fee, and total with quoted logistics or pending delivery', () => {
  const withLogistics = calculateOrderPricing({
    unitPrice: 1250,
    quantity: 2,
    quotedLogisticsFee: 150,
    logisticsNote: 'Local delivery',
  });
  assert.equal(withLogistics.productSubtotal, 2500);
  assert.equal(withLogistics.transactionFee, 50);
  assert.equal(withLogistics.logisticsFee, 150);
  assert.equal(withLogistics.logisticsStatus, 'quoted');
  assert.equal(withLogistics.totalAmount, 2700);
  assert.equal(withLogistics.finalTotalReady, true);

  const pendingLogistics = calculateOrderPricing({
    unitPrice: 2400,
    quantity: 1,
    quotedLogisticsFee: null,
  });
  assert.equal(pendingLogistics.productSubtotal, 2400);
  assert.equal(pendingLogistics.transactionFee, 48);
  assert.equal(pendingLogistics.logisticsFee, null);
  assert.equal(pendingLogistics.logisticsStatus, 'pending');
  assert.equal(pendingLogistics.logisticsNote, 'Delivery fee pending');
  assert.equal(pendingLogistics.totalAmount, null);
  assert.equal(pendingLogistics.payableSubtotalPlusFee, 2448);
  assert.equal(pendingLogistics.finalTotalReady, false);
});

// --- Product alias normalization ---
test('normalizeProductQuery maps Nepali and English agro-input terms', () => {
  assert.equal(normalizeProductQuery('युरिया मल'), 'fertilizer');
  assert.equal(normalizeProductQuery('urea'), 'fertilizer');
  assert.equal(normalizeProductQuery('गोलभेँडा बीउ'), 'seed');
});

// --- Groq Whisper client error handling ---
test('transcribeWithGroq handles missing API key and valid Whisper response', async () => {
  const prevKey = process.env.GROQ_API_KEY;
  try {
    delete process.env.GROQ_API_KEY;
    await assert.rejects(
      () => transcribeWithGroq({ buffer: Buffer.from('abc'), mimeType: 'audio/webm' }),
      (err) => err instanceof GroqWhisperError && err.code === 'GROQ_KEY_MISSING'
    );

    process.env.GROQ_API_KEY = 'test-groq-key';
    const res = await transcribeWithGroq({
      buffer: Buffer.from('fake-audio'),
      mimeType: 'audio/webm',
      language: 'ne',
      fetchImpl: async () =>
        new Response(JSON.stringify({ text: 'मसँग ५० किलो टमाटर छ' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    });
    assert.equal(res.text, 'मसँग ५० किलो टमाटर छ');
    assert.equal(res.model, 'whisper-large-v3');
    assert.equal(res.provider, 'groq');
  } finally {
    if (prevKey === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = prevKey;
  }
});

// --- Scenario 1: "मसँग ५० किलो टमाटर छ, बेच्न चाहन्छु।" ---
test('Scenario 1: SELL_CROP collects missing fields, asks confirmation, and creates listing', async () => {
  const session = makeSession();
  let createdCount = 0;

  const t1 = await handleConversationTurn({
    session,
    farmer,
    userText: 'मसँग ५० किलो टमाटर छ, बेच्न चाहन्छु।',
    language: 'ne',
    synthesizeTts: false,
    deps: {
      chatJson: async () => ({
        parsed: {
          intent: 'SELL_CROP',
          fields: { crop: 'टमाटर', quantityKg: 50 },
        },
      }),
      findMatchingDemands: async () => [],
    },
  });
  assert.equal(t1.intent, 'SELL_CROP');
  assert.equal(t1.sessionState, 'active');
  assert.equal(session.draftListing.crop, 'tomato');
  assert.equal(session.draftListing.quantityKg, 50);

  const t2 = await handleConversationTurn({
    session,
    farmer,
    userText: 'आज टिपेको, प्रति किलो ७० रुपैयाँ',
    language: 'ne',
    synthesizeTts: false,
    deps: {
      chatJson: async () => ({
        parsed: {
          intent: 'SELL_CROP',
          fields: { pricePerKg: 70, harvestDate: 'today' },
        },
      }),
      findMatchingDemands: async () => [
        { demandId: 'd1', vendor: 'Koshi Fresh', crop: 'tomato', quantityKg: 80, district: 'Morang' },
      ],
    },
  });
  assert.equal(t2.sessionState, 'awaiting_confirmation');
  assert.equal(t2.buyerMatches.length, 1);

  const t3 = await handleConversationTurn({
    session,
    farmer,
    userText: 'पुष्टि गर्नुहोस्',
    language: 'ne',
    synthesizeTts: false,
    deps: {
      createListing: async ({ input }) => {
        createdCount += 1;
        return { item: { _id: 'listing_999', ...input }, idempotent: false };
      },
    },
  });
  assert.equal(createdCount, 1);
  assert.equal(t3.sessionState, 'confirmed');
  assert.equal(t3.publishedListing._id, 'listing_999');
});

// --- Scenario 2 & 5: "मलाई दुई बोरा युरिया मल किन्नु छ।" + transparent pricing ---
test('Scenario 2 & 5: BUY_PRODUCT and FIND_PRODUCT show transparent pricing and create order only after confirmation', async () => {
  const session = makeSession();
  let orderCreated = 0;

  const ureaProduct = {
    _id: 'prod_urea_1',
    name: 'Urea Fertilizer (युरिया मल - 50 kg)',
    category: 'fertilizer',
    unit: 'bag',
    pricePerUnit: 1250,
    availableQty: 40,
    district: 'Morang',
    vendorName: 'Koshi Fresh',
    logisticsFee: 150,
    logisticsNote: 'Local delivery',
    pricing: calculateOrderPricing({ unitPrice: 1250, quantity: 2, quotedLogisticsFee: 150 }),
  };

  const t1 = await handleConversationTurn({
    session,
    farmer,
    userText: 'मलाई दुई बोरा युरिया मल किन्नु छ।',
    language: 'ne',
    synthesizeTts: false,
    deps: {
      chatJson: async () => ({
        parsed: {
          intent: 'BUY_PRODUCT',
          fields: { productQuery: 'युरिया मल', quantity: 2 },
        },
      }),
      searchProducts: async () => [ureaProduct],
    },
  });

  assert.equal(t1.intent, 'BUY_PRODUCT');
  assert.equal(t1.sessionState, 'awaiting_confirmation');
  assert.equal(t1.productResults.length, 1);
  assert.equal(t1.pendingAction.type, 'BUY_PRODUCT');
  assert.equal(t1.pendingAction.pricing.productSubtotal, 2500);
  assert.equal(t1.pendingAction.pricing.transactionFee, 50);
  assert.equal(t1.pendingAction.pricing.logisticsFee, 150);
  assert.equal(t1.pendingAction.pricing.totalAmount, 2700);
  assert.equal(orderCreated, 0);

  const confirmed = await confirmAndPublishSession({
    session,
    farmerId: farmer._id,
    userRole: 'farmer',
    lang: 'ne',
    createProductOrderFn: async ({ productId, quantity }) => {
      orderCreated += 1;
      assert.equal(productId, 'prod_urea_1');
      assert.equal(quantity, 2);
      return {
        order: {
          _id: 'ord_urea_1',
          itemName: ureaProduct.name,
          quantityKg: 2,
          unit: 'bag',
          totalAmount: 2700,
        },
      };
    },
  });

  assert.equal(confirmed.ok, true);
  assert.equal(orderCreated, 1);
  assert.equal(session.state, 'confirmed');
  assert.equal(confirmed.createdOrder._id, 'ord_urea_1');
});

// --- Scenario 3: "मेरो अर्डर कहाँ पुग्यो?" + CANCEL_ORDER ---
test('Scenario 3: CHECK_ORDER returns real orders and CANCEL_ORDER requires explicit confirmation', async () => {
  const session = makeSession();
  const realOrders = [
    {
      _id: '676000000000000000000123',
      shortId: '000123',
      orderType: 'product',
      itemName: 'Urea Fertilizer',
      unit: 'bag',
      quantityKg: 2,
      productSubtotal: 2500,
      transactionFee: 50,
      logisticsFee: 150,
      totalAmount: 2700,
      status: 'confirmed',
      paymentStatus: 'pending',
    },
  ];

  const checkTurn = await handleConversationTurn({
    session,
    farmer,
    userText: 'मेरो अर्डर कहाँ पुग्यो?',
    language: 'ne',
    synthesizeTts: false,
    deps: {
      chatJson: async () => ({ parsed: { intent: 'CHECK_ORDER', fields: {} } }),
      fetchOrders: async () => realOrders,
    },
  });
  assert.equal(checkTurn.intent, 'CHECK_ORDER');
  assert.equal(checkTurn.orderResults.length, 1);
  assert.match(checkTurn.replyText, /000123/);

  let cancelCalled = 0;
  const cancelTurn = await handleConversationTurn({
    session,
    farmer,
    userText: 'मेरो अर्डर रद्द गर्नुहोस्',
    language: 'ne',
    synthesizeTts: false,
    deps: {
      chatJson: async () => ({ parsed: { intent: 'CANCEL_ORDER', fields: {} } }),
      fetchOrders: async () => realOrders,
    },
  });
  assert.equal(cancelTurn.sessionState, 'awaiting_confirmation');
  assert.equal(cancelTurn.pendingAction.type, 'CANCEL_ORDER');
  assert.equal(cancelCalled, 0);

  const cancelConfirmed = await confirmAndPublishSession({
    session,
    farmerId: farmer._id,
    lang: 'ne',
    cancelOrderFn: async ({ orderId }) => {
      cancelCalled += 1;
      return { _id: orderId, itemName: 'Urea Fertilizer', status: 'cancelled' };
    },
  });
  assert.equal(cancelConfirmed.ok, true);
  assert.equal(cancelCalled, 1);
  assert.equal(cancelConfirmed.cancelledOrder.status, 'cancelled');
});

// --- Scenario 4: "मेरो टमाटर किन्ने व्यापारी खोजिदिनुहोस्।" ---
test('Scenario 4: FIND_BUYER returns matching vendor demands without inventing contacts', async () => {
  const session = makeSession();
  const res = await handleConversationTurn({
    session,
    farmer,
    userText: 'मेरो टमाटर किन्ने व्यापारी खोजिदिनुहोस्।',
    language: 'ne',
    synthesizeTts: false,
    deps: {
      chatJson: async () => ({
        parsed: { intent: 'FIND_BUYER', fields: { crop: 'टमाटर' } },
      }),
      findMatchingDemands: async ({ crop }) => {
        assert.equal(crop, 'tomato');
        return [
          { demandId: 'd1', vendor: 'Eastern Produce', crop: 'tomato', quantityKg: 100, district: 'Morang' },
        ];
      },
    },
  });
  assert.equal(res.intent, 'FIND_BUYER');
  assert.equal(res.buyerMatches.length, 1);
  assert.match(res.replyText, /Eastern Produce/);
});

// --- CREATE_DEMAND respects role permissions ---
test('CREATE_DEMAND requires vendor role and explicit confirmation', async () => {
  const farmerSession = makeSession();
  const denied = await handleConversationTurn({
    session: farmerSession,
    farmer,
    userText: '१०० किलो टमाटर किन्ने माग राख्नुहोस्',
    language: 'en',
    synthesizeTts: false,
    deps: {
      chatJson: async () => ({
        parsed: { intent: 'CREATE_DEMAND', fields: { crop: 'tomato', quantityKg: 100 } },
      }),
    },
  });
  assert.equal(denied.sessionState, 'active');
  assert.match(denied.replyText, /vendor/i);

  const vendorSession = makeSession();
  const staged = await handleConversationTurn({
    session: vendorSession,
    farmer: vendor,
    userText: 'Create demand for 100 kg tomato',
    language: 'en',
    synthesizeTts: false,
    deps: {
      chatJson: async () => ({
        parsed: { intent: 'CREATE_DEMAND', fields: { crop: 'tomato', quantityKg: 100 } },
      }),
    },
  });
  assert.equal(staged.sessionState, 'awaiting_confirmation');
  assert.equal(staged.pendingAction.type, 'CREATE_DEMAND');

  const created = await confirmAndPublishSession({
    session: vendorSession,
    farmerId: vendor._id,
    userRole: 'vendor',
    lang: 'en',
    createDemandFn: async (pending) => ({
      _id: 'dem_1',
      crop: pending.crop,
      quantityKg: pending.quantityKg,
    }),
  });
  assert.equal(created.ok, true);
  assert.equal(created.createdDemand._id, 'dem_1');
});

// --- GET_MARKET_INFO intent ---
test('GET_MARKET_INFO returns reference price band cleanly', async () => {
  const session = makeSession();
  const res = await handleConversationTurn({
    session,
    farmer,
    userText: 'गोलभेँडाको बजार मूल्य कति छ?',
    language: 'ne',
    synthesizeTts: false,
    deps: {
      chatJson: async () => ({
        parsed: { intent: 'GET_MARKET_INFO', fields: { crop: 'टमाटर' } },
      }),
    },
  });
  assert.equal(res.intent, 'MARKET_PRICE');
  assert.ok(res.marketInfo);
  assert.equal(res.marketInfo.crop, 'tomato');
});

// --- Nepali default greeting & mixed Nepali-English response ---
test('startVoiceCall always greets in natural Nepali and passes Nepali text to TTS', async () => {
  const VoiceCallSession = require('../models/VoiceCallSession');
  const origCreate = VoiceCallSession.create;
  VoiceCallSession.create = async (doc) => makeSession(doc);

  try {
    let ttsInput = null;
    const res = await startVoiceCall({
      farmerId: farmer._id,
      language: 'en', // even if UI toggle is en, call greeting must be Nepali
      synthesizeTts: true,
      deps: {
        synthesizeSpeech: async ({ text }) => {
          ttsInput = text;
          return {
            available: true,
            mimeType: 'audio/mpeg',
            audioBase64: Buffer.from('mp3-nepali-greeting').toString('base64'),
          };
        },
      },
    });

    assert.equal(
      res.greetingText,
      'नमस्कार! किसानमित्रमा तपाईंलाई स्वागत छ। म तपाईंको कृषि सहायक हुँ। आज म तपाईंलाई कसरी सहयोग गर्न सक्छु?'
    );
    assert.equal(ttsInput, res.greetingText);
    assert.equal(res.tts.available, true);
    assert.equal(res.tts.mimeType, 'audio/mpeg');
  } finally {
    VoiceCallSession.create = origCreate;
  }
});

test('mixed Nepali-English turn responds in natural Nepali and sends Nepali text to TTS', async () => {
  const session = makeSession({ language: 'en' });
  let ttsInput = null;
  const naturalNepaliReply = 'अवश्य! तपाईंको टमाटर बिक्री गर्न म सहयोग गर्छु। तपाईंसँग कति किलो टमाटर छ?';

  const res = await handleConversationTurn({
    session,
    farmer,
    userText: 'मसँग tomato छ, sell गर्नु छ',
    language: 'ne',
    synthesizeTts: true,
    deps: {
      chatJson: async () => ({
        parsed: {
          intent: 'SELL_CROP',
          fields: { crop: 'tomato' },
          replyText: naturalNepaliReply,
        },
      }),
      synthesizeSpeech: async ({ text }) => {
        ttsInput = text;
        return {
          available: true,
          mimeType: 'audio/mpeg',
          audioBase64: Buffer.from('mp3-nepali-reply').toString('base64'),
        };
      },
    },
  });

  assert.equal(res.replyText, naturalNepaliReply);
  assert.equal(ttsInput, naturalNepaliReply);
  assert.equal(res.tts.available, true);
});
