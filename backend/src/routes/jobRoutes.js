import { Router } from 'express';
import { asyncHandler, requirePermission } from '../middleware/authMiddleware.js';
import { validateRequest } from '../middleware/validate.js';
import { PERMISSIONS } from '../services/rbacService.js';
import { createEndpointRateLimiter } from '../services/rateLimitService.js';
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
const jobMutationLimiter = createEndpointRateLimiter({
  bucket: 'jobs:mutate',
  maxRequests: 30,
  windowMs: 60_000,
  message: 'Job processing rate limit exceeded. Please retry shortly.',
});

router.get('/', asyncHandler(requirePermission(PERMISSIONS.JOBS_READ, 'Forbidden: Staff job read permission required.')), validateRequest({ query: listJobsQuerySchema }), asyncHandler(listJobsHandler));
router.post(
  '/document-processing',
  asyncHandler(requirePermission(PERMISSIONS.JOBS_MANAGE, 'Forbidden: Job management permission required.')),
  jobMutationLimiter,
  validateRequest({ body: startDocumentProcessingBodySchema }),
  asyncHandler(startDocumentProcessingHandler)
);
router.get('/:jobId', asyncHandler(requirePermission(PERMISSIONS.JOBS_READ, 'Forbidden: Staff job read permission required.')), validateRequest({ params: jobIdParamSchema }), asyncHandler(getJobStatusHandler));
router.get('/:jobId/progress', asyncHandler(requirePermission(PERMISSIONS.JOBS_READ, 'Forbidden: Staff job read permission required.')), validateRequest({ params: jobIdParamSchema }), asyncHandler(getJobProgressHandler));
router.post('/:jobId/retry', asyncHandler(requirePermission(PERMISSIONS.JOBS_MANAGE, 'Forbidden: Job management permission required.')), jobMutationLimiter, validateRequest({ params: jobIdParamSchema }), asyncHandler(retryJobHandler));
router.post('/:jobId/cancel', asyncHandler(requirePermission(PERMISSIONS.JOBS_MANAGE, 'Forbidden: Job management permission required.')), jobMutationLimiter, validateRequest({ params: jobIdParamSchema }), asyncHandler(cancelJobHandler));

export default router;
