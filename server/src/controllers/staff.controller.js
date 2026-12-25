import * as queueService from '../services/queue.service.js';
import { validateQrCode } from '../services/qrcode.service.js';
import { validateTokenForScan } from '../services/qr.validation.service.js';
import { AppError } from '../utils/errors.js';

export async function overview(req, res) {
  const data = await queueService.getStaffOverview(req.user);
  res.json({ success: true, data });
}

export async function queue(req, res) {
  const data = await queueService.getStaffQueue(req.user, req.params.id);
  res.json({ success: true, data });
}

export async function setAvailability(req, res) {
  const data = await queueService.setCounterAvailability(
    req.user,
    req.params.id,
    req.body.isAvailable,
  );
  res.json({
    success: true,
    message: data.isAvailable ? 'Counter opened.' : 'Counter closed.',
    data,
  });
}

export async function callNext(req, res) {
  const data = await queueService.callNextToken(req.user, req.params.id);
  res.json({
    success: true,
    message: `Token ${data.token.label} called.`,
    data,
  });
}

export async function recall(req, res) {
  const data = await queueService.recallToken(req.user, req.params.id, req.body.counterId);
  res.json({ success: true, message: `Token ${data.label} recalled.`, data });
}

export async function skip(req, res) {
  const data = await queueService.skipToken(req.user, req.params.id, req.body.counterId);
  res.json({ success: true, message: `Token ${data.label} marked as a no-show.`, data });
}

export async function complete(req, res) {
  const data = await queueService.completeToken(req.user, req.params.id, req.body.counterId);
  res.json({ success: true, message: `Token ${data.label} completed.`, data });
}

export async function callAgain(req, res) {
  const data = await queueService.callAgainToken(req.user, req.params.id, req.body.counterId);
  res.json({ success: true, message: `Token ${data.label} called again.`, data });
}

export async function scanQr(req, res) {
  const qrResult = validateQrCode(req.body.reference);
  if (!qrResult.valid) {
    throw new AppError(400, qrResult.error, qrResult.code);
  }

  const data = await validateTokenForScan(req.user, qrResult);
  res.json({
    success: true,
    message: `Token ${data.token.label} verified.`,
    data,
  });
}