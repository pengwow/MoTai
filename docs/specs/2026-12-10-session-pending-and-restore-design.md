# 墨台设计：会话在等什么，以及回到哪里

- 版本：v0.1
- 状态：**已实现**（v0.1，2026-12-10）
- 日期：2026-12-10
- 范围：会话的选择题在墨台里作答、跳回会话、离开再回来的右栏现场
- 前置：写作/识别都由 DSH 会话执行；面板已经轮询 `/session/state` 与 `/analysis/status`

---

## 1. 三处缺口

**1）会话在等回答，墨台不知道。** `motai-proposal` 技能要求 Agent「需要作者做选择时用 `ask_user_question`」；DSH 的会话视图会弹出问题卡，墨台只轮询 `queue`，`pendingInput` 拿到了却没人用。于是会话停在等回答，面板仍显示「在跑」；识别进度在 90 秒后转琥珀「没有新动静」，看起来像卡死。

**2）离开墨台，右栏现场就没了。** `motai.memory.v1` 只存 `screen / bookId / chapterId / railTab / 宽度 / preview`。`railOpen` 与右栏里打开的那篇文档是组件 state，切到别的会话/工作区再回来，右栏是收起的。识别面板不用存：`useAnalysisRun` 挂载时按 run 恢复，tab 还是那个层就自动回到运行中/结果页。

**3）想去会话看看，没有入口。** `uiWorkspace.openSession(sessionId)` 已经存在（「打开写作会话」在用），但识别状态里没有 `sessionId`，待答卡片也没有「去会话」。

## 2. 设计

### 2.1 宿主：从会话事件里认领「在等什么」

复用 `session/event` 监听（识别进度已经在听），扩成一张按 `callId` 的待答表，只进内存：

| 事件 | 处理 |
|---|---|
| `tool/call` `ask_user_question` | 解析 `arguments.questions`，记 `{ sessionId, callId, questions, askedAt }` |
| `tool/result` | 按 `message.toolCallId` 删掉那条 |
| `user/message` / `turn/end` | 清空该会话的条目（答案作为用户消息回灌，turn 结束时不会再有活题） |

`GET /session/pending?bookId=` 同时看这本书的**写作会话**与**识别会话**：

```ts
{ writing: PendingView | null, analysis: PendingView | null }

interface PendingView {
  sessionId: string
  kind: 'question' | 'approval' | 'other'
  callId: string | null
  questions: PendingQuestion[]
  askedAt: string | null
}
```

有事件记录时给题干；只有 `pendingInput`（宿主重启过、或工具权限审批）时 `kind` 照实报、`questions` 为空。

`POST /session/answer` `{bookId, sessionId, callId, answers}`：先确认这个 session 属于这本书（写作会话或最近一次识别 run 的会话），再用 `sessionController.resolveAgent(sessionId)` 取活着的 Agent，调 `userQuestions.answer(agent, callId, { answers })`。`REPLY_QUEUED` 视为已答；其余错误按 4xx 返回并显示在卡片上。

### 2.2 面板：三个地方接住

**输入栏上方（写作会话）**：题干卡。单选用单选、`multiSelect` 用多选，多题一次提交；选项之外可填一句「其他」；提交后卡片立即收起，宿主在 `tool/result` 时也会清。卡片右上「去会话」。只有审批时降级成一行 `会话在等你确认（工具权限）` + 「去会话」——审批不接管。

**识别面板**：同一张卡挂在四步进度下面；主行不再写「没有新动静」，改写 `会话在等你回答` / `会话在等你确认`。

**「去会话」**：`uiWorkspace.openSession(sessionId)` + `layout.selectPanel(null)`（与「打开写作会话」同一条路）。识别会话 id 由 `AnalysisStatus.sessionId` 提供。

### 2.3 回来时：右栏现场

`motai.memory.v1` 增加两个字段：

- `railOpen?: boolean`
- `railDoc?: { path: string }`

写入：开/关右栏、打开/关闭文档、搜索跳转也走同一处。挂载：右栏按记忆展开；`pendingDoc` 先用记忆里的 path 初始化，`DocsTab` 已有的「打开这一篇」通道会把它读回来。文档被删/改名 → 列表里找不到就停在列表，不报错。

识别面板不单独存：`analysis.status !== null` 时自动显示。

## 3. 边界

- **宿主重启**：待答表为空，`pendingInput` 还在 → 仍显示「在等你确认」，没有题干，只能去会话；不假装有题可答。
- **已经被别处答过**：`userQuestions.answer` 的 `REPLY_QUEUED` 当成功；`BAD_ANSWER` 等真错误显示在卡片里。
- **会话已结束**：`resolveAgent` 失败 → 卡片提示「会话已经结束」，给「去会话」。
- **不接管审批、不做完整会话流、不把答案写进书**：答案只回给会话，文件变动仍走审阅/应用。
- **墨台没开着**：不轮询、不打扰；回来时按第 2.3 节恢复现场。

## 4. 不做

- 不在墨台里渲染审批的批准/拒绝按钮（要接 `approval` 服务，授权语义耦合最深）。
- 不存输入栏草稿与滚动位置（本轮只到右栏现场）。

## 5. 影响面

| 位置 | 改动 |
|---|---|
| `src/core/types.ts` | `PendingQuestion` / `PendingView` / `PendingViewSet` / `PendingAnswer`；`AnalysisStatus.sessionId` |
| `src/host/index.ts` | 待答表与事件处理、`/session/pending`、`/session/answer`、`userQuestions` 能力、`resolveAgent` |
| `src/core/service.ts` | `analysisSession(bookId)`（最近一次 run 的会话 id）、`analysisStatus` 带上 `sessionId` |
| `src/client/api.ts` | `pendingOf(bookId)`、`answerQuestion(...)` |
| `src/client/pending.tsx`（新） | `usePendingQuestions`、`PendingCard` |
| `src/client/views/project.tsx` | 输入栏上方的卡、轮询、去会话、把识别侧的待答透给右栏；`railOpen` / `railDoc` 读写 |
| `src/client/views/rail.tsx` | 识别面板里的卡、恢复右栏文档、回报打开/关闭 |
| `src/client/memo.ts` | `railOpen` / `railDoc` |
| `src/client/i18n.ts` | 待答与「去会话」文案 |

## 6. 验收

1. 会话弹题：面板出题干卡；选一项提交后卡片收起，宿主把答案写回会话（`smoke` 用假 `userQuestions` 断言 `callId` 与 `answers`）。
2. 只审批不弹题：一行「在等你确认」+「去会话」，没有假选项。
3. 识别面板被问题卡住时：主行写「会话在等你回答」，不再显示「没有新动静」。
4. 「去会话」调到对应 session（`uiWorkspace.openSession`），批准后回到墨台右栏仍在原处。
5. 切走再回来：右栏是开的、还是那一层、还是那篇文档；文档被删则停在列表。
6. `npm run ui-smoke` 新增 `pending` 与 `restore` 两条流程全过；`npm run smoke` 覆盖待答表与记忆字段。
