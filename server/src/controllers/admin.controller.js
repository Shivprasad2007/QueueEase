import * as adminService from '../services/admin.service.js';
import * as queueService from '../services/queue.service.js';
import * as analyticsService from '../services/analytics.service.js';
import * as settingService from '../services/setting.service.js';
import * as reportService from '../services/report.service.js';
import * as feedbackService from '../services/feedback.service.js';

export async function overview(_req, res) {
  const analytics = await analyticsService.getAnalytics(7);
  const queues = await adminService.listQueues();
  const recent = await adminService.listTokens({ page: 1, limit: 8 });
  res.json({
    success: true,
    data: {
      summary: analytics.summary,
      series: analytics.series,
      statusDistribution: analytics.statusDistribution,
      queues,
      recentTokens: recent.items,
      generatedAt: analytics.generatedAt,
    },
  });
}

export async function listUsers(req, res) {
  const data = await adminService.listUsers(req.query);
  res.json({ success: true, data });
}

export async function getUser(req, res) {
  const user = await adminService.getAdminUser(req.params.id);
  res.json({ success: true, data: { user } });
}

export async function createUser(req, res) {
  const user = await adminService.createUser(req.body);
  res.status(201).json({ success: true, message: 'Account created.', data: { user } });
}

export async function updateUser(req, res) {
  const user = await adminService.updateUser(req.user.user_id, req.params.id, req.body);
  res.json({ success: true, message: 'Account updated.', data: { user } });
}

export async function deleteUser(req, res) {
  await adminService.deleteUser(req.user.user_id, req.params.id);
  res.json({ success: true, message: 'Account deleted.' });
}

export async function listServices(_req, res) {
  const services = await adminService.listServices();
  res.json({ success: true, data: { services } });
}

export async function createService(req, res) {
  const service = await adminService.createService(req.body);
  res.status(201).json({ success: true, message: 'Service created.', data: { service } });
}

export async function updateService(req, res) {
  const service = await adminService.updateService(req.params.id, req.body);
  res.json({ success: true, message: 'Service updated.', data: { service } });
}

export async function deleteService(req, res) {
  await adminService.deleteService(req.params.id);
  res.json({ success: true, message: 'Service deleted.' });
}

export async function listCounters(_req, res) {
  const counters = await adminService.listCounters();
  res.json({ success: true, data: { counters } });
}

export async function createCounter(req, res) {
  const counter = await adminService.createCounter(req.body);
  res.status(201).json({ success: true, message: 'Counter created.', data: { counter } });
}

export async function updateCounter(req, res) {
  const counter = await adminService.updateCounter(req.params.id, req.body);
  res.json({ success: true, message: 'Counter updated.', data: { counter } });
}

export async function deleteCounter(req, res) {
  await adminService.deleteCounter(req.params.id);
  res.json({ success: true, message: 'Counter deleted.' });
}

export async function setCounterStaff(req, res) {
  const counter = await adminService.setCounterStaff(req.params.id, req.body.staffIds);
  res.json({ success: true, message: 'Counter assignments updated.', data: { counter } });
}

export async function listFeedback(req, res) {
  const data = await feedbackService.listAdminFeedback(req.query);
  res.json({ success: true, data });
}

export async function listQueues(_req, res) {
  const queues = await adminService.listQueues();
  res.json({ success: true, data: { queues } });
}

export async function setQueueStatus(req, res) {
  const queue = await queueService.setQueueStatus(req.params.id, req.body.status, req.user.user_id);
  res.json({
    success: true,
    message: `Queue ${req.body.status.toLowerCase()}.`,
    data: { queue },
  });
}

export async function listTokens(req, res) {
  const data = await adminService.listTokens(req.query);
  res.json({ success: true, data });
}

export async function getToken(req, res) {
  const data = await adminService.getTokenDetails(req.params.id);
  res.json({ success: true, data });
}

export async function cancelToken(req, res) {
  const token = await queueService.cancelTokenByAdmin(req.user.user_id, req.params.id);
  res.json({ success: true, message: `Token ${token.label} cancelled.`, data: { token } });
}

export async function analytics(req, res) {
  const data = await analyticsService.getAnalytics(Number(req.query.range));
  res.json({ success: true, data });
}

export async function settings(_req, res) {
  const items = await settingService.listSettings();
  res.json({ success: true, data: { settings: items } });
}

export async function updateSettings(req, res) {
  const items = await settingService.updateSettings(req.body.settings, req.user.user_id);
  res.json({ success: true, message: 'Settings saved.', data: { settings: items } });
}

export async function exportReport(req, res) {
  const report = await reportService.exportReport(req.query.type, {
    from: req.query.from,
    to: req.query.to,
  });
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${report.filename}"`);
  res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition');
  res.send(report.csv);
}
