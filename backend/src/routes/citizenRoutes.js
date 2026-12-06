import { Router } from 'express';
import { asyncHandler, requireAuth } from '../middleware/authMiddleware.js';
import { validateRequest } from '../middleware/validate.js';
import { orderIdParamSchema } from '../schemas/commonSchemas.js';
import {
  bookmarkBodySchema,
  citizenFeedbackBodySchema,
  downloadedBodySchema,
  foldersBodySchema,
  notificationsReadBodySchema,
  searchHistoryBodySchema,
  updateCitizenPrefsSchema,
} from '../schemas/citizenSchemas.js';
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
router.patch(
  '/preferences',
  requireAuth,
  validateRequest({ body: updateCitizenPrefsSchema }),
  asyncHandler(updateCitizenPreferences)
);
router.post(
  '/bookmarks/:orderId',
  requireAuth,
  validateRequest({ params: orderIdParamSchema, body: bookmarkBodySchema }),
  asyncHandler(addCitizenBookmark)
);
router.delete(
  '/bookmarks/:orderId',
  requireAuth,
  validateRequest({ params: orderIdParamSchema }),
  asyncHandler(removeCitizenBookmark)
);
router.put(
  '/folders',
  requireAuth,
  validateRequest({ body: foldersBodySchema }),
  asyncHandler(updateCitizenFolders)
);
router.post(
  '/read/:orderId',
  requireAuth,
  validateRequest({ params: orderIdParamSchema }),
  asyncHandler(markCitizenOrderRead)
);
router.post('/read-all', requireAuth, asyncHandler(markAllCitizenOrdersRead));
router.post(
  '/viewed/:orderId',
  requireAuth,
  validateRequest({ params: orderIdParamSchema }),
  asyncHandler(recordCitizenViewed)
);
router.post(
  '/downloaded/:orderId',
  requireAuth,
  validateRequest({ params: orderIdParamSchema, body: downloadedBodySchema }),
  asyncHandler(recordCitizenDownloaded)
);
router.post(
  '/search-history',
  requireAuth,
  validateRequest({ body: searchHistoryBodySchema }),
  asyncHandler(recordCitizenSearchHistory)
);
router.delete('/search-history', requireAuth, asyncHandler(clearCitizenSearchHistory));
router.post(
  '/notifications/read',
  requireAuth,
  validateRequest({ body: notificationsReadBodySchema }),
  asyncHandler(markCitizenNotificationsRead)
);
router.post(
  '/feedback',
  requireAuth,
  validateRequest({ body: citizenFeedbackBodySchema }),
  asyncHandler(submitCitizenFeedback)
);
router.get('/feedback', requireAuth, asyncHandler(listMyCitizenFeedback));

export default router;
