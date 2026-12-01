import * as authService from '../services/auth.service.js';

export async function register(req, res) {
  const result = await authService.register(req.body);
  res.status(201).json({
    success: true,
    message: 'Your account has been created.',
    data: result,
  });
}

export async function login(req, res) {
  const result = await authService.login(req.body);
  res.json({
    success: true,
    message: 'Welcome back.',
    data: result,
  });
}

export async function me(req, res) {
  const user = await authService.getCurrentUser(req.user.user_id);
  res.json({ success: true, data: { user } });
}

export async function updateProfile(req, res) {
  const user = await authService.updateProfile(req.user.user_id, req.body);
  res.json({ success: true, message: 'Profile updated.', data: { user } });
}

export async function changePassword(req, res) {
  await authService.changePassword(req.user.user_id, req.body);
  res.json({ success: true, message: 'Password changed successfully.' });
}
