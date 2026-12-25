import { Router } from 'express';
import { asyncHandler } from '../utils/http.js';
import * as controller from '../controllers/admin.controller.js';
import { validate, schemas } from '../validation/schemas.js';
import { authRequired, requireRole } from '../middleware/auth.js';

const router = Router();

router.use(authRequired, requireRole('ADMIN'));

router.get('/overview', asyncHandler(controller.overview));

router.get('/users', validate({ query: schemas.listUsersQuery }), asyncHandler(controller.listUsers));
router.get('/users/:id', validate({ params: schemas.idParam }), asyncHandler(controller.getUser));
router.post('/users', validate({ body: schemas.userCreate }), asyncHandler(controller.createUser));
router.patch(
  '/users/:id',
  validate({ params: schemas.idParam, body: schemas.userUpdate }),
  asyncHandler(controller.updateUser),
);
router.delete('/users/:id', validate({ params: schemas.idParam }), asyncHandler(controller.deleteUser));

router.get('/services', asyncHandler(controller.listServices));
router.post('/services', validate({ body: schemas.serviceCreate }), asyncHandler(controller.createService));
router.patch(
  '/services/:id',
  validate({ params: schemas.idParam, body: schemas.serviceUpdate }),
  asyncHandler(controller.updateService),
);
router.delete(
  '/services/:id',
  validate({ params: schemas.idParam }),
  asyncHandler(controller.deleteService),
);

router.get('/counters', asyncHandler(controller.listCounters));
router.post('/counters', validate({ body: schemas.counterCreate }), asyncHandler(controller.createCounter));
router.patch(
  '/counters/:id',
  validate({ params: schemas.idParam, body: schemas.counterUpdate }),
  asyncHandler(controller.updateCounter),
);
router.delete(
  '/counters/:id',
  validate({ params: schemas.idParam }),
  asyncHandler(controller.deleteCounter),
);
router.put(
  '/counters/:id/staff',
  validate({ params: schemas.idParam, body: schemas.counterStaff }),
  asyncHandler(controller.setCounterStaff),
);

router.get('/feedback', validate({ query: schemas.feedbackQuery }), asyncHandler(controller.listFeedback));

router.get('/queues', asyncHandler(controller.listQueues));
router.patch(
  '/services/:id/queue-status',
  validate({ params: schemas.idParam, body: schemas.queueStatus }),
  asyncHandler(controller.setQueueStatus),
);

router.get('/tokens', validate({ query: schemas.adminTokensQuery }), asyncHandler(controller.listTokens));
router.get('/tokens/:id', validate({ params: schemas.idParam }), asyncHandler(controller.getToken));
router.post(
  '/tokens/:id/cancel',
  validate({ params: schemas.idParam }),
  asyncHandler(controller.cancelToken),
);

router.get(
  '/analytics',
  validate({ query: schemas.analyticsQuery }),
  asyncHandler(controller.analytics),
);
router.get(
  '/reports/export',
  validate({ query: schemas.reportQuery }),
  asyncHandler(controller.exportReport),
);

router.get('/settings', asyncHandler(controller.settings));
router.put(
  '/settings',
  validate({ body: schemas.settingsUpdate }),
  asyncHandler(controller.updateSettings),
);

export default router;
