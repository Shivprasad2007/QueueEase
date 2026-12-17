import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { app, api, auth, DEMO, login, registerCustomer, resetRuntimeData } from './helpers.js';
import { env } from '../src/config/env.js';

const COOKIE_NAME = 'qe_refresh';
const HINT_COOKIE_NAME = 'qe_session_hint';

function findRefreshCookie(response) {
  const header = response.headers['set-cookie'] || [];
  return header.find((entry) => entry.startsWith(`${COOKIE_NAME}=`)) || null;
}

function findHintCookie(response) {
  const header = response.headers['set-cookie'] || [];
  return header.find((entry) => entry.startsWith(`${HINT_COOKIE_NAME}=`)) || null;
}

function hintCleared(response) {
  const hint = findHintCookie(response);
  return Boolean(hint) && (hint.startsWith(`${HINT_COOKIE_NAME}=;`) || hint.startsWith(`${HINT_COOKIE_NAME}="";`));
}

function cookiePair(setCookie) {
  return setCookie.split(';')[0];
}

function newAgent() {
  return request.agent(app);
}

describe('Session security, rotation and revocation', () => {
  beforeAll(async () => {
    await resetRuntimeData();
  });

  it('issues an HttpOnly refresh cookie and refreshes into a new access token', async () => {
    const agent = newAgent();
    const response = await agent.post('/api/auth/login').send(DEMO.customer).expect(200);

    const cookie = findRefreshCookie(response);
    expect(cookie).toBeTruthy();
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    expect(cookie).toMatch(/Path=\/api\/auth/i);

    expect(response.body.data.token).toBeTruthy();
    expect(response.body.data.user.email).toBe(DEMO.customer.email);
    expect(response.body.data.refreshToken).toBeUndefined();
    expect(response.body.data.refreshMaxAgeMs).toBeUndefined();

    const refreshed = await agent.post('/api/auth/refresh').expect(200);
    expect(refreshed.body.data.token).toBeTruthy();
    expect(refreshed.body.data.user.email).toBe(DEMO.customer.email);
    expect(refreshed.body.data.token).not.toBe(response.body.data.token);
    expect(cookiePair(findRefreshCookie(refreshed))).not.toBe(cookiePair(cookie));
  });

  it('treats a reused refresh token as theft and revokes the whole family', async () => {
    const agent = newAgent();
    const firstLogin = await agent.post('/api/auth/login').send(DEMO.customer).expect(200);
    const firstCookie = findRefreshCookie(firstLogin);

    const rotated = await agent.post('/api/auth/refresh').expect(200);
    const secondCookie = findRefreshCookie(rotated);
    const rotatedToken = rotated.body.data.token;

    expect(cookiePair(secondCookie)).not.toBe(cookiePair(firstCookie));

    // Replay the token that was already rotated. The family is revoked.
    const replay = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', cookiePair(firstCookie))
      .expect(401);
    expect(replay.body.error.message).toMatch(/already used|revoked/i);

    // The legitimate replacement token is invalid too, and so is its access token.
    await agent.post('/api/auth/refresh').expect(401);
    await api.get('/api/auth/me').set(auth(rotatedToken)).expect(401);
  });

  it('revokes the access token immediately on sign-out', async () => {
    const agent = newAgent();
    const response = await agent.post('/api/auth/login').send(DEMO.customer).expect(200);
    const token = response.body.data.token;

    await api.get('/api/auth/me').set(auth(token)).expect(200);
    await agent.post('/api/auth/logout').expect(200);

    await api.get('/api/auth/me').set(auth(token)).expect(401);
    await agent.post('/api/auth/refresh').expect(401);
  });

  it('lists active sessions and revokes a specific device', async () => {
    const deviceA = newAgent();
    const deviceB = newAgent();

    const sessionA = await deviceA
      .post('/api/auth/login')
      .set('User-Agent', 'QueueEase Test Device A')
      .send(DEMO.customer)
      .expect(200);
    const sessionB = await deviceB
      .post('/api/auth/login')
      .set('User-Agent', 'QueueEase Test Device B')
      .send(DEMO.customer)
      .expect(200);

    const list = await api
      .get('/api/auth/sessions')
      .set(auth(sessionA.body.data.token))
      .expect(200);
    const sessions = list.body.data.sessions;
    expect(sessions.length).toBeGreaterThanOrEqual(2);

    const current = sessions.find((entry) => entry.current);
    expect(current).toBeTruthy();
    expect(current.userAgent).toBe('QueueEase Test Device A');

    const other = sessions.find((entry) => entry.userAgent === 'QueueEase Test Device B');
    expect(other).toBeTruthy();
    expect(other.id).not.toBe(current.id);

    await api
      .delete(`/api/auth/sessions/${other.id}`)
      .set(auth(sessionA.body.data.token))
      .expect(200);

    await api.get('/api/auth/me').set(auth(sessionB.body.data.token)).expect(401);
    await api.get('/api/auth/me').set(auth(sessionA.body.data.token)).expect(200);
  });

  it('revokes other sessions after a password change', async () => {
    const owner = await registerCustomer({ name: 'Password Owner' });
    const otherDevice = newAgent();
    const otherLogin = await otherDevice
      .post('/api/auth/login')
      .send({ email: owner.user.email, password: owner.password })
      .expect(200);

    await api.get('/api/auth/me').set(auth(otherLogin.body.data.token)).expect(200);

    await api
      .patch('/api/auth/password')
      .set(auth(owner.token))
      .send({ currentPassword: owner.password, newPassword: 'NewSecret123' })
      .expect(200);

    await api.get('/api/auth/me').set(auth(otherLogin.body.data.token)).expect(401);
    await api.get('/api/auth/me').set(auth(owner.token)).expect(200);
  });

  it('rejects cookie-backed requests from an untrusted origin', async () => {
    await api
      .post('/api/auth/login')
      .set('Origin', 'https://evil.example')
      .send(DEMO.customer)
      .expect(403);

    await api
      .post('/api/auth/login')
      .set('Origin', 'http://localhost:5173')
      .send(DEMO.customer)
      .expect(200);
  });

  it('keeps legacy bearer tokens without a session claim working', async () => {
    const existing = await login(DEMO.customer);
    const legacy = jwt.sign(
      { sub: String(existing.user.id), role: existing.user.role },
      env.JWT_SECRET,
      { expiresIn: '5m', issuer: 'queueease', audience: 'queueease-web' },
    );

    const me = await api.get('/api/auth/me').set(auth(legacy)).expect(200);
    expect(me.body.data.user.email).toBe(DEMO.customer.email);
  });

  it('rejects malformed session identifiers', async () => {
    const session = await login(DEMO.customer);
    await api
      .delete('/api/auth/sessions/not-a-session-id')
      .set(auth(session.token))
      .expect(400);
  });

  it('sets a non-HttpOnly session hint on login and rotation, clearing it on logout', async () => {
    const agent = newAgent();
    const response = await agent.post('/api/auth/login').send(DEMO.customer).expect(200);

    const hint = findHintCookie(response);
    expect(hint).toBeTruthy();
    expect(hint).toMatch(/^qe_session_hint=1;/);
    expect(hint).not.toMatch(/HttpOnly/i);
    expect(hint).toMatch(/Path=\/(;|$)/);

    const refreshed = await agent.post('/api/auth/refresh').expect(200);
    expect(findHintCookie(refreshed)).toMatch(/^qe_session_hint=1;/);

    const logout = await agent.post('/api/auth/logout').expect(200);
    expect(hintCleared(logout)).toBe(true);
    expect(findRefreshCookie(logout)).toBeTruthy();
  });

  it('clears a stale session hint when refresh is rejected without a cookie', async () => {
    const rejected = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', 'qe_session_hint=1')
      .expect(401);
    expect(hintCleared(rejected)).toBe(true);
  });

  it('preserves strict reuse semantics for direct concurrent duplicate refreshes', async () => {
    // Browsers serialize refresh across tabs with Web Locks (client-side);
    // a direct-API duplicate presentation is still theft-class on the server:
    // exactly one rotation wins and the family is revoked. No grace window.
    const agent = newAgent();
    const firstLogin = await agent.post('/api/auth/login').send(DEMO.customer).expect(200);
    const cookie = cookiePair(findRefreshCookie(firstLogin));

    const results = await Promise.all([0, 1, 2].map(() =>
      request(app).post('/api/auth/refresh').set('Cookie', cookie),
    ));
    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([200, 401, 401]);

    // The winner's successor was revoked by the reuse detections.
    await agent.post('/api/auth/refresh').expect(401);
  });
});
