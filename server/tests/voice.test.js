const test = require('node:test');
const assert = require('node:assert/strict');

const { extractJsonObject, OllamaError } = require('../services/ollamaClient');
const { getExtensionForMime } = require('../services/whisperClient');
const { synthesizeSpeech } = require('../services/elevenLabsTts');
const {
  normalizeDigits,
  parsePositiveNumber,
  isExplicitConfirmUtterance,
  isExplicitCancelUtterance,
  confirmAndPublishSession,
  handleConversationTurn,
} = require('../services/voiceOrchestrator');

function makeFakeSession(overrides = {}) {
  return {
    callId: 'web_test_session_1',
    provider: 'web_voice',
    channel: 'web_browser',
    language: 'ne',
    state: 'active',
    draftListing: { district: 'Morang', municipality: 'Biratnagar' },
    confirmationSummary: '',
    confirmedAt: null,
    listing: null,
    messages: [],
    saveCalls: 0,
    async save() {
      this.saveCalls += 1;
      return this;
    },
    ...overrides,
  };
}

const fakeFarmer = {
  _id: '507f1f77bcf86cd799439011',
  name: 'Sita Rai',
  district: 'Morang',
  municipality: 'Biratnagar',
};

// --- Ollama JSON extraction ---
test('extractJsonObject parses plain, fenced, and wrapped JSON objects', () => {
  assert.deepEqual(extractJsonObject('{"intent":"market_price"}'), { intent: 'market_price' });
  assert.deepEqual(extractJsonObject('```json\n{"intent":"find_buyers","fields":{}}\n```'), {
    intent: 'find_buyers',
    fields: {},
  });
  assert.deepEqual(extractJsonObject('Sure! {"intent":"general_help"} Thanks.'), { intent: 'general_help' });
  assert.throws(() => extractJsonObject('not json at all'), OllamaError);
});

// --- Whisper audio extension mapping ---
test('getExtensionForMime supports Android webm and iPhone mp4/m4a audio', () => {
  assert.equal(getExtensionForMime('audio/webm;codecs=opus'), 'webm');
  assert.equal(getExtensionForMime('audio/mp4'), 'm4a');
  assert.equal(getExtensionForMime('audio/ogg;codecs=opus'), 'ogg');
  assert.equal(getExtensionForMime('audio/wav'), 'wav');
});

// --- Nepali digit & number parsing ---
test('normalizes Nepali Devanagari digits and parses positive quantities', () => {
  assert.equal(normalizeDigits('५० किलो'), '50 किलो');
  assert.equal(parsePositiveNumber('५० किलो'), 50);
  assert.equal(parsePositiveNumber('NPR ७०.५'), 70.5);
  assert.equal(parsePositiveNumber(-10), null);
});

// --- Confirmation / cancellation phrase guards ---
test('isExplicitConfirmUtterance accepts clear yes and rejects negations', () => {
  assert.equal(isExplicitConfirmUtterance('पुष्टि गर्नुहोस्'), true);
  assert.equal(isExplicitConfirmUtterance('हुन्छ प्रकाशित गर्नुहोस्'), true);
  assert.equal(isExplicitConfirmUtterance('yes confirm'), true);
  assert.equal(isExplicitConfirmUtterance('होइन रद्द गर्नुहोस्'), false);
  assert.equal(isExplicitConfirmUtterance('no do not publish'), false);
  assert.equal(isExplicitCancelUtterance('रद्द गर्नुहोस्'), true);
  assert.equal(isExplicitCancelUtterance('cancel'), true);
});

// --- ElevenLabs TTS graceful fallback ---
test('synthesizeSpeech handles missing API key, quota exhaustion, and valid mp3 response', async () => {
  const prevKey = process.env.ELEVENLABS_API_KEY;
  const prevVoice = process.env.ELEVENLABS_VOICE_ID;
  const prevEnabled = process.env.ELEVENLABS_TTS_ENABLED;
  try {
    process.env.ELEVENLABS_TTS_ENABLED = 'true';
    delete process.env.ELEVENLABS_API_KEY;
    process.env.ELEVENLABS_VOICE_ID = 'voice_test';

    const missing = await synthesizeSpeech({ text: 'नमस्ते' });
    assert.equal(missing.available, false);
    assert.equal(missing.reason, 'missing_api_key');

    process.env.ELEVENLABS_API_KEY = 'fake_key';
    const quota = await synthesizeSpeech({
      text: 'नमस्ते',
      fetchImpl: async () => new Response('quota exceeded', { status: 429 }),
    });
    assert.equal(quota.available, false);
    assert.equal(quota.reason, 'quota_exhausted');

    const okBytes = Buffer.from('fake-mp3-bytes');
    const ok = await synthesizeSpeech({
      text: 'नमस्ते',
      fetchImpl: async () => new Response(okBytes, { status: 200 }),
    });
    assert.equal(ok.available, true);
    assert.equal(ok.mimeType, 'audio/mpeg');
    assert.equal(ok.audioBase64, okBytes.toString('base64'));
  } finally {
    if (prevKey === undefined) delete process.env.ELEVENLABS_API_KEY;
    else process.env.ELEVENLABS_API_KEY = prevKey;
    if (prevVoice === undefined) delete process.env.ELEVENLABS_VOICE_ID;
    else process.env.ELEVENLABS_VOICE_ID = prevVoice;
    if (prevEnabled === undefined) delete process.env.ELEVENLABS_TTS_ENABLED;
    else process.env.ELEVENLABS_TTS_ENABLED = prevEnabled;
  }
});

// --- Orchestrator: multi-turn listing creation + explicit confirmation gate ---
test('listing stays in draft until complete, requires confirmation, and publishes once confirmed', async () => {
  const session = makeFakeSession();
  let dbCreates = 0;

  const fakeCreateListing = async ({ input, source, voiceCallId }) => {
    dbCreates += 1;
    assert.equal(source, 'web_voice');
    assert.equal(voiceCallId, session.callId);
    return {
      item: { _id: 'listing_123', ...input, source, voiceCallId },
      idempotent: false,
    };
  };

  // Turn 1: incomplete listing (missing price and harvest date)
  const t1 = await handleConversationTurn({
    session,
    farmer: fakeFarmer,
    userText: '५० किलो गोलभेँडा बेच्नु छ',
    language: 'ne',
    synthesizeTts: false,
    deps: {
      chatJson: async () => ({
        parsed: {
          intent: 'create_listing',
          fields: { crop: 'गोलभेँडा', quantityKg: '५०' },
          replyText: '',
        },
      }),
      createListing: fakeCreateListing,
    },
  });
  assert.equal(t1.sessionState, 'active');
  assert.equal(dbCreates, 0);
  assert.equal(t1.publishedListing, null);
  assert.equal(session.draftListing.crop, 'tomato');
  assert.equal(session.draftListing.quantityKg, 50);

  // Cannot confirm prematurely
  const premature = await confirmAndPublishSession({
    session,
    farmerId: fakeFarmer._id,
    createListingFn: fakeCreateListing,
  });
  assert.equal(premature.ok, false);
  assert.equal(dbCreates, 0);

  // Turn 2: out-of-band price is rejected cleanly
  const badPrice = await handleConversationTurn({
    session,
    farmer: fakeFarmer,
    userText: '१५० रुपैयाँ किलो',
    language: 'ne',
    synthesizeTts: false,
    deps: {
      chatJson: async () => ({
        parsed: {
          intent: 'create_listing',
          fields: { pricePerKg: 150, harvestDate: 'today' },
        },
      }),
      createListing: fakeCreateListing,
    },
  });
  assert.equal(badPrice.sessionState, 'active');
  assert.equal(session.draftListing.pricePerKg, null);
  assert.equal(dbCreates, 0);

  // Turn 3: valid price moves session to awaiting_confirmation (STILL not saved yet!)
  const ready = await handleConversationTurn({
    session,
    farmer: fakeFarmer,
    userText: '७० रुपैयाँ किलो, आज टिपेको',
    language: 'ne',
    synthesizeTts: false,
    deps: {
      chatJson: async () => ({
        parsed: {
          intent: 'create_listing',
          fields: { pricePerKg: 70, harvestDate: 'today' },
        },
      }),
      createListing: fakeCreateListing,
    },
  });
  assert.equal(ready.sessionState, 'awaiting_confirmation');
  assert.ok(ready.confirmationSummary.includes('70'));
  assert.equal(dbCreates, 0);

  // Turn 4: farmer explicitly confirms via voice
  const confirmed = await handleConversationTurn({
    session,
    farmer: fakeFarmer,
    userText: 'हुन्छ पुष्टि गर्नुहोस्',
    language: 'ne',
    synthesizeTts: false,
    deps: {
      chatJson: async () => {
        throw new Error('Should not need Ollama call for explicit confirm while awaiting_confirmation');
      },
      createListing: fakeCreateListing,
    },
  });
  assert.equal(dbCreates, 1);
  assert.equal(confirmed.sessionState, 'confirmed');
  assert.equal(confirmed.publishedListing._id, 'listing_123');
});

// --- Orchestrator: DB failure NEVER claims listing was created ---
test('confirmAndPublishSession never claims success when MongoDB save fails', async () => {
  const session = makeFakeSession({
    state: 'awaiting_confirmation',
    draftListing: {
      crop: 'tomato',
      quantityKg: 40,
      pricePerKg: 70,
      harvestDate: new Date('2026-12-19'),
      district: 'Morang',
    },
  });

  const res = await confirmAndPublishSession({
    session,
    farmerId: fakeFarmer._id,
    lang: 'en',
    createListingFn: async () => {
      throw new Error('Database write failed');
    },
  });
  assert.equal(res.ok, false);
  assert.equal(session.state, 'awaiting_confirmation');
  assert.match(res.replyText, /could not save/i);
});

// --- Orchestrator: market price, buyer matches, collective info, Ollama timeout ---
test('market_price explicitly states demo data and find_buyers returns matching demands', async () => {
  const session = makeFakeSession();
  const priceTurn = await handleConversationTurn({
    session,
    farmer: fakeFarmer,
    userText: 'गोलभेँडाको मूल्य कति छ?',
    language: 'en',
    synthesizeTts: false,
    deps: {
      chatJson: async () => ({ parsed: { intent: 'market_price', fields: { crop: 'गोलभेँडा' } } }),
    },
  });
  assert.equal(priceTurn.marketInfo.isDemoData, true);
  assert.match(priceTurn.replyText, /demo/i);

  const buyersTurn = await handleConversationTurn({
    session,
    farmer: fakeFarmer,
    userText: 'Find buyers for tomato',
    language: 'en',
    synthesizeTts: false,
    deps: {
      chatJson: async () => ({ parsed: { intent: 'find_buyers', fields: { crop: 'tomato' } } }),
      findMatchingDemands: async () => [
        { demandId: 'd1', vendor: 'Koshi Fresh', crop: 'tomato', quantityKg: 100, district: 'Morang' },
      ],
    },
  });
  assert.equal(buyersTurn.buyerMatches.length, 1);
  assert.match(buyersTurn.replyText, /Koshi Fresh/);
});

test('collective_info explains opportunities and pending approvals without modifying DB', async () => {
  const session = makeFakeSession();
  const res = await handleConversationTurn({
    session,
    farmer: fakeFarmer,
    userText: 'सामूहिक बिक्री',
    language: 'en',
    synthesizeTts: false,
    deps: {
      chatJson: async () => ({ parsed: { intent: 'collective_info', fields: {} } }),
      getCollectiveOpportunities: async () => ({
        pendingApprovals: [{ id: 'c1', crop: 'tomato', vendor: 'Eastern Produce', myQuantityKg: 50 }],
        pooledDemands: [{ crop: 'tomato', totalKg: 250, demandCount: 2, districts: ['Morang'] }],
      }),
    },
  });
  assert.equal(res.collectiveInfo.pendingApprovals.length, 1);
  assert.match(res.replyText, /1 pending approval/i);
});

test('handles Ollama timeout gracefully without throwing', async () => {
  const session = makeFakeSession();
  const res = await handleConversationTurn({
    session,
    farmer: fakeFarmer,
    userText: 'हेलो',
    language: 'en',
    synthesizeTts: false,
    deps: {
      chatJson: async () => {
        throw new OllamaError('Timed out', 'OLLAMA_TIMEOUT', 504);
      },
    },
  });
  assert.equal(res.intent, 'error');
  assert.equal(res.errorCode, 'OLLAMA_TIMEOUT');
  assert.match(res.replyText, /too long/i);
});
