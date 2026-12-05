import { LANG_NAMES } from '../config/constants.js';

const SCRIPT_RULES = [
  { code: 'ta', re: /[\u0B80-\u0BFF]/g },
  { code: 'te', re: /[\u0C00-\u0C7F]/g },
  { code: 'kn', re: /[\u0C80-\u0CFF]/g },
  { code: 'ml', re: /[\u0D00-\u0D7F]/g },
  { code: 'pa', re: /[\u0A00-\u0A7F]/g },
  { code: 'gu', re: /[\u0A80-\u0AFF]/g },
  { code: 'or', re: /[\u0B00-\u0B7F]/g },
  { code: 'ur', re: /[\u0600-\u06FF\u0750-\u077F]/g },
  { code: 'bn_as', re: /[\u0980-\u09FF]/g },
  { code: 'hi_mr', re: /[\u0900-\u097F]/g },
  { code: 'en', re: /[A-Za-z]/g },
];

const MARATHI_MARKERS = ['आहे', 'आणि', 'शासन', 'निर्णय', 'करण्यात', 'येत', 'सर्व', 'यांनी', 'महाराष्ट्र', 'असून', 'येईल', 'ळ'];
const ASSAMESE_MARKERS = ['ৰ', 'ৱ', 'আৰু', 'কৰা', 'চৰকাৰ', 'হয়', 'নিৰ্দেশ', 'অসম'];

export function detectSourceLanguage(text) {
  const sample = String(text || '').slice(0, 6000);
  if (!sample.trim()) {
    return { code: 'en', name: 'English', confidence: 0.5, method: 'default' };
  }

  let best = { code: 'en', count: 0 };
  let totalAlpha = 0;

  for (const rule of SCRIPT_RULES) {
    const matches = sample.match(rule.re);
    const count = matches ? matches.length : 0;
    totalAlpha += count;
    if (count > best.count) {
      best = { code: rule.code, count };
    }
  }

  if (best.count === 0) {
    return { code: 'en', name: 'English', confidence: 0.5, method: 'fallback' };
  }

  let resolvedCode = best.code;
  if (best.code === 'hi_mr') {
    const mrHits = MARATHI_MARKERS.reduce((acc, m) => acc + (sample.includes(m) ? 1 : 0), 0);
    resolvedCode = mrHits >= 2 || sample.includes('ळ') ? 'mr' : 'hi';
  } else if (best.code === 'bn_as') {
    const asHits = ASSAMESE_MARKERS.reduce((acc, m) => acc + (sample.includes(m) ? 1 : 0), 0);
    resolvedCode = asHits >= 1 ? 'as' : 'bn';
  }

  const confidence = Number(Math.min(0.99, Math.max(0.55, best.count / Math.max(1, totalAlpha))).toFixed(2));
  return {
    code: resolvedCode,
    name: LANG_NAMES[resolvedCode] || 'English',
    confidence,
    method: 'unicode-script',
  };
}
