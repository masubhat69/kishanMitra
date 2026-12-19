const Demand = require('../models/Demand');
const Listing = require('../models/Listing');
const { cropsMatch } = require('../utils/crop');

/**
 * Pure helper to score and format matching open vendor demands for a crop.
 */
function matchDemandsList(openDemands, crop, { pricePerKg = null, fallbackTypicalPrice = null } = {}) {
  return (openDemands || [])
    .filter((d) => cropsMatch(d.crop, crop))
    .map((d) => ({
      demandId: String(d._id),
      vendor: d.vendor?.businessName || d.vendor?.name || 'Vendor',
      crop: d.crop,
      quantityKg: d.quantityKg,
      targetPricePerKg: d.targetPricePerKg,
      district: d.district || 'Koshi',
      matchReason: `Open ${d.quantityKg} kg demand in ${d.district || 'Koshi'}; compare your available quantity and price before offering.`,
      offerPricePerKg: fallbackTypicalPrice || Number(pricePerKg) || null,
    }));
}

/**
 * Queries open vendor demands from MongoDB and returns matches for the given crop.
 */
async function findMatchingDemands({ crop, pricePerKg = null, fallbackTypicalPrice = null, limit = 100 } = {}) {
  const openDemands = await Demand.find({ status: 'open' })
    .populate('vendor', 'name businessName district municipality')
    .sort({ createdAt: -1 })
    .limit(limit)
    .lean();

  return matchDemandsList(openDemands, crop, { pricePerKg, fallbackTypicalPrice });
}

/**
 * Computes a greedy multi-farmer match for a vendor's open buying request.
 * Preserves the exact response contract used by POST /api/agent/collective-match.
 */
async function computeCollectiveMatch({ demand, excludeFarmerId = null }) {
  const listings = await Listing.find({ status: 'active', availableKg: { $gt: 0 } })
    .populate('farmer', 'name district municipality')
    .lean();

  const compatible = listings
    .filter(
      (x) =>
        cropsMatch(x.crop, demand.crop) &&
        (!excludeFarmerId || String(x.farmer?._id) !== String(excludeFarmerId))
    )
    .sort((a, b) => {
      const targetA = demand.targetPricePerKg == null ? a.pricePerKg || 0 : demand.targetPricePerKg;
      const targetB = demand.targetPricePerKg == null ? b.pricePerKg || 0 : demand.targetPricePerKg;
      return Math.abs((a.pricePerKg || 0) - targetA) - Math.abs((b.pricePerKg || 0) - targetB);
    });

  let remaining = Number(demand.quantityKg);
  let total = 0;
  const selected = [];

  for (const x of compatible) {
    if (remaining <= 0) break;
    const take = Math.min(Number(x.availableKg), remaining);
    if (take <= 0) continue;
    selected.push({
      listingId: String(x._id),
      farmerId: String(x.farmer._id),
      farmer: x.farmer.name,
      district: x.district,
      municipality: x.municipality,
      crop: x.crop,
      availableKg: x.availableKg,
      quantityKg: take,
      pricePerKg: x.pricePerKg,
      lineTotal: take * x.pricePerKg,
    });
    remaining -= take;
    total += take;
  }

  return {
    demand: {
      id: String(demand._id),
      crop: demand.crop,
      requestedKg: demand.quantityKg,
      targetPricePerKg: demand.targetPricePerKg,
    },
    participants: selected,
    totalKg: total,
    shortfallKg: Math.max(0, Number(demand.quantityKg) - total),
    estimatedTotalNpr: selected.reduce((v, x) => v + x.lineTotal, 0),
    ready: remaining <= 0,
    requiresFarmerApproval: true,
  };
}

module.exports = {
  matchDemandsList,
  findMatchingDemands,
  computeCollectiveMatch,
};
