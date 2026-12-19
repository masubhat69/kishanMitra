const router = require('express').Router();
const Product = require('../models/Product');
const auth = require('../middleware/auth');
const { normalizeProductQuery, escapeRegex } = require('../utils/productAlias');
const { calculateOrderPricing } = require('../services/pricingService');

function attachPricingPreview(productDoc, quantity = 1) {
  const qty = Number(quantity) > 0 ? Number(quantity) : 1;
  const pricing = calculateOrderPricing({
    unitPrice: productDoc.pricePerUnit,
    quantity: qty,
    quotedLogisticsFee: productDoc.logisticsFee ?? null,
    logisticsNote: productDoc.logisticsNote || '',
  });
  return {
    ...productDoc,
    pricing,
  };
}

// Public / authenticated product search with Nepali & English alias support
router.get('/', async (req, res) => {
  try {
    const filter = { status: 'active' };
    if (req.query.category) {
      filter.category = String(req.query.category).trim().toLowerCase();
    }
    if (req.query.district) {
      filter.district = String(req.query.district).trim();
    }
    const rawQ = String(req.query.q || '').trim();
    if (rawQ) {
      const normalized = normalizeProductQuery(rawQ);
      const regex = new RegExp(escapeRegex(rawQ), 'i');
      const normRegex = normalized ? new RegExp(escapeRegex(normalized), 'i') : null;
      filter.$or = [
        { name: regex },
        { description: regex },
        { category: regex },
        ...(normRegex ? [{ category: normRegex }, { name: normRegex }] : []),
      ];
    }

    const previewQty = Number(req.query.qty) > 0 ? Number(req.query.qty) : 1;
    const rows = await Product.find(filter)
      .populate('vendor', 'name businessName district municipality')
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();

    res.json(rows.map((p) => attachPricingPreview(p, previewQty)));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Vendor's own products
router.get('/mine', auth('vendor'), async (req, res) => {
  try {
    const rows = await Product.find({ vendor: req.user.id }).sort({ createdAt: -1 }).lean();
    res.json(rows.map((p) => attachPricingPreview(p, 1)));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Single product with transparent pricing breakdown
router.get('/:id', async (req, res) => {
  try {
    const row = await Product.findById(req.params.id)
      .populate('vendor', 'name businessName district municipality')
      .lean();
    if (!row) return res.status(404).json({ message: 'Product not found' });
    const qty = Number(req.query.qty) > 0 ? Number(req.query.qty) : 1;
    res.json(attachPricingPreview(row, qty));
  } catch (err) {
    res.status(400).json({ message: 'Invalid product id' });
  }
});

// Vendor creates an agro-input product
router.post('/', auth('vendor'), async (req, res) => {
  try {
    const {
      name,
      category = 'other',
      unit = 'bag',
      pricePerUnit,
      availableQty,
      district,
      municipality = '',
      logisticsFee = null,
      logisticsNote = '',
      description = '',
    } = req.body;

    const price = Number(pricePerUnit);
    const qty = Number(availableQty);
    if (!name || !Number.isFinite(price) || price <= 0 || !Number.isFinite(qty) || qty < 0) {
      return res.status(400).json({ message: 'Enter valid product name, unit price (> 0), and available quantity (>= 0).' });
    }

    let parsedLogistics = null;
    if (logisticsFee !== null && logisticsFee !== undefined && logisticsFee !== '') {
      const feeNum = Number(logisticsFee);
      if (!Number.isFinite(feeNum) || feeNum < 0) {
        return res.status(400).json({ message: 'Logistics fee must be a non-negative number or left blank.' });
      }
      parsedLogistics = Number(feeNum.toFixed(2));
    }

    const created = await Product.create({
      vendor: req.user.id,
      name: String(name).trim(),
      category: String(category).trim().toLowerCase(),
      unit: String(unit).trim() || 'bag',
      pricePerUnit: Number(price.toFixed(2)),
      availableQty: qty,
      district: String(district || req.user.district || 'Morang').trim(),
      municipality: String(municipality || req.user.municipality || '').trim(),
      logisticsFee: parsedLogistics,
      logisticsNote: String(logisticsNote || '').trim(),
      description: String(description || '').trim(),
      status: qty > 0 ? 'active' : 'out_of_stock',
    });

    const populated = await Product.findById(created._id)
      .populate('vendor', 'name businessName district municipality')
      .lean();
    res.status(201).json(attachPricingPreview(populated, 1));
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Vendor updates product (including configuring logisticsFee / logisticsNote)
router.patch('/:id', auth('vendor'), async (req, res) => {
  try {
    const product = await Product.findOne({ _id: req.params.id, vendor: req.user.id });
    if (!product) return res.status(404).json({ message: 'Product not found' });

    if (req.body.name !== undefined) product.name = String(req.body.name).trim();
    if (req.body.pricePerUnit !== undefined) {
      const p = Number(req.body.pricePerUnit);
      if (!Number.isFinite(p) || p <= 0) return res.status(400).json({ message: 'Invalid unit price.' });
      product.pricePerUnit = Number(p.toFixed(2));
    }
    if (req.body.availableQty !== undefined) {
      const q = Number(req.body.availableQty);
      if (!Number.isFinite(q) || q < 0) return res.status(400).json({ message: 'Invalid quantity.' });
      product.availableQty = q;
      if (q === 0 && product.status === 'active') product.status = 'out_of_stock';
      if (q > 0 && product.status === 'out_of_stock') product.status = 'active';
    }
    if (req.body.logisticsFee !== undefined) {
      if (req.body.logisticsFee === null || req.body.logisticsFee === '') {
        product.logisticsFee = null;
      } else {
        const fee = Number(req.body.logisticsFee);
        if (!Number.isFinite(fee) || fee < 0) {
          return res.status(400).json({ message: 'Logistics fee must be non-negative or null.' });
        }
        product.logisticsFee = Number(fee.toFixed(2));
      }
    }
    if (req.body.logisticsNote !== undefined) {
      product.logisticsNote = String(req.body.logisticsNote || '').trim();
    }
    if (req.body.status && ['active', 'out_of_stock', 'inactive'].includes(req.body.status)) {
      product.status = req.body.status;
    }

    await product.save();
    res.json(attachPricingPreview(product.toObject(), 1));
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

module.exports = router;
