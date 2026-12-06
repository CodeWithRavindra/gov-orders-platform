import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { env } from './config/env.js';
import { connectDb } from './config/db.js';
import { errorHandler, notFoundHandler } from './middleware/errorMiddleware.js';
import { requestContextMiddleware } from './middleware/requestContext.js';
import { buildErrorBody } from './utils/apiResponse.js';
import { AppError } from './errors/AppError.js';
import { initQueueEventBridge } from './queues/queueManager.js';
import { asyncHandler, requireAuth } from './middleware/authMiddleware.js';
import { listStaffNotificationsHandler } from './controllers/jobController.js';
import v1Router from './routes/v1/index.js';
import authRoutes from './routes/authRoutes.js';
import orderRoutes from './routes/orderRoutes.js';
import documentRoutes from './routes/documentRoutes.js';
import { translationJobsRouter, translationMemoryRouter } from './routes/translationRoutes.js';
import publicRoutes from './routes/publicRoutes.js';
import citizenRoutes from './routes/citizenRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import jobRoutes from './routes/jobRoutes.js';
import aiRoutes from './routes/aiRoutes.js';
import streamRoutes from './routes/streamRoutes.js';

const app = express();
initQueueEventBridge();

app.set('trust proxy', 1);
app.use(requestContextMiddleware);

// Hardened HTTP security headers on all API responses
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
  if (env.cookieSecure) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  if (!req.path.startsWith('/api/v1/docs') && !req.path.startsWith('/api/docs')) {
    res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  }
  next();
});

const allowedOrigins = new Set(
  [env.frontendUrl, 'http://localhost:3000', 'http://127.0.0.1:3000'].filter(Boolean)
);

function isAllowedOrigin(origin) {
  if (!origin) return true;
  if (allowedOrigins.has(origin)) return true;
  try {
    const u = new URL(origin);
    if (!env.isProduction && (u.hostname === 'localhost' || u.hostname === '127.0.0.1')) return true;
    if (env.isVercel && u.protocol === 'https:' && u.hostname.endsWith('.vercel.app')) return true;
  } catch {}
  return false;
}

// Hardened CSRF verification runs before CORS on state-changing API requests
app.use((req, res, next) => {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return next();

  const secFetchSite = String(req.headers['sec-fetch-site'] || '').trim().toLowerCase();
  if (secFetchSite === 'cross-site') {
    return res
      .status(403)
      .json(buildErrorBody(req.requestId || 'unknown', 'CSRF_CROSS_SITE_BLOCKED', 'Blocked cross-site state-changing request.'));
  }

  const origin = req.headers.origin;
  if (origin && !isAllowedOrigin(origin)) {
    return res
      .status(403)
      .json(buildErrorBody(req.requestId || 'unknown', 'CSRF_ORIGIN_BLOCKED', 'Blocked cross-origin state-changing request.'));
  }

  if (!origin && req.headers.referer) {
    try {
      const refOrigin = new URL(String(req.headers.referer)).origin;
      if (!isAllowedOrigin(refOrigin)) {
        return res
          .status(403)
          .json(buildErrorBody(req.requestId || 'unknown', 'CSRF_REFERER_BLOCKED', 'Blocked cross-origin referer on state-changing request.'));
      }
    } catch {
      return res
        .status(403)
        .json(buildErrorBody(req.requestId || 'unknown', 'CSRF_REFERER_BLOCKED', 'Invalid referer header on state-changing request.'));
    }
  }
  return next();
});

app.use(
  cors({
    origin(origin, cb) {
      if (isAllowedOrigin(origin)) return cb(null, true);
      return cb(new AppError(403, 'CORS_ORIGIN_BLOCKED', 'Origin not allowed by CORS policy.'));
    },
    credentials: true,
  })
);
app.use(cookieParser());
app.use((req, res, next) => {
  if (req.path.startsWith('/api/documents') || req.path.startsWith('/api/v1/documents')) {
    console.log(`[Backend] [${req.requestId}] -> ${req.method} ${req.originalUrl} len=${req.headers['content-length'] || 0}`);
    res.on('finish', () => {
      console.log(`[Backend] [${req.requestId}] <- ${req.method} ${req.originalUrl} ${res.statusCode}`);
    });
  }
  next();
});
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true }));

// Versioned REST API (v1) + OpenAPI 3.1 Swagger docs
app.use('/api/v1', v1Router);
app.get('/api/docs', (_req, res) => res.redirect(302, '/api/v1/docs'));

// Backward-compatible legacy API endpoints preserved under /api/*
app.get('/api/health', async (req, res) => {
  try {
    await connectDb();
    res.json({ ok: true, database: 'mongodb', storage: 'gridfs', connected: true });
  } catch (err) {
    res.status(err?.status || 503).json({
      ok: false,
      database: 'mongodb',
      storage: 'gridfs',
      connected: false,
      error: err?.message || 'MongoDB unavailable',
      requestId: req.requestId,
    });
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/documents', documentRoutes);
app.use('/api/translations/jobs', translationJobsRouter);
app.use('/api/translation-memory', translationMemoryRouter);
app.use('/api/jobs', jobRoutes);
app.use('/api/ai', aiRoutes);
app.get('/api/notifications', asyncHandler(requireAuth), asyncHandler(listStaffNotificationsHandler));
app.use('/api/public', publicRoutes);
app.use('/api/citizen', citizenRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/stream', streamRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
