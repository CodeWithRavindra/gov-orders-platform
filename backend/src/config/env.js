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
  googleClientId: (process.env.GOOGLE_CLIENT_ID || '').trim(),
  googleClientSecret: (process.env.GOOGLE_CLIENT_SECRET || '').trim(),
  adminGoogleEmails: (process.env.ADMIN_GOOGLE_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean),
  contactEmail: (process.env.PORTAL_CONTACT_EMAIL || '').trim(),
  contactPhone: (process.env.PORTAL_CONTACT_PHONE || '').trim(),
  contactOffice: (process.env.PORTAL_CONTACT_OFFICE || '').trim(),
};
