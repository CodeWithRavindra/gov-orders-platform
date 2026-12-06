import 'dotenv/config';

export const env = {
  port: Number(process.env.PORT) || 5000,
  frontendUrl: (process.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/+$/, ''),
  mongoUri: process.env.MONGODB_URI || '',
  mongoDb: process.env.MONGODB_DB || 'gov_orders',
  authSecret: process.env.AUTH_SECRET || 'dev-secret-change-me',
  cookieSecure: Boolean(process.env.VERCEL || process.env.COOKIE_SECURE === 'true'),
  isVercel: Boolean(process.env.VERCEL),
  isProduction: process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL),
  enableDemoAccounts:
    process.env.ENABLE_DEMO_ACCOUNTS === 'true' ||
    (!process.env.VERCEL && process.env.NODE_ENV !== 'production' && process.env.ENABLE_DEMO_ACCOUNTS !== 'false'),
  anthropicApiKey: (process.env.ANTHROPIC_API_KEY || '').trim(),
  anthropicModel: (process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5').trim(),
  geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
  geminiModel: (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim(),
  openaiApiKey: (process.env.OPENAI_API_KEY || '').trim(),
  voyageApiKey: (process.env.VOYAGE_API_KEY || '').trim(),
  aiLlmProvider:
    process.env.AI_LLM_PROVIDER === 'claude' ||
    process.env.AI_LLM_PROVIDER === 'gemini' ||
    process.env.AI_LLM_PROVIDER === 'auto'
      ? process.env.AI_LLM_PROVIDER
      : (process.env.ANTHROPIC_API_KEY || '').trim()
        ? 'claude'
        : (process.env.GEMINI_API_KEY || '').trim()
          ? 'gemini'
          : 'auto',
  embeddingProvider:
    process.env.EMBEDDING_PROVIDER === 'gemini' ||
    process.env.EMBEDDING_PROVIDER === 'openai' ||
    process.env.EMBEDDING_PROVIDER === 'voyage' ||
    process.env.EMBEDDING_PROVIDER === 'local'
      ? process.env.EMBEDDING_PROVIDER
      : (process.env.GEMINI_API_KEY || '').trim()
        ? 'gemini'
        : (process.env.OPENAI_API_KEY || '').trim()
          ? 'openai'
          : (process.env.VOYAGE_API_KEY || '').trim()
            ? 'voyage'
            : 'local',
  embeddingModel: (
    process.env.EMBEDDING_MODEL ||
    ((process.env.GEMINI_API_KEY || '').trim()
      ? 'gemini-embedding-001'
      : (process.env.OPENAI_API_KEY || '').trim()
        ? 'text-embedding-3-small'
        : (process.env.VOYAGE_API_KEY || '').trim()
          ? 'voyage-3-lite'
          : 'bharat-hash-256')
  ).trim(),
  embeddingDimensions: Math.max(64, Math.min(3072, Number(process.env.EMBEDDING_DIMENSIONS) || 256)),
  atlasVectorIndexName: (process.env.ATLAS_VECTOR_INDEX_NAME || 'document_chunks_vector_idx').trim(),
  ragMinScore: Math.max(0.05, Math.min(0.95, Number(process.env.RAG_MIN_SCORE) || 0.2)),
  ragTopK: Math.max(1, Math.min(20, Number(process.env.RAG_TOP_K) || 6)),
  googleClientId: (process.env.GOOGLE_CLIENT_ID || '').trim(),
  googleClientSecret: (process.env.GOOGLE_CLIENT_SECRET || '').trim(),
  adminGoogleEmails: (process.env.ADMIN_GOOGLE_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean),
  contactEmail: (process.env.PORTAL_CONTACT_EMAIL || '').trim(),
  contactPhone: (process.env.PORTAL_CONTACT_PHONE || '').trim(),
  contactOffice: (process.env.PORTAL_CONTACT_OFFICE || '').trim(),
  redisUrl: (process.env.REDIS_URL || '').trim(),
  redisTls: process.env.REDIS_TLS === 'true' || (process.env.REDIS_URL || '').trim().startsWith('rediss://'),
  queueMode:
    process.env.QUEUE_MODE === 'bullmq' || process.env.QUEUE_MODE === 'inline'
      ? process.env.QUEUE_MODE
      : (process.env.REDIS_URL || '').trim()
        ? 'bullmq'
        : 'inline',
  workerConcurrency: {
    documentProcessing: Math.max(1, Number(process.env.WORKER_DOC_CONCURRENCY) || 2),
    translation: Math.max(1, Number(process.env.WORKER_TRANSLATION_CONCURRENCY) || 3),
    embedding: Math.max(1, Number(process.env.WORKER_EMBEDDING_CONCURRENCY) || 2),
    notifications: Math.max(1, Number(process.env.WORKER_NOTIFY_CONCURRENCY) || 4),
    scheduledPublishing: Math.max(1, Number(process.env.WORKER_SCHEDULE_CONCURRENCY) || 2),
  },
};

if (env.isProduction && env.authSecret === 'dev-secret-change-me') {
  console.warn('[SECURITY WARNING] AUTH_SECRET is set to the development default in production mode. Set a strong random AUTH_SECRET.');
}
