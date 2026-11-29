import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { ROLES, normalizeRole } from './rbac';
import { CATEGORIES, LANGS, STATES } from './constants';

import os from 'os';
const DATA_ROOT = process.env.VERCEL ? path.join(os.tmpdir(), 'gov-orders-data') : path.join(process.cwd(), 'data');
const F = path.join(DATA_ROOT, 'db.json');

export function hashScrypt(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

const defaultConfig = () => ({
  departments: [
    'National Digital Governance Authority',
    'Dept. of Health & Family Welfare',
    'Dept. of School Education',
    'Ministry of Personnel & Public Grievances',
    'Language Review Cell',
  ],
  enabledStates: STATES.map((s) => s.code),
  enabledLanguages: Object.keys(LANGS).filter((l) => l !== 'en'),
  categories: CATEGORIES,
  sessionTimeoutHours: 8,
  requireSeparatePublisher: true,
});

const seedUsers = () => [
  {
    id: 'u0',
    name: 'Dr. Meera Nair',
    email: 'admin@gov.in',
    password: hashScrypt('admin123'),
    role: ROLES.SUPER_ADMIN,
    dept: 'National Digital Governance Authority',
    active: true,
    tokenVersion: 1,
    extraPermissions: [],
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'u1',
    name: 'Anita Sharma',
    email: 'official@gov.in',
    password: hashScrypt('official123'),
    role: ROLES.GOVERNMENT_OFFICIAL,
    dept: 'Dept. of Health & Family Welfare',
    active: true,
    tokenVersion: 1,
    extraPermissions: [],
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'u2',
    name: 'Rahul Verma',
    email: 'reviewer@gov.in',
    password: hashScrypt('reviewer123'),
    role: ROLES.TRANSLATION_REVIEWER,
    dept: 'Language Review Cell',
    active: true,
    tokenVersion: 1,
    extraPermissions: [],
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'u4',
    name: 'Kavita Iyer',
    email: 'reviewer2@gov.in',
    password: hashScrypt('reviewer123'),
    role: ROLES.TRANSLATION_REVIEWER,
    dept: 'Language Review Cell',
    active: true,
    tokenVersion: 1,
    extraPermissions: [],
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'u3',
    name: 'Arjun Patel',
    email: 'citizen@gov.in',
    password: hashScrypt('citizen123'),
    role: ROLES.CITIZEN,
    dept: 'Public Citizen Account',
    active: true,
    tokenVersion: 1,
    extraPermissions: [],
    createdAt: '2026-01-01T00:00:00.000Z',
  },
];

const defaultGlossary = () => [
  {
    id: 'g1',
    sourceTerm: 'Government Order',
    sourceLanguage: 'en',
    category: 'Legal',
    translations: {
      hi: 'शासनादेश',
      mr: 'शासन निर्णय',
      bn: 'সরকারি আদেশ',
      ta: 'அரசாணை',
      te: 'ప్రభుత్వ ఉత్తర్వు',
      gu: 'સરકારી આદેશ',
      kn: 'ಸರ್ಕಾರಿ ಆದೇಶ',
      ml: 'സർക്കാർ ഉത്തരവ്',
      pa: 'ਸਰਕਾਰੀ ਹੁਕਮ',
      or: 'ସରକାରୀ ଆଦେଶ',
      ur: 'سرکاری حکم نامہ',
      as: 'চৰকাৰী আদেশ',
    },
    createdBy: 'System Seed',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'g2',
    sourceTerm: 'With immediate effect',
    sourceLanguage: 'en',
    category: 'Clause',
    translations: {
      hi: 'तत्काल प्रभाव से',
      mr: 'तात्काळ प्रभावाने',
      bn: 'অবিলম্বে কার্যকর',
      ta: 'உடனடியாக அமலுக்கு வரும் வகையில்',
      te: 'తక్షణమే అమలులోకి వచ్చేలా',
      gu: 'તાત્કાલિક અસરથી',
      kn: 'ತಕ್ಷಣದಿಂದ ಜಾರಿಗೆ ಬರುವಂತೆ',
      ml: 'ഉടൻ പ്രാബല്യത്തോടെ',
      pa: 'ਤੁਰੰਤ ਪ੍ਰਭਾਵ ਨਾਲ',
      or: 'ତୁରନ୍ତ ପ୍ରଭାବରୁ',
      ur: 'فوری اثر کے ساتھ',
      as: 'তাৎক্ষণিকভাৱে কাৰ্যকৰী হোৱাকৈ',
    },
    createdBy: 'System Seed',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'g3',
    sourceTerm: 'Competent Authority',
    sourceLanguage: 'en',
    category: 'Designation',
    translations: {
      hi: 'सक्षम प्राधिकारी',
      mr: 'सक्षम प्राधिकारी',
      bn: 'উপযুক্ত কর্তৃপক্ষ',
      ta: 'தகுதிவாய்ந்த அதிகாரி',
      te: 'సమర్థ అధికారి',
      gu: 'સક્ષમ સત્તાધિકારી',
      kn: 'ಸಕ್ಷಮ ಪ್ರಾಧಿಕಾರ',
      ml: 'അധികാരപ്പെട്ട ഉദ്യോഗസ്ഥൻ',
      pa: 'ਸਮਰੱਥ ਅਧਿਕਾਰੀ',
      or: 'ସକ୍ଷମ କର୍ତ୍ତୃପକ୍ଷ',
      ur: 'مجاز اتھارٹی',
      as: 'সক্ষম কৰ্তৃপক্ষ',
    },
    createdBy: 'System Seed',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
];

const seed = () => ({
  users: seedUsers(),
  orders: [],
  sessions: [],
  config: defaultConfig(),
  auditLogs: [],
  glossary: defaultGlossary(),
  translationMemory: [],
  translationJobs: [],
});

function migrateData(d) {
  let dirty = false;
  if (!Array.isArray(d.users)) {
    d.users = seedUsers();
    dirty = true;
  }
  if (!Array.isArray(d.orders)) {
    d.orders = [];
    dirty = true;
  }
  if (!Array.isArray(d.sessions)) {
    d.sessions = [];
    dirty = true;
  }
  if (!Array.isArray(d.auditLogs)) {
    d.auditLogs = [];
    dirty = true;
  }
  if (!d.config) {
    d.config = defaultConfig();
    dirty = true;
  }
  if (!Array.isArray(d.glossary)) {
    d.glossary = defaultGlossary();
    dirty = true;
  }
  if (!Array.isArray(d.translationMemory)) {
    d.translationMemory = [];
    dirty = true;
  }
  if (!Array.isArray(d.translationJobs)) {
    d.translationJobs = [];
    dirty = true;
  }

  for (const u of d.users) {
    const norm = normalizeRole(u.role);
    if (u.role !== norm) {
      u.role = norm;
      dirty = true;
    }
    if (typeof u.active !== 'boolean') {
      u.active = true;
      dirty = true;
    }
    if (!u.tokenVersion) {
      u.tokenVersion = 1;
      dirty = true;
    }
    if (!Array.isArray(u.extraPermissions)) {
      u.extraPermissions = [];
      dirty = true;
    }
  }

  const defaults = seedUsers();
  for (const def of defaults) {
    if (!d.users.some((x) => x.email === def.email)) {
      d.users.push(def);
      dirty = true;
    }
  }

  const u1 = d.users.find((x) => x.email === 'official@gov.in');
  const u2 = d.users.find((x) => x.email === 'reviewer@gov.in');
  for (const o of d.orders) {
    if (!o.createdById && u1 && o.createdBy === u1.name) {
      o.createdById = u1.id;
      dirty = true;
    }
    if (o.assignedReviewerId === undefined && u2) {
      o.assignedReviewerId = u2.id;
      o.assignedReviewerName = u2.name;
      dirty = true;
    }
    if (typeof o.publicationRequested !== 'boolean') {
      o.publicationRequested = false;
      dirty = true;
    }
    if (o.description === undefined) {
      o.description = '';
      dirty = true;
    }
    if (o.issueDate === undefined) {
      o.issueDate = '';
      dirty = true;
    }
    if (o.effectiveDate === undefined) {
      o.effectiveDate = '';
      dirty = true;
    }
    if (!o.sourceLanguage) {
      o.sourceLanguage = 'en';
      dirty = true;
    }
    if (!o.processingStatus) {
      o.processingStatus = 'processed';
      dirty = true;
    }
    if (o.file === undefined) {
      o.file = null;
      dirty = true;
    }
  }

  return dirty;
}

export const db = {
  get() {
    if (!fs.existsSync(F)) {
      fs.mkdirSync(path.dirname(F), { recursive: true });
      fs.writeFileSync(F, JSON.stringify(seed(), null, 2));
    }
    const data = JSON.parse(fs.readFileSync(F, 'utf8'));
    if (migrateData(data)) {
      fs.writeFileSync(F, JSON.stringify(data, null, 2));
    }
    return data;
  },
  save(d) {
    fs.mkdirSync(path.dirname(F), { recursive: true });
    fs.writeFileSync(F, JSON.stringify(d, null, 2));
  },
};
