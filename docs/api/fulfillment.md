# 订单履约与异常接口

开发地址为 `http://127.0.0.1:3000/api`。除健康检查与登录外，调用需带 `Authorization: Bearer <token>`。登录返回 `{ token, actor }`，服务重启后客户端需要重新登录。

| 方法和路径 | 用途与输入 |
| --- | --- |
| `GET /health` | SQLite 可查询时返回 `{ "status": "ok" }` |
| `POST /login` | 提交 `{ username, password }` |
| `POST /logout` | 使当前会话失效 |
| `GET /products` | 返回菜品 ID、名称、商家和单价，金额单位为分 |
| `GET /orders` | 按登录角色筛选可查看订单 |
| `POST /orders` | 食客提交 `{ address, items: [{ productId, quantity }] }`，后端计算金额，返回 201 |
| `GET /orders/:id` | 返回该角色可见的订单详情、配送进度及操作日志 |
| `POST /orders/:id/actions/:action` | 提交业务动作，成功返回更新后的订单 |

每个动作请求都需要订单当前的 `version`。下表列出额外字段和结果。

| 动作 | 角色 | 前置状态及结果 |
| --- | --- | --- |
| `pay` | 食客 | 待支付 → 等待接单，同时写入模拟支付记录；重复支付返回原结果 |
| `accept` | 商家 | 等待接单 → 备餐中，提交 `readyMinutes` 并创建待认领任务 |
| `ready` | 商家 | 备餐中 → 待取餐 |
| `claim` | 骑手 | 认领备餐中、待取餐或配送中改派的开放任务，刚退出的骑手不能立即领回 |
| `arrive` | 骑手 | 已认领的骑手确认到店，可在备餐时执行 |
| `pickup` | 骑手 | 待取餐且已到店，提交字符串 `code`，校验后进入配送中 |
| `deliver` | 骑手 | 配送中 → 已送达，释放骑手的活动任务 |
| `confirm` | 食客 | 已送达 → 已完成 |
| `cancel` | 食客 | 送达前提交 `refundCent`，必须与订单返回的 `cancellation.refundCent` 一致，未付款时填 0 |
| `reject` | 商家 | 等待接单 → 已取消并全额退款 |
| `unavailable` | 商家 | 备餐中上报无法出餐，提交 `reason` |
| `incident` | 当前骑手 | 认领至送达前上报配送异常，提交 `reason`，接力骑手须先完成交接 |
| `delay` | 当前骑手 | 到店且仍在备餐，达到等餐期限后提交 `reason` |
| `handover` | 接力骑手 | 提交上一位骑手提供的六位字符串 `code`，核对成功后销毁交接码，允许送达 |

错误响应包含 `message`。400 表示输入无效，401 表示会话无效，403 表示角色或来源不允许，404 表示订单不可见或接口不存在，409 表示版本变化或当前状态不允许动作。收到 409 后读取最新状态再决定是否重试。

## 第三阶段返回字段

- `cancellation` 为食客取消试算，`materialCent` 和 `deliveryCent` 分别是扣除的餐料费及配送费。取消后 `deductions` 返回实际扣款。金额单位为分。旧版本被拒绝后必须重新确认。
- `funds` 仅返回当前账号的记录，包含 `id`、`kind`、`amountCent`、`status` 和 `failureReason`。支付和罚款为支出，退款、补偿和结算为收入，对方均为模拟平台。退款失败时履约状态仍是 `CANCELLED`。
- 异常原因去除首尾空格后限 1 至 200 字。申请写入 `exceptions` 并令 `frozen` 为真，原履约状态保持，暂停订单推进。普通账号无审核或退款重试接口。见[本地演示命令](../guides/run-demo.md)。
- `claimDeadline` 是改派认领期限，`handoverPending` 表示配送接力尚未交接。仅上一位骑手可读 `handoverCode`。旧骑手保留自己的申请与账本，不能操作新任务或继续查看配送地址。
