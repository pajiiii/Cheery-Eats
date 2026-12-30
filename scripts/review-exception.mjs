import { runCommand, parseId } from './order-service.mjs';

runCommand((orders, id, decision) => {
  if (!id) return orders.pending();
  if (!decision) throw new Error('用法 npm run review -- 异常编号 审核决定');
  return [orders.review(parseId(id), decision)];
});
