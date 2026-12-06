import { Router } from 'express';
import swaggerUi from 'swagger-ui-express';
import { connectDb } from '../../config/db.js';
import { buildOpenApiSpec } from '../../docs/openapi.js';
import { v1ResponseEnvelopeMiddleware } from '../../utils/apiResponse.js';
import authRoutes from '../authRoutes.js';
import orderRoutes from '../orderRoutes.js';
import documentRoutes from '../documentRoutes.js';
import { translationJobsRouter, translationMemoryRouter } from '../translationRoutes.js';
import publicRoutes from '../publicRoutes.js';
import citizenRoutes from '../citizenRoutes.js';
import adminRoutes from '../adminRoutes.js';
import jobRoutes from '../jobRoutes.js';
import aiRoutes from '../aiRoutes.js';
import streamRoutes from '../streamRoutes.js';
import { asyncHandler, requireAuth } from '../../middleware/authMiddleware.js';
import { listStaffNotificationsHandler } from '../../controllers/jobController.js';

const router = Router();
const openApiSpec = buildOpenApiSpec('/api/v1');

router.get('/openapi.json', (_req, res) => {
  res.json(openApiSpec);
});

router.use(
  '/docs',
  swaggerUi.serve,
  swaggerUi.setup(openApiSpec, {
    customSiteTitle: 'Bharat Orders API v1 — OpenAPI 3.1 Docs',
    explorer: true,
  })
);

// Raw SSE stream must not be wrapped by JSON envelope
router.use('/stream', streamRoutes);

// Uniform { success, data, meta?, requestId } JSON envelope for all /api/v1 REST endpoints
router.use(v1ResponseEnvelopeMiddleware);

router.get('/health', async (_req, res) => {
  try {
    await connectDb();
    res.json({ ok: true, database: 'mongodb', storage: 'gridfs', connected: true, version: 'v1' });
  } catch (err: unknown) {
    const e = err as { status?: number; message?: string };
    res.status(e?.status || 503).json({
      success: false,
      errorCode: 'DATABASE_UNAVAILABLE',
      message: e?.message || 'MongoDB unavailable',
      error: e?.message || 'MongoDB unavailable',
    });
  }
});

router.use('/auth', authRoutes);
router.use('/orders', orderRoutes);
router.use('/documents', documentRoutes);
router.use('/translations/jobs', translationJobsRouter);
router.use('/translation-memory', translationMemoryRouter);
router.use('/jobs', jobRoutes);
router.use('/ai', aiRoutes);
router.get('/notifications', asyncHandler(requireAuth), asyncHandler(listStaffNotificationsHandler));
router.use('/public', publicRoutes);
router.use('/citizen', citizenRoutes);
router.use('/admin', adminRoutes);

export default router;
