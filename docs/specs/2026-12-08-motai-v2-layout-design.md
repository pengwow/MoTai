# 墨台 v2 分层书结构 — 设计（B 范围）

日期：2026-12-08
状态：已与作者确认（磁盘契约 / 只放空骨架 / B 范围），已实现，随 `0.1.0-rc.1` 发布
取代：`2026-12-08-motai-design-v0.3.md` §7.1 的目录布局（老书的 `setting/` 布局仍保留）

> 本文的「v2」指**磁盘布局的代次**（`book.json` 里 `schemaVersion: 2`），不是版本号：
> 六层书目录属于 `0.1.0-rc.1` 这一版，没有单独的 v2 发版计划。

## 1. 目标与范围

现在一本书只有 `chapters/` 与 `setting/`（`outline.md` / `progress.md` / `character-states.md` /
`style.md` / `lore/` / `beats/`）。问题不在文件多少，而在于**把两类东西混在一个目录里**：

- **真相层**：世界观规则、真相时间线、线索账本、单元（副本）A/B 双面设定——大部分时间不变。
- **活状态层**：已确立事实、人物当前状态、伏笔、钩子、桥段——每写完一章都要动。

混在一起的后果是 Agent 与作者都分不清“这条该锁死”还是“这条该更新”。同时“角色”只有一个
`character-states.md` 表格，装不下一人一卡的档案。

本设计把书目录改成**分层结构**（世界 / 人物 / 情节 / 状态 / 章节 / 规范），新建书一次落盘整套骨架，
界面与提示词随之适配。

范围（B）：

1. 磁盘契约（ASCII 路径）+ `schemaVersion: 2`。
2. `createBook` 按模板生成整套文件骨架与导航 `README.md`。
3. 右侧栏页签适配：设定 / 人物 / 情节 / 细纲 / 状态 / 版本。
4. Agent 提示词按新骨架注入，技能里加“每章落定更新活状态文件”的纪律。
5. v1 老书完全不受影响（读写两套路径并存）。

不做（C，留待以后）：

- 老书迁移到 v2。
- 题材预设（示例内容 / 多套骨架）。
- 单元视图的 A/B 分屏（一个文件里两节，够用）。
- 线索/伏笔的自动解析与结算面板（Agent 写文件，界面只负责读与改）。

## 2. 磁盘契约

路径**全部 ASCII**；中文标题写在每个文件第一行 H1。

```
<书目录>/
├── book.json                     # 插件元数据（schemaVersion: 2）
├── README.md                     # 工程导航：六层各放什么、先读哪个、哪些每章要改
├── world/                        # ① 设定 · 真相层
│   ├── rules.md                  #   世界观规则
│   ├── timeline.md               #   真相时间线（各单元真解索引）
│   ├── clues.md                  #   线索账本（主线 / 单元独立结算）
│   └── arcs/                     #   单元（副本 / 门派 / 案件…）A 面 + B 面
│       └── arc-01.md
├── cast/                         # ② 人物
│   ├── index.md                  #   S/A/B/C 分层索引
│   └── <slug>.md                 #   一人一卡（frontmatter: tier/aliases）
├── plot/                         # ③ 情节骨架
│   ├── state-machine.md          #   多线状态机（蓄势→触发→升级→高潮→收束）
│   ├── outline.md                #   三卷总纲
│   └── beats/<卷>/<章文件名>.md  #   每章细纲（沿用镜像机制）
├── state/                        # ④ 活状态层（每章落定要更新）
│   ├── facts.md                  #   已确立事实（锁死，改动必须记章号）
│   ├── cast-state.md             #   人物活体状态
│   ├── foreshadowing.md          #   伏笔清单
│   ├── hooks.md                  #   钩子清单
│   └── tropes.md                 #   桥段记录
├── chapters/                     # ⑤ 正文
│   ├── _template.md              #   章节模板（frontmatter + 正文骨架）
│   └── vol-01/ch-0001-第一章.md
├── craft/                        # ⑥ 规范
│   └── style.md                  #   文风纪律
└── .motai/                       # 插件私有（stats / state / covers），可删
```

不变的约定：

- 章节文件名仍是 `ch-<4 位序号>-<标题>.md`，卷目录仍是 `vol-01`：现有排序、镜像、导入分章都依赖它。
- 细纲仍在 `plot/beats/` 下按章路径镜像（`chapters/chapters` 之外前缀替换为 `plot/beats`）。
- `.motai/` 下仍是派生数据（`stats.json` / `state.json` / `covers/`），删掉不丢内容。

新增约定：

- `cast/<slug>.md` frontmatter：`tier: S|A|B|C`、`aliases: []`。缺 `tier` 的归“未分层”。
- `world/arcs/arc-NN.md` 正文固定两节：`## A 面 · 读者视角`、`## B 面 · 设定真相`。
- `state/facts.md` 每条事实必须带章号锚点，格式：`- [ch-0007] 事实……`。

## 3. 新建书流程

`createBook`（v2）：

1. 建目录：`world/arcs`、`cast`、`plot/beats`、`state`、`chapters/vol-01`、`craft`、`.motai/covers`。
2. 写 14 份模板文件（空骨架 + 斜杠提示，见 §4）：`README.md`、`world/{rules,timeline,clues}.md`、
   `cast/index.md`、`plot/{state-machine,outline}.md`、`state/{facts,cast-state,foreshadowing,hooks,tropes}.md`、
   `craft/style.md`、`chapters/_template.md`。
3. 建第一章 `chapters/vol-01/ch-0001-第一章.md`（正文留空，和 v1 一致；`chapters/_template.md`
   是给作者和 Agent 复制的骨架，不往正文里塞提示）。
4. `book.json` 写 `schemaVersion: 2` 与既有字段（封面、顺序、模型……）。
5. `.gitignore` 同 v1（`.motai/`、`*.tmp`、`.DS_Store`）。

`importBook`（导入既有书稿）同样按 v2 骨架落盘：正文按分章结果写进 `chapters/`，其余模板照写。
新建书表单只加一行只读提示：“将按 v2 骨架初始化 15 个文件（含第一章）”，不增加选择项。

## 4. 模板内容原则

只放**空骨架 + 提示**，不放示例设定（作者已确认）。每个文件形态：

```markdown
# 世界观规则

> 这一层是真相：读者暂时看不到，Agent 写的时候必须遵守。

## 一、世界基本法则

- （写死规则，例：……）
```

`state/*.md` 的提示要写清“谁改、什么时候改、改完记什么”，例如 `facts.md`：

```markdown
# 已确立事实

> 锁死。每加一条都要带章号锚点；要改必须在这一行后面写“改于 ch-00xx：……”。

- [ch-0001] （已发生且不可翻供的事实）
```

模板分中英两套（书语言按 `createBook` 的 locale），文件名不变。

## 5. 核心模型变更

`src/core/layout.ts` 增加 v2 常量（v1 常量保留给老书）：

```ts
export const WORLD_DIR = 'world'
export const ARCS_DIR = 'world/arcs'
export const CAST_DIR = 'cast'
export const PLOT_DIR = 'plot'
export const PLOT_BEATS_DIR = 'plot/beats'
export const STATE_DIR = 'state'
export const CRAFT_DIR = 'craft'
export const README_FILE = 'README.md'
export const CHAPTER_TEMPLATE_FILE = 'chapters/_template.md'
export const LAYOUT_V2 = 2
```

`core/service.ts`：

- `bookLayout(meta)` → `1 | 2`，由 `meta.schemaVersion` 判定。
- `createBook` / `importBook` 按 §3 落盘。
- `beatsPath(chapterId, layout)`：v2 → `plot/beats/…`，v1 → `setting/beats/…`。
- 新增文档枚举 `DocSlot`（固定槽位）与 `listDocs(bookId)`（固定槽位 + 动态 `world/arcs/*`、`cast/*`）：
  ```ts
  type DocLayer = 'world' | 'cast' | 'plot' | 'state' | 'craft'
  interface BookDocRef { layer: DocLayer; path: string; slot?: DocSlot; title: string; exists: boolean }
  ```
- 读写：`readDocByRef(bookId, ref)` / `writeDocByRef(bookId, ref, content)`；路径必须落在该层的允许目录内
  （`assertDocPath`），v1 槽位走原来的 `setting/*`。
- 每类文档有大小上限 256 KiB（沿用 `STATE_DOC_MAX_BYTES`）。

## 6. HTTP 接口

保持现有 `/doc`、`/doc/save`、`/doc/append` 的 v1 语义（老书与老客户端行为不变），新增：

- `GET /docs?bookId=` → `{ layout, layers: [{ layer, docs: BookDocRef[] }] }`（v2；v1 返回
  `{ layout: 1, layers: [] }`）。
- `/doc?bookId=&slot=world.rules`、`/doc?bookId=&path=world/arcs/arc-01.md`（两者取一）。
- `/doc/save` 同样接受 `slot` 或 `path`。

新书建新文档（`world/arcs/arc-02.md`、`cast/<slug>.md`）走 `path` 形态，由客户端拼文件名。
「每轮自动快照」照旧：所有写入都在书目录里，git 会记录。

## 7. 界面（右侧栏）

v2 书显示六格：

| 页签 | 数据 | 交互 |
|---|---|---|
| 设定 | `world/` 固定三份 + `arcs/*` | 列表点开 → Markdown 编辑器（沿用现有文档编辑器） |
| 人物 | `cast/index.md` + 卡片按 `tier` 分组 | 同上；卡片显示 tier 徽标 |
| 情节 | `plot/state-machine.md`、`plot/outline.md` | 同上 |
| 细纲 | `plot/beats/**` | 现有细纲视图不动 |
| 状态 | `state/` 五份 | 列表 + 编辑器；顶部「让墨台刷新状态」按钮 |
| 版本 | git | 不动 |

v1 书保持现在的六格（资料 / 大纲 / 细纲 / 进度 / 角色 / 版本），不显示空的新页签。

「让墨台刷新状态」= 以 `mode: 'state'` 投递一句固定提示（带当前章号），Agent 按
“已确立事实 → 人物状态 → 伏笔 / 钩子 → 桥段”顺序更新 `state/` 下五份文件；行为与续写一致：不跳页、
就地回执、Agent 改完客户端自动同步。

## 8. Agent 侧

`buildWritePrompt`（v2 书）：

- **总是注入**：`README.md` 导航摘要（六层各一行）、`state/` 五份活文件全文（短）、`plot/outline.md`（前 4000 字）、
  `world/rules.md`（前 2000 字）、`cast/index.md`。
- **按需自取**：其余 `world/*`、`world/arcs/*`、`cast/*.md`、`plot/state-machine.md`——提示里给一句
  “真相层在 world/，写某个单元时再读对应 arc”。
- `beats` 模式写入路径改为 `plot/beats/…`。
- 结尾纪律：本章落定后更新 `state/facts.md`（只追加、带章号）、`cast-state.md`（只改有变化的行）、
  `foreshadowing.md` / `hooks.md`（新增或结算）、`tropes.md`（用的是哪条桥段）。
- 技能 `motai-workflow` / `motai-craft` 同步这条纪律，并指向 README 导航。

## 9. 兼容

- v1 书（`schemaVersion: 1` 或无该字段）：所有路径函数保持原样；`/docs` 返回空层；
  细纲仍在 `setting/beats/`；提示词仍注入 `setting/outline.md` 等。
- `readTree` 不关心布局（章节只认 `chapters/`），只有文档类接口分支。
- 现有两本老书（望春台、长夜将尽）不动，作者随时可让我做 C 迁移。

## 10. 测试

`scripts/smoke.mjs` 增补：

1. `createBook`（v2）落盘：14 份模板 + 第一章 + `book.json` `schemaVersion: 2`；路径全 ASCII（正则断言）。
2. `listDocs` 返回六层；`world/arcs` 与 `cast/` 动态发现；新建 `arc-02`、`cast/x.md` 后能列出来。
3. `readDocByRef` / `writeDocByRef` 往返；越界路径（`../`、绝对路径、`chapters/` 内）被拒。
4. `beatsPath` 在 v1 / v2 下分别指向 `setting/beats/` 与 `plot/beats/`。
5. v1 书的 `readDoc('outline')` 仍读 `setting/outline.md`；`/docs` 返回 `layout: 1`。
6. 导入书稿（`importBook`）也落 v2 骨架。

## 11. 文档

- `README.md` 增加“书目录长什么样（v2）”一节与目录树。
- `docs/DETAIL.zh.md` / `docs/DETAIL.md` 的“数据放哪”换成 v2 树，并补一句“老书仍是 v1 布局”。
- 本文件为设计记录；实现顺序见下。

## 12. 实现顺序

1. **P1 骨架**：`layout.ts` 常量 + 模板文件 + `createBook` / `importBook` + `bookLayout` / `beatsPath(layout)` + smoke 断言。
2. **P2 界面**：`/docs` 路由 + 文档读写按 slot/path + 右侧栏六个页签。
3. **P3 Agent**：提示词与技能纪律；`mode: 'state'`。
4. **P4 收尾**：README / DETAIL 文档、CHANGELOG、全量 `npm run check`、真机验收（新建一本书）。
