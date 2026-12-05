import { Router } from 'express';
import { asyncHandler, requireAuth } from '../middleware/authMiddleware.js';
import { uploadSingleDocument } from '../middleware/uploadMiddleware.js';
import {
  checkDuplicate,
  getProtectedDocumentFile,
  uploadDocument,
} from '../controllers/documentController.js';

const router = Router();

router.use(asyncHandler(requireAuth));
router.post('/check-duplicate', asyncHandler(checkDuplicate));
router.post('/upload', uploadSingleDocument, asyncHandler(uploadDocument));
router.get('/:id/file', asyncHandler(getProtectedDocumentFile));

export default router;
