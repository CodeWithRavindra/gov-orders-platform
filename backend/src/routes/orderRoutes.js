import { Router } from 'express';
import { asyncHandler, requireAuth } from '../middleware/authMiddleware.js';
import { validateRequest } from '../middleware/validate.js';
import { idParamSchema } from '../schemas/commonSchemas.js';
import {
  createOrderBodySchema,
  listOrdersQuerySchema,
  patchOrderBodySchema,
  schedulePublishBodySchema,
  versionNumberParamSchema,
} from '../schemas/orderSchemas.js';
import {
  cancelScheduleOrderHandler,
  createOrder,
  getOrderById,
  getOrderVersionDetailHandler,
  getOrderVersionsHandler,
  listOrders,
  patchOrder,
  scheduleOrderHandler,
} from '../controllers/orderController.js';

const router = Router();

router.use(asyncHandler(requireAuth));
router.get('/', validateRequest({ query: listOrdersQuerySchema }), asyncHandler(listOrders));
router.post('/', validateRequest({ body: createOrderBodySchema }), asyncHandler(createOrder));
router.get('/:id', validateRequest({ params: idParamSchema }), asyncHandler(getOrderById));
router.get('/:id/versions', validateRequest({ params: idParamSchema }), asyncHandler(getOrderVersionsHandler));
router.get(
  '/:id/versions/:versionNumber',
  validateRequest({ params: versionNumberParamSchema }),
  asyncHandler(getOrderVersionDetailHandler)
);
router.post(
  '/:id/schedule',
  validateRequest({ params: idParamSchema, body: schedulePublishBodySchema }),
  asyncHandler(scheduleOrderHandler)
);
router.delete('/:id/schedule', validateRequest({ params: idParamSchema }), asyncHandler(cancelScheduleOrderHandler));
router.patch(
  '/:id',
  validateRequest({ params: idParamSchema, body: patchOrderBodySchema }),
  asyncHandler(patchOrder)
);

export default router;
