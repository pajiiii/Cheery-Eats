import { randomInt } from 'node:crypto';
import { deliveryFeeCent, timeouts } from '../../config/demo.js';
import { HttpError } from '../../common/http-error.js';
import { createLedger, quote } from '../funds/ledger.js';
import { createReviews } from '../exceptions/reviews.js';

const cancellable = ['PENDING_PAYMENT', 'WAITING_ACCEPT', 'PREPARING', 'READY', 'DELIVERING'];
const rules = {
  pay: ['customer', ['PENDING_PAYMENT']],
  cancel: ['customer', cancellable],
  reject: ['merchant', ['WAITING_ACCEPT']],
  accept: ['merchant', ['WAITING_ACCEPT']],
  ready: ['merchant', ['PREPARING']],
  unavailable: ['merchant', ['PREPARING']],
  claim: ['rider', ['PREPARING', 'READY', 'DELIVERING']],
  arrive: ['rider', ['PREPARING', 'READY']],
  pickup: ['rider', ['READY']],
  incident: ['rider', ['PREPARING', 'READY', 'DELIVERING']],
  delay: ['rider', ['PREPARING']],
  handover: ['rider', ['DELIVERING']],
  deliver: ['rider', ['DELIVERING']],
  confirm: ['customer', ['DELIVERED']]
};

const sixDigits = () => String(randomInt(1_000_000)).padStart(6, '0');
const after = (iso, ms) => new Date(Date.parse(iso) + ms).toISOString();

export function createOrderService(db, clock = Date.now) {
  const ledger = createLedger(db);
  const timestamp = () => new Date(clock()).toISOString();
  const orderQuery = `
    SELECT o.*, t.rider_id, t.status AS task_status, t.id AS task_id,
      t.arrived_at, t.claim_deadline, t.handover_code, prev.rider_id AS previous_rider,
      e.id AS pending
    FROM orders o LEFT JOIN delivery_tasks t ON t.order_id = o.id AND t.active = 1
    LEFT JOIN delivery_tasks prev ON prev.id = t.previous_task_id
    LEFT JOIN exceptions e ON e.order_id = o.id AND e.status = 'PENDING'
  `;
  const readOrder = db.prepare(orderQuery + ' WHERE o.id = ?');
  const priorRider = db.prepare('SELECT 1 FROM delivery_tasks WHERE order_id = ? AND rider_id = ?');
  const busyRider = db.prepare('SELECT 1 FROM delivery_tasks WHERE rider_id = ? AND active = 1');
  const existingOrder = db.prepare('SELECT id, address FROM orders WHERE customer_id = ? AND request_id = ?');
  const priorCancellation = db.prepare(`
    SELECT 1 FROM order_logs WHERE order_id = ? AND actor_id = ? AND action = ? AND to_status = 'CANCELLED'
  `);
  const items = db.prepare('SELECT product_id AS productId, name, price_cent AS priceCent, quantity FROM order_items WHERE order_id = ?');
  const history = db.prepare(`
    SELECT l.action, l.from_status AS fromStatus, l.to_status AS toStatus, l.reason,
           l.created_at AS createdAt, COALESCE(a.role, 'system') AS actorRole
    FROM order_logs l LEFT JOIN accounts a ON a.id = l.actor_id
    WHERE l.order_id = ? ORDER BY l.id
  `);
  const insertLog = db.prepare('INSERT INTO order_logs (order_id, actor_id, action, from_status, to_status, created_at, reason) VALUES (?, ?, ?, ?, ?, ?, ?)');
  const funds = db.prepare(`SELECT id, kind, status, amount_cent AS amountCent, failure_reason AS failureReason
    FROM fund_records WHERE order_id = ? AND account_id = ? ORDER BY id`);
  const events = db.prepare(`SELECT id, type, status, reason, decision FROM exceptions
    WHERE order_id = ? AND (? <> 'rider' OR requester_id = ?) ORDER BY id DESC`);
  const deductions = db.prepare(`
    SELECT COALESCE(SUM(CASE WHEN a.role = 'merchant' THEN f.amount_cent END), 0) AS materialCent,
           COALESCE(SUM(CASE WHEN a.role = 'rider' THEN f.amount_cent END), 0) AS deliveryCent
    FROM fund_records f JOIN accounts a ON a.id = f.account_id
    WHERE f.order_id = ? AND f.kind = 'SETTLEMENT'`);

  function get(id) {
    const row = readOrder.get(id);
    if (!row) throw new HttpError(404, '找不到订单');
    return row;
  }

  function canClaim(row, actor) {
    return !row.pending && row.task_status === 'OPEN' && row.previous_rider !== actor.id &&
      ['PREPARING', 'READY', 'DELIVERING'].includes(row.status) && !busyRider.get(actor.id);
  }

  function hasAccess(row, actor) {
    if (actor.role === 'customer') return row.customer_id === actor.id;
    if (actor.role === 'merchant') return row.merchant_id === actor.id && !!row.paid_at;
    return canClaim(row, actor) || !!priorRider.get(row.id, actor.id);
  }

  function present(row, actor) {
    const isRider = actor.role === 'rider';
    const isAssignee = isRider && row.rider_id === actor.id;
    const showDetails = !isRider || isAssignee;
    const waitUntil = row.arrived_at && row.status === 'PREPARING' ? after(row.arrived_at, timeouts.wait) : null;
    return {
      id: row.id, status: row.status, version: row.version,
      requestId: actor.role === 'customer' ? row.request_id : undefined,
      createdAt: row.created_at, estimatedReadyAt: row.estimated_ready_at, paidAt: row.paid_at,
      subtotalCent: row.subtotal_cent, deliveryFeeCent: row.delivery_fee_cent,
      totalCent: row.subtotal_cent + row.delivery_fee_cent,
      taskStatus: row.task_status, isAssignee,
      canClaim: isRider && canClaim(row, actor),
      address: showDetails ? row.address : undefined,
      pickupCode: actor.role === 'merchant' && ['PREPARING', 'READY'].includes(row.status)
        ? row.pickup_code : undefined,
      items: items.all(row.id),
      history: showDetails ? history.all(row.id) : undefined,
      frozen: !!row.pending,
      exceptions: events.all(row.id, actor.role, actor.id),
      funds: funds.all(row.id, actor.id),
      deductions: actor.role === 'customer' && row.status === 'CANCELLED' && row.paid_at
        ? deductions.get(row.id) : undefined,
      cancellation: actor.role === 'customer' && !row.pending && cancellable.includes(row.status)
        ? quote(row) : undefined,
      claimDeadline: row.claim_deadline,
      handoverPending: !!row.handover_code,
      handoverCode: isRider && actor.id === row.previous_rider ? row.handover_code : undefined,
      waitUntil, canReportDelay: !!(isAssignee && waitUntil && timestamp() >= waitUntil)
    };
  }

  function detail(id, actor) {
    const row = get(id);
    if (!hasAccess(row, actor)) throw new HttpError(404, '找不到订单');
    return present(row, actor);
  }

  function list(actor) {
    const rows = db.prepare(orderQuery + ' ORDER BY o.id DESC').all();
    return rows.filter(row => hasAccess(row, actor)).map(row => present(row, actor));
  }

  const create = db.transaction((actor, body) => {
    if (actor.role !== 'customer') throw new HttpError(403, '只有食客可以下单');
    const address = typeof body?.address === 'string' ? body.address.trim() : '';
    if (!address || address.length > 200) throw new HttpError(400, '请输入 1 至 200 字的配送地址');
    if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 30) {
      throw new HttpError(400, '请选择 1 至 30 种菜品');
    }
    const requestId = body.requestId;
    if (requestId !== undefined && (typeof requestId !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(requestId))) {
      throw new HttpError(400, '下单请求编号无效');
    }
    const quantities = new Map();
    for (const item of body.items) {
      if (!Number.isSafeInteger(item?.productId) || !Number.isInteger(item?.quantity) ||
          item.quantity < 1 || item.quantity > 99 || quantities.has(item.productId)) {
        throw new HttpError(400, '菜品及数量无效，每种菜品最多 99 份');
      }
      quantities.set(item.productId, item.quantity);
    }
    // Check a retry against the original snapshot even if the menu has since changed.
    const previous = requestId && existingOrder.get(actor.id, requestId);
    if (previous) {
      const original = items.all(previous.id);
      if (previous.address !== address || original.length !== quantities.size ||
          original.some(item => quantities.get(item.productId) !== item.quantity)) {
        throw new HttpError(409, '下单请求编号已用于其他内容，请核对已有订单');
      }
      return detail(previous.id, actor);
    }
    const findProduct = db.prepare('SELECT * FROM products WHERE id = ? AND active = 1');
    const selections = Array.from(quantities, ([productId, quantity]) => {
      const product = findProduct.get(productId);
      if (!product) throw new HttpError(400, '菜品已下架或不存在');
      return { ...product, quantity };
    });
    const merchantId = selections[0].merchant_id;
    if (selections.some(item => item.merchant_id !== merchantId)) {
      throw new HttpError(400, '每笔订单只能包含同一家商户的菜品');
    }
    const subtotal = selections.reduce((sum, item) => sum + item.price_cent * item.quantity, 0);
    const now = timestamp();
    const code = sixDigits();
    const { lastInsertRowid: id } = db.prepare(`
      INSERT INTO orders (customer_id, merchant_id, address, status, subtotal_cent, delivery_fee_cent,
                          pickup_code, created_at, material_cent, partial_delivery_cent, request_id)
      VALUES (?, ?, ?, 'PENDING_PAYMENT', ?, ?, ?, ?, ?, ?, ?)
    `).run(actor.id, merchantId, address, subtotal, deliveryFeeCent, code, now,
      Math.round(subtotal * 30 / 100), Math.round(deliveryFeeCent / 2), requestId ?? null);
    const insertItem = db.prepare('INSERT INTO order_items (order_id, product_id, name, price_cent, quantity) VALUES (?, ?, ?, ?, ?)');
    for (const item of selections) insertItem.run(id, item.id, item.name, item.price_cent, item.quantity);
    insertLog.run(id, actor.id, 'create', null, 'PENDING_PAYMENT', now, null);
    return detail(id, actor);
  });

  function finish(row, actorId, action, now, status = row.status, reason = null) {
    db.prepare('UPDATE orders SET status = ?, version = version + 1 WHERE id = ?').run(status, row.id);
    insertLog.run(row.id, actorId, action, row.status, status, now, reason);
  }

  function closeTask(row, reason) {
    db.prepare("UPDATE delivery_tasks SET active = 0, status = 'CLOSED', close_reason = ?, handover_code = NULL WHERE id = ?")
      .run(reason, row.task_id);
  }

  function cancel(row, actorId, action, now, options = {}) {
    closeTask(row, 'CANCELLED');
    ledger.refund(row, now, options);
    finish(row, actorId, action, now, 'CANCELLED', options.decision ?? action);
  }

  function complete(row, actorId, action, now) {
    ledger.settle(row, now);
    finish(row, actorId, action, now, 'COMPLETED');
  }

  const reviews = createReviews(db, { get, finish, closeTask, cancel, sixDigits, timestamp });

  function expire(row, now) {
    if (row.pending) return false;
    if (row.status === 'PENDING_PAYMENT' && now >= after(row.created_at, timeouts.pay)) {
      cancel(row, null, 'payTimeout', now);
    } else if (row.status === 'WAITING_ACCEPT' && now >= after(row.paid_at, timeouts.accept)) {
      cancel(row, null, 'acceptTimeout', now);
    } else if (row.status === 'DELIVERED' && row.delivered_at && now >= after(row.delivered_at, timeouts.confirm)) {
      complete(row, null, 'autoConfirm', now);
    } else if (row.task_status === 'OPEN' && row.claim_deadline && now >= row.claim_deadline) {
      cancel(row, null, 'claimTimeout', now);
    } else return false;
    return true;
  }

  const candidates = db.prepare(orderQuery + `
    WHERE o.status IN ('PENDING_PAYMENT','WAITING_ACCEPT','DELIVERED') OR t.claim_deadline IS NOT NULL`);
  const scan = db.transaction(() => {
    const now = timestamp();
    for (const row of candidates.all()) expire(row, now);
  });

  const applyAction = db.transaction((id, actor, action, body) => {
    if (!Object.hasOwn(rules, action)) throw new HttpError(404, '未知订单操作');
    const [role, states] = rules[action];
    if (actor.role !== role) throw new HttpError(403, '当前角色不能执行此操作');
    const row = get(id);
    if ((role === 'customer' && row.customer_id !== actor.id) ||
        (role === 'merchant' && row.merchant_id !== actor.id) ||
        (role === 'rider' && action !== 'claim' && row.rider_id !== actor.id)) {
      throw new HttpError(404, '找不到订单');
    }
    if (!Number.isSafeInteger(body?.version) || body.version < 1) throw new HttpError(400, '缺少有效的订单版本');
    if ((action === 'pay' && row.paid_at) ||
        (['cancel', 'reject'].includes(action) && row.status === 'CANCELLED' &&
          priorCancellation.get(id, actor.id, action)) ||
        (action === 'pickup' && row.task_status === 'PICKED_UP' && body.code === row.pickup_code)) {
      return present(row, actor);
    }
    if (row.pending) throw new HttpError(409, '异常处理中，暂不能操作');
    if (row.version !== body.version) throw new HttpError(409, '订单已更新，请刷新后再操作');
    if (!states.includes(row.status)) throw new HttpError(409, '当前订单状态不允许此操作');

    const now = timestamp();
    // Commit the timeout even when the competing client action is denied.
    if (expire(row, now)) return null;
    let status = row.status;
    switch (action) {
      case 'cancel':
        if (body.refundCent !== quote(row).refundCent) throw new HttpError(409, '请重新确认最新退款金额');
        cancel(row, actor.id, action, now, { customerCancel: true });
        return detail(id, actor);
      case 'reject':
        cancel(row, actor.id, action, now);
        return detail(id, actor);
      case 'incident':
      case 'unavailable':
      case 'delay':
        reviews.report(row, actor, action, body.reason, now);
        return detail(id, actor);
      case 'pay':
        status = 'WAITING_ACCEPT';
        db.prepare('UPDATE orders SET paid_at = ? WHERE id = ?').run(now, id);
        ledger.record(row, now, 'PAYMENT', actor.id, row.subtotal_cent + row.delivery_fee_cent);
        break;
      case 'accept':
        if (!Number.isInteger(body.readyMinutes) || body.readyMinutes < 1 || body.readyMinutes > 120) {
          throw new HttpError(400, '预计出餐时间须为 1 至 120 分钟');
        }
        db.prepare('UPDATE orders SET estimated_ready_at = ? WHERE id = ?').run(after(now, body.readyMinutes * 60_000), id);
        status = 'PREPARING';
        db.prepare("INSERT INTO delivery_tasks (order_id, status) VALUES (?, 'OPEN')").run(id);
        break;
      case 'ready':
        status = 'READY';
        break;
      case 'claim':
        if (busyRider.get(actor.id)) throw new HttpError(409, '请先完成当前配送任务');
        if (!canClaim(row, actor)) throw new HttpError(409, '任务已关闭或需要另一位骑手认领');
        db.prepare("UPDATE delivery_tasks SET status = 'CLAIMED', rider_id = ?, claim_deadline = NULL WHERE id = ?").run(actor.id, row.task_id);
        break;
      case 'arrive':
        if (row.task_status !== 'CLAIMED') throw new HttpError(409, '当前任务不能确认到店');
        db.prepare("UPDATE delivery_tasks SET status = 'ARRIVED', arrived_at = ? WHERE id = ?").run(now, row.task_id);
        break;
      case 'handover':
        if (!row.handover_code || row.task_status !== 'CLAIMED') throw new HttpError(409, '无需交接');
        if (body.code !== row.handover_code) throw new HttpError(400, '交接码不正确');
        db.prepare("UPDATE delivery_tasks SET status = 'PICKED_UP', handover_code = NULL WHERE id = ?").run(row.task_id);
        break;
      case 'pickup':
        if (row.task_status !== 'ARRIVED') throw new HttpError(409, '请先确认到店');
        if (body.code !== row.pickup_code) throw new HttpError(400, '取餐码不正确');
        db.prepare("UPDATE delivery_tasks SET status = 'PICKED_UP' WHERE id = ?").run(row.task_id);
        status = 'DELIVERING';
        break;
      case 'deliver':
        if (row.task_status !== 'PICKED_UP') throw new HttpError(409, '请先确认取餐或交接');
        db.prepare("UPDATE delivery_tasks SET status = 'DELIVERED', active = 0 WHERE id = ?").run(row.task_id);
        db.prepare('UPDATE orders SET delivered_at = ? WHERE id = ?').run(now, id);
        status = 'DELIVERED';
        break;
      case 'confirm':
        complete(row, actor.id, action, now);
        return detail(id, actor);
    }
    finish(row, actor.id, action, now, status);
    return detail(id, actor);
  });

  const simulateFailure = db.transaction(id => {
    const row = get(id);
    if (!row.paid_at || !cancellable.includes(row.status)) throw new HttpError(409, '仅能模拟已支付且未送达的订单');
    db.prepare('INSERT OR IGNORE INTO demo_refund_failures VALUES (?)').run(id);
  });

  return {
    // The CLI can commit a review between queries. Keep each HTTP read on one snapshot.
    list: db.transaction(list).deferred,
    detail: db.transaction(detail).deferred,
    scan: scan.immediate,
    review: reviews.review,
    pending: reviews.pending,
    retryRefund: db.transaction(id => ledger.retry(id, timestamp())).immediate,
    simulateFailure: simulateFailure.immediate,
    create: create.immediate,
    applyAction(id, actor, action, body) {
      const result = applyAction.immediate(id, actor, action, body);
      if (!result) throw new HttpError(409, '已超过操作期限，请查看最新订单');
      return result;
    }
  };
}
