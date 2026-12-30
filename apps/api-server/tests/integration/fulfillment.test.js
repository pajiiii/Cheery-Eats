import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

test('three clients complete an order with guarded transitions and persistent history', async (t) => {
  const { createApp } = await import('../../src/app.js');
  const directory = mkdtempSync(join(tmpdir(), 'cheery-eats-'));
  const dbPath = join(directory, 'delivery.db');
  let instance;
  let server;
  let base;
  async function start() {
    instance = createApp({ dbPath });
    server = instance.app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    base = 'http://127.0.0.1:' + server.address().port + '/api';
  }
  async function stop() {
    const active = server;
    server = null;
    if (!active) return;
    await new Promise((resolve, reject) => active.close(error => error ? reject(error) : resolve()));
    instance.close();
  }
  t.after(async () => {
    await stop();
    rmSync(directory, { recursive: true, force: true });
  });
  await start();

  async function request(route, { token, body, status = 200 } = {}) {
    const headers = {};
    if (token) headers.Authorization = 'Bearer ' + token;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const response = await fetch(base + route, {
      method: body === undefined ? 'GET' : 'POST',
      headers,
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    const json = await response.json();
    assert.equal(response.status, status, JSON.stringify(json));
    return json;
  }
  async function login(username) {
    return (await request('/login', { body: { username, password: 'demo1234' } })).token;
  }

  assert.equal((await request('/health')).status, 'ok');
  await request('/login', { body: { username: 'customer', password: 'incorrect' }, status: 401 });
  const customer = await login('customer');
  const merchant = await login('merchant');
  const rider = await login('rider1');
  const otherRider = await login('rider2');
  const [product] = await request('/products', { token: customer });
  const inputs = { address: 'East gate', items: [{ productId: product.id, quantity: 2 }] };
  await request('/orders', { token: customer, body: { ...inputs, items: [{ productId: product.id, quantity: 0 }] }, status: 400 });
  let order = await request('/orders', { token: customer, body: inputs, status: 201 });
  const route = '/orders/' + order.id;
  assert.equal(order.status, 'PENDING_PAYMENT');
  assert.equal(order.totalCent, 2 * product.priceCent + 400);
  const action = (token, name, extra = {}, status = 200) => request(route + '/actions/' + name, {
    token, status, body: { version: order.version, ...extra }
  });

  await request(route, { status: 401 });
  await action(merchant, 'pay', {}, 403);
  await action(merchant, 'accept', { readyMinutes: 15 }, 409);
  order = await action(customer, 'pay');
  assert.equal(order.status, 'WAITING_ACCEPT');
  assert.equal((await action(customer, 'pay')).version, order.version);
  assert.equal((await request('/orders', { token: merchant }))[0].id, order.id);
  await action(merchant, 'accept', { readyMinutes: 15, version: order.version - 1 }, 409);
  order = await action(merchant, 'accept', { readyMinutes: 15 });
  assert.equal(order.status, 'PREPARING');
  assert.ok(order.estimatedReadyAt);
  assert.match(order.pickupCode, /^\d{6}$/);
  const code = order.pickupCode;
  const [available] = await request('/orders', { token: rider });
  assert.equal(available.canClaim, true);
  assert.equal(available.pickupCode, undefined);
  assert.equal(available.address, undefined);
  order = await action(rider, 'claim');
  assert.equal(order.status, 'PREPARING');
  await action(otherRider, 'claim', {}, 409);
  await request(route, { token: otherRider, status: 404 });
  order = await action(rider, 'arrive');
  await action(rider, 'pickup', { code }, 409);
  order = await action(merchant, 'ready');
  await action(rider, 'pickup', { code: 'wrong' }, 400);
  order = await action(rider, 'pickup', { code });
  assert.equal(order.status, 'DELIVERING');
  order = await action(rider, 'deliver');
  assert.equal(order.status, 'DELIVERED');
  assert.equal((await request(route, { token: rider })).status, 'DELIVERED');
  order = await action(customer, 'confirm');
  assert.equal(order.status, 'COMPLETED');
  assert.deepEqual(order.history.map(entry => entry.action), [
    'create', 'pay', 'accept', 'claim', 'arrive', 'ready', 'pickup', 'deliver', 'confirm'
  ]);

  await stop();
  await start();
  const freshToken = await login('customer');
  const saved = await request(route, { token: freshToken });
  assert.equal(saved.status, 'COMPLETED');
  assert.equal(saved.history.length, 9);
  assert.equal((await request('/products', { token: freshToken })).length, 6);
});
