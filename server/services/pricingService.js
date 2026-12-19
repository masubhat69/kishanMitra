// Transparent backend pricing service for Kishan Mitra.
// Formula:
//   productSubtotal = unitPrice * quantity
//   transactionFee  = round2(productSubtotal * 0.02)   // 2% of product subtotal
//   totalAmount     = logisticsFee !== null ? round2(productSubtotal + logisticsFee + transactionFee) : null
//
// IMPORTANT: Never invents logistics charges. If no real delivery fee is quoted on the item
// or explicitly configured on the server, logisticsFee is null and totalAmount is null
// ("Delivery fee pending").

const PLATFORM_TRANSACTION_FEE_RATE = 0.02;

function round2(n) {
  return Number((Number(n) || 0).toFixed(2));
}

/**
 * Resolves a real logistics fee if available from:
 *  1. An explicit delivery quotation passed on the Listing/Product document (item.logisticsFee)
 *  2. An explicit flat fee configured via process.env.CONFIGURED_LOGISTICS_FEE_NPR
 * Otherwise returns null (pending) — never fabricates a number.
 */
function resolveLogisticsFee({ quotedFee = null, note = '' } = {}) {
  if (quotedFee !== null && quotedFee !== undefined && quotedFee !== '') {
    const parsed = Number(quotedFee);
    if (Number.isFinite(parsed) && parsed >= 0) {
      return {
        logisticsFee: round2(parsed),
        logisticsStatus: 'quoted',
        logisticsNote: note || 'Vendor/order quoted delivery fee',
      };
    }
  }

  const envFeeRaw = process.env.CONFIGURED_LOGISTICS_FEE_NPR;
  if (envFeeRaw !== undefined && envFeeRaw !== '') {
    const envFee = Number(envFeeRaw);
    if (Number.isFinite(envFee) && envFee >= 0) {
      return {
        logisticsFee: round2(envFee),
        logisticsStatus: 'configured',
        logisticsNote: process.env.CONFIGURED_LOGISTICS_NOTE || 'Configured platform delivery fee',
      };
    }
  }

  return {
    logisticsFee: null,
    logisticsStatus: 'pending',
    logisticsNote: 'Delivery fee pending',
  };
}

/**
 * Calculates the transparent pricing breakdown on the backend.
 * Throws if unitPrice or quantity is invalid.
 */
function calculateOrderPricing({ unitPrice, quantity, quotedLogisticsFee = null, logisticsNote = '' }) {
  const price = Number(unitPrice);
  const qty = Number(quantity);

  if (!Number.isFinite(price) || price <= 0) {
    throw new Error('Valid unit price is required for pricing calculation.');
  }
  if (!Number.isFinite(qty) || qty <= 0) {
    throw new Error('Valid quantity is required for pricing calculation.');
  }

  const productSubtotal = round2(price * qty);
  const transactionFee = round2(productSubtotal * PLATFORM_TRANSACTION_FEE_RATE);
  const payableSubtotalPlusFee = round2(productSubtotal + transactionFee);
  const logistics = resolveLogisticsFee({ quotedFee: quotedLogisticsFee, note: logisticsNote });

  const finalTotalReady = logistics.logisticsFee !== null;
  const totalAmount = finalTotalReady
    ? round2(productSubtotal + logistics.logisticsFee + transactionFee)
    : null;

  // 20% advance deposit: based on full final total if known, otherwise null (pending delivery quote)
  // For demo checkout when delivery quote is pending, UI clearly shows payableSubtotalPlusFee separately.
  const depositAmount = finalTotalReady ? round2(totalAmount * 0.2) : round2(payableSubtotalPlusFee * 0.2);
  const depositBasis = finalTotalReady ? 'final_total' : 'subtotal_plus_fee_excluding_delivery';

  return {
    unitPrice: round2(price),
    quantity: qty,
    productSubtotal,
    transactionFeeRate: PLATFORM_TRANSACTION_FEE_RATE,
    transactionFee,
    logisticsFee: logistics.logisticsFee,
    logisticsStatus: logistics.logisticsStatus,
    logisticsNote: logistics.logisticsNote,
    payableSubtotalPlusFee,
    finalTotalReady,
    totalAmount,
    depositAmount,
    depositBasis,
  };
}

module.exports = {
  PLATFORM_TRANSACTION_FEE_RATE,
  round2,
  resolveLogisticsFee,
  calculateOrderPricing,
};
