import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { asyncHandler } from '../utils/http.js';
import * as controller from '../controllers/auth.controller.js';
import { validate, schemas } from '../validation/schemas.js';
import { authRequired } from '../middleware/auth.js';

const router = Router();

const credentialLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: {
    success: false,
    error: {
      code: 'RATE_LIMITED',
      message: 'Too many credential attempts. Please wait a few minutes and try again.',
    },
  },
});

router.post(
  '/register',
  credentialLimiter,
  validate({ body: schemas.register }),
  asyncHandler(controller.register),
);
router.post('/login', credentialLimiter, validate({ body: schemas.login }), asyncHandler(controller.login));
router.get('/me', authRequired, asyncHandler(controller.me));
router.patch(
  '/profile',
  authRequired,
  validate({ body: schemas.updateProfile }),
  asyncHandler(controller.updateProfile),
);
router.patch(
  '/password',
  authRequired,
  validate({ body: schemas.changePassword }),
  asyncHandler(controller.changePassword),
);

export default router;
