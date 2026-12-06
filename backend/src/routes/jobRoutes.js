import { Router } from 'express';
import { asyncHandler, requireAuth } from '../middleware/authMiddleware.js';
import { validateRequest } from '../middleware/validate.js';
import { jobIdParamSchema } from '../schemas/commonSchemas.js';
import { listJobsQuerySchema, startDocumentProcessingBodySchema } from '../schemas/jobSchemas.js';
import {
  cancelJobHandler,
  getJobProgressHandler,
  getJobStatusHandler,
  listJobsHandler,
  retryJobHandler,
  startDocumentProcessingHandler,
} from '../controllers/jobController.js';

const router = Router();

router.use(asyncHandler(requireAuth));
router.get('/', validateRequest({ query: listJobsQuerySchema }), asyncHandler(listJobsHandler));
router.post(
  '/document-processing',
  validateRequest({ body: startDocumentProcessingBodySchema }),
  asyncHandler(startDocumentProcessingHandler)
);
router.get('/:jobId', validateRequest({ params: jobIdParamSchema }), asyncHandler(getJobStatusHandler));
router.get('/:jobId/progress', validateRequest({ params: jobIdParamSchema }), asyncHandler(getJobProgressHandler));
router.post('/:jobId/retry', validateRequest({ params: jobIdParamSchema }), asyncHandler(retryJobHandler));
router.post('/:jobId/cancel', validateRequest({ params: jobIdParamSchema }), asyncHandler(cancelJobHandler));

export default router;
