export const statusLabels = Object.freeze({
  PENDING_PAYMENT: '待支付',
  WAITING_ACCEPT: '等待接单',
  PREPARING: '备餐中',
  READY: '待取餐',
  DELIVERING: '配送中',
  DELIVERED: '已送达',
  COMPLETED: '已完成',
  CANCELLED: '已取消'
});

export const actionLabels = Object.freeze({
  create: '创建订单',
  pay: '模拟支付',
  accept: '接单',
  ready: '确认出餐',
  claim: '认领配送',
  arrive: '确认到店',
  pickup: '确认取餐',
  deliver: '确认送达',
  confirm: '确认收货'
});
