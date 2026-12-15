---
name: motai-start
description: 开书引导——新书刚建好时，按作者在「引导创建」里留下的定位、故事核、主角、世界观与大纲，把空骨架扩写成可用的世界规则、人物卡与总纲。任务行含「【开书引导】」，或作者说「按设定开书 / 搭骨架」时使用；它只搭骨架，不写正文。
---

# 开书引导

这一次是建库，不是续写：把 `.motai/guide.json` 里作者的选择，落成这本书的
`plot/outline.md`、`world/rules.md`、`cast/`、`world/style.md`、`plot/state-machine.md`、
第一章细纲与 `state/` 的初始几行。**`chapters/` 正文一个字都不写**。

## 1. 先读

1. `.motai/guide.json`：`{ version, locale, createdAt, guide }`。`guide` 是作者的选择，
   `locale` 决定这次写出来的文档用中文还是英文——用书里种子文档已有的标题语言，
   不要中英混排。作者填的字段照抄，不改写、不翻译。
2. `README.md`：这本书的层表与分工。
3. `plot/outline.md`、`world/rules.md`、`cast/index.md`、`world/style.md`：只读要填的那几节，
   保留现有标题与结构；种子文档是空模板，不是例子。

字段对照（`guide` 里存的是稳定枚举，写进文档时翻成人话）：

| 字段 | 枚举 → 写法 |
| --- | --- |
| `scene` | short 短篇 / novella 中篇 / serial 长篇网文 / fanfic 同人 |
| `length` | short 短（3k–30k）/ medium 中（30k–100k）/ long 长（100k+） |
| `pov` | first 第一人称 / third-limited 第三人称限知 / third-omniscient 第三人称全知 / multi 多视角 |
| `temperature` | 1 平稳日常 / 2 轻推进 / 3 紧绷对峙 / 4 高潮爆发 / 5 彻底失控 |
| `outline.structure` | three-act 三幕式 / four-beat 起承转合 / webnovel 网文式 |
| `fanfic.kind` | extend 延展 / sequel 续写 / if IF 分支 / au AU / cp CP / crossover 联动 / oc OC |
| `fanfic.cp` | canon 官配 / semi-canon 官推 / fandom 圈内共识 / original 原创 |

作者没填的字段是「留空」，不是「没看见」：按类型给一个克制的建议，并在句末标
`（建议，可改）`；连建议都不该编的地方写 `（待定）`。

`guide.skipped` 是作者勾了「这一步交给 Agent」的步骤（`position` / `story` / `world` / `outline`）。
这些部分**不要追问**：

- `position` 跳过了：`genre` 可能为空；只补**空着**的项，作者已经选的场景 / 篇幅 / 视角 / 温度照用。
  按书名、作者给的标签与简介，提一个类型（或其它空项），写进 `plot/outline.md` 的定位并标
  「（建议，可改）」；后面的步骤按这个建议继续。
- `position` 跳过、又是同人且 `fanfic.source` 为空：原著作品无法从书名推断，这是唯一值得问的一次；
  问完按回答写，作者不答就写「（待定）」并继续。
- `story` / `world` / `outline` 跳过了：对应文档写成建议或「（待定）」，不编事实、不编事件。
- 只有**主角姓名**也缺、且作者没有留任何人名时，才用 `ask_user_question` 问一次；问完继续。

## 2. 落盘顺序

一次做完，不要每写一份就停下来问。只有**主角姓名与类型都缺**时才用
`ask_user_question` 问一次（“主角叫什么？也可以让我按类型提一个”），问完继续。

### ① 定位与总纲 → `plot/outline.md`

- 「〇、定位」逐行填：场景 / 篇幅 / 类型 / 视角 / 温度 / 同人（仅同人）。
- 「一、一句话故事」把 `story.want`（要什么）、`story.obstacle`（谁拦着）、
  `story.stake`（输了会怎样）合成一句；`story.conflict` 若与世界观的核心冲突不同，
  在句后补一行「核心冲突：…」。
- 「二、三卷总纲」按 `outline.volumes` 填三行；`outline.structure` 决定措辞
  （三幕式写「建立 / 对抗 / 解决」，起承转合写「起 / 承 / 转 / 合」，网文式写
  「金手指与前 10 章兑现 / 每 30–50 章一个小弧 / 循环破境」）。
- 短篇（`scene=short`）把三卷改成五场：卷名写「第 1–2 场」「第 3–4 场」「第 5 场」，
  `outline.volumes` 仍按三项理解；五场之外不另加卷。
- `outline.endState` 写进第三卷的「结尾状态」；没有就写「（待定）」。
- `plot/outline.md` 末尾的「章节细纲索引」保持原样，不要改。

### ② 世界观 → `world/rules.md`

按模板五节写，不换标题：

1. **核心冲突**：`story.conflict`，若为空则从 `story.want / obstacle` 反推一句。
2. **物理层**：`world.physics` 写来源 / 方式 / 边界；`world.cost` 写代价与承担者。
   作者只给了一个词（如「灵气」）时，补齐「怎么用、用到哪、用过头会怎样」，并标建议。
3. **社会层**：`world.society` 写权力、阶层、律法、日常文化里**承载主要冲突**的那一层。
4. **约束层**：`world.taboo` 写绝对禁区；补一条「破例的条件与代价」。
5. **单元索引**：保持原样；不要为这本书新建 `world/arcs/` 文件，除非作者在 brief 里点名一个单元。

规则要可执行：写「用一次折三年寿元」，不写「力量令人敬畏」。

### ③ 主角卡 → `cast/char-0001.md` + `cast/index.md`

- 路径用 `cast/` 下第一个空号（新书就是 `char-0001.md`；ASCII，和墨台「新建人物」一致）。
- frontmatter 固定：

  ```
  ---
  tier: S
  aliases: []
  ---
  ```

- 正文五维（标题照模板）：
  1. **基本身份**：`protagonist.name`、`identity`；年龄 / 性别 / 记忆锚点没给就写「（待定）」。
  2. **核心性格**：`drive` 写核心驱动；从驱动与 `story.stake` 反推「价值锚 / 恐惧与执念 /
     冲突下的第一反应」，标建议。
  3. **灵魂场域**：`protagonist.never` 按行拆成铁律；不足 3 条就按驱动补到 3–5 条，标建议。
     每条写成「在 X 情况下他一定会 Y」或「任何情况下他都不会 Z」，不要写成形容词。
  4. **语言指纹**：`speech` 拆成句形 / 口头禅 / 禁忌词 / 生气的表现；没给就按身份给一组建议。
  5. **关系与弧线**：从 `outline` 推首次出场与成长目标（从什么状态到什么状态）。
- `cast/index.md` 的 S 行改成：姓名、`cast/char-0001.md`、驱动哪条线；其余行保持「（待补）」。
- `story` 或 `position` 被跳过、又没有给出姓名时：从书名 / 简介提一个名字（或写「（待定）」）并标建议，
  不要为了一个名字停下来追问；确实一个人名都提不出时才用一次 `ask_user_question`。

### ④ 配角（只做 brief 里提到的人）

- 作者在 `story` / `world` 里点名的人，才建卡：A 级五维齐全、灵魂场域 3–4 条；
  B 级身份 + 核心性格 + 语言指纹；C 级一个记忆钩子 + 一句话。
- 没点名就不造人，`cast/index.md` 的 A/B/C 行留「（待补）」。
- 配角卡路径顺延 `cast/char-0002.md`……，并在索引里登记。

### ⑤ 文风与温度 → `world/style.md`（可选文档）

书里没有这份就跳过，不要为了引导新建。有就填：

- 温度档：按 `temperature` 写档名 + 句子长度 + 节拍配比（与 `motai-craft` 的表一致）。
- 概述与完整戏剧化约 3:1；同时间同地点不切场景。
- 类型取向：按 `genre` 写一行这本书要拧的旋钮（喜剧加码 / 恐怖不可见 / 仙侠抬语言与宿命 /
  悬疑给公平线索 / 言情演而不说 / 科幻规则自洽 / 现实克制留白）。
- 禁用词与禁用腔：保留模板里作者可改的位置，不替作者写死。

### ⑥ 情节线 → `plot/state-machine.md`（可选文档）

书里有就填「各线现状」三行：主线 / 感情线 / 悬念线，阶段按 `outline.structure` 与第一卷目标给；
「下一步」只写作者给过的目标，不编事件；「收束条件」写什么算结束。没有这份文档就跳过。

### ⑦ 第一章细纲 → `plot/beats/vol-01/<章文件名>.md`

- 用 `motai_structure` 的 `tree` 找到第一章的 `chapterId`，细纲路径与它镜像：
  `chapters/vol-01/ch-0001-第一章.md` → `plot/beats/vol-01/ch-0001-第一章.md`。
- 写 5–8 个 beat，每行：`- beat：目标 / 冲突 / 转折 / 结尾钩子`。
- 第一个 beat 接 `story.firstHook`；没有就用第一章要抛的悬念。
- 不写正文，不改 `chapters/`。

### ⑧ 初始状态

- `state/cast-state.md`：主角一行（位置 / 已知与未知 / 当前目标 / 对主角的关系 / `ch-0001`）；
  作者给了配角就各加一行，没给就只留主角。
- `state/hooks.md`：写第一条钩子（`story.firstHook` 或第一章细纲的结尾钩子），标类型与 `ch-0001`。
- `state/facts.md`、`state/foreshadowing.md`、`state/tropes.md`：**不编**，保留模板里的空行。
- 状态文件用 `motai_context` 的 `append`（或直接 `edit`），只追加，不重写别人的行。

## 3. 收尾

用一段话汇报，不复述全文。过程说明和汇报都用 `locale` 对应的语言（中文书用中文），
不要先写一句英文旁白再调工具：

1. 写了哪些文件（一行一个路径）。
2. 哪些是作者给的、哪些标了「（建议，可改）」「（待定）」。
3. 三条下一步建议：写第一章 / 补配角 / 定文风，按这本书最缺的那一项排序。

## 4. 纪律

- 只改上面点名的文档；`README.md`、`book.json`、`chapters/`、`.motai/` 不动。
- 契约路径不改名、不删除；可选文档不存在就跳过。
- 不编事件、不编人物、不编规则；拿不准写「（待定）」。
- 最多问一个问题；问完必须继续落盘。
- 写正文是另一件事：作者说「写第一章」时再走 `motai-workflow`，并读 `motai-craft` 自检。
