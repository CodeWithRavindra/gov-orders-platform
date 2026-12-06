import { GridFSBucket, MongoClient } from 'mongodb';
import crypto from 'crypto';
import { env } from './env.js';
import { CATEGORIES, LANGS, STATES } from './constants.js';
import { ROLES, normalizeRole } from '../services/rbacService.js';

export class DatabaseConfigError extends Error {
  constructor(message = 'MongoDB connection is not configured. Set MONGODB_URI in backend/.env.') {
    super(message);
    this.name = 'DatabaseConfigError';
    this.status = 503;
  }
}

export function hashScrypt(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

const defaultConfig = () => ({
  _id: 'system',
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

const g = globalThis;

async function ensureIndexesAndSeed(database) {
  await Promise.all([
    database.collection('users').createIndex({ email: 1 }, { unique: true }),
    database.collection('users').createIndex({ id: 1 }, { unique: true }),
    database.collection('orders').createIndex({ id: 1 }, { unique: true }),
    database.collection('orders').createIndex({ status: 1, publishedAt: -1 }),
    database.collection('orders').createIndex({ status: 1, category: 1, publishedAt: -1 }),
    database.collection('orders').createIndex({ status: 1, department: 1, publishedAt: -1 }),
    database.collection('orders').createIndex({ status: 1, states: 1, publishedAt: -1 }),
    database.collection('orders').createIndex({ 'file.sha256': 1 }, { sparse: true }),
    database.collection('sessions').createIndex({ sid: 1 }, { unique: true }),
    database.collection('sessions').createIndex({ exp: 1 }),
    database.collection('revokedSessions').createIndex({ sid: 1 }, { unique: true }),
    database.collection('glossary').createIndex({ id: 1 }, { unique: true }),
    database.collection('translationMemory').createIndex({ normalizedSource: 1, sourceLanguage: 1, targetLanguage: 1 }),
    database.collection('translationJobs').createIndex({ id: 1 }, { unique: true }),
    database.collection('translationJobs').createIndex({ orderId: 1, createdAt: -1 }),
    database.collection('jobs').createIndex({ id: 1 }, { unique: true }),
    database.collection('jobs').createIndex({ orderId: 1, createdAt: -1 }),
    database.collection('jobs').createIndex({ queue: 1, status: 1, createdAt: -1 }),
    database.collection('jobs').createIndex({ idempotencyKey: 1 }, { sparse: true }),
    database.collection('documentChunks').createIndex({ id: 1 }, { unique: true }),
    database.collection('documentChunks').createIndex({ orderId: 1, processingVersion: 1 }),
    database.collection('documentChunks').createIndex({ publicationStatus: 1, isPublicEligible: 1, isApproved: 1, language: 1 }),
    database.collection('documentVersions').createIndex({ id: 1 }, { unique: true }),
    database.collection('documentVersions').createIndex({ versionId: 1 }, { unique: true }),
    database.collection('documentVersions').createIndex({ orderId: 1, versionNumber: -1 }, { unique: true }),
    database.collection('idempotencyKeys').createIndex({ key: 1, scope: 1, orderId: 1 }, { unique: true }),
    database.collection('idempotencyKeys').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    database.collection('orders').createIndex({ status: 1, scheduledPublishAt: 1 }, { sparse: true }),
    database.collection('aiInteractions').createIndex({ id: 1 }, { unique: true }),
    database.collection('aiInteractions').createIndex({ userId: 1, createdAt: -1 }),
    database.collection('aiInteractions').createIndex({ orderId: 1, createdAt: -1 }),
    database.collection('notifications').createIndex({ id: 1 }, { unique: true }),
    database.collection('notifications').createIndex({ recipientId: 1, createdAt: -1 }),
    database.collection('auditLogs').createIndex({ at: -1 }),
    database.collection('feedback').createIndex({ id: 1 }, { unique: true }),
    database.collection('feedback').createIndex({ orderId: 1, createdAt: -1 }),
    database.collection('feedback').createIndex({ status: 1, createdAt: -1 }),
    database.collection('enquiries').createIndex({ id: 1 }, { unique: true }),
    database.collection('enquiries').createIndex({ refCode: 1 }, { unique: true }),
    database.collection('enquiries').createIndex({ createdAt: -1 }),
    database.collection('announcements').createIndex({ id: 1 }, { unique: true }),
    database.collection('announcements').createIndex({ active: 1, publishedAt: -1 }),
  ]);

  if (env.enableDemoAccounts) {
    const usersCol = database.collection('users');
    for (const def of seedUsers()) {
      await usersCol.updateOne(
        { email: def.email },
        { $setOnInsert: { ...def, role: normalizeRole(def.role) } },
        { upsert: true }
      );
    }
  }

  await database.collection('config').updateOne(
    { _id: 'system' },
    { $setOnInsert: defaultConfig() },
    { upsert: true }
  );

  const glossaryCol = database.collection('glossary');
  const glossaryCount = await glossaryCol.countDocuments();
  if (glossaryCount === 0) {
    for (const term of defaultGlossary()) {
      await glossaryCol.updateOne({ id: term.id }, { $setOnInsert: term }, { upsert: true });
    }
  }
}

export async function connectDb() {
  if (!env.mongoUri) {
    throw new DatabaseConfigError();
  }

  if (g.__mongoState?.db) {
    return g.__mongoState;
  }

  if (!g.__mongoConnectPromise) {
    g.__mongoConnectPromise = (async () => {
      const client = new MongoClient(env.mongoUri, {
        maxPoolSize: 10,
        serverSelectionTimeoutMS: 8000,
      });
      await client.connect();
      const database = client.db(env.mongoDb);
      const bucket = new GridFSBucket(database, { bucketName: 'uploads' });
      await ensureIndexesAndSeed(database);
      const state = { client, db: database, bucket };
      g.__mongoState = state;
      return state;
    })().catch((err) => {
      g.__mongoConnectPromise = null;
      throw err;
    });
  }

  return g.__mongoConnectPromise;
}

export async function getDb() {
  const { db } = await connectDb();
  return db;
}

export async function getGridFSBucket() {
  const { bucket } = await connectDb();
  return bucket;
}

export async function closeDb() {
  if (g.__mongoState?.client) {
    try {
      await g.__mongoState.client.close();
    } catch {}
    g.__mongoState = null;
    g.__mongoConnectPromise = null;
  }
}
