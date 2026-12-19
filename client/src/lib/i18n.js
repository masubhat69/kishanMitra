// Domain-specific English <-> Nepali labels for dynamic database values
// (crops, Koshi districts, order/payment statuses, spoilage risks, and API errors).

export const CROP_NAMES_NE = {
  tomato: 'गोलभेँडा',
  tomatoes: 'गोलभेँडा',
  potato: 'आलु',
  potatoes: 'आलु',
  cauliflower: 'काउली',
  cabbage: 'बन्दा',
  onion: 'प्याज',
  onions: 'प्याज',
  'leafy greens': 'साग',
  cucumber: 'काँक्रो',
  carrot: 'गाजर',
};

export const DISTRICT_NAMES_NE = {
  Bhojpur: 'भोजपुर',
  Dhankuta: 'धनकुटा',
  Ilam: 'इलाम',
  Jhapa: 'झापा',
  Khotang: 'खोटाङ',
  Morang: 'मोरङ',
  Okhaldhunga: 'ओखलढुङ्गा',
  Panchthar: 'पाँचथर',
  Sankhuwasabha: 'संखुवासभा',
  Solukhumbu: 'सोलुखुम्बु',
  Sunsari: 'सुनसरी',
  Taplejung: 'ताप्लेजुङ',
  Terhathum: 'तेह्रथुम',
  Udayapur: 'उदयपुर',
  Biratnagar: 'विराटनगर',
};

const STATUS_LABELS = {
  active: { en: 'Active', ne: 'सक्रिय' },
  reserved: { en: 'Reserved', ne: 'आरक्षित' },
  sold: { en: 'Sold', ne: 'बिक्री भयो' },
  cancelled: { en: 'Cancelled', ne: 'रद्द गरियो' },
  payment_pending: { en: 'Payment pending', ne: 'भुक्तानी बाँकी' },
  confirmed: { en: 'Confirmed', ne: 'पुष्टि भयो' },
  completed: { en: 'Completed', ne: 'पूरा भयो' },
  pending: { en: 'Pending', ne: 'बाँकी' },
  paid: { en: 'Paid', ne: 'भुक्तानी भयो' },
  'mock-paid': { en: 'Demo paid', ne: 'डेमो भुक्तानी भयो' },
  failed: { en: 'Failed', ne: 'असफल' },
  open: { en: 'Open', ne: 'खुला' },
  fulfilled: { en: 'Fulfilled', ne: 'पूरा भयो' },
  accepted: { en: 'Accepted', ne: 'स्वीकृत' },
  declined: { en: 'Declined', ne: 'अस्वीकृत' },
  awaiting_farmer_approval: { en: 'Awaiting farmer approval', ne: 'किसान स्वीकृतिको प्रतीक्षामा' },
  ready_for_vendor_confirmation: { en: 'Ready for confirmation', ne: 'पुष्टिका लागि तयार' },
};

const RISK_LABELS = {
  Low: { en: 'Low', ne: 'कम' },
  Medium: { en: 'Medium', ne: 'मध्यम' },
  High: { en: 'High', ne: 'उच्च' },
  Unknown: { en: 'Unknown', ne: 'अज्ञात' },
};

const ERROR_MAP_NE = {
  'Authentication required': 'कृपया पहिले लगइन गर्नुहोस्।',
  'Invalid or expired session': 'सत्र समाप्त भएको छ। कृपया फेरि लगइन गर्नुहोस्।',
  'This account does not have permission': 'यो खातालाई यो कार्य गर्ने अनुमति छैन।',
  'Incorrect phone or password': 'फोन नम्बर वा पासवर्ड मिलेन।',
  'Phone number already registered': 'यो फोन नम्बर पहिले नै दर्ता भइसकेको छ।',
  'Enter valid details. Password must be at least 8 characters.': 'सही विवरण भर्नुहोस्। पासवर्ड कम्तीमा ८ अक्षरको हुनुपर्छ।',
  'Listing not found': 'उत्पादन सूची भेटिएन।',
  'Invalid listing id': 'अमान्य उत्पादन विवरण।',
  'Order not found': 'अर्डर भेटिएन।',
  'Request failed': 'अनुरोध पूरा हुन सकेन।',
  'Could not create account': 'खाता बनाउन सकिएन।',
  'Login failed': 'लगइन हुन सकेन।',
  'Demo payment is disabled': 'डेमो भुक्तानी बन्द गरिएको छ।',
  'Payment already processed': 'भुक्तानी पहिले नै प्रक्रिया भइसकेको छ।',
  'Listing unavailable or quantity exceeds stock': 'उत्पादन उपलब्ध छैन वा परिमाण मौज्दातभन्दा बढी भयो।',
  'You cannot order your own listing': 'तपाईं आफ्नै उत्पादन अर्डर गर्न सक्नुहुन्न।',
  'Voice session not found.': 'कुराकानी सत्र भेटिएन।',
  'No speech was detected. Please try again.': 'आवाज सुनिएन। कृपया फेरि बोल्नुहोस्।',
  'Open buying request not found.': 'खुला खरिद माग भेटिएन।',
  'Every farmer must approve before confirmation.': 'पुष्टि गर्नु अघि सबै किसानको स्वीकृति अनिवार्य छ।',
};

export function cropLabel(crop, ne = false) {
  const key = String(crop || '').trim().toLowerCase();
  if (!key) return '';
  if (ne) return CROP_NAMES_NE[key] || CROP_NAMES_NE[key.replace(/s$/, '')] || crop;
  return key.charAt(0).toUpperCase() + key.slice(1);
}

export function districtLabel(district, ne = false) {
  if (!district) return '';
  if (ne) return DISTRICT_NAMES_NE[district] || district;
  return district;
}

export function statusLabel(status, ne = false) {
  const key = String(status || '').trim();
  if (STATUS_LABELS[key]) return ne ? STATUS_LABELS[key].ne : STATUS_LABELS[key].en;
  return key.replace(/[_-]/g, ' ');
}

export function riskLabel(risk, ne = false) {
  const key = String(risk || 'Unknown');
  if (RISK_LABELS[key]) return ne ? RISK_LABELS[key].ne : RISK_LABELS[key].en;
  return key;
}

export function localizedError(message, ne = false) {
  const text = String(message || '').trim();
  if (!ne || !text) return text;
  if (ERROR_MAP_NE[text]) return ERROR_MAP_NE[text];
  if (/Price must be within the Biratnagar reference band/i.test(text)) {
    const nums = text.match(/NPR\s*(\d+)[–-](\d+)/i);
    return nums
      ? `मूल्य विराटनगर सन्दर्भ सीमाभित्र हुनुपर्छ: रु. ${nums[1]}–${nums[2]}/केजी।`
      : 'मूल्य विराटनगर सन्दर्भ सीमाभित्र हुनुपर्छ।';
  }
  if (/No Biratnagar reference price/i.test(text)) {
    return 'यो बालीको विराटनगर सन्दर्भ मूल्य उपलब्ध छैन।';
  }
  if (/Faster-Whisper service is unreachable/i.test(text)) {
    return 'स्थानीय श्रवण सेवा (Faster-Whisper) सुरु भएको छैन।';
  }
  if (/Ollama/i.test(text)) {
    return 'स्थानीय एआई सेवा (Ollama) उपलब्ध छैन वा ढिला भयो। कृपया फेरि प्रयास गर्नुहोस्।';
  }
  return text;
}
