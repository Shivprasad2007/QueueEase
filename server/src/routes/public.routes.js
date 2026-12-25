import { Router } from 'express';
import { asyncHandler } from '../utils/http.js';
import * as controller from '../controllers/public.controller.js';
import { authRequired, requireRole } from '../middleware/auth.js';
import { validate, schemas } from '../validation/schemas.js';
import { qrRateLimiter } from '../middleware/rateLimit.js';

const router = Router();

router.get('/services', asyncHandler(controller.services));
router.get('/config', asyncHandler(controller.config));
router.get('/queue-display', asyncHandler(controller.queueDisplay));

// Customer QR route. The rate limiter runs after authentication so the bucket
// is keyed per customer account rather than a shared proxy/NAT IP address.
router.get(
  '/qr/generate/:tokenId',
  authRequired,
  requireRole('CUSTOMER'),
  qrRateLimiter,
  validate({ params: schemas.qrTokenParam }),
  asyncHandler(controller.qrGenerate),
);

export default router;
