import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createApp } from '../../src/app.js';
import { openDatabase } from '../../src/db/open.js';
import { createOrderService } from '../../src/modules/orders/service.js';
import { timeouts } from '../../src/config/demo.js';

function fixture(t, persistent = false) {
  let now = Date.now();
  const clock = () => now;
  const dir = persistent && mkdtempSync(join(tmpdir(), 'cheery-phase3-'));
  const dbPath = persistent ? join(dir, 'test.db') : ':memory:';
  const db = openDatabase(dbPath);
  t.after(() => {
    db.close();
    if (dir) rmSync(dir, { recursive: true, force: true });
  });
  const orders = createOrderService(db, clock);
  const users = Object.fromEntries(db.prepare('SELECT id, username, role FROM accounts').all().map(a => [a.username, a]));
  db.prepare('UPDATE products SET price_cent = 3000 WHERE id = 1').run();
  let id;
  const view = (who = 'customer') => orders.detail(id, users[who]);
  function act(who, action, extra = {}) {
    return orders.applyAction(id, users[who], action, { version: view().version, ...extra });
  }
  function start(stage = 'arrive') {
    id = orders.create(users.customer, { address: '东门', items: [{ productId: 1, quantity: 1 }] }).id;
    if (stage === 'create') return;
    act('customer', 'pay');
    if (stage === 'pay') return;
    act('merchant', 'accept', { readyMinutes: 10 });
    if (stage === 'accept') return;
    act('rider1', 'claim');
    act('rider1', 'arrive');
    if (stage === 'arrive') return;
    const { pickupCode } = act('merchant', 'ready');
    if (stage === 'ready') return;
    act('rider1', 'pickup', { code: pickupCode });
    if (stage === 'deliver') act('rider1', 'deliver');
  }
  const amounts = kind => db.prepare('SELECT amount_cent FROM fund_records WHERE order_id = ? AND kind = ? ORDER BY id').pluck().all(id, kind);
  return { start, act, view, orders, amounts, db, dbPath, clock, advance: ms => { now += ms; } };
}

test('customer cancellation uses the latest fee snapshot and closes the task once', t => {
  const { start, view, act, amounts, db } = fixture(t);
  for (const [stage, refundCent, income] of [
    ['create', 0, []], ['pay', 3400, []], ['arrive', 3400, []], ['ready', 2500, [900]], ['pickup', 2300, [900, 200]]
  ]) {
    start(stage);
    const { version, cancellation } = view();
    assert.equal(cancellation.refundCent, refundCent);
    assert.throws(() => act('customer', 'cancel', { refundCent: 1 }), /重新确认/);
    act('customer', 'cancel', { refundCent });
    act('customer', 'cancel', { version, refundCent });
    assert.equal(view().status, 'CANCELLED');
    if (refundCent) assert.deepEqual(view().deductions, { materialCent: income[0] ?? 0, deliveryCent: income[1] ?? 0 });
    assert.deepEqual(amounts('REFUND'), refundCent ? [refundCent] : []);
    assert.deepEqual(amounts('SETTLEMENT'), income);
    assert.equal(db.prepare('SELECT count(*) FROM delivery_tasks WHERE active').pluck().get(), 0);
  }
  start();
  const stale = view();
  act('merchant', 'ready');
  assert.throws(() => act('customer', 'cancel', { version: stale.version, refundCent: 3400 }), /已更新/);
  assert.equal(view().cancellation.refundCent, 2500);
  act('customer', 'cancel', { refundCent: 2500 });
  db.prepare('UPDATE products SET price_cent = 3005 WHERE id = 1').run();
  start('ready');
  assert.equal(view().cancellation.materialCent, 902);
});

test('review freezes fulfillment, validates responsibility and retries only the failed refund', t => {
  const { start, view, act, orders, amounts } = fixture(t);
  start();
  act('merchant', 'unavailable', { reason: '设备损坏', decision: 'merchant-emergency' });
  const [{ id }] = orders.pending();
  assert.equal(view().frozen, true);
  assert.throws(() => act('merchant', 'ready'), /异常处理中/);
  assert.throws(() => act('customer', 'cancel'), /异常处理中/);
  assert.throws(() => act('merchant', 'approve'), /未知/);
  assert.throws(() => orders.review(id, 'rider-fault'), /可用决定/);
  orders.review(id, 'deny');
  assert.equal(view().frozen, false);
  act('merchant', 'unavailable', { reason: '售罄' });
  const [event] = orders.pending();
  orders.simulateFailure(view().id);
  orders.review(event.id, 'merchant-fault');
  orders.review(event.id, 'merchant-fault');
  assert.throws(() => orders.review(event.id, 'deny'), /已处理/);
  const failed = view().funds.find(f => f.kind === 'REFUND');
  assert.equal(failed.status, 'FAILED');
  assert.equal(view().status, 'CANCELLED');
  assert.equal(orders.retryRefund(failed.id).status, 'SUCCESS');
  orders.retryRefund(failed.id);
  assert.deepEqual(amounts('REFUND'), [3400]);
  assert.deepEqual(amounts('COMPENSATION'), [300]);
  assert.deepEqual(amounts('PENALTY'), [500]);
  assert.equal(view('rider1').funds[0].kind, 'COMPENSATION');
  assert.equal(view('merchant').funds[0].kind, 'PENALTY');
  assert.equal(view().history.filter(entry => entry.action === 'retry').length, 1);
});

test('refusal, emergencies, verified delays and malicious withdrawals follow distinct rules', t => {
  const { start, act, view, orders, amounts, advance } = fixture(t);
  start('pay');
  act('merchant', 'reject');
  assert.deepEqual(amounts('REFUND'), [3400]);
  assert.deepEqual(amounts('PENALTY'), []);
  start();
  act('merchant', 'unavailable', { reason: '停电' });
  orders.review(view().exceptions[0].id, 'merchant-emergency');
  assert.deepEqual(amounts('REFUND'), [3400]);
  assert.deepEqual(amounts('PENALTY'), []);
  assert.deepEqual(amounts('COMPENSATION'), []);
  start();
  assert.throws(() => act('rider1', 'delay', { reason: '久等' }), /等餐时间/);
  advance(timeouts.wait);
  act('rider1', 'delay', { reason: '久等' });
  orders.review(view().exceptions[0].id, 'delay');
  assert.deepEqual(amounts('PENALTY'), [500]);
  assert.deepEqual(amounts('COMPENSATION'), [300]);
  assert.deepEqual(amounts('REFUND'), [3400]);
  for (const stage of ['arrive', 'pickup']) {
    start(stage);
    act('rider1', 'incident', { reason: '退单' });
    orders.review(view().exceptions[0].id, 'rider-fault');
    assert.deepEqual(amounts('REFUND'), [3400]);
    assert.equal(view('rider1').funds[0].amountCent, 500);
    assert.deepEqual(amounts('COMPENSATION'), []);
  }
});

test('reassignment before pickup and relay after pickup preserve history and pay the final rider', t => {
  const { start, act, view, orders, amounts, advance } = fixture(t);
  for (const stage of ['arrive', 'ready', 'pickup']) {
    start(stage);
    const original = view().status;
    const { exceptions } = act('rider1', 'incident', { reason: '车坏了' });
    orders.review(exceptions[0].id, 'rider-emergency');
    assert.equal(view().status, original);
    assert.equal(view('rider1').address, undefined);
    assert.throws(() => act('rider1', 'claim'), /另一位/);
    act('rider2', 'claim');
    assert.throws(() => act('rider1', 'deliver'), /找不到/);
    if (stage === 'pickup') {
      const code = view('rider1').handoverCode;
      assert.match(code, /^\d{6}$/);
      assert.equal(view('rider2').handoverCode, undefined);
      assert.equal(view().handoverCode, undefined);
      assert.throws(() => act('rider2', 'deliver'), /交接/);
      assert.throws(() => act('rider2', 'handover', { code: 'no' }), /不正确/);
      act('rider2', 'handover', { code });
      assert.throws(() => act('rider2', 'handover', { code }), /无需交接/);
    } else {
      if (stage === 'arrive') act('merchant', 'ready');
      act('rider2', 'arrive');
      act('rider2', 'pickup', { code: view('merchant').pickupCode });
    }
    act('rider2', 'deliver');
    advance(timeouts.confirm);
    orders.scan();
    orders.scan();
    assert.equal(view().status, 'COMPLETED');
    assert.deepEqual(amounts('REFUND'), []);
    assert.deepEqual(amounts('PENALTY'), []);
    assert.deepEqual(amounts('SETTLEMENT'), [3000, 400]);
    assert.equal(view('rider2').funds[0].amountCent, 400);
    assert.deepEqual(view('rider1').funds, []);
  }
});

test('expiry wins against late actions, duplicate scans and startup recovery are safe', t => {
  const { start, act, view, orders, amounts, advance, dbPath, clock } = fixture(t, true);
  start('create');
  advance(timeouts.pay);
  assert.throws(() => act('customer', 'pay'), /期限/);
  assert.equal(view().status, 'CANCELLED');
  assert.deepEqual(amounts('REFUND'), []);
  assert.throws(() => view('merchant'), /找不到/);
  start('pay');
  advance(timeouts.accept);
  createApp({ dbPath, clock }).close();
  assert.equal(view().status, 'CANCELLED');
  assert.deepEqual(amounts('REFUND'), [3400]);
  start('pickup');
  act('rider1', 'incident', { reason: '爆胎' });
  orders.review(view().exceptions[0].id, 'rider-emergency');
  advance(timeouts.claim);
  orders.scan();
  orders.scan();
  assert.deepEqual(amounts('REFUND'), [3400]);
  assert.equal(view().status, 'CANCELLED');
});

test('relay cancellation pays the current rider, falling back to the meal holder before claim', t => {
  const { start, act, view, orders } = fixture(t);
  for (const claimed of [false, true]) {
    start('pickup');
    act('rider1', 'incident', { reason: '爆胎' });
    orders.review(view().exceptions[0].id, 'rider-emergency');
    if (claimed) act('rider2', 'claim');
    act('customer', 'cancel', { refundCent: 2300 });
    assert.equal(view(claimed ? 'rider2' : 'rider1').funds[0].amountCent, 200);
    assert.equal(view().funds.at(-1).amountCent, 2300);
  }
});

test('local review and refund commands share the running database', t => {
  const { start, act, view, dbPath, amounts } = fixture(t, true);
  function run(name, ...args) {
    const result = spawnSync(process.execPath, ['scripts/' + name + '.mjs', ...args], {
      env: { ...process.env, DELIVERY_DB_PATH: dbPath }, encoding: 'utf8', windowsHide: true
    });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout;
  }
  start();
  act('merchant', 'unavailable', { reason: '缺料' });
  assert.match(run('review-exception'), /merchant/);
  run('retry-refund', 'fail', view().id);
  run('review-exception', view().exceptions[0].id, 'merchant-fault');
  const failed = view().funds.find(entry => entry.status === 'FAILED');
  run('retry-refund', 'retry', failed.id);
  assert.equal(view().funds.at(-1).status, 'SUCCESS');
  assert.deepEqual(amounts('REFUND'), [3400]);
});

test('ledger failure rolls back the decision, tasks and logs', t => {
  const { db, start, act, view, orders, amounts } = fixture(t);
  start();
  act('merchant', 'unavailable', { reason: '缺料' });
  const before = view();
  db.exec("CREATE TRIGGER stop_fine BEFORE INSERT ON fund_records WHEN NEW.kind='PENALTY' BEGIN SELECT RAISE(ABORT, 'test'); END");
  assert.throws(() => orders.review(before.exceptions[0].id, 'merchant-fault'), /test/);
  assert.deepEqual(view(), before);
  assert.deepEqual(amounts('REFUND'), []);
  assert.deepEqual(amounts('COMPENSATION'), []);
});
