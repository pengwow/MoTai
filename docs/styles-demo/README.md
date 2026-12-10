# 墨台 · 浅色 / 深色

一套设计语言，两套色板。**已落地到 `src/client`**——下面的图不是画稿，是真实组件渲染出来的。

- 对比总览：[`overview.png`](../assets/overview.png)
- 单图（1440×900 @2x）：
  [浅色书架](../assets/light-shelf.png) · [浅色编辑](../assets/light-project.png) · [浅色预览](../assets/light-preview.png)
  · [深色书架](../assets/dark-shelf.png) · [深色编辑](../assets/dark-project.png) · [深色预览](../assets/dark-preview.png)
- 封面与表单：[编辑书籍](../assets/light-book.png)（AI 封面按钮当前置灰，见 README 说明）
- 选中文字与浮条：[浅色](../assets/light-select.png) · [深色](../assets/dark-select.png)
- 选区动作：[就地编辑](../assets/light-select-edit.png)（划选 → 编辑 → 指令框） · [引用](../assets/light-select-quote.png)（原文进输入栏当上下文）
- 输入栏：[写了要求、发送按钮亮起](../assets/2026-12-09-composer-send.png) · [定稿章的按钮是「写下一章」](../assets/2026-12-09-composer-next.png)
  · [排队：在跑 + 等待中](../assets/2026-12-09-composer-queue.png)
- 书内搜索：[面板](../assets/light-search-panel.png)（按章分组、片段带上下文） · [跳转后的 bar](../assets/light-search-bar.png)（`2 / 4`、`↑↓` 逐处走）
  · [资料范围](../assets/light-search-docs.png)（行尾「在资料里打开」）
- 识别运行态：[正在写](../assets/light-analysis-running.png)（四步 + 当前动作） · [没有新动静](../assets/light-analysis-stale.png)（90 秒后转琥珀）
- 会话在等你：[输入栏上的问题卡](../assets/light-pending-question.png)（选一项 → 回答，人留在本章） · [识别面板里的同一张卡](../assets/light-analysis-pending.png)（主行换成「会话在等你回答」）
- 首次打开：[空书架](../assets/light-shelf-empty.png) · [深色空书架](../assets/dark-shelf-empty.png)
- 目录修复：[打不开的书目录](../assets/light-shelf-broken.png)

## 两套色板，同一套排版

浅色与深色共用同一份组件 CSS，差异只有 `theme.ts` 里的两组颜色：

| | 浅色 | 深色 |
|---|---|---|
| 页面底 | `#fcfaf5` 米白纸 | `#14110e` 暖墨 |
| 正文区 | `#fffdf9` | `#1a1612` |
| 正文色 | `#2a241c` | `#dfd5c4` |
| 强调色 | `#a8452f` 朱砂 | `#c75b41` 提亮朱砂 |
| 分隔线 | `#eae3d4` 暖灰 | 暖白 8.5% 透明 |
| 选中 | 朱砂 16% | 朱砂 22% |

**不动的**：宋体正文 17.5px / 行高 2.05 / 首行缩进 2em / 正文宽 604px / 章节树 234px /
圆角 12px / 卡片只有描边没有投影 / 标题双细线 / 书架卡片式封面。

这套排版是产品的骨相：正文用宋体 + 缩进 + 2.05 行高，读起来是**书稿**；换成黑体 + 1.9 行高，
同样的界面立刻变成**编辑器**，和 DSH 自己的控制台抢视觉。所以深色不是「反色」——底色走暖墨、
强调色提亮一档、分隔线改用半透明（纯色线在深底上会发灰），字重和度量一律不动。

两个细节：**强调色用朱砂不用蓝**（墨台的名字里有「墨」，朱砂是印泥色，和米白纸放一起是「稿纸 + 印章」，
只出现在主按钮、当前章节竖条、选中文字三处）；**浅色不用纯白**（`#fcfaf5` 低 3% 亮度，长时间写作不刺眼，
也让「正文区比书架更亮」这层纸张关系成立）。

## 代码落在哪

| 文件 | 改动 |
|---|---|
| `src/client/theme.ts` | 新增。`--mt-*` token 层：共享排版 + 两套色板 + `.motai-bar/.motai-title/.motai-prose` 等少数布局类 |
| `src/client/styles.ts` | 原语只认 `--mt-*`；新增 `dashedButton`；`pageTitle` 改宋体 |
| `src/client/panel.tsx` | 根节点挂 `motai-root` 并注入主题样式；顶栏改成品牌块 + 细线 |
| `src/client/views/shelf.tsx` | 封面出血到卡片顶、卡片 12px 圆角无投影、虚线「新建书」补第四格 |
| `src/client/views/project.tsx` | 章节树 234px、当前章左侧朱砂竖条、正文区独立底色、composer 按提案重做 |
| `src/client/editor.tsx` | 字号/行距/量宽改引用 token，去掉行号（书稿不该有行号） |
| 其余 4 个视图 | 只做 token 换名，没有结构改动 |
| `core/types.ts` + `core/service.ts` | `MotaiState` 增加 `recent` / `activity`；`listBooks` 收成 `scanShelf` 一次扫描同时产出书单、最近改动、七日计数 |
| `views/shelf.tsx` | 继续写 + 最近改动 + 近七日 + 深链跳章；卡片加封面与标签 |
| `cover.ts` | 程序化 SVG 封面生成 + 上传图片裁剪压缩 |
| `views/book-editor.tsx` | 新建 / 编辑共用的书籍表单 |
| `core/service.ts` | `normalizeTags` / `normalizeCover`（宿主侧夹取与体积上限） |
| `dismiss.ts` | 点外部关闭菜单（书卡 / 导出 / 章节 / 卷） |
| `core/palette.ts` | 六组封面色板的单一来源：客户端生成封面与给 Agent 的封面提示读同一份 |
| `theme.ts` | 选中文字底色：只留一层（原生 `::selection` 钉到 `--mt-sel`，关掉 CodeMirror 自绘的那层——两层叠加会出现深浅两条边） |
| `views/book-editor.tsx` | AI 封面：投递 `mode:'cover'` → 每 1.5s 轮询 `/book/cover-draft` → 取回入预览（超时/失败各有说明，可「取回」补一次） |
| `core/service.ts` + `host/index.ts` | `readCoverDraft` 读 `.motai/covers/` 里最新一张可用文件；`buildCoverPrompt` 只给书信息 + SVG 硬性契约 |

深色跟着宿主走：DSH 用 `body[data-ds-dark-theme]` 切暗色，`theme.ts` 同时写了 `:root[...]` 与
`body[...]` 两个前缀，所以**不需要新设置项**，主题跟着「设置」里的明暗切换。

## 复现

```bash
node scripts/design-shots/build.mjs   # 全部截图（需先 npm i --no-save react react-dom）
python3 docs/styles-demo/sheet.py     # overview.png 拼版，需要 Pillow
```

回归用的状态图（菜单展开、点外部关闭、设置页、深链跳章、新建/编辑书、AI 封面两种状态）落在
`.tmp/design-shots/`，只有需要长期留档的那几张才拷进 `png/`。

`scripts/design-shots/` 是一个渲染夹具：把真实的 `MotaiPanel` 挂进浏览器，只把 HTTP 传输换成
`api-stub.ts` 的假数据，然后用 headless Chrome 截图。`build.mjs` 里三种视图（shelf / project /
preview）× 明暗两态，就是上表那六张图。设计改动跑一遍这个，比肉眼过页面快。

`docs/styles-demo/build.mjs` 是上一轮的纯 HTML 画稿（`node docs/styles-demo/build.mjs` 会重新生成
`html/`），留着方便在**没装插件**的环境里看方案；它和 `src/` 已经不同源，别拿它当实现验收。

## 书籍表单：新建与编辑是同一张

`重命名` 改成了 `编辑`，但它开的不再是一个输入框，而是完整的书籍表单（新建书也走同一张）。
浅色 / 深色两版见 [`png/book-editor.png`](../assets/book-editor.png)。

| 字段 | 说明 |
|---|---|
| 封面 | **上传图片**：浏览器里裁剪成 480×640 JPEG（4 MB 的手机照片落不到 `book.json` 里）；**生成封面**：按书名做一张 SVG（配色由标题哈希决定，「换一版」换构图）；**移除封面** |
| 书名 / 作者 | 必填 / 可空；改书名时，生成的封面会跟着重画，上传的不会动 |
| 标签 | 回车或逗号成词，退格删末个；最多 8 个、每个 24 字 |
| 简介 | 200 字上限，带计数；只在书架和表单里显示 |

**封面怎么存**：两种来源都变成 data URL 写进 `book.json`——生成的是 ~2 KB 的 SVG，上传的是裁好的
~40 KB JPEG。宿主超 220 KB 直接拒绝。这样不需要新路由、不需要二进制响应（`route()` 只会 JSON 化），
书库仍然是「一个目录 + 可读的 JSON」，`git diff` 也看得见。

**没有封面时**：书架不再画一条彩色空带，而是用同一个生成器按标题现算一张——所以新书一建出来就「像本书」。
`defaultCover()` 带缓存，不会每次渲染都重算。

**AI 部分说明白**：这轮**没有**接「AI 生成封面」和「AI 润色简介」。DSH 里有 `image_generation` 工具，
但它是给 Agent 用的、不是给插件调的；要接就得新增一个 write mode（把「画封面 / 润色简介」投给书的写作会话），
再用 `session/receipt` 轮询回填。那条链路已经在仓库里（`write-request` + `session/receipt`），但正是另一个
Agent 这两轮在改的文件，我不想在它上面叠。**这一步是明确待做，不是忘了。**

## 书架：从三张卡变成一个桌面

之前书架只有一行卡片，1440px 下整页空一半——这不是「留白」，是没内容。现在按桌面来排：

| 区块 | 内容 | 数据从哪来 |
|---|---|---|
| 继续写 | 全库最后动过的那一章：书名、卷章、字数、多久以前 | 章节 `mtimeMs` |
| 书卡 | 4 列，最后一格是虚线「新建书」 | 书库索引 |
| 最近改动 | 跨书 7 行，点任意一行**直接跳到那一章** | 同上，按时间倒序 |
| 近七日 | 每天改动过的章节数，今天那根用朱砂 | 同一批 `mtime` 按本地日期分桶 |

关键取舍：**没有假图表**。宿主本来就在 `stats.json` 里存了每章的 `mtimeMs`（`ensureStats`），所以
「最近改动」「近七日」都是零成本派生，不用新增记账。代价是「近七日」统计的是**章数**不是字数：
要按天算字数就得有历史记录，而现在没有，编一个出来只会骗人。

顺带的收益：书架现在能**深链到某一章**。`Project` 多了 `initialChapterId`，`panel.tsx` 的
`openChapter(bookId, chapterId)` 一路传下去，点「打开这一章」不会再落到第一章。

## 上一轮 UI 修复（交互与排版，不是风格）

用户实际使用里报的四个问题，图和修复都在 [`png/ui-fixes.png`](../assets/ui-fixes.png)：

| 问题 | 原因 | 修复 |
|---|---|---|
| 书籍卡 `⋯` 菜单关不掉，只能 Esc | 只有 Esc 监听，没有点击外部 | 新增 [`dismiss.ts`](../../src/client/dismiss.ts) 的 `useDismissOnOutside`，用捕获阶段监听 `mousedown`；看书卡、导出、章节、卷四处菜单全部接上 |
| 进设置页出不来 | `SettingsView` 没有返回入口 | 加「← 书架」，`panel.tsx` 传 `onBack` |
| 右侧栏只显示首字（资/纲/细/进/角/版） | 折叠态按钮渲染 `icon` 单字 | 改成竖排完整标签（`writing-mode: vertical-rl`）；「细纲总览」缩为「细纲」，展开后 6 个标签一行放得下 |
| 文字跑出按钮（预览/导出/打开写作会话/存快照） | 按钮没设 `nowrap`，又允许被压缩 | `button` 统一加 `whiteSpace: nowrap` + `flex: 0 0 auto`；章节栏 `flexWrap: wrap`；`row` 可换行；版本面板的按钮与说明改成上下排列 |

顺带修的：卡片 `overflow:hidden` 会裁掉自己的菜单（封面出血改用圆角代替裁剪）；菜单项里的「删除」因为
内联 `color` 压过样式表一直不红；书库搜索框会把＋/↥ 两个按钮挤到下一行；设置页输入框拉满 800px；
复选框是浏览器默认蓝（改成朱砂）。

`scripts/design-shots/build.mjs` 因此多出五张**回归图**（不进 docs，落在 `.tmp/design-shots/`）：
`shelf-menu`（菜单打开）、`shelf-dismissed`（点外部后菜单消失）、`rail-open`（右栏展开、1180px）、
`export-menu`、`settings`。宽 1180 是故意的——上面这些问题在 1440px 下都看不出来。

## 已知取舍

- 书架没有画稿里的「最近改动 / 本周字数」两块：那需要新的宿主端点（按章取最近改动、按天统计），
  属于功能不是样式，这一轮没做。
- composer 的「发送」只负责**说清楚要做什么**，不选模型、不选语气：模型在书头那个胶囊里，
  语气/长度这类要求本来就写在输入框里。发送走独立的 `instruct` 动作（提示词里不掺「接着往下写」），
  所以它和续写不会互相冒充；发出去之后引用条清空，因为引用是给这一次动作的上下文。
- 行号移除后，定位靠章节树；如果以后有人需要，`editor.tsx` 里加回 `lineNumbers()` 即可。
