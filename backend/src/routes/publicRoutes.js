import { Router } from 'express';
import { asyncHandler } from '../middleware/authMiddleware.js';
import {
  getPortalStats,
  getPublicContactInfo,
  getPublishedOrderDetail,
  getPublishedOrderFile,
  listPublicAnnouncements,
  listPublishedOrders,
  lookupPublicEnquiry,
  searchPublishedOrders,
  submitPublicEnquiry,
} from '../controllers/publicController.js';

const router = Router();

router.get('/', asyncHandler(listPublishedOrders));
router.get('/stats', asyncHandler(getPortalStats));
router.get('/search', asyncHandler(searchPublishedOrders));
router.get('/announcements', asyncHandler(listPublicAnnouncements));
router.get('/contact', asyncHandler(getPublicContactInfo));
router.post('/enquiries', asyncHandler(submitPublicEnquiry));
router.get('/enquiries/:refCode', asyncHandler(lookupPublicEnquiry));
router.get('/doc/:id', asyncHandler(getPublishedOrderDetail));
router.get('/:id/file', asyncHandler(getPublishedOrderFile));

export default router;
