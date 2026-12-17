import * as authService from '../services/auth.service.js';
import * as sessionService from '../services/session.service.js';
import { verifyToken, extractBearerToken } from '../middleware/auth.js';
import { setRefreshCookie, clearRefreshCookie, readRefreshCookie } from '../utils/cookies.js';
import { unauthorized, notFound } from '../utils/errors.js';

function publicSession(result) {
  // The refresh token is delivered only as an HttpOnly cookie, never in JSON.
  const { refreshToken: _refreshToken, refreshMaxAgeMs: _refreshMaxAgeMs, ...data } = result;
  return data;
}

function sendSession(res, result, { status = 200, message } = {}) {
  setRefreshCookie(res, result.refreshToken, result.refreshMaxAgeMs);
  res.status(status).json({ success: true, message, data: publicSession(result) });
}

export async function register(req, res) {
  const result = await authService.register(req.body, sessionService.describeRequest(req));
  sendSession(res, result, { status: 201, message: 'Your account has been created.' });
}

export async function login(req, res) {
  const result = await authService.login(req.body, sessionService.describeRequest(req));
  sendSession(res, result, { message: 'Welcome back.' });
}

export async function refresh(req, res) {
  const rawToken = readRefreshCookie(req);
  if (!rawToken) {
    // No session to rotate: also clear any stale hint so the client stops
    // attempting speculative bootstrap refreshes.
    clearRefreshCookie(res);
    throw unauthorized('No active session was found. Please sign in.');
  }

  try {
    const result = await authService.refresh(rawToken, sessionService.describeRequest(req));
    sendSession(res, result);
  } catch (error) {
    clearRefreshCookie(res);
    throw error;
  }
}

export async function logout(req, res) {
  const cookieToken = readRefreshCookie(req);
  if (cookieToken) {
    await sessionService.revokeSessionByToken(cookieToken);
  }

  const bearer = extractBearerToken(req);
  if (bearer) {
    try {
      const payload = verifyToken(bearer);
      if (payload.sid) await sessionService.revokeFamilyById(payload.sid);
    } catch {
      // Signing out is idempotent; an expired access token must not block it.
    }
  }

  clearRefreshCookie(res);
  res.json({ success: true, message: 'You have been signed out.' });
}

export async function logoutAll(req, res) {
  await sessionService.revokeAllSessions(req.user.user_id);
  clearRefreshCookie(res);
  res.json({ success: true, message: 'All sessions have been signed out.' });
}

export async function sessions(req, res) {
  const items = await sessionService.listUserSessions(req.user.user_id, req.auth?.sessionId);
  res.json({ success: true, data: { sessions: items } });
}

export async function revokeSession(req, res) {
  const affected = await sessionService.revokeFamily(req.user.user_id, req.params.familyId);
  if (!affected) throw notFound('Session not found.');
  res.json({ success: true, message: 'Session revoked.' });
}

export async function revokeOtherSessions(req, res) {
  await sessionService.revokeOtherSessions(req.user.user_id, req.auth?.sessionId);
  res.json({ success: true, message: 'Other sessions have been revoked.' });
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
  await authService.changePassword(req.user.user_id, req.body, {
    keepSessionId: req.auth?.sessionId,
  });
  res.json({ success: true, message: 'Password changed successfully.' });
}
