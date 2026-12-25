import { Router } from 'express';
import { asyncHandler } from '../utils/http.js';
import * as controller from '../controllers/staff.controller.js';
import { validate, schemas } from '../validation/schemas.js';
import { authRequired, requireRole } from '../middleware/auth.js';
import { qrRateLimiter } from '../middleware/rateLimit.js';

const router = Router();

router.use(authRequired, requireRole('STAFF'));

router.get('/overview', asyncHandler(controller.overview));
router.get(
  '/counters/:id/queue',
  validate({ params: schemas.idParam }),
  asyncHandler(controller.queue),
);
router.patch(
  '/counters/:id/availability',
  validate({ params: schemas.idParam, body: schemas.counterAvailability }),
  asyncHandler(controller.setAvailability),
);
router.post(
  '/counters/:id/call-next',
  validate({ params: schemas.idParam }),
  asyncHandler(controller.callNext),
);
router.post(
  '/tokens/:id/recall',
  validate({ params: schemas.idParam, body: schemas.counterTokenAction }),
  asyncHandler(controller.recall),
);
router.post(
  '/tokens/:id/skip',
  validate({ params: schemas.idParam, body: schemas.counterTokenAction }),
  asyncHandler(controller.skip),
);
router.post(
  '/tokens/:id/complete',
  validate({ params: schemas.idParam, body: schemas.counterTokenAction }),
  asyncHandler(controller.complete),
);
router.post(
  '/tokens/:id/call-again',
  validate({ params: schemas.idParam, body: schemas.counterTokenAction }),
  asyncHandler(controller.callAgain),
);

router.post(
  '/qr/scan',
  qrRateLimiter,
  validate({ body: schemas.qrScanBody }),
  asyncHandler(controller.scanQr),
);

export default router;
