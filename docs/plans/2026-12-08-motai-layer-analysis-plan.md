# 墨台 · 六层「AI 识别」实施计划

日期：2026-12-08
依据：[2026-12-08-motai-layer-analysis-design.md](../specs/2026-12-08-motai-layer-analysis-design.md)
范围：只实现该设计，不夹带别的改动。

> 本计划给"另一个会话"执行：每一步都写清了改哪个文件、加什么、怎么验。
> 每个阶段（T1–T13 的 3 / 7 / 9 / 12 / 13 之后）停下来把结果给作者看，确认后再往下。

## 0. 执行前门禁

1. `git status --short`：当前工作树里有作者未提交的改动（`README.md`、`CHANGELOG.md`、
   `client.js`、`index.js`、`preset.js`、`docs/styles-demo/…` 等）。**不要 `git add -A`**。
   先把这份列表给作者看，问一句"这些先提交还是先放着"，按作者说的做。
2. `npm run check` 必须绿。红了就先停，别在新红上叠改动。
3. 分支：作者没要求就留在当前分支；要求隔离时再 `git switch -c feat/layer-analysis`。
4. 约定：本仓库把构建产物入库（`index.js` / `client.js` / `preset.js`），所以每轮改完源码都要
   `npm run build`，并把产物与源码一起提交。提交信息用中文，写"做了什么"，例如
   `feat: 六层识别——范围解析与自动区合并`。

---

## 阶段 1：纯函数与契约（无 IO）

### T1 常量与类型

**改**：`src/core/layout.ts`、`src/core/types.ts`

1. `layout.ts` 追加（放在 `.motai/` 相关常量旁边）：

   ```ts
   export const ANALYSIS_DIR = `${PRIVATE_DIR}/analysis`
   export const ANALYSIS_EXTRACT_DIR = `${ANALYSIS_DIR}/extract`
   export const ANALYSIS_RUNS_DIR = `${ANALYSIS_DIR}/runs`
   export const ANALYSIS_MANIFEST_FILE = `${ANALYSIS_DIR}/manifest.json`
   export const ANALYSIS_RUN_META = 'run.json'
   export const ANALYSIS_PENDING = 'pending.txt'
   export const ANALYSIS_REPORT = 'report.md'
   export const ANALYSIS_STAGED_DIR = 'files'
   export const ANALYSIS_SNAPSHOT_DIR = 'chapters'
   ```

2. `types.ts` 追加设计 §9 的类型：`AnalysisLayer`（`world|cast|plot|beats|state`）、
   `AnalysisDepth`、`AnalysisPhase`、`AnalysisRunState`、`AnalysisManifest`
   （`chapters: Record<string, { hash; depth; runId; at }>`、`coverage: Record<AnalysisLayer, { chapters: Record<string, string>; updatedAt: string }>`）、
   `AnalysisRunMeta`（§4.2 的字段，`chapters: Array<{ id; hash; words }>`）、
   `AnalysisStagedFile`、`AnalysisStatus`、`AnalysisCoverage`、`AnalysisStartInput`。

**验**：`npm run typecheck`。

### T2 `src/core/analysis.ts`（新文件，纯函数，浏览器安全）

导出：

```ts
export const AUTO_BEGIN = '<!-- motai:auto:begin -->'
export const AUTO_END = '<!-- motai:auto:end -->'

export interface AutoRegion { start: number; end: number; inner: string }
export function findAutoRegion(content: string): AutoRegion | null   // 0 块 → null；>1 块或只有 begin → 抛/返回 null
export function spliceAutoRegion(target: string, staged: string): {
  content: string
  kind: 'create' | 'update' | 'noop' | 'invalid'
  added: number
  removed: number
}
export function lineChanges(before: string, after: string): { added: number; removed: number }
export function analysisRunRelPath(runId: string): string
export function analysisExtractRelPath(chapterId: string): string
export function scopeBatch(input: {
  chapters: Array<{ id: string; volume: string; words: number; hash: string }>
  extracts: Record<string, { hash: string; depth: AnalysisDepth }>
  coverage: Record<string, string>
  beats: Record<string, string>          // 章 → 细纲文件相对路径
  layer: AnalysisLayer
  volume?: string | null
  depth: AnalysisDepth
  limit?: number                          // 默认 20
  overwriteBeats?: boolean
}): { batch: Array<{ id: string; words: number; hash: string }>; extract: string[]; reuse: string[] }
export function coverageOf(
  chapters: Array<{ id: string }>,
  manifest: AnalysisManifest,
  layer: AnalysisLayer,
): { covered: number; pending: number; total: number }
```

规则（逐条写成断言）：

- 顺序 = 传入 `chapters` 的顺序；`volume` 过滤；`limit` 截断。
- 非细纲层待办：不在 `coverage`，或 `coverage[id] !== 当前 hash`。判为待办后再分：
  `extracts[id]` 存在且 hash 相同、且（请求 `standard` 或 `extracts[id].depth === 'deep'`）→ 进 `reuse`；
  否则进 `extract`。两者都进 `batch`。
- 细纲层待办：`!beats[id]`，或 `overwriteBeats`。`extract`/`reuse` 都为空。
- `spliceAutoRegion`：目标无块 → 末尾追加 `\n\n## 识别补充\n\n<block>\n`；有块 → 只换块内，块外逐字保留；
  暂存缺块 / 多块 → `invalid`；换完与目标逐字相同 → `noop`；目标为空字符串 → 视为 `create`。
- `lineChanges`：按行做 LCS；超过 400k 格退化为"整段替换"计数（added = 新行数，removed = 旧行数）。

**验**：`npm run typecheck`。

### T3 smoke 里的纯函数断言

**改**：`scripts/smoke.mjs`，在现有分组旁边加一节 `analysis`（沿用文件里的 `assert` 风格）。

至少 12 条断言：模板追加块、已有块只换内部且区外不变、多块 → invalid、缺 END → invalid、
相同内容 → noop、`lineChanges` 增删行数、范围解析（空覆盖 20 章、覆盖完整 0 章、hash 变回队列、
`standard` 不重抽 `deep`、`deep` 重抽 `standard`、卷过滤、细纲缺文件/覆盖开关）。

**停：把这一阶段的断言数量与结果给作者看。**

---

## 阶段 2：宿主（服务 + 路由）

### T4 manifest 与章节 hash

**改**：`src/core/service.ts`

- `analysisManifest(bookId)`：读 `.motai/analysis/manifest.json`；文件缺失/坏 → 空 manifest；
  读时按 `readTree` 剪掉不在树里的章（§4.1）。
- `writeAnalysisManifest(bookId, manifest)`：原子写（沿用现有 `writeText` + 临时文件做法，如已有）。
- `chapterHash(bookId, chapterId)`：`node:crypto` sha256（hex），只在这里用 Node 内置。
- 单本书并发：沿用现有 `withLock`（键 `${bookId}\u0000analysis`）。

**验**：`npm run smoke` 增一条 roundtrip：写 → 读 → 改章节 → 旧 hash 与当前不等。

### T5 会话双槽

**改**：`src/core/service.ts`、`src/core/types.ts`、`src/host/state.ts`

1. `PluginState` 增加 `analysisSessions?: Record<string, string>`；`normalize()` 读它；`write()` 落它。
2. `sessionFor(bookId, slot: 'write' | 'analysis' = 'write')`；`bindSession(bookId, sessionId, slot)`；
   `clearSession(bookId, slot)`。默认参数保证现有调用点不用改。
3. `src/host/index.ts`：`ensureSession(bookId, target)` 内部改成按 slot 查/建；新增
   `ensureAnalysisSession(bookId)`（同一个 workspace、同一个 `WRITER_PRESET`，成功后
   `service.bindSession(bookId, id, 'analysis')`）。

**验**：`npm run typecheck`；`npm run smoke` 里若有 state 断言，补一条 `analysisSessions` 保留。

### T6 开始识别：范围、快照、run

**改**：`src/core/service.ts`

`startAnalysis(bookId, input: AnalysisStartInput & { sessionId: string })`：

1. 读 meta + tree；`v1` 直接抛 `invalid`。
2. 已有 running run（§4.3 状态为 running）→ 抛 `conflict`（路由映射 409）。
3. 算当前 hash（逐章，经 `withLock`），读 manifest / 现有底稿 / 细纲存在性，调 `scopeBatch`。
4. `batch` 为空 → 抛 `invalid('nothing to analyze')`（界面已置灰，这里是兜底）。
5. 建 `runs/<runId>/`（`runId = <yyyymmdd>-<6 位随机>`），写：
   - `run.json`（§4.2，含 `sessionId`、冻结的 `chapters`）
   - `pending.txt`（制表符分隔：id / 标题 / 字数 / `chapters/<id>`）
   - `chapters/<章 id>` 快照（逐章复制正文）
6. 返回 `{ runId, extract, reuse, chapters }`，宿主据此拼提示。

**验**：`npm run smoke`：建一本 v2 书、加 25 章 → 起一个 run → 断言 `run.json.chapters` 20 条、
`pending.txt` 20 行、`chapters/` 20 个文件、第 21 章不在里面；再起一个 → `conflict`。

### T7 状态、暂存、应用、丢弃、覆盖

**改**：`src/core/service.ts`

- `analysisStatus(bookId)`：找最新 run；按 §4.3 派生状态与阶段；`done` = 本批中"底稿有效"的章数；
  暂存清单扫 `files/`，逐文件算 `kind`（`invalid` 用 `hasWellFormedRegion`）、`added/removed`
  （对目标现状调 `spliceAutoRegion`）；`report` 读 `report.md`（截 8 KiB + `truncated`）。
- `readStaged(bookId, runId, path)`：校验路径必须是该 run `files/` 下的文件；返回暂存内容 +
  目标现状（目标不存在给空串）。
- `applyAnalysis(bookId, runId, paths)`：逐文件 `spliceAutoRegion(当前目标, 暂存)` → `invalid` 跳过并计入失败；
  `update book.json.updatedAt`；并集更新 `manifest.coverage[layer]`；返回 `{ applied, skipped, runs: 清理用的相对路径 }`。
  **git 提交放在宿主层**（`core/` 不引 `host/git.ts`）：路由拿返回值调 `commitSnapshot` 并把 commit 一起返回。
- `discardAnalysis(bookId, runId)`：删 run 目录，不动书。
- `analysisCoverage(bookId)`：对五层各算 `{ covered, pending, total, updatedAt }`。

**验**：`npm run smoke` 全链路（用假 Agent 直接写文件）：
起 run → 写两张暂存 + `report.md` → status 为 ready → apply → 目标文件出现自动区、
区外文字逐字未变、`manifest.coverage` 增加、`git log -1` 是分析提交 → run 目录已删。
再断言：丢弃后 `git status --porcelain` 不新增未提交项。

### T8 路由、提示词、turn-stopping

**改**：`src/host/index.ts`

1. §9 的 8 条路由，全部走现有 `route()` 与错误映射；`POST /analysis/start` 内部：
   `ensureAnalysisSession` → `assertSessionModel` → `service.startAnalysis` → `buildAnalysisPrompt` →
   `controller.prompt(...)`。
2. `buildAnalysisPrompt(input)`：按设计 §10.2 拼四段（任务行、路径行、顺序行、禁令行）；
   把 `extract` / `reuse` 两个列表写清楚（"以下章已有底稿，直接装配：…"）。
3. `bindTurnSnapshots` 的 `agent/turn-stopping` 里加分支：若 `payload.agent.session.id` 等于某本书的
   analysis session，则给该 run 的 `run.json` 写 `turnEndedAt`（不提交快照，`.motai/` 会被忽略）。

**验**：`npm run smoke` 的"路由清单"处补这 8 条的 `routeOf(path, method)` 断言；测试里那个假
`sessionController` 已经把 `prompt` 请求收进 `prompts` 数组，顺便断言它包含层名与 run 路径。
`npm run typecheck`。

> 注意：smoke 的假 `ctx` 没有 `on`，`bindTurnSnapshots` 会直接返回，所以 `turnEndedAt` 的分支
> 只能靠真机验，不要在 smoke 里硬造事件。

**停：把宿主层跑通的证据（smoke 输出）给作者看。**

---

## 阶段 3：Agent 技能

### T9 `skills/motai-analyze/SKILL.md`

**新建**，frontmatter 照 `motai-workflow` 的样子：`name: motai-analyze`，description 写
"读正文补六层文档：先写章节底稿，再按层装配到暂存区，不直接改书"。

正文必须包含（照设计抄，不要自创规则）：

1. 两阶段与目录（`extract/`、`runs/<run>/files/`、`report.md`）。
2. 底稿七行模板与"空字段写 `无`、不删行"。
3. 自动区标记与"只写区内、区外一字不动、不删文件"。
4. 出处 `[ch-0007]` 与"推测只进 report 的待确认"。
5. 五层各自的产出路径与形态（§7 的表 + 细则 1–8）。
6. 禁改清单：不改 `chapters/`、不改层文档本体、不建 `world/arcs/*`、不 git 提交、只写 `.motai/analysis/` 下。
7. 精读档用子代理的约束（4 章一个，回传同一格式）。

**验**：文件存在；`npm run build` 不受影响（技能是目录，随包发布，`files` 已含 `skills`）。

---

## 阶段 4：界面

### T10 client api 与 i18n

**改**：`src/client/api.ts`、`src/client/i18n.ts`

- api 增加：`analysisStatus`、`startAnalysis`、`cancelAnalysis`、`analysisStaged`、`applyAnalysis`、
  `discardAnalysis`、`analysisReceipt`、`analysisCoverage`（照现有 `call` / `post` 风格）。
- i18n 中英各补：识别按钮、对话框标签（范围/深度/细纲覆盖/本次章数字数）、四态文案、
  结果页（读了 N 章 / 新增 / 更新 / 待确认 / 应用所选 / 全部丢弃）、错误文案、
  `stateRefresh` 改名为「刷新本章」。

**验**：`npm run typecheck`；`npm run smoke` 里若断言了两个字典键集合一致，补齐。

### T11 `DocsTab`：入口、对话框、运行态

**改**：`src/client/views/rail.tsx`（+ `src/client/dialog.tsx` 复用）

1. `DocsTab` 增加 `analysis` 状态机：`list | editor | analysis`（`analysis` 内含 `running | review`）。
2. 顶部行加「识别」按钮（`onRefreshState` 旁边），挂 `analysisCoverage` 的 `pending` 决定置灰与提示。
3. 对话框：范围（全部卷 / 某卷下拉）、深度（标准 / 精读）、细纲覆盖（只在 fine 页）；提交调
   `startAnalysis`，成功后进入运行态。
4. 运行态：4 秒轮询 `analysisStatus`；进度条 + `正在读：<章>` / `正在汇总<层>`；「停止」调 cancel；
   `interrupted` 显示「继续 / 丢弃」。
5. 空层时显示行动提示（替换现有 `docsEmpty` 文案的位置）。

**验**：`npm run typecheck`；`npm run ui-smoke` 加一条 case（stub 返回 coverage → 点识别 → 对话框 → 开始 → 进度）。

### T12 结果页与应用

**改**：`src/client/views/rail.tsx`

1. ready 时切到结果页：顶部统计 + 可展开 report；文件清单逐行勾选、标签、`+N −M`；
   点开对照：只渲染自动区内的行级 diff（`diffSegments` + 现有改写对照的样式）。
2. 「应用所选」调 `applyAnalysis`，成功后刷新列表 + 提示；「全部丢弃」二次确认后调 discard。
3. 应用/丢弃后清轮询、回列表。

**验**：`npm run ui-smoke` 加一条：ready → 勾一个文件 → 应用 → 列表出现该文档。

### T13 细纲页、状态页、导入引导

**改**：`src/client/views/rail.tsx`、`src/client/views/import.tsx`、`src/client/views/project.tsx`

1. `BeatsOverviewTab` 顶部加「识别」：对话框无深度、有「覆盖已有细纲」。
2. 状态页把现有按钮文案改成「刷新本章」，旁边加「识别」（同一套对话框）。
3. 导入成功页加一行引导，点开直接进人物层识别（通过 `onOpenBook` 之后的 rail 状态传参，
   或最简：只给一个"去人物层"的按钮，让作者自己点识别）。

**验**：`npm run ui-smoke` 加两条（细纲对话框有覆盖开关、状态页两个按钮都在）。

**停：把界面截图或 ui-smoke 结果给作者看。**

---

## 阶段 5：收尾

### T14 文档与全量验收

1. `README.md`：新增一节「六层识别」（怎么用、暂存与自动区、分批、底稿在哪、哪些不做）。
2. `docs/DETAIL.zh.md` / `docs/DETAIL.md`：数据放哪补 `.motai/analysis/` 一段；
   接口表补 8 条；目录树补 `skills/motai-analyze`。
3. `CHANGELOG.md`：加一条（不自行改版本号，仓库规定版本由作者定）。
4. `npm run check`（typecheck + build + smoke）与 `npm run ui-smoke` 全绿。
5. 真机验收（作者亲手）：导入一本真书 → 人物层 20 章 → 审阅 → 应用 → 卡片与索引可读；
   再点情节层，确认**没有重读正文**（抽取进度一开始就是满的）。

---

## 风险与回退

| 风险 | 处理 |
|---|---|
| 宿主层测试要真会话 | smoke 里的假 `sessionController` 已能记录 `prompt`，start/cancel 可在 smoke 里跑；只有 `turnEndedAt`（`ctx.on` 缺失）与真模型输出靠真机验 |
| 自动区被作者手改后再应用 | 设计已定：区内以暂存为准，界面提示一句；不额外做合并 |
| `lineChanges` 在长文档上慢 | 400k 格上限 + 整段退化，写进 T2 断言 |
| 快照占磁盘（20 章 × 若干批） | run 结束即删；中断 run 7 天清 |
| 提示词太长 / 层规则漂移 | 规则只在技能里维护一份，提示词只传五个变量 |

## 提交节奏

每个任务一个提交（源码 + `npm run build` 产物），信息示例：

```
feat: 识别——范围解析与自动区合并（纯函数）
feat: 识别——run 落盘、审阅与应用
feat: 识别——右栏入口、对话框与结果页
docs: 六层识别与 .motai/analysis 说明
```
