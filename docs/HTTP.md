# HTTP 端点

> 返回 [README](../README.md)

全部挂在 `ctx.connection.fetch.register` 之下（`/api` 之下、仅 owner peer 可达）：

| 方法 | 路径 | 用途 |
|---|---|---|
| GET | `/api/motai/health` | 版本、能力自检、书库根与来源/是否可编辑/是否存在、spike 状态 |
| GET | `/api/motai/state` | 书架列表 + 上次打开的书 + 设置 |
| POST | `/api/motai/settings/save` | 保存设置（Host 负责夹取非法区间） |
| POST | `/api/motai/library/check` | 只读检查候选书库目录（来源锁定、绝对路径、是否库内部、空/已有书、可写、父目录、需确认） |
| POST | `/api/motai/library/switch` | 切换当前书库：只改 `~/.motai/config.json` 的指向，不搬旧库；空库种设置与骨架 |
| GET | `/api/motai/book/tree?bookId=` | 卷/章树（含字数与状态） |
| GET | `/api/motai/chapter?bookId=&chapterId=` | 章节正文 + `etag` |
| POST | `/api/motai/book/open` · `/book/create` · `/book/update` · `/book/delete` | 书 |
| POST | `/api/motai/book/adopt` | 把一个读不出来的书目录接回书架（见「打不开的书目录」） |
| GET | `/api/motai/book/cover-draft` | 取回 Agent 画好的封面草稿（客户端轮询） |
| GET · POST | `/api/motai/models` | 列可用模型（含推理档位）/ 设定这本书或书库默认用哪个 |
| POST | `/api/motai/chapter/create` · `/chapter/save` · `/chapter/rename` · `/chapter/delete` · `/chapter/status` | 章 |
| POST | `/api/motai/session/open` | 确保该书 workspace 与写作会话存在 |
| GET | `/api/motai/session/receipt?bookId=` | 取写作会话的最后一条回答（面板就地显示，不必跳会话） |
| GET | `/api/motai/session/state?bookId=` | 写作会话是否在跑、排着几条、有没有没被取走的输入（输入栏队列条用） |
| GET | `/api/motai/session/pending?bookId=` | 这本书两条会话（写作 / 识别）各自在等什么：`kind`、`callId`、题面与选项 |
| POST | `/api/motai/session/answer` | 把一道待答的题交回会话（`answers` 每问一项，不改书；会话正忙时回 `queued: true`） |
| POST | `/api/motai/write-request` | 把续写/审稿/改写派给写作会话 |
| GET | `/api/motai/version/list?bookId=` | 按轮版本历史 |
| POST | `/api/motai/version/create` · `/version/restore` | 手动快照 / 恢复到某个版本 |
| GET | `/api/motai/lore/list` · `/lore` · `/lore/search` · `/lore/index` | 资料列表 / 单条 / 搜索 / 上下文索引 |
| POST | `/api/motai/lore/save` · `/lore/delete` | 资料增改 / 删除 |
| POST | `/api/motai/lore/import` | 批量导入资料 / 角色卡（CSV / JSON，逐行校验） |
| GET | `/api/motai/doc?doc=` · POST `/doc/save` · `/doc/append` | 设定文档读写 / 追加 |
| GET · POST | `/api/motai/book/readme` | 分层书的工程导航（`README.md`）：读 / 写。它不在五层里，所以不走 `/doc` |
| GET · POST | `/api/motai/skeleton` · `/skeleton/doc` · `/skeleton/doc/save` · `/create` · `/delete` · `/restore` · `/reset` · `/extract` · `/apply` | 书库级书骨架：列表 / 读 / 写 / 新建 / 删除或停用 / 恢复内置正文 / 恢复出厂 / 从书提取（只返回预览）/ 原子替换整份 |
| POST | `/api/motai/skeleton/layer/create` · `/update` · `/delete` | 骨架里的自定义层：新建（目录 + `_layer.json` + 起始文档）/ 改名与用途 / 连文档删除 |
| POST | `/api/motai/doc/generate` · GET `/doc/generate/status` · POST `/doc/generate/apply` · `/discard` · GET `/doc/generate/latest` | AI 生成文档草稿：开一次生成 / 轮询（`running`·`ready`·`stalled`，`ready` 带正文）/ 应用（`force` 只跳过基线检查）/ 丢弃 / 某文档最新的未应用草稿 |
| GET | `/api/motai/book/layers?bookId=` | 一本书的层表（内置四层 + 自定义层，含标题与一句用途）：右栏页签用，不读正文 |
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
| POST | `/api/motai/import/upload` · `/import/discard` | 分片暂存原文（2 MiB/片；`kind: "library"` 时按书库包上限）/ 丢弃暂存（关掉弹窗时调用） |
| POST | `/api/motai/import/preview` · `/import/commit` | 导入既有书稿：用 `uploadId`（或小文件的内联 base64）→ 编码探测 + 分章预览 / 一次写入并快照 |
| POST | `/api/motai/library/export` | 整库导出到指定文件夹：`MoTai-YYYY-MM-DD.zip`，每本可读书 + 自定义骨架 + 清单，不含 `.git/`、`.motai/` |
| POST | `/api/motai/library/import/preview` | 只读预览整库包：逐本冲突/忙/同名、骨架安装或保留、warning |
| POST | `/api/motai/library/import/commit` | 逐本导入：`import` 选中的 id、`replace` 要替换的 id；旧书进 `.motai/trash/`，单本失败返回 `failed[]` |
| GET | `/api/motai/analysis/status` · `/analysis/coverage` | 当前识别 run 的状态/进度/暂存清单 / 各层已覆盖多少章 |
| POST | `/api/motai/analysis/start` · `/analysis/continue` · `/analysis/cancel` | 开一批识别 / 接着跑中断的那一轮 / 软停止 |
| GET | `/api/motai/analysis/staged` · `/analysis/receipt` | 单个暂存文件与目标现状 / 分析会话最后一句话 |
| POST | `/api/motai/analysis/apply` · `/analysis/discard` | 应用勾选的暂存文件（只换自动区，然后快照）/ 丢弃这一轮 |

统一返回 `{ ok: true, data }` / `{ ok: false, code, message, details? }`，错误码：
`invalid_argument` / `not_found` / `conflict` / `limit_exceeded` / `unavailable` / `internal`，
书库相关还有 `not_directory` / `not_writable` / `library_missing` / `env_override` / `unsafe_path` /
`needs_confirm` / `same_root` / `inside_library` / `empty_library` / `archive_too_large` /
`archive_corrupt` / `unsupported_format` / `book_busy` / `book_conflict` / `import_failed`。
