import { createOrderService } from '../../apps/api-server/src/modules/orders/service.js';

// No payment, acceptance or confirmation deadlines run while the presenter is speaking.
export function seedRehearsal(db) {
  const orders = createOrderService(db);
  return db.transaction(() => {
    if (db.prepare('SELECT 1 FROM orders LIMIT 1').get()) throw new Error('演示种子仅适用于空订单库');
    const users = Object.fromEntries(db.prepare('SELECT id, username, role FROM accounts').all()
      .map(user => [user.username, user]));
    const product = db.prepare('SELECT id FROM products WHERE name = ? AND active = 1').get('照烧鸡腿饭');
    function act(order, user, action, options = {}) {
      return orders.applyAction(order.id, users[user], action, { version: order.version, ...options });
    }
    function prepare(address) {
      const created = orders.create(users.customer, { address, items: [{ productId: product.id, quantity: 1 }] });
      return act(act(created, 'customer', 'pay'), 'merchant', 'accept', { readyMinutes: 15 });
    }
    const partial = act(prepare('图书馆东门 · 部分退款'), 'merchant', 'ready');
    const fault = prepare('教学楼南门 · 商家责任');
    const relay = prepare('体育馆西门 · 配送接力');
    const claimed = act(relay, 'rider1', 'claim');
    const arrived = act(claimed, 'rider1', 'arrive');
    const ready = act(arrived, 'merchant', 'ready');
    const picked = act(ready, 'rider1', 'pickup', { code: ready.pickupCode });
    return [partial, fault, picked].map(({ id, status }) => ({ id, status }));
  }).immediate();
}
