const Listing = require('../models/Listing');
const { band } = require('./market');
const { normalizeCrop } = require('../utils/crop');

const DISTRICTS = [
  'Bhojpur',
  'Dhankuta',
  'Ilam',
  'Jhapa',
  'Khotang',
  'Morang',
  'Okhaldhunga',
  'Panchthar',
  'Sankhuwasabha',
  'Solukhumbu',
  'Sunsari',
  'Taplejung',
  'Terhathum',
  'Udayapur',
];

const ROAD_KM_BY_DISTRICT = {
  Bhojpur: 210,
  Dhankuta: 75,
  Ilam: 130,
  Jhapa: 50,
  Khotang: 250,
  Morang: 25,
  Okhaldhunga: 300,
  Panchthar: 160,
  Sankhuwasabha: 170,
  Solukhumbu: 350,
  Sunsari: 35,
  Taplejung: 250,
  Terhathum: 130,
  Udayapur: 110,
};

class ListingValidationError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = 'ListingValidationError';
    this.status = status;
  }
}

/**
 * Validates and normalizes listing fields against KishanMitra business rules
 * and Biratnagar reference price bands. Reusable by REST routes and voice tools.
 */
function validateListingInput(input = {}) {
  const rawCrop = String(input.crop || '').trim();
  const crop = normalizeCrop(rawCrop);
  const qty = Number(input.quantityKg);
  const price = Number(input.pricePerKg);
  const harvestDateRaw = input.harvestDate;

  if (!crop || !Number.isFinite(qty) || qty <= 0 || !Number.isFinite(price) || price <= 0 || !harvestDateRaw) {
    throw new ListingValidationError('Crop, valid quantity, price and harvest date are required');
  }

  const harvestDate = new Date(harvestDateRaw);
  if (Number.isNaN(harvestDate.getTime())) {
    throw new ListingValidationError('Provide a valid harvest date');
  }

  const suggested = band(crop);
  if (!suggested) {
    throw new ListingValidationError('No Biratnagar reference price is available for this crop.');
  }

  if (price < suggested.min || price > suggested.max) {
    throw new ListingValidationError(
      `Price must be within the Biratnagar reference band: NPR ${suggested.min}–${suggested.max}/kg.`
    );
  }

  const districtInput = String(input.district || 'Morang').trim();
  const district = DISTRICTS.find((d) => d.toLowerCase() === districtInput.toLowerCase()) || districtInput || 'Morang';
  const defaultRoadKm = ROAD_KM_BY_DISTRICT[district] || 25;
  const parsedRoadKm = Number(input.roadDistanceKm);
  const roadDistanceKm = Number.isFinite(parsedRoadKm) && parsedRoadKm > 0 ? parsedRoadKm : defaultRoadKm;

  const latRaw = input.latitude;
  const lonRaw = input.longitude;
  const latitude = latRaw !== '' && latRaw != null && Number.isFinite(Number(latRaw)) ? Number(latRaw) : null;
  const longitude = lonRaw !== '' && lonRaw != null && Number.isFinite(Number(lonRaw)) ? Number(lonRaw) : null;

  return {
    crop,
    quantityKg: qty,
    availableKg: qty,
    pricePerKg: price,
    harvestDate,
    district,
    municipality: input.municipality != null ? String(input.municipality).trim() : '',
    farmLocation: String(input.farmLocation || '').trim(),
    latitude,
    longitude,
    roadDistanceKm,
    description: input.description != null ? String(input.description).trim() : '',
    suggestedPrice: {
      min: suggested.min,
      typical: suggested.typical,
      max: suggested.max,
      source: suggested.source,
    },
  };
}

/**
 * Persists a validated listing and emits the Socket.IO listing:new event.
 * When voiceCallId is supplied for a voice_call listing, retries return the
 * existing document idempotently.
 */
const VOICE_SOURCES = new Set(['voice_call', 'web_voice']);

async function createListing({
  farmerId,
  input,
  imagePath = '',
  source = 'web',
  voiceCallId = null,
  confirmedAt = null,
  io = null,
}) {
  const isVoiceSource = VOICE_SOURCES.has(source);
  const resolvedSource = isVoiceSource ? source : 'web';

  if (isVoiceSource && voiceCallId) {
    const existing = await Listing.findOne({ voiceCallId });
    if (existing) {
      return { item: existing, idempotent: true };
    }
  }

  const normalized = validateListingInput(input);
  const payload = {
    farmer: farmerId,
    ...normalized,
    image: imagePath,
    source: resolvedSource,
    voiceCallId: isVoiceSource && voiceCallId ? String(voiceCallId) : null,
    confirmedAt: confirmedAt || (isVoiceSource ? new Date() : null),
  };

  let item;
  try {
    item = await Listing.create(payload);
  } catch (err) {
    // Handle concurrent retry race on unique partial voiceCallId index
    if (err && err.code === 11000 && payload.voiceCallId) {
      const existing = await Listing.findOne({ voiceCallId: payload.voiceCallId });
      if (existing) return { item: existing, idempotent: true };
    }
    throw err;
  }

  if (io) {
    io.emit('listing:new', { id: item.id, crop: item.crop, district: item.district, source: item.source });
  }

  return { item, idempotent: false };
}

module.exports = {
  DISTRICTS,
  ROAD_KM_BY_DISTRICT,
  ListingValidationError,
  validateListingInput,
  createListing,
};
