// Canonical crop alias mapper for the 8 supported Biratnagar reference crops.
// Supports English singular/plural, common synonyms, transliterated Nepali, and Devanagari.

const SUPPORTED_CROPS = [
  'tomato',
  'potato',
  'cauliflower',
  'cabbage',
  'onion',
  'leafy greens',
  'cucumber',
  'carrot',
];

const CROP_ALIASES = new Map([
  // Tomato
  ['tomato', 'tomato'],
  ['tomatoes', 'tomato'],
  ['tamatar', 'tomato'],
  ['golbheda', 'tomato'],
  ['गोलभेँडा', 'tomato'],
  ['गोलभेडा', 'tomato'],
  ['टमाटर', 'tomato'],

  // Potato
  ['potato', 'potato'],
  ['potatoes', 'potato'],
  ['alu', 'potato'],
  ['aloo', 'potato'],
  ['आलु', 'potato'],

  // Cauliflower
  ['cauliflower', 'cauliflower'],
  ['cauliflowers', 'cauliflower'],
  ['kauli', 'cauliflower'],
  ['kobi', 'cauliflower'],
  ['gobi', 'cauliflower'],
  ['काउली', 'cauliflower'],
  ['फूलगोभी', 'cauliflower'],

  // Cabbage
  ['cabbage', 'cabbage'],
  ['cabbages', 'cabbage'],
  ['banda', 'cabbage'],
  ['bandakobi', 'cabbage'],
  ['बन्दा', 'cabbage'],
  ['बन्दाकोपी', 'cabbage'],
  ['बन्दागोभी', 'cabbage'],

  // Onion
  ['onion', 'onion'],
  ['onions', 'onion'],
  ['pyaj', 'onion'],
  ['pyaz', 'onion'],
  ['प्याज', 'onion'],

  // Leafy greens
  ['leafy greens', 'leafy greens'],
  ['leafy green', 'leafy greens'],
  ['greens', 'leafy greens'],
  ['green', 'leafy greens'],
  ['saag', 'leafy greens'],
  ['sag', 'leafy greens'],
  ['rayo', 'leafy greens'],
  ['spinach', 'leafy greens'],
  ['palungo', 'leafy greens'],
  ['साग', 'leafy greens'],
  ['रायो', 'leafy greens'],
  ['रायो साग', 'leafy greens'],
  ['पालुंगो', 'leafy greens'],
  ['हरियो साग', 'leafy greens'],

  // Cucumber
  ['cucumber', 'cucumber'],
  ['cucumbers', 'cucumber'],
  ['kakro', 'cucumber'],
  ['kankro', 'cucumber'],
  ['काँक्रो', 'cucumber'],
  ['काक्रो', 'cucumber'],
  ['खीरा', 'cucumber'],

  // Carrot
  ['carrot', 'carrot'],
  ['carrots', 'carrot'],
  ['gajar', 'carrot'],
  ['गाजर', 'carrot'],
]);

/**
 * Normalizes a crop string to one of the canonical names if recognized,
 * otherwise returns the cleaned lowercase string.
 */
function normalizeCrop(input) {
  const cleaned = String(input || '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!cleaned) return '';
  if (CROP_ALIASES.has(cleaned)) return CROP_ALIASES.get(cleaned);

  // Strip trailing 's' only for simple English plurals
  const singular = cleaned.endsWith('s') && cleaned.length > 3 ? cleaned.slice(0, -1) : cleaned;
  if (CROP_ALIASES.has(singular)) return CROP_ALIASES.get(singular);

  return cleaned;
}

function isSupportedCrop(input) {
  return SUPPORTED_CROPS.includes(normalizeCrop(input));
}

function cropsMatch(a, b) {
  const na = normalizeCrop(a);
  const nb = normalizeCrop(b);
  return Boolean(na) && na === nb;
}

module.exports = { SUPPORTED_CROPS, normalizeCrop, isSupportedCrop, cropsMatch };
