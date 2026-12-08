# 墨台 MoTai — DSH bundle 骨架

DeepSeek Harness 里的小说写作工作台。本目录是 **v0.3 设计的可安装骨架**，设计稿见
[docs/specs/2026-12-08-motai-design-v0.3.md](docs/specs/2026-12-08-motai-design-v0.3.md)。

## 当前状态

| M0 spike | 内容 | 状态 |
|---|---|---|
| S1 | 客户端产物（`__ModuleLoader__` factory、React 来自平台表、slot 注册、主题/locale） | ✅ 已安装验证：bundle 客户端模块加载后 `sidebar.panellist#motai`、`main#motai` 均为 active |
| S2 | 面板联动（`sidebar.panellist` id ↔ `main` key，点击自动选中） | ✅ 已安装验证：两个 occupant 的 id/key 都是 `motai`，`order: -10` 生效；点击选中为宿主行为（见下方验收） |
| S3 | 宿主路由（`/api/motai/*`、owner 准入、POST body） | ✅ 宿主行已激活（`include:motai` fiberPhase `active`，`application: applied`，无 warnings）；浏览器侧 200 需点开面板确认 |
| S4 | 触发写作（`sessionController.prompt`） | ⏳ M2 |
| S5 | 文件链路（书目录 = workspace/cwd、改动卡片、变更流） | ⏳ M1 |
| S6 | 上下文注入（`systemPrompt.section` / `agent.inject`） | ⏳ M2 |

已在本机安装（`@local/motai` → profile 链接），**无需依赖**；客户端产物随 bundle 客户端模块注入，
若侧栏没有立刻出现图标，刷新一次页面即可。

已经可用：左侧一级入口「墨台」、中央面板、自检卡片（会显示宿主能看到哪些服务）、
`GET /api/motai/health`、`GET /api/motai/state`、`POST /api/motai/ping`。
书架、章节树、编辑器、写作预设与 `motai_*` 工具在 M1–M2 落地。

## 安装

两种方式，效果相同（都是把包目录链接进 profile）：

1. **界面**：Plugins → Add plugin → 选择本目录。
2. **`plugin_manager install_bundle`**：`target` 传本目录的绝对路径。

安装后重启 DSH：左侧出现「墨台」，点开即到面板。改造 bundle 后重新安装或重启生效
（客户端产物不会热替换已加载的旧模块）。

## 安装后验收

1. 左侧出现「墨台」图标（排在会话区之前）。
2. 点开面板：显示 6 个 spike 的自检结果与宿主能力清单；S1/S2/S3 应在「通过」。
3. 面板底部「回到会话」应回到会话面板。
4. 若自检失败，面板会显示 `宿主路由自检失败: …`，控制台可见 slot 注册异常。

## 结构

```
package.json           # exports + dsh.bundle.patch + dsh.client + files
cordis.patch.yml       # insert: motai
index.js               # 宿主半（构建产物，ESM）
client.js              # 客户端半（构建产物，经典脚本 + lazy CJS factory）
src/core/types.ts      # 两端共享的线上类型（业务服务在 M1 迁入）
src/host/index.ts      # 宿主适配：/api/motai/* 路由与能力自检
src/client/index.tsx   # 注册 sidebar.panellist + main
src/client/panel.tsx   # 中央面板（骨架：自检 + 书架占位）
src/client/icon.tsx    # 侧栏图标（字形，行样式由宿主负责）
src/client/i18n.ts     # zh/en 词典（locale/*.json 只放 meta）
locale/{en,zh}.json    # meta.title / meta.description / meta.detail
docs/DETAIL{,.zh}.md   # 详情页（各一张 640×300 预览图）
icon.svg               # 36×36 插件图标
scripts/build.mjs      # esbuild：宿主 ESM + 客户端 ModuleLoader factory
scripts/smoke.mjs      # 免安装自检：路由、注册项、locale 元数据
```

## 开发

```sh
npm install        # 只装构建期依赖（esbuild / typescript / @types/react）
npm run check      # typecheck + build + smoke
npm run build      # 只重建 index.js 与 client.js
```

构建约定（v0.3 §11.1）：客户端产物是 `window.__ModuleLoader__.load({ id, factory })`
的经典脚本，factory 返回 Cordis 导出；`react` 与 `react/jsx-runtime` 必须保持 external，
由页面模块表提供。宿主半打包为无运行时依赖的 ESM。

## 数据与安全

当前版本**不读写任何数据**，也没有配置项；`/api/motai/*` 走
`ctx.connection.fetch.register`（`/api` 之下，仅 owner peer 可达）。书库目录、快照与
写入口在 M1–M2 接入，届时正文落在书目录的真实 Markdown 文件里。

## 路线图

- **M1**：书目录 = workspace、domain 索引、书架、卷/章树、CodeMirror + 自动保存（etag）。
- **M2**：`motai-writer` 预设、5 个 `motai_*` 工具、两个技能、上下文组装、触发链路、
  逐轮改动卡片 + 按轮版本。
- **M3**：大纲/细纲/进度/角色状态、重编号、资料索引与注入预算、导出范围。
- **M4**：导入、设置页、i18n 全量、窄屏、详情页与 UX 评审。

## 未验证项

- 面板的**渲染**（颜色、间距、自检卡片内容）需要人眼确认：Client inspect 只能证明注册项
  存在且 active，不能证明"看起来对"。打开「墨台」面板看一眼即可；若控制台出现
  `slot entry crashed in 'main'`，说明组件抛错（当前无此迹象）。
- `/api/motai/*` 的浏览器侧 200 需要 owner cookie；安装后由面板自检发出，未用脚本绕过鉴权。
- 品牌名「墨台 / MoTai」的商标与同名产品未做核查，公开分发前需人工确认。
