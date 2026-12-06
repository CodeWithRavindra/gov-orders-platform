import { Router } from 'express';
import { asyncHandler, requireAuth } from '../middleware/authMiddleware.js';
import { validateRequest } from '../middleware/validate.js';
import { jobIdParamSchema } from '../schemas/commonSchemas.js';
import {
  createTranslationJobBodySchema,
  listTranslationJobsQuerySchema,
  translationMemoryQuerySchema,
} from '../schemas/translationSchemas.js';
import {
  createTranslationJob,
  listTranslationJobs,
  queryTranslationMemory,
  retryTranslationJob,
} from '../controllers/translationController.js';

export const translationJobsRouter = Router();
translationJobsRouter.use(asyncHandler(requireAuth));
translationJobsRouter.get(
  '/',
  validateRequest({ query: listTranslationJobsQuerySchema }),
  asyncHandler(listTranslationJobs)
);
translationJobsRouter.post(
  '/',
  validateRequest({ body: createTranslationJobBodySchema }),
  asyncHandler(createTranslationJob)
);
translationJobsRouter.post(
  '/:jobId/retry',
  validateRequest({ params: jobIdParamSchema }),
  asyncHandler(retryTranslationJob)
);

export const translationMemoryRouter = Router();
translationMemoryRouter.use(asyncHandler(requireAuth));
translationMemoryRouter.get(
  '/',
  validateRequest({ query: translationMemoryQuerySchema }),
  asyncHandler(queryTranslationMemory)
);
