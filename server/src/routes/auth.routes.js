import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { asyncHandler } from '../utils/http.js';
import * as controller from '../controllers/auth.controller.js';
import { validate, schemas } from '../validation/schemas.js';
import { authRequired } from '../middleware/auth.js';
import { trustedOrigin } from '../middleware/origin.js';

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
  trustedOrigin,
  credentialLimiter,
  validate({ body: schemas.register }),
  asyncHandler(controller.register),
);
router.post(
  '/login',
  trustedOrigin,
  credentialLimiter,
  validate({ body: schemas.login }),
  asyncHandler(controller.login),
);
router.post('/refresh', trustedOrigin, asyncHandler(controller.refresh));
router.post('/logout', trustedOrigin, asyncHandler(controller.logout));
router.post('/logout-all', trustedOrigin, authRequired, asyncHandler(controller.logoutAll));

router.get('/me', authRequired, asyncHandler(controller.me));
router.get('/sessions', authRequired, asyncHandler(controller.sessions));
router.delete('/sessions', trustedOrigin, authRequired, asyncHandler(controller.revokeOtherSessions));
router.delete(
  '/sessions/:familyId',
  trustedOrigin,
  authRequired,
  validate({ params: schemas.sessionIdParam }),
  asyncHandler(controller.revokeSession),
);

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
