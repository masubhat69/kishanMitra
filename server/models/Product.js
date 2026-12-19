const mongoose = require('mongoose');

// Real MongoDB model for vendor-listed agricultural input products (e.g., fertilizer, seeds, tools).
//logisticsFee stays null by default so the system NEVER invents delivery charges.
const productSchema = new mongoose.Schema(
  {
    vendor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    name: { type: String, required: true, trim: true },
    category: {
      type: String,
      enum: ['fertilizer', 'seed', 'pesticide', 'tool', 'feed', 'other'],
      default: 'other',
    },
    unit: { type: String, trim: true, default: 'bag' },
    pricePerUnit: { type: Number, required: true, min: 1 },
    availableQty: { type: Number, required: true, min: 0 },
    district: { type: String, required: true, trim: true },
    municipality: { type: String, trim: true, default: '' },
    // Explicit vendor delivery quotation (null means "Delivery fee pending")
    logisticsFee: { type: Number, min: 0, default: null },
    logisticsNote: { type: String, trim: true, default: '' },
    description: { type: String, trim: true, default: '' },
    status: { type: String, enum: ['active', 'out_of_stock', 'inactive'], default: 'active' },
  },
  { timestamps: true }
);

productSchema.index({ status: 1, category: 1, name: 1 });

module.exports = mongoose.model('Product', productSchema);
