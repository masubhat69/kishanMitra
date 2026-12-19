const mongoose = require('mongoose');

const schema = new mongoose.Schema(
  {
    orderType: { type: String, enum: ['listing', 'product'], default: 'listing' },
    listing: { type: mongoose.Schema.Types.ObjectId, ref: 'Listing', default: null },
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', default: null },
    vendor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    farmer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    // Buyer account (for agro-input product orders placed by farmers or vendors)
    buyer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    itemName: { type: String, default: '' },
    unit: { type: String, default: 'kg' },
    quantityKg: { type: Number, required: true, min: 1 },
    // Transparent pricing breakdown (always calculated & validated on the backend)
    unitPrice: { type: Number, default: null },
    pricePerKg: { type: Number, default: null },
    productSubtotal: { type: Number, default: null },
    transactionFeeRate: { type: Number, default: 0.02 },
    transactionFee: { type: Number, default: null },
    logisticsFee: { type: Number, default: null },
    logisticsStatus: {
      type: String,
      enum: ['quoted', 'configured', 'pending'],
      default: 'pending',
    },
    logisticsNote: { type: String, default: '' },
    payableSubtotalPlusFee: { type: Number, default: null },
    finalTotalReady: { type: Boolean, default: false },
    totalAmount: { type: Number, default: null },
    depositAmount: { type: Number, default: null },
    depositBasis: {
      type: String,
      enum: ['final_total', 'subtotal_plus_fee_excluding_delivery'],
      default: 'subtotal_plus_fee_excluding_delivery',
    },
    paymentStatus: {
      type: String,
      enum: ['pending', 'paid', 'failed', 'mock-paid'],
      default: 'pending',
    },
    paymentReference: String,
    paymentExpiresAt: Date,
    spoilageRisk: Object,
    source: { type: String, enum: ['web', 'web_voice'], default: 'web' },
    voiceCallId: { type: String, default: null },
    status: {
      type: String,
      enum: ['payment_pending', 'confirmed', 'completed', 'cancelled'],
      default: 'payment_pending',
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Order', schema);
