import { Router } from 'express';
import { asyncHandler, requireAuth } from '../middleware/authMiddleware.js';
import {
  createTranslationJob,
  listTranslationJobs,
  queryTranslationMemory,
  retryTranslationJob,
} from '../controllers/translationController.js';

export const translationJobsRouter = Router();
translationJobsRouter.use(asyncHandler(requireAuth));
translationJobsRouter.get('/', asyncHandler(listTranslationJobs));
translationJobsRouter.post('/', asyncHandler(createTranslationJob));
translationJobsRouter.post('/:jobId/retry', asyncHandler(retryTranslationJob));

export const translationMemoryRouter = Router();
translationMemoryRouter.use(asyncHandler(requireAuth));
translationMemoryRouter.get('/', asyncHandler(queryTranslationMemory));
