const Order = require('../models/Order');
const Listing = require('../models/Listing');
const Product = require('../models/Product');
const { assess } = require('./spoilage');
const { calculateOrderPricing } = require('./pricingService');

class OrderError extends Error {
  constructor(message, status = 400, code = 'ORDER_ERROR') {
    super(message);
    this.name = 'OrderError';
    this.status = status;
    this.code = code;
  }
}

async function createListingOrder({
  listingId,
  vendorId,
  quantityKg,
  distanceKm,
  source = 'web',
  voiceCallId = null,
  io = null,
}) {
  const qty = Number(quantityKg);
  const distance = Number(distanceKm);
  if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(distance) || distance < 0) {
    throw new OrderError('Enter a valid order quantity and non-negative road distance.', 400);
  }

  const listing = await Listing.findById(listingId);
  if (!listing || listing.status !== 'active' || listing.availableKg < qty) {
    throw new OrderError('Listing unavailable or quantity exceeds stock', 409);
  }
  if (String(listing.farmer) === String(vendorId)) {
    throw new OrderError('You cannot order your own listing', 400);
  }

  const pricing = calculateOrderPricing({
    unitPrice: listing.pricePerKg,
    quantity: qty,
    quotedLogisticsFee: listing.logisticsFee ?? null,
    logisticsNote: listing.logisticsNote || '',
  });
  const risk = assess(listing.crop, listing.harvestDate, distance);

  const order = await Order.create({
    orderType: 'listing',
    listing: listing._id,
    vendor: vendorId,
    farmer: listing.farmer,
    buyer: vendorId,
    itemName: listing.crop,
    unit: 'kg',
    quantityKg: qty,
    unitPrice: pricing.unitPrice,
    pricePerKg: pricing.unitPrice,
    productSubtotal: pricing.productSubtotal,
    transactionFeeRate: pricing.transactionFeeRate,
    transactionFee: pricing.transactionFee,
    logisticsFee: pricing.logisticsFee,
    logisticsStatus: pricing.logisticsStatus,
    logisticsNote: pricing.logisticsNote,
    payableSubtotalPlusFee: pricing.payableSubtotalPlusFee,
    finalTotalReady: pricing.finalTotalReady,
    totalAmount: pricing.totalAmount,
    depositAmount: pricing.depositAmount,
    depositBasis: pricing.depositBasis,
    paymentExpiresAt: new Date(Date.now() + 15 * 60 * 1000),
    spoilageRisk: risk,
    source,
    voiceCallId,
    status: 'payment_pending',
  });

  const reserved = await Listing.findOneAndUpdate(
    { _id: listing._id, status: 'active', availableKg: { $gte: qty } },
    { $set: { status: 'reserved' } },
    { new: true }
  );

  if (!reserved) {
    await Order.deleteOne({ _id: order._id });
    throw new OrderError('This listing has just been reserved by another vendor. Please refresh.', 409);
  }

  if (io) {
    io.to('user:' + String(listing.farmer)).emit('order:updated', { id: String(order._id) });
  }

  return order;
}

async function createProductOrder({
  productId,
  buyerId,
  quantity,
  source = 'web',
  voiceCallId = null,
  io = null,
}) {
  const qty = Number(quantity);
  if (!Number.isFinite(qty) || qty <= 0) {
    throw new OrderError('Enter a valid product quantity greater than zero.', 400);
  }

  const product = await Product.findOneAndUpdate(
    { _id: productId, status: 'active', availableQty: { $gte: qty } },
    { $inc: { availableQty: -qty } },
    { new: true }
  );

  if (!product) {
    throw new OrderError('Product is unavailable or requested quantity exceeds stock.', 409);
  }

  if (String(product.vendor) === String(buyerId)) {
    await Product.updateOne(
      { _id: product._id },
      { $inc: { availableQty: qty }, $set: { status: 'active' } }
    );
    throw new OrderError('You cannot order your own product.', 400);
  }

  if (product.availableQty <= 0) {
    product.status = 'out_of_stock';
    await product.save();
  }

  const pricing = calculateOrderPricing({
    unitPrice: product.pricePerUnit,
    quantity: qty,
    quotedLogisticsFee: product.logisticsFee ?? null,
    logisticsNote: product.logisticsNote || '',
  });

  let order;
  try {
    order = await Order.create({
      orderType: 'product',
      product: product._id,
      vendor: product.vendor,
      farmer: buyerId,
      buyer: buyerId,
      itemName: product.name,
      unit: product.unit || 'bag',
      quantityKg: qty,
      unitPrice: pricing.unitPrice,
      pricePerKg: pricing.unitPrice,
      productSubtotal: pricing.productSubtotal,
      transactionFeeRate: pricing.transactionFeeRate,
      transactionFee: pricing.transactionFee,
      logisticsFee: pricing.logisticsFee,
      logisticsStatus: pricing.logisticsStatus,
      logisticsNote: pricing.logisticsNote,
      payableSubtotalPlusFee: pricing.payableSubtotalPlusFee,
      finalTotalReady: pricing.finalTotalReady,
      totalAmount: pricing.totalAmount,
      depositAmount: pricing.depositAmount,
      depositBasis: pricing.depositBasis,
      paymentExpiresAt: new Date(Date.now() + 30 * 60 * 1000),
      source,
      voiceCallId,
      status: source === 'web_voice' ? 'confirmed' : 'payment_pending',
    });
  } catch (err) {
    await Product.updateOne(
      { _id: product._id },
      { $inc: { availableQty: qty }, $set: { status: 'active' } }
    );
    throw err;
  }

  if (io) {
    io.to('user:' + String(product.vendor)).emit('order:updated', { id: String(order._id) });
  }

  return { order, product, pricing };
}

async function cancelOrderForUser({ orderId, userId, io = null }) {
  const order = await Order.findById(orderId);
  if (!order) {
    throw new OrderError('Order not found', 404);
  }

  const uid = String(userId);
  const isParticipant =
    String(order.farmer || '') === uid ||
    String(order.buyer || '') === uid ||
    String(order.vendor || '') === uid;
  if (!isParticipant) {
    throw new OrderError('Not authorized to cancel this order', 403);
  }

  if (order.status === 'completed') {
    throw new OrderError('Completed orders cannot be cancelled.', 409, 'ORDER_COMPLETED');
  }
  if (order.status === 'cancelled') {
    throw new OrderError('This order is already cancelled.', 409, 'ORDER_ALREADY_CANCELLED');
  }

  order.status = 'cancelled';
  if (order.paymentStatus === 'pending') {
    order.paymentStatus = 'failed';
  }
  await order.save();

  if (order.orderType === 'product' && order.product) {
    await Product.updateOne(
      { _id: order.product },
      { $inc: { availableQty: order.quantityKg }, $set: { status: 'active' } }
    );
  } else if (order.listing) {
    await Listing.updateOne(
      { _id: order.listing, status: 'reserved' },
      { $set: { status: 'active' } }
    );
  }

  if (io) {
    if (order.vendor) io.to('user:' + String(order.vendor)).emit('order:updated', { id: String(order._id) });
    if (order.farmer) io.to('user:' + String(order.farmer)).emit('order:updated', { id: String(order._id) });
  }

  return order;
}

module.exports = {
  OrderError,
  createListingOrder,
  createProductOrder,
  cancelOrderForUser,
};
