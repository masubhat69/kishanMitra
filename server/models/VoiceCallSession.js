const mongoose = require('mongoose');

const draftListingSchema = new mongoose.Schema(
  {
    crop: { type: String, trim: true, default: '' },
    quantityKg: { type: Number, min: 1, default: null },
    pricePerKg: { type: Number, min: 1, default: null },
    harvestDate: { type: Date, default: null },
    district: { type: String, trim: true, default: '' },
    municipality: { type: String, trim: true, default: '' },
    farmLocation: { type: String, trim: true, default: '' },
    roadDistanceKm: { type: Number, min: 0, default: null },
    description: { type: String, trim: true, default: '' },
    suggestedPrice: {
      min: Number,
      typical: Number,
      max: Number,
      source: String,
      market: String,
    },
    spoilageRisk: {
      risk: String,
      remainingDays: Number,
      estimatedTravelHours: Number,
      reason: String,
      reasonNe: String,
    },
  },
  { _id: false }
);

const sessionMessageSchema = new mongoose.Schema(
  {
    role: { type: String, enum: ['system', 'user', 'assistant', 'tool'], required: true },
    content: { type: String, default: '' },
    toolName: { type: String, default: null },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const voiceCallSessionSchema = new mongoose.Schema(
  {
    callId: { type: String, required: true, unique: true, trim: true },
    provider: { type: String, enum: ['elevenlabs', 'web_voice'], default: 'web_voice' },
    channel: { type: String, enum: ['phone', 'web_browser'], default: 'web_browser' },
    conversationId: { type: String, trim: true, default: null },
    callSid: { type: String, trim: true, default: null },
    callerPhone: { type: String, trim: true, default: '' },
    calledNumber: { type: String, trim: true, default: '' },

    // Caller matching (account lookup via phone number)
    farmer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    callerRecognized: { type: Boolean, default: false },

    // Stronger identity verification (optional spoken PIN — never set true by caller ID alone)
    identityVerified: { type: Boolean, default: false },
    verificationMethod: {
      type: String,
      enum: ['none', 'caller_id_only', 'spoken_pin'],
      default: 'none',
    },
    pinAttempts: { type: Number, default: 0, min: 0 },
    pinLockedUntil: { type: Date, default: null },

    // Nepali default with English fallback
    language: { type: String, enum: ['ne', 'en'], default: 'ne' },

    // Deterministic server-side state machine for listing confirmation
    state: {
      type: String,
      enum: ['active', 'awaiting_confirmation', 'confirmed', 'cancelled', 'unregistered', 'ended'],
      default: 'active',
    },
    draftListing: { type: draftListingSchema, default: () => ({}) },
    // Staged non-listing action awaiting explicit confirmation (BUY_PRODUCT, CREATE_DEMAND, CANCEL_ORDER)
    pendingAction: { type: mongoose.Schema.Types.Mixed, default: null },
    confirmationSummary: { type: String, default: '' },
    confirmationRequestedAt: { type: Date, default: null },
    confirmedAt: { type: Date, default: null },
    listing: { type: mongoose.Schema.Types.ObjectId, ref: 'Listing', default: null },

    messages: { type: [sessionMessageSchema], default: [] },
    durationSeconds: { type: Number, default: null },
    endedAt: { type: Date, default: null },
    expiresAt: {
      type: Date,
      default: () => new Date(Date.now() + 24 * 60 * 60 * 1000),
      index: { expireAfterSeconds: 0 },
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('VoiceCallSession', voiceCallSessionSchema);
