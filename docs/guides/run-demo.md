# 启动与演示订单主流程

## 离线交付版

解压 Windows x64 演示包并双击 `Start.cmd`。使用包内 `Review.cmd` 审核，停止服务后用 `Reset.cmd` 开始新一轮。见[逐笔演示指南](offline.html)与[完整命令](../reports/phase-five.md)。离线包使用独立的 data/demo，不读取开发库。

## 筛选订单与查看操作提示

食客进入“我的订单”，商家和骑手登录后直接进入订单列表。点击状态按钮筛选，数字表示当前账号能看到的匹配订单数。页面自动刷新时保留筛选，订单进入其他状态后会从当前列表移出。选择“全部”或“查看全部”可恢复完整列表。食客提交新订单后会自动显示全部订单，方便及时支付。

骑手还可筛选“待认领”“我负责的”“待交接”。有配送任务时不能再认领另一单。正在处理异常的订单仍保留原履约状态，因此不同筛选项的数字可能重叠。

在问号上悬停、用键盘聚焦或在手机上轻点，可以查看对应操作说明。按 Esc 或点其他区域关闭。骑手到店且商家确认出餐后，向商家索取订单卡上的 **6 位数字取餐码**，开头的 0 要保留。接力时使用上一位骑手提供的 **6 位数字交接码**，两种号码不能混用。

## 源码开发版

在项目根目录用 PowerShell 执行：

```powershell
npm.cmd ci --registry=https://registry.npmjs.org/
npm.cmd run db:init
npm.cmd run dev
```

开发服务同时启动后端和三个客户端。首次启动后端时也会自动建立 SQLite 表和演示数据，默认数据库在 `data/delivery.db`。再次初始化会保留已有订单。新终端可用 `npm.cmd test` 验证后端订单流程，用 `npm.cmd run build` 构建三个客户端。

| 使用端 | 地址 | 演示账号 |
| --- | --- | --- |
| 食客 | http://127.0.0.1:5173 | `customer` |
| 商家 | http://127.0.0.1:5174 | `merchant` |
| 骑手网页调试 | http://127.0.0.1:5175 | `rider1` 或 `rider2` |
| 后端健康检查 | http://127.0.0.1:3000/api/health | 无需登录 |

预置账号共用课程演示密码 `demo1234`。默认配送费 4 元。每名骑手同时只能进行一笔配送，送达后可以认领下一笔。

1. 食客登录，从菜单选择菜品数量，填写配送地址并提交订单，再点击“模拟支付”。
2. 商家登录，在等待接单的订单中输入预计出餐分钟数并接单，记下页面显示的六位取餐码。
3. 骑手登录，认领任务并点击“确认到店”。商家也可在骑手到店前确认出餐。
4. 商家点击“确认出餐”。骑手在订单待取餐且自己已到店时，填写取餐码并确认取餐。
5. 骑手确认送达。食客确认收货，三端的同一笔订单显示“已完成”。

前台页面每两秒轮询更新，操作后也会立即刷新。遇到“订单已更新，请刷新后再操作”时，页面会读取最新版本，可确认状态后重试。服务重启后重新登录即可查到已保存订单。

## 异常演示

从根目录另开一个 PowerShell 窗口执行审核命令。若后端指定了 `DELIVERY_DB_PATH`，两个窗口应使用相同的绝对路径。以下数字仅作示例，按界面实际编号替换。

1. 食客购买一份 26 元照烧鸡腿饭并付款。商家接单并出餐，取餐前让食客点击取消。核对扣餐料费 7.80 元、应退 22.20 元后确认。若刚好发生取餐，刷新订单再确认新的金额。
2. 另下一单，商家接单后让骑手认领。商家展开“异常上报”，填写原因并上报无法出餐。此时订单暂停。用 `npm.cmd run review` 查询申请编号，运行 `npm.cmd run review -- 1 merchant-fault`。核对食客全额退款、骑手补偿 3 元和商家罚款 5 元。
3. 另下一单，骑手一号上报配送异常。按实际申请编号运行 `npm.cmd run review -- 2 rider-emergency`。用另一浏览器窗口的独立会话登录骑手二号并认领。若原骑手尚未取餐，新骑手正常到店并取餐。若已取餐，新骑手输入原骑手界面上的一次性交接码，再送达。食客确认后查看结算。

| 申请类型 | 允许的审核决定 |
| --- | --- |
| 商家无法出餐 | `merchant-fault` 商家责任，或 `merchant-emergency` 突发情况免罚 |
| 骑手配送异常 | `rider-fault` 恶意退单罚款，或 `rider-emergency` 正常改派 |
| 到店等餐超时 | `delay` 核实商家出餐过久，骑手在仍未出餐时发起 |
| 任意待处理申请 | `deny` 驳回并恢复履约 |

要演示失败，在**已支付且未送达**时运行 `npm.cmd run refund -- fail 3`，其中 3 是订单编号。随后取消或审核通过需要退款的申请。食客页面会显示失败的退款记录编号。执行 `npm.cmd run refund -- retry 6`，其中 6 是**退款记录编号**。重复执行只返回原记录。

### 超时参数

可在启动前用 `$env:WAIT_SECONDS = '5'` 等方式缩短演示时间。参数取整秒，范围 1 至 86400。后端启动时补查已到期订单，之后每秒扫描。旧的未完成订单也会按规则处理，演示前可用单独的数据库文件。

| 环境变量 | 默认秒数 | 到期动作 |
| --- | ---: | --- |
| `PAY_SECONDS` | 60 | 未支付取消，无退款 |
| `ACCEPT_SECONDS` | 60 | 未接单取消，全额退款 |
| `WAIT_SECONDS` | 90 | 骑手可上报超时，等待核实 |
| `CONFIRM_SECONDS` | 60 | 自动收货和结算 |
| `REASSIGN_SECONDS` | 60 | 改派无人认领，取消并全额退款 |

## 第四阶段联调

在根目录完成[测试环境准备](../../tests/目录介绍.md)后，运行 `npm.cmd run test:acceptance`。见[验收场景与实测结果](../testing/phase-four.md)。

## 骑手调试 APK

本次交付的[构建脚本](../../scripts/build-apk.mjs)要求已安装 SDK 36 和 JDK 21。可运行 `npm.cmd run android:apk -- SDK路径 JDK路径`，也可配置 ANDROID_HOME 和 JAVA_HOME 后运行 `npm.cmd run android:apk`。成功时输出调试 APK 到 artifacts/apk 并打印 SHA-256。以下为手动检查步骤。

原生工程位于 `apps/rider-app/android/`，Capacitor 8.6.2 生成的模板使用 Gradle 8.14.3、Android Gradle Plugin 8.13.0 和 Android SDK 36。安装 [Android Studio 和 SDK](https://developer.android.com/studio)，在 SDK Manager 安装 SDK Platform 36、Build Tools、Platform Tools 和 Emulator，创建 AVD。按 [Capacitor 环境要求](https://capacitorjs.com/docs/getting-started/environment-setup) 选择 Android Studio 及其 JDK。若继续使用本机现有 JDK 21，可在当前 PowerShell 会话设置：

```powershell
$env:JAVA_HOME = 'D:\jdk-21.0.4'
$env:Path = "$env:JAVA_HOME\bin;$env:Path"
$env:GRADLE_USER_HOME = Join-Path (Get-Location) 'data\gradle-cache'
npm.cmd run android:sync
& '.\apps\rider-app\android\gradlew.bat' -p 'apps/rider-app/android' '-Pandroid.overridePathCheck=true' assembleDebug
```

上述路径选项仅供 Windows 中文路径下的本次构建使用。请先让 `ANDROID_HOME` 或工程的 `local.properties` 中的 `sdk.dir` 指向已安装的 Android SDK。路径选项只放行项目配置检查，后续编译仍需实测。

构建成功后，调试包默认位于 `apps/rider-app/android/app/build/outputs/apk/debug/app-debug.apk`。后端保持在 3000 端口运行，在 AVD 启动后通过 Android Studio 运行应用，或用 SDK 的 `adb install -r` 安装调试包。原生端默认访问 `http://10.0.2.2:3000/api`，调试清单仅对该地址允许 HTTP。安装后用骑手账号登录，并跟随上面的业务步骤验证联网。

本轮已验证三个浏览器客户端和 SQLite 后端。APK、AVD 及其联网仍待验证，实际限制见[环境检查报告](environment-check.md)。
