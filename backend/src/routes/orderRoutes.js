import { Router } from 'express';
import { asyncHandler, requireAuth } from '../middleware/authMiddleware.js';
import { validateRequest } from '../middleware/validate.js';
import { idParamSchema } from '../schemas/commonSchemas.js';
import {
  createOrderBodySchema,
  listOrdersQuerySchema,
  patchOrderBodySchema,
} from '../schemas/orderSchemas.js';
import {
  createOrder,
  getOrderById,
  listOrders,
  patchOrder,
} from '../controllers/orderController.js';

const router = Router();

router.use(asyncHandler(requireAuth));
router.get('/', validateRequest({ query: listOrdersQuerySchema }), asyncHandler(listOrders));
router.post('/', validateRequest({ body: createOrderBodySchema }), asyncHandler(createOrder));
router.get('/:id', validateRequest({ params: idParamSchema }), asyncHandler(getOrderById));
router.patch(
  '/:id',
  validateRequest({ params: idParamSchema, body: patchOrderBodySchema }),
  asyncHandler(patchOrder)
);

export default router;
