import { HttpError } from '../../common/http-error.js';
import { timeouts } from '../../config/demo.js';

const decisions = {
  merchant: ['merchant-fault', 'merchant-emergency'],
  rider: ['rider-fault', 'rider-emergency'],
  delay: ['delay']
};

export function createReviews(db, { get, finish, closeTask, cancel, sixDigits, timestamp }) {
  function report(row, actor, action, reason, now) {
    if (typeof reason !== 'string' || !reason.trim() || reason.trim().length > 200) {
      throw new HttpError(400, '请填写 1 至 200 字的异常原因');
    }
    if (action === 'delay' && (!row.arrived_at || Date.parse(now) - Date.parse(row.arrived_at) < timeouts.wait)) {
      throw new HttpError(409, '到店等餐时间尚未达到上报条件');
    }
    if (action === 'incident' && row.handover_code) throw new HttpError(409, '请先与上一位骑手完成交接');
    const type = action === 'delay' ? 'delay' : actor.role;
    db.prepare(`INSERT INTO exceptions (order_id, task_id, requester_id, type, reason, original_status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`).run(row.id, row.task_id, actor.id, type, reason.trim(), row.status, now);
    finish(row, actor.id, action, now, row.status, reason.trim());
  }

  const find = db.prepare('SELECT * FROM exceptions WHERE id = ?');
  const review = db.transaction((id, decision) => {
    const event = find.get(id);
    if (!event) throw new HttpError(404, '找不到异常申请');
    if (event.decision === decision) return event;
    if (event.status !== 'PENDING') throw new HttpError(409, '该申请已处理');
    if (decision !== 'deny' && !decisions[event.type].includes(decision)) {
      throw new HttpError(400, '可用决定为 deny、' + decisions[event.type].join('、'));
    }
    const row = get(event.order_id);
    if (row.pending !== id || row.task_id !== event.task_id || row.status !== event.original_status) {
      throw new HttpError(409, '订单或配送任务已变化');
    }
    const now = timestamp();
    db.prepare('UPDATE exceptions SET status = ?, decision = ?, reviewed_at = ? WHERE id = ?')
      .run(decision === 'deny' ? 'REJECTED' : 'APPROVED', decision, now, id);
    if (decision === 'deny') {
      finish(row, null, 'deny', now, row.status, decision);
    } else if (decision === 'rider-emergency') {
      closeTask(row, 'REASSIGNED');
      const deadline = new Date(Date.parse(now) + timeouts.claim).toISOString();
      db.prepare(`INSERT INTO delivery_tasks (order_id, status, previous_task_id, claim_deadline, handover_code)
        VALUES (?, 'OPEN', ?, ?, ?)`).run(row.id, row.task_id, deadline, row.status === 'DELIVERING' ? sixDigits() : null);
      finish(row, null, 'reassign', now, row.status, decision);
    } else {
      cancel(row, null, 'approve', now, { decision, event: id });
    }
    return find.get(id);
  });

  return {
    report,
    review: review.immediate,
    pending: () => db.prepare("SELECT id, order_id, type, reason, created_at FROM exceptions WHERE status = 'PENDING' ORDER BY id").all()
  };
}
