// KishanMitra Mobile Voice Assistant Orchestrator
// Coordinates: Transcript -> Ollama (Qwen 2.5 7B) structured JSON -> Server-side validation
// -> KishanMitra backend services (market, spoilage, demands, products, orders, listings)
// -> Explicit confirmation gate -> MongoDB save -> ElevenLabs TTS (graceful fallback).

const crypto = require('crypto');
const VoiceCallSession = require('../models/VoiceCallSession');
const Demand = require('../models/Demand');
const Product = require('../models/Product');
const Order = require('../models/Order');
const CollectiveOrder = require('../models/CollectiveOrder');
const market = require('./market');
const { assess } = require('./spoilage');
const {
  DISTRICTS,
  ROAD_KM_BY_DISTRICT,
  validateListingInput,
  createListing,
  ListingValidationError,
} = require('./listingService');
const { findMatchingDemands } = require('./matchingService');
const { calculateOrderPricing } = require('./pricingService');
const { createProductOrder, cancelOrderForUser } = require('./orderService');
const { normalizeCrop, isSupportedCrop, SUPPORTED_CROPS } = require('../utils/crop');
const { normalizeProductQuery, escapeRegex } = require('../utils/productAlias');
const ollamaClient = require('./ollamaClient');
const elevenLabsTts = require('./elevenLabsTts');

const INTENT_ALIASES = {
  SELL_CROP: 'SELL_CROP',
  create_listing: 'SELL_CROP',
  BUY_PRODUCT: 'BUY_PRODUCT',
  FIND_BUYER: 'FIND_BUYER',
  find_buyers: 'FIND_BUYER',
  FIND_PRODUCT: 'FIND_PRODUCT',
  CREATE_DEMAND: 'CREATE_DEMAND',
  CHECK_ORDER: 'CHECK_ORDER',
  CANCEL_ORDER: 'CANCEL_ORDER',
  confirm_listing: 'CONFIRM_ACTION',
  confirm_action: 'CONFIRM_ACTION',
  CONFIRM_ACTION: 'CONFIRM_ACTION',
  cancel_listing: 'CANCEL_ACTION',
  cancel_action: 'CANCEL_ACTION',
  CANCEL_ACTION: 'CANCEL_ACTION',
  market_price: 'MARKET_PRICE',
  MARKET_PRICE: 'MARKET_PRICE',
  GET_MARKET_INFO: 'MARKET_PRICE',
  spoilage_check: 'SPOILAGE_CHECK',
  SPOILAGE_CHECK: 'SPOILAGE_CHECK',
  collective_info: 'COLLECTIVE_INFO',
  COLLECTIVE_INFO: 'COLLECTIVE_INFO',
  general_help: 'GENERAL_HELP',
  GENERAL_HELP: 'GENERAL_HELP',
};

const CROP_LABELS_NE = {
  tomato: 'गोलभेँडा',
  potato: 'आलु',
  cauliflower: 'काउली',
  cabbage: 'बन्दा',
  onion: 'प्याज',
  'leafy greens': 'साग',
  cucumber: 'काँक्रो',
  carrot: 'गाजर',
};

const NEPALI_DIGIT_MAP = {
  '०': '0',
  '१': '1',
  '२': '2',
  '३': '3',
  '४': '4',
  '५': '5',
  '६': '6',
  '७': '7',
  '८': '8',
  '९': '9',
};

function normalizeDigits(value) {
  return String(value ?? '').replace(/[०-९]/g, (d) => NEPALI_DIGIT_MAP[d] || d);
}

function parsePositiveNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? value : null;
  const cleaned = normalizeDigits(value).replace(/,/g, '').match(/\d+(?:\.\d+)?/);
  if (!cleaned) return null;
  const num = Number(cleaned[0]);
  return Number.isFinite(num) && num > 0 ? num : null;
}

function parseHarvestDate(value) {
  const raw = normalizeDigits(value).trim();
  if (!raw) return null;
  const lower = raw.toLowerCase();
  const now = new Date();
  if (lower === 'today' || raw.includes('आज')) {
    return now.toISOString().slice(0, 10);
  }
  if (lower === 'yesterday' || raw.includes('हिजो')) {
    return new Date(now.getTime() - 86400000).toISOString().slice(0, 10);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const dt = new Date(raw);
    return Number.isNaN(dt.getTime()) ? null : raw;
  }
  const dt = new Date(raw);
  if (Number.isNaN(dt.getTime())) return null;
  return dt.toISOString().slice(0, 10);
}

function cropDisplay(crop, lang = 'ne') {
  const key = normalizeCrop(crop);
  if (!key) return String(crop || '');
  if (lang === 'ne' && CROP_LABELS_NE[key]) {
    return `${CROP_LABELS_NE[key]} (${key})`;
  }
  return key;
}

function isExplicitConfirmUtterance(text) {
  const t = String(text || '').trim().toLowerCase();
  if (!t) return false;
  if (/(होइन|हैन|नराख|रद्द|पर्दैन|\bno\b|\bcancel\b|\bstop\b|don't|do not)/i.test(t)) return false;
  return /(^|[\s,!?.])(हो|हुन्छ|पुष्टि|पक्का|प्रकाशित|राख्नुहोस्|राखिदिनुस्|ठिक छ|ठीक छ|स्वीकार|अर्डर गर्नुहोस्|yes|confirm|publish|go ahead|ok publish|okay confirm)([\s,!?.]|$)/i.test(
    t
  );
}

function isExplicitCancelUtterance(text) {
  const t = String(text || '').trim().toLowerCase();
  if (!t) return false;
  return /(^|[\s,!?.])(रद्द|पर्दैन|नराख्नुहोस्|छोड्नुहोस्|cancel|abort|don't publish|do not publish)([\s,!?.]|$)/i.test(t);
}

function formatDateShort(value) {
  if (!value) return '';
  try {
    return new Date(value).toISOString().slice(0, 10);
  } catch {
    return String(value);
  }
}

const CITY_TO_DISTRICT = [
  { terms: ['biratnagar', 'विराटनगर', 'बेलबारी', 'belbari', 'पथरी', 'pathari', 'उर्लाबारी', 'urlabari'], district: 'Morang', municipality: 'Biratnagar' },
  { terms: ['itahari', 'इटहरी', 'dharan', 'धरान', 'inaruwa', 'इनरुवा'], district: 'Sunsari', municipality: '' },
  { terms: ['birtamod', 'बिर्तामोड', 'damak', 'दमक', 'bhadrapur', 'भद्रपुर', 'mechinagar', 'मेचीनगर'], district: 'Jhapa', municipality: '' },
  { terms: ['ilam', 'इलाम'], district: 'Ilam', municipality: 'Ilam' },
  { terms: ['dhankuta', 'धनकुटा'], district: 'Dhankuta', municipality: 'Dhankuta' },
];

const HINDI_SLIP_PATTERN = /(किती|अच्छा|क्या\s|हैं|बताइए|चाहिए\s*है|बोलिए)/;

function isExplicitEnglishRequest(text) {
  return /(speak\s+in\s+english|talk\s+in\s+english|switch\s+to\s+english|english\s+please|अंग्रेजीमा\s*बोल्नुहोस्|इङ्लिसमा)/i.test(
    String(text || '')
  );
}

function isExplicitNepaliRequest(text) {
  return /(speak\s+in\s+nepali|switch\s+to\s+nepali|नेपालीमा\s*बोल्नुहोस्)/i.test(String(text || ''));
}

function getMissingDraftFields(draft = {}) {
  const missing = [];
  if (!draft.crop) missing.push('crop');
  if (!draft.quantityKg || Number(draft.quantityKg) <= 0) missing.push('quantityKg');
  if (!draft.district) missing.push('district');
  if (!draft.pricePerKg || Number(draft.pricePerKg) <= 0) missing.push('pricePerKg');
  if (!draft.harvestDate) missing.push('harvestDate');
  return missing;
}

function buildMissingFieldPrompt(missing, draft, lang = 'ne') {
  const field = missing[0];
  const band = draft?.crop ? market.band(draft.crop) : null;
  if (lang === 'en') {
    if (field === 'crop') return 'Which crop do you want to list? Supported crops: tomato, potato, cauliflower, cabbage, onion, leafy greens, cucumber, carrot.';
    if (field === 'quantityKg') return `How many kilograms of ${draft.crop} are available?`;
    if (field === 'pricePerKg') {
      return band
        ? `What price per kg would you like? Biratnagar demo reference range for ${draft.crop} is NPR ${band.min} to ${band.max}/kg.`
        : 'What price per kg in NPR would you like?';
    }
    if (field === 'harvestDate') return 'When was it harvested (for example, today or yesterday)?';
    if (field === 'district') return 'Which Koshi district is your farm located in?';
  }
  if (field === 'crop') return 'तपाईं कुन बाली बिक्री गर्न चाहनुहुन्छ? जस्तै: गोलभेँडा, आलु, काउली, बन्दा, प्याज, साग, काँक्रो वा गाजर।';
  if (field === 'quantityKg') return `${cropDisplay(draft.crop, 'ne')} कति किलो उपलब्ध छ?`;
  if (field === 'district') return 'राम्रो! तपाईं कुन ठाउँ वा जिल्लाबाट हुनुहुन्छ?';
  if (field === 'pricePerKg') {
    return band
      ? `ठीक छ। तपाईं ${cropDisplay(draft.crop, 'ne')} प्रतिकिलो कति रुपैयाँमा बेच्न चाहनुहुन्छ? (सन्दर्भ मूल्य ${band.min}–${band.max} रुपैयाँ)`
      : 'ठीक छ। तपाईं प्रतिकिलो कति रुपैयाँमा बेच्न चाहनुहुन्छ?';
  }
  if (field === 'harvestDate') return 'यो बाली कहिले टिप्नुभएको हो? जस्तै आज वा हिजो।';
  return 'थप विवरण दिनुहोस्।';
}

function buildConfirmationSummary(draft, lang = 'ne') {
  const dateStr = formatDateShort(draft.harvestDate);
  const loc = [draft.municipality, draft.district].filter(Boolean).join(', ') || draft.district || 'Morang';
  const risk = draft.spoilageRisk?.risk || 'Low';
  if (lang === 'en') {
    return `Please confirm your listing: ${draft.crop}, ${draft.quantityKg} kg at NPR ${draft.pricePerKg}/kg, harvested on ${dateStr}, located in ${loc}. Estimated freshness risk: ${risk}. Say "confirm" or tap Confirm to save it.`;
  }
  return `कृपया पुष्टि गर्नुहोस्: ${cropDisplay(draft.crop, 'ne')}, ${draft.quantityKg} किलो, प्रति किलो ${draft.pricePerKg} रुपैयाँ, कटानी मिति ${dateStr}, स्थान ${loc}। अनुमानित ताजापन जोखिम: ${risk}। प्रकाशित गर्न "पुष्टि गर्नुहोस्" भन्नुहोस् वा तलको हरियो बटन थिच्नुहोस्।`;
}

function buildProductOrderSummary(action, lang = 'ne') {
  const p = action.pricing;
  const logisticsLine =
    p.logisticsFee !== null
      ? lang === 'en'
        ? `Logistics fee: NPR ${p.logisticsFee}`
        : `ढुवानी शुल्क: रु ${p.logisticsFee}`
      : lang === 'en'
      ? 'Logistics fee: Delivery fee pending'
      : 'ढुवानी शुल्क: डेलिभरी शुल्क बाँकी (Delivery fee pending)';
  const totalLine =
    p.totalAmount !== null
      ? lang === 'en'
        ? `Total payable: NPR ${p.totalAmount}`
        : `जम्मा तिर्नुपर्ने रकम: रु ${p.totalAmount}`
      : lang === 'en'
      ? `Subtotal + 2% fee (excluding delivery): NPR ${p.payableSubtotalPlusFee}`
      : `सामान + २% शुल्क (ढुवानी बाहेक): रु ${p.payableSubtotalPlusFee}`;

  if (lang === 'en') {
    return `Please confirm your order: ${action.quantity} ${action.unit} of ${action.productName} from ${action.vendorName}. Product subtotal: NPR ${p.productSubtotal}, ${logisticsLine}, 2% platform fee: NPR ${p.transactionFee}, ${totalLine}. Say "confirm" or tap Confirm.`;
  }
  return `कृपया अर्डर पुष्टि गर्नुहोस्: ${action.vendorName} बाट ${action.productName} (${action.quantity} ${action.unit})। सामानको मूल्य: रु ${p.productSubtotal}, ${logisticsLine}, २% प्लेटफर्म शुल्क: रु ${p.transactionFee}, ${totalLine}। अर्डर गर्न "पुष्टि गर्नुहोस्" भन्नुहोस् वा हरियो बटन थिच्नुहोस्।`;
}

function buildDemandSummary(action, lang = 'ne') {
  const priceText = action.targetPricePerKg ? `NPR ${action.targetPricePerKg}/kg` : lang === 'en' ? 'Open price' : 'खुला मूल्य';
  if (lang === 'en') {
    return `Please confirm buying demand: ${action.crop}, ${action.quantityKg} kg, target ${priceText}, district ${action.district}. Say "confirm" or tap Confirm.`;
  }
  return `कृपया खरिद माग पुष्टि गर्नुहोस्: ${cropDisplay(action.crop, 'ne')}, ${action.quantityKg} किलो, लक्षित मूल्य ${priceText}, जिल्ला ${action.district}। प्रकाशित गर्न "पुष्टि गर्नुहोस्" भन्नुहोस्।`;
}

function buildCancelOrderSummary(action, lang = 'ne') {
  if (lang === 'en') {
    return `Please confirm cancelling order #${String(action.orderId).slice(-6)} (${action.itemName}, ${action.quantityKg} ${action.unit}, current status: ${action.status}). Say "confirm" or tap Confirm to cancel this order.`;
  }
  return `कृपया अर्डर #${String(action.orderId).slice(-6)} (${action.itemName}, ${action.quantityKg} ${action.unit}, हालको स्थिति: ${action.status}) रद्द गर्न पुष्टि गर्नुहोस्। रद्द गर्न "पुष्टि गर्नुहोस्" भन्नुहोस् वा हरियो बटन थिच्नुहोस्।`;
}

function hasDevanagari(text) {
  return /[\u0900-\u097F]/.test(String(text || ''));
}

function buildSystemPrompt({ farmer, session, marketPrices, lang }) {
  const draft = session.draftListing || {};
  const priceSummary = Object.entries(marketPrices.prices || {})
    .map(([crop, [min, typical, max]]) => `${crop}: NPR ${min}-${max} (typical ${typical})`)
    .join('; ');

  const langInstruction =
    lang === 'en'
      ? 'Respond concisely (1 to 2 short spoken sentences) in English.'
      : `Respond concisely (1 to 2 short spoken sentences) in natural, polite Nepali (Devanagari script).
CRITICAL NEPALI LANGUAGE RULES:
1. ALWAYS write "replyText" ONLY in natural Nepali (Devanagari script), NEVER in English and NEVER in Hindi.
2. Do NOT use Hindi words like "अच्छा", "किती", "क्या", "बताइए", or "है". Use natural Nepali words like "राम्रो", "ठीक छ", "कति", "हो", "छ", "तपाईं", "चाहनुहुन्छ".
3. Even if the farmer uses English words (tomato, urea, order, kg), ALWAYS reply in Nepali.
4. Ask for only ONE missing detail at a time based on the nextMissingField below.
Example natural Nepali replies:
- "नमस्कार! किसानमित्रमा स्वागत छ। तपाईंसँग कति किलो टमाटर छ?"
- "राम्रो! तपाईं कुन ठाउँबाट हुनुहुन्छ?"
- "ठीक छ। तपाईं आफ्नो टमाटर प्रतिकिलो कति रुपैयाँमा बेच्न चाहनुहुन्छ?"`;

  const missingFields = getMissingDraftFields(draft);

  return `You are KishanMitra AI, an agricultural marketplace voice assistant for farmers and vendors in Nepal.
${langInstruction}
Understand Nepali, English, and mixed Nepali-English speech (including Nepali numbers like दुई=2, पचास=50).
IMPORTANT RULES:
- Never claim a listing, order, demand, or cancellation has been saved/completed. The backend server executes DB actions ONLY after explicit confirmation.
- Never invent product prices, vendor names, or order statuses.
- Market prices below are illustrative Biratnagar DEMO reference data, NOT live quotes.
- Supported crops for produce listings: ${SUPPORTED_CROPS.join(', ')}.
- Supported districts: ${DISTRICTS.join(', ')}.
- User profile: name="${farmer?.name || 'User'}", role="${farmer?.role || 'farmer'}", district="${farmer?.district || 'Morang'}".
- Current session state: "${session.state}".
- Current draft listing: ${JSON.stringify({
    crop: draft.crop || null,
    quantityKg: draft.quantityKg || null,
    district: draft.district || null,
    pricePerKg: draft.pricePerKg || null,
    harvestDate: draft.harvestDate ? formatDateShort(draft.harvestDate) : null,
  })}.
- Next missing field to ask for (if SELL_CROP): ${missingFields[0] || 'none'}.
- Biratnagar demo reference prices: ${priceSummary}.

Intent selection guide:
- SELL_CROP: user wants to sell/list their own harvested crop (e.g., "मसँग ५० किलो टमाटर छ, बेच्न चाहन्छु").
- BUY_PRODUCT: user wants to buy agro-inputs like fertilizer, urea, DAP, seeds, tools (e.g., "मलाई दुई बोरा युरिया मल किन्नु छ").
- FIND_PRODUCT: user is searching/asking about agro-input products available from vendors.
- FIND_BUYER: user wants to find buyers/traders/demands for their crop (e.g., "मेरो टमाटर किन्ने व्यापारी खोजिदिनुहोस्").
- CREATE_DEMAND: vendor wants to post a buying demand for a crop.
- CHECK_ORDER: user asks about their order status/tracking (e.g., "मेरो अर्डर कहाँ पुग्यो?").
- CANCEL_ORDER: user wants to cancel an existing order.
- GET_MARKET_INFO: user asks for market prices or crop reference rates.
- CONFIRM_ACTION / CANCEL_ACTION: user explicitly confirms or cancels the pending summary.
- SPOILAGE_CHECK / COLLECTIVE_INFO / GENERAL_HELP: informational queries.

Return ONLY valid JSON matching this schema:
{
  "intent": "SELL_CROP" | "BUY_PRODUCT" | "FIND_BUYER" | "FIND_PRODUCT" | "CREATE_DEMAND" | "CHECK_ORDER" | "CANCEL_ORDER" | "GET_MARKET_INFO" | "CONFIRM_ACTION" | "CANCEL_ACTION" | "SPOILAGE_CHECK" | "COLLECTIVE_INFO" | "GENERAL_HELP",
  "fields": {
    "crop": string | null,
    "productQuery": string | null,
    "quantityKg": number | null,
    "quantity": number | null,
    "pricePerKg": number | null,
    "targetPricePerKg": number | null,
    "harvestDate": "YYYY-MM-DD" | "today" | "yesterday" | null,
    "district": string | null,
    "municipality": string | null,
    "farmLocation": string | null,
    "roadDistanceKm": number | null,
    "orderId": string | null,
    "description": string | null
  },
  "replyText": "Short spoken reply in ${lang === 'en' ? 'English' : 'Nepali'}"
}`;
}

function sanitizeExtractedFields(rawFields = {}) {
  const out = {};
  if (rawFields.crop) {
    const normalized = normalizeCrop(rawFields.crop);
    if (normalized) out.crop = normalized;
  }
  if (rawFields.productQuery) {
    out.productQuery = String(rawFields.productQuery).trim();
  }
  const qtyKg = parsePositiveNumber(rawFields.quantityKg);
  if (qtyKg !== null) out.quantityKg = qtyKg;

  const qty = parsePositiveNumber(rawFields.quantity);
  if (qty !== null) out.quantity = qty;

  const price = parsePositiveNumber(rawFields.pricePerKg);
  if (price !== null) out.pricePerKg = price;

  const targetPrice = parsePositiveNumber(rawFields.targetPricePerKg);
  if (targetPrice !== null) out.targetPricePerKg = targetPrice;

  if (rawFields.harvestDate) {
    const d = parseHarvestDate(rawFields.harvestDate);
    if (d) out.harvestDate = d;
  }

  if (rawFields.district) {
    const distRaw = String(rawFields.district).trim();
    const matched = DISTRICTS.find((d) => d.toLowerCase() === distRaw.toLowerCase());
    if (matched) {
      out.district = matched;
    } else {
      const lowerDist = distRaw.toLowerCase();
      const city = CITY_TO_DISTRICT.find((c) => c.terms.some((t) => lowerDist.includes(t.toLowerCase())));
      if (city) {
        out.district = city.district;
        if (city.municipality && !out.municipality) out.municipality = city.municipality;
      }
    }
  }

  if (!out.district && rawFields.municipality) {
    const lowerMun = String(rawFields.municipality).trim().toLowerCase();
    const city = CITY_TO_DISTRICT.find((c) => c.terms.some((t) => lowerMun.includes(t.toLowerCase())));
    if (city) out.district = city.district;
  }

  if (rawFields.municipality) out.municipality = String(rawFields.municipality).trim();
  if (rawFields.farmLocation) out.farmLocation = String(rawFields.farmLocation).trim();
  if (rawFields.description) out.description = String(rawFields.description).trim();
  if (rawFields.orderId) out.orderId = String(rawFields.orderId).trim();

  const distKm = parsePositiveNumber(rawFields.roadDistanceKm);
  if (distKm !== null) out.roadDistanceKm = distKm;

  return out;
}

async function searchRealProducts(query, quantity = 1) {
  const rawQ = String(query || '').trim();
  const filter = { status: 'active' };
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
  const products = await Product.find(filter)
    .populate('vendor', 'name businessName district municipality')
    .sort({ createdAt: -1 })
    .limit(8)
    .lean();

  const qty = Number(quantity) > 0 ? Number(quantity) : 1;
  return products.map((p) => ({
    _id: String(p._id),
    name: p.name,
    category: p.category,
    unit: p.unit || 'bag',
    pricePerUnit: p.pricePerUnit,
    availableQty: p.availableQty,
    district: p.district,
    municipality: p.municipality,
    vendorName: p.vendor?.businessName || p.vendor?.name || 'Vendor',
    logisticsFee: p.logisticsFee ?? null,
    logisticsNote: p.logisticsNote || '',
    pricing: calculateOrderPricing({
      unitPrice: p.pricePerUnit,
      quantity: qty,
      quotedLogisticsFee: p.logisticsFee ?? null,
      logisticsNote: p.logisticsNote || '',
    }),
  }));
}

async function fetchUserOrders(userId) {
  const orders = await Order.find({
    $or: [{ farmer: userId }, { buyer: userId }, { vendor: userId }],
  })
    .populate('listing', 'crop district')
    .populate('product', 'name unit')
    .populate('vendor', 'name businessName')
    .sort({ createdAt: -1 })
    .limit(8)
    .lean();

  return orders.map((o) => ({
    _id: String(o._id),
    shortId: String(o._id).slice(-6),
    orderType: o.orderType || 'listing',
    itemName: o.itemName || o.product?.name || o.listing?.crop || 'Order',
    unit: o.unit || o.product?.unit || 'kg',
    quantityKg: o.quantityKg,
    unitPrice: o.unitPrice || o.pricePerKg,
    productSubtotal: o.productSubtotal,
    transactionFee: o.transactionFee,
    logisticsFee: o.logisticsFee ?? null,
    logisticsStatus: o.logisticsStatus || 'pending',
    totalAmount: o.totalAmount,
    payableSubtotalPlusFee: o.payableSubtotalPlusFee,
    status: o.status,
    paymentStatus: o.paymentStatus,
    vendorName: o.vendor?.businessName || o.vendor?.name || 'Vendor',
    createdAt: o.createdAt,
  }));
}

async function getCollectiveOpportunities(farmerId, crop = null) {
  const [pendingApprovals, openDemands] = await Promise.all([
    CollectiveOrder.find({
      'participants.farmer': farmerId,
      status: 'awaiting_farmer_approval',
    })
      .populate('vendor', 'name businessName')
      .lean(),
    Demand.find({ status: 'open' }).sort({ createdAt: -1 }).limit(50).lean(),
  ]);

  const targetCrop = crop ? normalizeCrop(crop) : null;
  const pooled = new Map();
  for (const d of openDemands) {
    const key = normalizeCrop(d.crop) || String(d.crop || '').toLowerCase();
    if (targetCrop && key !== targetCrop) continue;
    const entry = pooled.get(key) || { crop: key, totalKg: 0, demandCount: 0, districts: new Set() };
    entry.totalKg += Number(d.quantityKg) || 0;
    entry.demandCount += 1;
    if (d.district) entry.districts.add(d.district);
    pooled.set(key, entry);
  }

  return {
    pendingApprovals: pendingApprovals.map((p) => {
      const share = (p.participants || []).find((x) => String(x.farmer) === String(farmerId));
      return {
        id: String(p._id),
        crop: p.crop,
        vendor: p.vendor?.businessName || p.vendor?.name || 'Vendor',
        myQuantityKg: share?.quantityKg || 0,
        approval: share?.approval || 'pending',
        totalKg: p.totalKg,
      };
    }),
    pooledDemands: Array.from(pooled.values()).map((x) => ({
      crop: x.crop,
      totalKg: x.totalKg,
      demandCount: x.demandCount,
      districts: Array.from(x.districts),
    })),
  };
}

function appendMessage(session, role, content, maxMessages = 24) {
  if (!Array.isArray(session.messages)) session.messages = [];
  session.messages.push({ role, content: String(content || '').slice(0, 1200), createdAt: new Date() });
  if (session.messages.length > maxMessages) {
    session.messages = session.messages.slice(-maxMessages);
  }
}

async function createOrResumeSession({ farmerId, sessionId = null, language = 'ne', farmerDistrict = 'Morang', farmerMunicipality = '' }) {
  const lang = language === 'en' ? 'en' : 'ne';
  if (sessionId) {
    const existing = await VoiceCallSession.findOne({ callId: sessionId, farmer: farmerId });
    if (existing && !['ended'].includes(existing.state)) {
      return existing;
    }
  }
  const callId = 'web_' + crypto.randomUUID();
  return VoiceCallSession.create({
    callId,
    provider: 'web_voice',
    channel: 'web_browser',
    farmer: farmerId,
    callerRecognized: true,
    identityVerified: true,
    verificationMethod: 'none',
    language: lang,
    state: 'active',
    draftListing: {
      district: '',
      municipality: farmerMunicipality || '',
    },
    pendingAction: null,
  });
}

async function confirmAndPublishSession({
  session,
  farmerId,
  userRole = 'farmer',
  io = null,
  lang = null,
  createListingFn = createListing,
  createProductOrderFn = createProductOrder,
  cancelOrderFn = cancelOrderForUser,
  createDemandFn = null,
}) {
  const activeLang = lang === 'en' || lang === 'ne' ? lang : session.language || 'ne';

  // Idempotent return if listing already confirmed
  if (session.state === 'confirmed' && session.listing && !session.pendingAction) {
    const msg =
      activeLang === 'en'
        ? 'This listing has already been confirmed and published.'
        : 'यो बाली सूची पहिले नै पुष्टि भएर प्रकाशित भइसकेको छ।';
    return { ok: true, idempotent: true, replyText: msg, listingId: String(session.listing) };
  }

  if (session.state !== 'awaiting_confirmation') {
    const msg =
      activeLang === 'en'
        ? 'Please complete and review all details before confirming.'
        : 'पुष्टि गर्नु अघि कृपया सबै विवरण पूरा गरेर समीक्षा गर्नुहोस्।';
    return { ok: false, status: 409, replyText: msg, error: 'NOT_AWAITING_CONFIRMATION' };
  }

  const pending = session.pendingAction;

  // Execute staged BUY_PRODUCT
  if (pending && pending.type === 'BUY_PRODUCT') {
    try {
      const { order } = await createProductOrderFn({
        productId: pending.productId,
        buyerId: farmerId,
        quantity: pending.quantity,
        source: 'web_voice',
        voiceCallId: session.callId,
        io,
      });
      if (!order || !(order._id || order.id)) {
        throw new Error('Database did not confirm the saved order ID.');
      }
      session.state = 'confirmed';
      session.confirmedAt = new Date();
      session.pendingAction = null;
      await session.save();

      const shortId = String(order._id || order.id).slice(-6);
      const msg =
        activeLang === 'en'
          ? `Order #${shortId} confirmed! ${pending.quantity} ${pending.unit} of ${pending.productName} has been ordered.`
          : `अर्डर #${shortId} पुष्टि भयो! ${pending.productName} (${pending.quantity} ${pending.unit}) को अर्डर सफलतापूर्वक दर्ता भएको छ।`;
      return { ok: true, replyText: msg, createdOrder: order, actionType: 'BUY_PRODUCT' };
    } catch (err) {
      return {
        ok: false,
        status: err.status || 500,
        replyText:
          activeLang === 'en'
            ? `Could not place order: ${err.message}`
            : `अर्डर गर्न सकिएन: ${err.message}`,
        error: err.message,
      };
    }
  }

  // Execute staged CREATE_DEMAND
  if (pending && pending.type === 'CREATE_DEMAND') {
    if (userRole !== 'vendor') {
      return {
        ok: false,
        status: 403,
        replyText:
          activeLang === 'en'
            ? 'Only vendor accounts can publish crop buying demands.'
            : 'खरिद माग प्रकाशित गर्न व्यापारी खाता आवश्यक पर्छ।',
        error: 'FORBIDDEN',
      };
    }
    try {
      const demand = createDemandFn
        ? await createDemandFn(pending)
        : await Demand.create({
            vendor: farmerId,
            crop: pending.crop,
            quantityKg: pending.quantityKg,
            targetPricePerKg: pending.targetPricePerKg ?? null,
            district: pending.district || 'Morang',
            notes: pending.notes || 'Created via voice assistant',
          });
      session.state = 'confirmed';
      session.confirmedAt = new Date();
      session.pendingAction = null;
      await session.save();

      const msg =
        activeLang === 'en'
          ? `Confirmed! Your buying demand for ${demand.quantityKg} kg of ${demand.crop} is now open.`
          : `पुष्टि भयो! तपाईंको ${demand.quantityKg} किलो ${cropDisplay(demand.crop, 'ne')} को खरिद माग प्रकाशित भएको छ।`;
      return { ok: true, replyText: msg, createdDemand: demand, actionType: 'CREATE_DEMAND' };
    } catch (err) {
      return {
        ok: false,
        status: 500,
        replyText:
          activeLang === 'en'
            ? `Could not create demand: ${err.message}`
            : `खरिद माग सुरक्षित गर्न सकिएन: ${err.message}`,
        error: err.message,
      };
    }
  }

  // Execute staged CANCEL_ORDER
  if (pending && pending.type === 'CANCEL_ORDER') {
    try {
      const cancelled = await cancelOrderFn({
        orderId: pending.orderId,
        userId: farmerId,
        io,
      });
      session.state = 'confirmed';
      session.confirmedAt = new Date();
      session.pendingAction = null;
      await session.save();

      const shortId = String(cancelled._id || pending.orderId).slice(-6);
      const msg =
        activeLang === 'en'
          ? `Order #${shortId} has been cancelled.`
          : `अर्डर #${shortId} सफलतापूर्वक रद्द गरिएको छ।`;
      return { ok: true, replyText: msg, cancelledOrder: cancelled, actionType: 'CANCEL_ORDER' };
    } catch (err) {
      return {
        ok: false,
        status: err.status || 400,
        replyText:
          activeLang === 'en'
            ? `Could not cancel order: ${err.message}`
            : `अर्डर रद्द गर्न सकिएन: ${err.message}`,
        error: err.message,
      };
    }
  }

  // Default: Execute staged SELL_CROP (listing creation)
  const draft = session.draftListing || {};
  try {
    const { item, idempotent } = await createListingFn({
      farmerId,
      input: {
        crop: draft.crop,
        quantityKg: draft.quantityKg,
        pricePerKg: draft.pricePerKg,
        harvestDate: draft.harvestDate,
        district: draft.district,
        municipality: draft.municipality,
        farmLocation: draft.farmLocation,
        roadDistanceKm: draft.roadDistanceKm,
        description: draft.description,
      },
      source: 'web_voice',
      voiceCallId: session.callId,
      confirmedAt: new Date(),
      io,
    });

    if (!item || !(item._id || item.id)) {
      throw new Error('Database did not confirm the saved listing ID.');
    }

    session.state = 'confirmed';
    session.confirmedAt = new Date();
    session.listing = item._id || item.id;
    await session.save();

    const savedId = String(item._id || item.id);
    const msg =
      activeLang === 'en'
        ? `Confirmed! Your listing for ${item.quantityKg} kg of ${item.crop} at NPR ${item.pricePerKg}/kg is now live in the marketplace.`
        : `पुष्टि भयो! तपाईंको ${item.quantityKg} किलो ${cropDisplay(item.crop, 'ne')} प्रति किलो ${item.pricePerKg} रुपैयाँमा बजारमा प्रकाशित भएको छ।`;

    return { ok: true, idempotent, replyText: msg, listing: item, listingId: savedId, actionType: 'SELL_CROP' };
  } catch (err) {
    const errMsg =
      err instanceof ListingValidationError
        ? activeLang === 'en'
          ? `Could not publish listing: ${err.message}`
          : `सूची प्रकाशित गर्न सकिएन: ${err.message}`
        : activeLang === 'en'
        ? 'Could not save the listing to the database right now. Your draft is still saved—please try again.'
        : 'डाटाबेसमा सूची सुरक्षित गर्न सकिएन। तपाईंको मस्यौदा सुरक्षित छ, कृपया फेरि प्रयास गर्नुहोस्।';
    return { ok: false, status: err.status || 500, replyText: errMsg, error: err.message };
  }
}

async function cancelSessionDraft({ session, lang = null }) {
  const activeLang = lang === 'en' || lang === 'ne' ? lang : session.language || 'ne';
  session.state = 'cancelled';
  session.confirmationSummary = '';
  session.pendingAction = null;
  await session.save();
  return {
    ok: true,
    replyText:
      activeLang === 'en'
        ? 'Okay, this pending action has been cancelled. Nothing was changed.'
        : 'हुन्छ, यो अनुरोध रद्द गरियो। बजारमा केही परिवर्तन भएको छैन।',
  };
}

/**
 * Processes one conversational turn (from Groq Whisper transcript or text).
 */
async function handleConversationTurn({
  session,
  farmer,
  userText,
  language = null,
  io = null,
  synthesizeTts = true,
  deps = {},
}) {
  const trimmed = String(userText || '').trim();
  // Persistent Nepali-first language policy:
  // Default is 'ne'. Stay in 'ne' unless explicit English is requested or caller explicitly passes language === 'en'.
  let activeLang = session.language || 'ne';
  if (isExplicitEnglishRequest(trimmed) || language === 'en') {
    activeLang = 'en';
  } else if (isExplicitNepaliRequest(trimmed) || hasDevanagari(trimmed) || language === 'ne') {
    activeLang = 'ne';
  }
  session.language = activeLang;
  if (!trimmed) {
    const emptyReply =
      activeLang === 'en'
        ? 'I could not hear anything clearly. Please tap the microphone and speak again.'
        : 'मैले स्पष्ट सुन्न सकिनँ। कृपया माइक थिचेर फेरि बोल्नुहोस्।';
    return {
      replyText: emptyReply,
      intent: 'GENERAL_HELP',
      sessionState: session.state,
      draftListing: session.draftListing,
      pendingAction: session.pendingAction || null,
      confirmationSummary: session.confirmationSummary,
      buyerMatches: [],
      productResults: [],
      orderResults: [],
      collectiveInfo: null,
      marketInfo: null,
      spoilageInfo: null,
      publishedListing: null,
      createdOrder: null,
      createdDemand: null,
      cancelledOrder: null,
      tts: { available: false, reason: 'skipped', audioBase64: null, mimeType: null },
    };
  }

  const chatJsonFn = deps.chatJson || ollamaClient.chatJson;
  const findDemandsFn = deps.findMatchingDemands || findMatchingDemands;
  const searchProductsFn = deps.searchProducts || searchRealProducts;
  const fetchOrdersFn = deps.fetchOrders || fetchUserOrders;
  const getCollectiveFn = deps.getCollectiveOpportunities || getCollectiveOpportunities;
  const createListingFn = deps.createListing || createListing;
  const createProductOrderFn = deps.createProductOrder || createProductOrder;
  const cancelOrderFn = deps.cancelOrder || cancelOrderForUser;
  const ttsFn = deps.synthesizeSpeech || elevenLabsTts.synthesizeSpeech;

  appendMessage(session, 'user', trimmed);

  let publishedListing = null;
  let createdOrder = null;
  let createdDemand = null;
  let cancelledOrder = null;
  let buyerMatches = [];
  let productResults = [];
  let orderResults = [];
  let collectiveInfo = null;
  let marketInfo = null;
  let spoilageInfo = null;
  let replyText = '';
  let intent = 'GENERAL_HELP';

  const userId = farmer._id || farmer.id;
  const userRole = farmer.role || 'farmer';

  // Fast deterministic safety check for explicit confirm/cancel when awaiting confirmation
  if (session.state === 'awaiting_confirmation' && isExplicitConfirmUtterance(trimmed)) {
    intent = 'CONFIRM_ACTION';
    const result = await confirmAndPublishSession({
      session,
      farmerId: userId,
      userRole,
      io,
      lang: activeLang,
      createListingFn,
      createProductOrderFn,
      cancelOrderFn,
    });
    replyText = result.replyText;
    publishedListing = result.listing || null;
    createdOrder = result.createdOrder || null;
    createdDemand = result.createdDemand || null;
    cancelledOrder = result.cancelledOrder || null;
  } else if (
    session.state === 'awaiting_confirmation' &&
    isExplicitCancelUtterance(trimmed)
  ) {
    intent = 'CANCEL_ACTION';
    const result = await cancelSessionDraft({ session, lang: activeLang });
    replyText = result.replyText;
  } else {
    // Call local Ollama (Qwen 2.5 7B) for structured intent + entity extraction
    const marketPrices = market.getPrices();
    const systemPrompt = buildSystemPrompt({ farmer, session, marketPrices, lang: activeLang });
    const history = (session.messages || []).slice(-10).map((m) => ({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: m.content,
    }));

    let llmParsed;
    try {
      const llmRes = await chatJsonFn({
        messages: [{ role: 'system', content: systemPrompt }, ...history],
      });
      llmParsed = llmRes.parsed;
    } catch (err) {
      const fallback =
        err.code === 'OLLAMA_TIMEOUT'
          ? activeLang === 'en'
            ? 'The local AI took too long to respond. Please try a shorter sentence.'
            : 'स्थानीय एआईले जवाफ दिन ढिला गर्यो। कृपया छोटो वाक्यमा फेरि प्रयास गर्नुहोस्।'
          : err.code === 'OLLAMA_MODEL_MISSING'
          ? activeLang === 'en'
            ? 'Qwen 2.5 7B is not installed in Ollama yet. Please ask the operator to run ollama pull qwen2.5:7b.'
            : 'ओलामामा Qwen 2.5 7B मोडेल इन्स्टल भएको छैन।'
          : activeLang === 'en'
          ? 'Could not process that request with the local AI right now. Please try again.'
          : 'अहिले स्थानीय एआईबाट अनुरोध पूरा गर्न सकिएन। कृपया फेरि प्रयास गर्नुहोस्।';
      appendMessage(session, 'assistant', fallback);
      await session.save();
      const tts = synthesizeTts ? await ttsFn({ text: fallback }) : { available: false, reason: 'skipped' };
      return {
        replyText: fallback,
        intent: 'error',
        errorCode: err.code || 'OLLAMA_ERROR',
        sessionState: session.state,
        draftListing: session.draftListing,
        pendingAction: session.pendingAction || null,
        confirmationSummary: session.confirmationSummary,
        buyerMatches,
        productResults,
        orderResults,
        collectiveInfo,
        marketInfo,
        spoilageInfo,
        publishedListing,
        createdOrder,
        createdDemand,
        cancelledOrder,
        tts,
      };
    }

    intent = INTENT_ALIASES[llmParsed.intent] || 'GENERAL_HELP';
    const fields = sanitizeExtractedFields(llmParsed.fields || {});

    if (intent === 'CONFIRM_ACTION') {
      if (session.state === 'awaiting_confirmation' && isExplicitConfirmUtterance(trimmed)) {
        const result = await confirmAndPublishSession({
          session,
          farmerId: userId,
          userRole,
          io,
          lang: activeLang,
          createListingFn,
          createProductOrderFn,
          cancelOrderFn,
        });
        replyText = result.replyText;
        publishedListing = result.listing || null;
        createdOrder = result.createdOrder || null;
        createdDemand = result.createdDemand || null;
        cancelledOrder = result.cancelledOrder || null;
      } else {
        replyText =
          session.state === 'awaiting_confirmation' && session.confirmationSummary
            ? session.confirmationSummary
            : activeLang === 'en'
            ? 'Please review the details and clearly say "confirm" or tap the green Confirm button.'
            : 'कृपया विवरण हेरेर स्पष्ट रूपमा "पुष्टि गर्नुहोस्" भन्नुहोस् वा तलको हरियो बटन थिच्नुहोस्।';
      }
    } else if (intent === 'CANCEL_ACTION') {
      const result = await cancelSessionDraft({ session, lang: activeLang });
      replyText = result.replyText;
    } else if (intent === 'FIND_PRODUCT' || intent === 'BUY_PRODUCT') {
      const query = fields.productQuery || fields.crop || trimmed;
      const qty = fields.quantity || fields.quantityKg || null;
      productResults = await searchProductsFn(query, qty || 1);

      if (!productResults.length) {
        replyText =
          activeLang === 'en'
            ? `No active vendor products matched "${query}". Please try another product name.`
            : `"${query}" सँग मिल्ने कुनै सामग्री अहिले बजारमा उपलब्ध छैन। कृपया अर्को नाम प्रयास गर्नुहोस्।`;
      } else if (intent === 'FIND_PRODUCT' || !qty || productResults.length > 1) {
        // Show real products with full pricing breakdown; let user pick product & quantity
        const first = productResults[0];
        if (productResults.length === 1 && !qty) {
          replyText =
            activeLang === 'en'
              ? `Found ${first.name} from ${first.vendorName} at NPR ${first.pricePerUnit}/${first.unit} (${first.availableQty} available). How many ${first.unit} would you like to order?`
              : `${first.vendorName} बाट ${first.name} रु ${first.pricePerUnit}/${first.unit} मा उपलब्ध छ (${first.availableQty} ${first.unit} बाँकी)। कति ${first.unit} किन्ने हो?`;
        } else {
          replyText =
            activeLang === 'en'
              ? `Found ${productResults.length} matching product(s) with full price breakdown on screen. Tap a product and confirm quantity to order.`
              : `तपाईंको खोज अनुसार ${productResults.length} वटा सामग्री भेटियो। स्क्रिनमा मूल्य, ढुवानी शुल्क र २% सेवा शुल्क हेरेर सामग्री छान्नुहोस्।`;
        }
      } else {
        const chosen = productResults[0];
        if (qty > chosen.availableQty) {
          replyText =
            activeLang === 'en'
              ? `Only ${chosen.availableQty} ${chosen.unit} of ${chosen.name} is available right now. Please choose a smaller quantity.`
              : `${chosen.name} अहिले जम्मा ${chosen.availableQty} ${chosen.unit} मात्र बाँकी छ। कृपया त्यति वा कम परिमाण भन्नुहोस्।`;
        } else {
          const pricing = calculateOrderPricing({
            unitPrice: chosen.pricePerUnit,
            quantity: qty,
            quotedLogisticsFee: chosen.logisticsFee ?? null,
            logisticsNote: chosen.logisticsNote || '',
          });
          const action = {
            type: 'BUY_PRODUCT',
            productId: chosen._id,
            productName: chosen.name,
            vendorName: chosen.vendorName,
            unit: chosen.unit,
            quantity: qty,
            pricing,
          };
          session.pendingAction = action;
          session.state = 'awaiting_confirmation';
          session.confirmationRequestedAt = new Date();
          session.confirmationSummary = buildProductOrderSummary(action, activeLang);
          replyText = session.confirmationSummary;
        }
      }
    } else if (intent === 'CHECK_ORDER') {
      orderResults = await fetchOrdersFn(userId);
      if (fields.orderId) {
        const needle = fields.orderId.toLowerCase();
        const filtered = orderResults.filter(
          (o) => o._id.toLowerCase().includes(needle) || o.shortId.toLowerCase().includes(needle)
        );
        if (filtered.length) orderResults = filtered;
      }
      if (!orderResults.length) {
        replyText =
          activeLang === 'en'
            ? 'You do not have any orders in the marketplace yet.'
            : 'तपाईंको अहिलेसम्म कुनै पनि अर्डर भेटिएन।';
      } else {
        const latest = orderResults[0];
        const totalText =
          latest.totalAmount !== null
            ? `NPR ${latest.totalAmount}`
            : `NPR ${latest.payableSubtotalPlusFee || latest.productSubtotal || 0} (delivery pending)`;
        replyText =
          activeLang === 'en'
            ? `You have ${orderResults.length} order(s). Latest order #${latest.shortId}: ${latest.itemName} (${latest.quantityKg} ${latest.unit}), status is "${latest.status}", total ${totalText}.`
            : `तपाईंको ${orderResults.length} वटा अर्डर छ। पछिल्लो अर्डर #${latest.shortId}: ${latest.itemName} (${latest.quantityKg} ${latest.unit}), स्थिति "${latest.status}" रहेको छ।`;
      }
    } else if (intent === 'CANCEL_ORDER') {
      const orders = await fetchOrdersFn(userId);
      orderResults = orders;
      const eligible = orders.filter((o) => !['completed', 'cancelled'].includes(o.status));
      if (!eligible.length) {
        replyText =
          activeLang === 'en'
            ? 'You have no active or pending orders eligible for cancellation.'
            : 'तपाईंको रद्द गर्न मिल्ने कुनै पनि सक्रिय अर्डर छैन।';
      } else {
        let target = eligible[0];
        if (fields.orderId) {
          const needle = fields.orderId.toLowerCase();
          const match = eligible.find(
            (o) => o._id.toLowerCase().includes(needle) || o.shortId.toLowerCase().includes(needle)
          );
          if (match) target = match;
        }
        const action = {
          type: 'CANCEL_ORDER',
          orderId: target._id,
          itemName: target.itemName,
          quantityKg: target.quantityKg,
          unit: target.unit,
          status: target.status,
          totalAmount: target.totalAmount,
        };
        session.pendingAction = action;
        session.state = 'awaiting_confirmation';
        session.confirmationRequestedAt = new Date();
        session.confirmationSummary = buildCancelOrderSummary(action, activeLang);
        replyText = session.confirmationSummary;
      }
    } else if (intent === 'CREATE_DEMAND') {
      if (userRole !== 'vendor') {
        replyText =
          activeLang === 'en'
            ? 'Buying demands are created by vendor accounts. If you want to buy fertilizer or seeds, please ask to buy a product.'
            : 'बाली खरिद माग व्यापारी खाताबाट मात्र राख्न मिल्छ। यदि तपाईं मल वा बीउ किन्न चाहनुहुन्छ भने सामग्रीको नाम भन्नुहोस्।';
      } else {
        const crop = fields.crop;
        const qty = fields.quantityKg || fields.quantity;
        if (!crop || !qty) {
          replyText =
            activeLang === 'en'
              ? 'Please specify the crop and quantity in kg for your buying demand.'
              : 'कृपया कुन बाली र कति किलो खरिद माग राख्ने हो भन्नुहोस्।';
        } else {
          const action = {
            type: 'CREATE_DEMAND',
            crop,
            quantityKg: qty,
            targetPricePerKg: fields.targetPricePerKg || fields.pricePerKg || null,
            district: fields.district || farmer?.district || 'Morang',
          };
          session.pendingAction = action;
          session.state = 'awaiting_confirmation';
          session.confirmationRequestedAt = new Date();
          session.confirmationSummary = buildDemandSummary(action, activeLang);
          replyText = session.confirmationSummary;
        }
      }
    } else if (intent === 'MARKET_PRICE') {
      const targetCrop = fields.crop || session.draftListing?.crop;
      const band = targetCrop ? market.band(targetCrop) : null;
      if (band) {
        marketInfo = { ...band, isDemoData: true };
        replyText =
          activeLang === 'en'
            ? `Demo reference price for ${band.crop} in Biratnagar is NPR ${band.min} to ${band.max}/kg (typical NPR ${band.typical}/kg). Note: this is illustrative demo data, not a live quote.`
            : `विराटनगरको डेमो सन्दर्भ मूल्यअनुसार ${cropDisplay(band.crop, 'ne')} प्रति किलो ${band.min} देखि ${band.max} रुपैयाँ (सामान्य ${band.typical} रुपैयाँ) छ। नोट: यो डेमो सन्दर्भ मूल्य हो, प्रत्यक्ष बजार दर होइन।`;
      } else {
        const all = Object.entries(market.getPrices().prices || {})
          .map(([c, [min, , max]]) => `${cropDisplay(c, activeLang)}: ${min}-${max}`)
          .join(', ');
        marketInfo = { isDemoData: true, prices: market.getPrices().prices };
        replyText =
          activeLang === 'en'
            ? `Biratnagar demo reference prices (NPR/kg, not live quotes): ${all}.`
            : `विराटनगर डेमो सन्दर्भ मूल्य (प्रतिकिलो रुपैयाँ, प्रत्यक्ष दर होइन): ${all}।`;
      }
    } else if (intent === 'FIND_BUYER') {
      const targetCrop = fields.crop || session.draftListing?.crop;
      if (!targetCrop) {
        replyText =
          activeLang === 'en'
            ? 'Which crop do you want to find buyers for?'
            : 'तपाईं कुन बालीका लागि खरिदकर्ता खोज्न चाहनुहुन्छ?';
      } else {
        const band = market.band(targetCrop);
        buyerMatches = await findDemandsFn({
          crop: targetCrop,
          pricePerKg: fields.pricePerKg || session.draftListing?.pricePerKg || null,
          fallbackTypicalPrice: band?.typical || null,
        });
        if (buyerMatches.length) {
          const top = buyerMatches
            .slice(0, 2)
            .map((m) => `${m.vendor} (${m.quantityKg} kg)`)
            .join(', ');
          replyText =
            activeLang === 'en'
              ? `Found ${buyerMatches.length} open vendor demand(s) for ${targetCrop}: ${top}. You can view details on screen.`
              : `${cropDisplay(targetCrop, 'ne')} को लागि ${buyerMatches.length} वटा खुला व्यापारी माग भेटियो: ${top}। थप विवरण स्क्रिनमा हेर्नुहोस्।`;
        } else {
          replyText =
            activeLang === 'en'
              ? `There are no open vendor demands for ${targetCrop} right now.`
              : `अहिले ${cropDisplay(targetCrop, 'ne')} को लागि व्यापारीहरूको खुला माग छैन।`;
        }
      }
    } else if (intent === 'SPOILAGE_CHECK') {
      const targetCrop = fields.crop || session.draftListing?.crop || 'tomato';
      const targetDate = fields.harvestDate || session.draftListing?.harvestDate || new Date().toISOString().slice(0, 10);
      const targetDistrict = fields.district || session.draftListing?.district || farmer?.district || 'Morang';
      const km = fields.roadDistanceKm || ROAD_KM_BY_DISTRICT[targetDistrict] || 25;
      spoilageInfo = assess(targetCrop, targetDate, km);
      replyText =
        activeLang === 'en'
          ? `Freshness risk for ${targetCrop} (${km} km to Biratnagar): ${spoilageInfo.risk}, about ${spoilageInfo.remainingDays} shelf-life days remaining. ${spoilageInfo.reason}`
          : `${cropDisplay(targetCrop, 'ne')} (${km} किमी दूरी) को ताजापन जोखिम: ${spoilageInfo.risk}, अनुमानित ${spoilageInfo.remainingDays} दिन भण्डारण अवधि बाँकी छ। ${spoilageInfo.reasonNe}`;
    } else if (intent === 'COLLECTIVE_INFO') {
      const targetCrop = fields.crop || session.draftListing?.crop || null;
      collectiveInfo = await getCollectiveFn(userId, targetCrop);
      const pendingCount = collectiveInfo.pendingApprovals.length;
      const pooledSummary = collectiveInfo.pooledDemands
        .slice(0, 2)
        .map((p) => `${cropDisplay(p.crop, activeLang)}: ${p.totalKg} kg (${p.demandCount} requests)`)
        .join(', ');
      if (activeLang === 'en') {
        replyText = `Collective selling lets multiple farmers combine produce to fill large vendor orders. You currently have ${pendingCount} pending approval request(s).${pooledSummary ? ` Open pooled demand: ${pooledSummary}.` : ''} Approvals require your explicit review in the Orders tab.`;
      } else {
        replyText = `सामूहिक बिक्रीमा धेरै किसान मिलेर व्यापारीको ठूलो माग पूरा गर्न सकिन्छ। तपाईंको ${pendingCount} वटा सामूहिक स्वीकृति अनुरोध बाँकी छ।${pooledSummary ? ` खुला माग: ${pooledSummary}।` : ''} स्वीकृत गर्न अर्डर ट्याबमा गएर समीक्षा गर्नुहोस्।`;
      }
    } else if (intent === 'SELL_CROP' || Object.keys(fields).length > 0) {
      session.pendingAction = null;
      if (session.state === 'cancelled' || session.state === 'confirmed') {
        session.state = 'active';
        session.draftListing = {
          district: DISTRICTS.includes(farmer?.district) ? farmer.district : 'Morang',
          municipality: farmer?.municipality || '',
        };
        session.confirmationSummary = '';
        session.listing = null;
      }

      const currentDraft = session.draftListing?.toObject ? session.draftListing.toObject() : { ...(session.draftListing || {}) };
      const merged = { ...currentDraft, ...fields };

      // Also infer city/district from the raw user text if LLM missed it
      if (!merged.district) {
        const lowerTrimmed = trimmed.toLowerCase();
        const cityMatch = CITY_TO_DISTRICT.find((c) => c.terms.some((t) => lowerTrimmed.includes(t.toLowerCase())));
        if (cityMatch) {
          merged.district = cityMatch.district;
          if (cityMatch.municipality && !merged.municipality) merged.municipality = cityMatch.municipality;
        }
      }

      if (!merged.municipality && farmer?.municipality) {
        merged.municipality = farmer.municipality;
      }

      if (fields.crop && !isSupportedCrop(fields.crop)) {
        session.draftListing = merged;
        session.draftListing.crop = '';
        replyText =
          activeLang === 'en'
            ? `Sorry, "${fields.crop}" does not have a Biratnagar reference price yet. Supported crops are: ${SUPPORTED_CROPS.join(', ')}.`
            : `माफ गर्नुहोस्, "${fields.crop}" को विराटनगर सन्दर्भ मूल्य उपलब्ध छैन। उपलब्ध बालीहरू: गोलभेँडा, आलु, काउली, बन्दा, प्याज, साग, काँक्रो र गाजर।`;
      } else {
        const band = merged.crop ? market.band(merged.crop) : null;
        if (band) {
          merged.suggestedPrice = band;
          marketInfo = { ...band, isDemoData: true };
        }

        if (band && merged.pricePerKg && (merged.pricePerKg < band.min || merged.pricePerKg > band.max)) {
          const invalidPrice = merged.pricePerKg;
          merged.pricePerKg = null;
          session.draftListing = merged;
          session.state = 'active';
          session.confirmationSummary = '';
          replyText =
            activeLang === 'en'
              ? `NPR ${invalidPrice}/kg is outside the Biratnagar demo reference band for ${band.crop} (NPR ${band.min}–${band.max}/kg). Please choose a price inside this range.`
              : `प्रति किलो ${invalidPrice} रुपैयाँ विराटनगर डेमो सन्दर्भ सीमा (${band.min} देखि ${band.max} रुपैयाँ) बाहिर छ। कृपया यही सीमाभित्र मूल्य भन्नुहोस्।`;
        } else {
          if (merged.crop && merged.harvestDate) {
            const roadKm = merged.roadDistanceKm || ROAD_KM_BY_DISTRICT[merged.district] || 25;
            merged.roadDistanceKm = roadKm;
            merged.spoilageRisk = assess(merged.crop, merged.harvestDate, roadKm);
            spoilageInfo = merged.spoilageRisk;
          }

          session.draftListing = merged;
          const missing = getMissingDraftFields(merged);
          if (missing.length > 0) {
            session.state = 'active';
            session.confirmationSummary = '';
            const llmReply = String(llmParsed.replyText || '').trim();
            const cleanNepali =
              activeLang === 'ne' &&
              hasDevanagari(llmReply) &&
              !HINDI_SLIP_PATTERN.test(llmReply);
            const useLlmReply = llmReply && (activeLang === 'en' || cleanNepali);
            replyText = useLlmReply ? llmReply : buildMissingFieldPrompt(missing, merged, activeLang);
          } else {
            try {
              validateListingInput(merged);
              session.state = 'awaiting_confirmation';
              session.confirmationRequestedAt = new Date();
              session.confirmationSummary = buildConfirmationSummary(merged, activeLang);
              replyText = session.confirmationSummary;
              // Also surface matching buyers for this crop automatically
              buyerMatches = await findDemandsFn({
                crop: merged.crop,
                pricePerKg: merged.pricePerKg,
                fallbackTypicalPrice: band?.typical || null,
              }).catch(() => []);
            } catch (err) {
              session.state = 'active';
              session.confirmationSummary = '';
              replyText =
                activeLang === 'en'
                  ? `Please check this detail: ${err.message}`
                  : `कृपया विवरण सच्याउनुहोस्: ${err.message}`;
            }
          }
        }
      }
    } else {
      replyText =
        String(llmParsed.replyText || '').trim() ||
        (activeLang === 'en'
          ? 'I can help you sell crops, buy fertilizers or seeds, find buyers, check or cancel orders, and check Biratnagar demo prices.'
          : 'म तपाईंलाई बाली बेच्न, मल/बीउ किन्न, खरिदकर्ता खोज्न, अर्डर जाँच्न वा रद्द गर्न र मूल्य हेर्न सहयोग गर्न सक्छु।');
    }
  }

  appendMessage(session, 'assistant', replyText);
  await session.save();

  const tts = synthesizeTts ? await ttsFn({ text: replyText }) : { available: false, reason: 'skipped', audioBase64: null, mimeType: null };

  return {
    replyText,
    intent,
    sessionState: session.state,
    draftListing: session.draftListing,
    pendingAction: session.pendingAction || null,
    confirmationSummary: session.confirmationSummary,
    buyerMatches,
    productResults,
    orderResults,
    collectiveInfo,
    marketInfo,
    spoilageInfo,
    publishedListing,
    createdOrder,
    createdDemand,
    cancelledOrder,
    tts,
  };
}

async function startVoiceCall({
  farmerId,
  farmerName = '',
  language = 'ne',
  farmerDistrict = 'Morang',
  farmerMunicipality = '',
  synthesizeTts = true,
  deps = {},
}) {
  // Voice calls always start in natural, simple Nepali by default
  const activeLang = 'ne';
  const session = await createOrResumeSession({
    farmerId,
    sessionId: null,
    language: activeLang,
    farmerDistrict,
    farmerMunicipality,
  });

  const greetingText =
    'नमस्कार! किसानमित्रमा तपाईंलाई स्वागत छ। म तपाईंको कृषि सहायक हुँ। आज म तपाईंलाई कसरी सहयोग गर्न सक्छु?';

  appendMessage(session, 'assistant', greetingText);
  await session.save();

  const ttsFn = deps.synthesizeSpeech || elevenLabsTts.synthesizeSpeech;
  const tts = synthesizeTts
    ? await ttsFn({ text: greetingText })
    : { available: false, reason: 'skipped', audioBase64: null, mimeType: null };

  return {
    sessionId: session.callId,
    state: session.state,
    language: session.language,
    greetingText,
    tts,
  };
}

async function endVoiceCall({ sessionId, farmerId, durationSeconds = null }) {
  const session = await VoiceCallSession.findOne({ callId: sessionId, farmer: farmerId });
  if (!session) return { ok: false, status: 404, error: 'Voice session not found.' };
  session.state = 'ended';
  session.endedAt = new Date();
  if (Number.isFinite(Number(durationSeconds)) && Number(durationSeconds) >= 0) {
    session.durationSeconds = Math.round(Number(durationSeconds));
  }
  await session.save();
  return { ok: true, sessionId: session.callId, state: session.state, durationSeconds: session.durationSeconds };
}

module.exports = {
  normalizeDigits,
  parsePositiveNumber,
  parseHarvestDate,
  isExplicitConfirmUtterance,
  isExplicitCancelUtterance,
  getMissingDraftFields,
  buildConfirmationSummary,
  sanitizeExtractedFields,
  searchRealProducts,
  fetchUserOrders,
  getCollectiveOpportunities,
  createOrResumeSession,
  startVoiceCall,
  endVoiceCall,
  confirmAndPublishSession,
  cancelSessionDraft,
  handleConversationTurn,
};
