# 墨台设计：识别进度的真数据

- 版本：v0.1
- 状态：**已实现**（v0.1，2026-12-10）
- 日期：2026-12-10
- 范围：右栏「识别这一层」运行态的阶段、计数与「停止」
- 前置：识别由本书的 DSH 会话执行，中间产物是 `.motai/analysis/` 下的底稿与暂存文档

---

## 1. 现象：`20/20` 不是这一轮的进度

一次人物层识别（`b_mxgx386cdthhuq`，2 分 29 秒）。会话日志里真实发生的事：

| 时间 | 会话里发生 | 界面显示 |
|---|---|---|
| 0:06–0:13 | 5 批并行 `read` 20 章快照 | `识别中 0/20` · 「正在读：ch-0001」 |
| 0:13–1:24 | **模型生成 70 秒**，在拼一个 bash 脚本（一次写 20 张底稿） | 仍是「正在读：ch-0001」 |
| 1:24–1:27 | bash 一次落盘 20 张底稿 | `20/20` |
| 1:37–2:05 | 4 批 `write` 19 份 `files/cast/char-*.md` | 满格条 +「正在汇总人物」 |
| 2:25 | 写 `report.md` | 仍写「识别中」 |

`done / total` 来自 `reconcileCards`：它数的是**库里有几张合格底稿**，不是这一轮写了多少。这一轮一张新卡都没写（bash 一次生成），但 `extract/` 里旧卡 hash 对得上，于是第一秒就是 20/20。「正在读：ch-0001」也不是正在读的章，而是「第一张没有卡的章」。满格条却出现在装配阶段——看起来像卡死。

另外，「停止」只写了 `cancelledAt`，**没有取消会话的 turn**：界面停了，Agent 继续跑完。

## 2. 设计：读会话事件，不猜

### 2.1 数据源

宿主监听 DSH 的 `session/event`（`agent/turn-stopping` 已有先例），只看**当前有 run 的会话**：

| 事件 | 取什么 | 显示成 |
|---|---|---|
| `tool/call` `read` | `arguments.file_path` 落在 `runs/<run>/chapters/` | 读正文进度、正在读的章 |
| `tool/call` `write` | 落在 `extract/`、`runs/<run>/files/`、`report.md` | 底稿数、正在写的文档、报告 |
| `tool/call` `bash` | 只记「有动静」，**不解析命令** | 最近动静 |
| `assistant/message` | 第一条 text | 「最后一句」 |
| `agent/assistant-stream` | 有帧就更新时间 | 区分「模型正在生成」与「卡住了」 |
| `turn/end` | 结束 | 停掉脉冲、转「中断」 |

只进内存，不落盘。事件 → 状态的推导放在 `core/analysis.ts` 的纯函数里（`applyAnalysisEvent`），Host 只负责订阅与登记。

### 2.2 状态

`AnalysisStatus` 增加可选的 `live`：

```ts
interface AnalysisLive {
  updatedAt: string | null    // 最后一条事件
  streamingAt: string | null  // 最后一次模型流
  reads: number               // 本轮读过的章数
  readNow: string | null      // 正在读的章标题
  cards: number               // 本轮写到 extract/ 的张数
  staged: number              // 本轮写到 files/ 的份数
  writingNow: string | null   // 正在写的文档（书内路径）
  line: string | null         // Agent 最后一句
  report: boolean             // 本轮写过 report.md
}
```

`live: null`（宿主重启过、没登记上）时，客户端只显示磁盘事实，不显示任何「本轮 x/y」。

### 2.3 运行态：四步 + 当前动作

```
识别人物 · 02:16                                  [停止]
读正文 20/20 ✓   底稿 20/20 ✓   装配 9 ←   汇报
─────────────────────────────────────────────
正在写 cast/char-0010.md
最后一句：「章节底稿已完成。现在开始组装人物卡的暂存副本。」
8 秒前有动静 · 模型正在生成
```

- **四步**：读正文（本轮 `reads/total`）/ 抽底稿（`status.done/total`，库里就绪的张数）/ 装配（本轮写了几份）/ 汇报。四步各有自己的度量，不换算成百分比。
- **主文案**按真实动作切换：`正在读 <章>` / `正在写底稿（模型生成中）` / `正在写 <文档>` / `正在写报告`。
- **最后一句**是 Agent 在会话里说的话（与 DSH 会话视图一致），淡色单行省略。
- **动静**：`8 秒前有动静`；超过 90 秒变琥珀 `2 分钟没有新动静`；3 秒内有 stream 帧补「模型正在生成」。
- 结果页的「读了 20 章 · 产出 19 个文件」挪到 `ready` 之后，运行中不再出现。
- 删掉「正在读：<第一张没卡的章>」这种推断。

### 2.4 边界

- **bash 一次性写卡**：文件在 1:24 突然出现，底稿数 0→20。界面此时写「抽底稿（模型生成中）」，不包装成逐张进度。
- **刷新/宿主重启**：`live` 丢了就只剩磁盘事实，主文案写「看不到实时动作」，不退回假分数。
- **页面轮询**仍是 4 秒一次（`analysisStatus` 要读盘，不能更密）；秒级的数字（运行时长、多久没动静）由本地 1 秒 ticker 刷新。

### 2.5 停止 = 真停

`/analysis/cancel`：先 `cancelAnalysis` 标记（已有），再 `controller.cancel({ sessionId })` 结束当前 turn；界面按钮转「正在停止…」并禁用，直到状态变 `cancelled`。会话已结束时的取消失败静默。已写的暂存照旧保留。

## 3. 不做

- 不解析 bash 命令内容（脆，且模型写法会变）。
- 不做 ETA：样本不足，会变成新的假数据。
- 不改技能的底稿格式与提示词——真信号已经够。

## 4. 影响面

| 位置 | 改动 |
|---|---|
| `src/core/types.ts` | `AnalysisLive`、`AnalysisStatus.live?` |
| `src/core/analysis.ts` | `AnalysisLiveState`、`EMPTY_LIVE`、`applyAnalysisEvent()`（纯函数，事件 → 状态） |
| `src/host/index.ts` | `session/event` + `agent/assistant-stream` 监听、按会话登记 watch、`/analysis/status` 附带 `live`、`/analysis/cancel` 真取消 turn |
| `src/client/views/analysis.tsx` | 运行态改四步 + 当前动作 + 最后一句 + 动静；结果摘要挪到 ready |
| `src/client/i18n.ts` | `analysisStep*` / `analysisNow*` / `analysisActivity*` 等中英文案 |

## 5. 验收

1. 运行中：四步显示「读正文 12/20」「底稿 20/20」「装配 9」「汇报」，主文案随 `tool/call` 切换，最后一句来自 Agent。
2. 70 秒生成期：主文案写「正在写底稿（模型生成中）」，不显示假的逐张进度；`analysis/status` 的 `live.cards` 不增长。
3. bash 一次写卡：底稿数从 0 跳到 20，界面不显示「逐张推进」。
4. 停止：会话 turn 真的结束（`turn/end` 的 `reason.kind === 'aborted'`），界面转 cancelled，已写暂存保留。
5. 宿主重启后：`live` 为 null，界面写「看不到实时动作」，磁盘事实（底稿、暂存、报告）照常显示。
6. `npm run smoke` 用纯函数喂 `read` / `write` / `assistant/message` / `report` 事件，断言计数、去重、`readNow` / `writingNow`。
7. `npm run ui-smoke` 的 `analysis` 流程给假状态带 `live`，断言四步、`正在写 cast/char-0010.md`、`8 秒前有动静`，且不再出现百分比条。
