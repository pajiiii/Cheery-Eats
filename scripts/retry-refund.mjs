import { runCommand, parseId } from './order-service.mjs';

runCommand((orders, action, id) => {
  if (action === 'fail') {
    orders.simulateFailure(parseId(id));
    return [{ order: id, result: '下一次退款将模拟失败' }];
  }
  if (action === 'retry') return [orders.retryRefund(parseId(id))];
  throw new Error('用法 npm run refund -- fail 订单编号 或 npm run refund -- retry 退款记录编号');
});
