import { Router } from 'express';
import { asyncHandler, requireAuth } from '../middleware/authMiddleware.js';
import {
  addCitizenBookmark,
  clearCitizenSearchHistory,
  getCitizenPreferences,
  listMyCitizenFeedback,
  markAllCitizenOrdersRead,
  markCitizenNotificationsRead,
  markCitizenOrderRead,
  recordCitizenDownloaded,
  recordCitizenSearchHistory,
  recordCitizenViewed,
  removeCitizenBookmark,
  submitCitizenFeedback,
  updateCitizenFolders,
  updateCitizenPreferences,
} from '../controllers/citizenController.js';

const router = Router();

router.get('/preferences', requireAuth, asyncHandler(getCitizenPreferences));
router.patch('/preferences', requireAuth, asyncHandler(updateCitizenPreferences));
router.post('/bookmarks/:orderId', requireAuth, asyncHandler(addCitizenBookmark));
router.delete('/bookmarks/:orderId', requireAuth, asyncHandler(removeCitizenBookmark));
router.put('/folders', requireAuth, asyncHandler(updateCitizenFolders));
router.post('/read/:orderId', requireAuth, asyncHandler(markCitizenOrderRead));
router.post('/read-all', requireAuth, asyncHandler(markAllCitizenOrdersRead));
router.post('/viewed/:orderId', requireAuth, asyncHandler(recordCitizenViewed));
router.post('/downloaded/:orderId', requireAuth, asyncHandler(recordCitizenDownloaded));
router.post('/search-history', requireAuth, asyncHandler(recordCitizenSearchHistory));
router.delete('/search-history', requireAuth, asyncHandler(clearCitizenSearchHistory));
router.post('/notifications/read', requireAuth, asyncHandler(markCitizenNotificationsRead));
router.post('/feedback', requireAuth, asyncHandler(submitCitizenFeedback));
router.get('/feedback', requireAuth, asyncHandler(listMyCitizenFeedback));

export default router;
