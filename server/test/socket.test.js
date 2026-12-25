import http from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { io as createClient } from 'socket.io-client';
import { createSocketServer } from '../src/socket/index.js';
import { env } from '../src/config/env.js';
import { DEMO, api, app, auth, login, registerCustomer, resetRuntimeData } from './helpers.js';

function waitForEvent(emitter, event, timeout = 5000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      emitter.off(event, onEvent);
      reject(new Error(`Timed out waiting for "${event}".`));
    }, timeout);

    function onEvent(payload) {
      clearTimeout(timer);
      resolve(payload);
    }

    emitter.once(event, onEvent);
  });
}

function openClient(baseUrl, token) {
  const socket = createClient(baseUrl, {
    auth: token ? { token } : {},
    transports: ['websocket'],
    reconnection: false,
    timeout: 5000,
  });
  return socket;
}

describe('Realtime Socket.IO channel', () => {
  let server;
  let ioServer;
  let baseUrl;
  let customerClient;
  let connectedPayload;
  let customer;
  let admin;
  let general;

  beforeAll(async () => {
    await resetRuntimeData();
    customer = await login(DEMO.customer);
    admin = await login(DEMO.admin);

    const services = (await api.get('/api/public/services').expect(200)).body.data.services;
    general = services.find((service) => service.name === 'General Inquiry');
    expect(general).toBeTruthy();

    server = http.createServer(app);
    ioServer = createSocketServer(server);
    await new Promise((resolve) => server.listen(0, resolve));
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}`;

    customerClient = openClient(baseUrl, customer.token);
    const connected = waitForEvent(customerClient, 'connected');
    const failure = waitForEvent(customerClient, 'connect_error');
    connectedPayload = await Promise.race([connected, failure]);
    expect(connectedPayload).not.toBeInstanceOf(Error);
  });

  afterAll(async () => {
    customerClient?.disconnect();
    if (ioServer) ioServer.close();
    if (server) await new Promise((resolve) => server.close(resolve));
  });

  it('rejects sockets without a valid token', async () => {
    const anonymous = openClient(baseUrl);
    try {
      const error = await waitForEvent(anonymous, 'connect_error');
      expect(error).toBeInstanceOf(Error);
      expect(error.message).toMatch(/authentication/i);
    } finally {
      anonymous.close();
    }
  });

  it('allows only configured origins on Socket.IO handshakes with credentials', async () => {
    const allowedOrigin = env.CLIENT_ORIGIN.split(',')[0].trim();
    const allowed = await fetch(`${baseUrl}/socket.io/?EIO=4&transport=polling`, {
      headers: { Origin: allowedOrigin },
    });
    expect(allowed.status).toBe(200);
    expect(allowed.headers.get('access-control-allow-origin')).toBe(allowedOrigin);
    expect(allowed.headers.get('access-control-allow-credentials')).toBe('true');

    const untrusted = await fetch(`${baseUrl}/socket.io/?EIO=4&transport=polling`, {
      headers: { Origin: 'https://evil.example' },
    });
    expect(untrusted.status).toBe(200);
    expect(untrusted.headers.get('access-control-allow-origin')).toBeNull();

    const sameOrigin = await fetch(`${baseUrl}/socket.io/?EIO=4&transport=polling`, {
      headers: { Origin: baseUrl },
    });
    expect(sameOrigin.status).toBe(200);
    expect(sameOrigin.headers.get('access-control-allow-origin')).toBe(baseUrl);
  });

  it('announces the authenticated identity and role', () => {
    expect(connectedPayload).toMatchObject({
      userId: customer.user.id,
      role: 'CUSTOMER',
    });
    expect(connectedPayload.connectedAt).toBeTruthy();
  });

  it('broadcasts queue updates and personal notifications in real time', async () => {
    const queueEvent = waitForEvent(customerClient, 'queue:update');
    const notificationEvent = waitForEvent(customerClient, 'notification:new');

    const generated = await api
      .post('/api/customer/tokens')
      .set(auth(customer.token))
      .send({ serviceId: general.id })
      .expect(201);
    const token = generated.body.data.token;

    const [queueUpdate, notification] = await Promise.all([queueEvent, notificationEvent]);
    expect(queueUpdate.type).toBe('QUEUE_UPDATE');
    expect(queueUpdate.reason).toBe('TOKEN_GENERATED');
    expect(queueUpdate.queueId).toBe(token.queueId);
    expect(queueUpdate.waitingCount).toBeGreaterThanOrEqual(1);
    expect(queueUpdate.emittedAt).toBeTruthy();

    expect(notification.title).toBe('Token generated');
    expect(notification.tokenId).toBe(token.id);
    expect(notification.type).toBe('TOKEN');
    expect(notification.isRead).toBe(false);
  });

  it('broadcasts administrator queue status changes', async () => {
    const queueEvent = waitForEvent(customerClient, 'queue:update');

    await api
      .patch(`/api/admin/services/${general.id}/queue-status`)
      .set(auth(admin.token))
      .send({ status: 'PAUSED' })
      .expect(200);

    const update = await queueEvent;
    expect(update.reason).toBe('QUEUE_STATUS');
    expect(update.queueStatus).toBe('PAUSED');

    await api
      .patch(`/api/admin/services/${general.id}/queue-status`)
      .set(auth(admin.token))
      .send({ status: 'OPEN' })
      .expect(200);
  });

  it('serves the public display namespace with minimal anonymous snapshots', async () => {
    const displayCustomer = await registerCustomer({ name: 'Display Privacy Customer' });
    const generated = await api
      .post('/api/customer/tokens')
      .set(auth(displayCustomer.token))
      .send({ serviceId: general.id })
      .expect(201);
    const token = generated.body.data.token;

    const displayClient = createClient(`${baseUrl}/public-display`, {
      transports: ['websocket'],
      reconnection: false,
      autoConnect: false,
    });

    try {
      const snapshotEvent = waitForEvent(displayClient, 'queue:snapshot');
      displayClient.connect();
      const snapshotPayload = await snapshotEvent;

      const service = snapshotPayload.snapshot.services.find((entry) => entry.id === general.id);
      expect(service).toBeTruthy();
      expect(service.nextTokens.some((entry) => entry.label === token.label)).toBe(true);
      expect(service.counters.length).toBeGreaterThan(0);

      const serialized = JSON.stringify(snapshotPayload);
      expect(serialized).not.toContain('Display Privacy Customer');
      expect(serialized).not.toContain(displayCustomer.user.email);
      expect(serialized).not.toContain(displayCustomer.user.phone);
      expect(serialized).not.toMatch(/"customer"|"tokenId"|"email"|"phone"/i);

      const updateEvent = waitForEvent(displayClient, 'queue:update');
      await api
        .post(`/api/customer/tokens/${token.id}/cancel`)
        .set(auth(displayCustomer.token))
        .expect(200);

      const update = await updateEvent;
      expect(update.type).toBe('QUEUE_UPDATE');
      expect(update.reason).toBe('TOKEN_CANCELLED');
      expect(update.snapshot.generatedAt).toBeTruthy();
      const updatedService = update.snapshot.services.find((entry) => entry.id === general.id);
      expect(updatedService.nextTokens.some((entry) => entry.label === token.label)).toBe(false);
      expect(JSON.stringify(update)).not.toContain(displayCustomer.user.email);
    } finally {
      displayClient.disconnect();
    }
  });
});
