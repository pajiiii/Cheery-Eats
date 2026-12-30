# 第五阶段交付与演练记录

2026-12-30，按[项目书](../../模拟外卖平台软件工程项目书_阶段规划版.docx)第 7 节和[第四阶段验收结果](../testing/phase-four.md)整理。本次按用户选择交付 Windows x64 离线网页版本和骑手 APK 构建脚本，不安装 Android SDK。

## 交付清单

| 材料 | 用途 |
| --- | --- |
| Cheery-Eats-Offline-Win-x64-*.zip | 现场演示包，含对应 Windows x64 的 Node.js 24.18.0、SQLite 原生模块、后端、三端生产网页、种子逻辑、审核与重置入口、许可和指南 |
| Cheery-Eats-Source-*.zip | Git 版本源码快照，含三端、后端、原生工程、构建脚本、原始计划书、测试、文档、依赖锁和问题日志 |
| Cheery-Eats-Report.pdf | 可打印项目报告，内容源文件为[项目报告 HTML](project.html) |
| SHA256SUMS.txt | 交付材料摘要，可用 PowerShell 的 `Get-FileHash` 核对 |

交付物在项目根目录的 `artifacts/` 下，本地保存并排除在 Git 外。仅需运行时，解压离线包即可。来源可编辑的材料位于源码包。本次没有 APK 文件。

## 现场运行

1. 完整解压到可写目录。双击 `Start.cmd`，等待“离线演示已就绪”。若窗口显示端口占用，先关闭已有开发或演示服务。不要在压缩包预览中直接运行。
2. 打开随包的 `GUIDE.html`，或在启动后访问 `http://127.0.0.1:5173/guide`。按[九分钟指南](../guides/offline.html)分别打开食客、商家、骑手一号、骑手二号。账号和演示密码见指南。
3. 核对三笔种子订单。依次操作新建的 #4 正常履约、#1 部分退款、#2 商家责任、#3 配送接力。#3 已由骑手一号取餐，#4 和 #2 请用骑手二号认领。
4. 页面上报异常后双击 `Review.cmd`，输入待处理表中的申请编号 id，再按提示选择责任类型。#2 先等骑手二号认领，再上报。#3 审核改派后请在 60 秒内让骑手二号认领。
5. 按 Ctrl+C 停止服务。原样重启保留已有订单。要重新演示，先停止服务，再双击 `Reset.cmd` 和 `Start.cmd`，在页面重新登录。

## 数据保护与复原

离线程序只使用本目录下 `data/demo/`，不使用开发库 `data/delivery.db`。首次启动在新库中通过订单服务生成三单，所有金额、任务、状态和日志均由业务动作产生。重置只在服务停止后执行，创建新库、检查完整性，再切换 `current.txt` 指针。原文件保留。以下命令在解压后的 Cheery-Eats 目录运行。

```powershell
.\runtime\node.exe scripts/demo.mjs list
.\runtime\node.exe scripts/demo.mjs restore "替换为 list 中的文件名"
```

恢复使用 SQLite 备份接口复制指定库，并将副本设为当前库。若需转移演示记录，请先停服再复制整个 `data/demo/`。可在演示期间用 `scripts/demo.mjs fail 订单编号`、`scripts/demo.mjs retry 退款记录编号` 演示失败和重试，前面同样加上 `.\runtime\node.exe`。

## 源码复现

在 Windows x64 项目根目录使用 Node.js 24，先执行 `npm.cmd ci` 安装开发依赖。打包过程首次需要与 Node 版本一致的官方许可文本。脚本优先使用 `data/node-v版本号-LICENSE.txt`，缓存缺失时通过 curl 从 Node.js 官方源代码仓库获取。已交付的离线包启动时没有下载步骤。

| 命令 | 作用 |
| --- | --- |
| `npm.cmd run demo:package` | 构建三端并通过 Windows tar.exe 打包，生成 ZIP 和 SHA-256 摘要 |
| `npm.cmd run demo` | 本地使用生产网页启动独立演示库，须已执行构建 |
| `npm.cmd run demo -- review` | 在另一个终端交互审核，另可用 `list`、`reset`、`restore 文件名` |
| `npm.cmd test` | 后端、并发、权限、超时、退款及数据库迁移回归 |
| `npm.cmd run test:offline` | 校验最新离线包并在临时目录解压彩排。需按[测试说明](../../tests/目录介绍.md)安装 Playwright 和 Edge，预留 3000、5173 至 5175 端口 |
| `npm.cmd run android:apk -- "SDK路径" "JDK路径"` | 有 SDK 36、Build Tools 与 JDK 21 时使用。同步网页后构建并复制带时间戳的调试 APK 到 `artifacts/apk/` |

演示环境下请使用 `demo -- review` 或离线包中的 Review.cmd。开发命令 `npm run review` 默认访问开发库。不要混用两个环境。

## 实际彩排结果

Windows x64 下后端 16 组测试全部通过，三端生产构建通过。使用[解压彩排脚本](../../tests/e2e/offline.cjs)，实际读取交付 ZIP 的校验文件，解压到含中文与空格的临时目录。启动包内 Node.js 时清空 NODE_PATH 并将 PATH 限于 Windows System32。Edge 只允许访问四个本机端口。约 55 秒内通过以下检查。

- 三笔初始订单处于待取餐、备餐中、配送中。四角色会话按指南进入网页。
- #4 完成，商家收 26 元、骑手二号收 4 元。#1 退 22.20 元，商家收 7.80 元。
- #2 全退 30 元、商家罚 5 元、骑手二号补偿 3 元。#3 由一号提供交接码，二号交接、送达并收到 4 元。
- 启动期间重置被拒绝。重启后两笔完成、两笔取消。停服重置后恢复三笔预置单，再从备份恢复四笔终态订单。
- 彩排前后原开发库 SHA-256 相同。自动化执行包内 Node 启动和审核命令，未通过鼠标逐一双击批处理入口。测试在浏览器层阻止非本机请求，未改动系统网络设置。

## 尚未验证

[安卓构建脚本](../../scripts/build-apk.mjs)在缺少 SDK 时按预期提前退出。没有代为安装 SDK，未运行实际 APK 编译、安装及 AVD 网络测试。原生验收条件见[启动指南](../guides/run-demo.md)。
