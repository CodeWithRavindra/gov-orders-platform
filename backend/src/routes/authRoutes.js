import { Router } from 'express';
import { asyncHandler } from '../middleware/authMiddleware.js';
import {
  getSessionInfo,
  handleGoogleCallback,
  loginWithCredentials,
  logout,
  startGoogleOAuth,
} from '../controllers/authController.js';

const router = Router();

router.get('/', asyncHandler(getSessionInfo));
router.post('/', asyncHandler(loginWithCredentials));
router.delete('/', asyncHandler(logout));
router.get('/google', startGoogleOAuth);
router.get('/google/callback', asyncHandler(handleGoogleCallback));

export default router;
