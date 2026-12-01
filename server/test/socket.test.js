import http from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { io as createClient } from 'socket.io-client';
import { createSocketServer } from '../src/socket/index.js';
import { DEMO, api, app, auth, login, resetRuntimeData } from './helpers.js';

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
});
