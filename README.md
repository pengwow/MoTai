# 墨台 MoTai — DSH 叙事创作工作台

**把一个故事，做成一套可以一直写下去的工程。**

墨台跑在 DeepSeek Harness 里：**一个作品 = 一个目录 = 一个 DSH 工作区**。正文、设定、人物、细纲、
版本都是磁盘上真实的 Markdown / git 文件，Agent 用原生文件工具读写，宿主的 diff、改动卡片与版本守卫
照常生效；插件不持有隐藏数据库。

第一个形态是**故事文本**——小说和剧本共用同一套作品目录、正文编辑、分层资料、AI 写作与版本链路；
番茄发布台先服务小说连载。后续再把同一份故事底本扩展到**有声书、漫改**，让它继续被拆稿、录制与分发。

当前版本 **0.2.0** · [更新日志](CHANGELOG.md) · [完整功能](https://github.com/pengwow/MoTai/blob/main/docs/FEATURES.md)

## 一个故事，多种形态

| 故事文本（小说 / 剧本） | 有声书 | 漫改 |
|:---:|:---:|:---:|
| ✅ 现在可用 | 规划中 | 规划中 |

小说和剧本都是文本，不拆成两个工具；故事文本、有声书、漫改会共用同一套作品目录与资料层。
后两项目前是方向，不排具体版本。

## 界面

| 书架：继续写 / 最近改动 / 近七日写作活跃度 | 写作台：卷·章树 + 编辑器 + 章节状态与导出 |
|:---:|:---:|
| ![书架](https://raw.githubusercontent.com/pengwow/MoTai/main/docs/assets/light-shelf.png) | ![写作台](https://raw.githubusercontent.com/pengwow/MoTai/main/docs/assets/light-project.png) |

| 写作 · 划线就地编辑（选中正文，就地写要求；改写先看对照再采纳） | 深色（暖墨底，同一套排版与度量） |
|:---:|:---:|
| ![划线就地编辑](https://raw.githubusercontent.com/pengwow/MoTai/main/docs/assets/2026-12-09-selection-2.png) | ![深色写作台](https://raw.githubusercontent.com/pengwow/MoTai/main/docs/assets/dark-project.png) |

![输入栏：引用的原文、你写的要求与「发送」](https://raw.githubusercontent.com/pengwow/MoTai/main/docs/assets/2026-12-09-composer-send.png)

输入栏只管说清楚要做什么：引用一段原文当上下文，写下要求，`↵` 或「发送」交给会话。定稿章的按钮会变成
`→ 写下一章`，续写落到下一章而不是往交付稿后面追加。

| 书内搜索：`⌘⇧F`，正文 / 资料分开查，结果按章分组 | 跳过去之后收成一条：`2 / 4`、`↑↓` 逐处、「全部」再展开 |
|:---:|:---:|
| ![书内搜索](https://raw.githubusercontent.com/pengwow/MoTai/main/docs/assets/light-search-panel.png) | ![搜索条](https://raw.githubusercontent.com/pengwow/MoTai/main/docs/assets/light-search-bar.png) |

这些图不是画稿，是真实组件渲染的；浅色与深色是同一套排版的两套色板。
更多截图见 [docs/styles-demo](https://github.com/pengwow/MoTai/blob/main/docs/styles-demo/README.md)。

## 现在能做什么

当前版本聚焦**故事文本**（小说 / 剧本）——两者共用同一套正文、目录与版本：

- **书架与导入**：继续阅读、最近改动、近 7 天写作活跃度；书卡封面可上传或按书名生成；`.txt` / `.md`
  分章导入，先预览再落盘。
- **写作台**：卷·章树、CodeMirror 编辑器、排版预览；三栏宽度可拖，窄屏收成抽屉，自动保存带冲突提示。
- **书内搜索**：`⌘⇧F` 查全书正文与资料，结果按章分组、片段带上下文；`↵` 跳到命中处（光标落在词尾、
  命中居中，本章其它命中淡底），资料命中直接打开右栏那篇；跳完收成一条 bar，`↑ ↓` 逐处走。
- **AI 写作**：续写 / 发送（按你写的要求改）/ 审稿 / 拟细纲 / 划线改写；定稿章的续写自动接着下一章，
  改写先出对照、点「采纳」才落盘，投递不跳页。
- **分层资料**：设定 / 人物 / 情节 / 细纲 / 状态；AI 识别先写暂存副本，勾选「应用所选」才进书，
  自动区外一个字不动。
- **AI 起草文档**：设定 / 人物 / 情节 / 细纲 / 状态与自定义层的任一文档都能「整篇生成」或「续写」；
  草稿先预览、可看逐行对照，点「应用」才落盘，生成期间原文被改会先警告。
- **版本与导出**：书目录就是 git 仓库，每轮自动快照、可恢复到任意版本；整书 / 本卷 / 本章 Markdown、
  纯文本、EPUB。
- **番茄发布台**：队列 / 计划 / 台账 / 设置，存稿缓冲、上传截止与逾期提示；只记你确认的事实，不自动上传。
- **书骨架**：新建书用的 14 份文档可在设置里维护；契约文档只能改、可选文档可停用、自定义文档可增删。
- **模型与设置**：按书选写作模型、书库级设置、按轮自动快照开关。
- **通用外观**：界面字体与四档字号、阅读字体与字号、行高、版心；改动即时生效，只存在本机，不进书库备份。

完整功能、写作流程与 `motai_*` 工具见 [docs/FEATURES.md](https://github.com/pengwow/MoTai/blob/main/docs/FEATURES.md)。

## 进行中迭代计划

发布台 v1.1「队列的日常操作」：批量标记、行内菜单、异常处置、台账筛选、`⌘S`、窄屏条目卡。

![发布台 · 队列（v1.1 目标原型）](https://raw.githubusercontent.com/pengwow/MoTai/main/docs/assets/2026-12-09-publish-queue.png)

[迭代清单、进度与验收](https://github.com/pengwow/MoTai/blob/main/docs/ROADMAP.md)

## 安装

- **界面**：Plugins → Add plugin → 选择本目录。
- **`plugin_manager`**：`target` 传本目录的绝对路径；或 `github:pengwow/MoTai#<commit>`（钉 commit，别钉分支）。

DSH 版本要求、registry / GitHub / 本地 tarball 三种装法、安装后的生效方式，见 [docs/INSTALL.md](https://github.com/pengwow/MoTai/blob/main/docs/INSTALL.md)。
安装后左侧出现「墨台」，点开即书架；新建书、点「打开写作会话」就能开始写，具体流程见 [docs/FEATURES.md](https://github.com/pengwow/MoTai/blob/main/docs/FEATURES.md)。
书库默认在 `~/Documents/MoTai`，可在「设置 → 书库」里改（`MOTAI_LIBRARY` 仍可覆盖并锁定）；整库可导出一个 zip 备份、在另一台机器导入。目录结构与派生数据见 [docs/DATA.md](https://github.com/pengwow/MoTai/blob/main/docs/DATA.md)。

## 文档

| 文档 | 内容 |
|---|---|
| [完整功能](https://github.com/pengwow/MoTai/blob/main/docs/FEATURES.md) | 逐项功能、写作流程、`motai_*` 工具 |
| [安装](https://github.com/pengwow/MoTai/blob/main/docs/INSTALL.md) | 版本要求、三种装法、GitHub 超时与本地 tarball |
| [数据与目录](https://github.com/pengwow/MoTai/blob/main/docs/DATA.md) | 书库位置、书目录骨架、`.motai/analysis`、上限 |
| [HTTP 端点](https://github.com/pengwow/MoTai/blob/main/docs/HTTP.md) | `/api/motai/*` 全表与统一返回格式 |
| [开发](https://github.com/pengwow/MoTai/blob/main/docs/DEVELOPMENT.md) | 代码结构、构建产物、开发命令与客户端体积 |
| [状态与版本](https://github.com/pengwow/MoTai/blob/main/docs/STATUS.md) | 里程碑、版本策略 |
| [进行中迭代计划](https://github.com/pengwow/MoTai/blob/main/docs/ROADMAP.md) | 发布台 v1.1 清单与验收 |
| [已知限制](https://github.com/pengwow/MoTai/blob/main/docs/LIMITATIONS.md) | 未验证项与 v1 明确不做 |
| [验收清单](https://github.com/pengwow/MoTai/blob/main/docs/ACCEPTANCE.md) | 真机验收步骤 |

## 许可

MIT，见 [LICENSE](LICENSE)。
