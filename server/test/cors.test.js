import { describe, expect, it } from 'vitest';
import { api } from './helpers.js';

describe('CORS origin handling', () => {
  it('allows requests without an Origin header', async () => {
    const response = await api.get('/api/health').expect(200);
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('grants CORS headers to configured client origins', async () => {
    const response = await api
      .get('/api/health')
      .set('Origin', 'http://localhost:5173')
      .expect(200);
    expect(response.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(response.headers['access-control-allow-credentials']).toBe('true');
  });

  it('allows same-origin requests even when the host is not listed in CLIENT_ORIGIN', async () => {
    const response = await api
      .get('/api/health')
      .set('Host', 'queueease.example')
      .set('Origin', 'https://queueease.example')
      .expect(200);
    expect(response.headers['access-control-allow-origin']).toBe('https://queueease.example');
    expect(response.headers['access-control-allow-credentials']).toBe('true');
  });

  it('does not fail or grant CORS headers for untrusted origins', async () => {
    const response = await api
      .get('/api/health')
      .set('Origin', 'https://evil.example')
      .expect(200);
    expect(response.body.success).toBe(true);
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('does not answer untrusted preflight requests with CORS headers', async () => {
    const response = await api
      .options('/api/health')
      .set('Origin', 'https://evil.example')
      .set('Access-Control-Request-Method', 'GET')
      .expect(404);
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('still rejects untrusted origins on cookie-backed mutation endpoints', async () => {
    const response = await api
      .post('/api/auth/refresh')
      .set('Origin', 'https://evil.example')
      .expect(403);
    expect(response.body.error.code).toBe('FORBIDDEN');
  });
});
