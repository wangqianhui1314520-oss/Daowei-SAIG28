
# 到位 2.1 ｜施工进度和现场验收打卡（SAIG 2026 · #28 · T05）

> 一张地图管理施工点位：师傅手机拍照打卡，负责人看异常、核准整改，并把进度表交给项目内部人员。

## 一、评委速览

| 检查项 | 状态 | 说明 |
| --- | --- | --- |
| 📱 手机适配 | ✅ 达标 | 师傅端手机扫码打卡、手机临时待传；`src/dw/site.css`、`Worker.css` 移动端适配 |
| 🌗 白色 / 深色双主题 | ✅ 达标（三主题） | **白 · 纯白高对比 / 浅 · 浅青默认 / 深 · 深色夜间**：`src/theme.ts` + `src/theme.css` + `src/dw/ThemeSwitch.tsx`，`localStorage('dw-theme')` 记忆；工作台右上角、空间设计顶栏、师傅端帮助面板可切换 |
| 🐙 提交到 GitHub | ✅ 达标 | 即本仓库（公开） |
| 🧾 代码管理 | ✅ 达标 | Git 历史完整；`npm run verify`（ESLint + TS + Vite + Node 测试）与 `赛前自检.cmd` |
| 🤖 AI 模型声明 | ✅ 已写明 | 不调用云端模型：本机 **Windows 自带 OCR 解码**识别打卡照片（`daowei-server/vision.mjs`，离线、无密钥） |
| 🖥️ 前后端分离 | ✅ 达标 | 前端 React + Vite（`src/` → `dist/`）；本机后端 `daowei-server/server.mjs`（含 `--lan` 内网模式） |
| 🗄️ 数据库 | ✅ 达标 | SQLite（`daowei-server/server.mjs` 持久化项目 / 点位 / 打卡 / 整改记录） |
| 🎬 演示视频 | ✅ 2 分钟介绍视频 | `docs/到位2.1-介绍视频.mp4`（实机录屏 + AI 配音 + 字幕，1920×1080）；在线观看：https://my.feishu.cn/file/DI6lbuqsHocOBgx5TrGcaDQ0nxd ；另有 `docs/现场演示.md` 脚本 + `docs/示例-整改后进度表.xlsx`；`启动到位.cmd` 可当场跑 |

## 二、项目亮点

- **扫码即打卡**：电脑端选点 →「手机打卡」→ 师傅扫码（只做定位、不做点位级授权，权限范围=当前项目）；另有「只读进度」码。
- **异常 → 整改 → 核准闭环**：负责人查看异常、要求整改，师傅重拍，负责人核准后写入进度表并导出 xlsx。
- **三套主题**（白 / 浅 / 深）且切换记忆；空间设计 3D 预览（`Scene3D.tsx`、`scene3geometry.ts`）。
- **内网自托管**：`--lan` 模式配合二维码，只在可信内网使用 HTTP，临时授权最长 12 小时可撤销。
- 赛前自检脚本 `赛前自检.cmd` 检查运行库、入口、端口、内网地址与中文 OCR。

## 三、文件清单与说明

| 文件 / 目录 | 说明 |
| --- | --- |
| `README.md` | 本文件 + 原说明 |
| `index.html` / `vite.config.ts` / `tsconfig*.json` / `eslint.config.js` / `package.json` | 前端入口与工程配置 |
| `启动到位.cmd` / `赛前自检.cmd` | Windows 启动 / 赛前自检脚本 |
| `src/App.tsx`、`src/main.tsx` | 前端入口组件 |
| `src/theme.ts` / `src/theme.css` | 三主题（白 / 浅 / 深）定义与切换逻辑 |
| `src/dw/` | 工作台模块：`Plan.tsx`（点位地图）、`Forms.tsx`、`ThemeSwitch.tsx`、`Worker.tsx` + `Worker.css`（师傅端）、`media.ts`、`report.ts`、`scene.ts`、`site.css`、`types.ts` |
| `src/studio/` | 空间设计：`Studio.tsx`、`Board.tsx`、`Files.tsx`、`Inspector.tsx`、`Scene3D.tsx`、`files*.ts`、`scene3*.ts`、`studio.css` |
| `src/entities/` / `src/services/` | 数据模型与校验（`schemas.ts`、`types.ts`、`model.ts`、`fileUtils.ts`）；`db.ts`、`photoRepository.ts`（本机照片仓库） |
| `daowei-server/` | 本机 Node 后端：`server.mjs`、`seed.mjs`、`qr.cjs`（二维码）、`vision.mjs`（本地 OCR）、`headline.mjs`、`contrast.mjs`、`preflight.mjs` 与对应测试 |
| `dist/` | 前端构建产物（`index.html` + `assets/` 20 个文件） |
| `docs/` | `现场演示.md`、`示例-整改后进度表.xlsx` |
| `LICENSE` / `STUDIO-LICENSES.txt` / `THIRD-PARTY-DW.md` / `WEB-LICENSES.txt` | 许可与第三方声明 |

---

<!-- ===== 以下为原 README 正文 ===== -->

# 到位 2.1 ｜ 施工进度和现场验收打卡

SAIG · 订单 28 · T05 活动与空间布置 · 江岸区蜂鸟创意

一张地图管理自拟点位，师傅拍照提交，负责人查看异常、核准整改，并把进度表交给项目内部人员。**比赛使用本项目的本地版，不要启动旧版。**

> **评委下载（Windows x64 便携包）**：打开 [Releases](https://github.com/wangqianhui1314520-oss/Daowei-SAIG28/releases/latest) 下载 `Daowei-2.1.0-Windows-x64.zip`（即 `28-到位-参赛提交.zip`，约 51.5 MB，已含 Node 26 运行库、编译结果与 2 分钟介绍视频 `docs/到位2.1-介绍视频.mp4`，免安装、免联网、免密钥）→ **完整解压** → 打开 `01-到位` → 先双击「赛前自检.cmd」，再双击「启动到位.cmd」。同页另附一页说明 PDF、5 张关键截图与 SHA-256 校验值。

## 先跑起来（Windows 10/11 x64）

1. 把提交 ZIP **完整解压** 到本机短路径，打开「01-到位」。附带运行库及编译结果，无需联网、密钥、安装 npm 或配置外部模型。双击「赛前自检.cmd」检查运行库、入口、端口、内网地址和中文 OCR。自检时先停止同端口服务。
2. 电脑和手机接入同一个项目专用、允许设备互访的 Wi-Fi。双击「启动到位.cmd」，保持窗口开启。电脑浏览器未自动打开时，访问 http://127.0.0.1:8728 。首次可跟随引导进入，或跳过后直接看 A01。
3. 选点 →「手机打卡」→「师傅打卡」→ 勾选直达该点位卡 → 选电脑 Wi-Fi IPv4。手机用系统浏览器扫码。**直达码只是定位，不是点位级授权**；师傅权限范围为当前项目。只读人员另扫「只读进度」码。
4. 在点位卡点拍照按钮 → 按快门 → 使用照片。自动提交，等「已送达」。首次系统权限、扫码进场另计。浏览器不支持直接唤起相机时，可选「相册」。有待传记录时请保持页面，恢复同网后检查是否送达。
5. 电脑对照设计图和最新照片，确认后「确认通过」→「提交复核结果」。导出 Excel 或给负责人出示只读码。结束后「撤销旧码并重新生成」，关闭分享窗口，按 Ctrl+C 停止服务。

**五分钟演示与验收数据：** [现场演示.md](docs/现场演示.md) ｜ [示例进度表](docs/示例-整改后进度表.xlsx)。示例矢量场景为本项目程序绘制，点位、班组、预置记录和打卡图片为演示数据，不是实际施工凭证。

## 界面主题（白 / 浅 / 深）

- 工作台右上角（空间设计在顶栏；师傅端在「? 打卡帮助」面板底部）可切换 **白 · 纯白高对比**、**浅 · 浅青默认**、**深 · 深色夜间** 三套主题，默认「浅」。切换结果保存在当前浏览器 `localStorage('dw-theme')`，刷新后保持；仅界面展示偏好，不影响打卡、核对、报表与数据，不新增任何外部请求。
- 实现：`src/theme.css` 三套 `--th-*` 色板令牌（`html[data-theme='white' | 'light' | 'dark']`），`src/theme.ts` 负责持久化，`src/dw/ThemeSwitch.tsx` 为切换控件。

## 使用边界

- 缺项＝无打卡，待复核＝有提交但需人工判断，不符＝明显差异或要求整改，已完成＝负责人核准。分母是当前点位数，重复补拍保留历史但只按最新状态计一次。已打卡不等于已通过。历史记录和现场照片仅负责人在本机查看。
- 自动辅助检查适合正面、光照均匀的 JPEG/PNG。中央大面积色差与参考主色或点位主色比较；Windows 简体中文 OCR 对照预设清晰大标题。光照、角度、遮挡和系统组件影响结果。没有证据时转人工，不自动通过。数量、材质、位置及细小文字须人工对照。
- 「空间设计」独立练习场有交互引导；可直接绘制、导入底图/工程、调整构件、查看 3D。保存草稿后核对差异再发布，更新地图和验收点。导出 ZIP/JSON 可继续编辑；PNG/JPG/SVG、打印 PDF、GLB、设计点位表用于交接。**设计点位表不是进度报表。** 工程包可能含参考素材，也按项目内部资料管理。

## 数据与排障

- 只在可信内网使用 HTTP，不做公网映射，不在公共 Wi-Fi 传施工照片。未经许可不拍摄人员、证件和敏感信息，不转发二维码。临时授权最长 12 小时，可撤销；服务重启后重新扫码。负责人工作台仅本机环回地址可用。手机临时待传可存于当前浏览器，务必核对送达，项目结束按内部约定清理设备留存、缓存和导出文件。
- 默认数据在 `%LOCALAPPDATA%\SAIG\Daowei28-Contest`，与旧版本分离。停服后将整个目录备份到项目授权存储；恢复前先另备当前目录。不得把数据目录、用户图片或真实报表放进源码、提交包或公开演示。可用 `DAOWEI_HOME` 指向新的空目录演练。
- 手机打不开：勿选 127.0.0.1、VPN 或虚拟网卡；确认专网防火墙允许本程序入站、热点未隔离客户端；换网后重新选地址和扫码。端口冲突可在 PowerShell 运行 `$env:DAOWEI_PORT='8730'; .\启动到位.cmd`。缺少简体中文 OCR 时可继续人工复核标题，色差独立检查。不要关闭系统防火墙。
- 更多来源及许可：[第三方说明](THIRD-PARTY-DW.md)。Node 许可随便携运行库提供。

## 开发与复现

本仓库（GitHub `main` / `v2.1.0`）可直接 `git clone`；提交 ZIP 内的 `到位-源码.bundle` 是同一份独立 Git 仓库，可离线克隆，非网页链接。可在本目录执行以下命令（Git、Node 26、npm）。在新目录运行构建；首次安装依赖需要 npm 镜像或已缓存的锁定依赖，现场运行 ZIP 无此要求。

```powershell
git clone ".\到位-源码.bundle" "..\daowei-src"
cd ..\daowei-src
npm ci --ignore-scripts --no-fund --no-audit
npm run verify
npm start
```

`npm run verify` 依次运行 ESLint、TypeScript、Vite 和 Node 测试。只需本机运行时使用 `node daowei-server/server.mjs`，不加 `--lan`。前端在 `src/dw`、`src/studio`，本机 API / SQLite / 核对模块与用例在 `daowei-server`。便携程序用 `dist`，源码仓库不含真实数据、运行库和依赖目录。
