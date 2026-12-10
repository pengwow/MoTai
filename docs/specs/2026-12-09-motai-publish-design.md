# 墨台设计：发布台（番茄连载上架）

- 版本：v0.1（草案，待评审）
- 状态：**已实现**（2026-12-09，见 §17「实现记录」）
- 日期：2026-12-09
- 范围：一本书写完之后的「发布」环节——平台配置清单、发布计划、章节状态台账、发布包、可选提醒。
- 不做：自动上传 / 自动点发布 / 浏览器自动化 / 平台数据抓取。
- 前置：现有书目录（`book.json` + `chapters/`）、章节状态（`draft` / `done`）、分级导出、书目录内 git 按轮快照。

---

## 1. 要解决什么

墨台现在的最后一公里是「导出」：整书 / 本卷 / 本章，Markdown / 纯文本 / EPUB。导出解决的是
「把稿子拿出来」，不解决「拿出去之后怎么发」：

1. 番茄后台要的是**按章**的标题与正文，不是一整本书；导出后还要自己拆、自己清 Markdown。
2. 什么时候该传、传没传、传到哪一步，全靠脑子记；断更和漏更往往不是写不出来，是**发布环节掉链子**。
3. 平台侧的资格链（实名、签约、建书、分类、标签、封面、审核、上架）和内容链（章节）混在一起，
   第一次发书的人不知道先做哪一步。
4. 平台有存稿箱和定时发布，但墨台不知道「平台里还压着几章」，也就没法提前提醒补存稿。

目标：把「发布」变成一本可执行的账——**书有计划、章有状态、到点有提醒、出门有包**。
发布动作仍然由作者在番茄后台完成，定时由平台执行；墨台负责确定性：该发什么、何时该传、传到了哪一步、
本地稿和平台版本是否一致。

非目标（本轮明确不做）：自动上传、自动点发布、浏览器自动化、保存平台登录态与 cookie、抓取平台已发状态、
多平台、代签合同、平台数据看板、按平台尺寸生成封面。

---

## 2. 结论

1. **截至本次查证，番茄没有面向个人作者的公开「发布 API」。** 公开可查的是作家专区（网页后台）与
   作家助手；建书、发章、签约、上架都在后台里点。因此 v1 不做自动上传，做「发布台 + 发布包 + 台账」。
2. **「定时」落在番茄，不落在墨台。** 番茄后台提供存稿箱与定时发布（以后台当前版本为准）：
   作者提前把章节放进去、设好时间，到点平台自己发。电脑关机、DSH 没开都不影响。
3. **墨台真正要提醒的不是「发布时间」，是「上传截止时间」。** 提前一天进存稿箱，给审核与改稿留余量；
   平台存稿保持 3–7 章，断一天不至于开天窗。
4. **DSH 的 `ctx.schedule` 只做可选提醒，不做发布执行器。** 它是「到点往会话投递一句话」：
   Host 必须运行、错过只补最后一次、每次投递会真的开一轮 Agent、没有「上传成功」的执行回执。
5. **台账放书根的 `publish.json`，不放 `.motai/`。** 书的 git 仓库忽略 `.motai/`，而发布计划与状态
   应该跟正文一起被按轮快照记录、能 diff、能恢复；`.motai/publish/` 只放可随时删的导出中间物。

---

## 3. 方案对比

| | 做法 | 代价 | 风险 | 结论 |
|---|---|---|---|---|
| **A. 书内发布台账** | `<书>/publish.json` 存平台档案、发布节奏、每章状态；纯函数算「下一章 / 缓冲 / 逾期」；书头 `⋯` 开「发布台」；导出待发纯文本包 | 中：一个 core 模块 + 九个端点 + 一个弹层 | 状态要人工标记；平台规则变化要改配置 | **采用** |
| B. 库级发布中心 | 跨书看板、后台 worker、平台适配器、SQLite / domain KV、重试队列 | 高：新服务、新存储、新进程 | 与「书目录即工作区、文件为真、无隐藏 DB」冲突；只有一个平台，过度设计 | 不做 |
| C. 只做发布包 | 把导出扩成「去 Markdown、按章拆、生成书名 / 简介 / 标签清单」 | 低：一两天 | 不解决「何时传、传到哪、有没有漏」 | 不够 |
| D. 浏览器自动化 | Playwright / Chrome DevTools MCP 打开作家后台填表、点发布 | 很高：登录态、验证码、改版、平台条款 | 后台一改版就坏；账号风险由作者承担 | v1 不碰 |

选 A 的理由：与墨台现有架构同构。发布状态跟书走、能 git、能 diff、能 grep；计划计算是纯函数，可单测；
不新增进程、数据库、凭据。以后要加「半自动填表」或「库级看板」，是在 A 的台账上加，不用推翻。

---

## 4. 平台侧怎么配置（番茄）

### 4.1 三件事分开

番茄是免费阅读平台，「发布」「签约」「上架 / 推荐」不是同一件事：

- **发布**：章节通过审核，读者能看到。
- **签约**：与平台签电子合同，决定收益与授权方式（独家 / 非独家、分成、版权期限）。
- **上架 / 推荐**：作品进入平台的分发与推荐体系；免费平台更多体现为流量，而不是「付费上架」。

墨台用「发布」做章节动作，用「里程碑」记签约与上架，不把三件事混成一个按钮。

### 4.2 配置清单

| 层 | 配置项 | 何时做 | 墨台怎么帮 |
|---|---|---|---|
| **账号** | 注册 / 登录、实名认证、手机号与收款信息、签约（独家 / 分成 / 版权期限） | 一次 | 带日期的勾选清单；只提示，不代操作、不存凭据 |
| **作品** | 书名、作者名、分类（男频 / 女频 + 二级）、标签、简介、封面、首发 / 授权 | 每本书一次 | 从 `book.json` 映射；缺项标红；封面导出成图片；分类 / 平台标签单独存 |
| **章节** | 卷、章号、标题、正文、定时发布、作者的话 | 每章 | 发布包 + 复制按钮 + 上传截止提醒；不自动提交 |
| **运营** | 审核结果、推荐、数据、完结 | 持续 | 台账记 `blocked` / `published`；不抓平台数据 |

### 4.3 里程碑

`platformBook.milestones` 五个布尔值：

```text
账号注册 → 实名认证 → 签约 → 已建书 → 已上架（能搜到）
```

只是备忘录，不阻塞发布。勾选变化写进 `log`，台账能看出「哪天签的约」。

### 4.4 平台规则参数

不硬编码平台数字。`rules` 全部可配置，默认值标明「建议值，以后台当前提示为准」，只做软提示：

| 字段 | 默认 | 用途 |
|---|---|---|
| `minWords` | 2000 | 低于此值给 warning，不阻止 |
| `titleMax` | 30 | 章节标题过长 warning |
| `summaryMax` | 500 | 简介过长 warning |
| `tagsMax` | 5 | 平台标签数量提示 |
| `allowImages` | false | 正文含图片时 warning（番茄正文以文字为主） |

### 4.5 与 `book.json` 的映射

- `title` / `author` / `summary` / `tags` 默认取 `book.json`；平台差异写进 `platformBook.overrides`，
  不复制一份完整元数据，避免两处打架。
- `category` / `platformTags` 是平台专有字段，只存 `publish.json`。
- 封面：`book.json.cover` 是 data URL；发布台提供「导出封面图片」，按原格式下载（SVG / JPEG），
  并提示「尺寸与格式以后台要求为准」。v1 不做服务端裁剪。

---

## 5. 数据模型

### 5.1 位置

```
<书>/
├── book.json          # 书名 / 作者 / 简介 / 标签 / 封面（既有）
├── publish.json       # 发布计划 + 平台档案 + 每章状态 + 日志（新增）
├── chapters/          # 正文（既有）
└── .motai/
    └── publish/       # 发布包中间物，可随时删（新增）
```

`publish.json` 进书目录的 git：按轮快照会带上它，版本面板能恢复「上周的发布计划」。
`.motai/` 已被书仓库忽略，所以导出中间物放那里，不污染历史。

### 5.2 完整示例

```json
{
  "schemaVersion": 1,
  "revision": 7,
  "platform": "fanqie",
  "plan": {
    "enabled": true,
    "timezone": "Asia/Shanghai",
    "startAt": "2026-12-10T12:00:00+08:00",
    "cadence": {
      "times": ["12:00"],
      "chaptersPerSlot": 2,
      "weekdays": []
    },
    "leadHours": 24,
    "buffer": { "target": 6, "warnBelow": 3 },
    "exceptions": ["2027-02-01"]
  },
  "platformBook": {
    "category": "都市",
    "platformTags": ["都市", "异能"],
    "overrides": { "title": null, "summary": null },
    "url": null,
    "milestones": {
      "account": true,
      "verified": true,
      "contracted": false,
      "bookCreated": true,
      "listed": false
    }
  },
  "rules": {
    "minWords": 2000,
    "titleMax": 30,
    "summaryMax": 500,
    "tagsMax": 5,
    "allowImages": false
  },
  "chapters": {
    "chapters/vol-01/ch-0012-夜航.md": {
      "state": "uploaded",
      "pinned": false,
      "plannedAt": "2026-12-11T04:00:00.000Z",
      "uploadBy": "2026-12-10T04:00:00.000Z",
      "uploadedAt": "2026-12-09T12:10:00.000Z",
      "scheduledAt": null,
      "publishedAt": null,
      "platformChapterId": null,
      "platformUrl": null,
      "reason": null,
      "contentHash": "sha256:9f2c4d7ae18b30c5a1b2c3d4e5f60718293a4b5c6d7e8f9012345678abcdef01",
      "titleOverride": null,
      "note": "",
      "updatedAt": "2026-12-09T12:10:00.000Z"
    }
  },
  "retired": {},
  "reminder": {
    "enabled": false,
    "time": "09:00",
    "scheduleId": null
  },
  "log": [
    {
      "at": "2026-12-09T12:10:00.000Z",
      "chapterId": "chapters/vol-01/ch-0012-夜航.md",
      "action": "uploaded",
      "detail": ""
    }
  ]
}
```

### 5.3 字段语义

| 字段 | 语义 |
|---|---|
| `schemaVersion` | 当前为 1；不认识的版本报错，不猜 |
| `platform` | 当前固定 `"fanqie"`；多平台时升 `schemaVersion` 迁移 |
| `revision` | 整数，每次写 `publish.json` 自增；请求带 `expectedRevision`，不一致返回 `conflict` |
| `plan.enabled` | 是否启用发布计划；停用时不再排期、不创建提醒，台账仍可读写 |
| `plan.timezone` | IANA 时区，当前固定 `Asia/Shanghai`；用于本地时刻与显示 |
| `plan.startAt` | 首次发布时刻，RFC3339 带偏移；早于当前时间时，过去的槽不再分配 |
| `plan.cadence.times` | 本地 `HH:mm` 列表，至少一个，去重后按升序；一天可多个发布时刻 |
| `plan.cadence.chaptersPerSlot` | 每个时刻发几章，1–10 |
| `plan.cadence.weekdays` | ISO 周几（周一 1 … 周日 7）；空数组表示每天 |
| `plan.leadHours` | 上传提前量，0–168 小时；`uploadBy = plannedAt - leadHours` |
| `plan.buffer.target` / `warnBelow` | 平台存稿目标 / 警戒线，按「已上传或已定时、尚未到发布时间」的章节数算 |
| `plan.exceptions` | 本地日期 `YYYY-MM-DD`，当天不生成槽（春节、断更等） |
| `platformBook.overrides` | `title` / `summary` 的 null 表示沿用 `book.json`；非空则覆盖 |
| `rules` | 软校验参数，见 §4.4 |
| `chapters[path]` | 以章节相对路径为键；路径变化时随章节改名 / 换卷搬键 |
| `state` | `ready` / `uploaded` / `scheduled` / `published` / `blocked` / `skipped`；无记录 = 未入队 |
| `plannedAt` / `uploadBy` | 由计划算出的 UTC 时间；已上传及之后的状态冻结，不随节奏调整而移动 |
| `pinned` | true 表示作者手改了 `plannedAt`；重排与改节奏都跳过它，但仍占槽容量 |
| `contentHash` | 进入 `uploaded` / `scheduled` / `published` 时服务端对**发布纯文本（标题 + 正文）**算的 SHA-256 |
| `uploadedAt` / `scheduledAt` / `publishedAt` | 进入对应状态的时间；撤回时清空，但 `log` 保留 |
| `platformChapterId` / `platformUrl` | 平台章号 / 链接，人工填写，可空 |
| `reason` | `blocked` 的原因；其他状态为空 |
| `titleOverride` | 平台标题覆盖；null 表示用章节标题 |
| `note` | 作者的话 / 平台章末备注，发布包一并带出 |
| `updatedAt` | 该章记录最后一次变更时间 |
| `retired` | 已从书里删除的章节记录，保留平台历史（键仍是原路径） |
| `reminder` | 可选的 DSH 提醒；`scheduleId` 是宿主任务 id |
| `log` | 最近 200 条操作，超出从旧到新截断 |

`plan.enabled = false` 时：不再分配新槽、不再创建提醒；已有章节状态与台账保留，发布台仍可查看、
手动标记、导出发布包。重新启用后，从下一个未来槽继续排。

准备度（`readiness`）检查 7 项：书名、作者、简介、分类、平台标签、封面、`milestones.bookCreated`。
`total = 7`，`missing` 存中文字段名，只做提示，不阻止发布。

### 5.4 章节改名 / 换卷 / 删除

`renameChapter` / `moveChapter` / `placeChapter` 成功后，同步把 `chapters[oldPath]` 搬到新键，
`plannedAt` 与状态不变；`log` 记一条 `renamed` / `moved`。

`deleteChapter` 不抹历史：把记录挪进 `retired[oldPath]`，加 `retiredAt` 与 `reason: "chapter-deleted"`。
如果这一章已经 `published`，删除前二次确认，提示「平台上的章节不会跟着删」。

外部直接改文件名（不经墨台）会让记录失联：`GET /publish` 把这类键列进 `attention.orphan`
（`retired` 的键不参与判断），台账页提供「标记为已下架」或「删除记录」，不自动猜它对应哪一章。

### 5.5 并发与写入

- 所有写操作走 `MotaiService` 现有的串行写锁；`publish.json` 先写临时文件再 `rename`，和 `state.json` 同法。
- 每次成功写入 `revision + 1`、`updatedAt` 更新。
- 客户端用 `expectedRevision` 提交；两个窗口同时改，后到的返回 `conflict`，界面提示「另一处已经改过，重新加载」。
- `publish.json` 读不出来（坏 JSON / 版本不认识）时，发布台显示错误并允许「重建空台账」，
  **不静默覆盖**；重建前把原文件备份成 `publish.json.broken-<时间>`。

---

## 6. 计划怎么算

### 6.1 生成发布槽

从 `startAt` 的本地日期开始，逐日生成：

```text
for day from startAt.date:
  if day in exceptions: skip
  if weekdays 非空 and isoWeekday(day) not in weekdays: skip
  for time in sorted(times):
    slot = localDateTime(day, time, timezone)
    if slot < startAt: continue
    yield slot, capacity = chaptersPerSlot
```

时间运算全部用 IANA 时区（`Asia/Shanghai`），存 UTC；跨时区 / 夏令时由日期库语义处理，
不手写月份加减。

### 6.2 分配与冻结

1. **冻结**：状态为 `uploaded` / `scheduled` / `published`，或 `pinned = true` 的章节保留原 `plannedAt`，
   并占用对应槽的容量（按槽计数，不是按时间去重）。
2. **候选**：按卷 / 章顺序，取 `done`、未 `skipped`、未 `retired`、非冻结、非 `blocked` 的章节；
   没有记录的视为未入队，`state = ready` 的按 ready 参与排期。
3. 从 `startAt` 起找未占满的槽，按顺序填；每章写 `plannedAt` 与 `uploadBy`。
4. 已发布 / 已上传的章节不受节奏调整影响；改节奏只重排 `ready` 与未入队章节。

### 6.3 缓冲与到期

- **存稿缓冲** = `state in (uploaded, scheduled)` 且 `plannedAt > now` 的章节数。
- **可撑天数** = 缓冲数 / 每天章数；每天章数 = `times.length × chaptersPerSlot`（近似，不扣例外日）。
- **到期** = `ready` 且 `uploadBy <= now`；**今日窗口** = `ready` 且 `uploadBy` 落在未来 24 小时内。
- **逾期** = `state in (ready, uploaded)` 且 `now > plannedAt`（错过发布时刻还没传 / 没设定时）。
- **待确认** = `state === scheduled` 且 `now > plannedAt`（平台应该已经发了，等作者确认）。

### 6.4 重排

不自动改日期。逾期只标 `late`，作者点「重排未发布章节」才动作：

- 从 `max(now + leadHours, startAt)` 起重新生成槽；
- 只重排 `ready` 与未入队章节，顺序不变；
- 冻结章节占用的槽跳过；
- 返回重排了多少章、第一章的新时间，以及每章重排前的 `plannedAt`（`previous`）。

> 实现上不引入「撤销栈」：界面拿响应里的 `previous` 再提交一次普通保存，就回到重排前的计划。
> 服务端只把这次动作记进 `log`，不保存额外历史。

### 6.5 默认建议

- 每天 1–2 章，`times: ["12:00"]`，`chaptersPerSlot: 1–2`。
- `leadHours: 24`，平台存稿保持 3–7 章（`target: 6`、`warnBelow: 3`）。
- 首日可以一次传 3 章（新书期），之后滚动补；不把整本一次塞进存稿箱。

**何时上传**：不是到点才传，而是**提前一天进存稿箱**。每天固定一个「备稿窗口」
（例如 20:00 传明天 / 后天的章节），比每章到点操作稳；审核、定时、发布都在平台侧完成。

---

## 7. 章节状态机

```text
(未入队) --加入队列--> ready --已放存稿箱--> uploaded --已设定时--> scheduled --平台已发--> published
                         ^                      |                       |
                         |                      +------ 审核未过 ------> blocked
                         +--------------------------- 改好重传 ----------+
     任意非 published --跳过--> skipped --恢复--> ready
     published --重置发布状态（二次确认）--> ready
     published --平台下架--> blocked
```

`ready` 也可以直接到 `scheduled` / `published`：一次上传里就设了定时、或直接发了，不用先补记 `uploaded`。
以 §7.1 的迁移表为准，图只画主路径。

### 7.1 合法迁移

| 从 | 到 | 触发 | 必填 / 副作用 |
|---|---|---|---|
| 无 | `ready` | 加入队列 | 章节必须 `done`；分配 `plannedAt` |
| `ready` | `uploaded` | 已放存稿箱 | 服务端算 `contentHash`，记 `uploadedAt` |
| `ready` | `scheduled` | 已传并设了定时 | 同 `uploaded`（算 hash、记 `uploadedAt`），另记 `scheduledAt` |
| `ready` | `published` | 已直接发布 | 同 `uploaded`，另记 `publishedAt` |
| `uploaded` | `scheduled` | 补记定时 | 记 `scheduledAt` |
| `uploaded` / `scheduled` | `published` | 平台已发 | 记 `publishedAt`；可填平台章号 / 链接 |
| `uploaded` / `scheduled` | `ready` | 撤回 / 要改 | 清 `uploadedAt` / `scheduledAt`，保留日志 |
| `ready` / `uploaded` / `scheduled` | `blocked` | 审核未过 / 平台拒 | 必填 `reason` |
| `published` | `blocked` | 平台下架 | 必填 `reason` |
| `blocked` | `ready` | 改好重传 | 清 `reason` |
| 任意非 `published` | `skipped` | 跳过（番外 / 重复） | 从队列移除 |
| `skipped` | `ready` | 恢复 | 重新分配 `plannedAt` |
| `published` | `ready` | 重置发布状态 | 二次确认；清发布字段，保留日志 |

其余迁移返回 `conflict`，不静默改。

### 7.2 派生标记

| 标记 | 条件 | 界面 |
|---|---|---|
| `late` | `state in (ready, uploaded) && now > plannedAt` | 橙点「已过计划时间」 |
| `awaiting-confirm` | `state === scheduled && now > plannedAt` | 蓝橙点「该确认已发了」 |
| `stale` | 状态为 `uploaded` / `scheduled` / `published`，且当前发布纯文本 hash ≠ `contentHash` | 橙条「本地稿已改，平台版本旧」 |
| `short` | 字数 < `rules.minWords` | 灰字提示，不阻止 |
| `draft-again` | `state === ready` 但章节状态已退回 `draft`（入队后又改过正文） | 橙条「正文改过，需确认」；发布包带 warning |
| `long-title` | 标题长度 > `rules.titleMax` | 灰字提示 |
| `has-images` | 正文含图片且 `rules.allowImages === false` | 黄字提示，发布包丢弃图片 |
| `orphan` | 记录键在书里找不到对应章节 | 台账单列 |
| `missing-cover` | `book.json.cover` 为空 | 准备度缺项 |

### 7.3 `stale` 的处理

不自动改状态。界面给两个动作：

- **接受本地版本**：把 `contentHash` 更新为当前值；平台上海是旧文——等于承认「我知道，不重传」。
- **重新上传**：状态回到 `ready`，保留 `uploadedAt` 历史，发布包重新生成。

---

## 8. 发布包

### 8.1 纯文本化

输入是章节 Markdown，输出是平台正文纯文本。规则按顺序执行：

1. 去掉开头 YAML frontmatter（`---` 包起来的 `key: value` 块）。
2. 去掉 ATX 标题标记（`#+ `），保留标题文字。
3. 去掉强调标记（`**` / `*` / `_` / `~~`）与行内代码反引号。
4. 链接 `[文字](url)` → 文字；图片 `![alt](src)` → 丢弃并记 warning。
5. 引用块 `> ` 去掉标记，保留文字。
6. 列表标记（`- ` / `* ` / `1. `）去掉，保留条目文字。
7. 代码围栏去掉围栏行，保留内容并记 warning（小说里不常见）。
8. HTML 标签去掉，保留文本。
9. 分隔线（`---` / `***` / `___`）转成一个空行，记 warning（场景分隔建议用空行）。
10. 行尾空格去掉；`\r\n` → `\n`；连续 3 个以上换行压成 2 个；首尾 trim。

`contentHash` 算在**第 10 步之后的标题 + `\n` + 正文**上：只改 Markdown 标记、不改文字不会误报，
但改标题或改正文都会让 `stale` 亮起。

### 8.2 输出

每章：

```ts
{
  chapterId: string
  title: string        // titleOverride ?? 章节标题
  body: string
  words: number
  warnings: string[]
}
```

整本书另带清单：书名、作者、分类、平台标签、简介、封面（从 `book.json` 导出）、发布节奏、里程碑、准备度缺项。

两种用法：

- **逐章复制**：界面上「复制标题」「复制正文」「复制标题 + 正文」，手动粘贴最快。
- **合并下载**：一个 `.txt`，章节之间用空行 + 标题分隔；文件名 `<书名>-待发-YYYY-MM-DD.txt`。

默认选区：`ready` 且 `uploadBy <= now + 24h` 的章节；没有就取队列最前 3 章。
用户可以勾选任意章节生成。

### 8.3 上限

- 单次最多 100 章。
- 单章正文沿用现有 2 MiB 上限；整包总文本上限 8 MiB。
- 超出返回 `limit_exceeded`，提示分批。

服务端不把整本书读进内存：按章节逐个读、算、放进结果，达到上限即停。

---

## 9. 界面

### 9.1 入口

- 书头 `⋯` 菜单最上面加「发布台…」，下面用分隔线隔开原有的整书 / 本卷 / 本章导出。
- 书头常驻一个小胶囊「存稿 3/6」；低于 `warnBelow` 变红，点击直接开发布台。
  计划未启用时不显示。
- 章节行尾加一个 3px 状态点（已发 / 已传 / 逾期 / 不一致），hover 出文字；点击开发布台并定位到该章。

### 9.2 发布台弹层

宽 `min(1100px, 92vw)`，高 `86vh`，沿用现有弹层的焦点陷阱、`Esc` 关闭、关闭后焦点回到触发按钮。
四个页签：

**计划**

- 开关、开始时间、发布时刻（可多个）、每槽章数、星期几、提前量、缓冲目标 / 警戒线、例外日期。
- 未来 6 个槽的预览（日期 + 时刻 + 将发哪几章）。
- 「保存计划」「重排未发布章节」（二次确认，显示影响几章）。
- 校验就地提示：时刻格式、提前量范围、`warnBelow <= target`、开始时间是否已过去。

**队列**

- 列：章 / 字数 / 状态 / 计划发布 / 上传截止 / 操作。
- 筛选：全部 / 待发 / 已传 / 异常（逾期、待确认、审核不过、不一致、失联）。
- 批量：加入队列、标记已传、标记已发、跳过、重排。
- 行内菜单：复制标题 / 正文、标记已传 / 已定时 / 已发 / 审核未过、改计划时间、改标题、作者的话。
- 异常行置顶，带一句原因；`stale` 行给「接受本地版本 / 重新上传」。

**台账**

- 全部记录，含 `retired` 与 `orphan`；按状态 / 时间筛选。
- 最近 200 条操作日志（谁在什么时候把哪章改成了什么）。
- 平台章号 / 链接可编辑，点链接在浏览器打开。

**设置**

- 平台书信息：分类、平台标签、封面导出、平台链接。
- 规则阈值（§4.4）。
- 里程碑勾选（§4.3）。
- 提醒开关与时间（§11），不可用时给一行说明。
- 发布包导出：选区、合并下载、生成清单。

### 9.3 状态与颜色

沿用现有主题变量，不新增硬编码色板：

| 语义 | 表现 |
|---|---|
| 待发 / 已入队 | 墨色文字 + 空心点 |
| 已传 / 已定时 | 蓝点 |
| 已发 | 绿点 |
| 审核不过 / 下架 | 红点 |
| 逾期 / 版本不一致 | 橙点 / 橙条 |
| 跳过 / 失联 | 灰点 |

`prefers-reduced-motion` 下不播放状态切换动画；颜色之外始终带文字，不靠颜色单独传达状态。

### 9.4 窄屏与键盘

- 面板 < 900px 时弹层整页化，队列表压成条目卡（首行章名 + 状态，次行计划 / 截止，操作收进 `⋯`）。
- `Tab` 在弹层内循环；`Esc` 关闭；`⌘S` 保存当前页签（计划 / 设置）。
- 批量操作有确认；「标记已发」不自动勾选下一章，避免误触。

### 9.5 原型

下面是原型渲染，不是画稿：`scripts/design-shots/publish-desk.tsx` 用**真实主题变量与排版**，
在无头 Chrome 里叠在真实项目视图上（背景是真组件，传输是假数据）。跑
`node scripts/design-shots/build-publish.mjs` 可重新生成。

**队列**：异常置顶，状态、计划发布、上传截止、操作在一行里；逾期 / 审核未过 / 版本不一致各有行内说明。

![发布台 · 队列](https://raw.githubusercontent.com/pengwow/MoTai/main/docs/assets/2026-12-09-publish-queue.png)

**计划**：节奏、时刻、提前量、缓冲与例外日期；右侧是未来 6 个发布槽，底部给出每周需要与当前存稿。

![发布台 · 计划](https://raw.githubusercontent.com/pengwow/MoTai/main/docs/assets/2026-12-09-publish-plan.png)

**设置**：平台档案、里程碑、规则阈值、提醒开关与发布包。

![发布台 · 设置](https://raw.githubusercontent.com/pengwow/MoTai/main/docs/assets/2026-12-09-publish-settings.png)

**台账**：全部记录与操作日志。

![发布台 · 台账](https://raw.githubusercontent.com/pengwow/MoTai/main/docs/assets/2026-12-09-publish-ledger.png)

**深色**：同一套排版与状态色，暖墨底。

![发布台 · 深色队列](https://raw.githubusercontent.com/pengwow/MoTai/main/docs/assets/2026-12-09-publish-queue-dark.png)

---

## 10. 接口

全部挂在现有 `ctx.connection.fetch.register` 之下，仅 owner peer 可达，返回
`{ ok: true, data }` / `{ ok: false, code, message, details? }`。

| 方法 | 路径 | 用途 |
|---|---|---|
| GET | `/api/motai/publish?bookId=` | 计划 + 队列 + 缓冲 + 异常 + 准备度 + 提醒状态 |
| POST | `/api/motai/publish/plan/save` | 保存计划（`expectedRevision`） |
| POST | `/api/motai/publish/platform/save` | 平台书信息 / 规则 / 里程碑 |
| POST | `/api/motai/publish/chapter/state` | 状态迁移（服务端算 hash） |
| POST | `/api/motai/publish/chapter/plan` | 单章覆盖发布时间 / 标题 / 作者的话 |
| POST | `/api/motai/publish/queue/add` | 把已完成章节加入队列 |
| POST | `/api/motai/publish/reflow` | 重排未发布章节 |
| POST | `/api/motai/publish/pack` | 生成发布包 |
| POST | `/api/motai/publish/reminder` | 开 / 关 / 改 DSH 提醒 |

### 10.1 `PublishView`

```ts
type PublishState = 'ready' | 'uploaded' | 'scheduled' | 'published' | 'blocked' | 'skipped'

interface PublishView {
  revision: number
  plan: PublishPlan
  platformBook: PlatformBook
  rules: PublishRules
  queue: PublishQueueItem[]      // 最多 100 条：异常 + 接下来要发的
  buffer: {
    count: number
    target: number
    warnBelow: number
    days: number
  }
  attention: {
    due: string[]                // 已到上传截止
    today: string[]              // 未来 24h 内到截止
    late: string[]
    awaiting: string[]           // 已过计划发布时刻的 scheduled
    stale: string[]
    blocked: string[]
    orphan: string[]
  }
  readiness: {
    score: number
    total: number
    missing: string[]
  }
  reminder: {
    available: boolean
    enabled: boolean
    time: string
    scheduleId: string | null
  }
}

interface PublishQueueItem {
  chapterId: string
  title: string
  words: number
  state: PublishState
  plannedAt: string | null
  uploadBy: string | null
  flags: Array<'late' | 'awaiting-confirm' | 'stale' | 'short' | 'draft-again' | 'long-title' | 'has-images'>
}
```

### 10.2 请求要点

- `plan/save`：`{ bookId, plan, expectedRevision }`；返回完整 `PublishView`。
- `platform/save`：`{ bookId, platformBook, rules, expectedRevision }`。
- `chapter/state`：`{ bookId, chapterId, to, expectedRevision, platformChapterId?, platformUrl?, scheduledAt?, publishedAt?, reason?, reset? }`。
  `to = blocked` 必填 `reason`；`published → ready` 必须带 `reset: true`，界面二次确认。
- `chapter/plan`：`{ bookId, chapterId, plannedAt?, titleOverride?, note?, expectedRevision }`。
  传 `plannedAt` 会把该章标成 `pinned = true`，服务端同时重算 `uploadBy`；传 `plannedAt: null`
  会清空 `plannedAt` / `uploadBy` 与 `pinned`，重新参与排期。
- `queue/add`：`{ bookId, chapterIds, expectedRevision }`；整批校验，任一不是 `done` 就整批拒绝，不做部分入队。
- `reflow`：`{ bookId, expectedRevision }`；返回 `{ view, previous: Record<chapterId, string | null>, moved }`。
- `pack`：`{ bookId, chapterIds? }`；返回 `{ book, files, warnings }`。
- `reminder`：`{ bookId, enabled, time }`；需要宿主有 `schedule` 服务，否则 `unavailable`。

所有写接口校验 `bookId` 属于书库、`chapterId` 在树里、`expectedRevision` 一致；错误码沿用
`invalid_argument` / `not_found` / `conflict` / `limit_exceeded` / `unavailable` / `internal`。

---

## 11. 自动化边界：DSH 的 `ctx.schedule` 用在哪、不用在哪

### 11.1 为什么不用它执行上传 / 发布

`@deepseek-ai/dsh-schedule` 的语义是「到点把一条 prompt 投递到某个会话」：

- **Host 必须运行**；错过只补最近一次（recurring 任务），不是精确执行器。
- 每次投递会**真的开一轮 Agent**，消耗 token；回执只证明「消息进了会话收件箱」，不证明「发布成功」。
- 最小间隔 60 秒；`new` 目标还有创建间隔下限。
- 投递至少一次，崩溃可能重复；没有幂等键给外部发布用。

拿它当发布执行器，是把提醒系统当 job runner 用，可靠性对不上。**发布时刻由平台存稿箱保证。**

### 11.2 提醒任务契约

一本书最多一个每日任务，默认关闭：

| 项 | 值 |
|---|---|
| `title` | `墨台发布提醒 · <书名>`（≤120 字） |
| `timing` | `{ kind: "daily", daily: { time, time_zone: "Asia/Shanghai" } }`，默认 `09:00` |
| `target` | 这本书的写作会话（`state.sessions[bookId]`）；没有就 `new_once`，`create: { cwd: 书目录, agentPreset: "motai-writer" }` |
| `prompt` | 固定模板，见下 |
| 存储 | `publish.json.reminder.scheduleId` |

```text
[墨台发布提醒] 这是墨台发布台生成的提醒，不是写作指令。
读取当前书目录的 publish.json，按 plan 计算今天需要放进番茄存稿箱的章节、上传截止时间与当前存稿缓冲。
用三行以内告诉作者：章节、截止、缓冲。
不要修改任何文件，不要续写或改写正文。
没有到期章节时只回：“今天没有要传的章节。”
```

### 11.3 生命周期

- **启用**：`plan.enabled` 且 `reminder.enabled` 时，保存计划后确保任务存在；没有 `scheduleId` 就创建，
  有就 `view` 一次，在则 `edit`，不在则重建。`plan.enabled = false` 视为停用，不创建提醒。
- **停用**：`reminder.enabled = false` 或 `plan.enabled = false` 时，尽力 `edit({ action: "delete" })`；
  失败保留 `scheduleId` 并返回 warning，下次打开发布台再试。
- **书删除**：删目录前读一次 `publish.json`，尽力删任务；失败只记日志，不阻塞删书。
- **写作会话被删**：下次保存计划时 `view` 目标会话失败 → 重建 `new_once` 目标。
- **任务被用户从自动化页删掉**：发布台打开时 `view` 失败 → 显示「提醒任务不在了」+「重新创建」。
- **提醒失败不影响计划保存**：计划先落盘，提醒错误只进 `warning` 和界面提示。

### 11.4 不可用降级

profile 没装 `dsh-schedule`（或没有 `schedule` 服务）时：

- `PublishView.reminder.available = false`；
- 设置页隐藏开关，显示一行「当前 profile 没有自动化任务服务；发布台其余功能不受影响」；
- 保存计划不尝试创建任务，不报错。

### 11.5 以后真要做自动上传

需要的是独立 worker + 浏览器自动化 + 登录态与验证码处理 + 平台条款评估，应该单独立项：

- 触发不能挂在 `ctx.schedule` 上，要有自己的持久队列、重试、幂等与「发布成功」回执；
- 登录态、IP、风控、平台改版都是持续维护成本；
- 在平台明确提供作者 API 之前，不建议做。

---

## 12. 异常处理

| 情况 | 处理 |
|---|---|
| 计划非法（时刻格式、范围、`warnBelow > target`） | `invalid_argument` + 字段级错误；不落盘 |
| `revision` 不一致 | `conflict`；界面提示重新加载，不覆盖 |
| 加入队列时章节还是 `draft` | `invalid_argument`；提示先标完成 |
| 非法状态迁移 | `conflict`；返回当前状态与允许的动作 |
| 审核不过 | `blocked` + `reason`；队列不静默前进；缓冲告警继续 |
| 本地改稿 | `stale` 警告；接受本地版本 / 重新上传 |
| 逾期 | 只标 `late`；不自动改日期；「重排」显式 |
| 章节改名 / 换卷 | 记录键跟着搬；`plannedAt` 不变 |
| 章节删除 | 记录进 `retired`；已发布章节二次确认 |
| 外部改文件名 | `orphan`；台账手动退休 / 删记录 |
| 书删除且有已发布章节 | 额外确认一次；说明平台内容不会跟着删 |
| `publish.json` 损坏 | 报错 + 备份原文件；允许重建空台账，不静默覆盖 |
| 计划开始时间已过去 | 跳过已过去的槽，从下一个未来槽排 |
| 发布包超限 | `limit_exceeded`；提示分批 / 减少勾选 |
| 提醒服务不可用 | `reminder` 接口返回 `unavailable`；计划保存只带 warning，不失败 |
| 时区 / 夏令时 | 全部用 IANA 时区与 UTC 存储；显示按 `plan.timezone` |

---

## 13. 测试与验收

### 13.1 纯函数单测（进 `scripts/smoke.mjs` 或独立断言）

1. 每日 12:00 ×1，3 章 → 连续 3 天各 1 章。
2. 每日 12:00 / 20:00 ×2，5 章 → 第一天 4 章、第二天 1 章。
3. `weekdays: [1,3,5]` → 只排周一 / 三 / 五。
4. `exceptions` 命中 → 跳过该日，次日继续。
5. 已 `uploaded` 的章节改节奏后 `plannedAt` 不变；`pinned` 章节也不动；`ready` 章节重排。
6. `uploadBy = plannedAt - leadHours`。
7. 缓冲计数只算 `uploaded` / `scheduled` 且 `plannedAt > now`。
8. 逾期判定与「重排」从 `now + leadHours` 起。
9. 状态迁移表逐条：合法通过、非法 `conflict`。
10. 改一个字 → hash 变 → `stale`；只改 Markdown 标记 → hash 不变。
11. 纯文本化：frontmatter、标题、粗体、链接、图片、引用、列表、代码围栏、HTML、分隔线、连续空行。
12. 改名 / 换卷搬键；删除进 `retired`。
13. `revision` 冲突。
14. 发布包 100 章 / 8 MiB 上限。
15. 入队后章节退回 `draft` → `draft-again` 标记；`pinned` 取消后重新参与排期。
16. `scheduled` 过了 `plannedAt` → `awaiting-confirm`；`uploaded` 过了 `plannedAt` → `late`。

### 13.2 界面回归（`npm run ui-smoke`）

- 从书头 `⋯` 打开「发布台」，四个页签可切换，`Esc` 关闭后焦点回到 `⋯`。
- 改计划 → 保存 → 书头胶囊数字变化。
- 加入队列 → 复制正文 → 标记已传 → 标记已发。
- 编辑一章正文 → 打开台账看到「本地稿已改」。
- 窄屏（<900px）弹层整页化，队列表变卡片。

### 13.3 真机验收（番茄测试账号）

1. 建一本 3 章测试书，每章 2000 字左右，标完成。
2. 发布台设「每日 12:00 ×1、提前 24h、缓冲 2」，加入队列。
3. 复制第 1 章标题 / 正文到番茄存稿箱，设定时发布，回墨台标「已传 → 已定时」。
4. 检查平台预览：段落、标点、无 Markdown 残留、无多余空行。
5. 改本地第 2 章一个字，确认第 2 章未传不受影响；改第 1 章，确认 `stale` 亮起。
6. 到点确认平台发布，回墨台标「已发」，台账出现时间与链接。
7. 断网 / 关 DSH 一天，确认平台定时仍发；重开后发布台标出「逾期」章节。

### 13.4 通过标准

- `npm run check`（typecheck + build + smoke + artifacts）通过。
- `npm run ui-smoke` 通过。
- 真机验收 1–7 步走完，发布包正文与平台预览一致。
- 不改 `book.json` 既有字段语义；旧书打开不因缺少 `publish.json` 报错。

---

## 14. 分期

| 阶段 | 内容 | 验收 |
|---|---|---|
| **P0** | `src/core/publish.ts`：类型、排期、缓冲、状态迁移、hash、纯文本化；断言 | 13.1 的 1–16 全过 |
| **P1** | `publish.json` 读写、`MotaiService` 方法、9 个端点、`PublishView`、改名 / 删章联动 | 路由 smoke：计划保存 / 状态迁移 / 冲突 / 上限 |
| **P2** | 发布台弹层四页、书头胶囊、章节状态点、复制 / 下载、封面导出 | 13.2 全过；窄屏可用 |
| **P3** | 可选提醒、文档与 CHANGELOG | 13.3 真机 1–7；README / DETAIL 补一节 |

预计 3–4 个工作日，无新运行时依赖。`index.js` / `client.js` 照常构建并提交。

---

## 15. 明确不做

- 自动上传、自动点发布、浏览器自动化。
- 保存平台登录态、cookie、验证码处理。
- 抓取平台「已发布」「审核中」状态；台账只记作者确认的事实。
- 多平台（起点 / 晋江 / 七猫）；`schemaVersion` 留给以后迁移。
- 代签合同、版权 / 分成建议、法律意见。
- 平台数据看板（阅读、追读、收藏、稿费）。
- 按平台尺寸生成 / 裁剪封面（只导出原图并提示）。
- OS 级定时任务、后台常驻 worker。
- 跨书发布看板。

---

## 16. 风险与假设

| # | 假设 / 风险 | 影响 | 应对 |
|---|---|---|---|
| R1 | 截至 2026-12-09，未发现番茄面向个人作者的公开上传 / 发布 API | 自动上传不可行 | v1 不做；若后续开放，重新评估 §11.5 |
| R2 | 番茄后台提供存稿箱与定时发布（以后台当前版本为准） | 若没有，定时只能人工到点发 | 计划仍有效：`uploadBy` 提醒 + 手动发布；不依赖平台定时 |
| R3 | 平台规则（字数、标题长度、封面尺寸、标签数量）会变 | 软校验可能过时 | 全部可配置，默认值只作提示；不硬拦截 |
| R4 | 状态靠人工标记，可能与平台真实状态漂移 | 台账不准 | `contentHash` 抓「本地改稿」；定期人工对账；不做假自动 |
| R5 | 提醒投递会开 Agent 轮次，提示词约束可能被忽略 | 误改稿 / 耗 token | 默认关闭；prompt 明确只读；后续可加只读预设 |
| R6 | `publish.json` 随按轮快照进 git，可能被 Agent 改动 | 台账被误改 | 现有版本守卫 + diff 可见；`revision` 冲突；文档提示 |
| R7 | 章节路径作为键，外部改名会失联 | 台账出现 `orphan` | 台账可手动退休；不自动猜 |
| R8 | 首发 / 签约 / 上架规则由平台运营决定 | 墨台无法保证上架 | 只做清单与提醒，不承诺结果 |

---

## 17. 实现记录

> 2026-12-09 落地。核心 v1 范围已做完：发布计划、存稿队列、平台档案、台账、发布包、可选提醒；
> 自动上传 / RPA / 平台登录态仍然不做。设计里更细的交互见 §17.2「未做」。

### 17.1 代码位置

| 层 | 文件 | 内容 |
|---|---|---|
| 类型 | `src/core/types.ts` | `PublishState` / `PublishFlag` / `PublishDoc` / `PublishView` / `PublishPack` 与上限常量 |
| 纯函数 | `src/core/publish.ts` | 时区槽位、计划分配与冻结、状态机、Markdown→纯文本、内容哈希、缓冲与 flags |
| 服务 | `src/core/service.ts` | `publish.json` 读写（书根）、乐观锁 `revision`、九个发布方法、章节改名/换卷/删除时同步台账 |
| 宿主 | `src/host/index.ts` | 九个 `/api/motai/publish*` 路由；每次写响应都补 `reminder.available`；提醒落到 `ctx.schedule` |
| 客户端 | `src/client/views/publish-desk.tsx` | 发布台弹层：队列 / 计划 / 台账 / 设置；书头「存稿 N/M」与 `⋯ → 发布台…` |
| 样式 | `src/client/publish-css.ts` | 原型里的 `.pub-*` 样式，走 `--mt-*` 主题变量 |
| 测试 | `scripts/smoke.mjs` | 槽位 / 冻结 / 状态机 / 文本 / 哈希的纯函数断言，以及改名、删除、stale、发布包、并发 revision 的服务端到端 |
| 界面回归 | `scripts/ui-smoke/scenario.tsx` | 真组件 + 假传输：书头 pill、四个页签、台账退役记录、提醒开关、关闭 |

### 17.2 与设计的差异

- **发布包显式选章**：设计里默认只挑 `ready`；实现中，调用方显式给的 `chapterIds` 可以是任意状态
  （已上传 / 已发也要能「复制正文」），只有默认选章才收窄到 `ready`。
- **提醒时间**：v1 默认 09:00，界面只给开关，时间写在 `publish.json`；改时间要改文件或以后加输入框。
- **写接口的 `reminder.available`**：服务不知道当前 profile 有没有 `ctx.schedule`，由宿主在每条写响应上补齐，
  否则 toggle 一次状态后开关会假装「不可用」。
- **台账上限**：`PublishView` 返回最近 100 条队列 / 200 条台账 / 50 条日志；更大的书不会一次把弹层撑爆，
  完整记录仍在 `publish.json`。
- **只对队列状态读正文**：打开发布台会给 `ready` / `uploaded` / `scheduled` 的章节算当前发布文本与哈希
  （`stale`、`has-images`）；`published` 历史不再逐章重读，否则一本千章的书每次打开弹层都要读上千个文件。
  已发布章节仍可从台账看到状态与时间，发布包/复制正文按需读取。
- **未做（留给 v1.1）**：章节行尾的状态点与点击定位；行内菜单（复制标题 / 改计划时间 / 改标题覆盖 / 作者的话）；
  批量标记已传 / 已发 / 跳过；台账按状态 / 时间筛选与平台章号、链接编辑；保存计划 / 设置的 `⌘S`；
  窄屏把队列表压成条目卡。当前这些都能在「计划」「设置」或 `publish.json` 里完成，只是少一层快捷入口。
- **改名 / 换卷 / 重排不写发布日志**：台账记录会跟着章节路径走，但 `log` 只记发布状态变更；重排章号会经过
  临时路径，若每步都记会留下两条噪音记录。

### 17.3 验收

- `npm run check`：typecheck + 构建 + smoke + 产物逐字节一致；
- `npm run ui-smoke`：15 个流程全过（含新增 `publish`）；
- 实现版截图由 `node scripts/design-shots/build-publish-real.mjs` 生成，不覆盖 §9.5 的设计原型。

**实现后的队列**（真组件 + 假传输，1440×900）：

![发布台实现 · 队列](https://raw.githubusercontent.com/pengwow/MoTai/main/docs/assets/2026-12-09-publish-real-queue.png)

**实现后的计划**：

![发布台实现 · 计划](https://raw.githubusercontent.com/pengwow/MoTai/main/docs/assets/2026-12-09-publish-real-plan.png)

**实现后的设置**：

![发布台实现 · 设置](https://raw.githubusercontent.com/pengwow/MoTai/main/docs/assets/2026-12-09-publish-real-settings.png)

---

## 附录 A：番茄上架操作清单（给作者）

1. **账号**：注册 / 登录作家专区，完成实名认证，绑定手机号与收款信息。
2. **读规则**：先看签约说明、内容审核规范、作品标签说明；确认独家 / 非独家与分成方式。
3. **建书**：填书名、作者名、分类、标签、简介，上传封面；提交简介与封面审核。
4. **首发**：先发 3 章左右，每章 2000 字以上；检查段落与标点，确认没有 Markdown 符号。
5. **签约**：按平台入口申请签约，签电子合同；确认版权期限与分成。
6. **上架**：作品通过审核、能被搜到；关注平台推荐 / 新书期规则。
7. **日更**：在墨台设发布计划；每天固定窗口把 `ready` 章节复制进存稿箱并设定时；
   回墨台标「已传 / 已定时」，平台发出后标「已发」。
8. **异常**：审核不过 → 墨台 `blocked` + 原因；改稿 → `stale`；断更 → 例外日期 / 暂停计划。
9. **完结**：走平台「作品完结」流程；墨台停用计划，导出整书备份。

> 平台入口与规则以番茄作家专区当前页面为准：<https://fanqienovel.com/writer/zone>。

---

## 附录 B：参考

- 番茄作家专区：<https://fanqienovel.com/writer/zone>
- 番茄帮助中心：<https://fanqienovel.com/writer/zone/help>
- DSH 自动化任务（安装包内）：`@deepseek-ai/dsh-schedule/README.md`——Host 必须运行、错过只补最近一次、
  投递回执不等于执行完成、最小间隔 60 秒。
- 墨台现有导出：`src/core/service.ts` 的 `exportBook`（整书 / 本卷 / 本章，md / txt / epub）。
- 墨台书目录与 git：[docs/DATA.md](../DATA.md)、[docs/FEATURES.md](../FEATURES.md)「按轮版本」；`.motai/` 在书仓库 `.gitignore` 内。
