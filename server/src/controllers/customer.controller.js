import * as queueService from '../services/queue.service.js';
import * as notificationService from '../services/notification.service.js';
import * as feedbackService from '../services/feedback.service.js';

export async function overview(req, res) {
  const data = await queueService.getCustomerOverview(req.user.user_id);
  res.json({ success: true, data });
}

export async function services(_req, res) {
  const data = await queueService.getPublicServices();
  res.json({ success: true, data: { services: data } });
}

export async function generateToken(req, res) {
  const result = await queueService.createToken(req.user.user_id, req.body.serviceId);
  res.status(201).json({
    success: true,
    message: `Token ${result.token.label} generated.`,
    data: result,
  });
}

export async function listTokens(req, res) {
  const { page, limit } = req.query;
  const pageNumber = page || 1;
  const pageSize = limit || 20;
  const offset = (pageNumber - 1) * pageSize;
  const result = await queueService.listCustomerTokens(req.user.user_id, {
    status: req.query.status,
    page: pageNumber,
    limit: pageSize,
    offset,
  });
  res.json({
    success: true,
    data: {
      items: result.items,
      pagination: {
        page: pageNumber,
        limit: pageSize,
        total: result.total,
        totalPages: Math.max(1, Math.ceil(result.total / pageSize)),
      },
    },
  });
}

export async function getToken(req, res) {
  const token = await queueService.getCustomerToken(req.user.user_id, req.params.id);
  const history = await queueService.getTokenHistory(req.params.id);
  res.json({ success: true, data: { token, history } });
}

export async function cancelToken(req, res) {
  const result = await queueService.cancelCustomerToken(req.user.user_id, req.params.id);
  res.json({
    success: true,
    message: `Token ${result.label} cancelled.`,
    data: { token: result.token },
  });
}

export async function submitFeedback(req, res) {
  const result = await feedbackService.submitFeedback(
    req.user.user_id,
    req.params.id,
    req.body,
  );
  res.status(201).json({
    success: true,
    message: `Thank you for rating token ${result.tokenLabel}.`,
    data: { feedback: result.feedback },
  });
}

export async function notifications(req, res) {
  const data = await notificationService.listNotifications(req.user.user_id, req.query);
  res.json({ success: true, data });
}

export async function markNotificationRead(req, res) {
  const data = await notificationService.markAsRead(req.user.user_id, req.params.id);
  res.json({ success: true, message: 'Notification marked as read.', data });
}

export async function markAllNotificationsRead(req, res) {
  const data = await notificationService.markAllAsRead(req.user.user_id);
  res.json({ success: true, message: 'All notifications marked as read.', data });
}
