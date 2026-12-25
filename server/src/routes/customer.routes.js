import { Router } from 'express';
import { asyncHandler } from '../utils/http.js';
import * as controller from '../controllers/customer.controller.js';
import { validate, schemas } from '../validation/schemas.js';
import { authRequired, requireRole } from '../middleware/auth.js';

const router = Router();

router.use(authRequired, requireRole('CUSTOMER'));

router.get('/overview', asyncHandler(controller.overview));
router.get('/services', asyncHandler(controller.services));
router.post(
  '/tokens',
  validate({ body: schemas.createToken }),
  asyncHandler(controller.generateToken),
);
router.get(
  '/tokens',
  validate({ query: schemas.customerTokensQuery }),
  asyncHandler(controller.listTokens),
);
router.get(
  '/tokens/:id',
  validate({ params: schemas.idParam }),
  asyncHandler(controller.getToken),
);
router.post(
  '/tokens/:id/cancel',
  validate({ params: schemas.idParam }),
  asyncHandler(controller.cancelToken),
);
router.post(
  '/tokens/:id/feedback',
  validate({ params: schemas.idParam, body: schemas.feedbackCreate }),
  asyncHandler(controller.submitFeedback),
);

router.get(
  '/notifications',
  validate({ query: schemas.notificationQuery }),
  asyncHandler(controller.notifications),
);
router.patch(
  '/notifications/:id/read',
  validate({ params: schemas.idParam }),
  asyncHandler(controller.markNotificationRead),
);
router.post('/notifications/read-all', asyncHandler(controller.markAllNotificationsRead));

export default router;
