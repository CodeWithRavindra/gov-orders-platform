import { Router } from 'express';
import { asyncHandler, requireAuth } from '../middleware/authMiddleware.js';
import { validateRequest } from '../middleware/validate.js';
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

router.use(asyncHandler(requireAuth));

router.post('/ask', validateRequest({ body: aiAskBodySchema }), asyncHandler(askAiHandler));
router.post('/summarize', validateRequest({ body: aiSummarizeBodySchema }), asyncHandler(summarizeAiHandler));
router.get('/history', validateRequest({ query: aiHistoryQuerySchema }), asyncHandler(getAiHistoryHandler));
router.post('/feedback', validateRequest({ body: aiFeedbackBodySchema }), asyncHandler(submitAiFeedbackHandler));
router.get('/diagnostics', asyncHandler(getAiDiagnosticsHandler));
router.post('/reindex', asyncHandler(reindexPublishedAiHandler));

export default router;
