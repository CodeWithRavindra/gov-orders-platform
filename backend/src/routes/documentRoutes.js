import { Router } from 'express';
import { asyncHandler, requireAuth } from '../middleware/authMiddleware.js';
import { uploadSingleDocument } from '../middleware/uploadMiddleware.js';
import { validateRequest } from '../middleware/validate.js';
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

router.use(asyncHandler(requireAuth));
router.post(
  '/check-duplicate',
  validateRequest({ body: checkDuplicateBodySchema }),
  asyncHandler(checkDuplicate)
);
router.post('/upload', uploadSingleDocument, asyncHandler(uploadDocument));
router.get(
  '/:id/file',
  validateRequest({ params: idParamSchema, query: fileDispositionQuerySchema }),
  asyncHandler(getProtectedDocumentFile)
);

export default router;
