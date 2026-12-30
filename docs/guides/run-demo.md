# 启动与演示订单主流程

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

## 骑手调试 APK

原生工程位于 `apps/rider-app/android/`，Capacitor 8.6.2 生成的模板使用 Gradle 8.14.3、Android Gradle Plugin 8.13.0 和 Android SDK 36。安装 [Android Studio 和 SDK](https://developer.android.com/studio)，在 SDK Manager 安装 SDK Platform 36、Build Tools、Platform Tools 和 Emulator，创建 AVD。按 [Capacitor 环境要求](https://capacitorjs.com/docs/getting-started/environment-setup) 选择 Android Studio 及其 JDK。若继续使用本机现有 JDK 21，可在当前 PowerShell 会话设置：

```powershell
$env:JAVA_HOME = 'D:\jdk-21.0.4'
$env:Path = "$env:JAVA_HOME\bin;$env:Path"
npm.cmd run android:sync
& '.\apps\rider-app\android\gradlew.bat' -p 'apps/rider-app/android' assembleDebug
```

构建成功后，调试包默认位于 `apps/rider-app/android/app/build/outputs/apk/debug/app-debug.apk`。后端保持在 3000 端口运行，在 AVD 启动后通过 Android Studio 运行应用，或用 SDK 的 `adb install -r` 安装调试包。原生端默认访问 `http://10.0.2.2:3000/api`，调试清单仅对该地址允许 HTTP。安装后用骑手账号登录，并跟随上面的业务步骤验证联网。

本轮已验证三个浏览器客户端和 SQLite 后端。APK、AVD 及其联网仍待验证，实际限制见[环境检查报告](environment-check.md)。
