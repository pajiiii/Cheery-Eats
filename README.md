# Cheery-Eats
Wake up and Cheery Eats

**离线演示**　Windows x64 免安装包完整解压后双击 `Start.cmd`。按[九分钟演示指南](docs/guides/offline.html)打开四个登录页面。源码环境可用 `npm.cmd run demo:package` 打包。

模拟外卖平台包含食客网页、商家网页、骑手 App 和 Express + SQLite 后端。使用 Node.js 24，在根目录执行 npm ci 和 npm run dev，即可启动后端和三个浏览器客户端。

- [启动、账号与异常演示](docs/guides/run-demo.md)
- [项目目录和计划书](目录介绍.md)
- [第三阶段实施与验收记录](docs/superpowers/plans/2026-12-30-exceptions.md)
- [第四阶段联调与验收](docs/testing/phase-four.md)
- [第五阶段交付与彩排记录](docs/reports/phase-five.md)
- [项目报告](docs/reports/project.html)
- [订单接口](docs/api/fulfillment.md)

运行 `npm test` 验证后端，运行 `npm run build` 构建三端网页。安装[浏览器测试依赖](tests/目录介绍.md)后，执行 `npm run test:acceptance` 可一次完成后端、构建和浏览器验收。骑手调试 APK 与模拟器联网尚待验收。
