# 墨台 MoTai — DSH 小说写作工作台

DeepSeek Harness 插件形态的小说写作工作台：一本书 = 一个目录 = 一个 DSH 工作区，正文是磁盘上真实的
Markdown 文件。设计稿见 [docs/specs/2026-12-08-motai-design-v0.3.md](docs/specs/2026-12-08-motai-design-v0.3.md)。

当前版本 **0.1.0-rc.1**（书架首屏、写作台、AI 写作、导入、细纲、资料库、版本、导出、EPUB、
选区改写评审、AI 封面、模型选择、目录接回、六层书目录、番茄发布台）。发布说明见 [CHANGELOG.md](CHANGELOG.md)。

## 界面

| 书架：继续写 / 最近改动 / 近七日写作活跃度 | 写作台：卷·章树 + 编辑器 + 章节状态与导出 |
|:---:|:---:|
| ![书架](docs/styles-demo/png/light-shelf.png) | ![写作台](docs/styles-demo/png/light-project.png) |

| 写作 · 预览（排版即书页：宋体、首行缩进、双细线标题） | 深色（暖墨底，同一套排版与度量） |
|:---:|:---:|
| ![预览](docs/styles-demo/png/light-preview.png) | ![深色写作台](docs/styles-demo/png/dark-project.png) |

浅色与深色是同一套排版的两套色板。这些图不是画稿，是 `src/client` 的真组件渲染出来的
（`node scripts/design-shots/build.mjs`，假传输、真 DOM）；对比总览、分层资料、空书架、选中态等更多截图见
[docs/styles-demo](docs/styles-demo/README.md)。

## 现在能做什么

- 左侧一级入口「墨台」，中央面板里是**书架**：新建书、打开书、两步确认删除。
- **书架首屏**：一张「继续阅读」卡（封面 + 书名 + 上次写到哪一章 + 多久以前，点一下直接回到那一章）；
  下面是「最近改动」——按章列出书库里最近写过的段落（哪本书、哪一章、多少字、多久以前）；右侧是**近 7 天写作
  活跃度**（每天动过的章节数）。书卡有封面：可以上传图片（在浏览器里先缩到 480×640 JPEG，手机原图 4 MB 也
  不会撑爆 `book.json`），也可以按书名**生成**一张 SVG 封面（同一书名永远是同一张，不用存）。
  新建书与「编辑书籍」是同一个表单：封面 / 书名 / 作者 / 标签 / 简介。
- **模型选择**：写作页 composer 右下角有一个模型胶囊，切的是**这一本书**的写作会话用哪个模型（写进
  `book.json`，跟着书走；和默认不一样时胶囊变朱砂色）；设置页的「默认模型」只决定**新书开写时**用哪个，
  两处各管各的，互不覆盖。下拉按 provider 分组，拉不到模型的 provider 会明写成一行警告而不是悄悄消失。
- **AI 封面**（**当前版本暂停，按钮置灰**）：编辑书籍时点「让 AI 画封面」，这活交给这本书的写作 Agent——它按书名、作者、简介（还能补一句
  「想画成什么样」）画成 `<书>/.motai/covers/cover.svg`，面板每 1.5 秒去取，取到就换进预览，点「保存」才
  真正写进 `book.json`。取不到时不瞎猜：两分钟没等到就停下并说明，「取回 AI 封面」随时可以补一次。之所以走
  文件而不是对话，是因为 Agent 没法把图片塞回聊天答案里。之所以先关着：它是可用功能，但作者要求等一等
  （`book-editor.tsx` 里 `AI_COVER_READY` 一个开关，放开不需要动别的代码）。
- **打不开的书目录**：书架是扫目录得来的，所以 `book.json` 坏了、或者你直接把书目录改了名，这本书原本会
  **从书架上悄悄消失**（连带标签、封面、会话绑定都找不到）。现在书架顶部会出现一条警示：目录名、原因
  （没有 book.json / 读不出来 / 改过名 / 是别的书的副本）、里面还有几章，旁边一个「接回书架」。它只把
  `book.json` 补成与目录一致（目录名就是 id），**正文、细纲、资料、封面一张不动**。被改名的书会重新开一个
  写作会话（会话的工作目录就是书目录，目录改名后旧会话的 cwd 已经不存在，硬绑过去只会让之后的请求全部失败；
  旧对话还在会话列表里）。
- **导入既有书稿**：书架右上「↥ 导入」，拖入或点选 `.txt` / `.md`（**最大 64 MB**，按 2 MB 分片上传，
  页面不会把整本书读进内存）。先选编码自动探测结果与
  **分章规则**（中文章节 / 只认第X章回 / Markdown 标题 / Chapter N），预览前 12 章的标题、所属卷、字数与开头
  80 字；规则或「按第X卷分卷」改一下预览立刻重算，确认后一次写入新书并提交首次快照——**不猜结构**。
- 打开一本书进入**项目视图**：左侧卷/章树（书头钉在栏顶，导出收在书名行的 `⋯` 里），中间是 CodeMirror 6
  Markdown 编辑器，章头「预览」一按就切成排版视图；右栏是可折叠的「资料 / 大纲 / 进度 / 角色 / 版本」。
- **三栏宽度可以拖**：左目录 180–420px、右栏 260–640px（够把一份文档读到接近正文的宽度，右栏收起时空间本来就不缺），
  中间那条细线就是拖拽条（双击复位到 234 / 300，键盘 `←/→` 每次 16px、`Shift` 64px）。正文始终留
  **420px** 底线：窗口变窄时右栏先让到 260，再让目录到 180。
  宽度记在本地，刷新、切会话、重启都还在；窗口拉宽后回到你拖出来的样子。窄屏（抽屉）不拖，宽度跟窗口走。
- **资料批量导入**：右栏「资料」的 `↥` 按钮——粘 CSV 或 JSON（首行表头 `name / aliases / level / group / content`，
  中文表头也认；JSON 支持数组、`{entries:[…]}` 或单个对象），可选默认分组与「覆盖同名条目」。每行独立校验，
  坏行进失败清单、其余照常写入。
- 写作闭环的最小可用形态：输入停顿 800ms 自动保存（`⌘S` 立即保存），每章字数、`草稿 / 完成` 状态，
  章的新建 / 改名 / 删除，保存状态可见（已保存 / 保存中 / 未保存 / 冲突）。`完成` 说的是**这一版正文**
  定稿，不是锁：正文一改（自己改、会话改都算）就自动退回草稿，进度不会撒谎。
- 保存用 `etag` 做乐观并发：别处改过会出内联提示条，可选「重新加载」或「用我的覆盖」，不会静默丢字。
- 「打开写作会话」把书目录注册成 DSH 工作区，并建/复用这本书专属的**写作会话**（绑定关系存在书库的
  `.motai/state.json` 里，会话被删会自动重建）。
- **细纲（按章 beat 表）**：右栏「大纲」标签下面就是**本章细纲**——章节的 beat 清单（目标 / 冲突 / 转折 /
  结尾钩子）。可以自己写，也可以点 composer 的「拟细纲」让 Agent 先规划再动笔；细纲存在
  `setting/beats/<卷>/<章文件名>.md`，**章改名、换卷、重排章号时会一起走**，不会失联。有细纲时续写会把它
  一起注入上下文。
- **划线就有浮条**：在正文里选中一段，选区右侧浮出 `✎ 编辑` / `❝ 引用`。点「编辑」就地弹出指令框（四个
  常用短语 + 自己补一句），`↵` 发送、`Esc` 取消；点「引用」把这段原文放进底部输入栏当上下文（带字数、`✕` 可删、
  可叠多条，切章自动清空）。
- 编辑器底部一条 composer：**续写**（接着往下写）、**审稿**（只出问题清单）、**拟细纲**，
  还能在输入框里补一句具体要求一起投递；`⌘J` 续写、`⌘S` 保存。
- **改写要你点头**：浮条上的「编辑」不直接改稿——正文上方出一张**改写前 / 改写后**对照条：左栏是选中的原文
  （被删的字划掉），右栏是 AI 的改法（新增的字用朱砂底色标出），中间一行给出「23 字 → 43 字 · 保留 58%」。
  `⌘↩` 或「采纳并保存」才写进磁盘并打一个 `采纳改写：…` 快照；`Esc` 或「不采纳」则**一字不动**（文件从来没被写过），
  所以不采纳不需要回滚，也不会在版本历史里留下半成品。面板窄于 1000px 时两栏自动改成上下排。
- **投递不跳页，也不丢位置**：composer 的三个动作、浮条的「编辑」和 `⌘J` 都只在当前页面发生——请求交给写作会话，面板留在原处，
  底栏出现回执条（「已投递给写作会话 · 去看会话」，想去看再点）。会话的回答**就地显示**在 composer 上方，所以
  审稿这种不改文件的动作也不用离开正文；Agent 真改了本章，正文会自动同步进来（有未保存的编辑时不抢你的稿）。
  离开墨台——去看会话、刷新、甚至重启 DSH——再回来还是刚才那本书、那一章、那次预览/右栏状态。
- 右侧书签栏拉开就是一列目录页：分层书是**设定 / 人物 / 情节 / 细纲 / 状态 / 版本**，老书是
  **资料 / 大纲 / 进度 / 角色 / 版本**。分层页是「列表 → 点一行进文档页」两级，顶栏「＋ 新建」按层新建
  （自动编号文件名，标题取第一行 H1），行尾 `⋯` 删除，默认文档删了能一键恢复；人物按 `tier` 分组。
- **文档页先给你读的样子**：点开一份文档看到的是渲染好的 Markdown——标题只出现一次、引用变提示条、编号
  列表用朱砂色数字、行内代码成小块；**表格宽过三列就自动压成条目**（首列当标题、其余按列名逐行列出），
  人物索引、各线现状这种四列表在 300px 的右栏里不用再左右拖。点「编辑」才是 Markdown 原文，`#` `>` `|`
  这些符号淡化、标题与引用还保留层级；`⌘S` 保存，`Esc` 或「预览」回到阅读。落盘的仍是同一份 `.md`，
  没有第二份状态。
  老书的资料仍按人物、地点、设定的分组维护（带别名与显示级别 `name|brief|full`），大纲可整篇编辑，
  进度与角色状态只追加，版本可看每轮提交与恢复。
- **书骨架能自己定**（设置 →「维护书骨架」）：新建书写进书目录的那批文档——`README.md`、五层的种子文档、
  `chapters/_template.md`——现在是一份**书库级骨架**，只影响以后新建的书，已建的一动不动。按层列成一张表，
  每行标着「契约 / 可选 / 自定义」：点开仍是先读后编辑，改正文即可，第一次改动会把内置骨架整份复制到
  `<书库>/.motai/skeleton/`，之后的书都按它生成。契约文档（写作协议、技能、识别按路径写死的那 10 份）只能改
  不能删；可选文档能停用，停用后列表里留一行灰的、随时「恢复」；自己加的文档可增可删。另有「从书提取」——
  选一本书、选「只取结构 / 连正文一起」，看过预览再整份替换（人物卡、卷弧、细纲不进骨架，那是每本书自己的
  内容），以及「恢复内置骨架」一键回到出厂。
- **导出**收在书名那一行的 `⋯` 里（和卷行、章行的 `⋯` 同一列，点开是**整书 / 本卷 / 本章** Markdown
  或**整书 EPUB**）；书名行连同「← 书架」钉在左侧栏顶部，目录再长也不会跟着滚走。
  章节行 hover 出 `⋯`：改名、上移/下移、
  换卷、删除都在那里；树底部可新建章、新建卷。资料条目可指定分组（下拉里是已有分组，也能直接输入新分组）。
- **发布台（番茄连载）**：书名行 `⋯ → 发布台…`，同一个菜单里，和导出挨着。四页：**队列**（待发 / 已上传 /
  已定时 / 已发 / 审核未过，按上传截止排序，逾期、版本不一致、需确认已发各自标出来）、**计划**（每天几点发、
  每槽几章、每周几、上传提前多久、存稿缓冲目标 / 警戒、例外日期，右侧列出接下来 6 个槽）、**台账**
  （含已删除章节的历史）、**设置**（平台分类 / 标签 / 标题与简介覆盖 / 链接、五个上架里程碑、字数与标题阈值、
  可选每日提醒）。计划与每章状态存在书根的 `publish.json`（跟着书 git 走），书头常驻「存稿 N/M」。
  发布包可一次导出待发章节的纯文本，也可在任意状态「复制正文」；上传仍由你在番茄作家后台的存稿箱完成——
  墨台不保存平台登录态、不抓页面、不自动点发布，也不碰合同与分成。
- **六层识别（AI 补课）**：设定 / 人物 / 情节 / 细纲 / 状态每个页签都有「识别」。导入的书、或者写了一段时间、
  六层停在某一章的书，点一下就让墨台读正文、把这一层补起来。一次只处理 20 章，跑完停下，顶部写着
  「已识别 13/25 章」，想接着补就再点一次。
  - **先看结果再落盘**：AI 只往 `.motai/analysis/` 写暂存副本，右栏逐文件列出「新建 / 更新 / +12 −3」，
    可以点开看**自动区内的行级对照**，勾选后点「应用所选」才写进书里，并打一个 `分析：人物 ch-0001–ch-0020` 快照。
  - **自动区**：AI 只改 `<!-- motai:auto:begin -->` 与 `<!-- motai:auto:end -->` 之间的内容，区外你写的段落
    一个字节都不动；没有标记的模板文件会在末尾追加「## 识别补充」再放标记。
  - **一次阅读、五层复用**：先跑过的层会把每章一张的「底稿」留在 `.motai/analysis/extract/`，换一层识别时
    直接拿底稿装配，不重读正文；分批复跑也只补没抽过的章。
  - **独立会话**：识别跑在另一条会话里，正文照写不排队；「停止」是软停止，已抽到的底稿保留，下次接着用。
  - 标准档读一遍正文，精读档把每 4 章派给一个子代理细读；推断不出、拿不准的东西不写进书，只进这一轮的
    `report.md`「待确认」。

- **细纲总览**：右栏「细纲总览」标签列出全书每一章的细纲状态与开头一行，点一行直接跳到那一章。
- **结构编辑**：章节可以直接**拖动排序**（拖到某章上下半区插到它前面/后面，拖到卷标题就落到那卷末尾），
  也可以跨卷拖；卷标题的 `⋯` 能**改名卷**（显示名可以写中文，目录名仍是 `vol-01`）、**并入上一卷**、
  删除空卷（卷里还有章节时会拒绝，不会静默丢稿）。
- **改名/换卷/新建卷改用面板内弹窗**：Electron 渲染进程没有 `window.prompt`，之前这些动作会静默失效；
  现在用统一的输入弹窗（Enter 确认、Esc 取消、自动聚焦全选）。
- **窄面板/小窗口可用**：面板宽度 < 900px 时章节树收进抽屉（章条上 `☰` 打开，选章后自动收起）；
  < 1080px 时右侧栏改成覆盖式抽屉；书架与设置页的栅格会自己堆叠，不再有横向溢出。
- **设置页**：顶栏「⚙ 设置」——自动保存间隔（200–5000ms）、资料索引注入预算（4–64 KiB）、导出默认格式
  （`.md` / `.txt`）、「Agent 每轮自动快照」开关，以及只读的书库根目录与宿主能力。偏好在
  `<书库>/.motai/state.json`，对所有书生效；数值越界会被夹回合法区间并把结果回显。
- **改写建议卡片**：整章重写不再直接落盘——写作 Agent 会先调 `propose_action` 出一张卡片（`motai/write-proposal`），
  卡片里是这次改写的标题、意图与整章新正文；你点「应用」才写入并打快照，点「放弃」则一字不动。
  如果这一章在卡片展示期间被别处改过（`etag` 变了），应用会被拒绝而不是覆盖。
- **按轮版本**：每本书的目录就是一个 git 仓库，Agent 每一轮结束时自动提交一次（`第 N 轮（Agent）`）；
  「版本」面板可以看历史、手动「存快照」、把书稿**恢复到任意一个版本**（恢复前会自动先存当前状态，
  所以恢复本身也能再恢复回去）。投递后自动切到那个会话，不用自己复制粘贴。
- **「墨台写作」预设**：一个专为写小说配好的 Agent（文件/搜索/终端/技能/子代理/待办 + 写作用工具），
  带写作协议提示段和两个技能（`motai-craft` 手艺清单、`motai-workflow` 一章流水线）。

## 用「墨台写作」写一章

1. 面板里点「打开写作会话」：书目录成为 DSH 工作区，同时建一个预设为「墨台写作」的会话，界面直接切过去。
2. 想省事：在编辑器里写完一段后点 composer 的「续写」「审稿」，或者划选一段用浮条的「编辑」，
   请求会投递到这个会话，
   并自动把界面切过去（就是会话里出现一条你的指令，Agent 开始干活）。
3. 想自己说：直接在会话里讲「接着写第 3 章」或「把第 2 章改好」，Agent 会按 `motai-workflow` 的流水线
   读大纲/进度/角色状态、写正文、起子代理审稿、只修被指出的问题、回写进度。
4. 它改正文用的是原生文件工具，所以会话末尾的**改动卡片**和文件 diff 照常可用。

Agent 能用的 `motai_*` 工具：

| 工具 | 作用 |
|---|---|
| `motai_book` | 列出书库 / 读一本书 / 改书名作者简介 |
| `motai_structure` | 卷章树（含 `chapterId`）/ 新建 / 改名 / 删除章节 / 标 draft、done |
| `motai_context` | 读或追加 `setting/` 下的四个设定文档（outline、progress、character-states、style） |

正文不通过这些工具写：走原生 `read`/`write`/`edit`，这样宿主的逐轮改动卡片、diff、版本守卫都生效。

## 状态

| 里程碑 | 内容 | 状态 |
|---|---|---|
| **M0** | bundle 骨架、客户端产物、`sidebar.panellist` ↔ `main` 联动、`/api/motai/*` 通道 | ✅ 已装到本机并人眼确认渲染 |
| **M1** | 书库磁盘布局、`MotaiService`、14 个端点、书架 + 卷章树 + 编辑器 + 自动保存/冲突 | ✅ 代码完成，`npm run check` 通过 |
| **M2** | `motai-writer` 预设、`motai_*` 工具、上下文注入、触发链路、按轮版本 | ✅ 预设 + 4 个工具 + 2 个技能 + 上下文组装 + 触发链路 + 按轮版本 + 改写建议卡片 |
| **M3** | 大纲/细纲/进度/角色状态、重编号、资料索引、导出 | ✅ 资料库 + 索引注入 + 大纲/进度/角色 + 细纲（按章 beat）+ 移动/排序/重排章号 + 分级导出 |
| **M4** | 导入、设置页、i18n 全量、窄屏、详情页与 UX 评审 | ✅ 全部落地：导入（分片/64 MB）、设置页、窄屏抽屉、插件详情页、UX 评审修正、焦点陷阱、各标签独立重试、样式归一 |

M0 的六个 spike 结论回填在设计稿附录 C（S1/S2/S3 通过，S5 文件链路前半通过，S4/S6 归入 M2）。

## 版本

**版本号由作者决定，代码提交不跟着改版本。** 日常改动只提交代码与文档；作者说「发这一版」时才动
`package.json` 的 `version` 与本文件、CHANGELOG 的标题。

| 版本 | 状态 | 范围 |
| --- | --- | --- |
| `0.1.0-rc.1` | 当前版本 | 全部功能，含六层书目录（`world/` `cast/` `plot/` `state/` `craft/`）；早先建的 `setting/` 布局的书照样能开 |

只有这一个版本，没有别的在排期。

## 安装

包名 **`dsh-motai`**，MIT 许可，`package.json` 里声明了 `engines.dsh: ">=0.2.2-rc.5"`——DSH 版本低于它时
Plugin Manager 会在安装阶段就拒绝，而不是装上一个激活即炸的插件。

从源码目录装（开发用，目录被链接进 profile，改了源码刷新页面就见效）：

1. **界面**：Plugins → Add plugin → 选择本目录。
2. **`plugin_manager install_bundle`**：`target` 传本目录的绝对路径。

从 registry 装（发布之后）：

```text
plugin_manager install_bundle { "target": "dsh-motai" }
```

从 GitHub 装（不发布也能装，`#` 后面钉到 commit）：

```text
plugin_manager install_bundle { "target": "github:pengwow/MoTai#56cdfb9" }
```

- **钉 commit，别钉分支**：分支会漂，同一条命令下次装出来的就不是同一份东西。
- GitHub 安装**不跑构建**：仓库里提交了 `index.js` / `preset.js` / `client.js` 三个产物，所以装完即可用；
  反过来，改完源码要先 `npm run build` 再提交，否则别人装到的是旧构建。
- 装之前 DSH 会用 `git ls-remote` 探一次仓库（`githubConnectionTimeoutMs`，默认 5000ms）。网络到
  github.com 慢时这次探测就超时，报 `failedAt: "spec-host"`（`connection to github.com timed out after
  5000ms`）——包本身没问题，是探测期限太短：在 profile 的 `cordis.patch.yml` 里给
  `@deepseek-ai/dsh-plugin-manager` 加 `config.githubConnectionTimeoutMs`（比如 `60000`），或者改走下面的
  本地 tarball。
- 装完 profile 的 `package.json` 记的是 `github:pengwow/MoTai#<sha>`，`pnpm-lock.yaml` 记的是 codeload
  tarball 的 integrity；两行一起提交，换机器能装回同一份。

不想连 GitHub 时，本地打包再装（等价，只是不走网络）：

```bash
npm pack    # 产出 dsh-motai-0.1.0-rc.1.tgz，只含 files 里列的运行时产物
```

```text
plugin_manager install_bundle { "target": "file:/绝对路径/dsh-motai-0.1.0-rc.1.tgz" }
```

从 GitHub / tarball 装的是**拷贝**，不是目录链接：之后改这份源码不会影响已装的那份，要更新就按同一条
命令重装一次（改了 commit 才会装到新东西）。

改造后生效方式不同，注意区分：

- **宿主半**（`index.js`、路由、文件层）改动 → **重启 DSH**。
- **客户端半**（`client.js`）改动 → 刷新页面即可（客户端产物不支持热替换）。

安装后：左侧出现「墨台」，点开即书架。**从目录链接安装**时改 `package.json` 的包名需要重新装一次
（profile 里那条 bundle 记录按包名找），改代码不用。

## 数据放哪

- 书库根目录默认 `~/Documents/MoTai`，可用环境变量 `MOTAI_LIBRARY` 覆盖（需重启 DSH）。
- 一本书的目录结构：

```
<library>/b_xxxxxxxx/
├── book.json          # id / title / author / summary / schemaVersion
├── README.md          # 工程导航：六层各放什么、先读哪些、每章要更新哪些
├── world/             # ① 真相层：rules.md、timeline.md、clues.md、arcs/*.md（A 面 / B 面）
├── cast/              # ② 人物：index.md（S/A/B/C 索引）+ 一人一卡（frontmatter 写 tier）
├── plot/              # ③ 骨架：outline.md（总纲）、state-machine.md、beats/（每章细纲）
├── state/             # ④ 活文件：facts、cast-state、foreshadowing、hooks、tropes
├── chapters/          # ⑤ 正文：_template.md + vol-01/ch-0001-第一章.md
├── craft/             # ⑥ 规范：style.md（文风纪律）
└── .motai/            # 派生数据：stats.json / state.json / covers / analysis（可随时删）
```

`.motai/analysis/` 是六层识别的中间产物，删掉等于「从没识别过」，书稿不受影响：

```
.motai/analysis/
├── manifest.json                  # 每章底稿的 hash 与档位；各层已覆盖到哪些章
├── extract/<卷>/<章>.md           # 一章一张底稿：出场 / 事件 / 新设定 / 伏笔 / 人物变化 / 可引原句
└── runs/<run>/                    # 一次识别一个目录
    ├── run.json                   # 层、范围、档位、冻结的章节与 hash
    ├── pending.txt                # 本次要新抽的章
    ├── chapters/                  # 冻结的章节快照（期间改正文不影响这一批）
    ├── files/                     # 暂存文档，路径与书内一致
    └── report.md                  # 本次结论 / 待确认 / 没做
```

- 新建书按上面这套骨架落盘（`schemaVersion: 2`，14 份模板 + 第一章）；`_` 开头的文件不当章节扫。
- 书库的 `<书库>/.motai/skeleton/` 是「书骨架」：目录镜像一本书的六层，**没有清单文件**——文件在就写进新书，
  删掉某个可选文档就等于停用它。整个目录删掉就等于「从没改过」，新书回到内置的 14 份。
- 老书（v1 布局，即 `schemaVersion` 不是 2 的）保留旧布局：`setting/` 下的 outline / progress / character-states / style
  + `lore/` + `beats/`。插件两套并存，细纲路径跟着书的布局走，不做隐式迁移。

- 正文就是章节 `.md` 文件，可以直接用编辑器/`git` 查看与改动；插件不持有任何隐藏数据库。
- 上限：单章正文 2 MiB、单请求 4 MiB，超出返回 `413`。

## HTTP 端点

全部挂在 `ctx.connection.fetch.register` 之下（`/api` 之下、仅 owner peer 可达）：

| 方法 | 路径 | 用途 |
|---|---|---|
| GET | `/api/motai/health` | 版本、能力自检、书库根、spike 状态 |
| GET | `/api/motai/state` | 书架列表 + 上次打开的书 + 设置 |
| POST | `/api/motai/settings/save` | 保存设置（Host 负责夹取非法区间） |
| GET | `/api/motai/book/tree?bookId=` | 卷/章树（含字数与状态） |
| GET | `/api/motai/chapter?bookId=&chapterId=` | 章节正文 + `etag` |
| POST | `/api/motai/book/open` · `/book/create` · `/book/update` · `/book/delete` | 书 |
| POST | `/api/motai/book/adopt` | 把一个读不出来的书目录接回书架（见「打不开的书目录」） |
| GET | `/api/motai/book/cover-draft` | 取回 Agent 画好的封面草稿（客户端轮询） |
| GET · POST | `/api/motai/models` | 列可用模型（含推理档位）/ 设定这本书或书库默认用哪个 |
| POST | `/api/motai/chapter/create` · `/chapter/save` · `/chapter/rename` · `/chapter/delete` · `/chapter/status` | 章 |
| POST | `/api/motai/session/open` | 确保该书 workspace 与写作会话存在 |
| GET | `/api/motai/session/receipt?bookId=` | 取写作会话的最后一条回答（面板就地显示，不必跳会话） |
| POST | `/api/motai/write-request` | 把续写/审稿/改写派给写作会话 |
| GET | `/api/motai/version/list?bookId=` | 按轮版本历史 |
| POST | `/api/motai/version/create` · `/version/restore` | 手动快照 / 恢复到某个版本 |
| GET | `/api/motai/lore/list` · `/lore` · `/lore/search` · `/lore/index` | 资料列表 / 单条 / 搜索 / 上下文索引 |
| POST | `/api/motai/lore/save` · `/lore/delete` | 资料增改 / 删除 |
| POST | `/api/motai/lore/import` | 批量导入资料 / 角色卡（CSV / JSON，逐行校验） |
| GET | `/api/motai/doc?doc=` · POST `/doc/save` · `/doc/append` | 设定文档读写 / 追加 |
| GET · POST | `/api/motai/skeleton` · `/skeleton/doc` · `/skeleton/doc/save` · `/create` · `/delete` · `/restore` · `/reset` · `/extract` · `/apply` | 书库级书骨架：列表 / 读 / 写 / 新建 / 删除或停用 / 恢复内置正文 / 恢复出厂 / 从书提取（只返回预览）/ 原子替换整份 |
| GET | `/api/motai/beats?bookId=&chapterId=` · POST `/beats/save` | 本章细纲读 / 写（空内容等于删掉） |
| GET | `/api/motai/beats/overview?bookId=` | 全书细纲总览（每章是否有细纲 + 首行摘要） |
| POST | `/api/motai/chapter/place` | 把一章放到某卷的指定位置（拖拽排序的写入口） |
| POST | `/api/motai/volume/rename` · `/volume/delete` | 卷显示名 / 删除卷（非空卷必须给 `mergeInto`） |
| POST | `/api/motai/chapter/move` · `/chapter/renumber` · `/chapter/reorder` | 换卷 / 重排章号 / 卷内重排 |
| POST | `/api/motai/export` | 导出整书（或单卷 / 单章）Markdown / 纯文本 / EPUB（EPUB 以 base64 返回，`encoding: base64`） |
| GET | `/api/motai/publish?bookId=` | 发布台视图：计划、队列、台账、缓冲、提醒可用性、平台准备度 |
| POST | `/api/motai/publish/plan/save` · `/publish/platform/save` | 保存发布节奏 / 平台档案（带 `expectedRevision`） |
| POST | `/api/motai/publish/chapter/state` · `/publish/chapter/plan` | 标记章节状态（已传 / 已定时 / 已发 / 未过 / 跳过）/ 手改计划时间或标题覆盖 |
| POST | `/api/motai/publish/queue/add` · `/publish/reflow` | 把已完成章节加入队列 / 按计划重排未发布章节 |
| POST | `/api/motai/publish/pack` | 生成发布包（默认待发，显式 `chapterIds` 可取任意状态正文） |
| POST | `/api/motai/publish/reminder` | 开关每日提醒（落到 `ctx.schedule`；没有该服务时返回 503） |
| POST | `/api/motai/import/upload` · `/import/discard` | 分片暂存原文（2 MiB/片）/ 丢弃暂存（关掉弹窗时调用） |
| POST | `/api/motai/import/preview` · `/import/commit` | 导入既有书稿：用 `uploadId`（或小文件的内联 base64）→ 编码探测 + 分章预览 / 一次写入并快照 |
| GET | `/api/motai/analysis/status` · `/analysis/coverage` | 当前识别 run 的状态/进度/暂存清单 / 各层已覆盖多少章 |
| POST | `/api/motai/analysis/start` · `/analysis/continue` · `/analysis/cancel` | 开一批识别 / 接着跑中断的那一轮 / 软停止 |
| GET | `/api/motai/analysis/staged` · `/analysis/receipt` | 单个暂存文件与目标现状 / 分析会话最后一句话 |
| POST | `/api/motai/analysis/apply` · `/analysis/discard` | 应用勾选的暂存文件（只换自动区，然后快照）/ 丢弃这一轮 |

统一返回 `{ ok: true, data }` / `{ ok: false, code, message, details? }`，错误码：
`invalid_argument` / `not_found` / `conflict` / `limit_exceeded` / `unavailable` / `internal`。

## 结构

```
package.json           # exports + dsh.bundle.patch + dsh.client + files
cordis.patch.yml       # insert: motai
index.js               # 宿主半（构建产物，ESM）
client.js              # 客户端半（构建产物，经典脚本 + lazy CJS factory）
src/core/types.ts      # 两端共享的线上类型
src/core/words.ts      # 字数（CJK 按字、拉丁按词）
src/core/errors.ts     # MotaiError + 稳定错误码
src/core/layout.ts     # 书目录布局、标题清洗、章节文件名解析、路径校验
src/core/repo.ts       # BookRepo 接口（core 里唯一的 I/O 端口）
src/core/service.ts    # MotaiService：书 / 结构 / 正文，全部业务规则
src/core/skeleton.ts   # 书骨架：契约/可选/自定义三级、路径校验、只取结构、排序（纯函数）
src/core/publish.ts    # 发布：时区槽位、计划分配、状态机、Markdown→纯文本、内容哈希（纯函数）
src/host/index.ts      # 宿主适配：/api/motai/* 路由、能力探测、错误映射
src/host/repo.ts       # BookRepo 的 node:fs 实现
src/host/state.ts      # StatePort 的 .motai/state.json 实现
src/host/paths.ts      # 书库根解析（MOTAI_LIBRARY 或 ~/Documents/MoTai），两半共用
src/host/git.ts        # 按轮版本：书目录内 git init / 提交 / 历史 / 恢复
src/core/lore.ts       # 资料文件格式：frontmatter 解析/序列化、摘要
src/preset/index.ts    # 预设半：写作协议提示段 + 注册 motai_* 工具
src/preset/tools.ts    # 3 个 motai_* 工具的定义与执行
skills/motai-craft/    # 技能：写作手艺清单
skills/motai-workflow/ # 技能：一章的固定流水线
preset.js              # 预设半（构建产物，ESM，由 preset 的插件行加载）
src/client/api.ts      # 端点封装 + 错误对象
src/client/ctx.ts      # client ctx 的窄接口与 useTranslate
src/client/editor.tsx  # CodeMirror 6 编辑器（受控、IME 安全）
src/client/views/shelf.tsx    # 书架
src/client/views/project.tsx  # 卷章树 + 编辑/预览 + composer + 右栏
src/client/views/publish-desk.tsx # 发布台弹层：队列 / 计划 / 台账 / 设置
src/client/publish-css.ts     # 发布台的 `.pub-*` 样式（走 --mt-* 变量）
src/client/views/rail.tsx     # 右栏：分层页（设定 / 人物 / 情节 / 状态）与老页（资料 / 大纲 / 进度 / 角色 / 版本）
src/client/views/doc-view.tsx # 文档页：阅读视图 + 淡化标记的编辑器（样式也在这里）
src/client/views/skeleton.tsx # 设置 → 书骨架：列表、文档页、从书提取、恢复内置
src/client/doc-render.ts      # 文档渲染：宽表格压条目、自动区拆块（纯函数，smoke 里有断言）
src/client/panel.tsx   # 面板外壳（顶栏、错误条、两视图切换）
src/client/index.tsx   # 注册 sidebar.panellist + main
src/client/icon.tsx    # 侧栏图标（行样式由宿主负责）
src/client/i18n.ts     # zh/en 词典（locale/*.json 只放 meta）
locale/{en,zh}.json    # meta.title / meta.description / meta.detail
docs/DETAIL{,.zh}.md   # 详情页
icon.svg               # 36×36 插件图标
scripts/build.mjs      # esbuild：宿主 ESM + 客户端 ModuleLoader factory（客户端已 minify）
scripts/check-artifacts.mjs # 护栏：用当前 src/ 重建一遍，和仓库里的产物逐字节比对
scripts/smoke.mjs      # 免安装自检：路由、服务端到端、客户端注册、i18n、locale
scripts/bench-library.mjs # 规模自测：往临时书库直接写 N 本 × M 章，量 state/tree/保存
scripts/ui-smoke/      # 界面回归：真组件 + 假传输，在无头 Chrome 里点完整流程
scripts/design-shots/  # 真机截图（同一套假传输，产物进 docs/styles-demo/png）
```

## 开发

```sh
npm install        # 构建期依赖（esbuild / typescript / @types/*）+ CodeMirror / markdown-it
npm run check      # typecheck + build + smoke + check:artifacts（推荐提交前跑一遍）
npm run build      # 只重建 index.js / preset.js / client.js
npm run smoke      # 只跑自检（会临时用 .tmp/ 与系统临时目录，跑完清理）
npm run ui-smoke   # 界面回归：7 个流程 / 45 条断言，需要本机有 Chrome
node scripts/bench-library.mjs 10 100   # 规模：1000 章时书架与保存的耗时

# 改过工具定义后额外跑一次：用装着的 DSH 自己的 schema 校验器验证 parameters/output
ELECTRON_RUN_AS_NODE=1 "$DSH_NODE_EXECUTABLE" scripts/schema-check.mjs
```

工具定义是**手写的 raw JSON Schema**（因为 bundle 解析不到 `@deepseek-ai/dsh-tools`，用不了 `defineTool` 的编译）。
写错 schema 的代价是模型侧 400，所以 `scripts/schema-check.mjs` 用宿主的 `assertSupportedJsonSchema`
与 `validateJsonSchemaValue` 在本地先验一遍——它依赖已安装的 DSH，因此不在 `npm run check` 里。

`index.js` / `preset.js` / `client.js` 是**签进仓库的构建产物**：git 安装只拷贝仓库、不跑任何构建脚本，
所以源码动了而产物没跟着提交，别人装到的就是上一版。`npm run check:artifacts` 把当前 `src/` 在临时目录里
重建一遍（不动工作区），和仓库里的三个产物逐字节比对，不一致就失败并提示先 `npm run build`——忘了重建的提交
在这一步就被拦下，不会等到用户装完才发现。

构建约定（设计稿 §11.1）：客户端产物是 `window.__ModuleLoader__.load({ id, factory })` 的**经典脚本**，
factory 返回 Cordis 导出；`react` 与 `react/jsx-runtime` 必须保持 external，由页面模块表提供；第三方依赖
（CodeMirror、markdown-it）内联进产物。宿主半打包为无运行时依赖的 ESM。

`client.js` 打包后约 **748 KB（766,109 字节），gzip 257 KB**——CodeMirror 6 + markdown-it 全量内联，
构建时已 minify（未 minify 是 1.4 MB）。再往上加重的依赖前先看这个数：如果要拆，做成第二个客户端入口，
不要按需 `require`（客户端的模块表只有 react 那几个）。

`npm run ui-smoke` 不在 `npm run check` 里：它要本机 Chrome，而 `check` 必须在没有浏览器的机器上也能过。
发布前两个都跑。真机（真模型）那一段见 [docs/ACCEPTANCE.md](docs/ACCEPTANCE.md)。

## 已知限制 / 未验证项

- **浏览器侧 POST 端点**由面板通过 `fetch` 调用（owner cookie）：`scripts/smoke.mjs` 直接调宿主路由，
  `scripts/ui-smoke/` 在真浏览器里点界面（传输层是假的）。两段合起来覆盖了「界面 → 端点」的形状，但没有
  绕过鉴权去验证 cookie 本身；发布前按 [docs/ACCEPTANCE.md](docs/ACCEPTANCE.md) 用真模型走一遍。
- 变更卡片与按轮版本（S5 后半）依赖 M2 的 Agent 写入，真机验收清单第 1–4 条覆盖。
- **规模**：本机 1000 章（10 本 × 100 章）冷启动 `state()` 84–94 ms、热 14–15 ms；5000 章冷约 360 ms；
  书架不做全量正文扫描，所以章数上去后仍然是书架一次 `book.json` 读盘。数字变大先怀疑网络盘/同步盘。
- 「墨台写作」预设的**作用域**（工具与提示段只出现在该预设的会话）需要在重启后实测：如果预设作用域没生效，
  退化为在 `agent/created` 时把注册挂到 `agent.ctx`（设计稿附录 C 已记回退方案）。
- 建议卡片依赖 DSH 的 `actionCards` 服务：profile 里没有启用它时卡片不会出现（Agent 仍会按提示改写，只是直接落盘）。
  卡片按钮的文字由宿主渲染，`apply` 会显示为宿主的动词标签；卡片里的标题/意图是中文。
- 卡片一轮只能出一张，且必须先加载 `motai-proposal` 技能——这是卡片服务自己的闸门，不是插件的限制。
- 资料编辑是"标题 + 分组 + 级别 + 别名 + 正文"的表单，分组用 datalist 选已有分组或直接输入新分组；还没有独立的
  分组管理视图。细纲只作用于当前章，没有"批量看全书细纲"的视图。
- 导入只**新建**一本书，不会并进已有书的某个卷；单文件上限 **64 MB**、单次最多 **5000 章**（分片暂存在
  `<书库>/.motai/uploads/`，一小时没动静会被清掉）。编码是自动探测（BOM → 严格 UTF-8 → GB18030），
  没有手动指定编码的开关；分章规则只有内置四条，自定义正则留给后面。导入是同步请求：几千章的书要等
  十几秒，弹窗关掉不会中断写入（暂存文件仍在，可重新导入）。
- 章节排序支持拖拽（触屏/键盘仍可用 `⋯` 里的上移/下移）；卷 id 仍是 ascii（`vol-02`），中文名写在**卷显示名**里，
  存在 `book.json` 的 `volumeTitles`。删除卷必须指定合并目标，空卷才允许直接删。
- 设置是**书库级**的（所有书共用），没有按书覆盖；书库根目录只能通过 `MOTAI_LIBRARY` 改（设置页显示的是只读值）。
- 抽屉与弹窗共用一套焦点陷阱（Tab 循环、Esc 关闭、关闭后焦点回到原处）；两个抽屉互斥，开一个会自动关另一个。
- 发布台只做**账**，不做上传：不保存番茄登录态 / cookie、不抓作家后台、不自动点发布；哪一章进了存稿箱、哪一章
  已定时、哪一章已发出，都由你在发布台里标记（状态与正文哈希对不上会提示「本地稿已改」）。上架规则、签约与
  分成以番茄作家专区为准。每日提醒默认关闭，开启后由 DSH 自动化任务在 09:00 投递到写作会话，只提示不改稿；
  profile 没有 `ctx.schedule` 时开关置灰。
- 导出选 `.txt` 只是去掉标题井号与强调符号，不做更聪明的转换（不再改写你的句子）。
- EPUB 是**未压缩**的 ZIP（不引第三方压缩库，体积略大但完全合规，`unzip -t` 无错误）；转换覆盖段落、标题、
  粗体/斜体、行内代码、无序列表与**本地图片**（相对章节目录，png/jpg/gif/webp/svg/avif，单张 ≤8 MB、整本 ≤64 MB、
  最多 200 张；远程 URL 与越界路径不打包，会以 warning 返回）。表格仍按原文落进 `<p>`。
- 版本依赖机器上有 `git`：没有 git 时建书、编辑一切正常，只是没有历史（宿主日志会留一行 warning）。
- 恢复是"把文件退回该版本再提交一次"，不改写历史；恢复前那一次自动快照名为 `before-restore …`。
- 「续写/审稿/拟细纲/编辑」「引用」投递的是固定模板 + 当前章与最近章节路径；composer 里的指令与设置页的资料注入
  预算是可调的，但模板本身的段落顺序不能改。
- 四个工具（`motai_book` / `motai_structure` / `motai_lore` / `motai_context`）。设计稿里的 `motai_snapshot`
  **没有注册**：版本走面板的版本页，Agent 要用历史就直接用 `git`（预设里带 bash）。不注册空壳工具。
- 预设半与宿主半各自持有一个 `MotaiService`（同一个书库目录），服务内的写锁是按实例的；两个入口同时写同一文件
  理论上可能交错。实际只在你保存正文的同时让 Agent 改结构时才可能碰到，仍未收敛到单一服务。
- 单文件客户端产物 `client.js` 约 1.4 MB（CodeMirror 6 + markdown-it 全量内联），首次加载后走缓存。
- 「墨台 / MoTai」的商标与同名产品未做核查，公开分发前需人工确认。

## v1 明确不做

下面这些是**故意留到 v1 之后**的，不是没做完的bug；写在这里是为了不让用户去猜：

- AI **润色简介**（封面已经能交给 Agent，简介还只能手写）。
- 导入：自定义分章正则、手动指定编码、并进已有书的某个卷（目前只会新建一本书）。
- 资料的**分组管理视图**（现在只能在条目表单里用 datalist 选或新建分组）。
- `motai_snapshot` 工具（版本只从面板走，或让 Agent 自己用 `git`）。
- `.docx` / PDF 导出（只有 Markdown / 纯文本 / EPUB）。
- 自动上传 / 浏览器自动化 / 平台登录态 / 抓取平台已发状态；发布台只记你确认的事实。
- 多平台（起点 / 晋江 / 七猫）、平台数据看板、合同与分成建议。
- 跨章节**全文搜索**（书架搜索只匹配书名与作者）。
- 多个书库根、按书覆盖设置（设置是书库级的，根目录只能改 `MOTAI_LIBRARY`）。
- 手机专用布局（窄屏会切成抽屉，但不是给手机用的）。
- 协作、云同步、多端实时同步。
