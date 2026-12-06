import { Router } from 'express';
import { asyncHandler } from '../middleware/authMiddleware.js';
import { validateRequest } from '../middleware/validate.js';
import { createEndpointRateLimiter } from '../services/rateLimitService.js';
import { credentialLoginBodySchema, googleStartQuerySchema } from '../schemas/authSchemas.js';
import {
  getSessionInfo,
  handleGoogleCallback,
  loginWithCredentials,
  logout,
  startGoogleOAuth,
} from '../controllers/authController.js';

const router = Router();
const authBurstLimiter = createEndpointRateLimiter({
  bucket: 'auth:requests',
  maxRequests: 50,
  windowMs: 10 * 60_000,
  message: 'Too many authentication requests from this address. Please wait before retrying.',
});

router.get('/', asyncHandler(getSessionInfo));
router.post('/', authBurstLimiter, validateRequest({ body: credentialLoginBodySchema }), asyncHandler(loginWithCredentials));
router.delete('/', asyncHandler(logout));
router.get('/google', authBurstLimiter, validateRequest({ query: googleStartQuerySchema }), startGoogleOAuth);
router.get('/google/callback', authBurstLimiter, asyncHandler(handleGoogleCallback));

export default router;
