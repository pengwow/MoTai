# 墨台 · 自定义层（书骨架里的目录）设计

日期：2026-12-09
状态：已与作者确认方向（A：真正的自定义层），待实现
依赖：`2026-12-09-motai-skeleton-design.md`（书骨架）、`2026-12-09-motai-craft-merge-design.md`（四层）

> 现在骨架页只能在四个内置层里加文档（`world/` `cast/` `plot/` `state/`）。作者想加一个
> 「研究」「场次表」这种自己的目录，没有任何入口——而这正是"骨架"该管的事。

## 1. 目标与场景

**场景**（真实会出现的）：

| 场景 | 想要的目录 |
|---|---|
| 考据与引用（史料、原型、参考小说摘录） | `research/` |
| 剧本的场次表 / 分镜表（将来做剧本形态） | `scenes/` |
| 系列设定（同一个世界下的多本书共享） | `series/` |
| 人名、地名、术语表 | `glossary/` |

这些都不属于四层任何一层：塞进 `world/` 会污染真相层，塞进 `state/` 会被当成每章要更新的活文件。

**目标**：骨架里能新建一个目录（层），新书带上它；面板给它一个页签；Agent 知道它是干什么的；
语言/技能不因为"多了一层"而失效。

**不做**：识别填自定义层（分析层固定五个）、层内嵌套层、目录改名（只能改显示名）。

## 2. 层的定义：目录即层

```
<book|skeleton>/
  world/  cast/  plot/  state/     ← 内置四层（i18n 标题，语义固定）
  research/                        ← 自定义层
    _layer.json                    ← 可选声明：名称 + 一句用途
    index.md
    note-01.md
  chapters/                        ← 正文，永远不是文档层
  README.md                        ← 根文件，不是层
```

规则：

1. **一个顶层目录是文档层**，当且仅当它含有 `.md` 文件或 `_layer.json`。
2. `chapters/`、`plot/beats/`、`.motai/`、`setting/` 永远不是层；以 `.` 开头的目录忽略。
3. 内置四层不需要声明；自定义层的显示名与用途来自 `_layer.json`，没有就用目录名。
4. `_layer.json`：

```json
{ "title": "研究", "hint": "引用、考据、原型；写的时候按需翻，不进每章上下文" }
```

- `title` ≤ 24 字、`hint` ≤ 120 字；多余字段忽略；JSON 坏了整份忽略（退回目录名）。
- 它不是中心清单：每个目录自己声明自己，删目录层就没了，延续"目录就是唯一事实"。

## 3. 类型与纯函数（新文件 `src/core/layers.ts`）

```ts
export interface LayerView {
  id: string                 // 目录名，层 id
  title: string | null       // 自定义层来自 _layer.json；内置层为 null，由面板按语言命名
  hint: string               // 一句用途，进提示词与骨架页
  builtin: boolean
}
// 服务层用 `LayerInfo` 这个名字（就是 LayerView 的别名）。

export const LAYER_DECLARATION_FILE = '_layer.json'
export const MAX_CUSTOM_LAYERS = 4
export function isLayerId(id: string): boolean          // ^[a-z][a-z0-9-]{1,23}$
export function assertLayerId(id: string): string       // 拒绝保留字与非法字符
export function parseLayerDeclaration(raw: string | null, fallback: string): { title: string; hint: string }
export function describeLayers(layers: LayerInfo[]): string   // 提示词里的「这本书的目录」（提示词是中文，这里只出中文）
export function sortLayers(layers: LayerInfo[]): LayerInfo[]  // 内置在前（固定顺序），自定义按 id
```

`DocLayer` 仍表示内置四层（槽位表、内置文档骨架用它）；凡是"可能来自书的层"的地方改成 `string`：
`BookDocRef.layer`、`BookDocLayer.id`、`SkeletonDocRef.layer`。

`isLayerDirName(name)` 比 `isLayerId` 松：手写的目录名（大小写、中文）也算层，只拒绝会破坏路径的字符与保留字。
`isLayerId`（`^[a-z][a-z0-9-]{1,23}$`）只用于「新建层」对话框的输入。

## 4. 校验

- `assertDocPath(path)` **语义不变**：只认内置四层（骨架/槽位的内部使用照旧）。
- 新增 `assertDocPathShape(path)`（只验形状）与 `assertLayerDocPath(path, layers)`（形状 + 层表白名单）。
  服务层凡是"用户传进来一个路径"的地方都用后者：
  `readBookDoc` / `saveBookDoc` / `deleteBookDoc` / `contextDocPath` / `discoverDocs`。
- `applySkeleton` 的层表 = 骨架现有层 + 本次 payload 里带 `_layer.json` 声明的层；一份孤立的
  `random/x.md` 不能凭空造层。
- 层 id 校验：`^[a-z][a-z0-9-]{1,23}$`，保留字 `world` `cast` `plot` `state` `chapters` `setting` `.motai`。

## 5. 服务接口

| 位置 | 变化 |
|---|---|
| `MotaiState` / 新路由 | `GET /book/layers?bookId=` → `{ layers: LayerInfo[] }`（面板页签用，不读文档正文） |
| `listDocs` | 每层返回 `{ id, title, hint, builtin, docs }`；顺序：内置四层 → 自定义层 |
| `discoverDocs` | 遍历这本书的层表，而不是 `DOC_LAYERS`；排除 `plot/beats/` |
| `createBookDoc(layer)` | 自定义层也接受，`<layer>/note-NN.md`，空骨架用通用 note |
| `contextDocPath` | 路径形态先按层表校验；`style` 等短名不变 |
| `skeletonView` | 多返回 `layers: LayerInfo[]`（含自定义层，含空层） |
| `createSkeletonLayer({ id, title, hint })` | 建目录 + `_layer.json` + `index.md`；超上限 / id 冲突 / 保留字 → 拒绝 |
| `updateSkeletonLayer({ id, title, hint })` | 只改 `_layer.json`（显示名与用途），不动目录名 |
| `deleteSkeletonLayer(id)` | 内置层拒绝；自定义层连目录一起删（要二次确认） |
| `extractSkeleton` / `applySkeleton` | 走层表；自定义层的 `_layer.json` 也进提取清单与落盘 |
| `readCustomSkeleton` | 额外收集 `_layer.json`（不进文档列表，只有层元数据） |
| `writeSkeleton` / `createBook` | 目录由文件路径的父目录自动建（现状），`_layer.json` 随文件写入 |

## 6. 面板（右栏）

- 页签 = 设定 / 人物 / 情节 / 细纲 / 状态（内置，i18n）→ **自定义层**（`_layer.json` 的 title，
  超宽省略号）→ 版本。
- `Project` 进书时取一次 `/book/layers`；`memory.railTab` 的现有回退逻辑负责"层没了就回到设定"。
- 自定义层页 = 与设定同构的列表 → 文档页，**没有「识别」**（`isAnalysisLayer(layer)` 为假就不渲染
  覆盖率、识别按钮与识别对话框），也没有「刷新本章」（那是 state 专属）。
- 页签宽度：7 格（+1 层）在 300px 放得下，260px 要横向滚；8 格在 300px 就滚。页签条已经是"滚动区 +
  钉住的折叠按钮"，所以不会把按钮挤掉。骨架侧软上限 **4 个自定义层**。
- 页签上的层名按宽度省略（CSS），存储仍是完整的 24 字以内，不截断。

## 7. 提示词与技能

agent 现在靠写死的四层目录认识这本书。改法：

1. **写提示词按书生成**（`buildWritePrompt`）：新增一段「这本书的目录」，由 `describeLayers` 生成：

```
这本书的目录（一层一类文档，先读 README 的分工，再按需取用）：
- world/（设定）：世界规则、文风纪律、真相时间线、线索账本、卷弧
- cast/（人物）：人物索引，一人一卡的人物卡
- plot/（情节）：全书总纲、情节线状态机、每章细纲
- state/（状态）：已确立事实、人物状态、伏笔、钩子、桥段
- research/（研究）：引用、考据、原型；写的时候按需翻，不进每章上下文（自定义层）
- chapters/：正文，一章一个文件，文件名前缀是章序号
```

内置层的用途来自 `layers.ts` 的常量（与 README 种子保持一致）；自定义层来自 `_layer.json`。
2. **写作协议（preset）不再写死四层**：改成"这本书实际有哪几层，每次提示里会给出层表，以它为准；
   `world/` `cast/` `plot/` `state/` 与 `chapters/` 是骨架必带的；作者可以加自定义层，往那些层写之前
   先读它的 `_layer.json` 与 README，不要凭空造目录"。
3. **`motai_context`**：路径形态接受层表里的自定义层（工具描述里补一句）。
4. **三个技能**：把"四层"改成"分层目录"，并加一句"自定义层按它的 `_layer.json` 与 README 分工使用，
   它们不在识别范围"。

## 8. 骨架页（设置 → 书骨架）

- 列表分组由 `skeletonView.layers` 决定：内置四组 + 自定义组（按 id 排序），空层也显示（"这一层还没有
  文档"）。
- 顶栏动作：`新建文档`（现有下拉，层选项 = 全部层，含自定义）＋ **`＋ 新建层`**；
  每个自定义层的组头右侧有 `⋯`：改名/用途（`_layer.json`）、删除层。
- 新建层对话框：目录（ASCII，实时校验）、名称（默认同目录名）、用途（一句）。确认后建目录 +
  `_layer.json` + `index.md`，并停在那一层的空列表上。
- 删除层：二次确认，文案写明"这一层的文档会一起从骨架删除；已经建好的书不受影响"。内置层没有删除入口。

## 9. 兼容与边界

- 已建的书：没有自定义层就是四层，行为与现在完全一致；不迁移、不推送。
- 手写的目录：书里出现一个含 `.md` 的未知顶层目录，它**自动成为一层**（标题 = 目录名），不会再有
  "文件在、面板看不见"。作者可以补一份 `_layer.json` 给它中文名。
- 骨架里有、书里没有：层只在建书时落地，与其它骨架文档一致。
- 自定义层的文档：不进识别、不进写提示词的正文（只有层表里的一行说明），要读就 `motai_context` 或文件工具。
- 上限：骨架最多 4 个自定义层；书侧不设上限（手写目录多的书靠页签滚动），骨架超限时新建被拒并说明原因。

## 10. 测试

- `scripts/smoke.mjs`
  - 纯函数：`isLayerId` / `assertLayerId`（保留字、大写、下划线、超长）、`parseLayerDeclaration`
    （坏 JSON 退回目录名、超长截断）、`describeLayers`（内置 + 自定义各一行）、`sortLayers`。
  - 骨架往返：新建层 → 建书 → 目录、`_layer.json`、`index.md` 都在 → `listDocs` 有这一层（title/hint 正确）
    → `saveBookDoc({path:'research/note-01.md'})` → `createBookDoc('research')` 编号正确。
  - 校验：层表外的路径被拒（`random/x.md`）；内置层仍走 `assertDocPath`；保留字 id 被拒；第 5 个自定义层
    被拒。
  - 骨架提取/应用：书里自定义层 → 预览含 `research/index.md` 与 `_layer.json` → 应用 → 新书带上。
  - 提示词：`describeLayers` 的输出里含自定义层那一行。
- `scripts/ui-smoke/`
  - 骨架页：`＋ 新建层` → 填目录/名称/用途 → 列表出现新组（含"这一层还没有文档"）→ 新建文档落在这一层。
  - 面板：带自定义层的书（stub）显示 7 格页签、点进去有文档列表、没有「识别」；260px 时页签可滚且折叠
    按钮仍在。
- 文档：FEATURES（骨架与右栏两节）、DATA（目录树 + `_layer.json`）、DETAIL×2、CHANGELOG、HTTP（新路由）。

## 11. 分两阶段落地

- **阶段一（骨架之外的骨架）**：层模型、路径校验、`/book/layers`、`listDocs`、动态页签、提示词按书生成、
  技能措辞、提取/应用带 `_layer.json`。做完这一阶段，**手写一个目录**就已经能用（标题是目录名）。
- **阶段二（骨架页的创建入口）**：`＋ 新建层`对话框、层设置（改名/用途）、删除层、空层显示。

两阶段各自可独立验收；阶段二失败不影响阶段一（手写目录仍是合法用法）。

## 12. 工作量与风险

- 新文件 `src/core/layers.ts`；改动 `layout.ts`（保留 `DocLayer`，导出层常量）、`types.ts`、`docs.ts`、
  `skeleton.ts`、`service.ts`（层表、6 个骨架方法、路径校验、提取/应用）、`host/index.ts`（3 条新路由 +
  提示词）、`preset/index.ts`、三个技能、`client`（api/rail/project/skeleton/i18n）。
- 最大风险是**路径校验的松动**：所有"用户传路径"的入口必须走层表校验，不能留一条只验形状的口子
  （测试里点明 `random/x.md` 的拒绝）。
- 第二风险是**提示词膨胀**：层表最多 9 行（4 + 4 + chapters），可以接受；`hint` 限 120 字。
