import { randomInt } from 'node:crypto';
import { deliveryFeeCent } from '../../config/demo.js';
import { HttpError } from '../../common/http-error.js';

const rules = {
  pay: ['customer', ['PENDING_PAYMENT']],
  accept: ['merchant', ['WAITING_ACCEPT']],
  ready: ['merchant', ['PREPARING']],
  claim: ['rider', ['PREPARING', 'READY']],
  arrive: ['rider', ['PREPARING', 'READY']],
  pickup: ['rider', ['READY']],
  deliver: ['rider', ['DELIVERING']],
  confirm: ['customer', ['DELIVERED']]
};

export function createOrderService(db) {
  const orderQuery = `
    SELECT o.*, t.rider_id, t.status AS task_status, t.id AS task_id
    FROM orders o LEFT JOIN delivery_tasks t ON t.order_id = o.id AND t.active = 1
  `;
  const readOrder = db.prepare(orderQuery + ' WHERE o.id = ?');
  const priorRider = db.prepare('SELECT 1 FROM delivery_tasks WHERE order_id = ? AND rider_id = ?');
  const items = db.prepare('SELECT product_id AS productId, name, price_cent AS priceCent, quantity FROM order_items WHERE order_id = ?');
  const history = db.prepare(`
    SELECT l.action, l.from_status AS fromStatus, l.to_status AS toStatus,
           l.created_at AS createdAt, a.role AS actorRole
    FROM order_logs l JOIN accounts a ON a.id = l.actor_id
    WHERE l.order_id = ? ORDER BY l.id
  `);
  const insertLog = db.prepare('INSERT INTO order_logs (order_id, actor_id, action, from_status, to_status, created_at) VALUES (?, ?, ?, ?, ?, ?)');

  function canClaim(row) {
    return row.task_status === 'OPEN' && ['PREPARING', 'READY'].includes(row.status);
  }

  function present(row, actor) {
    const isRider = actor.role === 'rider';
    const isAssignee = isRider && assignedTo(row, actor);
    const showDetails = !isRider || isAssignee;
    return {
      id: row.id,
      status: row.status,
      version: row.version,
      createdAt: row.created_at,
      estimatedReadyAt: row.estimated_ready_at,
      paidAt: row.paid_at,
      subtotalCent: row.subtotal_cent,
      deliveryFeeCent: row.delivery_fee_cent,
      totalCent: row.subtotal_cent + row.delivery_fee_cent,
      taskStatus: row.task_status,
      canClaim: isRider && canClaim(row),
      isAssignee,
      address: showDetails ? row.address : undefined,
      pickupCode: actor.role === 'merchant' && ['PREPARING', 'READY'].includes(row.status)
        ? row.pickup_code : undefined,
      items: items.all(row.id),
      history: showDetails ? history.all(row.id) : undefined
    };
  }

  function get(id) {
    const row = readOrder.get(id);
    if (!row) throw new HttpError(404, '找不到订单');
    return row;
  }

  function assignedTo(row, actor) {
    return row.rider_id === actor.id ||
      (['DELIVERED', 'COMPLETED'].includes(row.status) && !!priorRider.get(row.id, actor.id));
  }

  function hasAccess(row, actor) {
    if (actor.role === 'customer') return row.customer_id === actor.id;
    if (actor.role === 'merchant') return row.merchant_id === actor.id && row.status !== 'PENDING_PAYMENT';
    return canClaim(row) || assignedTo(row, actor);
  }

  function detail(id, actor) {
    const row = get(id);
    if (!hasAccess(row, actor)) throw new HttpError(404, '找不到订单');
    return present(row, actor);
  }

  function list(actor) {
    let rows;
    if (actor.role === 'customer') {
      rows = db.prepare(orderQuery + ' WHERE o.customer_id = ? ORDER BY o.id DESC').all(actor.id);
    } else if (actor.role === 'merchant') {
      rows = db.prepare(orderQuery + " WHERE o.merchant_id = ? AND o.status <> 'PENDING_PAYMENT' ORDER BY o.id DESC").all(actor.id);
    } else {
      rows = db.prepare(orderQuery + `
        WHERE t.rider_id = ? OR (t.status = 'OPEN' AND o.status IN ('PREPARING', 'READY'))
          OR (o.status IN ('DELIVERED', 'COMPLETED') AND EXISTS (
            SELECT 1 FROM delivery_tasks dt WHERE dt.order_id = o.id AND dt.rider_id = ?
          )) ORDER BY o.id DESC
      `).all(actor.id, actor.id);
    }
    return rows.map(row => present(row, actor));
  }

  const create = db.transaction((actor, body) => {
    if (actor.role !== 'customer') throw new HttpError(403, '只有食客可以下单');
    const address = typeof body?.address === 'string' ? body.address.trim() : '';
    if (!address || address.length > 200) throw new HttpError(400, '请输入 1 至 200 字的配送地址');
    if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 30) {
      throw new HttpError(400, '请选择 1 至 30 种菜品');
    }
    const productIds = new Set();
    const findProduct = db.prepare('SELECT * FROM products WHERE id = ? AND active = 1');
    const selections = body.items.map(item => {
      if (!Number.isSafeInteger(item?.productId) || !Number.isInteger(item?.quantity) ||
          item.quantity < 1 || item.quantity > 99 || productIds.has(item.productId)) {
        throw new HttpError(400, '菜品及数量无效，每种菜品最多 99 份');
      }
      const product = findProduct.get(item.productId);
      if (!product) throw new HttpError(400, '菜品已下架或不存在');
      productIds.add(item.productId);
      return { ...product, quantity: item.quantity };
    });
    const merchantId = selections[0].merchant_id;
    if (selections.some(item => item.merchant_id !== merchantId)) {
      throw new HttpError(400, '每笔订单只能包含同一家商户的菜品');
    }
    const subtotal = selections.reduce((sum, item) => sum + item.price_cent * item.quantity, 0);
    const now = new Date().toISOString();
    const code = String(randomInt(1_000_000)).padStart(6, '0');
    const { lastInsertRowid: id } = db.prepare(`
      INSERT INTO orders (customer_id, merchant_id, address, status, subtotal_cent, delivery_fee_cent, pickup_code, created_at)
      VALUES (?, ?, ?, 'PENDING_PAYMENT', ?, ?, ?, ?)
    `).run(actor.id, merchantId, address, subtotal, deliveryFeeCent, code, now);
    const insertItem = db.prepare('INSERT INTO order_items (order_id, product_id, name, price_cent, quantity) VALUES (?, ?, ?, ?, ?)');
    for (const item of selections) insertItem.run(id, item.id, item.name, item.price_cent, item.quantity);
    insertLog.run(id, actor.id, 'create', null, 'PENDING_PAYMENT', now);
    return detail(id, actor);
  });

  function updateTask(id, status) {
    db.prepare('UPDATE delivery_tasks SET status = ? WHERE id = ?').run(status, id);
  }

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
    if (action === 'pay' && row.paid_at) return present(row, actor);
    if (row.version !== body.version) throw new HttpError(409, '订单已更新，请刷新后再操作');
    if (!states.includes(row.status)) throw new HttpError(409, '当前订单状态不允许此操作');

    const now = new Date().toISOString();
    let status = row.status;
    let paidAt = row.paid_at;
    let readyAt = row.estimated_ready_at;

    switch (action) {
      case 'pay':
        status = 'WAITING_ACCEPT';
        paidAt = now;
        db.prepare(`
          INSERT INTO fund_records (order_id, business_key, kind, amount_cent, created_at)
          VALUES (?, ?, 'PAYMENT', ?, ?)
        `).run(id, 'payment:' + id, row.subtotal_cent + row.delivery_fee_cent, now);
        break;
      case 'accept':
        if (!Number.isInteger(body.readyMinutes) || body.readyMinutes < 1 || body.readyMinutes > 120) {
          throw new HttpError(400, '预计出餐时间须为 1 至 120 分钟');
        }
        readyAt = new Date(Date.now() + body.readyMinutes * 60_000).toISOString();
        status = 'PREPARING';
        db.prepare("INSERT INTO delivery_tasks (order_id, status) VALUES (?, 'OPEN')").run(id);
        break;
      case 'ready':
        status = 'READY';
        break;
      case 'claim':
        if (!canClaim(row)) throw new HttpError(409, '任务已被认领或已关闭');
        if (db.prepare('SELECT 1 FROM delivery_tasks WHERE rider_id = ? AND active = 1').get(actor.id)) {
          throw new HttpError(409, '请先完成当前配送任务');
        }
        db.prepare("UPDATE delivery_tasks SET status = 'CLAIMED', rider_id = ? WHERE id = ?").run(actor.id, row.task_id);
        break;
      case 'arrive':
        if (row.task_status !== 'CLAIMED') throw new HttpError(409, '当前任务不能确认到店');
        updateTask(row.task_id, 'ARRIVED');
        break;
      case 'pickup':
        if (row.task_status !== 'ARRIVED') throw new HttpError(409, '请先确认到店');
        if (body.code !== row.pickup_code) throw new HttpError(400, '取餐码不正确');
        updateTask(row.task_id, 'PICKED_UP');
        status = 'DELIVERING';
        break;
      case 'deliver':
        if (row.task_status !== 'PICKED_UP') throw new HttpError(409, '请先确认取餐');
        db.prepare("UPDATE delivery_tasks SET status = 'DELIVERED', active = 0 WHERE id = ?").run(row.task_id);
        status = 'DELIVERED';
        break;
      case 'confirm':
        status = 'COMPLETED';
        break;
    }
    db.prepare('UPDATE orders SET status = ?, version = version + 1, paid_at = ?, estimated_ready_at = ? WHERE id = ?').run(status, paidAt, readyAt, id);
    insertLog.run(id, actor.id, action, row.status, status, now);
    return present(readOrder.get(id), actor);
  });

  return {
    list, detail,
    create: (actor, body) => create.immediate(actor, body),
    applyAction: (id, actor, action, body) => applyAction.immediate(id, actor, action, body)
  };
}
