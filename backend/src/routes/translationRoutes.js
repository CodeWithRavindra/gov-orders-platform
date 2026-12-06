import { Router } from 'express';
import { asyncHandler, requireAnyPermission, requirePermission } from '../middleware/authMiddleware.js';
import { validateRequest } from '../middleware/validate.js';
import { PERMISSIONS } from '../services/rbacService.js';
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
translationJobsRouter.use(
  asyncHandler(
    requireAnyPermission(
      [PERMISSIONS.ORDERS_TRANSLATE, PERMISSIONS.TRANSLATIONS_EDIT, PERMISSIONS.JOBS_READ],
      'Forbidden: Translation workflow permission required.'
    )
  )
);
translationJobsRouter.get(
  '/',
  validateRequest({ query: listTranslationJobsQuerySchema }),
  asyncHandler(listTranslationJobs)
);
translationJobsRouter.post(
  '/',
  asyncHandler(requireAnyPermission([PERMISSIONS.ORDERS_TRANSLATE, PERMISSIONS.TRANSLATIONS_EDIT], 'Forbidden: Missing translation permission.')),
  validateRequest({ body: createTranslationJobBodySchema }),
  asyncHandler(createTranslationJob)
);
translationJobsRouter.post(
  '/:jobId/retry',
  asyncHandler(requireAnyPermission([PERMISSIONS.ORDERS_TRANSLATE, PERMISSIONS.TRANSLATIONS_EDIT], 'Forbidden: Missing translation permission.')),
  validateRequest({ params: jobIdParamSchema }),
  asyncHandler(retryTranslationJob)
);

export const translationMemoryRouter = Router();
translationMemoryRouter.get(
  '/',
  asyncHandler(requirePermission(PERMISSIONS.TRANSLATION_MEMORY_READ, 'Forbidden: Translation Memory access is restricted to authorized staff.')),
  validateRequest({ query: translationMemoryQuerySchema }),
  asyncHandler(queryTranslationMemory)
);
