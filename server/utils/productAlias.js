// Canonical aliases for agricultural input products (fertilizer, seeds, tools, etc.)
// Helps Nepali / mixed Nepali-English voice queries match real MongoDB Product documents.

const PRODUCT_ALIASES = [
  { key: 'fertilizer', terms: ['fertilizer', 'fertiliser', 'urea', 'dap', 'npk', 'potash', 'compost', 'मल', 'युरिया', 'डिएपी', 'डि.ए.पी', 'रसायनिक मल', 'प्राङ्गारिक मल'] },
  { key: 'seed', terms: ['seed', 'seeds', 'बीउ', 'बिउ', 'धानको बीउ', 'तरकारीको बीउ'] },
  { key: 'pesticide', terms: ['pesticide', 'insecticide', 'fungicide', 'विषादी', 'औषधि', 'कीटनाशक'] },
  { key: 'tool', terms: ['tool', 'tools', 'sprayer', 'hoe', 'औजार', 'स्प्रेयर', 'कोदालो'] },
  { key: 'feed', terms: ['feed', 'fodder', 'दाना', 'चोकर'] },
];

function normalizeProductQuery(input) {
  const cleaned = String(input || '').trim().toLowerCase();
  if (!cleaned) return '';

  for (const group of PRODUCT_ALIASES) {
    if (group.terms.some((t) => cleaned.includes(t.toLowerCase()))) {
      return group.key;
    }
  }
  return cleaned;
}

function escapeRegex(value) {
  return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

module.exports = { PRODUCT_ALIASES, normalizeProductQuery, escapeRegex };
