import { Router } from 'express';
import { asyncHandler } from '../middleware/authMiddleware.js';
import { validateRequest } from '../middleware/validate.js';
import { idParamSchema } from '../schemas/commonSchemas.js';
import { fileDispositionQuerySchema } from '../schemas/documentSchemas.js';
import {
  enquiryLookupQuerySchema,
  enquirySubmitBodySchema,
  publicListQuerySchema,
  publicSearchQuerySchema,
  refCodeParamSchema,
} from '../schemas/publicSchemas.js';
import {
  getPortalStats,
  getPublicContactInfo,
  getPublicVerificationQrHandler,
  getPublishedOrderDetail,
  getPublishedOrderFile,
  listPublicAnnouncements,
  listPublishedOrders,
  lookupPublicEnquiry,
  searchPublishedOrders,
  submitPublicEnquiry,
  verifyPublicOrderHandler,
} from '../controllers/publicController.js';

const router = Router();

router.get('/', validateRequest({ query: publicListQuerySchema }), asyncHandler(listPublishedOrders));
router.get('/stats', asyncHandler(getPortalStats));
router.get('/search', validateRequest({ query: publicSearchQuerySchema }), asyncHandler(searchPublishedOrders));
router.get('/announcements', asyncHandler(listPublicAnnouncements));
router.get('/contact', asyncHandler(getPublicContactInfo));
router.post('/enquiries', validateRequest({ body: enquirySubmitBodySchema }), asyncHandler(submitPublicEnquiry));
router.get(
  '/enquiries/:refCode',
  validateRequest({ params: refCodeParamSchema, query: enquiryLookupQuerySchema }),
  asyncHandler(lookupPublicEnquiry)
);
router.get('/doc/:id', validateRequest({ params: idParamSchema }), asyncHandler(getPublishedOrderDetail));
router.get('/verify/:id', validateRequest({ params: idParamSchema }), asyncHandler(verifyPublicOrderHandler));
router.get('/verify/:id/qr', validateRequest({ params: idParamSchema }), asyncHandler(getPublicVerificationQrHandler));
router.get(
  '/:id/file',
  validateRequest({ params: idParamSchema, query: fileDispositionQuerySchema }),
  asyncHandler(getPublishedOrderFile)
);

export default router;
