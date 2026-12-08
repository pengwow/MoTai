# 墨台（MoTai）设计：DSH 插件形态的一体化小说创作平台

- 版本：**v0.3（修订稿）**，取代 v0.2
- 状态：待评审
- 日期：2026-12-08
- 修订基线：v0.2 草案（评审输入，不随本仓库分发）
- 参照：参考实现的功能梳理（外部评审输入，不随本仓库分发）
- 核对环境：DSH `0.2.2-rc.5`（Desktop profile），安装目录 `…/DeepSeek Harness.app/Contents/Resources/app.asar/dsh/node_modules/@deepseek-ai/dsh`。本文所有"平台事实"均标了证据位置，汇总见 §附录 A。
- 分发范围：**v1 只做 DSH 插件宿主**。独立 WebUI / 桌面应用 / 静态站点只作为方向记录（附录 D），**不设端口抽象、不写适配器、不排期**。

> v0.2 的方向（DSH 插件、Markdown 优先、服务端权威、左侧一级入口 + 中央面板）保留。本版改动集中在三处：**正文从 KV 记录改为工作区文件**、**契约/触发/产物三处平台机制按实测重写**、**v1 范围补到"能真的写出稿子"**。逐条差异见 §1。

---

## 1. v0.2 → v0.3 修订摘要

| # | v0.2 位置 | v0.2 写法 | 问题（证据） | v0.3 处理 |
|---|---|---|---|---|
| R1 | §3/§13 | 客户端半是 ESM，`esbuild --format=esm` | 加载器只认经典脚本里的 `window.__ModuleLoader__.load({id, factory(require){…}})`；factory 返回 Cordis 导出（`apply`/`inject`/`Config`）。无 `export default` 契约。React 来自冻结平台表（`require('react')`），不是 npm 依赖 | §11.1 改为 CJS factory + esbuild `--format=cjs` + banner/footer；`dsh.client.external` 只允许平台表键或图内行 |
| R2 | §3/§5.3 | 注册 `/novel/api/*`，"同源、已有登录态" | `webServer` 不做任何认证/Origin 策略；`*` 不是通配符；纯函数 `(request,deps)=>response` 与 `(req:IncomingMessage,res:ServerResponse)` 不匹配；`PATCH/PUT/DELETE` 在受闸门的 `connection.fetch` 上不可用 | §10 改为 `ctx.connection.fetch.register` 的 `POST /api/motai/*`（owner-only、GET/HEAD/POST）；读操作改走宿主 Remote（§11.3） |
| R3 | §7.3 | "复用 `commands` 在当前会话触发写作；不可行则降级复制到剪贴板" | commands 明确"不产生模型消息"；触发一轮写作的受支持 API 是 `ctx.sessionController.prompt({ requestId, sessionId, mode, content })`（mode 取 `queue` 或 `steer`）；v0.2 的 `/write-request` 连 `sessionId` 都没有 | §12.3 重写触发链路；删除剪贴板降级 |
| R4 | §5.2 | 章节/资料/快照全部存 domain KV；端口有 `snapshotTransaction` | domain **没有多记录/跨表事务**；**没有迁移 runner**，版本号不在 `compatibleVersions` 里的 per-record 记录会"读作不存在"（静默丢数据）；`invalidRecords:'backup-and-skip'` 面向派生数据、global 槽永远 reject；**所有记录 open 时全量进内存** | §6/§7/§9 重写：**正文与资料是文件**，domain 只放索引/设置/会话映射（小、可重建）；版本与坏记录策略按真实语义写 |
| R5 | §5.1/§7.4 | 快照 = 整书全量副本 × 50，审阅 = 快照 diff | 与内存/启动成本冲突；且 DSH 已自带每轮改动卡片 + 逐文件 diff（只认**文件工具写入**），v0.2 的方案等于自己重造一个更弱的审阅 | §8.3：快照按**轮/章**，版本优先用书目录的 **git**（无 git 时降级为按章副本）；审阅复用宿主逐轮卡片 + `actionCards` |
| R6 | §7.1 | `novel-writer` 预设"工具白名单只留平台工具 + 只读文件工具" | 预设就是整份 composition；砍掉 `tool-subagent`/`workflow`/`present` 后审稿、多轮修订、交付物全部不可用。且 host 全局注册的工具用 composition **删不掉** | §12.1 改为：基于 `standard` 的插件清单 + 人格，工具用注册期 `when` 谓词定向，不做白名单 |
| R7 | §4.1/§13 | `ShellPort` 落在宿主 `adapter-dsh/shell.ts`，用 `ctx.theme`/`ctx.locale`/`ctx.layout` | 这三个都是 **Client** 服务，宿主没有；而客户端入口必须用 client `ctx`。§13 的目录树里也没有 `src/client/` | §11 目录与"依赖方向"重排；ShellPort 取消，改为 `src/client/shell.ts` 薄封装 + `useShell()` |
| R8 | §5.2 | `defineDomain(name, version, layout)` 位置参数 | 真实签名是单对象：`defineDomain({name, version, layout, tables:{t: domainTable(schema)}, global:{schema,initial}})` | §9.1 给出可编译示例 |
| R9 | §7.2 | 工具定义为 `{name, schema, handler}` | `ToolDefinition` 需要 `output:{schema, render}` 与 `execute(args, exec)`，建议用 `defineTool` | §12.2 更新 |
| R10 | §5.1 | 数据模型：books/chapters/lore/snapshots，卷是章节上的字段 | 装不下一本书：没有卷节点、大纲/细纲、进度、角色状态、重编号 —— 而参考实现的写作流水线第一步就是读这些文档 | §7 文件布局补 `setting/*`，卷作为目录一等节点，状态/字数用侧车 JSON |
| R11 | §1/§5 | 无导入 | 迁移已有书稿是新增用户的第一需求（参考实现有编码探测 + `第X章` 分章） | §7.5 + M4 增加"导入预览 + 分章 + 提交" |
| R12 | §6.2 | 自建 hash 路由 `#/book/:id/chapter/:id` | 与宿主路由关系未验证，且面板状态足以表达 | 删除，改面板内状态机 |
| R13 | §11 | 风险表缺编辑类风险 | 中文 IME 组合期自动保存、409 弹层抢焦点、SPA 内切面板 `beforeunload` 不触发 | §16 新增 4 行并给出策略 |
| R14 | §9/§12 | 三端口 + `core/` 零依赖 + 每端口契约测试 + 独立分发路线图 | 最贵的部分（换宿主要重写 tool-calling 循环、另写外壳）恰好没被端口抽象住，却限制了 v1 最优解 | 端口收缩为 `BookRepo` + `AgentBridge` 两个**纯函数式**接口；独立分发降级为附录 D |
| R15 | §10 | "安装后 `cordis_inspect_query` 确认 slot 注册" | Client inspect 需要页面在线；本次核对三次全部超时 | §15 写明"保持页面连接"，并补文档要求的 UI/UX 子代理评审 |

---

## 2. 目标与非目标

### 2.1 v1 目标（写作闭环）

用户启动 DSH → 左侧一级入口「墨台」→「新建书 → 建卷/章 → 写正文 → 让 Agent 续写/审稿 → **在宿主的逐轮改动卡片里审阅并接受/回滚** → 版本恢复 → 导出」全流程可用；正文是磁盘上的 Markdown 文件，重启、切会话、换编辑器都不丢；所有数据在本机。

**验收口径**：全新安装 DSH → 安装并启用 bundle → 重启 → 左侧出现「墨台」→ 建书、写字、让 Agent 续写一章、在改动卡片里回滚这一轮 → 恢复上一版 → 导出 `.md`，重启后数据一致。

### 2.2 非目标（v1 明确不做）

| 不做 | 原因 |
|---|---|
| 互动游戏（分支、检定、舞台） | v2 独立子系统，另一套数据与 UI |
| 资源市场 / Skills 市场 / 插件平台 | 依赖服务端与签名体系 |
| 多模型运行时（外部 CLI 引擎） | DSH 内建 Agent 够用；引擎选择交给会话配置 |
| 图像生成、语音朗读 | 非写作闭环必需，只留文件引用位（附录 D） |
| 独立 WebUI / 桌面 / 静态站 | v1 唯一交付形态是 DSH 插件（附录 D 只记方向） |
| 自建账号 / 云同步 / 协作 | 全本地 |
| **自建 diff 引擎、自建整书快照存储、自建路由** | 宿主已提供，重造只会更弱（见 R5、R12） |
| 行级批注线程 | v2；v1 用逐轮卡片 + 版本视图（§12.5） |
| 富文本（TipTap）编辑 | Markdown 是"可 diff / 可导出 / 可被 Agent 直接读写"的前提 |

---

## 3. 形态与默认运行方式

- **交付物**：一个 DSH bundle 包目录（`package.json` 声明 `dsh.bundle.patch` 与 `dsh.client`），装入 profile 后随 DSH 启动加载；宿主半跑在 **DSH 进程内**，不另起进程、端口或数据库。
- **入口**：`sidebar.panellist` 注册 `motai`（图标 + 标签），点击由宿主自动 `layout.selectPanel('motai')` 选中 `main` 的 `motai` 键（已核实：`SidebarRoot` 的点击处理就是 `selectPanel(id)`，两个 id 必须一致）。
- **面板分工**：写作在「墨台」面板；与 Agent 的对话在原生会话面板 —— 两者对同一份**磁盘上的书稿**工作，不通过面板内存同步。
- **不使用**：iframe 页面、独立前端站点、`document.body` 注入（DSH 实践文档明确禁止）。UI 是 slot 内的 React 组件，继承宿主主题、语言与布局。

---

## 4. 关键架构决策（本版的核心）

每条决策给出：做法 / 理由 / 被否方案 / 回退触发条件。M0 的 spike 就是为了验证这些决策的前提（§14.1）。

### D1 正文是文件：一本书 = 一个目录 = 一个 DSH 工作区

**做法**：书库根目录（默认 `~/Documents/MoTai`，可配）；每本书一个目录；**该书目录注册为一个 DSH workspace**（`workspaceRegistry.create(path)`，标题用书名），写作会话的 cwd 就是书目录。

**理由**：
1. DSH 的逐轮改动卡片、逐文件 diff 审阅、`read`/`grep`/`glob`、`@` 文件引用、`present` 交付物、`fs-observation-policy` 的"先读后写 + 版本守卫"，**全部只对文件生效**。正文存 KV 时这些能力一个都拿不到。
2. 文件即用户资产：可备份、可外部编辑、可 git、可 grep、可迁移。作者的毕生稿件不该只活在 profile 目录的 JSON 里。
3. 顺带解掉 v0.2 的两个硬伤：domain 全量常驻内存（5000 章 × 2 MiB × 整书快照）与"没有事务却叫 snapshotTransaction"。
4. 沙箱即边界：写作会话 cwd = 书目录，Agent 的文件工具天然只碰本书，v0.2"避免它乱改工作区"的顾虑由沙箱解决。

**被否**：B（全部 KV，v0.2 方案）；C（正文落盘到插件数据目录、Agent 只经 `novel_*` 工具写）——C 比 B 好，但仍拿不到逐轮审阅，因为宿主只捕获文件工具写入。

**回退**：若 M0 发现"一个书一个 workspace"会污染用户侧栏或与 `workspaceRegistry` 生命周期冲突，则降级为"书目录 + 专用会话 + `ctx.workingDirectory.set(agent, bookDir)`"，其余不变（文件仍是真源）。

### D2 版本与审阅：复用宿主链路，自建部分只做"durable 版本"

**做法**：
- **审阅**：Agent 用原生 `write`/`edit` 改章 → 宿主 `workspace/changes` → 会话末尾的改动文件卡片 + 右侧逐文件 diff。插件不再自建 diff 视图。
- **接受/回滚**：每轮结束由插件按"轮"提交一次版本（git commit；无 git 时为按章副本）；"回滚本轮"= 回到该轮之前的版本引用。对"Agent 提议性改写"用 `ctx.actionCards.register` 注册原生卡片（verbs `accept` / `reject` / `rewrite`），决定记录进会话日志。
- **版本视图**：插件读 git log（或副本清单）渲染"快照列表 + 每快照改动文件 + diff"，恢复前自动再提交一次。

**理由**：宿主卡片是**会话态**的（Host 重启后历史轮次无卡片、无 diff），所以 durable 的部分必须是插件自己的版本；而 git 是最好的 durable 版本器，快照=commit 的成本远低于 v0.2 的整书副本表。

**被否**：v0.2 的 `snapshots` 表 + 整书副本 + 自建行级 diff。

**回退**：无 git 时降级为 `.motai/snapshots/<ts>/` 按章副本（只复制变更章），diff 由插件做行比对（章节本来就小）。

### D3 契约：读走宿主 Remote，写走 `POST /api/motai/*`

**做法**：
- **读**（列表、读文件、搜索、监听变更）：客户端直接用 `ctx.remote.workspaceFiles`（`list` / `read` / `search` / `changes`），自带 owner 鉴权与变更流，不需要自建端点。
- **写与结构操作**（保存章节、建/移/删章、重编号、快照、恢复、导入、导出）：`ctx.connection.fetch.register` 注册在 **`/api/motai/*`** 下，只接受 **GET/HEAD/POST**，路径必须在 `/api` 之下，天然 owner-only。
- 所有处理器写成**与宿主无关的服务方法**（`MotaiService`），HTTP 层只做参数校验与错误映射。

**理由**：v0.2 的 `/novel/api/*` 既没有鉴权也没有通配符，还要用 `PATCH/PUT/DELETE`；而 `connection.fetch` 是官方给"功能自有下载/非 JSON 响应"的受闸门通道。读操作没必要走自己的 HTTP，宿主已有 Remote。

**被否**：裸 `webServer.register`（要自己 `connection.admit`，且无 body 上限）；`@Remote`（手写 bundle 缺构建期 typert 描述符，不是可选路径）。

**回退**：若 M0 发现客户端拿不到 `workspaceFiles` 的 scope，则读操作也落到 `/api/motai/read`、`/api/motai/watch`（`watch` 用 `webServer` 的 SSE handler，自己 `admit`）。

### D4 触发写作：`sessionController.prompt`，不是 commands

**做法**：`/api/motai/write-request` 入参 `{ bookId, sessionId, chapterId, mode:'continue'|'review'|'rewrite', anchor, instruction, requestId }`；宿主校验后调 `ctx.sessionController.prompt({ requestId, sessionId, mode:'queue', content }, signal)`，并显式处理 `session/not-found`、`session/writer-held`、`session/agent-busy`。

**理由**：commands 的语义是"解析并执行命令，不发给模型"；`sessionController.prompt` 才会真正起一轮。`anchor` 用于把选区位置写进指令（行号 + 前后文摘要），避免整章重发。

**回退**：投递失败时返回结构化错误，客户端给出"打开会话面板 → 已预填提示词"的引导（**不是**剪贴板降级）。

### D5 预设：composition + 注册期定向，不做白名单

**做法**：新增预设 `motai-writer`，插件清单**照抄 `standard`**（文件、搜索、bash、skill、subagent、workflow、present、plan-mode、ask-user）+ 人格描述 + 墨台技能目录。`motai_*` 工具用 `ctx.tools.register(def, { when })` 注册，`when` 判断"该会话的书目录是否在书库内"，因此**不会出现在无关会话**，也不需要 `restrict` 白名单。

**理由**：v0.2 的"只留平台工具 + 只读文件工具"会把审稿子代理、workflow、交付物一起砍掉；而 host 全局注册的工具用 composition 删不掉，白名单写进预设根本无效。

### D6 端口收缩：只留 `BookRepo` 与 `AgentBridge` 两个纯接口

**做法**：`core/` 里只保留两个 interface（文件读写抽象、Agent 触发抽象）+ 纯函数服务；**不设 ShellPort**（客户端薄封装 `src/client/shell.ts` 即可），**不做每端口契约测试**，**不写第二个适配器**。

**理由**：v0.2 的 §12.2 自己就证明换宿主时最贵的部分是"自建 tool-calling 循环 + 新外壳"，端口没拦住；而三端口反而把 v1 推离了原生文件/审阅/子代理。留接口的目的只是"业务逻辑可单测"，那就只留到这个程度。

---

## 5. 技术选型

| 层 | 选型 | 理由 |
|---|---|---|
| 语言 | TypeScript（宿主半 + 客户端半同包，两个入口） | 全前端栈；无 Go/Java/Rust 服务 |
| 领域层 | `src/core/`：类型 + zod schema + 纯服务 + 错误码；不 import DSH 包 | 可单测；不把业务绑死在宿主 |
| UI | React（由宿主运行时提供，`require('react')`）+ `--dsw-alias-*` token | 跟随宿主主题/语言/布局 |
| 编辑器 | CodeMirror 6（Markdown 高亮、软换行、行号可关）+ 右侧 markdown 预览 | 文本可 diff、可导出、可被 Agent 读写 |
| 持久化 | **文件**（书目录）+ **domain**（索引/设置，小） | 见 D1/R4 |
| 版本 | 书目录 git（`ctx.subprocess` 调 git）；无 git 时按章副本 | 见 D2 |
| 契约 | 读：宿主 Remote；写：`POST /api/motai/*`（`connection.fetch`） | 见 D3 |
| 客户端状态 | 每视图订阅切片 + 磁盘为权威 | 不引全局状态库 |
| 打包 | 宿主半原生 ESM；客户端半 esbuild → `__ModuleLoader__` factory（单文件） | 见 §11.1 |
| 安装 | `plugin_manager install_bundle`（包目录）或 **Plugins → Add plugin**（本地目录） | 不手写 profile 的 `package.json`/`cordis.patch.yml` |

---

## 6. 总体架构

```
┌────────────────────────── 浏览器（DSH Web GUI） ──────────────────────────┐
│ sidebar.panellist#motai  ──(宿主自动 selectPanel)──▶  main#motai           │
│  src/client/  书架 / 项目（树 + CodeMirror + 预览）/ 资料 / 版本 / 设置     │
│    ctx.remote.workspaceFiles.{list,read,search,changes}   ← 读 + 变更流     │
│    POST /api/motai/*（connection.fetch，owner-only）      ← 写 + 结构操作   │
│    ctx.locale / ctx.theme / ctx.layout / ctx.slots        ← 宿主能力        │
└───────────────────────────────┬───────────────────────────────────────────┘
                                │ 同源 HTTP（/api/motai/*）
┌───────────────────────────────▼───────────────────────────────────────────┐
│ DSH 宿主进程（Node，bundle 的宿主半 src/host/）                            │
│  MotaiService（src/core/，零 DSH 依赖，唯一写入口）                         │
│    books / chapters / structure / lore / context / snapshots / export      │
│  BookRepo（文件实现）  · AgentBridge（sessionController.prompt）            │
│  工具 motai_*（when 定向） · 预设 motai-writer · 技能 motai-craft/workflow  │
│  domain「motai」只放：索引、设置、书↔workspace↔会话映射                     │
└───────────────────────────────┬───────────────────────────────────────────┘
                                │
                     ┌──────────▼───────────┐
                     │ 书库（磁盘）          │
                     │ ~/Documents/MoTai/…  │  ← 正文 .md、setting/*、git
                     └──────────────────────┘
```

三条不变量（相对 v0.2 修订）：

1. **文件是书稿的唯一事实源**：`setting/` 与 `chapters/` 即真相；domain 里的索引与缓存**可随时重建**。
2. **会话日志是对话的唯一事实源**：插件不追加自定义 session 事件，不把业务状态写进会话。
3. **唯一写入口**：UI 动作与 Agent 工具走同一批 `MotaiService` 方法（Agent 改正文例外地走原生文件工具，但结构操作仍走服务）。

---

## 7. 数据与文件布局

### 7.1 书目录

```
<libraryRoot>/<bookId>/
  book.json                       # 书名/作者/简介/封面色/创建时间/排序键/章节文件名格式
  chapters/
    vol-01/                       # 卷（目录即卷；无卷时直接放 chapters/）
      ch-0001-开端.md             # 章节正文（Markdown）；文件名带序号，路径即排序真源
      ch-0002-夜行.md
    vol-02/
      ch-0003-….md
  setting/
    outline.md                    # 大纲（全书）
    beats/                        # 每章细纲（分段规划），路径与章节镜像
      vol-01/ch-0001-开端.md
    progress.md                   # 进度记录（写到第几章、下一章打算写什么）
    character-states.md           # 角色状态台账（谁在哪、知道什么、关系变化）
    lore/
      items.json                  # 资料条目（结构化：id/type/name/aliases/keywords/body/group）
      index.md                    # 由 items.json 渲染的注入索引（可重建，勿手改）
    style.md                      # 文风参考（可选）
  .motai/
    covers/                       # Agent 画的封面草稿（取回后存进 book.json，可整目录删）
    structure.json                # 仅存"显式排序/重命名意图"（路径仍是主序）
    chapter-status.json           # 章节状态：{ "<relative path>": "draft"|"done" }
    snapshots/                    # 无 git 时的兜底快照（有 git 时不存在）
```

**约定**：

- **卷是一等目录**，章节是文件。"无卷"时 `chapters/` 直接放章节文件；两种形态都由路径推导树，`structure.json` 只在"拖拽排序/重命名"时记录意图，不成为第二套排序源。
- **章节元信息不写进正文**（不引入 front matter）：标题取自文件名（`ch-0001-开端.md` → 序号 1、标题「开端」），状态与字数放侧车 JSON/实时计算。这样正文可以被任何编辑器打开而不被污染。
- 书名、作者等放 `book.json`；`book.json` 缺失或损坏时用目录名 + 默认值兜底，并提示"修复"。
- `chapters/` 与 `setting/` 之外的文件（`.motai/`）不进导出、不进上下文。建书时写一份 `.gitignore`（`.motai/`、`*.tmp`、编辑器交换文件），保证 git 版本只含正文与设定。

### 7.2 `book.json`

```json
{
  "schemaVersion": 1,
  "id": "b_7f3c…",
  "title": "长夜将尽",
  "author": "…",
  "summary": "…",
  "coverColor": "#3b5b8c",
  "order": 0,
  "volumeStyle": "volumes",
  "chapterPattern": "ch-{n:4}-{title}",
  "createdAt": "2026-12-08T06:12:00.000Z",
  "updatedAt": "2026-12-08T06:40:00.000Z"
}
```

### 7.3 章节状态与字数

- 状态：`.motai/chapter-status.json`，键为相对路径（卷/章节改名时由服务同步迁移）。
- 字数：读取时计算并缓存（中文按字符、英文按词；口径写进设置项）。全书字数 = 树节点汇总，不落盘。

### 7.4 资料（lore）

`setting/lore/items.json` 存结构化条目；`index.md` 是渲染产物：

```md
## 分组：主线人物（显示级别：brief）
- 林昭（别名：阿昭；关键词：剑、旧伤）— 前禁军教头，左手有旧伤，护着主角但不承认
## 分组：地点（显示级别：name）
- 落霞渡
```

显示级别 `name` / `brief` / `full` 按分组配置，注入上下文时按"预算从高到低降级"，**绝不静默截断半句**（降级到下一档或只列文件名，同时告知 Agent 还有多少未注入）。

### 7.5 导入（M4，已落地）

`POST /api/motai/import/upload`：分片暂存原文（2 MiB/片，base64 后约 2.7 MiB，刚好在 4 MiB 请求上限之下；片序号由已收字节数推导，重发或乱序会被拒），暂存目录 `<库根>/.motai/uploads/`，一小时未使用即回收；`POST /api/motai/import/discard` 主动丢弃。因此单个文件上限提到 **64 MB**（完结网文 10–30 MB），页面只持有一片，不把整本读进内存。
`POST /api/motai/import/preview`：用 `uploadId`（小文件也接受内联 base64）→ 探测编码（BOM → 严格 UTF-8 → GB18030 → 宽容 UTF-8）→ 按选定规则分章 → 返回前 12 章预览（序号 / 标题 / 所属卷 / 字数 / 首 80 字）+ 编码 + 总字数 + 卷数 + 警告。
`POST /api/motai/import/commit`：同参数再传一次，服务端用**同一个分章实现**重切并一次写入（`chapters/vol-NN/ch-NNNN-标题.md`、`setting/outline.md` 镜像结构、`progress`/`character-states` 用模板），然后 `git init` + 一次快照（`导入书稿`）。**导入不猜结构**：客户端改规则或「按第X卷分卷」就重新预览，确认后才写。

- 分章规则四条：`cn`（第X章/回/节/篇 + 第X卷）、`cn-chapter`（只认章/回）、`markdown`（`#`/`##`/`###`）、`chapter-en`（Chapter N + Part/Book/Volume）。自定义正则在 M4 之后。
- 第一个标题之前的正文**保留**成「前言」（有标题时）。一条标题都没匹配上时整篇作为一章 + 警告，而不是导入 0 章。
- 卷 id 仍是 `vol-01…`：没有卷标题的章进 `vol-01`，真实卷从 `vol-02` 起；章号在卷内从 1 递增，与 `renumberChapters` 口径一致。
- 单章仍受 2 MiB 上限、总章数受 500 上限约束；超限是 `limit_exceeded` 而不是静默截断。
- 只新建书，不并入已有书；手动指定编码、卷重命名不在本期。

---

## 8. 领域层与宿主层

### 8.1 `src/core/` 服务

`MotaiService` 一个类，方法按聚合分组；只依赖 `BookRepo` 与 `StatePort`，不认识 DSH。HTTP 层只做校验与错误映射。

> **M1 落地口径**：`zod` 不作为运行时依赖（bundle 内不引入第三方校验器），入参校验写成 `src/host/index.ts` 里的
> `requiredString/optionalString/query/localeOf/statusOf` 等小函数，体积与可读性都更可控；`MotaiService` 内部只对
> 破坏性前提（标题非空、路径合法、正文不超限）做断言。下表是设计全集，M1 只实现"书 / 结构 / 正文"三组的核心方法，
> 资料、上下文、版本、导出在 M2–M3 补齐——未实现的方法不在接口里占位，避免出现"声明了但永远抛 not implemented"。

| 组 | 方法 | 说明 |
|---|---|---|
| 书 | `listBooks` / `createBook` / `readBook` / `updateBook` / `deleteBook` / `relinkBook` | 删除前自动快照；`relinkBook` 用于目录被移动后重新绑定 |
| 结构 | `readTree` / `createChapter` / `renameChapter` / `moveChapter` / `reorderChapters` / `deleteChapter` / `renumber` / `setStatus` | 全部"先快照再改"；重编号可连续/按卷，改名前自动备份 |
| 正文 | `readChapter` / `saveChapter` / `appendChapter` | `saveChapter` 带 `etag`（size+mtime+sha1）做乐观并发；2 MiB 上限，超出 `413` 不截断 |
| 资料 | `listLore` / `searchLore` / `saveLore` / `deleteLore` / `renderLoreIndex` | `searchLore` 优先走宿主文件搜索（书目录内），索引按分组渲染 |
| 上下文 | `buildWritingContext` / `readStateDoc` / `appendStateDoc` | 组装 §12.4；`appendStateDoc` 只允许追加到 `progress.md`/`character-states.md` 的约定段落 |
| 版本 | `snapshot` / `listSnapshots` / `diffSnapshot` / `restoreSnapshot` | 实现见 §8.3 |
| 导出/导入 | `exportBook` / `importPreview` / `importCommit` | 导出支持整书 / 按卷 / 按章区间 |

**并发与一致性**

- 正文写入以文件为粒度做"读—校验 etag—写"（服务内串行化同一路径），不匹配返回 `409 conflict` + 当前内容摘要。
- 结构操作（移动/重命名/重编号）是"多文件操作"，一次失败即回滚到操作前快照（按章副本成本低）。
- 快照先于任何破坏性写入；快照失败则整个操作失败（宁可挡住）。

### 8.2 `src/host/`（DSH 适配，唯一允许出现宿主 `ctx.*` 的目录）

| 文件 | 职责 |
|---|---|
| `index.ts` | `export function apply(ctx, config)`；`export const inject = ['connection']` + `ctx.get()` 探测可选能力（`storageDomain`、`tools`、`sessionController`、`workspaceRegistry`…），缺失时降级而非抛错。M1 的 14 个路由也写在这里，等 M2 端点增多再拆 `routes.ts` |
| `domain.ts` | `defineDomain` 声明 + 打开 + 索引重建（§9） |
| `repo.ts` | `BookRepo` 的文件实现。**偏差**：`ctx.fs` 没有 `mkdir`，所以直接用 `node:fs/promises`；书库根固定在本机磁盘，`ctx.fs` 的沙箱语义对"用户自己的文稿目录"没有增益 |
| `routes.ts` | `ctx.connection.fetch.register` 的 `/api/motai/*` 路由，把 `Request` 转成服务调用 |
| `tools.ts` | `defineTool` 注册 `motai_*`，带 `when` 谓词与 `output.render` |
| `agent.ts` | `AgentBridge`：`sessionController.prompt`、会话解析、`agent/turn-stopping` 上挂钩子做按轮快照 |
| `snapshot.ts` | git 优先、副本兜底的版本实现 |
| `context.ts` | `buildWritingContext` 的宿主侧取材（文件读取 + 预算） |
| `preset.ts` | 预设与技能目录的装配（或直接写进 patch，见 §12.1） |

**M0/M1 实测的两处平台约束（已回写设计）**

1. **`Config` 不能导出**：`export const Config` 需要 `schemastery`，而从 profile 里以链接方式安装的手写 bundle
   **无法解析** `schemastery` / `@deepseek-ai/dsh-storage-domain`（它们只对 DSH 自身的包可见）。因此 M1 不导出
   `Config`，配置项改为环境变量（`MOTAI_LIBRARY`）+ `.motai/state.json`；等需要可视化设置页时，再在 `settings.section`
   里用插件自己的表单读写同一份状态，而不是依赖宿主 Config 面板。
2. **`domain.ts` 推迟**：同一原因，`defineDomain` 在本形态下不可用（见 §9.1 的偏差说明），索引退化为"扫描书库根"。
   这是 M1 的临时实现，不是最终设计。

### 8.3 版本实现

```ts
// 优先：书目录是 git 仓库（createBook 时 git init）
snapshot(reason) → git add -A && git commit -m "<reason>" → { ref, files }
restore(ref)    → 先 snapshot('before-restore') → git checkout <ref> -- .
diff(a, b)      → git diff --numstat / git show，按文件返回行级 hunk

// 兜底：无 git
snapshot(reason) → 只复制有变更的章节到 .motai/snapshots/<ts>/{reason}.json
restore(ts)      → 反向复制（同样先自动快照）
diff = 行比对（章节小，成本可接受）
```

**M2 落地**：`src/host/git.ts` 实现 git 路径（`init` / `add -A` / `commit` / `log` / `checkout -- .`），
每次提交都用 `-c user.name=MoTai -c user.email=motai@local` 传入身份，不依赖用户的全局 git 配置；
没有 git 的机器只是没有历史，编辑与写作不受影响。提交时机有两个：
①createBook 后一次（`创建书稿`）②`agent/turn-stopping` 监听器里，当该会话 cwd 落在书库某本书内时提交
`第 N 轮（Agent）`——因为 `turn-stopping` 是 serial 事件，监听器失败一律吞掉并只记一行日志，绝不干扰本轮。
恢复语义：先提交 `before-restore <ref>`，再 `checkout <ref> -- .` 并把快照之后新增的文件删掉，最后提交
`restore <ref>`，因此恢复本身也是一次可回滚的历史节点。"副本兜底"路径（无 git）没有实现。
M2 的 `motai/write-proposal` 建议卡片没有做：Agent 每轮直接落盘 + 自动提交，靠"恢复"兜底；
设计判断是"后悔药"比"事前审批"更能拦住损失，卡片推到 M4 与导出/设置一起做。

**为什么不在 DSH 侧再写一套卡片**：宿主的改动卡片已经覆盖"这一轮改了什么"，插件只需要保证"轮"与"版本引用"能对上（在 `agent/turn-stopping` 时提交，并把 `ref` 记进 domain 的 `bookSessions` 记录）。

---

## 9. 持久化与索引（domain 的真实用法）

### 9.1 声明

> **M1 实测偏差（重要）**：`@deepseek-ai/dsh-storage-domain` 与宿主 `storageDomain` 服务对"以链接方式装进 profile 的
> 手写 bundle"**不可达**——`require`/`import` 解析不到该包，`ctx.get('storageDomain')` 在只 `inject: ['connection']`
> 的包里也拿不到可用实例。M1 因此没有 `domain.ts`：`books` 索引改成"扫描书库根目录 + 读 `book.json`"（书量在百级，
> 扫描成本可忽略），`uiState`/`bookSessions` 退化为 `.motai/state.json` 里的一个薄记录（`lastBookId`）。
> 下面的声明保留为**目标形态**：一旦确认本形态下能解析该包（例如把 bundle 改成 workspace 依赖 + 声明 `dsh` 版本约束，
> 或宿主开放 `ctx.get('storageDomain')`），索引与会话映射按本节迁回 domain，正文与快照永远不进 domain 这一点不变。

```ts
// src/host/domain.ts —— 单对象参数；表用小记录，快照/正文不进 domain
const motaiSpec = defineDomain({
  name: 'motai',
  version: 1,
  layout: 'per-record',            // 每条记录一个文档；读是同步内存读
  // invalidRecords 不设：默认 reject，坏记录让 open 失败并报出表+key（权威数据应如此）
  tables: {
    books: domainTable(bookIndexSchema),        // { bookId, dir, workspaceId, title, order, updatedAt }
    bookSessions: domainTable(bookSessionSchema), // { bookId, sessionId, lastTurn, lastRef }
    uiState: domainTable(uiStateSchema),        // { key: 'book:<id>', lastChapterPath, scroll, caret }
  },
  global: { schema: settingsSchema, initial: defaultSettings },
})
```

### 9.2 版本与坏记录策略（按真实语义）

| 事项 | 规则 |
|---|---|
| 升级 | **只有**在"旧版本号同时进 `compatibleVersions`、新字段 optional 或带默认值、且提供一次性重写"三者都做到时才 `version + 1`。否则老记录在 per-record 布局下会读作"不存在"（不报错、不备份） |
| 默认值 | `schema.parse` 的默认值只在内存生效，**不会回写**；需要落盘时由"重建索引"主动 `put` 回去 |
| 坏记录 | 默认 reject（权威索引坏了应当看得见）。只有**派生**表（如缓存）才允许 `backup-and-skip`；global 槽永远 reject，所以 global 只放能重建的设置 |
| 索引重建 | 提供"重建索引"操作：扫描书库根 → 用 `book.json` 重建 `books` 表；domain 损坏时这一操作就是恢复手段 |
| 内存 | domain 每条记录都在内存，所以只放**小记录**（索引/映射/设置）。正文、快照、上下文一律不进 domain |

### 9.3 书 ↔ workspace ↔ 会话

- `books` 记录保存 `dir` 与 `workspaceId`；首开某书时若 `workspaceId` 为空则 `workspaceRegistry.create(dir)` 并回写。
- `bookSessions` 保存该书最近使用的写作会话；`write-request` 用它解析 `sessionId`（客户端也会显式传）。
- 孤儿处理：workspace 被用户删除 → `books` 记录标记 `missing`，面板给"重新绑定目录"；目录被移动 → 同名 `book.json` 的 `id` 用于重新发现（扫描根目录）。
- **M1 实际**：`workspaceId` 不落盘，每次"打开写作会话"都先 `workspaceRegistry.resolveByPath(书目录)`，命中则复用、未命中才
  `create`——workspace 的权威状态在宿主，插件侧再存一份必然会过期；`state.json` 只记 `lastBookId` 用于下次启动定位。

---

## 10. HTTP 契约（`/api/motai/*`）

### 10.1 通道与安全

- 用 `ctx.connection.fetch.register({ path: '/api/motai/…', methods, requestBody, fetch })`：路径必须在 `/api` 下，**只有 owner peer 可达**（其他 peer 403），请求体可 `buffered`/`streaming`。
- **一个 path 只能注册一次**：内部以 path 为键（`this.fetchRoutes.has(route.path)`），第二次注册直接抛
  `connection: exact Fetch route "…" is already registered`。而这条抛出发生在 `apply()` 里，会把**整个插件**打成
  失败态（面板显示「异常」，连健康检查之外的按钮都不响应）。要两个动词，就写**一条**路由：
  `methods: ['GET','POST']`，在 `fetch` 里按 `request.method` 分派——`methods` 本来就是 `ApiVerb[]`。
- 只使用 **GET / HEAD / POST**；不用 `PATCH`/`PUT`/`DELETE`（受闸门通道不支持）。操作语义靠路径表达（`/chapter/save`、`/chapter/delete`）。
- **自限流与自限体**：不依赖宿主默认值 —— 插件自己限：单请求 ≤ 4 MiB、章节正文 ≤ 2 MiB，超出直接 `413`。（`connection.fetch` 路由的 body 上限行为在 S3 里实测确认，结论回填附录 C。）
- 若 M0 证明需要 SSE，则用 `ctx.webServer.register` 单独挂一个 `/motai/stream`（必须自行 `connection.admit`，并显式 `close()` 配对 `closeAllConnections()`）。

### 10.2 端点

> **M2 已实现（18 条）**：M1 的 14 条（`GET /health`、`/state`、`/book/tree`、`/chapter`；`POST /book/open`、
> `/book/create`、`/book/update`、`/book/delete`、`/chapter/create`、`/chapter/save`、`/chapter/rename`、
> `/chapter/delete`、`/chapter/status`、`/session/open`）加上 M2 的 `POST /write-request`、
> `GET /version/list`、`POST /version/create`、`POST /version/restore`。其余端点是 M2/M3 的目标，路由表按里程碑增量扩展；`npm run smoke` 会断言注册的路径集合与上表一致，
> 少一条或多一条都失败（防止文档与实现漂移）。`/health` 额外返回 `capabilities`（逐个 `ctx.get()` 探测）与 `spikes` 状态，
> 面板自检卡片就是它的可视化。

| 方法 | 路径 | 用途 |
|---|---|---|
| GET | `/api/motai/state` | 书架 + 上次打开的书 + 设置（首屏一次请求） |
| POST | `/api/motai/book/create` · `/book/update` · `/book/delete` · `/book/relink` | 书增改删 |
| GET | `/api/motai/book/tree?bookId=` | 卷/章树（不含正文，轻量；带字数与状态） |
| GET | `/api/motai/book/cover-draft?bookId=` | 取回 Agent 画好的封面草稿（`.motai/covers/` 里最新一张，客户端轮询） |
| POST | `/api/motai/chapter/create` · `/rename` · `/move` · `/reorder` · `/delete` · `/renumber` · `/status` | 结构操作（先快照） |
| POST | `/api/motai/chapter/save` | 保存正文（`etag` 乐观锁） |
| POST | `/api/motai/lore/list` · `/search` · `/save` · `/delete` · `/reindex` | 资料 |
| POST | `/api/motai/snapshot/create` · `/list` · `/diff` · `/restore` | 版本（`diff` 也可 GET with query） |
| POST | `/api/motai/export` | 导出 Markdown/TXT，支持整书/卷/章区间；返回文件流或 `{ path }` |
| POST | `/api/motai/import/preview` · `/import/commit` | 导入 |
| POST | `/api/motai/settings/save` | 保存书库级设置（夹取非法区间，含默认模型） |
| GET · POST | `/api/motai/models` | **一条路由两个动词**：GET 取可选模型（分组 + 默认 + 本册，`bookId` 可选）；POST 把这本书钉到某个模型（`pin:false` 解除，只写 `book.json`） |
| POST | `/api/motai/write-request` | 触发写作（§12.5） |
| POST | `/api/motai/index/rebuild` | 重建 domain 索引 |
| POST | `/api/motai/session/open` | 确保该书 workspace/session 存在并返回 `workspaceId`/`sessionId` |

### 10.3 响应与错误码

统一 `{ ok: true, data }` / `{ ok: false, code, message, details? }`；`code` 为稳定机器码：`not_found` / `conflict` / `invalid_argument` / `limit_exceeded` / `unavailable` / `internal`。

- `conflict` 必须带当前 `etag` 与内容摘要，客户端据此提示"重新加载 / 用我的覆盖"（覆盖前自动快照）。
- 面向用户的文案只由客户端按 `code` 本地化；`message` 只进日志与诊断面板。

---

## 11. 客户端层

### 11.1 产物格式与构建

客户端半是**经典脚本**，注册 lazy **CJS factory**；factory 返回 Cordis 插件导出：

```js
window.__ModuleLoader__.load({
  id: 'dsh-motai',
  factory(require) {
    var module = { exports: {} };
    // …打包后的模块体（含 CSS 注入，见下）…
    return module.exports;   // { apply(ctx), inject?, Config? }
  },
});
```

构建（esbuild 只能用来产出模块体，外层包裹要自己补）：

```sh
esbuild src/client/index.tsx \
  --bundle --format=cjs --platform=browser --target=es2020 \
  --external:react --external:react/jsx-runtime \
  --banner:js="window.__ModuleLoader__.load({id:'dsh-motai',factory:require=>{var module={exports:{}};" \
  --footer:js="return module.exports}});" \
  --outfile=client.js
```

- React 只能从冻结平台表取：`require('react')` / `require('react/jsx-runtime')`；**不得**再装/再打一份 React，也不要把它写进 `dsh.client.external`（它属于基线）。
- 第三方依赖（CodeMirror、markdown-it、diff）全部内联；无 code-splitting。
- CSS 由 JS 注入带 `data-plugin-css` 守卫的 `<style>`（重复物化幂等），这样宿主卸载时会回收；也可以 `<style>` 走 React 元素。
- `dsh.client = { platform: 'web', inject: ['@deepseek-ai/dsh-client-locale', '@deepseek-ai/dsh-client-ui-layout', '@deepseek-ai/dsh-client-ui-sidebar'] }`（`inject` 只排序，不是服务注入）。

### 11.2 注册点

| slot | 形态 | 注册 | 收到的 props |
|---|---|---|---|
| `sidebar.panellist` | root list，`replaceRisk: none` | `id: 'motai'`、`order: -10`（排在 Plugins(0)/自动化(10) 与整个会话区之前）、`label: () => t('motai.title')` | 图标组件**只**是字形：`{ size, active }`；`size` 宽栏 16、折叠栏 18。按钮、标签、tooltip、`aria-label`、选中底色都是宿主负责的，**不要重造整行** |
| `main` | keyed root | 只注册 `key: 'motai'`（已占：`conversation`/`plugins`/`schedules`） | 无 owner props；标准 props 里有 `useWorkspaces`、`useWorkspaceAccess`、`useSessions` 等，但**没有 `sessionId`** —— 非 `conversation` key 不绑会话，正是全局平台要的 |
| `settings.section` | root list | `id: 'motai'`、`order`、`label`；如需自定义图标，**另外**注册 `settings.section.icon`，其 `id` 必须与 section **完全一致** | `{ close }` |

- 点击侧栏行由宿主自动 `selectPanel('motai')`；只有**程序化导航**要自己调 `ctx.layout.selectPanel(...)`（回会话面板 = `selectPanel(null)`）。
- 注册必须走 `ctx.slots.inject(ownerKey, () => ctx.slots.register(...))`，靠 owner 声明坍缩自动回收。
- 不注册 `root`、`sidebar`、`main.conversation` 等 `shadows-shipped-ui` 的宿主结构。

### 11.3 读写通道

| 用途 | 通道 |
|---|---|
| 树/正文/搜索/字数 | `ctx.remote.workspaceFiles.{list, read, search}`（scope 来自标准 props `useWorkspaceAccess`） |
| 变更推送 | `ctx.remote.workspaceFiles.changes(scope, path)` 流；M0 若拿不到则以 1.5s 轮询 `etag` 兜底 |
| 保存/结构/版本/导入导出 | `POST /api/motai/*`（§10） |
| 打开/切到写作会话 | `ctx.uiWorkspace.openWorkspace(workspaceId)` / `ctx.layout.selectPanel(null)` |

**首次打开面板**时：`GET /api/motai/state` → 渲染书架；选书 → `POST /session/open` 拿 `workspaceId`/`sessionId` → 读树。

### 11.4 视图

> **M3 落地（布局提案 v1）**：面板重新分层——顶栏只放全局动作（回到会话、健康状态），章节级操作在章节行
> hover 的 `⋯` 里，写作动作在编辑器底部的 composer（带 `⌘J`/`⌘S`），右栏 300px（收起成 40px 书签条）
> 装「资料 / 大纲 / 进度 / 角色 / 版本」。书架改成整卡可点 + 悬停 `⋯`（重命名/删除），新建书是网格里的
> 虚线卡。资料条目直接显示 `name|brief|full` 显示级别，与 §12.4 的注入预算对应。
>
> **M3 收尾**：章节 `⋯` 里补了上移/下移（`reorderChapter` 交换邻里并自动重排章号）、换卷；树底部可新建卷
> （卷 id 走 `sanitizeVolume`，只接受 `vol-02` 这类 ascii id）；导出改成菜单：整书 / 本卷 / 本章；
> 资料条目可指定分组（已有分组做 datalist，也能直接输入新分组）。细纲（按章的 beat 表）留到 M4。
>
> **M5 改写建议卡片**：读了 `@deepseek-ai/dsh-action-cards` 的实现后确认可行——它的 `register(kind)` 只用
> `kind.details.safeParse()` 与 `error.issues`，不需要真 zod（bundle 也解析不到那个包），所以 `src/host/proposal.ts`
> 自带一个实现 `safeParse` 的校验器并 `as never` 转成宿主类型（偏差记录：无 zod 依赖）。卡片由 `propose_action`
> 创建，而该工具只在「Agent 在同一轮加载过 kind.skill」时才对它声明——所以随包发了 `skills/motai-proposal/SKILL.md`
> （技能名即 `kind.skill`），并在写作协议与写请求提示里要求"整章重写先加载技能再出卡片"。`apply` 动词标 `writes: true`
> （只读沙箱会拒），`reconcile` 在应用前比对 `details.etag`，章节在此期间被改过就拒绝；应用成功后 `record` 一条
> `phase: applied` 的决策，下一次模型请求会收到这张卡的状态回执。`actionCards` 是可选服务：拿不到就整段跳过，
> 插件其余功能不受影响。
>
> **M5 卡片补正（0.18.1）**：卡片是**两半**的。Host 的 `register(kind)` 只声明「这张卡叫什么、`details` 怎么校验、
> 有哪些动词、点下去做什么」，它**画不出按钮**；按钮由 Client 侧给同一个 `action` 注册的 body 画，共享卡片框
> 对没有 body 的 action 只渲染一个「放弃」。所以 0.18.0 里那张 `motai/write-proposal` 卡有标题、有意图、有「放弃」，
> 却没有「应用」——缺的是 Client body，不是 verbs 配错（verb 只有 `{global?, writes?}`，本来就没有文案字段）。
> 修法：`src/client/card.tsx` 用 `ctx.inject(['actionCards'], …)` 拿到共享 body registry（`dsh-client-ui-action-cards`
> 以 `actionCards` 这个名字 `provide` 出来），`register({action: 'motai/write-proposal', locale: 'motai', Body})`；
> body 只吃框给的 `summary` / `Folded` / `act` / `t`，自绘「正文预览 + 应用 / 放弃」，并按 `decision.phase` 显示
> 「已应用（本章 N 字）/ 已放弃 / 已被新建议替换」。两点刻意的选择：① 走 `ctx.inject` 而不是 bundle 的硬 `inject`
> 列表——没装 action-cards 的 profile 里面板照常能用，只是没有卡片；② 不 `require` 任何 `@deepseek-ai/*`，按钮用
> 面板自己的 `styles.ts` + `.motai-root` token 层重画，所以卡片和面板是同一套纸墨，不依赖宿主的 primitives 版本。
>
> **M5 收尾（0.19.0）：投递回执 + 面板记忆**。composer 的四个动作原来是「投递成功后 `uiWorkspace.openSession()`
> + `layout.selectPanel(null)`」——面板被卸载，用户回到会话，再进墨台就落在书架、还要自己找章。两处修：
> ① **投递不再跳页**（投递本来就是 Host 侧的 `sessionController.prompt(mode:'queue')`，客户端那次跳转纯属多余）：面板留在原处，
> composer 上方出回执条，只有点「去看会话」才 `selectPanel(null)`；同时起一个 4 秒的轮询
> ——`/session/receipt` 读 `ctx.sessions.get(id).deriveMessages()` 的最后一条 assistant 文本（审稿这类不改文件的结果就地可见，
> 文本上限 24 KiB，超出标 `truncated`），`/chapter` 的 `etag` 变了就把正文同步进编辑器（有未保存编辑时让位给既有的冲突条）。
> ② **面板记忆**（`src/client/memo.ts`）：`{screen, bookId, chapterId, railTab, preview}` 存在 React 之外并镜像进
> `localStorage`（`motai.memory.v1`），面板挂载时按它选屏——换书才丢章，同一本书重进仍回原章；记忆只是"建议"，
> Project 仍用真实目录树校正（章没了就退回第一章），不会把面板锁死在一个不存在的章节上。
>
> **M5 收尾（0.20.0）：选区改写评审**。原来的「改写选区」让 Agent 直接改文件，改完才知道改了啥——想比较只能看
> git diff，想反悔只能恢复版本。现在把决策提前：`mode: 'rewrite'` 的提示改成**只要片段、不许动文件**
> （`<<<改写` / `>>>` 两行标记包住改写后的文字），面板从 `/session/receipt` 读回来解析（`src/core/rewrite.ts`
> 的 `parseRewriteAnswer`；标记缺失时退化成 fenced block，仍找不到就提示重试而不是猜），在**正文上方**渲染
> `src/client/rewrite.tsx`：左「改写前」降一级墨色、删掉的字加删除线；右「改写后」正常墨色、新增的字用朱砂底
> （`--mt-sel`）标出，两份文本都出自 `src/core/textdiff.ts` 的字级 LCS（相同前缀不会被标红；超过 40 万格退化成
> 整段替换），标题行给「n 字 → m 字 · 保留百分比」。采纳 = 用当前 `etag` 写回 + `采纳改写：…` 快照
> （`replaceSelection` 优先用编辑器给的光标偏移，偏移失效再退回全文首次匹配，仍找不到就拒绝而不是猜着改）；
> 不采纳 = 什么都不写，所以不需要回滚，版本历史里也不会留半成品。`⌘↩` 采纳、`Esc` 不采纳；面板窄于 1000px 时
> 两栏变上下排。编辑器回调因此从「只报选中文字」升级为「文字 + from/to」：同一句话在一章里可能出现两次，
> 只有文字会把改写插到别处。
>
> **M5 收尾（0.20.0）：书架首屏 + 书籍封面**。书架不再是「一排同款卡片」：`MotaiService.scanShelf()` 一次扫描
> 就给出 `recent`（按章 mtime 排的全书库最近改动，数据本来就躺在 `stats.json` 里，没有新增记账）与 `activity`
> （近 7 个自然日的动过的章节数，本地时区而不是 UTC，否则「今天」会对不上钟）；首屏因此能画「继续阅读」卡、
> 「最近改动」列表和 7 日柱状。封面走 `src/client/cover.ts`：上传时在浏览器里缩到 480×640 JPEG（`book.json`
> 上限 220 KB，手机原图 4 MB 必须先缩）；没有图就按书名生成确定性的 SVG（同一书名永远同一张，约 2 KB，不必存）。
> 新建书与编辑书籍合并成 `src/client/views/book-editor.tsx` 一个表单（封面 / 书名 / 作者 / 标签 / 简介），
> 数据都落在 `book.json`。弹层统一用 `src/client/dismiss.ts` 的 `useDismissOnOutside`（点外部关闭，之前只有 Esc
> 能关，误点就卡住）；`styles.ts` 的按钮补 `white-space: nowrap` + `flex: 0 0 auto`，否则窄工具条会把「预览」
> 挤成两行、溢出色块。
>
> **M5 收尾（0.22.0）：模型选择**。原先 AI 调用没有可选项——`agentDefaultModel` 是宿主的全局默认，多本书共用一个值。
> 现在按书存（`book.json.model`），默认只做种子；两条新路由 + 一个客户端胶囊（`src/client/model.tsx`），
> 菜单用 portal 挂到 `<body>`（composer 有 `overflow:auto`，绝对定位的弹层会被裁掉），并带上 `.motai-root`
> 才能取到 `--mt-*` token。

> **0.23.1：把「能上线」变成「可验收」**。① **设置页没有保存反馈**：`onSaved` 把刚写回的 settings 作为新
> prop 传下来，而同步表单的 effect 顺手 `setSaved(false)`，于是「已保存」在同一帧里出现又消失；改为只在
> 用户改字段时清标记。② **客户端产物减半**：`scripts/build.mjs` 的客户端构建加 `minify: true`，1,427,862 →
> 766,109 字节（gzip 257 KB），功能和源码不动。③ **UI 层第一次有断言**：`scripts/ui-smoke/` 在无头 Chrome 里
> 用真组件 + `design-shots/api-stub.ts` 假传输点 7 个流程（书架/菜单点空白关闭、续写/审稿/拟细纲投递与回执、
> 改写卡片与采纳落盘、设置往返、暂停的 AI 封面置灰、首启、接回旧目录），45 条断言，`npm run ui-smoke`；
> 断言结果以 base64 JSON 写进 `#ui-result`，由 `--dump-dom` 读回。真模型那段仍要人跑，清单在
> `docs/ACCEPTANCE.md`。④ **规模实测**：`scripts/bench-library.mjs`，1000 章冷启动 `state()` 84–94 ms / 热 14–15 ms，
> 5000 章冷约 360 ms——之前「没测过 1000 章」的风险解除。

> **M5 收尾（0.23.0）：可以给别人装的一版**。三件事：① **`readMeta` 只挑字段，把 `tags`/`cover` 落在外面**——
> 全服务 18 处 `writeMeta({...meta})` 都用它刷时间戳，于是封面和标签在写好后的第一次保存就被删掉（截图里的假数据
> 掩盖了这件事，而 443 条断言里没有一条做往返）。现在两个字段都读回，smoke 加「建书 → 改章节 → 改名 → 逐项检查」
> 的往返用例；`readCoverField` 用不抛的宽松解析，坏字段只当「没有封面」，不会让整本书读不出来。② **读不出来的书目录
> 不再静默消失**：`scanShelf` 把「缺 book.json / 坏 book.json / id 与目录不一致 / 是另一本书的副本」四类送进
> `state.broken`，书架顶部一条警示 + 「接回书架」（`adoptBook`，路由 `/book/adopt`）——只重写 `book.json` 让 id
> 等于目录名，正文/细纲/资料/封面原样；改名的书把 `.motai/state.json` 里的会话绑定一起搬到新 id。书库根是用户
> 自己的目录，所以「看起来不像书」的目录（没有 book.json、没有章节）不报，免得把随手放的备份也列成坏书。
> ③ **发布元数据**：包名 `dsh-motai`、MIT、`engines.dsh`、`CHANGELOG.md`，README 补「v1 明确不做」清单。
>
> **M5 收尾（0.21.0）：AI 封面**。封面多出第三个来源：写作 Agent。限制很具体——它没法把图片塞回聊天答案，
> 所以只能**写成文件**：`WriteMode` 增 `'cover'`，提示不注入章节/细纲（`buildWritePrompt` 一开始就分叉到
> `buildCoverPrompt`），只给它书名、作者、标签、简介和一份硬性契约（480×640 的 viewBox、只许哪些元素、禁
> `<image>`/外链字体、书名必须是 ≥36px 的真实 `<text>`、底色只能从六组里挑——这六组从 `src/core/palette.ts`
> 来，和客户端生成封面共用，免得 AI 版和本地版的配色各走一路），落点固定为 `.motai/covers/cover.svg`（建书时
> 就把目录建好，省得它自己找地方）。
> 客户端不等待那次 `/write-request`（它只代表提示已入队），而是每 1.5 秒问 `/book/cover-draft`，拿
> `updatedAt` 与按下按钮的时刻比对，只认**自己这次之后**写出的文件——否则会把上一次的旧图当新图换上去；
> 两分钟没等到就停下并写明原因，留一个「取回 AI 封面」补一次。取回后 SVG 原样保留（几 KB、缩放不糊），
> 位图走 `uploadedCover` 同一条 canvas 管线压到 480×640 JPEG 再采纳；只有点「保存」才写进 `book.json`，
> 所以试错不留痕。顺带修掉一个既有缺陷：编辑书名时会按「封面是 SVG」自动重画，而 AI 封面也是 SVG，
> 会被静默覆盖——现在按来源（自动生成 / 固定）区分。
> 服务端 `readCoverDraft` 按 mtime 倒序试读，坏文件（`.svg` 里其实不是 SVG）跳过而不是报「没有草稿」。
>
> **M5 三件收尾**：① EPUB **内嵌图片**——`BookRepo` 增 `readBytes`，导出前按「章节目录 + 相对路径」收集图片
> （拒绝越界路径与远程 URL，单张 ≤8 MB / 整本 ≤64 MB / ≤200 张），ZIP 里加 `OEBPS/images/img-NNNN.<ext>`、
> manifest 补 `item`、正文 `![](x)` 重写成 `<img>`，独立成块的图片包 `<div class="figure">`；打包不了的写进
> `ExportResult.warnings`。② **资料批量导入**——`src/core/lore-import.ts` 纯函数解析 CSV（含引号/双引号转义/
> 分号或制表符分隔）与 JSON（数组 / `{entries}` / 单对象），中英文表头都认；`importLore` 逐行校验并复用
> `saveLore`，默认跳过同名、可 `overwrite`，坏行进 `failed` 不中断整批；路由 `/lore/import`，工具 `motai_lore`
> 增 `import` 动作。③ **细纲总览**——`beatsOverview` 一次返回每章的细纲字数与首行摘要，右栏新标签「细纲总览」
> 可搜索、点行跳章。
>
> **M5 EPUB 导出**：`src/core/epub.ts` 自己写 ZIP（stored/不压缩、CRC32、本地头 + 中央目录 + EOCD），
> 因为 Host 半是无依赖 ESM，不能引 zip 库；产物是标准 EPUB 2：`mimetype`（必须第一项且不压缩）→
> `META-INF/container.xml` → `OEBPS/{content.opf,toc.ncx,style.css,chNNNN.xhtml}`。Markdown 只做段落/标题/
> 粗斜体/行内代码/列表的 XHTML 转换，不做图片与表格。`ExportResult` 增 `encoding: 'text' | 'base64'`，
> EPUB 以 base64 走同一条 JSON 通道，客户端解码成 Blob 下载。
>
> **M5 结构收尾**：卷的**显示名**与目录名解耦——`book.json` 增 `volumeTitles: { "vol-01": "第一卷 风起" }`，
> 目录保持 ascii 主键，导出标题用显示名（`01 · 风起`；没有显示名则 `第01卷`）。新增
> `POST /volume/rename`、`POST /volume/delete`（非空卷必须给 `mergeInto`，否则 `conflict`——删卷绝不静默丢稿）、
> `POST /chapter/place`（`index` 按"取出该章之后目标卷里的位置"计，跨卷时先搬文件再两阶段重排，并带上细纲与字数
> 侧车）。客户端：章节行 `draggable`，拖到行上下半区插入前后、拖到卷标题落到卷末，卷标题 `⋯` 提供改名/并入上一卷/删空卷；
> `motai_structure` 增 `place` 动作（`chapter` + `volume` + `index`）。
>
> **M4 UX 收尾**：新增 `src/client/focus.ts`（`useFocusTrap`：进入即聚焦、Tab 循环、Esc 关闭、退出还原焦点）
> 与 `src/client/styles.ts`（`button`/`primary`/`linkButton`/`input`/`select`/`textarea`/`hint`/`metaText`/
> `dialogOverlay`/`dialogCard` 等 17 个共享 token），六个视图里漂移的样式常量（28 vs 30px 高、12 vs 12.5 字号）
> 收敛到一处；导入弹窗与 `PromptDialog` 改用同一套陷阱与卡片样式。右栏四个标签（资料 / 大纲·细纲 / 版本 /
> 进度·角色文档）各自持有 `loadError`，失败时渲染原因 + 重试，不再只靠全局错误条或停在"读取中"。
> 章节树抽屉与右栏抽屉互斥（同时只能有一个持有焦点陷阱）。
>
> **M4 UX 修正（评审清单）**：`window.prompt` 在 Electron 渲染进程不存在，改名章节 / 换卷 / 新建卷 / 改书名
> 原本会静默失效 —— 换成面板内的 `PromptDialog`（Enter 确认、Esc 取消、自动聚焦、Tab 在弹窗内循环）。
> 同时修：`⋯` 触发器改成真 `<button>`（可聚焦、带 `aria-expanded`）、切菜单时清掉"删除已武装"状态、
> 行菜单/导出菜单/Esc 统一关闭、`⌘J` 在输入框内或预览态不再触发（否则会清空 composer 并关面板）、
> 收缩条底部按钮改为真正的"展开右栏"并高亮当前标签、没有章节时的空态换成带「新建章节」的引导、
> 树加载失败显示重试、composer 撑满窄面板并加 `:focus-within` 描边、导入弹窗补 `role="dialog"`/
> `aria-modal`/Esc/自动聚焦、错误色改用 `--dsw-alias-state-error`、`人物`/`手动快照`/`导入书稿`/"删除条目"
> 等可见文案入 i18n（en 不再漏中文）。
>
> **M4 窄屏与详情页**：项目视图自己监听面板宽度（`matchMedia`）：< 900px 时卷/章树改为左侧抽屉
> （章条 `☰` 打开，选章自动收起），< 1080px 时右栏改为右侧覆盖抽屉（原来 300px 会挤掉正文）；书架顶栏、
> 面板顶栏与设置页的表单在窄宽下换行/堆叠。插件详情页补了真正的 `docs/DETAIL.zh.md` / `DETAIL.md`
> （功能、三步上手、数据布局、边界），`locale/*.json` 的描述与当前版本对齐（原来还写着"骨架版本"）。
>
> **M4 设置**：顶栏「⚙ 设置」把四个真能影响行为的旋钮做出来：自动保存间隔（200–5000ms，
> 编辑器的防抖用它）、资料索引注入预算（4–64 KiB，写请求的 `loreIndex` 用它）、导出默认格式（`.md`/`.txt`，
> txt 只去掉标题井号与强调符号）、「Agent 每轮自动快照」开关（关掉后 `agent/turn-stopping` 不再提交）。
> 值由核心的 `normalizeSettings` 夹取并在保存后回显，非法输入不会写坏状态文件。设置的持久化放在
> `.motai/state.json`（书库级，所有书共用）：本 bundle 没有 `Config` 导出，profile 级 schema 用不上。
>
> **M4 细纲**：细纲改成"路径与章节镜像"（`setting/beats/<卷>/<章文件名>.md`）而不是章节组编号文件——这样
> 章改名/换卷/重排章号时由服务把镜像一起搬（`moveBeats`，两阶段重命名用临时名也兼容），取用只需一次路径推导。
> 右栏「大纲」标签下加了「本章细纲」编辑区，composer 加了「拟细纲」（`mode: beats`：只写 beat 不许动正文），
> 续写提示里带上有细纲时的 beat 正文（≤ 4000 字）。`motai_structure` 的 tree 每章多一个 `beats` 布尔。
>
> **M4 导入**：书架顶栏加了「↥ 导入」，弹窗是"选文件 → 预览 → 提交"三步：拖入或点选文件后先看编码、
> 章数/卷数/字数与前 12 章表格，换分章规则或关掉「按第X卷分卷」会重新请求预览（服务端同一个 `splitManuscript`），
> 书名默认取文件名可改，确认后落盘并打开新书。

> **M1 已实现**：书架（列表 / 新建 / 打开 / 两步删除）与项目（卷章树 + 工具栏 + CodeMirror 编辑 / Markdown 预览 + 保存状态）。
> 资料、版本、设置三个视图在 M2–M4 落地；M1 不预留空壳入口，避免"点进去是空白页"。

| 视图 | 内容 | 关键交互 |
|---|---|---|
| 书架 | 书卡网格（封面/字数/最近打开）、新建、导入、重命名、删除、重新绑定 | 单击进项目；删除需输入书名确认（先快照）；导入弹窗里先预览分章 |
| 项目 | 左：卷/章树（折叠、拖拽、右键：重命名/新建/删除/标记状态）；中：CodeMirror；右：预览或资料 | 自动保存 800ms、`⌘S` 立即保存、字数与保存状态、章内查找、切章记忆滚动 |
| 资料 | 分组列表 + 详情编辑（类型/名称/别名/关键词/正文）；显示级别下拉 | 选中正文片段 → "存为资料"（带来源章与行号） |
| 版本 | 快照列表（原因：手动/删除前/Agent 写入前/恢复前）、每快照改动文件、行级 diff | 恢复前提示并自动再快照；"回滚本轮"入口 |
| 设置 | 自动保存间隔、上下文预算、导出默认格式、每轮自动快照开关、书库根目录（只读） | 立即生效，存 `<库根>/.motai/state.json`（本 bundle 没有 `Config` 导出，见 §8.2 的偏差记录） |

### 11.5 编辑与保存

- CodeMirror 6：Markdown 高亮、软换行、行号可关、撤销栈原生、`⌘S`；中文按字符、英文按词算字数。
- 自动保存：输入停顿 800ms → `POST /chapter/save`（带 `etag`）；**片刻组合期（`compositionstart`…`compositionend`）绝不保存**；失败按 2s/5s/10s 退避三次后停在"未保存"并给重试按钮，不静默丢弃。
- 冲突：`409` → **不弹模态框**（会毁掉输入缓冲），在编辑器顶部出内联条：「内容已在别处更改 → 重新加载 / 用我的覆盖（先快照）」。
- 切章/切书先 flush；面板内导航用状态机（无 hash 路由）；离开页面前用 `beforeunload` 兜底，但**不能依赖它**（SPA 内切面板不触发）。
- Agent 改稿：`changes` 流到达 → 若当前无未保存内容且光标不在改动区，直接热替换并**按行锚点恢复选区与滚动**；否则提示"本章已被更新，点击合并"。

### 11.6 外观、i18n、无障碍

- 只用自己那层 `--mt-*` token（`src/client/theme.ts`，浅/深两套值；不再引用 `--dsw-alias-*`）；暗色由宿主 `body[data-ds-dark-theme]` 切换，插件不做覆盖；字面色只用于图标/封面等 artwork。
- **选中文字**：底色统一走 `--mt-sel`，**只留一层颜**。这里原本有两层在画：CodeMirror 自绘的选中层（`.cm-selectionBackground`）取它 base theme
  的颜色，而编辑器从未声明 dark，于是深色界面里画出来的是浅色 `#d7d4f0` 淡紫；浏览器原生 `::selection` 在深色下又用系统 `highlight` 色。
  两层叠加的结果是米色正文几乎看不见，还出现深浅两条边（0.21.0 修的就是这个）。做法：`theme.ts` 里用 `!important` 把原生那层钉到 `--mt-sel`，
  并把自绘层置为 `transparent` —— 一层底色、一种颜色，也不依赖 CodeMirror 内部什么时候重绘。选中文字色同时强制为 `--mt-text`，
  否则朱砂色的章节标题落在朱砂底上一样读不清。
- **文案不入 `locale/*.json`**：那两个文件只放 `meta.title` / `meta.description`（可选 `meta.detail`）。UI 文案走 `ctx.locale.register('motai', { zh, en })` + `bind('motai')`，`zh` 与 `en` 都是必需基线；单语展示（无双语切换）。
- 焦点环、`role`/`aria-label`、Esc 关弹层、树与列表键盘可达；窄屏（<900px）切"树 → 正文"两级抽屉。

---

## 12. Agent 集成

### 12.1 预设与技能

> **M2 落地**：预设已写进 `cordis.patch.yml`（`preset-motai-writer`），id 是 `motai-writer`，显示名「墨台写作」，
> order 20。插件清单在下面的设计稿基础上按本机实际包名补齐了 `tool-todo`/`tool-ask-user`/`subagent`/压缩组，
> 并把 `dsh-motai/preset` 作为最后一个插件行挂进去——预设插件的作用域是"只对这个预设的会话生效"，
> 工具与提示段都注册在那里，Host 半只留 HTTP 路由。技能目录通过 `skill-filesystem` 的 `customSkillDirs`
> 用 `!!js` 从 `baseUrl` 反解本 bundle 目录（与 `standard.patch.yml` 同一手法）。

**预设**（bundle 的 patch 里插一行；插件清单以 `standard.patch.yml` 为准，M0 对照）：

```yaml
- insert:
    - id: preset-motai-writer
      name: '@deepseek-ai/dsh-agent-preset'
      config:
        id: motai-writer
        name: 墨台写作
        description: 在一本书的目录里工作：读大纲与状态、续写正文、按轮提交
        order: 20
        plugins:
          - '@deepseek-ai/dsh-tool-fs'
          - '@deepseek-ai/dsh-tool-fs-search'
          - '@deepseek-ai/dsh-tool-bash'
          - '@deepseek-ai/dsh-tool-skill'
          - '@deepseek-ai/dsh-tool-subagent'
          - '@deepseek-ai/dsh-workflow'
          - '@deepseek-ai/dsh-present'
          - '@deepseek-ai/dsh-plan-mode'
          - '@deepseek-ai/dsh-ask-user'
          - name: '@deepseek-ai/dsh-skill-filesystem'
            config: { customSkillDirs: ['<bundle>/skills'] }
```

- 人格/约定用 `ctx.systemPrompt.section()` 追加（M0 验证"能否按会话条件生效"）；不能的话退化为**会话首次创建时一次 `agent.inject()`**（有日志、只花一次缓存代价）。
- **不写白名单**：`motai_*` 工具靠注册期 `when` 定向（§12.2），文件工具靠 cwd 沙箱限域。

**技能（两个，不是三个）**：

| 技能 | 内容 |
|---|---|
| `motai-craft` | 方法论：场景、节奏、对白、去 AI 味、避免总结腔 |
| `motai-workflow` | 流水线：①读 `outline.md`/`progress.md`/`character-states.md`/`lore/index.md` → ②写本章（必要时先写细纲）→ ③用 `subagent` 起"严格审稿"（返回问题清单 + 证据行）→ ④只修被指出的问题 → ⑤回写 `progress.md` 与 `character-states.md`（只追加）→ ⑥给出本章摘要与下一章钩子。明确失败处理与"不要整章重写" |

### 12.2 工具（5 个）

| 工具 | 参数 | 语义 |
|---|---|---|
| `motai_book` | `action: list\|read\|update` | 书架与书信息 |
| `motai_structure` | `action: tree\|create\|rename\|move\|reorder\|renumber\|status`，`bookId`，`volume?`，`chapter?` | 结构操作（先快照；正文字段不放这里） |
| `motai_lore` | `action: list\|search\|read\|write\|delete` | 资料条目与索引重建 |
| `motai_context` | `action: read\|append`，`doc: outline\|progress\|character-states\|style` | 读/追加状态文档（`append` 只允许追加到约定段落） |
| `motai_snapshot` | `action: create\|list\|diff\|restore` | 版本操作（`restore` 前自动快照） |

> **M2 落地（3 个，不是 5 个）**：`motai_book`（list / read / update）、`motai_structure`（tree / create / rename /
> delete / status）、`motai_context`（read / append，四个设定文档）已经可用。`motai_lore` 与 `motai_snapshot` 依赖
> M3 的资料库与版本子系统，等那一层存在了再注册——**不注册空壳工具**，否则模型会调一个永远抛
> "not implemented" 的工具。
>
> 工具按"会话工作目录 → 书目录"反查 `bookId`（`bookFromDir`），也接受显式 `bookId`；两者都没有时直接报错，
> 不去猜。正文仍然只走原生文件工具，这三个工具不写正文。

- **正文由 Agent 用原生 `write`/`edit` 改**（cwd 就在书目录），这样宿主逐轮改动卡片、diff 审阅、`fs-observation-policy` 的版本守卫全都生效。v0.2 的 `novel_chapter write/append` 因此删除。
- 注册：`ctx.tools.register(defineTool({ name, description, parameters, output: { schema, render }, execute }), { when })`；`when` 判定"该会话 cwd（或其父级）在书库内"，避免污染无关会话；`execute` 必须转发 `exec.signal`。
- 工具返回结构化结果（含 `etag`/路径/受影响 ID）；`conflict` 时回传当前 `etag`，模型可重读再写。
- 对"大段改写"，`motai_structure` 不改正文，因此不需要审批；正文改写的审批沿用宿主既有的文件写入审批策略，另由 `bulkRewriteApproval` 配置在**提议卡片**上再兜一层（§12.5）。

### 12.3 触发链路

> **M2 落地**：`POST /api/motai/write-request { bookId, chapterId?, mode: continue|review|rewrite, instruction?, selection? }`
> 已实现，路由内部组装指令文本（书名、当前章与字数、前两章路径、作者要求、选中片段、指向 `motai-workflow`），
> 经 `sessionController.prompt({ mode: 'queue' })` 投递。写作会话的绑定用 `.motai/state.json` 的
> `sessions: { bookId → sessionId }`（domain 不可达的替代，见 §9.1）；投递失败为 `session/not-found` 时
> 自动清掉绑定、新建会话并重投一次，其他拒绝映射成 `503 unavailable`。
> 客户端在工具栏给了三个入口（续写 / 审稿 / 改写选区），投递成功后 `uiWorkspace.openSession()` 直接切到会话。
> 仍未做：`bulkRewriteApproval` 建议卡片与按轮版本（§12.5）。

```
编辑器「续写 / 审稿 / 改写」
  → POST /api/motai/write-request { bookId, sessionId, chapterId, mode, anchor, instruction, requestId }
  → MotaiService 组装指令（书信息 + 当前章/选区 + 锚点 + 最近 3 章路径 + 需要重点看的资料名）
  → ctx.sessionController.prompt({ requestId, sessionId, mode: 'queue', content }, signal)
  → 客户端 ctx.layout.selectPanel(null) 回到会话面板（或提示"已投递，去会话查看"）
  → Agent 在书目录里工作，原生文件工具改章 → 宿主改动卡片 → 插件在 turn-stopping 提交一次版本
```

失败：`session/not-found`（书未绑定会话）→ 先 `/session/open` 再重试；`writer-held`/`agent-busy` → 返回 `unavailable` 并给"会话正忙，稍后重试 / 打开会话面板"。

### 12.4 上下文组装与预算

`buildWritingContext(book, chapter, selection)` 产出一个**稳定前缀 + 动态尾部**的块（保持 prompt cache 可复用）：

| 段 | 来源 | 预算 |
|---|---|---|
| 书信息 | `book.json` | ~200 字 |
| 大纲 | `setting/outline.md`（超预算时取前 2/3 + 尾 1/3 并标注省略） | ≤ 8 KiB |
| 最近章节路径 | 最近 3 章（**只给路径**，正文让 Agent 自己读） | ~100 字 |
| 资料索引 | `lore/index.md`，按分组显示级别；超预算**逐档降级**（full→brief→name），并报告"仍有 N 条未注入：<分组名>" | ≤ 32 KiB（可配） |
| 进度/角色状态 | 两份文档的**尾部**（最近变更） | 各 ≤ 4 KiB |
| 本次任务 | 选区/锚点/指令 | ≤ 2 KiB |

**禁止静默截断**：任何降级都要在注入文本里写明"已降级/未注入多少"，这也是参考实现的资料索引做法。

**例外：`mode: 'cover'`**（0.21.0）。画封面与正文无关，所以它**不**按上表组装——`buildWritePrompt` 第一句就分叉到
`buildCoverPrompt`，只取 `book.json` 的书名/作者/标签/简介，加上落点路径与一份 SVG 硬性契约；章节树、大纲、
细纲、资料索引一条都不注入。省下的是预算，更重要的是别让 Agent 因为看见"当前章"而去改正文。

### 12.5 审阅与卡片

- 原生改动卡片：Agent 每轮改完，会话末尾出现改动文件卡片；点文件开右侧 diff。
- 插件卡片：`ctx.actionCards.register(kind)` 注册 `motai/write-proposal`，在以下场景出现 —— ①Agent 一轮改动超过 `bulkRewriteApproval`（默认 1200 字）②"续写"返回结果待定稿。verbs：`accept`（提交版本） / `reject`（回滚到本轮前） / `rewrite`（带反馈再触发一轮）。
- 决定写进会话日志（由 actionCards 负责），插件只读不改。

### 12.6 执行器边界

`AgentBridge` 的接口只有三个方法：`ensureSession(bookId)`、`prompt(request)`、`onTurnEnd(bookId, ref)`。换执行器（未来）只换这一个文件；工具定义、上下文组装、技能都在宿主无关层。

### 12.7 模型选择

两处入口，职责分开——写作的人常常在写某一章时才发现「这段想要更会推理的模型」，而换模型又绝不该顺手把下一本书的默认改掉：

- **设置页「默认模型」**：写进 `MotaiSettings.defaultModel`，并镜像给宿主的 `agentDefaultModel.saveSelection()`，让 DSH 自己的新会话跟墨台一致。它只在书**第一次开写**时作为种子写进 `book.json`；之后改默认不影响已经开写的书。
- **composer 模型胶囊**：只写这本书的 `book.json.model`（`provider` / `model` / `reasoningEffort?`），从不碰默认。旧值与会话当前值一致时什么都不做——不一致才 `sessionController.selectModel()` 一次，避免每轮都往会话日志里塞一条 `model/selection`。
- **种子时机**：`ensureSession()` 解析出书写会话后补种（不是建书时），这样一个在默认启用之前就建好的书也能落上模型。
- **能力降级**：没有 `sessionController` 的 profile 里 `/models` 返回 `unavailable:true`，面板显示「未配置模型 · 去设置」，写作请求照旧走宿主默认。`modelCatalog()` 抛错时把失败 provider 列在 `failures` 里，不让它从下拉里无声消失。
- **一致性**：两边读取的是同一份 `ModelCatalogView`（`default` / `book` / `effective` 已由宿主合并好），客户端不自己判断「书优先还是默认优先」。

---

## 13. 关键流程

- **新建书**：书架「新建」→ 填标题/作者 → 建目录 + `book.json` + `chapters/` + `setting/`（含 `outline.md` 模板与空 `progress.md`/`character-states.md`）→ `git init` + 首次 commit → `workspaceRegistry.create` → 进项目视图 → 自动建第一章。
- **写一章**：选章 → 输入 → 800ms 自动保存（etag）→ 字数/状态更新 → 可"标记完成"。
- **续写**：选段或章尾 → 「续写」→ 指令投递 → Agent 在会话里工作 → 改动卡片 → 插件提交版本 → 编辑器热更新并恢复选区。
- **审阅**：会话卡片看 diff → 接受（保留 + 提交）或 回滚本轮（先快照，再回到本轮前）→ 版本视图里可再恢复任意版本。
- **恢复**：版本视图选快照 → diff → 恢复（先自动快照当前状态，形成可回退链）。
- **导出**：整书 / 按卷 / 按章区间 → Markdown（分卷分章）或 TXT → 浏览器下载。
- **导入**：上传 → 预览分章 → 确认 → 落盘 + 首次快照。

---

## 14. 里程碑

| 里程碑 | 范围 | 验收 |
|---|---|---|
| **M0 前置验证**（1–2 天） | 6 个 spike（§14.1）；每个都写"结论 + 依据 + 回退" | 结论表回填到本文附录 C；任一失败时按对应回退改写 §4 决策 |
| **M1 骨架** | bundle + 面板注册 + 书目录/workspace + domain 索引 + 书架/树 + CodeMirror 读写 + 保存（etag） | 安装启用后左侧出现「墨台」，建书、写一章、重启 DSH 后内容仍在（文件在磁盘上可见） |
| **M2 写作闭环** | `motai-writer` 预设 + 5 个工具 + 两个技能 + 上下文组装 + 触发链路 + 逐轮改动卡片 + 按轮版本 + 回滚本轮 + 版本视图 | Agent 改章后能在卡片里看 diff、接受或回滚；版本视图可恢复；工具冲突可自我修正 |
| **M3 结构与上下文** | 卷/大纲/细纲/进度/角色状态、重编号、资料索引与注入预算、字数统计、导出范围 | 20 章规模的书可正常分卷、重排、带状态写作；上下文注入报告降级信息 |
| **M4 迁移与打磨** | 导入（编码/分章预览）、设置全量、i18n、窄屏、图标与详情页（含 `DETAIL.zh.md`）、UX 子代理评审、错误态/空态 | 中英双语与明暗主题全通；窄屏可用；导入一本既有书成功；插件详情页与图标合规 |

**从 M1 起生效的约束**：`src/core/` 零 DSH import；宿主 `ctx.*` 只出现在 `src/host/`；`src/client/` 只用 client `ctx` 与 `apiBase`；HTTP 处理器是薄映射（业务在服务里）。不写第二个适配器、不做端口契约测试。

**M1 达成情况（已提交）**

| 验收项 | 结果 |
|---|---|
| bundle 可安装、面板出现 | ✅ 装进本机 profile，侧栏「墨台」与中央面板正常 |
| 建书 → 写章 → 内容在磁盘上可见 | ✅ 目录 + `book.json` + `setting/*` + `chapters/vol-01/ch-0001-*.md`，由 `npm run smoke` 端到端覆盖 |
| 保存带 `etag`、冲突可发现 | ✅ 陈旧 `etag` 返回 `409 conflict` 并带当前 `etag`；客户端给"重新加载 / 用我的覆盖"内联条 |
| 重启 DSH 后内容仍在 | ✅ 数据全部在书库目录里，无内存态 |
| 原计划的 domain 索引 | ✗ → 退化为扫描书库根（§9.1 偏差），不阻塞验收 |
| 原计划的 move/reorder/renumber | ⏳ 并入 M3（M3 本来就要做重编号，两者一起做更省事） |

### 14.1 M0 spike 清单

| # | 验证 | 通过标准 | 失败回退 |
|---|---|---|---|
| S1 | 客户端产物：`__ModuleLoader__` factory + `require('react')` + slot 注册 + 主题/locale | 面板出现、图标正确、文案跟随语言、暗色正常 | 直接以 decoration 模板的 `client.js` 为骨架改造 |
| S2 | 面板联动：`panellist.id` ↔ `main.key` 自动选中、`selectPanel(null)` 回会话 | 点击切换无异常、刷新后选中态正确 | 程序化 `selectPanel('motai')` 兜底 |
| S3 | `/api/motai/*`：`connection.fetch.register` + owner 准入 + POST body | 非 owner 403、POST 正常、超限被拒 | 裸 `webServer` + 自行 `connection.admit` + 自限流 |
| S4 | 触发：`sessionController.prompt` 起一轮、三种失败码可区分 | 用户能在会话里看到 Agent 开始工作 | 客户端引导"打开会话面板 + 预填提示词" |
| S5 | 文件链路：书目录 = workspace/cwd；Agent `write` 改章 → 改动卡片；客户端读文件与变更流 | 卡片列出章节文件、diff 可看、编辑器热更新 | 读操作改走 `/api/motai/read`；变更改 1.5s 轮询 |
| S6 | 上下文注入：`systemPrompt.section` 能否按会话条件生效 | 只在写作会话出现，不影响其他会话 | 会话首建时一次 `agent.inject()` |

---

## 15. 测试与验证

**M1 实际使用的验证方式**（`npm run check` = typecheck + build + smoke，无需安装）：

- `npm run typecheck`：`tsc --noEmit` 覆盖两端源码（`strict`，无 `any` 逸出）。
- `npm run build`：esbuild 产出 `index.js`（ESM，宿主）与 `client.js`（经典脚本 + ModuleLoader factory）。
- `npm run smoke`：断言宿主路由集合/verb/requestBody、`/health` 与 `/state` 的载荷形状、`/session/open` 在无
  `workspaceRegistry` 时返回 `503 unavailable`；用 esbuild 把 `src/core/service.ts` + `src/host/repo.ts` 打包到 `.tmp/`
  后对真实临时目录跑一遍建书/建章/保存/冲突/强写/改名/改状态/删章/删书与路径穿越、2 MiB 上限；把 `client.js` 放进
  `vm` 沙箱（stub `__ModuleLoader__` + React 表 + 最小 DOM）执行，断言两个 slot 注册项、`inject` 列表、i18n 键在
  `zh`/`en` 中成对存在、`locale/*.json` 的 meta 与 `DETAIL*.md` 真实存在。
- 安装后的人眼验收：侧栏入口、面板渲染、书架建书、编辑保存、刷新后仍在。

下述为设计目标，逐里程碑补齐：

- **单元**：`core/` 全部分支（建书顺序、移动/重编号回滚、etag 冲突、快照失败阻断、上限、预算降级、导入分章）用内存 `BookRepo`；单用例 < 3s。
- **文件层集成**：临时目录里跑真实文件操作 + git（有/无 git 两种路径），验证"先快照后改、失败回滚"。
- **契约**：§10.2 端点逐条覆盖正常 / `404` / `409` / `413` / owner 与非 owner；错误码稳定。
- **客户端**：store 与保存队列纯函数单测；jsdom 冒烟（书架渲染、输入→保存调用、冲突内联条、IME 组合期不保存）。
- **插件级**：安装后开一个真实页面并**保持连接**（Client inspect 依赖在线 peer；本次核对三次超时即是反例），用 `cordis_inspect_query` 确认 slot 注册、`Config` schema、工具可见性；无浏览器控制时至少确认注册与端点健康，并在交付说明里写"渲染未验证"。
- **UX 评审**：按 DSH 文档对新插件跑一次 UI/UX 子代理评审（可发现性、主流程、反馈、视觉一致性），把结论回填。
- **手工回归**：新建 → 写作 → 续写 → 卡片回滚 → 版本恢复 → 导出 → 导入全链路；重启后数据一致；明暗主题与窄屏各一遍。

---

## 16. 风险与待验证

| 风险 | 影响 | 应对 |
|---|---|---|
| 客户端产物格式/React 获取方式判断错 | M1 直接卡住 | S1 先验；以 decoration 模板为骨架 |
| `/api` 受闸门通道的可用性与 owner 判定 | 写路径全废 | S3 先验；回退裸 `webServer` + `admit` |
| "书 = workspace" 污染用户侧栏或与 workspace 生命周期冲突 | D1 的前提不成立 | S5 先验；回退"专用会话 + `workingDirectory.set`" |
| 客户端拿不到 `workspaceFiles` 的 scope / 变更流 | 编辑器不能热更新 | 回退读接口 + 1.5s 轮询 |
| `sessionController.prompt` 的三种失败码在实际使用中偏多 | 续写链路体验差 | 明确错误码 → UI 引导；会话绑定在 `/session/open` 里做前置 |
| 无 git 环境 | 版本能力降级 | 按章副本兜底；设置页显式提示当前模式 |
| 宿主动卡片是会话态（Host 重启后历史轮无卡片） | 用户以为"审阅丢了" | 版本视图为准（durable）；UI 文案说明两者差异 |
| 中文 IME 组合期自动保存、409 弹层抢焦点 | 输入被毁 | 组合期不保存；冲突用内联条不用模态 |
| SPA 内切面板 `beforeunload` 不触发 | 未保存丢失 | 切章/切面板先 flush；不依赖 `beforeunload` |
| 书目录被用户移动/删除 | 索引失联 | `book.json` 的 `id` + 重扫根目录 + `relinkBook` |
| domain 无事务、无迁移 runner、全量内存 | 数据损坏/启动失败 | 只放小索引；默认 reject 坏记录；版本升级三条件；提供重建索引 |
| 快照体积（git 下几乎为 0，副本模式下存在） | 磁盘增长 | 副本只存变更章，保留最近 50，手动优先 |
| 长章（2 MiB）× 自动保存 | 每次全量传 | 后续可加"按块保存"；v1 用 etag + 全量（2 MiB 在本机可接受） |
| 中文分词字数口径与用户预期不符 | 统计争议 | 设置里写清口径；显示时标注"字符数/词数" |
| 预留接口形同虚设（core 里混 `ctx`） | 未来换宿主重写 | 只保留两个接口；lint 卡 `core/` 零宿主 import；评审把"是否只经接口"当合入门槛 |

---

## 17. 命名与工程结构

### 17.1 命名

- 展示名：**墨台（MoTai）**；英文描述 "a novel-writing workbench"（不作名字）。
- 技术标识：npm 包 `dsh-motai`、bundle patch 行 id `motai`、domain 名 `motai`、panel/slot id `motai`、仓库目录 `motai/`。
- 业务词汇不跟品牌走：`MotaiService` 之外的领域命名用 `book/chapter/volume/lore/snapshot`；工具前缀用 `motai_`（与 slot/domain 同标识，避免以后改名触发迁移）。
- 品牌与标识一次性定死；若公开分发前查出「墨台/MoTai」已被占用，只改展示名，标识与数据不动。
- **名称核查未做**（写本文时无联网检索）：商标/应用商店/同名产品需在公开分发前人工查一次。

### 17.2 目录

```
motai/
  package.json            # exports{./client, ./locale/*.json, ./icon} + dsh.bundle.patch + dsh.client + files
  cordis.patch.yml        # insert: motai（含 Config: autosaveMs/contextBudgetBytes/…）+ 预设行
  index.js                # 宿主半入口：export function apply(ctx, config) / export const Config / export const inject
  client.js               # 客户端半产物（构建产物，__ModuleLoader__ factory）
  eslint.config.js        # 规则：src/core 不得 import 宿主包；src/host 之外的 src/** 不得出现宿主 ctx
  src/core/               # 领域层（零 DSH 依赖）：service.ts / schemas.ts / repo.ts(接口) / agent.ts(接口)
                          #   context.ts / markdown.ts / words.ts / import.ts / errors.ts
  src/host/               # DSH 适配：index.ts / domain.ts / repo.ts / routes.ts / tools.ts / agent.ts
                          #   snapshot.ts / context.ts / preset.ts
  src/client/             # 客户端半：index.tsx(注册入口) / shell.ts / api.ts / state.ts / views/ / editor/
  skills/motai-craft/SKILL.md
  skills/motai-workflow/SKILL.md
  locale/{en,zh}.json     # 只有 meta.title / meta.description / meta.detail
  docs/DETAIL.md          # 英文详情页（开头一张预览图 + 分节说明，正文可带小节实拍图）
  docs/DETAIL.zh.md       # 中文详情页；locale/zh.json 的 meta.detail 指向它
  docs/shot-*.png         # 详情页里的真机截图：与 DETAIL 同目录，宿主按 detail-file 路由就近取图
  icon.svg                # 36×36、≤256 KiB
```

- **宿主半构建**：`tsc`（或 `esbuild --format=esm --packages=external`）把 `src/core/` + `src/host/` 输出到 `lib/`；根 `index.js` 只做 `export { apply, inject, Config } from './lib/host/index.js'`，`package.json` 的 `exports["."]` 指向它。
- **`files` 必须包含**：`lib/`、`client.js`、`cordis.patch.yml`、`locale/`、`docs/`、`icon.svg`、`skills/`。链接式本地安装不做 `files` 过滤，交付前按目录逐项检查。

### 17.3 依赖方向

```
client ──▶ core        （仅类型与纯函数）
host   ──▶ core        （服务 + 接口实现）
core   ──▶ 无
```

- `src/core/` 不 import 任何 `@deepseek-ai/*`；`src/host/` 是唯一允许出现宿主 `ctx.*` 的地方；`src/client/` 只用 client `ctx` 与 `apiBase`。**注册代码必须在 `src/client/`，不在 `src/host/`**（v0.2 把注册写在 adapter-dsh 是错的）。
- 引用的 `@deepseek-ai/*` 包需要同时进 `peerDependencies` 与 `devDependencies`（profile 链接安装时才能解析）；随 dsh 发行的包按安装目录解析。

---

## 附录 A：平台事实与证据

| 事实 | 证据 |
|---|---|
| bundle 装在 profile、宿主半跑在 DSH 进程内、不另起进程 | `references/compositions.md`："Installing a bundle executes plugin code in the Host process" |
| 客户端产物形状 | `dsh-client-modules/src/client/manifest.ts`（`factory(require)=>…`、`window.__ModuleLoader__.load`）；`dsh-client-ui-sidebar/lib/client.js:1` |
| React 来自冻结平台表 | `dsh-client-modules/README.md`（`PLATFORM_MODULES`）；`dsh-web-frontend` 的 `PLATFORM_MODULES` 映射 |
| `sidebar.panellist` / 图标 props / 点击自动选中 | `dsh-client-ui-sidebar/src/client/contract/slots.ts`、`SidebarRoot.tsx`（`selectPanel(id)`） |
| `main` 为 keyed root、已占 key、`MainPanelId` 是开放品牌字符串、非 `conversation` 不绑会话 | `dsh-client-ui-layout/src/client/service.ts`、`.../index.ts`；`slot-catalog.ts` |
| `settings.section` 与独立的 `settings.section.icon` | `dsh-client-ui-settings/src/client/contract/slots.ts` |
| 主题 token 命名与暗色机制 | `references/practices.md`；`dsh-client-ui-theme/src/styles/*.css`、`theme-presenter.ts` |
| locale：meta 文件 vs UI 字典 | `references/host-plugin.md`、`plugin-details.md`；`dsh-client-locale/README.md` |
| `connection.fetch.register`：`/api` 之下、owner-only、GET/HEAD/POST | `docs/subsystems/web-server.md`、`dsh-client-connection/src/rpc-host.ts` |
| `webServer` 不做认证、路由无通配符、`(req,res)` 签名 | `docs/subsystems/web-server.md` |
| `sessionController.prompt` 与失败码 | `dsh-api-session-controller/src/index.ts`、`src/agent.ts` |
| commands 不产生模型消息 | `docs/subsystems/commands.md`、`dsh-commands/README.md` |
| `storageDomain`：单对象 spec、`layout`、`compatibleVersions`（不迁移）、`invalidRecords` 语义（global 永远 reject）、无多记录事务、全量内存 | `dsh-storage-domain/src/spec.ts`、`dsh-storage-domain/README.md`、`dsh-storage-json/README.md`、`docs/subsystems/storage.md` |
| 逐轮改动卡片只认文件工具写入、会话态 | `dsh-workspace-changes/README.md` |
| `tools.register` 的 `when` 定向、`defineTool`、`output.render` | `docs/subsystems/tools.md`、`references/practices.md` |
| 预设是 composition（`@deepseek-ai/dsh-agent-preset` 行的 `plugins`） | `references/compositions.md`、`standard.patch.yml` |
| `actionCards.register` | Host `Service` 目录（`actionCards`） |
| 不用 iframe / 不注入 body / 只用 alias token / 注册走 `ctx.slots.inject` | `references/practices.md` |
| UI/UX 子代理评审要求 | `references/verification.md` |

> 未验证：本机 Client inspect（`Slots`/`Theme`/`Builtin`）三次超时，本表客户端相关条目由安装包源码与生成了 slot 目录的文件替代；实际安装后的渲染与注册需在 M0/M1 实机确认。

## 附录 B：与参考实现的功能覆盖对照

| 能力 | v1 | 说明 |
|---|---|---|
| 书籍/卷/章树、结构编辑、重编号、状态 | ✅ | 卷=目录、章=文件；重编号带快照 |
| 大纲/细纲/进度/角色状态文档 | ✅ | `setting/*`，`motai_context` 读写 |
| 资料库（分类、别名、索引、@引用、反向引用） | ✅（简化） | v1 无向量检索；索引分级注入；反向引用 v1.1 |
| 写作 Agent + 6 子代理 + 两条流水线 | ◐ | `motai-writer` + 两个技能（workflow 用 `subagent` 实现审稿/修稿），不做 6 个固定子代理 |
| 逐轮检查点、按轮/按文件撤销、评论反馈 | ◐ | 逐轮卡片 + 按轮版本 + 卡片 verbs；行级评论 v2 |
| 版本管理（快照/diff/恢复/定时） | ✅ | git（或副本）+ 版本视图；定时快照 v1.1 |
| 导出（按卷/章/大纲范围） | ✅ | 整书/卷/章区间 |
| 导入既有小说/角色卡 | ◐ | v1 小说导入（编码 + 分章预览）；角色卡 v2 |
| 内联 AI 改写（流式 diff 采纳）、参考分屏、Lore Lens、项目级替换、多文档 Tab | ✗ | v2；v1 靠"选中 → 续写/审稿 → 卡片"覆盖主干 |
| 统计、自动化、消息中心、多端/LAN、图像、语音、游戏、市场、外部引擎 | ✗ | 非 v1 |

## 附录 C：M0/M1 结论回填表

| Spike | 结论 | 依据 | 采用的回退 | 影响的章节 |
|---|---|---|---|---|
| S1 客户端产物 | ✅ 通过 | `client.js` 以 `window.__ModuleLoader__.load({ id: '@local/motai', factory })` 注册，`react`/`react/jsx-runtime` 由页面模块表提供；安装后 `sidebar.panellist#motai` 与 `main#motai` 均 `active`，面板正常渲染（人眼确认） | 无 | §11.1 |
| S2 面板联动 | ✅ 通过 | `sidebar.panellist` 的 `id` 与 `main` 的 `key` 同为 `motai`，`order: -10` 生效；点击 → `layout.selectPanel('motai')` 由宿主完成 | 无 | §11.2 |
| S3 `/api/motai/*` | ✅ 通过 | 宿主行 `include:motai` `fiberPhase: active`、`application: applied`、`warnings: []`；14 条路由全部注册（`npm run smoke` 逐条校验 path/verb/requestBody）；面板自检未报错（失败会显示错误横幅）说明浏览器侧 owner 请求返回 200 | 无 | §10 |
| S4 触发链路 | ◐ 已实现待验证 | `write-request` 用 `sessionController.prompt` 投递，smoke 用假服务覆盖了「建会话→复用→投递→指令内容→未知书 404」；真机需确认会话真被唤醒 | 若 `prompt` 被拒，回退为客户端预填提示词并引导用户手动发送 | §12.3 |
| S5 文件链路 | ◐ 前半通过 | 书目录 / 章节文件的真实落盘与读写已由 `npm run smoke` 的端到端用例覆盖（建书 → 建章 → 保存 → 改名 → 改状态 → 删除）；**改动卡片**尚未验证（依赖 M2 的 Agent 写入） | 无 | §4 D1/§11.3 |
| S6 上下文注入 | ◐ 已实现待验证 | `motai-writer` 预设已挂 `@local/motai/preset`，后者在预设作用域里注册 1 个提示段（`motai:writing-protocol`，order 550）与 3 个工具；安装后需重启确认预设行激活、段只出现在写作会话 | 若预设作用域不生效，退化为在 `agent/created` 时对 `agent.ctx` 注册 | §12.1/§12.4 |

补充结论（直接影响后续里程碑）：

- **`Config` 不可用**：手写链接式 bundle 解析不到 `schemastery`，M1 起改用环境变量 + `.motai/state.json`（§8.2）。
- **`storageDomain` 不可达**：索引退化为扫描书库根，`.motai/state.json` 承担 `lastBookId`（§9.1）。
- **`ctx.fs` 无 `mkdir`**：文件层直接用 `node:fs/promises`（§8.2）。
- **客户端产物体积**：CodeMirror 6 + `markdown-it` 内联后 `client.js` 未压缩 ≈ 1.4 MB（0.23.1 起构建时 minify，
  766,109 字节 / gzip 257 KB）。本机加载无感，但这是单文件全量解析；客户端模块表只有 react 那几个模块，
  动态 `require` 拉不到第三方包，所以再加图表/虚拟列表类依赖只能拆第二个客户端入口。

## 附录 D：分发形态（只记方向，不排期）

v1 唯一形态是 DSH 插件。下面仅记录"如果要独立分发，需要动哪一块"，**不做提前设计**：

- **独立 WebUI**：需要文件系统实现（Node）、把 `POST /api/motai/*` 挂到任意 HTTP 框架、自建"Agent 触发"（tool-calling 循环）、自建外壳。书目录与 `book.json` 格式可直接复用。
- **桌面应用**：复用独立 WebUI 宿主 + Electron 壳（保持 TS-only）。
- **纯静态站点**：只作为只读试用形态（书稿需导入为静态数据）。

判断口径：**书目录格式 + `src/core/` 服务 + 端点语义**是可复用的那部分；"审阅/版本/会话"在 DSH 上依赖宿主能力，换宿主时必须重写 —— 这正是本版放弃三端口抽象的原因。
