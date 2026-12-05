import { Router } from 'express';
import { asyncHandler, requireAuth } from '../middleware/authMiddleware.js';
import {
  createOrder,
  getOrderById,
  listOrders,
  patchOrder,
} from '../controllers/orderController.js';

const router = Router();

router.use(asyncHandler(requireAuth));
router.get('/', asyncHandler(listOrders));
router.post('/', asyncHandler(createOrder));
router.get('/:id', asyncHandler(getOrderById));
router.patch('/:id', asyncHandler(patchOrder));

export default router;
