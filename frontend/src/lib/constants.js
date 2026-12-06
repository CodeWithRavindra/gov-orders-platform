export const LANGS = {
  en: 'English',
  hi: 'हिन्दी',
  bn: 'বাংলা',
  ta: 'தமிழ்',
  te: 'తెలుగు',
  mr: 'मराठी',
  gu: 'ગુજરાતી',
  kn: 'ಕನ್ನಡ',
  ml: 'മലയാളം',
  pa: 'ਪੰਜਾਬੀ',
  or: 'ଓଡ଼ିଆ',
  ur: 'اردو',
  as: 'অসমীয়া',
};

export const LANG_NAMES = {
  en: 'English',
  hi: 'Hindi',
  bn: 'Bengali',
  ta: 'Tamil',
  te: 'Telugu',
  mr: 'Marathi',
  gu: 'Gujarati',
  kn: 'Kannada',
  ml: 'Malayalam',
  pa: 'Punjabi',
  or: 'Odia',
  ur: 'Urdu',
  as: 'Assamese',
};

export const STATES = [
  { code: 'DL', name: 'Delhi', langs: ['hi', 'ur', 'pa'] },
  { code: 'UP', name: 'Uttar Pradesh', langs: ['hi', 'ur'] },
  { code: 'MH', name: 'Maharashtra', langs: ['mr', 'hi'] },
  { code: 'TN', name: 'Tamil Nadu', langs: ['ta'] },
  { code: 'KA', name: 'Karnataka', langs: ['kn'] },
  { code: 'KL', name: 'Kerala', langs: ['ml'] },
  { code: 'WB', name: 'West Bengal', langs: ['bn', 'hi'] },
  { code: 'GJ', name: 'Gujarat', langs: ['gu', 'hi'] },
  { code: 'PB', name: 'Punjab', langs: ['pa', 'hi'] },
  { code: 'OD', name: 'Odisha', langs: ['or', 'hi'] },
  { code: 'AS', name: 'Assam', langs: ['as', 'bn'] },
  { code: 'TG', name: 'Telangana', langs: ['te', 'ur'] },
];

export const CATEGORIES = [
  'Circular',
  'Order',
  'Notification',
  'Advisory',
  'Press Note',
  'Government Resolution',
  'Recruitment Notice',
  'Welfare Scheme',
  'Policy Document',
];
export const fmt = (d) =>
  d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
export const RTL = ['ur'];
