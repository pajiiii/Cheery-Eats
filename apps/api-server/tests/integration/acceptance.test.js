import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createApp } from '../../src/app.js';
import { timeouts } from '../../src/config/demo.js';
import { openDatabase } from '../../src/db/open.js';
import { createOrderService } from '../../src/modules/orders/service.js';

// Use independent HTTP requests with the same version, never a response from
// the other contender. The separate SQLite connection verifies committed state.
async function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'cheery-http-'));
  const dbPath = join(dir, 'orders.db');
  const db = openDatabase(dbPath);
  db.exec(`
    INSERT INTO accounts (username, password_hash, role, display_name)
    SELECT username || '2', password_hash, role, display_name || '2'
    FROM accounts WHERE role IN ('customer', 'merchant')
  `);
  let now = Date.now();
  const clock = () => now;
  const admin = createOrderService(db, clock);
  let instance, server, base;
  const tokens = new Map();
  async function stop() {
    if (!server) return;
    await new Promise(resolve => server.close(resolve));
    instance.close();
    server = null;
    tokens.clear();
  }
  async function start() {
    instance = createApp({ dbPath, clock });
    server = instance.app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    base = 'http://127.0.0.1:' + server.address().port + '/api';
  }
  t.after(async () => {
    await stop();
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  await start();

  async function request(user, path, body, expected = 200) {
    const headers = { 'Content-Type': 'application/json' };
    if (user) headers.Authorization = 'Bearer ' + tokens.get(user);
    const response = await fetch(base + path, {
      method: body === undefined ? 'GET' : 'POST', headers, body: JSON.stringify(body)
    });
    const result = await response.json();
    if (expected === null) return { status: response.status, result };
    assert.equal(response.status, expected, user + ' ' + path + ' ' + (result.message ?? ''));
    return result;
  }
  async function login(...names) {
    await Promise.all(names.map(async username => {
      const { token } = await request(null, '/login', { username, password: 'demo1234' });
      tokens.set(username, token);
    }));
  }
  const draft = { address: '东门', items: [{ productId: 1, quantity: 1 }] };
  const checkout = (requestId, user = 'customer') => request(user, '/orders', { ...draft, requestId }, 201);
  const detail = (user, order, expected) => request(user, '/orders/' + order.id, undefined, expected);
  const act = (user, order, action, fields = {}, expected) =>
    request(user, '/orders/' + order.id + '/actions/' + action, { version: order.version, ...fields }, expected);
  async function accepted() {
    const created = await checkout();
    const paid = await act('customer', created, 'pay');
    return act('merchant', paid, 'accept', { readyMinutes: 10 });
  }
  const count = (id, action) => db.prepare('SELECT count(*) FROM order_logs WHERE order_id = ? AND action = ?').pluck().get(id, action);
  const ledger = order => db.prepare(`SELECT a.username, f.kind, f.amount_cent, f.status FROM fund_records f
    JOIN accounts a ON a.id = f.account_id WHERE f.order_id = ? ORDER BY f.id`).raw().all(order.id);
  return {
    db, admin, login, request, draft, checkout, detail, act, accepted, count, ledger,
    advance: ms => { now += ms; },
    restart: async () => { await stop(); await start(); },
    origin: () => base
  };
}

test('concurrent checkout, payment, pickup and cancellation have one outcome per action', async t => {
  const { login, checkout, request, draft, act, detail, count, ledger, restart } = await fixture(t);
  await login('customer', 'customer2', 'merchant', 'rider1');
  const [order, repeated] = await Promise.all([checkout('request-1'), checkout('request-1')]);
  assert.deepEqual(repeated, order);
  assert.equal(count(order.id, 'create'), 1);
  assert.notEqual((await checkout('request-1', 'customer2')).id, order.id);
  await request('customer', '/orders', { ...draft, requestId: 'request-1', address: '西门' }, 409);
  await request('customer', '/orders', { ...draft, requestId: '' }, 400);
  const pay = () => act('customer', order, 'pay');
  const [paid, again] = await Promise.all([pay(), pay()]);
  assert.deepEqual(paid, again);
  const accepted = await act('merchant', paid, 'accept', { readyMinutes: 2 });
  const claimed = await act('rider1', accepted, 'claim');
  const arrived = await act('rider1', claimed, 'arrive');
  const ready = await act('merchant', arrived, 'ready');
  const pickup = () => act('rider1', ready, 'pickup', { code: ready.pickupCode });
  const [picked, second] = await Promise.all([pickup(), pickup()]);
  assert.deepEqual(picked, second);
  const cancel = () => act('customer', picked, 'cancel', { refundCent: 2020 });
  const [cancelled, retry] = await Promise.all([cancel(), cancel()]);
  assert.deepEqual(cancelled, retry);
  assert.equal(cancelled.status, 'CANCELLED');
  for (const action of ['pay', 'pickup', 'cancel']) assert.equal(count(order.id, action), 1);
  assert.deepEqual(ledger(order), [
    ['customer', 'PAYMENT', 3000, 'SUCCESS'], ['customer', 'REFUND', 2020, 'SUCCESS'],
    ['merchant', 'SETTLEMENT', 780, 'SUCCESS'], ['rider1', 'SETTLEMENT', 200, 'SUCCESS']
  ]);
  await restart();
  await login('customer');
  assert.deepEqual(await checkout('request-1'), await detail('customer', order));
  assert.equal((await request('customer', '/orders')).length, 1);
});

test('two riders race for one task, one rider races for two tasks', async t => {
  const { login, accepted, act, detail, db, count, request } = await fixture(t);
  await login('customer', 'merchant', 'rider1', 'rider2');
  const first = await accepted();
  const second = await accepted();
  const riders = ['rider1', 'rider2'];
  const results = await Promise.all(riders.map(user => act(user, first, 'claim', {}, null)));
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
  const index = results.findIndex(r => r.status === 200);
  const winner = riders[index];
  assert.equal(count(first.id, 'claim'), 1);
  await detail(riders[1 - index], first, 404);
  await detail(winner, second, 404);
  assert.deepEqual((await request(winner, '/orders')).map(o => o.id), [first.id]);
  await act(winner, second, 'claim', {}, 409);
  const claimed = results[index].result;
  await act('customer', claimed, 'cancel', { refundCent: 3000 });
  const third = await accepted();
  const race = await Promise.all([second, third].map(order => act(winner, order, 'claim', {}, null)));
  assert.deepEqual(race.map(r => r.status).sort(), [200, 409]);
  assert.equal(db.prepare('SELECT count(*) FROM delivery_tasks WHERE active = 1 AND rider_id IS NOT NULL').pluck().get(), 1);
  assert.equal(count(second.id, 'claim') + count(third.id, 'claim'), 1);
});

test('orders, pickup codes and funds stay scoped to the account and task', async t => {
  const { login, checkout, act, detail, request, origin } = await fixture(t);
  await login('customer', 'customer2', 'merchant', 'merchant2', 'rider1', 'rider2');
  const preflight = await fetch(origin() + '/orders', { method: 'OPTIONS', headers: { Origin: 'https://localhost' } });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), 'https://localhost');
  const invalid = await fetch(origin() + '/health', { headers: { Origin: 'https://unknown.invalid' } });
  assert.equal(invalid.status, 403);
  const order = await checkout('private-1');
  await detail(null, order, 401);
  await detail('merchant', order, 404);
  await act('customer2', order, 'pay', {}, 404);
  const paid = await act('customer', order, 'pay');
  for (const user of ['customer2', 'merchant2']) {
    assert.deepEqual(await request(user, '/orders'), []);
    await detail(user, paid, 404);
  }
  await act('merchant2', paid, 'reject', {}, 404);
  await act('customer2', paid, 'cancel', { refundCent: 3000 }, 404);
  await act('rider1', paid, 'accept', { readyMinutes: 1 }, 403);
  const open = await act('merchant', paid, 'accept', { readyMinutes: 1 });
  assert.match(open.pickupCode, /^\d{6}$/);
  assert.equal(open.requestId, undefined);
  const publicTask = await detail('rider2', open);
  for (const key of ['pickupCode', 'requestId', 'history', 'address', 'cancellation']) assert.equal(publicTask[key], undefined);
  assert.deepEqual(publicTask.funds, []);
  const claimed = await act('rider1', open, 'claim');
  assert.equal(claimed.address, '东门');
  assert.equal(claimed.pickupCode, undefined);
  await act('rider2', claimed, 'arrive', {}, 404);
  await act('rider2', claimed, 'incident', { reason: '异常' }, 404);
  await act('merchant', claimed, 'review', {}, 404);
  await act('customer', claimed, 'retry', {}, 404);
  await request('rider1', '/logout', {});
  await detail('rider1', claimed, 401);
});

test('cancellation competes with ready and reject, a different action cannot claim success', async t => {
  const { login, accepted, checkout, act, ledger, detail, count } = await fixture(t);
  await login('customer', 'merchant');
  const prep = await accepted();
  const race = await Promise.all([
    act('merchant', prep, 'ready', {}, null),
    act('customer', prep, 'cancel', { refundCent: 3000 }, null)
  ]);
  assert.deepEqual(race.map(r => r.status).sort(), [200, 409]);
  const current = await detail('customer', prep);
  if (current.status === 'READY') {
    assert.equal(current.cancellation.refundCent, 2220);
    await act('customer', current, 'cancel', { refundCent: 3000 }, 409);
    await act('customer', current, 'cancel', { refundCent: 2220 });
  }
  assert.equal(ledger(prep)[1][2], current.status === 'READY' ? 2220 : 3000);
  assert.equal(count(prep.id, 'cancel'), 1);

  for (const rejectFirst of [true, false]) {
    const paid = await act('customer', await checkout(), 'pay');
    const reject = status => act('merchant', paid, 'reject', {}, status);
    const cancel = status => act('customer', paid, 'cancel', { refundCent: 3000 }, status);
    const [first, other] = rejectFirst ? [reject, cancel] : [cancel, reject];
    const result = await first(200);
    await other(409);
    assert.deepEqual(await first(200), result);
    assert.equal(ledger(paid).length, 2);
  }
});

test('failed refund survives restart, retries preserve compensation and penalty across clients', async t => {
  const { login, accepted, act, admin, restart, detail, count, ledger } = await fixture(t);
  const users = ['customer', 'merchant', 'rider1'];
  await login(...users);
  const order = await act('rider1', await accepted(), 'claim');
  const frozen = await act('merchant', order, 'unavailable', { reason: '缺料' });
  await act('rider1', frozen, 'arrive', {}, 409);
  admin.simulateFailure(order.id);
  admin.review(frozen.exceptions[0].id, 'merchant-fault');
  await restart();
  await login(...users);
  const failed = (await detail('customer', order)).funds.at(-1);
  assert.equal(failed.status, 'FAILED');
  admin.retryRefund(failed.id);
  admin.retryRefund(failed.id);
  const views = await Promise.all(users.map(user => detail(user, order)));
  for (const view of views) {
    assert.equal(view.status, 'CANCELLED');
    assert.equal(view.version, views[0].version);
    assert.equal(view.taskStatus, null);
    assert.equal(view.frozen, false);
  }
  assert.equal(views[0].funds.at(-1).id, failed.id);
  assert.equal(count(order.id, 'retry'), 1);
  const records = views.flatMap((v, i) => v.funds.map(f => [users[i], f.kind, f.amountCent, f.status]));
  assert.deepEqual(records, [
    ['customer', 'PAYMENT', 3000, 'SUCCESS'], ['customer', 'REFUND', 3000, 'SUCCESS'],
    ['merchant', 'PENALTY', 500, 'SUCCESS'], ['rider1', 'COMPENSATION', 300, 'SUCCESS']
  ]);
  assert.deepEqual(records, ledger(order));
});

test('timer and repeated startup scans settle only expired orders', async t => {
  const { login, request, checkout, act, detail, ledger, count, restart, advance } = await fixture(t);
  await login('customer');
  const unpaid = await checkout();
  advance(timeouts.pay);
  await t.waitFor(async () => {
    assert.equal((await detail('customer', unpaid)).status, 'CANCELLED');
  }, { interval: 100, timeout: 5000 });
  assert.deepEqual(ledger(unpaid), []);
  const paid = await act('customer', await checkout(), 'pay');
  advance(timeouts.accept);
  const fresh = await checkout();
  await restart();
  await restart();
  await request('customer', '/orders', undefined, 401);
  await login('customer');
  assert.equal((await detail('customer', fresh)).status, 'PENDING_PAYMENT');
  assert.equal((await detail('customer', paid)).status, 'CANCELLED');
  assert.equal(count(unpaid.id, 'payTimeout'), 1);
  assert.equal(count(paid.id, 'acceptTimeout'), 1);
  assert.deepEqual(ledger(paid), [['customer', 'PAYMENT', 3000, 'SUCCESS'], ['customer', 'REFUND', 3000, 'SUCCESS']]);
});
