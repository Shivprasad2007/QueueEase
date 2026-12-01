import { Router } from 'express';
import { asyncHandler } from '../utils/http.js';
import * as controller from '../controllers/public.controller.js';

const router = Router();

router.get('/services', asyncHandler(controller.services));
router.get('/config', asyncHandler(controller.config));

export default router;
