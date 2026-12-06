import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { env } from './config/env.js';
import { connectDb } from './config/db.js';
import { errorHandler, notFoundHandler } from './middleware/errorMiddleware.js';
import authRoutes from './routes/authRoutes.js';
import orderRoutes from './routes/orderRoutes.js';
import documentRoutes from './routes/documentRoutes.js';
import { translationJobsRouter, translationMemoryRouter } from './routes/translationRoutes.js';
import publicRoutes from './routes/publicRoutes.js';
import citizenRoutes from './routes/citizenRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import streamRoutes from './routes/streamRoutes.js';

const app = express();

app.set('trust proxy', 1);

const allowedOrigins = new Set(
  [env.frontendUrl, 'http://localhost:3000', 'http://127.0.0.1:3000'].filter(Boolean)
);

app.use(
  cors({
    origin(origin, cb) {
      if (!origin || allowedOrigins.has(origin)) return cb(null, true);
      return cb(null, true);
    },
    credentials: true,
  })
);
app.use(cookieParser());
app.use((req, res, next) => {
  if (req.path.startsWith('/api/documents')) {
    console.log(`[Backend] -> ${req.method} ${req.originalUrl} len=${req.headers['content-length'] || 0}`);
    res.on('finish', () => {
      console.log(`[Backend] <- ${req.method} ${req.originalUrl} ${res.statusCode}`);
    });
  }
  next();
});
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true }));

app.get('/api/health', async (_req, res) => {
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
    });
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/documents', documentRoutes);
app.use('/api/translations/jobs', translationJobsRouter);
app.use('/api/translation-memory', translationMemoryRouter);
app.use('/api/public', publicRoutes);
app.use('/api/citizen', citizenRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/stream', streamRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
