const router = require('express').Router();
const Order = require('../models/Order');
const Listing = require('../models/Listing');
const Product = require('../models/Product');
const auth = require('../middleware/auth');
const {
  createListingOrder,
  createProductOrder,
  cancelOrderForUser,
} = require('../services/orderService');

router.get('/mine', auth(), async (req, res) => {
  try {
    const q =
      req.user.role === 'farmer'
        ? { $or: [{ farmer: req.user.id }, { buyer: req.user.id }] }
        : { $or: [{ vendor: req.user.id }, { buyer: req.user.id }] };

    const orders = await Order.find(q)
      .populate('listing')
      .populate('product')
      .populate('vendor', 'name businessName district municipality')
      .populate('farmer', 'name district municipality')
      .populate('buyer', 'name district municipality')
      .sort({ createdAt: -1 });
    res.json(orders);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

router.get('/:id', auth(), async (req, res) => {
  try {
    const order = await Order.findById(req.params.id)
      .populate('listing')
      .populate('product')
      .populate('vendor', 'name businessName district municipality')
      .populate('farmer', 'name district municipality')
      .populate('buyer', 'name district municipality');
    if (!order) return res.status(404).json({ message: 'Order not found' });

    const uid = String(req.user.id);
    const allowed =
      String(order.vendor?._id || order.vendor || '') === uid ||
      String(order.farmer?._id || order.farmer || '') === uid ||
      String(order.buyer?._id || order.buyer || '') === uid;
    if (!allowed) return res.status(403).json({ message: 'Not authorized to view this order' });

    res.json(order);
  } catch (e) {
    res.status(400).json({ message: 'Invalid order id' });
  }
});

router.post('/', auth(), async (req, res) => {
  try {
    if (req.body.productId) {
      const qty = req.body.quantity ?? req.body.quantityKg;
      const { order } = await createProductOrder({
        productId: req.body.productId,
        buyerId: req.user.id,
        quantity: qty,
        source: 'web',
        io: req.app.get('io'),
      });
      return res.status(201).json({
        order,
        paymentMode: process.env.ESEWA_MODE || 'demo',
        message: 'Product order created. Payment remains pending until verified.',
      });
    }

    if (req.user.role !== 'vendor') {
      return res.status(403).json({ message: 'Only vendors can order farmer produce listings.' });
    }

    const order = await createListingOrder({
      listingId: req.body.listingId,
      vendorId: req.user.id,
      quantityKg: req.body.quantityKg,
      distanceKm: req.body.distanceKm,
      source: 'web',
      io: req.app.get('io'),
    });

    res.status(201).json({
      order,
      paymentMode: process.env.ESEWA_MODE || 'demo',
      message: 'Order created. Payment remains pending until verified.',
    });
  } catch (e) {
    res.status(e.status || 400).json({ message: e.message });
  }
});

router.post('/:id/demo-payment', auth(), async (req, res) => {
  if (process.env.ALLOW_DEMO_PAYMENTS !== 'true') {
    return res.status(403).json({ message: 'Demo payment is disabled' });
  }
  const order = await Order.findById(req.params.id);
  if (!order) return res.status(404).json({ message: 'Order not found' });

  const uid = String(req.user.id);
  const isBuyer =
    order.orderType === 'product'
      ? String(order.buyer || order.farmer || '') === uid
      : String(order.vendor || '') === uid;
  if (!isBuyer) return res.status(403).json({ message: 'Not authorized to pay for this order' });

  if (order.paymentStatus !== 'pending') {
    return res.status(409).json({ message: 'Payment already processed' });
  }

  if (order.paymentExpiresAt && order.paymentExpiresAt < Date.now()) {
    await cancelOrderForUser({ orderId: order._id, userId: req.user.id, io: req.app.get('io') }).catch(() => {});
    return res.status(410).json({ message: 'Checkout expired. The reservation has been released.' });
  }

  order.paymentStatus = 'mock-paid';
  order.status = 'confirmed';
  order.paymentReference = 'DEMO-' + Date.now();
  await order.save();

  if (order.orderType !== 'product' && order.listing) {
    const listing = await Listing.findById(order.listing);
    if (listing) {
      listing.availableKg = Math.max(0, listing.availableKg - order.quantityKg);
      listing.status = listing.availableKg > 0 ? 'active' : 'sold';
      await listing.save();
    }
    req.app.get('io').to('user:' + String(order.farmer)).emit('order:updated', { id: order.id });
  } else {
    req.app.get('io').to('user:' + String(order.vendor)).emit('order:updated', { id: order.id });
  }

  res.json({ order, message: 'Demo payment recorded. No real money was transferred.' });
});

router.post('/:id/demo-fail', auth(), async (req, res) => {
  const order = await Order.findById(req.params.id);
  if (!order) return res.status(404).json({ message: 'Order not found' });

  const uid = String(req.user.id);
  const isBuyer =
    order.orderType === 'product'
      ? String(order.buyer || order.farmer || '') === uid
      : String(order.vendor || '') === uid;
  if (!isBuyer) return res.status(403).json({ message: 'Not authorized' });

  if (order.paymentStatus !== 'pending') {
    return res.status(409).json({ message: 'Payment already processed' });
  }

  const cancelled = await cancelOrderForUser({ orderId: order._id, userId: req.user.id, io: req.app.get('io') });
  res.json({ order: cancelled, message: 'Demo payment failed; reservation released.' });
});

router.patch('/:id/status', auth('farmer', 'vendor'), async (req, res) => {
  try {
    if (!['completed', 'cancelled'].includes(req.body.status)) {
      return res.status(400).json({ message: 'Invalid status' });
    }
    if (req.body.status === 'cancelled') {
      const updated = await cancelOrderForUser({
        orderId: req.params.id,
        userId: req.user.id,
        io: req.app.get('io'),
      });
      return res.json(updated);
    }

    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ message: 'Order not found' });
    if (req.user.role === 'farmer' && String(order.farmer) !== req.user.id && String(order.buyer) !== req.user.id) {
      return res.sendStatus(403);
    }
    if (req.user.role === 'vendor' && String(order.vendor) !== req.user.id) {
      return res.sendStatus(403);
    }
    if (order.paymentStatus === 'pending' && order.source !== 'web_voice') {
      return res.status(400).json({ message: 'Payment must be verified first' });
    }
    order.status = 'completed';
    await order.save();
    res.json(order);
  } catch (e) {
    res.status(e.status || 400).json({ message: e.message });
  }
});

module.exports = router;
