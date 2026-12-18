# 到位 28 · 第三方来源与改动

1. 主工程以 [nigdanil/AuditM-Field](https://github.com/nigdanil/AuditM-Field/tree/baff6f30f34f93c86e1ddcaf415aec04157b9065) 的完整快照为基础（MIT，Danil，许可证见 LICENSE）。保留原始照片实体、校验、IndexedDB 及 photoRepository，改造入口和路由，重写为中文看板和师傅端；原上游 mock 账户、传输、外部配置和 Webhook 未接入本产品。参赛版操作见 README.md。
2. [OpenAEC Foundation / Open Field Studio](https://github.com/OpenAEC-Foundation/Open-Field-Studio/tree/ede5c1b85a5106cf1962e0aa28bbf1fd3dcee95c) 的 public/app.js 平面图落点与拖动处理改写为 src/dw/Plan.tsx：百分比坐标、React 指针事件、边界限制、会场 SVG、状态标记以及移动交互。依上游 README 标注，这一改编组件同样按 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) 共享。便携版内附 Plan.tsx。未打包其 BIM、云同步、标识或其他项目资产。
3. 二维码复用本地 17 号工程的 qrcode 1.5.4 服务端发行文件，见 daowei-server/QR-LICENSE.txt。报表是 JSZip + 自制 OpenXML 模板。前端依赖许可见 WEB-LICENSES.txt。便携版 Node.js 许可见 runtime/LICENSE.txt。
4. 平面设计及 3D 预览使用 Three.js、dxf-parser、PDF.js 等，许可见 STUDIO-LICENSES.txt 及 WEB-LICENSES.txt。标题检查使用 Windows 自带中文 OCR，主色检查使用 Windows 本机图像解码及自编规则。不分发或调用云端模型。
5. 示例是本项目编写的矢量场景，非实际工程记录。演示用点位、进度和初始核对意见均为示例。
