import { HttpError } from '../../common/http-error.js';

export function quote(row) {
  const materialCent = ['READY', 'DELIVERING'].includes(row.status) ? row.material_cent : 0;
  const deliveryCent = row.status === 'DELIVERING' ? row.partial_delivery_cent : 0;
  const paid = row.paid_at ? row.subtotal_cent + row.delivery_fee_cent : 0;
  return { materialCent, deliveryCent, refundCent: Math.max(0, paid - materialCent - deliveryCent) };
}

// The counterparty of every account entry is the simulated platform.
// Payment and penalty are debits, all other kinds are credits.
export function createLedger(db) {
  const insert = db.prepare(`
    INSERT INTO fund_records (order_id, business_key, kind, amount_cent, created_at,
      account_id, exception_id, status, failure_reason, processed_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  function record(row, now, kind, account, amount, event = null) {
    if (amount === 0) return;
    if (!Number.isSafeInteger(account) || !Number.isSafeInteger(amount) || amount < 0) {
      throw new Error('模拟账本缺少有效账户或金额');
    }
    const failed = kind === 'REFUND' &&
      db.prepare('DELETE FROM demo_refund_failures WHERE order_id = ?').run(row.id).changes;
    const key = kind.toLowerCase() + ':' + row.id + (kind === 'SETTLEMENT' ? ':' + account : '');
    insert.run(row.id, key, kind, amount, now, account, event, failed ? 'FAILED' : 'SUCCESS',
      failed ? '演示退款失败，等待重试' : null, now);
  }

  function refund(row, now, { customerCancel = false, decision, event } = {}) {
    if (!row.paid_at) return;
    const paid = row.subtotal_cent + row.delivery_fee_cent;
    const { refundCent, materialCent, deliveryCent } = customerCancel
      ? quote(row) : { refundCent: paid, materialCent: 0, deliveryCent: 0 };
    record(row, now, 'REFUND', row.customer_id, refundCent, event);
    record(row, now, 'SETTLEMENT', row.merchant_id, materialCent, event);
    // While awaiting a relay claim, the previous rider still holds the meal.
    record(row, now, 'SETTLEMENT', row.rider_id ?? row.previous_rider, deliveryCent, event);
    if (['merchant-fault', 'delay'].includes(decision)) {
      record(row, now, 'PENALTY', row.merchant_id, 500, event);
      if (row.rider_id) record(row, now, 'COMPENSATION', row.rider_id, 300, event);
    } else if (decision === 'rider-fault') {
      record(row, now, 'PENALTY', row.rider_id, 500, event);
    }
  }

  function settle(row, now) {
    const { rider_id } = db.prepare("SELECT rider_id FROM delivery_tasks WHERE order_id = ? AND status = 'DELIVERED'").get(row.id);
    record(row, now, 'SETTLEMENT', row.merchant_id, row.subtotal_cent);
    record(row, now, 'SETTLEMENT', rider_id, row.delivery_fee_cent);
    db.prepare('DELETE FROM demo_refund_failures WHERE order_id = ?').run(row.id);
  }

  function retry(id, now) {
    const read = db.prepare("SELECT * FROM fund_records WHERE id = ? AND kind = 'REFUND'");
    const entry = read.get(id);
    if (!entry) throw new HttpError(404, '退款记录不存在');
    if (entry.status === 'FAILED') {
      db.prepare("UPDATE fund_records SET status = 'SUCCESS', failure_reason = NULL, processed_at = ? WHERE id = ?").run(now, id);
      db.prepare(`INSERT INTO order_logs (order_id, action, from_status, to_status, created_at)
        VALUES (?, 'retry', 'CANCELLED', 'CANCELLED', ?)`).run(entry.order_id, now);
    }
    return read.get(id);
  }
  return { record, refund, settle, retry };
}
