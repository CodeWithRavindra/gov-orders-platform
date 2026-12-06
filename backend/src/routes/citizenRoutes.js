import { Router } from 'express';
import { asyncHandler, requireAuth } from '../middleware/authMiddleware.js';
import {
  addCitizenBookmark,
  getCitizenPreferences,
  markAllCitizenOrdersRead,
  markCitizenOrderRead,
  removeCitizenBookmark,
  updateCitizenPreferences,
} from '../controllers/citizenController.js';

const router = Router();

router.get('/preferences', requireAuth, asyncHandler(getCitizenPreferences));
router.patch('/preferences', requireAuth, asyncHandler(updateCitizenPreferences));
router.post('/bookmarks/:orderId', requireAuth, asyncHandler(addCitizenBookmark));
router.delete('/bookmarks/:orderId', requireAuth, asyncHandler(removeCitizenBookmark));
router.post('/read/:orderId', requireAuth, asyncHandler(markCitizenOrderRead));
router.post('/read-all', requireAuth, asyncHandler(markAllCitizenOrdersRead));

export default router;
