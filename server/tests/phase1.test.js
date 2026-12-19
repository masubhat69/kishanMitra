const test = require('node:test');
const assert = require('node:assert/strict');

const { normalizePhone, phoneLookupCandidates, maskPhone } = require('../utils/phone');
const { normalizeCrop, isSupportedCrop, cropsMatch } = require('../utils/crop');
const { band } = require('../services/market');
const { assess } = require('../services/spoilage');
const { validateListingInput, ListingValidationError } = require('../services/listingService');
const { matchDemandsList } = require('../services/matchingService');
const VoiceCallSession = require('../models/VoiceCallSession');
const Listing = require('../models/Listing');
const User = require('../models/User');

// Phone normalization
test('normalizes 10-digit Nepal mobile number to E.164', () => {
  assert.equal(normalizePhone('9800000001'), '+9779800000001');
  assert.equal(normalizePhone('09800000001'), '+9779800000001');
  assert.equal(normalizePhone('+977 980-000-0001'), '+9779800000001');
  assert.equal(normalizePhone('9779800000001'), '+9779800000001');
});

test('phoneLookupCandidates includes legacy local and E.164 formats', () => {
  const candidates = phoneLookupCandidates('+9779800000001');
  assert.ok(candidates.includes('+9779800000001'));
  assert.ok(candidates.includes('9800000001'));
  assert.ok(candidates.includes('09800000001'));
  assert.ok(candidates.includes('9779800000001'));
});

test('maskPhone hides middle digits for safe logging', () => {
  assert.equal(maskPhone('+9779800000001'), '+977******0001');
});

// Crop normalization (English, plurals, Nepali Devanagari)
test('normalizeCrop maps English plurals and Nepali aliases to canonical crops', () => {
  assert.equal(normalizeCrop('Tomatoes'), 'tomato');
  assert.equal(normalizeCrop('गोलभेँडा'), 'tomato');
  assert.equal(normalizeCrop('आलु'), 'potato');
  assert.equal(normalizeCrop('काउली'), 'cauliflower');
  assert.equal(normalizeCrop('बन्दा'), 'cabbage');
  assert.equal(normalizeCrop('प्याज'), 'onion');
  assert.equal(normalizeCrop('रायो साग'), 'leafy greens');
  assert.equal(normalizeCrop('काँक्रो'), 'cucumber');
  assert.equal(normalizeCrop('गाजर'), 'carrot');
  assert.equal(isSupportedCrop('गोलभेडा'), true);
  assert.equal(isSupportedCrop('mango'), false);
  assert.equal(cropsMatch('Tomatoes', 'गोलभेँडा'), true);
  assert.equal(cropsMatch('potato', 'onion'), false);
});

// Market & spoilage services accept Nepali/plural crop names
test('market band and spoilage accept Nepali and plural crop names', () => {
  const tomatoBand = band('गोलभेँडा');
  assert.ok(tomatoBand);
  assert.equal(tomatoBand.crop, 'tomato');
  assert.equal(tomatoBand.typical, 70);

  const risk = assess('Tomatoes', new Date().toISOString().slice(0, 10), 25);
  assert.equal(risk.risk, 'Low');
});

// Listing validation service
test('validateListingInput normalizes crop, district, and reference price band', () => {
  const out = validateListingInput({
    crop: 'गोलभेँडा',
    quantityKg: 80,
    pricePerKg: 70,
    harvestDate: '2026-12-19',
    district: 'dhankuta',
    municipality: 'Dhankuta',
  });
  assert.equal(out.crop, 'tomato');
  assert.equal(out.quantityKg, 80);
  assert.equal(out.availableKg, 80);
  assert.equal(out.district, 'Dhankuta');
  assert.equal(out.roadDistanceKm, 75);
  assert.equal(out.suggestedPrice.min, 55);
  assert.equal(out.suggestedPrice.max, 90);
});

test('validateListingInput rejects prices outside the Biratnagar reference band', () => {
  assert.throws(
    () =>
      validateListingInput({
        crop: 'tomato',
        quantityKg: 50,
        pricePerKg: 120,
        harvestDate: '2026-12-19',
      }),
    ListingValidationError
  );
});

test('validateListingInput rejects unsupported crops', () => {
  assert.throws(
    () =>
      validateListingInput({
        crop: 'avocado',
        quantityKg: 50,
        pricePerKg: 100,
        harvestDate: '2026-12-19',
      }),
    ListingValidationError
  );
});

// Demand matching helper
test('matchDemandsList matches plural and Nepali crop demands', () => {
  const demands = [
    {
      _id: 'd1',
      crop: 'Tomatoes',
      quantityKg: 150,
      targetPricePerKg: 72,
      district: 'Morang',
      vendor: { businessName: 'Koshi Fresh' },
    },
    {
      _id: 'd2',
      crop: 'potato',
      quantityKg: 200,
      targetPricePerKg: 45,
      district: 'Sunsari',
      vendor: { name: 'Vendor 2' },
    },
  ];
  const matches = matchDemandsList(demands, 'गोलभेँडा', { fallbackTypicalPrice: 70 });
  assert.equal(matches.length, 1);
  assert.equal(matches[0].demandId, 'd1');
  assert.equal(matches[0].vendor, 'Koshi Fresh');
  assert.equal(matches[0].offerPricePerKg, 70);
});

// Mongoose model defaults & safety invariants (no DB required)
test('VoiceCallSession defaults to Nepali, active state, and unverified identity', () => {
  const s = new VoiceCallSession({ callId: 'call_test_1', callerPhone: '+9779800000001' });
  assert.equal(s.language, 'ne');
  assert.equal(s.state, 'active');
  assert.equal(s.callerRecognized, false);
  assert.equal(s.identityVerified, false);
  assert.equal(s.verificationMethod, 'none');
  assert.equal(s.pinAttempts, 0);
  assert.equal(s.validateSync(), undefined);
});

test('Listing defaults to web source and null voiceCallId', () => {
  const l = new Listing({
    farmer: '507f1f77bcf86cd799439011',
    crop: 'tomato',
    quantityKg: 50,
    availableKg: 50,
    pricePerKg: 70,
    harvestDate: new Date(),
    district: 'Morang',
  });
  assert.equal(l.source, 'web');
  assert.equal(l.voiceCallId, null);
  assert.equal(l.status, 'active');
  assert.equal(l.validateSync(), undefined);
});

test('User schema keeps voicePinHash excluded by default', () => {
  assert.equal(User.schema.path('voicePinHash').options.select, false);
});
