/**
 * Seed documents for a new v2 book (design §3–§4).
 *
 * The layout separates five layers: world (truth and discipline, static), cast, plot
 * (skeleton), state (live, rewritten every chapter), and chapters (prose).
 * A new book starts from empty skeletons plus guidance — never example content:
 * the writing agent fills them from the writer's own story.
 *
 * Paths are ASCII; each document's H1 carries the localized title.
 */

/** Which seed language a book starts in; paths stay ASCII either way. */
export type SkeletonLocale = 'zh' | 'en'

/** One seeded file: where it goes, and its Markdown. */
export interface SkeletonFile {
  /** ASCII path relative to the book directory, e.g. `world/rules.md`. */
  path: string
  content: string
}

/** Stands in for the book title; only README carries it. */
export const SKELETON_TITLE_TOKEN = '{title}'
const TITLE_TOKEN = SKELETON_TITLE_TOKEN

/** Chapter one's title in each language. */
const FIRST_CHAPTER_TITLE: Record<SkeletonLocale, string> = {
  zh: '第一章',
  en: 'Chapter 1',
}

/**
 * Full Markdown per locale, keyed by path and in write order (README first).
 *
 * Empty skeleton plus guidance only: a placeholder in full-width parentheses marks
 * what the writer or the agent fills in, so no book inherits another book's plot.
 */
const DOCS: Record<string, Record<SkeletonLocale, string>> = {
  'README.md': {
    zh: `# {title} · 工程导航

> 这本书的目录就是工作台：五层各管一类东西。新建书时由插件生成，之后由作者与写作 Agent 一起维护。
> 读哪个、写哪个、每章要改哪些，都在这页。

## 五层

| 路径 | 放什么 | 静态还是活 |
| --- | --- | --- |
| world/ | 世界观规则、文风纪律、真相时间线、线索账本、单元 A/B 面 | 静态（真相与规范） |
| cast/ | 人物索引与一人一卡 | 半静态，按需增补 |
| plot/ | 三卷总纲、多线状态机、每章细纲 | 骨架，写前定 |
| state/ | 事实、人物状态、伏笔、钩子、桥段 | 活文件，每章改 |
| chapters/ | 正文 | 只写正文 |

world/arcs/ 是目录，不是种子文件：一个单元（副本、门派、案件）一个文件，正文只有两节——## A 面 · 读者视角 与 ## B 面 · 设定真相。

## 写作时先读这几份

- plot/outline.md：这一章在全书里的位置。
- state/facts.md 与 state/cast-state.md：已锁死的事实、人物此刻的处境。
- world/rules.md：不能违反的规则。
- world/style.md：这本书怎么写——禁用词、视角纪律、描写尺度。

## 每章落定要更新这五个

- state/facts.md：新事实带章号锚点。
- state/cast-state.md：只改真的变了的行。
- state/foreshadowing.md：新埋伏笔，或标记结算。
- state/hooks.md：新钩子，或标记接住。
- state/tropes.md：这一章用了哪条桥段。

chapters/ 里是正文；.motai/ 是插件私有的派生数据（字数、状态、封面缓存），可以随时删。
`,
    en: `# {title} · project map

> This folder is the workbench: five layers, one job each. The plugin writes the skeleton when the book is created, and the writer and the agent keep it current from then on.
> This page says what to open, what to write, and what to update after each chapter.

## The five layers

| Path | Holds | Static or live |
| --- | --- | --- |
| world/ | World rules, style discipline, true timeline, clue ledger, arc A/B sheets | Static (truth and rules) |
| cast/ | Cast index and one card per character | Mostly static, grows as needed |
| plot/ | Three-volume outline, multi-line state machine, per-chapter beats | Skeleton, settled before writing |
| state/ | Facts, cast state, foreshadowing, hooks, trope log | Live, updated every chapter |
| chapters/ | The prose | Prose only |

world/arcs/ is a directory, not a seeded file: one file per arc (a dungeon, a sect, a case), with exactly two sections — ## Side A · reader view and ## Side B · author truth.

## Read these first

- plot/outline.md: where this chapter sits in the book.
- state/facts.md and state/cast-state.md: what is locked, and where everyone stands right now.
- world/rules.md: the rules the prose cannot break.
- world/style.md: how this book is written — banned words, viewpoint discipline, description limits.

## Update these five after every chapter

- state/facts.md: new facts carry a chapter anchor.
- state/cast-state.md: rewrite only the rows that changed.
- state/foreshadowing.md: plant a new one, or mark it settled.
- state/hooks.md: open a hook, or mark it paid off.
- state/tropes.md: which trope this chapter used.

chapters/ holds the prose; .motai/ is plugin-private derived data (word counts, statuses, cover caches) and is safe to delete.
`,
  },
  'world/rules.md': {
    zh: `# 世界观规则

> 这一层是真相：读者暂时看不到，但作者与 Agent 写的时候必须遵守。规则要变，先改这里，再改正文。
> 三层规则按顺序定：核心冲突 → 物理层 → 社会层 → 约束层。规则对双方一致，不为情节让步。

## 一、核心冲突

- （这本书真正在打的是什么：个人 vs 体系 / 人与人 / 人与自己；下面的每一条设定都为它服务）

## 二、物理层：世界的基本法则

- （有没有超自然；能量、技术或能力的来源、使用方式、边界分别是什么）
- （代价是什么、由谁承担；写死的东西不能违反）

## 三、社会层：权力、阶层与禁忌

- （权力怎么分；钱怎么流动；律法、阶层、日常文化；主要冲突由哪一层承载）

## 四、约束层：代价与绝对禁区

- （绝对不能发生的事；什么条件下可以破例，破例要付什么代价）
- （力量上限与稀缺资源；主角为什么不能随手用某一招）

## 五、单元设定索引

world/arcs/ 一个单元一个文件，正文只有两节，标题固定：## A 面 · 读者视角 与 ## B 面 · 设定真相。
本文件只放跨单元共用的规则，单元内的规则写进对应的 arc 文件。
`,
    en: `# World rules

> This is the truth layer: the reader cannot see it yet, and the writer and the agent must obey it. If a rule must change, change it here first, then change the text.
> Settle three layers in order: core conflict → physics → society → constraints. Rules bind both sides and never bend for the plot.

## 1. Core conflict

- (What this book is really fighting: a person against a system / another person / themselves; every rule below serves it)

## 2. Physics: the basic laws of the world

- (Is there the supernatural? Where do energy, technology, or power come from, how are they used, and where are the limits?)
- (What does it cost, and who pays? What is fixed must never be contradicted)

## 3. Society: power, class, and taboo

- (How power is divided; how money moves; law, class, daily culture; which layer carries the main conflict)

## 4. Constraints: cost and absolute limits

- (What must never happen; under what conditions the rule bends, and what breaking it costs)
- (The ceiling of power and the scarce resource; why the protagonist cannot simply use a certain move)

## 5. Arc sheet index

world/arcs/ holds one file per arc with exactly two fixed sections: ## Side A · reader view and ## Side B · author truth.
Keep shared rules here; rules that belong to one arc go in that arc's file.
`,
  },
  'world/timeline.md': {
    zh: `# 真相时间线

> 只记真相层的顺序，不记读者以为的顺序。前史与现在分开列；Agent 写到某年某事时，回这里对一眼。

## 一、纪年与时间基准

- （纪年方式；当前年份；一章大约跨多久）

## 二、前史（真实顺序）

- （之前发生过什么；牵涉谁；读者是否知道）

## 三、主线时间（真实顺序）

- [ch-0000] （事件；谁做了什么；造成什么后果）

## 四、读者以为的顺序

- （读者目前相信什么；和真相差在哪）
`,
    en: `# True timeline

> Records the true order only, not the order the reader believes. Keep the backstory and the present apart, and have the agent check it whenever a date or an old event comes up.

## 1. Calendar and time base

- (How years are counted; the current year; roughly how long one chapter spans)

## 2. Backstory (true order)

- (What happened before the book; who was involved; whether the reader knows)

## 3. Present (true order)

- [ch-0000] (Event; who did what; the consequence)

## 4. What the reader believes

- (What the reader believes so far, and where that diverges from the truth)
`,
  },
  'world/clues.md': {
    zh: `# 线索账本

> 只记什么时候给过读者什么，不记真相本身。Agent 埋下时记一行，解释掉或回收时补结算章号。

## 一、主线线索

| 线索 | 首次出现 | 指向 | 状态 |
| --- | --- | --- | --- |
| （线索） | ch-0000 | （指向哪一段真相） | 未结算 |

## 二、单元线索（各自结算）

- （arc-01：线索；ch-0000；未结算）

## 三、已结算

- （线索：ch-0000 埋；ch-0000 结算；读者应得出的结论）
`,
    en: `# Clue ledger

> Records what the reader was given and when, not what it really means. The agent logs a line when planting a clue and adds the paying chapter when it lands.

## 1. Main-line clues

| Clue | First seen | Points to | Status |
| --- | --- | --- | --- |
| (clue) | ch-0000 | (which piece of truth) | open |

## 2. Arc clues (settled per arc)

- (arc-01: clue; ch-0000; open)

## 3. Settled

- (Clue: planted ch-0000; settled ch-0000; what the reader should conclude)
`,
  },
  'cast/index.md': {
    zh: `# 人物索引

> 这张表只做索引与分层；每个人的档案在 cast/<slug>.md，一人一卡。新增人物由 Agent 先登记在这里，再建卡。

## 一、分层索引

| 层级 | 人物 | 卡片 | 作用 |
| --- | --- | --- | --- |
| S（全书支柱） | （姓名） | cast/<slug>.md | （推动哪条线） |
| A（一卷内主要） | （姓名） | cast/<slug>.md | （……） |
| B（单元内重要） | （姓名） | cast/<slug>.md | （……） |
| C（一次性、背景） | （姓名） | cast/<slug>.md | （……） |

## 二、卡片格式

- 每张卡首部固定两行：tier: S|A|B|C 与 aliases: []（没有别名就留空数组）。
- 卡的正文是五维：基本身份、核心性格、灵魂场域、语言指纹、关系与弧线。
  分级要求：S 级五维齐全、灵魂场域 ≥5 条铁律；A 级五维齐全、3–4 条；B 级身份 + 核心性格 + 语言指纹；C 级一个记忆钩子 + 一句话。
- 灵魂场域是「在 X 情况下他一定会 Y」「任何情况下他都不会 Z」；一旦写下，全书不得破坏，剧情要破坏就改剧情或改这一页，不允许「就这一次」。
- 缺 tier 的卡归“未分层”，不参与索引排序。
- 正文里出现别名时按同一人处理，别名统一写进 aliases。
`,
    en: `# Cast index

> An index and a ranking, nothing more. Each character has one card in cast/<slug>.md; the agent registers a character here first, then writes the card.

## 1. Tier index

| Tier | Character | Card | Role |
| --- | --- | --- | --- |
| S (book-wide pillar) | (name) | cast/<slug>.md | (which line they drive) |
| A (major in one volume) | (name) | cast/<slug>.md | (…) |
| B (important in one arc) | (name) | cast/<slug>.md | (…) |
| C (one-scene, background) | (name) | cast/<slug>.md | (…) |

## 2. Card format

- The first two lines of a card are fixed: tier: S|A|B|C and aliases: [] (an empty array when there are none).
- The body has five dimensions: basic identity, core personality, soul field, speech fingerprint, relations and arc.
  Requirements by tier: S has all five and at least five soul-field laws; A has all five and three or four laws; B keeps identity + core personality + speech fingerprint; C gets one memory hook and one sentence.
- The soul field reads "in situation X they always do Y" or "they never do Z"; once written, no chapter may break it. If the plot demands it, change the plot or this page — never "just this once".
- A card without tier counts as unranked and is not sorted into this index.
- An alias in the prose refers to the same person; record every alias in aliases.
`,
  },
  'plot/state-machine.md': {
    zh: `# 情节线状态机

> 每条线各跑一个五阶段循环：蓄势 → 触发 → 升级 → 高潮 → 收束。Agent 每章动笔前看各线在第几段、
> 下一步做什么；一章可以推进两三条线，但不要让所有线同时高潮。

## 一、五个阶段

1. 蓄势：（把谁和谁压到什么程度；读者该感觉到什么）
2. 触发：（什么事件打破平衡；谁先动手）
3. 升级：（代价怎么加码；旧办法为什么不管用）
4. 高潮：（正面对撞；双方各失去什么）
5. 收束：（留下什么新常态；哪条线接出去）

## 二、各线现状

| 线 | 当前阶段 | 下一步 | 收束条件 |
| --- | --- | --- | --- |
| 主线 | 蓄势 | （ch-0000 前后做什么） | （什么算结束） |
| 感情线 | （……） | （……） | （……） |
| 悬念线 | （……） | （……） | （……） |
| （其他线） | （……） | （……） | （……） |

## 三、换阶段纪律

- 一条线换阶段，写一行：线名：ch-0000 从（旧阶段）到（新阶段），因为（……）。
- 阶段没换就别动这里；细节写进细纲，不写进状态机。
`,
    en: `# Plot state machine

> Each line runs its own five-stage cycle: setup → trigger → escalation → climax → resolution.
> Before writing a chapter, the agent checks which stage each line is in and what it owes next; one chapter can push two or three lines, but never let them all climax together.

## 1. The five stages

1. Setup: (who is pressed against whom; what the reader should feel)
2. Trigger: (the event that breaks the balance; who moves first)
3. Escalation: (how the cost is raised; why the old method stops working)
4. Climax: (direct collision; what each side loses either way)
5. Resolution: (what new normal is left; which line is handed off)

## 2. Line status

| Line | Current stage | Next move | Closes when |
| --- | --- | --- | --- |
| Main line | setup | (what happens around ch-0000) | (what counts as the end) |
| Romance line | (…) | (…) | (…) |
| Mystery line | (…) | (…) | (…) |
| (Other line) | (…) | (…) | (…) |

## 3. Stage-change discipline

- When a line changes stage, write one line: line: ch-0000 from (old) to (new), because (…).
- If the stage did not change, leave this file alone; the detail belongs in the beats.
`,
  },
  'plot/outline.md': {
    zh: `# 总纲

> 全书粗骨架：开卷前由作者与 Agent 一起定，三卷各写目标与转折；一章的拍子写进细纲。

## 〇、定位

- 场景：短篇 / 中篇 / 长篇网文 / 同人
- 篇幅：短（3k–30k）/ 中（30k–100k）/ 长（100k+）
- 类型：
- 视角：第一人称 / 第三人称限知 / 第三人称全知 / 多视角
- 温度：1 平稳 / 2 轻推 / 3 紧绷 / 4 高潮 / 5 失控
- 同人：（仅同人）原著 / 角色 / 时间线锚点 / 同人类型 / CP 层级

> 这六行先定，再写下面的大纲；类型决定文风取向，温度决定句子长短与节拍配比。

## 一、一句话故事

- （主角要什么；谁或什么拦着；输了会怎样）

## 二、三卷总纲

| 卷 | 卷名 | 目标 | 主要事件 | 结尾状态 |
| --- | --- | --- | --- | --- |
| 卷一 | （卷名） | （这一卷要拿到什么） | （三到五件，按顺序） | （人物、关系、信息各变成什么样） |
| 卷二 | （卷名） | （……） | （……） | （……） |
| 卷三 | （卷名） | （……） | （……） | （……） |

## 三、章节细纲索引

每章细纲在 plot/beats/<卷>/<章文件名>.md，与 chapters/<卷>/<章文件名>.md 同名同层镜像；
卷级总拍子写在 plot/beats/<卷>/_index.md。
`,
    en: `# Master outline

> The book's coarse skeleton: the writer and the agent settle it before the first chapter, one goal and turn per volume. Chapter beats do not go in this file.

## 0. Positioning

- Scene: short story / novella / serial / fanfic
- Length: short (3k–30k) / medium (30k–100k) / long (100k+)
- Genre:
- Point of view: first / third limited / omniscient / multiple
- Temperature: 1 steady / 2 light / 3 tense / 4 climax / 5 unhinged
- Fanfic: (fanfic only) source work / characters / timeline anchor / kind / CP tier

> Settle these six lines before the outline below; the genre decides the style knobs, and the temperature decides sentence length and beat ratio.

## 1. One-sentence story

- (What the protagonist wants; who or what blocks it; what losing costs)

## 2. The three volumes

| Volume | Name | Goal | Main events | End state |
| --- | --- | --- | --- | --- |
| One | (name) | (what this volume must win) | (three to five, in order) | (what changes for characters, relationships, knowledge) |
| Two | (name) | (…) | (…) | (…) |
| Three | (name) | (…) | (…) | (…) |

## 3. Chapter beats index

Per-chapter beats live in plot/beats/<volume>/<chapter file>.md, mirrored by name and depth from chapters/<volume>/<chapter file>.md;
the volume-level plan lives in plot/beats/<volume>/_index.md.
`,
  },
  'state/facts.md': {
    zh: `# 已确立事实

> 只追加。Agent 每章落定把新事实写上一行，带章号锚点；写下的就锁死，改口要留痕。

## 一、事实清单

- [ch-0007] （已经发生、不能翻供的事实：谁在哪、做了什么、造成什么后果）
- [ch-0000] （……）

## 二、改口规则

- 要改一条已锁死的事实，在原行末尾追加：改于 ch-00xx：（改成什么；为什么）。
- 正文与前文冲突时先记在这里，再回去改正文，不要两头都对。
- 同一件事只留一行，后来的补充并进原行，不另起一条。
`,
    en: `# Established facts

> Append only. After each chapter the agent adds new facts with a chapter anchor; once written they are locked, and a change leaves a trace instead of quietly rewriting history.

## 1. Facts

- [ch-0007] (Something that happened and cannot be retracted: who, where, what, and the consequence)
- [ch-0000] (…)

## 2. Changing a locked fact

- To change a locked fact, append to the same line: changed at ch-00xx: (what it becomes, and why).
- When the prose contradicts an earlier fact, record it here first, then go back and fix the prose.
- One fact per line: fold later detail into the original line instead of adding a second entry.
`,
  },
  'state/cast-state.md': {
    zh: `# 人物状态

> 活状态：每个人此刻在哪、知道什么、想要什么、和谁是什么关系。Agent 每章落定只看这一张表，
> 只重写真的变了的行。

## 一、状态表

| 人物 | 位置 | 已知与未知 | 当前目标 | 对主角的关系 | 锚点 |
| --- | --- | --- | --- | --- | --- |
| （姓名） | （地点） | （知道什么；被瞒着什么） | （这一阶段要什么） | （态度） | ch-0000 |

## 二、认知变化

- （谁在 ch-0000 知道了什么；通过什么知道的）

## 三、更新纪律

- 只改有变化的行；没变化的行一个字都别动，不要整表重排。
- 死亡、离场、身份暴露这类硬变化，同时回填 state/facts.md。
- 表里只写当前状态，不写履历；履历在 cast/ 的卡片里。
`,
    en: `# Cast state

> The live state: where each person is, what they know, what they want, and how they stand with whom. After each chapter the agent touches only the rows that actually changed.

## 1. State table

| Character | Location | Knows / does not know | Current goal | Attitude to the lead | Anchor |
| --- | --- | --- | --- | --- | --- |
| (name) | (place) | (knows; is kept from) | (what they want now) | (stance) | ch-0000 |

## 2. Changes in knowledge

- (Who learned what at ch-0000, and how they learned it)

## 3. Update discipline

- Rewrite only rows that changed; leave unchanged rows exactly as they are and never re-sort the table.
- Death, departure, or a revealed identity is a hard change: also record it in state/facts.md.
- The table holds the present only; history belongs in the cast card.
`,
  },
  'state/foreshadowing.md': {
    zh: `# 伏笔清单

> Agent 每章落定只追加：埋的时候写清读者会怎么猜，用掉或解释掉时在那一行标结算章号。

## 一、未结算

- （伏笔；ch-0000；读者现在会怎么猜）
- （……）

## 二、已结算

- （伏笔；ch-0000 埋）已结算（ch-0000）：（真相；读者该从哪章开始明白）

## 三、纪律

- 新伏笔追加在未结算末尾，按埋下的章号顺序。
- 结算时把这一行挪到已结算，并在行内标：已结算（ch-00xx）。
- 埋了二十章还没结算的，要么结算，要么删掉。
`,
    en: `# Foreshadowing

> The agent appends only. When planting, write down what the reader will suspect; when it pays off or is explained, mark the line settled.

## 1. Open

- (Foreshadowing; ch-0000; what the reader suspects now)
- (…)

## 2. Settled

- (Foreshadowing; planted ch-0000) settled (ch-0000): (the truth; the chapter where the reader should see it)

## 3. Discipline

- Append new items to the end of Open, in planting order.
- When one settles, move that line to Settled and mark it inline: settled (ch-00xx).
- Anything still open after twenty chapters either settles or gets cut.
`,
  },
  'state/hooks.md': {
    zh: `# 钩子清单

> 章末钩子的账：这一章靠什么让读者翻页，下一章用什么接住。Agent 只追加，接住后标结算。

## 一、未回收

- （钩子；ch-0000；类型：危机 / 疑问 / 反转 / 期待）
- （……）

## 二、已回收

- （钩子；ch-0000 抛）已结算（ch-0000）：（下一章怎么接住的）

## 三、纪律

- 每章结尾至少一个钩子，写清类型，不要只写“留悬念”。
- 新钩子追加在末尾；接住后在行内标：已结算（ch-00xx）。
- 连续三章同一个钩子没接住，这章就接掉，或者换成新的。
`,
    en: `# Hooks

> The ledger of chapter-end hooks: what makes the reader turn the page, and what pays it off next chapter. The agent appends only; mark a hook settled once it lands.

## 1. Open

- (Hook; ch-0000; kind: danger / question / reversal / promise)
- (…)

## 2. Paid off

- (Hook; opened ch-0000) settled (ch-0000): (how the next chapter caught it)

## 3. Discipline

- At least one hook per chapter end, with its kind named; "a cliffhanger" alone is not a note.
- Append new hooks at the end; when one is caught, mark it inline: settled (ch-00xx).
- A hook still open after three chapters lands now or is replaced.
`,
  },
  'state/tropes.md': {
    zh: `# 桥段记录

> Agent 每章落定记一行：这一章用了哪些桥段，避免连着几章重复同一套解法。只登记，不评价好坏。

## 一、记录

| 章 | 桥段 | 怎么用的 | 下次怎么变 |
| --- | --- | --- | --- |
| ch-0000 | （桥段名） | （怎么用的） | （换视角、换代价或换结果） |

## 二、纪律

- 每章落定补一行；一章最多三条，只记真正起作用的。
- 十章内不要原样复用同一个桥段；要复用就换视角、换代价、换结果。
- 桥段名用常见说法（误会、扮猪吃虎、密室对峙），方便检索。
`,
    en: `# Trope log

> After each chapter the agent logs which tropes were used, so the same trick does not repeat. Log them; do not grade them.

## 1. Log

| Chapter | Trope | How it was used | How to vary it next time |
| --- | --- | --- | --- |
| ch-0000 | (trope) | (how it worked) | (change the view, the cost, or the outcome) |

## 2. Discipline

- Add one row after each chapter; three at most, and only those that actually did work.
- Do not reuse a trope as-is within ten chapters; if you must, change the viewpoint, the cost, or the outcome.
- Use the common name (mistaken identity, hidden strength, locked-room standoff) so it is easy to search.
`,
  },
  'world/style.md': {
    zh: `# 文风纪律

> 这里由作者定，Agent 不自行改：写正文前对一遍，改稿也按这份来；定了就照着写。

## 写正文前过一遍

- [ ] 叙述人称与时态：（第一人称 / 第三人称限知 / 全知；过去时还是现在时）
- [ ] 句子节奏：（常规 15–30 字；紧张段落用短句，一句一个动作）
- [ ] 温度档与节拍配比：（1 平稳 40/30/20/10 · 2 轻推 20/20/40/20 · 3 紧绷 15/25/35/25 · 4 高潮 5/40/15/40 · 5 失控 0–10/50/10/30）
- [ ] 概述与完整戏剧化的比例：（约 3:1；同时间同地点不切场景，用环境推移或动作承接缝合）
- [ ] 类型取向：（喜剧靠动作加码 / 恐怖靠不可见之物 / 仙侠抬语言与宿命 / 悬疑给公平线索 / 言情演而不说 / 科幻规则自洽 / 现实克制留白）
- [ ] 禁用词与禁用腔（AI 腔）：（作者列出；排比三段、“不是……而是……”连用、结尾升华都算）
- [ ] 视角纪律：（每章只跟一个人；不写他看不到、听不到、想不到的东西）
- [ ] 血腥与恐怖的描写尺度：（写到哪停；用未知、代价、时间压力替代直写）
- [ ] 每章字数目标：（常规约 3000 字；高潮章约 4000 字；低于 2000 字合并或补写）

## 改稿时

- 只改被指出的问题，不顺手重写整章；改完对照上面清单再读一遍。
- 作者定下的规则不自行放宽；要破例先问，破例就写进这一页。
`,
    en: `# Style discipline

> The writer sets these rules and the agent does not change them: check them before writing and when revising.

## Before writing

- [ ] Person and tense: (first person / third limited / omniscient; past or present)
- [ ] Sentence rhythm: (normal 12–25 words; tense passages run short, one action per sentence)
- [ ] Temperature and beat ratio: (1 steady 40/30/20/10 · 2 light 20/20/40/20 · 3 tense 15/25/35/25 · 4 climax 5/40/15/40 · 5 unhinged 0–10/50/10/30)
- [ ] Summary to full dramatization: (about 3:1; never cut a scene inside one time and place — stitch with a moving environment or a carried action)
- [ ] Genre orientation: (comedy escalates through action / horror stays unseen / xianxia lifts language and fate / mystery gives fair clues / romance shows rather than says / sci-fi keeps its rules consistent / realism stays restrained and leaves gaps)
- [ ] Banned words and AI voice: (the writer lists them; three-part lists, chains of "not X but Y", a closing that explains the theme)
- [ ] Point of view: (one viewpoint character per chapter; never write what they cannot see, hear, or think)
- [ ] Violence and horror: (where the camera stops; the unknown and the cost carry the dread)
- [ ] Chapter length: (about 2,000 words; 3,000 for a climax chapter; below 1,500 merge or extend)

## When revising

- Fix only what was pointed out; do not rewrite the whole chapter on the way past, and reread this list afterwards.
- Do not quietly loosen a rule the writer set; ask first, and write the exception into this page.
`,
  },
  'chapters/_template.md': {
    zh: `# 章节骨架

> 这是章节骨架，不是正文：新建或开写一章时复制它，把首行换成文件名里的章名（如 # 第一章），再按下面几节写。
> 章节不留 YAML 头，标题与序号只从文件名来。

## 开场钩子

（第一段就给出“现在要发生什么”，用动作或一句有分量的话，不用背景介绍。）

## 推进

（这一章变的是什么：谁想要什么、知道了什么、被推到哪一步。写清谁先动手。）

## 转折

（把主角的旧办法堵死，让代价落到具体的人或事上，不靠巧合解开。）

## 章末钩子

（结尾给一个读者想知道答案的问题，或一条刚砸下来的坏消息。）
`,
    en: `# Chapter skeleton

> This is a chapter skeleton, not prose: copy it when starting a chapter, replace the first line with the file name's title (e.g. # Chapter 1), then write the sections below.
> No YAML header; the title and number come from the file name alone.

## Opening hook

(State what is happening now in the first paragraph, through action or one loaded line — no background dump.)

## Movement

(What changes this chapter: what someone wants, learns, or is forced into. Make clear who moves first.)

## Turn

(Close the old way out for the protagonist and let the cost land on a person or a thing, not on coincidence.)

## Closing hook

(End on a question the reader wants answered, or on bad news that has just landed.)
`,
  },
}

/**
 * Every built-in skeleton path, in write order (README first, chapter template last).
 *
 * The settings page lists these when no custom skeleton exists yet, and the optional
 * ones can be turned off from there.
 */
export const BUILTIN_SKELETON_PATHS: readonly string[] = Object.keys(DOCS)

/** Title of the first chapter in that language (zh: `第一章`, en: `Chapter 1`). */
export function firstChapterTitle(locale: SkeletonLocale): string {
  return FIRST_CHAPTER_TITLE[locale]
}

/**
 * Every seed document a v2 book starts with, in write order (README first).
 *
 * `title` replaces the single token in README; every other document is generic,
 * so the same skeleton serves any book.
 */
export function bookSkeleton(locale: SkeletonLocale, title: string): SkeletonFile[] {
  return Object.entries(DOCS).map(([path, content]) => ({
    path,
    content: content[locale].replaceAll(TITLE_TOKEN, () => title),
  }))
}

/** Layer a document the writer creates belongs to: a built-in id or a custom one. */
export type NewDocLayer = string

/**
 * Blank skeleton for a document the writer creates by hand.
 *
 * Same principle as the seed documents: headings and one-line hints, no invented
 * content. `world` gets an arc sheet (the layer's unit), `cast` gets a card with
 * the frontmatter the cast view sorts by, everything else a plain note.
 */
const NEW_DOCS: Record<string, Record<SkeletonLocale, string>> = {
  world: {
    zh: `# 新单元

> 一个单元（副本 / 门派 / 案件）一份。写之前先想清楚：读者看到的是什么，真相是什么。

## A 面 · 读者视角

- （读者此刻能看到、能推断出的事）

## B 面 · 设定真相

- （设计者知道的真相；写到哪一步揭示、由谁揭示）
`,
    en: `# New arc

> One sheet per arc (a dungeon, a sect, a case). Decide two things before writing: what the reader sees, and what is true.

## Side A · reader view

- (what the reader can see or infer right now)

## Side B · author truth

- (what the author knows; when and by whom it gets revealed)
`,
  },
  cast: {
    zh: `---
tier: B
aliases: []
---

# 新人物

> 一人一卡。tier 写 S/A/B/C（缺省算未分层），别名写进 aliases。

## 一、基本身份

- 姓名 / 年龄 / 性别：
- 记忆锚点（1–2 个具体画面，不是数值清单）：
- 职业 / 年代 / 背景：

## 二、核心性格

- 核心驱动（支撑他活下去的东西）：
- 价值锚（他绝不做什么）：
- 恐惧与执念：
- 冲突下的第一反应（对抗 / 回避 / 观察 / 逃离）：

## 三、灵魂场域

- （在 X 情况下他一定会 Y；任何情况下他都不会 Z）
- （3–5 条不可违背的铁律；S 级 ≥5 条，A 级 3–4 条。写下就不得破坏，剧情要破坏就改剧情或改这里）

## 四、语言指纹

- 句形（短句 / 反问 / 自我否定 / 爱用比喻）：
- 口头禅（1–3 个高频标记）：
- 禁忌词（这个角色永远不会说的词）：
- 生气的表现方式（冷笑 / 开骂 / 沉默）：

## 五、关系与弧线

- 关系图与方向：
- 首次出场：
- 成长目标（从什么状态到什么状态；成长不必等于变强）：
`,
    en: `---
tier: B
aliases: []
---

# New character

> One card per character. tier is S/A/B/C (missing means unranked); aliases go in aliases.

## 1. Basic identity

- Name / age / gender:
- Memory anchors (one or two concrete images, not a stat sheet):
- Occupation / era / background:

## 2. Core personality

- Core drive (what keeps them going):
- Value anchor (what they would never do):
- Fears and obsessions:
- First reaction under pressure (fight / avoid / observe / flee):

## 3. Soul field

- (In situation X they always do Y; they never do Z)
- (Three to five unbreakable laws; S needs at least five, A needs three or four. Once written, no chapter may break them — change the plot or change this page)

## 4. Speech fingerprint

- Sentence shape (short / rhetorical / self-correcting / fond of metaphor):
- Verbal tics (one to three recurring marks):
- Forbidden words (what this character would never say):
- How anger shows (a cold laugh / swearing / silence):

## 5. Relations and arc

- Relationship map and direction:
- First appearance:
- Growth target (from one state to another; growth does not have to mean getting stronger):
`,
  },
  plot: {
    zh: `# 新情节文档

> 情节层的附加文档：分卷大纲、某条线的走向、时间表都放这里。

## 用途

- （这份文档管什么）
`,
    en: `# New plot document

> Extra plot-layer document: a volume outline, one line's trajectory, a schedule.

## Purpose

- (what this document governs)
`,
  },
  state: {
    zh: `# 新状态文档

> 状态层是活文件：每章落定后核对一遍。不确定的标 TODO，不要编。

- （待补）
`,
    en: `# New state document

> The state layer is live: check it after every chapter. Mark TODO instead of inventing.

- (to fill in)
`,
  },
}

/**
 * Blank skeleton for a new document in `layer`.
 *
 * A custom layer has no unit of its own, so it gets the plain note every built-in
 * layer falls back to as well.
 */
const CUSTOM_DOC: Record<SkeletonLocale, string> = {
  zh: `# 新文档

> 这一层是你自己的分类；文件名保持 ASCII，标题写在第一行。

## 用途

- （这份文档管什么）
`,
  en: `# New document

> This layer is your own category. Keep the file name ASCII and put the title on the first line.

## Purpose

- (what this document governs)
`,
}

export function newDocSkeleton(layer: NewDocLayer, locale: SkeletonLocale): string {
  const docs = NEW_DOCS[layer]
  return docs ? docs[locale] : CUSTOM_DOC[locale]
}

/** Content of one seed document, for restoring a slot the writer deleted. */
export function seedDocContent(
  path: string,
  locale: SkeletonLocale,
  title: string,
): string | undefined {
  const entry = DOCS[path]
  return entry === undefined ? undefined : entry[locale].replaceAll(TITLE_TOKEN, () => title)
}
