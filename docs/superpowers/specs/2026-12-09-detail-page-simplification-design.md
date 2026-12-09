# DETAIL 文档精简与界面图整合设计

日期：2026-12-09
范围：`docs/DETAIL.zh.md`、`docs/DETAIL.md`
背景：DETAIL 是插件详情页直接读取的 Markdown，不经过 README；当前中文 157 行、英文 210 行，偏长，且不含 README 的界面图。

## 目标

- 把 DETAIL 收敛成精简产品页，而不是功能全集；详细功能留在 `docs/FEATURES.md`。
- 将 README「界面」的 4 张图整合进 DETAIL：书架、写作台、划线就地编辑、深色。
- 中英文同结构、同图片、同条目数，英文自然改写而非逐字翻译。
- 全文不保留任何 Markdown 跳转链接，只保留图片；详情页必须能独立阅读。
- 不再引用现有 `shot-shelf.png`、`shot-model-menu.png`、`shot-book-form.png`、`shot-rewrite.png` 近景图，避免图片过多（文件本身保留）。

## 页面结构

### 1. 标题与简介

中文标题：`墨台 MoTai — 在 DSH 里的叙事创作台`

英文标题：`MoTai — a narrative creation workbench inside DSH`

中文简介（两段）：

> 墨台把一部作品当作一项可以长期维护的工程：**一个作品 = 一个目录 = 一个 DSH 工作区**。正文、设定、人物、细纲、版本都是磁盘上真实的 Markdown / git 文件，随时能读、能改、能带走；Agent 用原生文件工具改正文，每一次改动都有 diff、改动卡片和版本守卫。
>
> 当前版本聚焦**故事文本**：小说和剧本共用同一套正文、目录与版本，不拆成两个工具。同一份故事底本，后续还会延伸到**有声书、漫改**。

英文简介（两段）：

> MoTai treats a work as a long-lived project: **one project = one directory = one DSH workspace**. Prose, setting sheets, characters, beats and versions are real Markdown / git files on disk — readable, editable and portable at any time. The agent edits prose with native file tools, so every change comes with a diff, a change card and a version guard.
>
> The current release focuses on **story text**: novels and scripts share the same manuscript, tree and versioning — not two separate tools. The same source material will later extend to **audiobooks and comic adaptations**.

### 2. 界面

2×2 表格，图片路径相对 `docs/`：

| 位置 | 中文说明 | 图片 |
|---|---|---|
| 左上 | 书架：继续写、最近改动与近七日活跃度 | `styles-demo/png/light-shelf.png` |
| 右上 | 写作台：卷·章树、编辑器与章节状态 | `styles-demo/png/light-project.png` |
| 左下 | 划线就地编辑：选中正文后就地写要求 | `specs/images/2026-12-09-selection-2.png` |
| 右下 | 深色：暖墨底，同一套排版 | `styles-demo/png/dark-project.png` |

每张图配一行短说明；alt 文本描述画面，不复述整段功能。

### 3. 能做什么（8 条）

1. **书架与导入**：继续阅读、最近改动、近 7 天活跃度；封面可上传或按书名生成；坏掉或改名的书目录可在书架顶部接回；`.txt` / `.md` 分章导入，单文件最大 64 MB。
2. **写作台**：卷 / 章树、CodeMirror 编辑器与排版预览；三栏可拖、窄屏收成抽屉；自动保存带冲突提示。
3. **AI 写作**：续写、审稿、拟细纲与划线改写；请求留在写作台，回答就地显示。
4. **改写评审**：划选后就地写要求；正文上方先出前后对照，采纳才落盘，不采纳一字不动。
5. **六层资料**：设定 / 人物 / 情节 / 细纲 / 状态；AI 识别先写暂存，勾选才应用，自动区外不动。
6. **版本与导出**：书目录就是 git 仓库，每轮快照、可恢复到任意版本；整书 / 卷 / 章 Markdown、纯文本与 EPUB。
7. **番茄发布台**：队列 / 计划 / 台账 / 设置，存稿缓冲与逾期提示。
8. **书骨架、自定义层与设置**：14 份新书文档可在设置里维护；顶层目录可扩成自定义层；按书选模型、书库级设置。

### 4. 三步用起来

1. 左侧「墨台」→ 新建书，或导入既有书稿。
2. 点「打开写作会话」，书目录成为 DSH 工作区。
3. 写完一段点「续写 / 审稿」，或直接在会话里说「接着写第 3 章」。

### 5. 数据放哪

一段话，不放目录树：

> 书库默认 `~/Documents/MoTai`；设置 → 书库可改根目录，`MOTAI_LIBRARY` 存在时锁定。每本书是一个目录：`book.json`、`world/`、`cast/`、`plot/`、`state/`、`chapters/`，以及可删的 `.motai/`。设置里也能整库导出 / 导入 zip，不含 git 历史与 `.motai/` 派生数据。

### 6. 边界（7 条）

1. 单章 2 MiB、单请求 4 MiB；导入 64 MB / 5000 章，编码自动探测。
2. 版本依赖 git。
3. 设置书库级；根目录可改，`MOTAI_LIBRARY` 锁定。
4. 导入只新建，不并入已有卷；资料没有独立分组管理。
5. 发布台只记账，不保存平台登录态、不自动上传。
6. 整库备份 256 MiB；损坏书不导出，替换进 `.motai/trash/` 的旧书不自动清理。
7. AI 封面当前暂停，按钮置灰。

## 约束

- 中文目标约 70 行，英文约 80 行；实际可更短，但不得重新膨胀成功能全集。
- 图片全部来自现有仓库资源，路径相对 `docs/`；4 张图均已在 `package.json` 的 `files` 中。
- 不新增依赖，不改插件代码，不改 README。
- 全文只允许图片语法 `![alt](path)`，不保留任何 `[文本](路径)` 跳转链接。
- 中英文标题、章节顺序、图片位置、条目数保持一致。

## 验收

- 两份 DETAIL 无 Markdown 跳转链接；`grep` 只剩图片语法。
- 4 张图片路径均存在，详情页可直接渲染。
- 中英文内容对应，中文不超过 80 行、英文不超过 90 行。
- 现有 `shot-*.png` 不再被 DETAIL 引用。
- 插件详情页仍可直接读取两份文档，无外部依赖。
