# 墨台 · 六层「AI 识别」设计

日期：2026-12-08
状态：已与作者确认，待实现
依赖：`2026-12-08-motai-v2-layout-design.md`（六层书目录，`schemaVersion: 2`）

> 本文的「识别」指：让写作 Agent 读一遍已有正文，把某层的空文档补起来、把已有文档更新到"读到第几章"。
> 触发场景是两类书：**导入的书**（有正文、六层全空）和**写了一段时间的书**（六层停更、正文早已跑远）。

## 1. 问题与目标

v2 六层布局解决了"真相层 / 活状态层分开"，但没有解决**存量书怎么从无到有**：

- 导入书落盘的是 14 份空模板，作者要么自己从头填，要么让 Agent 临时读一遍——没有可复用、可审阅的流程。
- 写了一段时间的书，`cast/`、`plot/`、`state/` 停在某一章，之后的内容全靠作者记。
- 现有的「让墨台刷新状态」只按当前章、只改 `state/`、且直写不审阅，覆盖不了"补课"这个场景。

目标：

1. 每个内容层（设定 / 人物 / 情节 / 细纲 / 状态）各有一个「识别」入口，读正文、补该层。
2. 一次阅读、多层复用：五层不重复读同一批章。
3. 产出先审后应用，AI 写的内容不会悄悄进正典；作者手写的段落永远不被改。
4. 长书可分批复跑、可中断、可恢复，进度诚实。
5. 与现有写作流程互不打扰：识别跑着，正文照写。

## 2. 已确认的决策

| # | 决策 | 结论 |
|---|---|---|
| 1 | 结果怎么落地 | 先审后应用：暂存 → 逐文件对照 → 勾选应用 |
| 2 | 底层怎么分工 | 两段流水线：先落「章节底稿」，再按层装配 |
| 3 | 一次跑多远 | 20 章一批，跑完停，手动「继续」 |
| 4 | 已有内容怎么处理 | 自动区：AI 只改标记区内，区外一字不动 |
| 5 | 在哪跑 | 另开分析会话，与写作会话并行 |
| 6 | 精度 | 标准 / 精读两档 |

## 3. 链路

```
点「识别」→ 选卷与档位 → Host 解析本层待办章节、冻结快照、建 run
  → 抽取：逐章读快照，写 .motai/analysis/extract/<章>.md（已有有效底稿的章直接复用）
  → 装配：该层现有文档 + 本批底稿 → .motai/analysis/runs/<run>/files/<书内路径>
  → report.md（结论 / 待确认 / 没做）
  → 前端结果页逐文件对照 → 勾选 → 应用（只换自动区 + git 快照）或丢弃
```

要点：

- **抽取与装配都在分析会话里完成**，Host 不调模型；Host 只负责解析范围、冻结快照、拼请求、数进度、合并与应用。
- **进度不靠 Agent 自报**：底稿数 / 本批章数 = 抽取进度；`report.md` 出现 = 本轮结束。Agent 半路死掉，进度是诚实的。
- **装配吃"本批底稿 + 现有文档"，不吃全书底稿**，所以每批成本只与本批章数有关；靠重写自动区来去重与清理过时条目。

## 4. 磁盘契约

全部在 `.motai/` 下（该目录本就在 `.gitignore` 里），识别过程不会在「版本」里留噪音；`commitSnapshot` 遇到空提交会自动跳过。

```
.motai/analysis/
├── manifest.json                       # 底稿索引 + 各层覆盖情况
├── extract/vol-01/ch-0007-雨夜.md      # 一章一张底稿，路径与章节一一对应
└── runs/20261208-a1b2c3/
    ├── run.json                        # Host 写：层 / 范围 / 档位 / 冻结章节 / 快照哈希 / 状态标记
    ├── pending.txt                     # Host 写：本批待抽清单
    ├── chapters/vol-01/ch-0007-….md    # Host 写：本批章节快照
    ├── files/cast/char-0001.md         # Agent 写：暂存文档，路径镜像书内路径
    └── report.md                       # Agent 写：本轮结论
```

### 4.1 `manifest.json`

```json
{
  "version": 1,
  "chapters": {
    "vol-01/ch-0007-雨夜.md": { "hash": "sha256:…", "depth": "standard", "runId": "…", "at": "…" }
  },
  "coverage": {
    "cast": {
      "chapters": { "vol-01/ch-0001-….md": "sha256:…" },
      "updatedAt": "…"
    }
  }
}
```

- `hash` 是章节正文的 sha256（Host 算），**内容一变，该章底稿即作废**。
- `depth` 让"先标准后精读"自然生效：请求 `deep` 时，`standard` 的底稿视为过期重抽；请求 `standard` 时不重抽 `deep` 的底稿。
- `coverage[layer].chapters` 记该层**已应用覆盖过的章及其当时的 hash**，应用成功后由 Host 并集更新。它是「这一层还要不要做」的唯一依据：`已识别 N/M 章` 的 N = 这个字典的长度。
- 章节改名会换 id，旧条目成为孤儿：读取 manifest 时按当前 `readTree` 剪掉不在树里的章。

**每层待办（`resolveScope` 的核心）**

| 层 | 待办 = 满足任一条的章 | 抽取 |
|---|---|---|
| 设定 / 人物 / 情节 / 状态 | 不在 `coverage[layer]` 里；或 `coverage[layer]` 记的 hash ≠ 当前 hash | 底稿有效则**直接复用**，缺失或过期才读正文 |
| 细纲 | 没有细纲文件；或勾了「覆盖已有细纲」 | 不用底稿，读快照直接产 beat |

这样"一次阅读、多层复用"才真正成立：情节层已经把 120 章的底稿抽完了，再点人物层，20 章全是**装配**、一张正文都不用重读。

### 4.2 `run.json`

```json
{
  "runId": "20261208-a1b2c3",
  "sessionId": "…",
  "layer": "cast",
  "volume": null,
  "depth": "standard",
  "overwriteBeats": false,
  "chapters": [{ "id": "vol-01/ch-0007-雨夜.md", "hash": "sha256:…", "words": 3210 }],
  "createdAt": "…",
  "turnEndedAt": null,
  "cancelledAt": null
}
```

- `chapters` 是**冻结**的本批列表：开始识别后作者改正文，不影响本批读到的内容。
- `turnEndedAt` 由 Host 在 `agent/turn-stopping` 事件里按 `sessionId` 匹配写入；它存在而 `report.md` 不存在 = **本轮未完成**，界面给「继续 / 丢弃」。
- `cancelledAt` 由 `/analysis/cancel` 写入。

### 4.3 run 状态（纯派生，无状态机字段）

| 条件 | 状态 | 界面 |
|---|---|---|
| `cancelledAt` 非空 | cancelled | 已停止；只能丢弃（已抽的底稿保留，下一批直接复用） |
| `report.md` 存在 | ready | 结果页 |
| 无 report、`turnEndedAt` 为空 | running | 进度条 |
| 无 report、`turnEndedAt` 非空 | interrupted | 未完成，可「继续」或「丢弃」 |

「停止」没有硬中断：会话控制器只提供 `prompt`，所以点停止只是**不再等它**，Agent 可能还会写完当前章并落到底稿里——这反而有用，下次接着抽时直接复用。

### 4.4 清理

- 应用或丢弃后立刻删掉该 run 目录（含 `chapters/` 快照）；**底稿保留**。
- `interrupted` / `cancelled` 的 run 留到作者处理；超过 7 天没处理的，在下次建 run 时清掉。
- 一本书同时只允许一个 running run。

## 5. 底稿与 report 契约

底稿字段固定、内容按书的语言写。Agent 只填空，不改结构：

```markdown
# ch-0007 雨夜
- 出场：江烬（重伤，被追杀）、沈砚（旁观）
- 事件：江烬在破庙醒来，发现自己能看见别人的伤口
- 新设定：伤口可视（首次出现）
- 地点与组织：破庙（城西）、玄鸟司（追捕方）
- 伏笔：铜牌上的纹样（未解）
- 人物变化：江烬与沈砚由敌对转为互相利用
- 可引原句：「雨是从骨头缝里下进来的。」
```

空字段写 `- 新设定：无`，不要删行——Host 不校验内容语义（自动区的结构校验见 §6），但结构稳定让装配可预期。

`report.md` 固定三节：

```markdown
## 本次结论
- 读了 ch-0001–ch-0020（20 章，4.2 万字）；新增 14 条，更新 6 个文件

## 待确认
- 疑似单元：幽都副本（ch-0031–ch-0058），要不要建 arc？

## 没做
- ch-0012 第 3 节疑似重复，跳过
```

## 6. 自动区与合并

标记（一个文件最多一块）：

```markdown
<!-- motai:auto:begin -->
（墨台维护：可整体重算；作者手写的内容请放在这组标记之外）
<!-- motai:auto:end -->
```

应用算法（只认标记，不做三方合并）：

| 目标文件现状 | 应用动作 |
|---|---|
| 已有自动区 | 只替换区内内容，区外逐字不动 |
| 没有自动区（模板 / 旧文件） | 末尾追加 `## 识别补充` + 自动区 |
| 文件不存在 | 用暂存文件整份新建（新卡带 frontmatter） |
| 细纲文件 | 整文件写；已有细纲默认跳过，勾了「覆盖已有细纲」才动 |
| 暂存内容与现状一致 | 标「无变化」，默认不勾 |

规则：

- **AI 不删文件**；某层本轮没新东西就保留标记、区内写「（本轮无新增）」。
- 应用前 Host 校验每个暂存文件：必须恰好一个完整自动区（细纲除外），否则标「格式异常」且不可勾选。
- 路径校验：暂存路径必须能被 `assertDocPath` 接受，细纲必须落在 `plot/beats/` 下；越界一律拒绝。
- 应用 = 替换自动区 → 写回目标（走 service，更新 `book.json.updatedAt`）→ `commitSnapshot('分析：人物 ch-0001–ch-0020')`。
- 丢弃 = 删 run 目录，书内文件一字不动。

## 7. 五层契约

| 页签 | 读什么 | 产出（暂存路径） |
|---|---|---|
| 设定 | 底稿「新设定 / 地点与组织」+ 回读首次出现处 ±2000 字 | `world/rules.md`（分世界法则 / 力量或技术 / 社会与组织 / 地理，每条带 `[ch-0007]`）、`world/timeline.md`（按章一行真解）、`world/clues.md`（表：线索 / 埋设章 / 当前状态 / 预计结算） |
| 人物 | 底稿出场记录 + 回读首次出场与最近 3 次出场的对话 | `cast/index.md`（表：名字 / 定位 / tier / 首现 / 最近 / 出场章数）、新卡 `cast/char-0001.md`（frontmatter 带 `tier` 与 `aliases`）、已有卡只更新区内 |
| 情节 | 底稿事件链 + 回读卷首卷尾 | `plot/outline.md` 区内「已写部分实录」（按卷 → 章一行 + 主线/副线进度 + **与总纲的偏差**）、`plot/state-machine.md` 区内（每条线：当前阶段 / 最近触发 / 待引爆） |
| 细纲 | 单章正文快照全文（不走底稿） | `plot/beats/<卷>/<章>.md`，5–8 个 beat，每行 `- beat：目标 / 冲突 / 转折 / 结尾钩子`，末尾一句原文锚点 |
| 状态 | 底稿全部字段 | `state/facts.md`（只追加，带章号）、`cast-state.md`（整表重算）、`foreshadowing.md`、`hooks.md`、`tropes.md` |

细则：

1. **出处是硬要求**：写进文档的每一条都带 `[ch-0007]`；正文支撑不了的纯推测（"他可能是卧底"）不写进文档，只进 `report.md` 的「待确认」。
2. **人物卡文件名跟现有约定** `cast/char-NNNN.md`（4 位编号），不按人名命名；显示名取第一行 H1。
3. **tier 由 AI 初判**（出场章数 + 是否推动主线）写进 frontmatter；作者改过的 tier 在区外，不会被覆盖。
4. **不新建 `world/arcs/*`**：单元边界最容易瞎编。只在 `report.md` 里提「疑似存在单元…」。
5. **人物卡是长期档案，`state/cast-state.md` 是此刻状态**，两边不重复写同一件事。
6. **细纲例外**：它是"章级产物"而不是"全书汇总"，所以读正文快照直接产出，不用底稿。待办只有两种：**没有细纲文件**，或勾了「覆盖已有细纲」。章改过又没勾覆盖时，已有细纲原样保留（不会无限重排），本版不给"落后"标记。
7. **回读允许读 `chapters/`**：本批快照只覆盖本批章，人物首次出场之类的回读可以读书内 `chapters/` 下的任意章（只读，不改），以当前版本为准。装配仍以底稿为主，回读只用来补细节与引语。
8. **细纲页不显示深度选项**：它本来就读单章全文，深度没有可调的东西。

## 8. 界面

### 8.1 入口

- 每个 v2 内容页签顶部一个「识别」按钮，`title` 按层给一句话。
- 层为空（或只剩模板）时，列表位置放行动提示：「这一层还是空的——让墨台读一遍正文来生成？」
- 导入成功页多一行：「书已导入，要现在让墨台认识它吗？」→ 直接打开人物层识别。
- 页签顶部常驻小字：`已识别 20/120 章`（读 `manifest.coverage`，纯文本，不做按钮）。
- 页签上有未审阅的 run 时留一个小圆点，直到应用或丢弃。

### 8.2 识别对话框

```
范围   ○ 全部卷（38 章未分析）   ○ 某一卷（vol-02，22 章）
深度   ○ 标准   ○ 精读（子代理逐章细读，更慢）      ← 细纲页不显示这行
细纲   ☐ 覆盖已有细纲                              ← 仅细纲页
本次将处理 20 章 · 约 4.2 万字
                                  [取消]  [开始识别]
```

- 主按钮在该层 `pending === 0` 时置灰，提示「这一层已识别完」。
- 不提供"全书重算"：要重抽就改正文（hash 变，该层覆盖随之失效）或换精读档（档位变）；细纲则靠勾「覆盖已有细纲」。

### 8.3 运行中

- 按钮变 `识别中 7/20` + 细进度条，下一行 `正在读：ch-0007 雨夜`；装配阶段显示 `正在汇总人物`。
- 其他层的「识别」置灰并提示「人物层识别中」；**写作不受影响**。
- 「停止」= 软取消（没有会话中断接口）：写 `cancelledAt`，已产出的底稿保留，本轮暂存作废（只能丢弃，不能应用）。
- 刷新 / 离开再回来：进度从 Host 的 run 状态重建，不依赖前端内存；轮询按 run 状态走，**不套用写作回执那条 15 分钟上限**。
- `interrupted` 状态显示「这一轮没跑完」+「继续」+「丢弃」；继续 = 用同一个 run 再发一次请求，Agent 跳过已有底稿。

### 8.4 结果页

- 该页签临时切成第三种形态，取代列表；面包屑 `‹ 人物 · 识别结果`。
- 顶部：`读了 20 章 · 新增 14 条 · 更新 6 个文件 · 待确认 2 条`，可展开 `report.md` 全文（`pre-wrap` 文本即可，不渲染 Markdown）。
- 文件清单每行：路径 / 标签（新建 · 更新 · 无变化 · 跳过 · 格式异常）/ `+12 −3` / 勾选框；点一行展开**仅自动区内**的行级对照（复用 `src/core/textdiff.ts`）。
- 底部：「应用所选（N 个文件）」·「全部丢弃」。应用后回到列表并提示已更新；丢弃要二次确认。

## 9. 接口与类型

挂在现有 gated `/api/motai` 下，沿用 `route()` 约定。

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/analysis/status?bookId=` | 当前 run：状态、阶段、进度、暂存清单、`report` |
| POST | `/analysis/start` | `{ layer, volume?, depth, overwriteBeats? }` → `{ runId }`；已有 running run 时 409 |
| POST | `/analysis/continue` | `{ bookId, runId }`：把中断的那一轮再交给会话，已有底稿全部复用 |
| POST | `/analysis/cancel` | `{ bookId, runId }`，软取消 |
| GET | `/analysis/staged?bookId=&runId=&path=` | 单个暂存文件内容 + 目标现状（供对照） |
| POST | `/analysis/apply` | `{ bookId, runId, paths: string[] }` → `{ applied, commit }` |
| POST | `/analysis/discard` | `{ bookId, runId }`，删 run |
| GET | `/analysis/receipt?bookId=` | 分析会话最后一句话 |
| GET | `/analysis/coverage?bookId=` | 各层 `{ covered, pending, total, updatedAt }` |

`status.report` 上限 8 KiB，超出截断并带 `truncated` 标记；`apply` 拒绝 `ready` 以外的 run。

`status.done` = 本批中**已有有效底稿**的章数（复用旧底稿也算完成）；`phase` 派生：`done < scope.chapters` → `extract`，否则 `report` 未出现 → `assemble`，否则 `done`。

类型进 `src/core/types.ts`：

```ts
export type AnalysisLayer = 'world' | 'cast' | 'plot' | 'beats' | 'state'
export type AnalysisDepth = 'standard' | 'deep'
export type AnalysisPhase = 'extract' | 'assemble' | 'done'

export interface AnalysisStagedFile {
  path: string
  kind: 'create' | 'update' | 'noop' | 'skip' | 'invalid'
  added: number
  removed: number
}

export interface AnalysisStatus {
  runId: string | null
  layer: AnalysisLayer | null
  phase: AnalysisPhase
  state: 'idle' | 'running' | 'ready' | 'interrupted' | 'cancelled'
  scope: { chapters: number; words: number }
  done: number
  current: string | null
  staged: AnalysisStagedFile[]
  report: string | null
  createdAt: string | null
}
```

`src/core/analysis.ts`（新，纯函数，浏览器与 Host 共用）：

- `analysisRunDir(bookId, runId)` / `extractPath(chapterId)`
- `resolveScope(tree, manifest, layer, { volume, depth, limit, overwriteBeats })` → 本批章（顺序、该层覆盖、hash 失效、档位失效、卷过滤、20 章截断），并标出哪些章可直接复用底稿
- `spliceAutoRegion(target, staged)` → 新内容 / `{ kind, added, removed }`（纯文本，不落盘）
- `findAutoRegion(content)` / `hasWellFormedRegion(content)`
- `coverageOf(tree, manifest, layer)` → `{ covered, pending, total }`

## 10. Agent 侧

### 10.1 技能

新增 `skills/motai-analyze/SKILL.md`，随 preset 的 `customSkillDirs` 发布。它承载全部细则：两阶段纪律、底稿格式、自动区标记、出处要求、`report.md` 格式、五层各自的产出规则、禁改清单（不改正文、不改层文档本体、不建 arc、不 git 提交、只写 `.motai/analysis/`）。

### 10.2 请求提示（Host 拼，只有五个变量）

```
【识别任务】层=人物 · 范围=ch-0001–ch-0020 · 深度=标准 · 已有底稿跳过
快照：.motai/analysis/runs/<run>/chapters/    待抽清单：…/pending.txt
顺序：加载 motai-analyze → 逐章写底稿 → 装配到 …/files/ → 最后写 …/report.md
不要改 chapters/，不要改层文档本体，不要 git 提交。
```

`pending.txt` 每行用制表符分隔：`<章 id>` `TAB` `<标题>` `TAB` `<字数>` `TAB` `<快照相对路径>`。它让"这一批读哪几章"可断言。

### 10.3 档位

- 标准：主 Agent 顺序读快照（单章超 8000 字截断，保留首尾），逐章写底稿。
- 精读：每 4 章一个子代理并行抽底稿，主 Agent 只合并与装配；产出格式与标准档完全一致，所以两档可以混用、装配只有一套逻辑。

### 10.4 会话

- `ensureSession(bookId, slot)` 扩成两槽：`write` / `analysis`；`state.json` 增加 `analysisSessions: Record<bookId, sessionId>`。
- 分析会话同一个书目录、同一个 `motai-writer` 预设；投递前调用现有的 `assertSessionModel` 让这本书的模型生效。
- `agent/turn-stopping` 钩子按 cwd + sessionId 判定，给对应 run 写 `turnEndedAt`（现有钩子已在做按轮快照，这里只多一个分支）。

## 11. 失败与并发

| 情况 | 表现 |
|---|---|
| 没有章节 / 全书空章 | 按钮置灰：「先写或导入章节」 |
| 分析会话起不来（profile 无 `sessionController`） | 对话框报错，不建 run |
| 已有 running run | `/analysis/start` 409，界面已置灰 |
| Agent 半路停下 | `interrupted`，可「继续」或「丢弃」；已抽底稿保留 |
| 装配文件缺自动区 | 标「格式异常」，不可勾选，进「没做」 |
| 应用时目标文件被删 | 按"文件不存在"整份新建 |
| 应用时目标文件的自动区被作者改过 | 区内以暂存为准（界面提示一句），区外保留 |
| 识别期间作者改正文 | 本批读的是快照，不受影响；改动章下次 hash 失效重抽 |

## 12. 兼容

- **v1 老书**（`setting/` 布局）：不显示任何识别入口，接口返回空状态。
- **没有 action-cards / 没有 workspace 的 profile**：识别照常工作（它不依赖 action cards）；workspace 缺失时沿用现有 `bookWorkspace` 的报错路径。
- `.motai/analysis` 全删 = 回到"从没识别过"，书内文件不受影响。
- 现有「让墨台刷新状态」保留，文案改为「刷新本章」；识别是它的补课版，两者并存。

## 13. 测试与验收

测试：

1. 纯函数进 `smoke.mjs`：范围解析（层覆盖、顺序、hash 失效、档位失效、卷过滤、20 章截断、已有底稿复用）、自动区拼接（有区 / 无区 / 新建 / 标记缺失 / 重复标记）、apply 幂等、manifest 读写、coverage、旧 run 清理。
2. 接口：`start` 后测试直接写暂存文件与 `report.md` 冒充 Agent → `status` → `apply` → 断言文档内容与一条 git 提交。
3. UI smoke（`scripts/ui-smoke`）：空层 CTA、对话框、结果页勾选、应用后列表刷新。
4. 真机验收：导入一本真书 → 人物层跑 20 章 → 审阅 → 应用 → 卡片与索引可读、覆盖小字前进。

验收标准：

1. 30 万字 / 120 章的书，20 章一批能在一次对话里跑完并出可审阅结果。
2. 应用后索引与人物卡与正文一致，每条带章号；作者写在自动区外的段落逐字不变。
3. 中途停止或刷新页面，进度不丢；「继续」接着抽，不重读已抽章。
4. 全部丢弃后 `git status` 干净，书内文件一字未动。

## 14. 实现顺序

1. **P1 核心**：`layout.ts` 常量、`core/analysis.ts` 纯函数、`types.ts`、`manifest` 读写；smoke 断言。
2. **P2 宿主**：`ensureSession` 双槽、`analysisSessions`、四条只读接口 + start/cancel/apply/discard、快照冻结、`turn-stopping` 分支。
3. **P3 Agent**：`skills/motai-analyze/SKILL.md`、请求提示拼装、档位与子代理。
4. **P4 界面**：入口按钮、对话框、运行中、结果页、coverage 小字、导入后引导；i18n 中英补齐。
5. **P5 收尾**：README / DETAIL / CHANGELOG、`npm run check`、ui-smoke、真机验收。

## 15. 明确不做

- 不自动触发（不"写完 10 章自动识别"）；何时补课由作者点。
- 不建 `world/arcs/*`、不做文风层（`craft/style.md` 目前连页签都没有）。
- 不做跨书分析。
- 不做行级勾选：文件级应用，行级修改回编辑器。
- 不做分析会话的对话 UI，只给回执一句话 + `report.md`。
- 不做三方合并：自动区整体替换是唯一合并方式。
- 不做"全书重算"按钮：重抽由章节变化或档位升级自然触发。
- 不做成本/价格估算，只显示章数与字数。
