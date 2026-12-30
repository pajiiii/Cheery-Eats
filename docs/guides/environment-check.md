# 开发环境检查报告

检查日期：2026-11-10，Asia/Hong_Kong。

本报告记录当前电脑实际检查结果，为第一阶段工程初始化提供依据。检查未安装软件、下载依赖、修改系统环境变量或更改虚拟化设置；原始计划书未修改。

## 检查结果

| 项目 | 实际结果 | 判断 |
| --- | --- | --- |
| 操作系统与架构 | Windows，x64 | 可继续准备本地开发 |
| Node.js | v24.18.0，位于 `C:/Program Files/nodejs/node.exe` | 命令可用；尚未验证具体 npm 依赖兼容性 |
| npm | 11.16.0，通过 `npm.cmd --version` 验证 | 命令可用；PowerShell 中建议显式使用 `npm.cmd` |
| Git | 2.55.0.windows.2 | 命令可用；项目尚未执行 `git init` |
| VS Code | 已找到 `D:/Microsoft VS Code/bin/code.cmd` | 启动入口存在，本次未启动 GUI |
| 默认 Java | `java -version` 为 Java 8 Update 441 | 与 JDK 编译器版本不一致，需配置 |
| JDK 编译器 | `javac -version` 为 21.0.4 | 已有 JDK 21 |
| JDK 运行时 | `D:/jdk-21.0.4/bin/java.exe -version` 为 21.0.4 | 该 JDK 路径可用，最终版本需随 Capacitor 与 Gradle 一并确认 |
| JAVA_HOME | 当前进程未设置 | 后续构建前需正确配置 |
| Android Studio | PATH、已查常见目录和卸载注册表中未找到 | 尚未定位安装；不能据此断言其他位置不存在便携安装 |
| Android SDK | `ANDROID_HOME`、`ANDROID_SDK_ROOT` 均未设置，默认 SDK 目录不存在 | 尚未定位安装 |
| adb / emulator / gradle | PATH 中均未找到 | 安卓工具未就绪；后续通常使用工程 Gradle Wrapper，无需先安装全局 Gradle |
| AVD | 当前用户默认 `.android/avd` 目录不存在 | 尚未找到已配置的模拟器 |
| 物理内存 | 约 32 GiB，检查时可用约 16 GiB | 具备继续准备 AVD 的内存基础，尚未实际运行模拟器 |
| CPU | Intel Core i7-14650HX | 已识别 |
| BIOS 虚拟化 | `VirtualizationFirmwareEnabled=True` | 固件虚拟化已开启 |
| 二级地址转换 | `SecondLevelAddressTranslationExtensions=True` | 已检测支持 |
| 当前 Hypervisor | `HypervisorPresent=False` | 尚未验证模拟器硬件加速；不能等同于 BIOS 虚拟化关闭 |
| C 盘空间 | 总量约 300 GiB，可用约 74 GiB | 当前有可用空间，安装前按所选镜像复查 |
| D 盘空间 | 总量约 652 GiB，可用约 103 GiB | 当前有可用空间，建议将大型安卓工具和镜像放在空间充足的位置 |
| 开发端口 | 127.0.0.1 上的 3000、5173、5174、5175 均实际绑定后释放成功 | 检查当时可用，不代表应用已启动 |

## 检查方式和限制

- 版本通过实际执行 `node --version`、`npm.cmd --version`、`git --version`、`java -version` 和 `javac -version` 获取。
- 安卓安装检查覆盖 PATH、相关环境变量、常见安装路径和 Windows 卸载注册表；未扫描所有磁盘目录。
- 已查常见路径包括 `C:/Program Files/Android/Android Studio`、`D:/Android/Android Studio`、`D:/Android Studio`、当前用户 `AppData/Local/Android/Sdk` 与 `.android/avd`。
- 内存、CPU 和虚拟化信息通过获准执行的只读 CIM 查询取得。
- 磁盘空间通过 Node.js `fs.statfsSync` 获取；受限会话中的 `Get-PSDrive` 未返回可信容量，未将其输出用作判断依据。
- 端口通过 Node.js TCP 服务逐一绑定并立即关闭确认，未留下常驻服务。
- 尚未检查 npm registry 下载、better-sqlite3 安装、Capacitor 构建、SDK 许可、AVD 加速或 APK 联网。当前不能宣称第一阶段环境已全部通过。

## Java 配置建议

当前 `java` 命中了 Oracle Java 8 的 PATH 入口，而 `javac` 命中 JDK 21。先在需要安卓构建的 PowerShell 会话中统一到已有 JDK，再根据选定的 Capacitor、Android Gradle Plugin 与 Gradle 版本验证兼容性。

以下命令仅作用于执行它的 PowerShell 会话，本次尚未替用户执行：

```powershell
$env:JAVA_HOME = 'D:\jdk-21.0.4'
$env:Path = "$env:JAVA_HOME\bin;$env:Path"
java -version
javac -version
```

预期两个命令均报告 21.0.4。Android Studio 的 Gradle JDK 也应与工程要求一致，不能只检查终端中的 Java。

## 后续环境工作

1. 确认是否已有安装在其他位置的 Android Studio 或 SDK；如无，再安装并记录实际路径。
2. 选定并锁定 Vue、Vite、Capacitor、Express 和 better-sqlite3 的版本，验证 Node.js 兼容性。
3. 根据锁定的 Capacitor 和 Gradle 版本确定 JDK、Android SDK Platform 与 Build Tools，避免预先假定版本组合已经兼容。
4. 配置 SDK 路径，安装平台工具、模拟器及系统镜像，创建 AVD，并实际验证硬件加速。
5. 生成 Capacitor 安卓工程，检查联网权限、调试 HTTP 策略和 WebView 的实际来源。
6. 启动后端与两个网页；让 AVD 内骑手 App 使用计划书约定的 `http://10.0.2.2:3000/api` 访问宿主机，并按实际来源配置 CORS。
7. 构建、安装骑手调试 APK，记录三端均可请求后端的验收证据后，才将第一阶段标记为完成。

## 复查命令

```powershell
node --version
npm.cmd --version
git --version
Get-Command java,javac -ErrorAction SilentlyContinue
java -version
javac -version
Get-Command adb,emulator -ErrorAction SilentlyContinue
```

SDK 定位完成后，再使用其 `platform-tools/adb.exe` 和 `emulator/emulator.exe` 的实际路径复查，不能仅因 PATH 中没有命令就认定 SDK 未安装。

## 2026-11-18 工程初始化复查

| 项目 | 本轮实际结果 |
| --- | --- |
| Node.js 与 npm | v24.18.0、11.16.0，工作区依赖已从 npm 官方仓库安装 |
| 客户端 | Vue 3.5.45、Vite 8.3.8，三端生产构建和 Edge 主流程联调通过 |
| 后端 | Express 5.3.0、better-sqlite3 13.2.0，SQLite 初始化、接口集成及重启后订单查询通过 |
| 骑手原生工程 | Capacitor 8.6.2 已生成工程并同步网页。Gradle 模板为 8.14.3，Android Gradle Plugin 为 8.13.0，目标 SDK 为 36 |
| JDK | Gradle Wrapper 已通过当前进程的 JAVA_HOME 使用本机 JDK 21.0.4 启动 |
| Android SDK 与 AVD | 常见安装位置和相关环境变量仍未定位到 SDK 或 AVD，待安装或提供其实际路径 |

启动、演示账号和安卓命令见[启动与演示](run-demo.md)。环境问题及重试结果见根目录[问题日志](../../问题日志.md)。

Gradle 默认分发地址在本轮机器上连接出错，已切换到 Gradle 官方直连地址并核对官方 SHA-256。Wrapper 已显示下载进度。Android SDK 36 和 AVD 仍待定位或安装，APK 构建和原生联网未通过验收。[Gradle 官方校验值](https://gradle.org/release-checksums/)

## 2026-12-30 第四阶段复查

Node.js 24.18.0、SQLite、Edge 和三端构建已通过[第四阶段验收中的网页与接口检查](../testing/phase-four.md)。`npm.cmd run android:sync` 成功，调试网页资源已同步。

使用 JDK 21.0.4、本机系统代理和工作区内的 Gradle 缓存，Wrapper 已下载并启动 Gradle 8.14.3。首次配置被 Windows 中文路径检查拦截，按插件提示仅本次传入 `-Pandroid.overridePathCheck=true` 后进入编译依赖解析。未修改全局代理或 Gradle 配置。

调试构建随后报 `SDK location not found`。未找到指向有效 SDK 的环境变量或本地工程配置，常用目录和有限深度查找也未定位到 SDK 36、adb 或 AVD。系统报告 `HypervisorPresent=False`，模拟器硬件加速尚未实测。本轮未生成调试包，原生端需在配置 SDK 与模拟器后复测。
