# 墨台 · 书库根目录与整库备份实施计划

日期：2026-12-09
依据：[2026-12-09-motai-library-root-and-backup-design.md](../specs/2026-12-09-motai-library-root-and-backup-design.md)
范围：只实现该设计，不夹带别的改动。

> 本计划给“另一个会话”执行：每一步写清改哪个文件、加什么、怎么验。
> 阶段 1 / 2 / 3 / 4 结束后停下来把结果给作者看，确认后再往下。
> 设计稿里的“为什么”不在这里重复；拿不准时回看设计，不自行改语义。

## 0. 执行前门禁

1. `git status --short`：工作树里有作者未提交的改动（`client.js`、`index.js`、
   `preset.js`、`src/client/views/readme-dialog.tsx` 等）。**不要 `git add -A`**。
   先把列表给作者看，问“这些先提交还是先放着”，按作者说的做。
2. `npm run check` 必须绿；红了先停，不在新红上叠改动。
3. 分支：作者没要求就留在当前分支；要求隔离再 `git switch -c feat/library-root-backup`。
4. 本仓库把构建产物入库（`index.js` / `client.js` / `preset.js`），每轮源码改完都要
   `npm run build`，产物与源码一起提交。提交信息用中文，写“做了什么”。
5. 设计稿与上一版 spec 已在 `6e17dba`；本计划只加实现，不回改设计语义。

---

## 阶段 1：基础契约（T1–T4）

### T1 根目录解析与配置读写

**改**：`src/host/paths.ts`

保留现有 `libraryRoot()` 作为薄包装（返回 `resolveLibraryRoot().root`），新增：

```ts
export type LibraryRootSource = 'env' | 'config' | 'default'

export interface ResolvedLibraryRoot {
  root: string
  source: LibraryRootSource
  warning?: string
}

export function defaultLibraryRoot(): string
export function configFilePath(): string          // MOTAI_CONFIG_FILE 或 ~/.motai/config.json
export function resolveLibraryRoot(): ResolvedLibraryRoot
export function writeLibraryRoot(root: string): void
export async function libraryOfCwd(
  repo: BookRepo,
  cwd?: string,
): Promise<string | null>                        // <cwd>/book.json 存在 → dirname(cwd)
```

规则（逐条照设计 §3.1/§3.2）：

1. 优先级：`MOTAI_LIBRARY`（trim 后非空）> 配置文件 > `~/Documents/MoTai`。
2. 环境变量与配置值都先展开 `~`，再 `resolve()` 成绝对路径；配置里非字符串或相对
   路径 → 忽略 + `warning`。环境变量每次都要重新读（不要缓存 env，测试会临时改它）。
3. 配置文件按 `mtimeMs` 缓存解析结果；`version` 大于 1、JSON 损坏、字段缺失 →
   `warning` + 下一优先级；**不要**改写损坏的文件。
4. `writeLibraryRoot`：`mkdir -p` 配置目录 → 同目录临时文件 → `rename`；Windows 上
   rename 覆盖失败先删目标再 rename；仍失败则删临时文件并抛 `not_writable`。
5. `libraryOfCwd` 用 `repo.stat` 判断 `<cwd>/book.json`，不要求目录名叫 `MoTai`。

**验**：

- `scripts/smoke.mjs` 的 `entryPoints` 加 `paths: src/host/paths.ts`。
- 新一节：临时 `MOTAI_CONFIG_FILE` + 临时目录，断言
  - 未设 env 时读配置；设 env 时 env 胜出；都没有时默认；
  - 配置写坏 → `source: 'default'` + `warning`，原文件未被改；
  - `writeLibraryRoot` 后 `resolveLibraryRoot` 读回；
  - `libraryOfCwd` 命中书目录、对普通目录返回 `null`。
- `npm run typecheck`。

### T2 服务根策略与库接缝

**改**：`src/core/service.ts`、`src/core/repo.ts`、`src/host/repo.ts`

1. `MotaiService.ready()`：
   - 根存在但不是目录 → 抛 `MotaiError('not_directory', 'not a directory: <path>', 409)`；
   - 根不存在、父目录存在 → `ensureDir`（当前行为）；
   - 根不存在、父目录也不存在 → 抛
     `MotaiError('library_missing', 'library folder is unavailable: <root>', 409)`。
   - 只在 `ready()` 里做，不要在构造函数里做 IO。
2. `BookRepo` 加 `writeBytes(path: string, bytes: Uint8Array): Promise<void>`；host 实现
   用 `writeFile`（不转码，不追加）。
3. `DirEntry.type` 扩成 `'file' | 'directory' | 'symlink'`；host `listDir` 用
   `entry.isSymbolicLink()` 映射；现有 `scanShelf` 只认 `'directory'`，符号链接自然被
   跳过，不用改业务逻辑。

**验**：

- `npm run typecheck`。
- smoke：临时库里建两级路径，断言父不存在 → `library_missing`；父存在 → 自动建；
  根是文件 → `not_directory`。
- smoke：`writeBytes` 写二进制再 `readBytes` 读回逐字节相等；在书里放一个符号链接，
  断言 `listDir` 报 `symlink`。

### T3 ZIP 读写模块

**改**：`src/core/epub.ts`、新建 `src/core/zip.ts`

1. 把 `CRC_TABLE`、`crc32`、`dosStamp`、`ZipEntry`、`zipStored` 从 `epub.ts` 原样搬到
   `zip.ts`；`epub.ts` 改成从 `zip.ts` 引入。EPUB 输出保持 stored、mimetype 第一条。
2. `zip.ts` 新增：

```ts
export interface ZipWriteEntry { name: string; bytes: Uint8Array }
/** deflate(name) 返回 true 的条目用 method 8，其余 stored。 */
export function writeZip(
  entries: ZipWriteEntry[],
  options?: { deflate?: (name: string) => boolean; now?: Date },
): Uint8Array

export interface ZipLimits {
  maxEntries: number
  maxContentBytes: number
  maxEntryBytes: number
}
export interface ReadZipEntry { name: string; bytes: Uint8Array; method: 0 | 8 }
export function readZip(bytes: Uint8Array, limits: ZipLimits): ReadZipEntry[]
```

3. `readZip` 规则：
   - 从尾部找 EOCD（`0x06054b50`），按中央目录读；兼容 data descriptor（以中央目录
     的压缩/未压缩大小为准，不依赖 local header 的大小字段）。
   - 只接受 method 0 与 8；method 8 用 `node:zlib.inflateRawSync`。
   - 校验 CRC32；不一致整包拒绝 `archive_corrupt`。
   - 路径：拒绝绝对路径、`..`、盘符、反斜杠、NUL；名字以 `/` 结尾的目录条目跳过；
     重复名字拒绝。
   - 符号链接条目（external attrs 高 16 位 `0o120000`）拒绝。
   - 超过 `maxEntries` / `maxContentBytes` / `maxEntryBytes` → `archive_too_large`。
   - 找不到 EOCD 或结构不对 → `archive_corrupt`。
4. `writeZip`：文本条目由调用方的 `deflate(name)` 决定；local header 的版本、UTF-8
   标志、CRC、压缩/未压缩大小、中央目录偏移全套正确。不做 Zip64。

**验**：

- smoke 的 `entryPoints` 加 `zip`。
- 新断言：stored + deflate 各一条 roundtrip；deflate 条目的 `method === 8`；
  `../x`、绝对路径、重复名、符号链接、坏 CRC 全部拒绝；用 `maxEntries: 1` 这类
  小上限直接测上限分支（不造 256 MiB 实体）。
- 现有 EPUB 断言必须继续绿（`readZipEntries` 只认 stored，EPUB 仍是 stored）。

### T4 导出/导入的纯逻辑

**新建**：`src/core/archive.ts`

导出：

```ts
export interface LibraryArchiveBook {
  id: string
  title: string
  author: string
  chapters: number
  words: number
  bytes: number
}
export interface LibraryArchiveManifest {
  format: 'motai-library'
  formatVersion: 1
  createdAt: string
  appVersion: string
  libraryName: string
  books: LibraryArchiveBook[]
  skeleton: boolean
  warnings: string[]
}
export interface CollectedLibrary {
  entries: ZipWriteEntry[]
  manifest: LibraryArchiveManifest
}
export async function collectLibrary(input: {
  repo: BookRepo
  libraryRoot: string
  books: Array<{ id: string; title: string; author: string; chapterCount: number; words: number }>
  broken: Array<{ dir: string; reason: string }>
  appVersion: string
  limits: { maxEntries: number; maxContentBytes: number; maxEntryBytes: number }
  now?: Date
}): Promise<CollectedLibrary>
```

- 逐本 `walk`：跳过 `.git/`、`.motai/`、`.DS_Store`、`Thumbs.db`、`symlink`；普通文件
  用 `readBytes`；按扩展名决定 deflate（文本），图片 stored；条目名 `books/<id>/<rel>`。
- 库根 `.motai/skeleton` 存在则收集到 `library/skeleton/<rel>`；不存在则
  `manifest.skeleton = false`。
- `manifest.books` 的 `chapters` / `words` 用调用方传入的书架数据；`bytes` 累计实际
  写入的未压缩字节。
- `broken` 只进 `warnings`，不进 `books`。
- `walk` 时累计条目数、未压缩字节、单文件字节；超限立即抛 `archive_too_large`，不
  返回半包。

导入：

```ts
export interface ParsedLibraryPackage {
  manifest: LibraryArchiveManifest
  entries: ReadZipEntry[]       // 只保留 books/* 与 library/skeleton/*
  books: Array<{
    id: string
    title: string
    author: string
    chapters: number | null
    words: number | null
    bytes: number
    bookJson: string
  }>
  skeleton: boolean
  warnings: string[]
}
export function parseLibraryPackage(bytes: Uint8Array, limits: ZipLimits): ParsedLibraryPackage
export async function extractBook(input: {
  repo: BookRepo
  entries: ReadZipEntry[]
  id: string
  destDir: string
}): Promise<void>
export async function extractSkeleton(input: {
  repo: BookRepo
  entries: ReadZipEntry[]
  destDir: string
}): Promise<void>
```

- `parseLibraryPackage`：`readZip` → 读 `motai-library.json`（`format`、
  `formatVersion === 1`）→ 枚举 `books/<id>/book.json` → 校验 id 模式
  `^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$`、`book.json.id === id`、`title` 非空、重复 id
  拒绝；未知顶层条目忽略 + warning；`books/` 与 `library/skeleton/` 之外的条目不
  参与解压。
- `extractBook` / `extractSkeleton`：只写给定前缀下的条目，`repo.ensureDir` +
  `repo.writeBytes`；目录 0755、文件 0644（`fs` 的 mode 由 host repo 决定；smoke 的
  临时目录不校验权限位）。
- 章节数/字数：清单里有的用清单，没有的填 `null`，不为了预览去解码正文。

**验**：smoke 新一节用两个临时库：
- A 库建 2 本书（其中一本带 `world/`、`publish.json`、一张 png），收集 → 手写一个
  `Buffer.concat` 之外的 ZIP（用 `writeZip` + `collectLibrary.entries`）→ `readZip`
  断言清单、条目、无 `.git` / `.motai`、图片字节一致。
- 用同一包 `parseLibraryPackage` → `extractBook` 到 B 库 → 逐文件比对（忽略
  `.git` / `.motai`）。
- 拒绝：坏清单、`formatVersion: 2`、`book.json` id 与目录不符、`../` 条目、符号
  链接、重复 id。

> **停：把阶段 1 的 smoke 结果给作者看。** 这一阶段不碰路由和界面。

---

## 阶段 2：热切换（T5–T7）

### T5 宿主：服务表、健康字段、check/switch

**改**：`src/core/types.ts`、`src/host/index.ts`、`src/host/paths.ts`

1. `HealthReport` 加：

```ts
libraryRootSource: 'env' | 'config' | 'default'
libraryRootEditable: boolean
libraryRootDefault: string
libraryExists: boolean
libraryRootWarning?: string
```

2. `apply()` 内：

```ts
let library = resolveLibraryRoot().root
let source: LibraryRootSource = resolveLibraryRoot().source
let rootWarning: string | undefined = resolveLibraryRoot().warning
const services = new Map<string, MotaiService>()
function serviceFor(root: string): MotaiService { /* 设计 §3.2 的查看/淘汰 */ }
let service = serviceFor(library)
function ensureLibrary(): void { /* 读配置、更新 source/warning、必要时换 service */ }
```

   `createService(root)` 抽成一行工厂，`service` 仍被现有 handler 闭包引用。
3. 路由注册处统一包一层：`ensureLibrary()` 在 `entry.fetch` 之前执行，异常只
   `console.warn`，不让路由挂掉。
4. `health()` 用 `library` / `source` / `rootWarning`；`libraryExists` 用 `statSync`
   判断“存在且是目录”；`libraryRootEditable = source !== 'env'`。
5. 新路由：
   - `POST /library/check { path }` → `LibraryCheck`（设计 §3.4 的字段）。
   - `POST /library/switch { path, confirm?, create? }` → 设计 §3.5 的 8 步；
     返回 `{ health, state, seeded: { settings: boolean; skeleton: boolean }, warnings }`。
   - 校验顺序：env 锁定 → 展开/绝对 → unsafe → insideCurrent → sameRoot → 存在/
     目录 → 父目录 → 可写 → needsConfirm。所有错误用现有 `MotaiError` 码。
6. 配置写入用 T1 的 `writeLibraryRoot`；候选 service 先 `ensureDir` + `state()` 验证，
   通过后才写配置；失败保持旧根。
7. 种子设置：`candidate` 的 `.motai/state.json` 不存在时，用旧 `readSettings()` +
   `createStatePort(nodeBookRepo, next).write({ lastBookId: null, sessions: {}, settings })`。
   旧库读取失败只记 warning。
8. 种子骨架：旧根 `.motai/skeleton` 存在、新根没有 → 递归复制（`listDir` +
   `readBytes`/`writeBytes`）；失败只记 warning。

**验**：

- smoke 的 `expectedRoutes` 先加 `check` / `switch` 两条 POST；T8/T9 再加
  `export` / `import/preview` / `import/commit`。
- 新开一个“library host”测试块，自带 `ctx`（`connection.fetch.register`、`effect`、
  `get` 返回 `storageDomain`/`tools`；需要时加 `agents`），用临时
  `MOTAI_CONFIG_FILE` 并临时 `delete process.env.MOTAI_LIBRARY`，测试：
  - 空目录切换成功；health 的 source/editable/exists 正确；
  - env 存在时 switch 拒绝；`/`、家目录、当前库内部拒绝；same root 拒绝；
  - 非空非书库不带 `confirm` → `needs_confirm`，带 `confirm` 成功；
  - 父目录不存在且无 `create` → `library_missing`，带 `create: true` 成功；
  - 切到空库：旧书没动、新库 `.motai/state.json` 有旧设置、骨架复制；
  - 切到已有库：设置不被覆盖，旧书没动；
  - 切回旧根：书架恢复。
- 还原 `process.env.MOTAI_LIBRARY` 与 `MOTAI_CONFIG_FILE`，避免污染后面的用例。

### T6 旧会话：预设与宿主钩子

**改**：`src/preset/index.ts`、`src/preset/tools.ts`、`src/host/index.ts`、
`src/host/proposal.ts`

1. `src/preset/index.ts`：
   - 不再在 `apply` 里固定 `const library` / `const service`；
   - 建 `Map<root, MotaiService>`（最多 8 个，超出丢最旧）；
   - `async function serviceOfSession(cwd?)`：`libraryOfCwd(nodeBookRepo, cwd)` 命中
     就用那个根，否则 `resolveLibraryRoot().root`；
   - `registerMotaiTools(register, (cwd) => serviceOfSession(cwd))`。
2. `src/preset/tools.ts`：
   - `registerMotaiTools(register, getService: (cwd?: string) => Promise<MotaiService>)`；
   - 四个工具在 `execute` 开头 `const service = await getService(exec.agent?.session?.header?.cwd)`，
     其余代码不变。`bookFromDir` 仍用这个 service。
3. 宿主：
   - `libraryOfCwd(nodeBookRepo, cwd)` 用于 turn-stopping；
   - `bindTurnSnapshots`：`root = (await libraryOfCwd(...)) ?? library`；
     `svc = serviceFor(root)`；`bookFromDir` / `markAnalysisTurnEnded` /
     `readSettings` 都用 `svc`；`trySnapshot(join(root, book.id), subject)`；
   - `trySnapshot` 改签名，接收书目录，不再用 `bookDirOf`。
4. `registerWriteProposal`：
   - `ProposalDeps` 从 `{ service, bookDir, snapshot }` 改成
     `{ serviceFor(root), libraryOfCwd(cwd), bookDir(root, bookId), snapshot }`；
   - `bookOf(agent)` 返回 `{ service, root, bookId }`；
   - `reconcile` / `act` 用解析到的 service；`snapshot` 用解析到的书目录。
   - `apply()` 里注册时传入 `serviceFor`、`(cwd) => libraryOfCwd(nodeBookRepo, cwd)`、
     `(root, id) => join(root, id)`。

**验**：

- `npm run typecheck`。
- smoke 的 preset 块：建旧书 → 把 `MOTAI_LIBRARY` 指向新库（或改配置）→ 用旧书
  cwd 的 `owner` 调 `motai_book` 的 `read` / `list`，断言读到旧书；无 cwd 的
  `motai_book list` 读新库。
- smoke 的 write-proposal 块：更新 `registerWriteProposal` 的假依赖；沿用现有
  `agent` cwd 在书里的用例，断言 `act` 仍写旧书。
- 新开一个带 `on` 的 host 测试块：切库后触发 `agent/turn-stopping`（cwd 在旧书），
  断言旧书出现提交、新库同 id 书没有新提交。这个块必须有：不能用真机验收替代
  smoke，否则“旧会话不写错库”这条没有自动回归。

### T7 切换集成验收

**改**：无（只补测试）。

- 检查 T5 的种子设置/骨架、T6 的旧会话在**同一次**切换里都成立：
  旧会话工具读旧书；新会话工具读新书；旧库文件一字未变；新库有设置/骨架。
- 检查 `.motai/trash`、`.motai/uploads` 不会被新库的种子逻辑误建。
- `npm run check`。

> **停：把切换前后的书架、旧会话工具结果、新库设置/骨架给作者看。**

---

## 阶段 3：导出与导入（T8–T10）

### T8 导出路由

**改**：`src/host/index.ts`、`src/core/archive.ts`、`src/core/types.ts`

1. 常量放 `archive.ts` 并导出：
   `LIBRARY_PACKAGE_MAX_BYTES = 256 MiB`、`LIBRARY_CONTENT_MAX_BYTES = 512 MiB`、
   `LIBRARY_ENTRY_MAX_BYTES = 64 MiB`、`LIBRARY_ENTRY_MAX_COUNT = 100000`。
2. `POST /library/export { destDir }`：
   - `destDir` 必须存在、是目录、可写、**不在当前库内部**（两边 `realpath` 后比较）；
   - `service.state()` 取 `books` / `broken`；空库 → `empty_library`；
   - `collectLibrary({ ..., limits })` → 超限抛 `archive_too_large`；生成 zip 后再检查
     压缩后字节；
   - `writeZip(entries, { deflate })`；`deflate` 按扩展名判断（设计 §4.4）；
   - 文件名 `MoTai-YYYY-MM-DD.zip`，重名 `-2`；先写 `<dest>/.<name>.tmp-<pid>`，
     rename；失败删临时文件；
   - 返回 `{ path, bytes, books, warnings, activeSessions }`；
   - `activeSessions`：`ctx.get('agents')?.list()` 里 cwd 在当前库内的数量；
     服务缺失返回 0 + warning。
3. `core/types.ts` 加 `LibraryExportResult`。

**验**：

- smoke（library host 块）：建 2 本书 + 图片 → export 到临时目录 → 用 T3 的
  `readZip` 解 → 断言清单、条目、`.git`/`.motai` 不存在、图片字节相等、文件名。
- 目标在库内 → `inside_library`；空库 → `empty_library`；目标不可写 → `not_writable`。

### T9 导入预览与提交

**改**：`src/host/index.ts`、`src/core/archive.ts`、`src/core/types.ts`

1. 复用 `/import/upload` / `/import/discard`；暂存文件路径用
   `stagingPath(library, uploadId)`。
2. `POST /library/import/preview { uploadId }`：
   - `stat` 暂存文件 > 256 MiB → `archive_too_large`；
   - `readFile` → `parseLibraryPackage(bytes, limits)`；
   - 冲突：`<root>/<id>` 已有同名条目 → `conflict`，读已有 `book.json` 的 title；
   - 同名不同 id → `sameTitleAs`；
   - `busy`：`agents` 的 cwd 在 `<root>/<id>` 内；
   - skeleton：包内有 `library/skeleton` 且当前库无 `.motai/skeleton` → `install`，
     否则 `keep`；
   - 返回 `LibraryImportPreview`（含每本的 `chapters: number | null`）。
3. `POST /library/import/commit { uploadId, import, replace }`：
   - `import` 非空、去重；`replace ⊆ import`；`replace` 只对当前存在的目标生效；
   - 重读 zip；原本选新书但现在有同 id 且不在 `replace` → 该书 `book_conflict`；
   - 临时目录 `<root>/.motai/import/<ts>-<rand>/`；
   - 逐本 `extractBook` → 校验 `book.json` → 忙则 `book_busy` → 需要替换先把旧书
     `rename` 到 `<root>/.motai/trash/<ts>/<id>/` → `rename` 新书到位；新书 rename
     失败尝试把旧书移回；
   - `ensureRepo` + `commitSnapshot('从备份包导入')`，失败只 warning；
   - 骨架 `install`；
   - 删临时根；全部成功才删暂存 zip，有失败保留让客户端用同一 `uploadId` 重试；
   - 返回 `LibraryImportResult`。
4. `core/types.ts` 加 `LibraryImportPreview` / `LibraryImportResult`。

**验**：

- smoke：导出的包导入到新库 → 逐文件比对；同 id 再导 → 预览冲突、默认不提交、
  库不变；`import` 选中并 `replace` → 旧书进 trash、新内容到位、另一本不动。
- 坏包：缺清单、`formatVersion: 2`、id 不符、`../` 条目、重复 id → 拒绝；断言没有
  文件写出 `.motai/import`。
- 失败重试：把某本书的 `book.json` 改成坏 JSON，提交 → 该书 `failed`、暂存 zip
  仍在；修好后同一 `uploadId` 再提交成功。

### T10 活动会话、上限与错误映射

**改**：`src/host/index.ts`

1. `activeAgents()` 小助手（`ctx.get('agents')`，容错）供导出/导入共用。
2. 错误码按设计 §8 映射：`env_override` / `unsafe_path` / `not_directory` /
   `not_writable` / `needs_confirm` / `same_root` / `inside_library` /
   `library_missing` / `empty_library` / `archive_too_large` / `archive_corrupt` /
   `unsupported_format` / `book_busy`；`book_conflict` 在 `failed[]` 里。
3. 导出/导入的上限检查：包大小、内容字节、条目数、单文件；任何一项超限不落半包。

**验**：

- smoke：用 `readZip` 的小 `limits` 测上限分支；用坏 CRC 的字节测 `archive_corrupt`；
  用 `agents` mock 测 `book_busy`；断言错误码与 HTTP 状态。
- `npm run check`。

> **停：把导出包、导入结果（含 trash 路径）与失败重试给作者看。**

---

## 阶段 4：界面（T11–T13）

### T11 类型、API、上下文、文案

**改**：`src/core/types.ts`、`src/client/api.ts`、`src/client/ctx.ts`、
`src/client/i18n.ts`

1. `HealthReport` 的五个新字段（T5 已加，client 侧确认）；`LibraryCheck` /
   `LibraryExportResult` / `LibraryImportPreview` / `LibraryImportResult` 共享
   `core/types.ts`。
2. `api.ts` 加：

```ts
libraryCheck: (path: string) => Promise<LibraryCheck>
switchLibrary: (input: { path: string; confirm?: boolean; create?: boolean }) =>
  Promise<{
    health: HealthReport
    state: MotaiState
    seeded: { settings: boolean; skeleton: boolean }
    warnings: string[]
  }>
exportLibrary: (destDir: string) => Promise<LibraryExportResult>
libraryImportPreview: (uploadId: string) => Promise<LibraryImportPreview>
libraryImportCommit: (input: { uploadId: string; import: string[]; replace: string[] }) =>
  Promise<LibraryImportResult>
```

3. `ctx.ts` 的 `UiWorkspaceService` 加可选 `pickDirectory?(): Promise<string | null>`；
   `settings.tsx` 用 `ctx.get<UiWorkspaceService>('uiWorkspace')` 取，没有就纯输入。
4. `i18n.ts` 中英各补（键名沿用 `settingsLibrary*` 前缀）：
   `settingsLibrarySourceDefault` / `SourceConfig` / `SourceEnv`、
   `settingsLibraryChange`、`settingsLibraryMissing`、`settingsLibraryCreate`、
   `settingsLibraryExport`、`settingsLibraryImport`、`settingsLibraryExportHint`、
   `settingsLibraryImportHint`、`settingsLibraryBusy`、
   `libraryChangeTitle`、`libraryChangePath`、`libraryChangeBrowse`、
   `libraryChangeEmpty`、`libraryChangeBooks`、`libraryChangeNotLibrary`、
   `libraryChangeParentMissing`、`libraryChangeNotWritable`、`libraryChangeInside`、
   `libraryChangeContainsCurrent`、`libraryChangeConfirm`、`libraryChangeCancel`、
   `libraryExportTitle`、`libraryExportDest`、`libraryExportRun`、`libraryExportDone`、
   `libraryExportActive`、`libraryImportTitle`、`libraryImportPick`、`libraryImportUploading`、
   `libraryImportPreview`、`libraryImportConflict`、`libraryImportReplace`、
   `libraryImportBusy`、`libraryImportRun`、`libraryImportResult`、`libraryImportRetry`、
   `libraryImportGoShelf`、`libraryTrashAt`、`librarySkeletonInstall` / `Keep`。
   现有 `settingsLibraryHint` 从“改环境变量并重启”改成“来源与可修改性由 health 决定”。

**验**：`npm run typecheck`；smoke 若断言了 zh/en 键集合一致，补齐；若没有，手工
对一遍键名。

### T12 设置页：书库一节与更改弹窗

**改**：`src/client/views/settings.tsx`、`src/client/panel.tsx`

1. `SettingsViewProps` 加 `onLibraryChanged: (health: HealthReport, state: MotaiState) => void`；
   `panel.tsx` 传入：`setHealth`、`setState`、`remember({ screen: 'settings' })`。
2. 书库一节：
   - 根目录（`mono`）+ 来源（默认/自定义/环境变量）+ “书架 N 本”；
   - `libraryExists: false`：标红 + 「重新选择」「创建空书库」；导出/导入禁用；
   - 环境变量：`更改…` 禁用 + 说明；
   - `[更改…] [导出书库…] [导入书库…]`，同一时间只允许一个操作。
3. 更改弹窗（复用 `dialog.tsx`）：
   - 路径输入 + 「浏览…」；
   - 300 ms 防抖 `api.libraryCheck`，序号丢弃过期响应；
   - 结论行：空/已有书库/非空非书库/父目录缺失/不可写/是文件/库内部；
   - 主按钮：可直用时「更改书库」，`needsConfirm` 时「仍要使用」，缺失时「创建并切换」
     （发 `create: true`）；
   - 成功后 `onLibraryChanged`，关弹窗，路径与来源就地更新，给「去书架」。
4. 有未保存设置改动时，切换前提示先保存（用现有 `saved` 状态判断）。

**验**：`npm run typecheck`；`npm run ui-smoke` 的 `settings` 场景扩展为：
打开设置 → 看到根目录与来源 → 点「更改…」→ 输入临时路径 → 假 `check` 返回空目录 →
确认 → 假 `switch` 返回新 health/state → 路径更新。

### T13 导出/导入弹窗

**改**：`src/client/views/settings.tsx`、`src/client/views/import.tsx`、
**新建** `src/client/upload.ts`

1. 上传助手：把 `import.tsx` 里的 `readBase64` + 分片上传抽成
   `src/client/upload.ts`，书稿导入与书库导入共用。
2. 导出弹窗：
   - 「选择文件夹」用 `pickDirectory`（没有则手输）；
   - 显示预计文件名、书数/字数、活动会话提示；
   - 执行中禁用；完成后显示路径、大小、warning，给「再导一次」。
3. 导入弹窗：
   - `<input type="file" accept=".zip">`；超过 256 MiB 先提示；
   - 分片上传进度 + 取消（`api.discardUpload`）；
   - 预览表：书名/作者/章数/字数/状态；冲突默认不勾，勾上出现「替换」；忙的禁用；
     顶部「全选可导入」；骨架一行；
   - 提交后逐本结果 + 「重试失败的」+「刷新书架」；
   - 完成后 `onLibraryChanged`，书架刷新。
4. 错误显示在弹窗内；Esc/取消不改任何东西。

**验**：`npm run typecheck`；`npm run ui-smoke` 加两条：
- 导出：点按钮 → 假 `pickDirectory` → 假 export → 显示路径；
- 导入：选文件（ui-smoke 里用 `File` / 假 upload）→ 预览冲突 → 勾替换 → 提交 →
  成功条目 + trash 提示。

> **停：把设置页截图或 ui-smoke 结果给作者看。**

---

## 阶段 5：收尾（T14–T15）

### T14 文档

1. `docs/LIMITATIONS.md`：删掉“书库根目录只能通过 `MOTAI_LIBRARY` 改”；加三条：
   包上限 256 MiB、损坏书不导出、trash 不自动清理。
2. `docs/DETAIL.zh.md` / `docs/DETAIL.md`：「数据放哪」补 `~/.motai/config.json`、
   切换书库、导出/导入包结构；接口表补 5 条路由。
3. `docs/FEATURES.md`：补“书库根目录可改 / 整库备份与恢复”。
4. `CHANGELOG.md`：加一条（不自行改版本号）。
5. `README.md`：只在“数据放哪/备份”处补一句，不大改叙事。

### T15 全量验收

1. `npm run check`（typecheck + build + smoke + check:artifacts）全绿。
2. `npm run ui-smoke` 全绿。
3. 真机验收（作者亲手，按设计 §9.3）：
   - 桌面端点「浏览…」选外接盘；
   - 切到空目录：书架 0 本、设置沿用、旧库未变；切回恢复；
   - 切库前开着的写作会话，切库后 `motai_book read` 仍返回旧书；
   - 导出到 iCloud 目录，`unzip -t` 通过；用独立 `MOTAI_CONFIG_FILE` + 临时库导入，
     逐文件一致；
   - 同包二次导入：默认跳过；替换一本后旧书在 `.motai/trash/`。
4. 提交构建产物；提交信息示例：

```
feat: 书库——库外根配置与热切换
feat: 书库——整库 ZIP 导出
feat: 书库——导入预览、替换与回收站
feat: 书库——设置页入口与三个弹窗
docs: 书库根目录与整库备份说明
```

---

## 风险与回退

| 风险 | 处理 |
|---|---|
| 路由统一包 `ensureLibrary` 让某个路由首次变慢 | 只多做一次 `stat` + 解析缓存；必要时只在根变化时重建 service |
| 旧会话/旧 id 写错库 | 预设与宿主钩子都按 cwd 取 `serviceFor(root)`；T6 必须有断言 |
| ZIP 读取器在外部工具产物上翻车 | 以中央目录为准、兼容 data descriptor；坏包整包拒绝，不做猜测 |
| 256 MiB 在内存里构造 | 文本库远低于上限；超限明确拒绝；不做 Zip64 |
| Windows rename 覆盖 | 配置与 zip 都走临时文件 + rename；失败有回退 |
| smoke 的全局 `MOTAI_LIBRARY` 污染新用例 | 新用例临时 unset + 临时 `MOTAI_CONFIG_FILE`，结束时还原 |
| 界面三弹窗互相打架 | 同一时间只允许一个书库操作；上传中禁用切换与导出 |
| 构建产物漏提交 | 每轮 `npm run build`，`git status` 检查 `index.js`/`client.js`/`preset.js` |

## 回退

- 代码回退：每个任务一个提交，按提交回退即可；没有数据迁移，旧库不受影响。
- 配置回退：删掉 `~/.motai/config.json` 即回到默认库；`MOTAI_LIBRARY` 始终可覆盖。
- 包回退：导入替换的旧书在 `.motai/trash/`，手动移回即可。
