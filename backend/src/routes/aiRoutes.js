import { Router } from 'express';
import { asyncHandler, requirePermission } from '../middleware/authMiddleware.js';
import { validateRequest } from '../middleware/validate.js';
import { createEndpointRateLimiter } from '../services/rateLimitService.js';
import { PERMISSIONS } from '../services/rbacService.js';
import {
  aiAskBodySchema,
  aiFeedbackBodySchema,
  aiHistoryQuerySchema,
  aiSummarizeBodySchema,
} from '../schemas/aiSchemas.js';
import {
  askAiHandler,
  getAiDiagnosticsHandler,
  getAiHistoryHandler,
  reindexPublishedAiHandler,
  submitAiFeedbackHandler,
  summarizeAiHandler,
} from '../controllers/aiController.js';

const router = Router();
const aiRateLimiter = createEndpointRateLimiter({
  bucket: 'ai:queries',
  maxRequests: 40,
  windowMs: 60_000,
  message: 'AI query rate limit reached. Please wait a moment before sending more questions.',
});

router.post('/ask', asyncHandler(requirePermission(PERMISSIONS.AI_ASK)), aiRateLimiter, validateRequest({ body: aiAskBodySchema }), asyncHandler(askAiHandler));
router.post('/summarize', asyncHandler(requirePermission(PERMISSIONS.AI_ASK)), aiRateLimiter, validateRequest({ body: aiSummarizeBodySchema }), asyncHandler(summarizeAiHandler));
router.get('/history', asyncHandler(requirePermission(PERMISSIONS.AI_ASK)), validateRequest({ query: aiHistoryQuerySchema }), asyncHandler(getAiHistoryHandler));
router.post('/feedback', asyncHandler(requirePermission(PERMISSIONS.AI_ASK)), validateRequest({ body: aiFeedbackBodySchema }), asyncHandler(submitAiFeedbackHandler));
router.get('/diagnostics', asyncHandler(requirePermission(PERMISSIONS.AI_DIAGNOSTICS, 'Forbidden: Super Admin privileges required for RAG diagnostics.')), asyncHandler(getAiDiagnosticsHandler));
router.post('/reindex', asyncHandler(requirePermission(PERMISSIONS.AI_DIAGNOSTICS, 'Forbidden: Super Admin privileges required to reindex corpus.')), asyncHandler(reindexPublishedAiHandler));

export default router;
