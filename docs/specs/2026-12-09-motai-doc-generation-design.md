# 墨台 · 文档 AI 生成（右栏每个文档页都能按需求生成）

日期：2026-12-09
状态：已与作者逐节确认，待写实施计划
依赖：`2026-12-09-motai-custom-layers-design.md`（层与自定义层）、`2026-12-08-motai-layer-analysis-design.md`（暂存与预览的既有习惯）

> 书骨架决定了右栏有哪些层、每层有哪些文档，但每一份文档目前只能手写或从模板恢复。作者要的是：
> **编辑任意一份文档时，输入一句需求，AI 按这本书的上下文把这份文档写出来**——生成完先看草稿，
> 点「应用」才落盘。不是「再做一个写作入口」，是让骨架里的每一个格子都能被填满。

## 1. 场景与目标

| 场景 | 现在的做法 | 想要的 |
|---|---|---|
| 新建的骨架里 `world/rules.md` 只有提示行 | 自己照着提示写 | 一句「三条硬规则 + 代价，冷峻克制」直接生成 |
| 人物索引要补十个配角 | 逐个手写卡片 | 按已有索引的体例生成一份草稿，预览后应用 |
| 自定义层「考证」空着 | 无入口 | 同样在编辑态生成，按 `_layer.json` 的用途写 |
| 写到一半，想补完这一页剩下的部分 | 自己接 | 「续写」：只追加，不重写已有的 |

**目标**：书内每个层的每一份文档，在编辑态都有「AI 生成」（整篇替换 / 续写追加）；生成结果先落成
草稿，面板给渲染预览与逐行对照，作者点「应用」才写进原文档。

**不做**：

- 骨架页（设置 → 书骨架）的模板文档不加入口——模板是作者校准过的结构，AI 生成容易把它带偏。
- 章节正文不加新入口：章节已有 composer（续写/审稿/改写）与改写卡片，两套入口各自清楚。
- 不做选区重写（`DocEditor` 目前没有选区链路；需要时另做）。
- 不做「未创建的默认文档直接生成」：缺失文档的创建仍由「恢复」负责，避免两条创建路径。
- 不自动应用、不在生成时直接改目标文件。

## 2. 语义：草稿 → 预览 → 应用

- **两个动作**：
  - `replace`（整篇生成）：草稿替换当前正文。空文档等于新建内容。
  - `append`（续写）：草稿追加到当前正文末尾，不重写已有内容。
- **草稿隔离**：agent 只写 `.motai/docgen/` 下的草稿文件，目标文档在「应用」之前一字不动。
- **应用即保存**：应用走文档保存同一条写盘路径（大小上限、`updatedAt`、原子写），没有第二份状态。
- **默认动作**：当前正文为空 → `replace`；非空 → `append`；作者可在弹层里改。

## 3. 存储：`.motai/docgen/`

书内 `.gitignore` 已排除 `.motai/`，草稿不会进版本历史。整个目录可随时删，等于「没生成过」。

```
<book>/.motai/docgen/
├── <requestId>.md      # 草稿正文：只有 Markdown，没有解释、没有代码围栏
└── <requestId>.json    # 元数据
```

元数据：

```json
{
  "requestId": "docgen-mf3k9x2q",
  "path": "world/rules.md",
  "action": "replace",
  "base": "<sha1 of the target document content when generation started>",
  "baseWords": 305,
  "createdAt": "2026-12-09T15:20:11.000Z"
}
```

常量：

- `DOCGEN_TTL_MS = 24h`：启动新任务与 `latest` 查询时清掉过期的草稿。
- `DOCGEN_STALL_MS = 3min`：超过这么久还没有草稿 → `stalled`。
- `DOCGEN_MAX_BYTES = 256 KiB`：与 `STATE_DOC_MAX_BYTES` 相同；应用时超出 → `413`。
- `requestId` 形如 `docgen-<8–12 位小写字母数字>`，只允许 `^docgen-[a-z0-9]{8,12}$`。

同一文档同时只保留一份草稿：再次 `generate` 时先删旧的（面板文案已说明「重新生成会丢弃草稿」）。

## 4. 会话：每本书一个 `docgen` 槽

- `SessionSlot` 从 `'write' | 'analysis'` 扩为再加 `'docgen'`；`state.json` 新增 `docgenSessions`。
  现在 `sessionFor/bindSession/clearSession` 里按槽位取字段的三元改成一张表，旧 state（没有该字段）读出来照常工作。
- 每本书一个独立「文档生成」会话：与写作、识别互不排队，生成时作者可以继续写作或别处操作。
- 同一本书的多次生成由会话自身的 `queue` 串行；面板按 `requestId` 认自己的草稿，不依赖顺序。
- 复用现有的 `session/not-found` 重试：清绑定、重开、重发一次。
- 模型跟随书的写作模型（`seedBookModel` / `assertSessionModel`），不另设一套。

## 5. 提示词（Host 构造，中文）

五段，按顺序：

1. **身份与目标**：为《书名》的 `<path>`（层名 + 层用途）生成文档；动作是「整篇替换」还是「续写追加」；当前字数。
2. **需求**：作者输入原文（≤ 500 字，空则不写这一段）。
3. **参考材料**（自动裁剪，总预算约 10000 字）：
   - 当前文档正文：`replace` 取头 6000 字；`append` 取头 2000 + 尾 4000，中间标 `…（中间略）…`。
   - `README.md` ≤ 1600 字；层用途一行；总纲 ≤ 1200 字；人物索引 ≤ 800 字；状态摘要 ≤ 800 字。
   - 弹层里逐条列出这些来源与字数。
4. **输出纪律**：
   - 只写 Markdown 正文；不要解释、不要总结、不要用 ` ``` ` 包住整篇。
   - 沿用这份文档已有的标题层级、引用块、表格与列表体例。
   - 续写：从已有内容的末尾接着写，不重复已有段落。
   - 不编造与 README、总纲、人物索引、状态冲突的设定；拿不准的写 `TODO`。
5. **落盘**：用文件工具把结果写到 `<book>/.motai/docgen/<requestId>.md`（提示词里给绝对路径），
   然后只回一行「已生成」。明确「不要修改目标文档本身」。

## 6. 路由

| 方法 | 路径 | 请求 / 返回 |
|---|---|---|
| POST | `/doc/generate` | `{ bookId, path, action, instruction? }` → `{ requestId, sessionId, action, base, baseWords }` |
| GET | `/doc/generate/status` | `?bookId=&requestId=` → `{ requestId, state: 'running' \| 'ready' \| 'stalled', action, path, words, createdAt, answer, baseWords }`；`answer` 是这个 `requestId` 对应的会话回答（回执），失败原因一眼可见 |
| POST | `/doc/generate/apply` | `{ bookId, requestId, force? }` → `{ path, content, words }`；`409` 冲突、`404` 文档被删、`413` 过大 |
| POST | `/doc/generate/discard` | `{ bookId, requestId }` → `{ discarded: true }` |
| GET | `/doc/generate/latest` | `?bookId=&path=` → `{ requestId, action, createdAt, words } \| null`（该文档最新一份未应用草稿，按 `createdAt` 取最新） |

错误码沿用既有：`invalid_argument`（路径/动作/requestId 非法）、`not_found`（书、文档、草稿）、
`conflict`（`base` 哈希不符且未 `force`）、`limit_exceeded`（草稿超 256 KiB）、`unavailable`（无会话服务）。

`apply` 的路径只信 `<requestId>.json` 里的 `path`，不信请求体；写盘前重新走 `assertLayerDocPath`
（自定义层同样适用）。`force` 只豁免 `base` 哈希这一项：目标文档不存在（`404`）、草稿为空、超限（`413`）、
路径不在层表里，都不能用 `force` 绕过。

## 7. 服务与纯函数

新文件 `src/core/docgen.ts`（无 IO，Host 与 smoke 共用）：

```ts
export type DocGenAction = 'replace' | 'append'
export const DOCGEN_DIR = '.motai/docgen'
export const DOCGEN_TTL_MS = 24 * 60 * 60 * 1000
export const DOCGEN_STALL_MS = 3 * 60 * 1000
export const DOCGEN_MAX_BYTES = 256 * 1024
export const DOCGEN_REQUEST_PATTERN = /^docgen-[a-z0-9]{8,12}$/

export function newRequestId(random: () => string): string
export function isDocGenAction(value: unknown): value is DocGenAction
export function draftPath(requestId: string, kind: 'md' | 'json'): string
export function assertRequestId(value: string): string
export function parseDraftMeta(raw: string | null): DraftMeta | null
export function unwrapFence(content: string): string      // 去掉整篇 ``` 围栏与首尾空行
export function composeDraft(base: string, draft: string, action: DocGenAction): string
export function contentHash(content: string): string       // sha1，和 base 比较
export function isExpired(createdAt: string, now?: number): boolean
export function buildDocPromptText(input: DocGenPromptInput): string  // 第 5 节提示词，纯函数

export interface DraftMeta {
  requestId: string
  path: string
  action: DocGenAction
  base: string
  baseWords: number
  createdAt: string
}
```

接口类型放进 `src/core/types.ts`（面板与 Host 共用）：

```ts
export interface DocGenStart { requestId: string; sessionId: string; action: DocGenAction; base: string; baseWords: number }
export interface DocGenStatus {
  requestId: string; state: 'running' | 'ready' | 'stalled'; action: DocGenAction
  path: string; words: number; createdAt: string; answer: string; baseWords: number
  content: string  // 只在 ready 时非空
}
export interface DocGenApplied { path: string; content: string; words: number }
export interface DocGenLatest { requestId: string; action: DocGenAction; createdAt: string; words: number }
```

`MotaiService` 新增：

- `startDocGeneration(input): Promise<DocGenStart>`：校验书与路径（层表）、动作、需求长度；读目标正文与
  `base`；清理该文档旧草稿与过期草稿；写元数据；返回给 Host 发提示所需的一切（不碰会话）。
- `docGenerationStatus(input): Promise<DocGenStatus>`：读元数据 + 草稿；`stalled` 由 `createdAt` 判定。
- `applyDocGeneration(input): Promise<DocGenApplied>`：校验 requestId、读草稿、剥围栏、拒绝空草稿、
  校验哈希（`force` 例外）、`composeDraft`、大小上限、写盘、删除草稿与元数据。
- `discardDocGeneration(input): Promise<void>`。
- `latestDocGeneration(bookId, path): Promise<DocGenLatest>`。

Host：

- `sendToSession({ bookId, slot, content })`：把 `promptWriter` 里「取会话 → 发 → 归档重试」的那段提出来复用，
  行为不变。
- `buildDocPrompt(input)`：只负责取书、层表、目标正文与四份参考，拼装交给 `buildDocPromptText`（纯函数，
  便于 smoke 断言）。
- 五条路由 + `state.json` 的 `docgenSessions` 字段（`docgen` 会话按书记住，`sessionFor/bindSession/clearSession`
  统一走 `sessionField()` 表）。

## 8. 面板

**入口**：文档页「编辑」态顶栏，在「预览 / 保存」旁多一个「AI 生成」。阅读态不加入口；若该文档有未应用草稿，
正文上方出现一条细提示「有一份未应用的生成草稿 · 查看 / 放弃」。

**生成弹层**（复用 `dialogOverlay` / `dialogCard` / `useFocusTrap`）：

- 标题「AI 生成文档」+ 文档名与路径。
- 动作二选一（分段按钮）：整篇生成 / 续写；默认按正文是否为空。
- 需求 textarea ≤ 500 字，带示例 placeholder；空需求允许（按钮文案仍是「生成」）。
- 参考材料一行列表（本页正文 N 字、README、本层用途、总纲、人物索引、状态摘要）+「按预算自动裁剪」。
- 编辑态有未保存改动时，主按钮为「保存并生成」：先保存，再生成（草稿的 `base` 才是磁盘版本）。
- 已有草稿时底部提示「这份文档已有一份草稿，重新生成会丢弃它」。

**生成中**：文档页主体换成生成面板（与识别运行面板同位）：需求原文、已用时间、轮询 1.5s、
「可以先去别处，草稿会保留」。超过 3 分钟无草稿 → 「还没收到草稿」+ 会话最后一句 + 「重试 / 放弃」。
不提供「停止」（会话这一轮停不下来）。

**草稿预览**（`ready`）：

- 头部：`草稿 · 文档名` + 动作徽章 + 字数 + 「基于 N 字」。
- 默认渲染预览；`append` 只渲染新增部分，顶部一行「以下内容将追加到末尾」。
- 「看对照」切换逐行差异（新增绿底、删除删除线），与识别结果同一套视觉；切到对照后按钮变成「看预览」。
  把 `analysis.tsx` 里那段内联 diff 提成 `doc-view.tsx` 的 `LineDiff` 小组件，两处共用，样式不变。
- 底部：放弃 / 重新生成（预填上次需求）/ 应用（文案随动作：「应用替换」或「追加到末尾」）。
- 应用成功：回阅读态、正文重读、提示「已应用生成草稿」。`409`：提示「生成期间这份文档改过」，
  给「仍然应用（force）/ 放弃」。

## 9. 边界与失败

| 情况 | 行为 |
|---|---|
| 默认文档未创建 | 不提供生成，只有「恢复」 |
| 自定义层文档 | 与内置层一致；层用途进提示词 |
| 草稿为空/全空白 | 视为 `stalled`，不可应用 |
| 草稿被代码围栏包住 | Host 剥最外层围栏并整理首尾空行 |
| 草稿 > 256 KiB | 应用 `413`；草稿保留，可放弃重试 |
| 生成期间文档被改 | `409`；预览对照基于 `base`；可 force |
| 生成期间文档被删 | `404`，提示先恢复 |
| 同一文档重复生成 | 旧草稿先删；同书多份文档排队 |
| 切页/刷新 | 生成继续；回来靠 `latest` 提示找回；实时进度丢失（已知取舍） |
| 24h 未处理 | 下次生成或 `latest` 时清理 |
| 路径/ID 安全 | 路径过层表；requestId 过正则；apply 只信元数据 |
| docgen 会话失效 | 清绑定、重开、重发一次 |
| 模型 | 跟随书的写作模型 |

## 10. 测试

- `smoke.mjs` 纯函数：路径与 requestId 校验、坏元数据、围栏剥离、`composeDraft` 空行规则、
  `contentHash`、TTL 判定。
- `smoke.mjs` host：假 `sessionController` 记录 `prompt`，断言提示词含目标路径、动作、需求原文、参考来源，
  且发往 `docgen` 槽；断言五条路由与动词；断言旧 `state.json`（无 `docgenSessions`）可读。
- `smoke.mjs` service：建书 → 写草稿 → `ready` → `apply` 替换与追加 → 内容/字数；`base` 不符 `409`、
  `force` 覆盖；`research/x.md` 可以、`random/x.md` 拒绝；空草稿拒绝；超大 `413`；`latest` 命中与过期清理。
- `ui-smoke`（stub 假生成器）：编辑态入口、弹层默认动作随空/非空变化、生成中面板、预览、「看对照」、
  应用后正文更新并回阅读态、放弃、`409` 仍应用、`latest` 草稿条、自定义层可用、骨架页无入口。
- 文档：FEATURES（右栏一节）、DATA（`.motai/docgen/`）、HTTP（五条路由）、DETAIL 中英、CHANGELOG。

## 11. 落地顺序

一次落地，两个提交点，每个提交点以 `npm run check` + `npm run ui-smoke` 收口：

1. **后端链路**：`docgen.ts` + `SessionSlot` + service 方法 + Host 路由与提示词 + smoke。
2. **面板**：编辑态入口、弹层、生成中、草稿预览（含 `LineDiff` 抽取）、冲突与 `latest` + ui-smoke + 文档。

## 12. 工作量与风险

- 量级与「识别」相近、比它小：一个新纯函数文件、一组 service 方法、五条路由、一段提示词、一个生成面板。
- **最大风险**：agent 不按约定写草稿（写错位置、顺手改目标文档、加围栏）。兜底：绝对路径、`base` 哈希、
  `stalled` 时把会话回答摆出来。
- **第二风险**：提示词预算。整篇取头 6000 字；续写取头 2000 + 尾 4000，避免「续写」丢掉最近的上下文。
- **已知取舍**：切页后实时进度丢失（草稿仍在，靠 `latest` 找回）；不提供「停止」因为会话轮次停不下来。
