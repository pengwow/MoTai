# 墨台 · 文风纪律并入设定层设计

日期：2026-12-09
状态：已与作者确认，待实现
取代：`2026-12-09-motai-rail-craft-design.md`（那一版给 `craft/` 加了第 7 个页签）

> 结论先说：**文风不是一层**。它是一份"写前须知"，和世界观规则同属设定层；`craft/` 目录取消，
> `craft/style.md` 改到 `world/style.md`，右栏回到六格。

## 1. 为什么一份就够

真实写作里会写到"文风"的地方，全部落得进一份文档：

| 写作场景 | 落到哪 |
|---|---|
| 禁用词、口头禅、视角纪律、描写尺度、句长与节奏 | 一份《文风纪律》 |
| 多卷风格漂移（卷一冷硬、卷二抒情） | 同一份里分「卷一 / 卷二」小节——拆开反而比不出差异 |
| 特殊章节体例（书信体、调查报告、番外剧本体） | 同一份的「体例」节，或那一章的细纲 |
| 不同 POV 的语感 | 人物卡（一人一卡写"他怎么说话"），不是文风文档 |
| 平台 / 编辑的硬性规范（AI 味、敏感词） | 同一份 |

多份反而有害：写提示词只注入其中一份的前 1200 字，第二份就成了"写了没人读"。

分层的意义是"这一层会长出很多文档、需要浏览和管理"（world 有规则 / 时间线 / 线索 / 卷弧，cast 一人一卡，
plot 有总纲 / 状态机 / 细纲，state 五份活文件）。`craft/` 永远只有一份，它和 `README.md` 一样，是**书级文档**
而不是一层——单独占一格，等于让一页纸管理一个目录。

## 2. 磁盘与层模型

- `DOC_LAYERS` 从五层变**四层**：`world` / `cast` / `plot` / `state`（`chapters/` 仍是正文目录，不是文档层）。
- `craft/` 从 `DOC_LAYER_DIR`、`assertDocPath` 里移除：新的 `craft/x.md` 会被路径校验拒绝，不再产生
  "存在但面板看不见"的文件。
- 文风纪律新路径：**`world/style.md`**；槽位 `craft.style` → **`world.style`**（面板与 `motai_context` 用它）。
- 目录树（v2 新书）：

```
<book>/
├── world/     rules.md、style.md（文风纪律）、timeline.md、clues.md、arcs/
├── cast/      index.md + 一人一卡
├── plot/      outline.md、state-machine.md、beats/
├── state/     facts、cast-state、foreshadowing、hooks、tropes
├── chapters/  正文 + _template.md
└── README.md  工程导航（不属于任何一层，从书名行 ⋯ 打开）
```

## 3. 提示词

- `CONTEXT_DOC_ALIASES.style` 改指 `world.style`；`motai_context` 仍认 `style` 这个短名。
- 写提示词的分层注入不变：`README.md` 前 1600 字、`world/rules.md` 前 2000 字、`world/style.md` 前 1200 字
  （标签「文风纪律（硬约束，写前对一遍）」）、`cast/index.md`、`state/` 五份。
- 文档不存在时整段省略（现状）。

## 4. 面板

- 右栏回到**六格**：设定 / 人物 / 情节 / 细纲 / 状态 / 版本；`rail_craft`、craft 专用提示与
  `useAnalysisRun` 的可空 layer 一并撤掉（每一层都能识别了）。
- 文风纪律就在**设定页的列表里**（`world/style.md`，可选级：删掉后留一行灰的、可恢复），点开是同一套
  「先读后编辑」文档页；「＋ 新建」照旧只造 `note-NN.md`。
- **保留**页签条的结构修复（滚动区 + 钉在滚动区外的折叠按钮）：六格在 260px 最小宽度下也放得下，
  折叠按钮不会再滚走。页签内边距保持收紧后的 6×4px（六格时两侧还有余量）。
- 书名行 `⋯ →「工程导航…」`（上一版加的 README 弹层）保持不变。

## 5. 书骨架

- 默认骨架仍是 **14 份**，只是其中一份换路径：`craft/style.md` → `world/style.md`，级别仍是**可选**
  （没有任何协议按死它）。
- 骨架页的层分组从七组变**六组**（导航 / 设定 / 人物 / 情节 / 状态 / 章节），「文风」组消失，
  `world/style.md` 就排在设定组里。
- 「新建文档」的层下拉只剩四层（world / cast / plot / state）。
- 库骨架目录里如果还留着上一版的 `craft/style.md`：读取时被路径校验忽略（不迁移、不报错），作者可以自己删。

## 6. 兼容

- **已建的书**：`craft/style.md` 不再出现在任何列表；你说过老书手删，不做迁移、不做删除。
- **老书（v1）**：`setting/style.md` 仍然只能被 `motai_context` 读到，面板照旧没有入口（与本次无关）。
- **README 种子**：中英两版都从"六层"改成"五层"，`world/` 那一行加「文风纪律」，并把它列进「写作前先读」。

## 7. 测试

- `scripts/smoke.mjs`：骨架清单换成 `world/style.md`；`listDocs` 四层；`createBookDoc` 用 `state` 证明非槽位
  文档也能被列出来（原来用 craft）；发现逻辑的 `craft/note-01` 改成 `state/note-01`；preset 的 `style` 别名
  断言改指 `world/style.md`。
- `scripts/ui-smoke/`：`layers` 断言六格、设定页有「文风纪律」且能进编辑态、`⋯` 里的工程导航仍可打开；
  `resize` 改回六格（260px 不溢出、折叠按钮在栏内）。
- 文档：FEATURES / DATA / DETAIL×2 / CHANGELOG / 设计稿索引。

## 8. 不做

- 迁移已建书（含今天新建的 v2 书）里的 `craft/style.md`。
- "按章注入不同语感 / 按章切换文风文档"：那要先有按章注入能力，到那时再谈多份。
- 识别产文风（AI 从正文反推"你实际在用的语感"）：方向可以做，但产出的应是**建议**，不是直接改这份纪律，
  留到下一版。
