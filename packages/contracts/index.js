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
  cancel: '取消订单',
  reject: '拒单并全额退款',
  unavailable: '上报无法出餐',
  delay: '上报等餐超时',
  incident: '上报配送异常',
  handover: '确认交接',
  approve: '审核通过并取消',
  deny: '审核驳回，继续履约',
  reassign: '已改派，等待新骑手认领',
  autoConfirm: '到期自动收货',
  claimTimeout: '改派超时取消',
  payTimeout: '支付超时取消',
  acceptTimeout: '接单超时取消',
  retry: '退款重试成功',
  accept: '接单',
  ready: '确认出餐',
  claim: '认领配送',
  arrive: '确认到店',
  pickup: '确认取餐',
  deliver: '确认送达',
  confirm: '确认收货'
});
