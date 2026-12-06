import { Router } from 'express';
import { asyncHandler } from '../middleware/authMiddleware.js';
import { validateRequest } from '../middleware/validate.js';
import { credentialLoginBodySchema, googleStartQuerySchema } from '../schemas/authSchemas.js';
import {
  getSessionInfo,
  handleGoogleCallback,
  loginWithCredentials,
  logout,
  startGoogleOAuth,
} from '../controllers/authController.js';

const router = Router();

router.get('/', asyncHandler(getSessionInfo));
router.post('/', validateRequest({ body: credentialLoginBodySchema }), asyncHandler(loginWithCredentials));
router.delete('/', asyncHandler(logout));
router.get('/google', validateRequest({ query: googleStartQuerySchema }), startGoogleOAuth);
router.get('/google/callback', asyncHandler(handleGoogleCallback));

export default router;
