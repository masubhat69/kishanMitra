// Nepal and E.164 phone normalization helpers for caller-ID matching.
// Never assumes incoming telephony numbers match raw User.phone strings.

function stripToDigits(value) {
  return String(value || '').replace(/\D+/g, '');
}

/**
 * Normalizes a phone number into canonical E.164-like form when possible.
 * Nepal 10-digit mobile numbers (98xxxxxxxx, 97xxxxxxxx, 96xxxxxxxx) or
 * 0-prefixed local numbers normalize to +977XXXXXXXXXX.
 */
function normalizePhone(input) {
  const raw = String(input || '').trim();
  if (!raw) return '';

  const digits = stripToDigits(raw);
  if (!digits) return '';

  // Already includes Nepal country code (977 + 10 digits)
  if (digits.startsWith('977') && digits.length === 13) {
    return '+' + digits;
  }

  // Leading trunk 0 + 10 digits (e.g. 09841234567)
  if (digits.startsWith('0') && digits.length === 11) {
    return '+977' + digits.slice(1);
  }

  // Local 10-digit Nepal mobile/landline format
  if (digits.length === 10 && /^9[678]\d{8}$/.test(digits)) {
    return '+977' + digits;
  }

  // Generic E.164 fallback for international test numbers
  if (raw.startsWith('+') && digits.length >= 7 && digits.length <= 15) {
    return '+' + digits;
  }

  return digits;
}

/**
 * Returns possible stored formats for querying existing User.phone records
 * without requiring a destructive migration on legacy user documents.
 */
function phoneLookupCandidates(input) {
  const raw = String(input || '').trim();
  const normalized = normalizePhone(raw);
  const digits = stripToDigits(raw);
  const candidates = new Set();

  if (raw) candidates.add(raw);
  if (normalized) candidates.add(normalized);
  if (digits) candidates.add(digits);

  if (normalized.startsWith('+977') && normalized.length === 14) {
    const local10 = normalized.slice(4);
    candidates.add(local10);
    candidates.add('0' + local10);
    candidates.add('977' + local10);
    candidates.add('+977-' + local10);
  }

  return Array.from(candidates);
}

/**
 * Masks a phone number for safe logs (e.g. +977******0001).
 */
function maskPhone(input) {
  const norm = normalizePhone(input);
  if (!norm) return '';
  if (norm.length <= 4) return '****';
  const visible = norm.slice(-4);
  const prefix = norm.startsWith('+977') ? '+977' : norm.slice(0, 2);
  return prefix + '*'.repeat(Math.max(2, norm.length - prefix.length - 4)) + visible;
}

module.exports = { normalizePhone, phoneLookupCandidates, maskPhone };
