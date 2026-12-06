import { Router } from 'express';
import { asyncHandler, requirePermission } from '../middleware/authMiddleware.js';
import { uploadSingleDocument } from '../middleware/uploadMiddleware.js';
import { validateRequest } from '../middleware/validate.js';
import { createEndpointRateLimiter } from '../services/rateLimitService.js';
import { PERMISSIONS } from '../services/rbacService.js';
import { idParamSchema } from '../schemas/commonSchemas.js';
import {
  checkDuplicateBodySchema,
  fileDispositionQuerySchema,
} from '../schemas/documentSchemas.js';
import {
  checkDuplicate,
  getProtectedDocumentFile,
  uploadDocument,
} from '../controllers/documentController.js';

const router = Router();
const uploadRateLimiter = createEndpointRateLimiter({
  bucket: 'documents:upload',
  maxRequests: 40,
  windowMs: 5 * 60_000,
  message: 'Upload rate limit exceeded. Please wait before uploading additional files.',
});

router.post(
  '/check-duplicate',
  asyncHandler(requirePermission(PERMISSIONS.DOCUMENTS_UPLOAD, 'Forbidden: Upload permission required.')),
  uploadRateLimiter,
  validateRequest({ body: checkDuplicateBodySchema }),
  asyncHandler(checkDuplicate)
);
router.post(
  '/upload',
  asyncHandler(requirePermission(PERMISSIONS.DOCUMENTS_UPLOAD, 'Forbidden: Only Government Officials and Super Administrators can upload documents.')),
  uploadRateLimiter,
  uploadSingleDocument,
  asyncHandler(uploadDocument)
);
router.get(
  '/:id/file',
  asyncHandler(requirePermission(PERMISSIONS.PUBLIC_READ)),
  validateRequest({ params: idParamSchema, query: fileDispositionQuerySchema }),
  asyncHandler(getProtectedDocumentFile)
);

export default router;
