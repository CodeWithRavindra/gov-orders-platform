import { Router } from 'express';
import { asyncHandler } from '../middleware/authMiddleware.js';
import { getPublishedOrderFile, listPublishedOrders } from '../controllers/publicController.js';

const router = Router();

router.get('/', asyncHandler(listPublishedOrders));
router.get('/:id/file', asyncHandler(getPublishedOrderFile));

export default router;
