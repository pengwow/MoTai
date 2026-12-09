# 墨台 · 书库根目录可修改与整库备份设计

日期：2026-12-09
状态：设计完成，待实现
依赖：`2026-12-08-motai-design-v0.3.md`（设置与存储）、`2026-12-09-motai-skeleton-design.md`（书骨架）

> 现在「设置 → 书库根目录」只是一行只读路径，来源是 `MOTAI_LIBRARY` 或默认的
> `~/Documents/MoTai`，改一次要重启 DSH。作者真正想解决的问题是**把书库带走**：
> 备份、换机、换盘。只给一个可编辑的路径，换机之后还是得自己拷目录；只给导出，
> 又解决不了“书库到底放哪”。这份设计把两件事一起做，但保持各自的边界：
> **改根目录只改指向，从不搬书；备份包只搬书，从不改根目录。**

## 1. 问题与目标

现状：

- `src/host/paths.ts` 的 `libraryRoot()` 在 `apply()` 时读一次环境变量；Host 与
  「墨台写作」预设各持一份，改环境变量必须重启整个 DSH。
- 设置存在 `<书库根>/.motai/state.json`，所以根目录**不能**存在书库自己里面。
- 现有「导出」是单本书的 Markdown / 纯文本 / EPUB，只含正文，不含 `world/`、
  `cast/`、`plot/`、`state/`、`publish.json` 与图片，不是备份。
- `LIMITATIONS.md` 明确写着“书库根目录只能通过 `MOTAI_LIBRARY` 改”。

目标：

1. 设置页可以改根目录，改完**立即生效**，不重启 DSH。
2. 切库**不动旧库**：旧目录原样留在磁盘上；想搬就自己搬，或走导出/导入。
3. 整库导出成一个文件，换台机器能导回来；包内含全部书稿、设定、大纲、活文件、
   发布台账、封面与图片。
4. 导入前能看清包里有什么、和当前库冲突在哪；冲突默认不覆盖，覆盖也可回退。
5. 旧写作会话在切库后仍然能改它原来那本书，不静默失效。

非目标见 §10。

## 2. 已确认的决策

| # | 决策 | 结论 |
|---|---|---|
| 1 | 首要场景 | **备份/换机**；改根目录是配套能力 |
| 2 | 包里带什么 | 全部**可正常读**的书籍文件，**不含** `.git` 版本历史 |
| 3 | 改根时旧库 | **只改指向**，旧库原样保留，不搬、不复制 |
| 4 | 生效方式 | **立即生效**，且旧会话仍能工作 |
| 5 | 总体方案 | 热切换 + 整库 ZIP 包（方案 A） |
| 6 | 导入冲突 | 先预览再选；冲突默认跳过，可逐本替换；替换进 trash |
| 7 | 包格式 | 单个 `.zip`，标准 ZIP，双击可查看 |
| 8 | 设置/会话 | 不放进包；切库到空库时从旧库“种”一份设置与骨架 |

## 3. 书库根目录

### 3.1 存哪

库外的 `~/.motai/config.json`：

```json
{
  "version": 1,
  "libraryRoot": "/Users/liupeng/Documents/MoTai"
}
```

- 路径必须先展开 `~`，再要求绝对路径；相对路径写进配置视为损坏，回退默认并给
  warning，不静默改写用户文件。
- 解析优先级：`MOTAI_LIBRARY`（只读覆盖）> `~/.motai/config.json` >
  `~/Documents/MoTai`。
- `MOTAI_CONFIG_FILE` 可替换配置文件路径（测试、便携安装）；相对路径按当前工作
  目录解析。
- 写入用“同目录临时文件 + rename”，失败保留旧配置；Windows 上 rename 覆盖失败
  时先删目标再 rename，仍失败则删临时文件并报错。写之前 `mkdir -p` 配置目录。
- 读到 JSON 损坏、`version` 比当前新、或 `libraryRoot` 不是字符串：保留原文件，
  返回 `warning`，按下一优先级回退。设置页把 warning 显示出来。

**为什么不是插件 `Config` 或 `configEditor`**：本 bundle 以链接方式装进 profile，
解析不到 `schemastery`，声明不了 `Config`（v0.3 §8.2 已记录）；`configEditor` 只能
让 Host 那一半重启，「墨台写作」预设那一半不会跟着重启，两边会指向不同目录。库外
JSON 是两半都能读、与 DSH profile 无关的唯一事实。

**多 profile**：`~/.motai` 是用户级的，同一个 DSH 安装下的多个 profile 共用一个
书库根；需要某个 profile 用别的库就设 `MOTAI_LIBRARY`。写进 `DETAIL`。

### 3.2 怎么解析、怎么热生效

新增 `src/host/paths.ts` 的解析接口（Host 与预设共用同一份源码，各自打包）：

```ts
export type LibraryRootSource = 'env' | 'config' | 'default'

export interface ResolvedLibraryRoot {
  root: string
  source: LibraryRootSource
  warning?: string
}

export function resolveLibraryRoot(): ResolvedLibraryRoot
export function configFilePath(): string
/** 原子写；写失败抛错，调用方保持旧根。 */
export function writeLibraryRoot(root: string): void
```

- 读配置按 `mtimeMs` 缓存；同一个文件内容没变就不重复解析。Host 每个 API 请求、
  预设每次工具调用都调一次 `resolveLibraryRoot()`，所以**手改配置文件**也会在下一
  个操作生效，不需要重启。
- 不引入 `globalThis` 之类的进程内通道：两半可能在不同模块实例里，文件是唯一可靠
  的共享点；一次 `stat` 的成本可以忽略。

Host 的 `apply()` 把 `const service` / `const library` 改成可变量，并保留一份按根
缓存的服务表（旧会话要按它原来的根解析，见 §3.6）：

```ts
let library = resolveLibraryRoot().root
let source: LibraryRootSource = resolveLibraryRoot().source
let rootWarning: string | undefined = resolveLibraryRoot().warning

const services = new Map<string, MotaiService>()

function serviceFor(root: string): MotaiService {
  const known = services.get(root)
  if (known) {
    // 触碰一下，淘汰时先丢最久不用的；当前根永远不丢。
    services.delete(root)
    services.set(root, known)
    return known
  }
  const created = createService(root)
  services.set(root, created)
  while (services.size > 8) {
    const oldest = [...services.keys()].find((key) => key !== library)
    if (oldest === undefined) break
    services.delete(oldest)
  }
  return created
}

let service = serviceFor(library)

function ensureLibrary(): void {
  const next = resolveLibraryRoot()
  source = next.source
  rootWarning = next.warning
  if (next.root === library) return
  library = next.root
  service = serviceFor(library)
}
```

`createService` = `new MotaiService(nodeBookRepo, createStatePort(nodeBookRepo, root), root)`。
所有路由在注册处统一包一层，先 `ensureLibrary()` 再进原 handler；handler 里对
`service` / `library` 的引用是闭包变量，重绑后自然看到新值。请求进行到一半的旧
service 继续用旧根完成，不会读写交错。

`serviceFor` 不只给路由用：`agent/turn-stopping` 的按轮快照与
`motai/write-proposal` 卡片也按会话 cwd 取服务，否则旧书 id 恰好也存在于新库时
会把提交/改写落到**错的那本书**（§3.6）。

预设不重建进程内状态：`src/preset/index.ts` 改成按需取服务（见 §3.6）。

### 3.3 父目录不存在时不自动建

`MotaiService.ready()` 现在无条件 `ensureDir(libraryRoot)`。外接盘没挂载时，
`mkdir -p /Volumes/SomeDisk/MoTai` 会在本地造一个空目录，作者会以为书全丢了。

改成：

1. 根存在但**不是目录** → `not_directory`。
2. 根不存在、**父目录存在** → 创建（新库、默认库都走这里）。
3. 根不存在、父目录也不存在 → `library_missing`，不创建。

`/library/switch` 是唯一允许跨级创建的地方：用户在弹窗里确认后，显式
`mkdir -p`（请求里的 `create: true`）。默认库 `~/Documents/MoTai` 的父目录正常存在，
首次启动行为不变。

`/health` 不碰 service，直接 `statSync(root)` 判断“存在且是目录”，返回
`libraryExists`（同名文件不算），所以书库丢了设置页还能打开并给出口。

### 3.4 切换校验

`POST /library/check { path }` 只读，不创建：

| 检查 | 字段 | 处理 |
|---|---|---|
| 环境变量锁定 | `editable: false` | 设置页禁用修改，说明原因 |
| 展开 `~` 后必须绝对 | `absolute` | 否则 `unsafe_path` |
| 拒绝 `/`、家目录、`$DSH_HOME` | `unsafe` | `unsafe_path` |
| 拒绝当前库内部 | `insideCurrent` | `inside_library`（避免库中库） |
| 当前库在新库内部 | `containsCurrent` | 允许，但提示“旧库里的书不会出现在新书架” |
| 等于当前根 | `sameRoot` | `same_root` |
| 存在且是目录 | `isDirectory` | 否则 `not_directory` |
| 空 / 是书库 | `isEmpty` / `isLibrary` | 非空且不像书库 → `needsConfirm` |
| 父目录存在 | `parentExists` | 否则 `library_missing`（可显式创建） |
| 可写 | `writable` | 写一个临时文件后删除；失败 `not_writable` |
| 书数 | `bookCount` | 预览“已有 N 本书” |
| 目录项数 | `entryCount` | 二次确认时说明“这里有 42 项” |

`isLibrary` 判据：存在 `<path>/.motai/`，或至少一个直接子目录同时有 `book.json`
与书 id。只看目录项数量不算，避免把 `~/Documents` 误判成书库。

`canUse` = 没有命中硬性拒绝（非 `unsafe` / `insideCurrent` / `sameRoot`）且
`isDirectory && writable`；`needsConfirm` 单独表示“非空且不像书库”。
路径比较先对存在的路径做 `realpath`，再判 `insideCurrent` / `containsCurrent`，避免
符号链接绕过。`unsafe` 另外包含 `~/.motai` 本身（配置文件所在目录）。

目录不存在时：父目录存在 → `switch` 直接创建；父目录也不存在 → 需要请求里的
`create: true` 才跨级创建，否则 `library_missing`。

### 3.5 切换流程

`POST /library/switch { path, confirm?, create? }`：

1. 重跑 §3.4 的校验；`confirm` 只放行 `needsConfirm`。
2. 在旧根上尽力读 `readSettings()` 与骨架是否存在；旧库丢失/损坏时记 warning，
   继续（这是从坏根逃出来的路径）。
3. 先 `ensureDir` 出根与 `.motai`（父目录缺失时只在 `create: true` 下跨级创建），
   再构造候选 service。
4. 新根没有 `.motai/state.json` → 用旧设置种一份 `PluginState`（`lastBookId: null`、
   `sessions: {}`、`settings: 旧设置`）。新根已有状态 → 一个字不动。
5. 新根没有 `.motai/skeleton`、旧根有 → 递归复制骨架；失败只记 warning，不挡切换。
6. `candidate.state()` 跑一遍，确认新根可读、书架可扫。
7. 原子写配置文件（`~/.motai/config.json` 或 `MOTAI_CONFIG_FILE`）。
8. 把 `service` / `library` / `source` 换成候选 service 与新根；返回
   `{ health, state, seeded: { settings, skeleton }, warnings }`。

**不搬书**、不删旧库、不碰旧库的 git。唯一的持久写入是配置文件 + 新库里的种子
设置/骨架（`candidate.state()` 扫描书架时可能补写派生的 `stats.json`，那是可重建的）。

客户端收到响应后更新 `health` 与 `state`，停在设置页显示“已切换到 <path> · 书架 N 本”，
给「去书架」；顶部错误横幅只用于 `libraryExists: false` 这类持续状态。

### 3.6 旧会话：预设与宿主钩子

写作会话的 cwd 是书目录。切库后如果只认当前根，旧会话里的 `motai_*` 会全部
“找不到书”；更危险的是，旧书 id 恰好也存在于新库时，按轮快照或卡片改写会落到
**错的那本书**。两边都要按 cwd 解析：

**预设工具**：

```ts
async function libraryOfCwd(cwd?: string): Promise<string | null> {
  if (!cwd) return null
  return (await repo.stat(join(cwd, 'book.json'))) ? dirname(cwd) : null
}

async function serviceOfSession(cwd?: string): Promise<MotaiService> {
  const root = (await libraryOfCwd(cwd)) ?? resolveLibraryRoot().root
  return serviceAt(root) // 预设内 Map<root, MotaiService>，最多 8 个，超出丢最旧
}
```

- `registerMotaiTools` 的第二个参数从 `service: MotaiService` 改成
  `getService: (cwd?: string) => Promise<MotaiService>`；四个工具在 `execute` 开头
  各 `await getService(cwd)` 一次。
- 书目录按“有 `book.json`”判断，不要求父目录叫 `MoTai`，也不要求 id 以 `b_` 开头
  （接回目录的书可能是作者改过名的）。
- 显式传 `bookId` 但 cwd 不在书里：按**当前库**解析；跨库的 id 找不到，返回
  `not_found`。这是刻意的——避免工具替用户猜库。
- 同一个根的服务实例按根缓存；不同根各有一份写锁（与现有“Host/预设各一个实例”
  的已知限制一致）。

**宿主钩子**（用 §3.2 的 `serviceFor(root)`，不新建第二套缓存；cwd 判据与预设相同：
`<cwd>/book.json` 存在 → `dirname(cwd)`）：

- `agent/turn-stopping`：先 `libraryOfCwd(cwd)` 得到会话所属根，取该根的 service；
  `bookFromDir` / `markAnalysisTurnEnded` / `readSettings` 都用它，快照目录是
  `join(root, book.id)`。`trySnapshot` 改成接收书目录，而不是用 `bookDirOf`。
- `motai/write-proposal`：`registerWriteProposal` 的依赖从固定的 `service` /
  `bookDir` 改成 `serviceFor(root)` + `libraryOfCwd(cwd)` + `bookDir(root, bookId)`；
  卡片 `reconcile` / `act` 用会话所属根的服务读写与提交。这样旧会话点「应用」改的
  仍是旧库那本书。
- 面板路由（书架、项目、设置、发布台）继续用当前库：它们的书 id 来自当前书架的
  数据，本来就只应作用于当前库。
- 旧库的发布提醒继续投递到原写作会话；投递本身不读写书库，预设按 cwd 解析旧根。

### 3.7 失败面

| 失败点 | 结果 |
|---|---|
| 配置写失败 | `not_writable`，旧根保持；新目录可能已建（无害） |
| 候选 service 初始化失败 | 不写配置，旧根保持 |
| 种子设置/骨架失败 | 切换照常，返回 warning |
| 读旧设置失败 | 跳过种子，返回 warning，继续切换 |
| 配置文件损坏 | 回退默认 + warning；不覆盖原文件，直到用户主动切换 |

## 4. 备份包

### 4.1 结构

```
MoTai-2026-12-09.zip
├── motai-library.json          # 清单（描述，不作为事实源）
├── books/
│   ├── b_xxxxxxxx/...          # 每本书，原样
│   └── b_yyyyyyyy/...
└── library/
    └── skeleton/...            # 可选：作者自定义的书骨架
```

### 4.2 排除项

| 位置 | 排除 | 原因 |
|---|---|---|
| 每本书 | `.git/` | 版本历史；决策 2 明确不带 |
| 每本书 | `.motai/` | stats / covers / analysis 等派生数据，可重建 |
| 每本书 | `.DS_Store`、`Thumbs.db` | 系统垃圾 |
| 每本书 | 符号链接、非普通文件 | 避免越界与不可移植 |
| 库根 | `.motai/state.json` | 设置 / 会话 / 最近书，机器相关 |
| 库根 | `.motai/uploads/`、`.motai/trash/` | 暂存与回收站 |
| 库根 | 不像书稿的杂目录 | 只 warning，不中断 |

库根的 `.motai/skeleton/` **不在排除之列**：它是作者内容，随包走（包里落在
`library/skeleton/`）。

损坏的书（`state.broken`：有 `chapters/`，但 `book.json` 缺失、不可读，或 id 与目录
不符）**不导出**；warning 里列出目录名，并提示先在书架「接回目录」修好再备份。这一版
不做“原样备份损坏书”，见 §10。

其余全部保留：`book.json`、`publish.json`、`README.md`、`world/`、`cast/`、
`plot/`、`state/`、`craft/`、`chapters/`、旧布局的 `setting/`、`lore/`、
`beats/`，以及书内图片。

### 4.3 清单

```json
{
  "format": "motai-library",
  "formatVersion": 1,
  "createdAt": "2026-12-09T15:30:00+08:00",
  "appVersion": "0.1.0-rc.1",
  "libraryName": "MoTai",
  "books": [
    {
      "id": "b_xxxxxxxx",
      "title": "长夜将尽",
      "author": "…",
      "chapters": 12,
      "words": 34567,
      "bytes": 123456
    }
  ],
  "skeleton": true,
  "warnings": []
}
```

- `books` 只用于预览显示；导入以实际的 `books/*` 目录为准，避免清单被改后“藏起”
  某本书。
- 不含设置、会话、`lastBookId`、git 历史。

### 4.4 导出

`POST /library/export { destDir }`：

1. `destDir` 必须是已存在、可写、**不在当前库内部**的目录（也不等于库根）；两边都
   先 `realpath` 再比较，避免符号链接绕过。
2. `service.state()` 扫书架；`books` 为导出对象，`broken` 进 warning。
3. 逐本遍历文件；文本（`.md` / `.json` / `.txt` / `.yml` / `.yaml` / `.csv` /
   `.html` / `.svg` / `.css`）用 deflate，已压缩图片（png/jpg/jpeg/gif/webp/avif）
   直接 stored；每个条目带 CRC32。
4. 文件名 `MoTai-YYYY-MM-DD.zip`（本地日期）；重名依次 `-2`、`-3`。先写
   `<dest>/.<name>.tmp-<pid>`，成功后 rename；失败删临时文件。
5. 返回 `{ path, bytes, books, warnings, activeSessions }`；`activeSessions` 是
   `ctx.get('agents')` 里 cwd 落在当前库内的活动 agent 数。
6. 全程在磁盘上完成，不经浏览器下载，不产生 base64 请求体。

上限（导出与导入共用常量）：

| 常量 | 值 | 说明 |
|---|---|---|
| `LIBRARY_PACKAGE_MAX_BYTES` | 256 MiB | 最终 zip 大小 |
| `LIBRARY_CONTENT_MAX_BYTES` | 512 MiB | 解压后全部内容之和 |
| `LIBRARY_ENTRY_MAX_BYTES` | 64 MiB | 单个文件 |
| `LIBRARY_ENTRY_MAX_COUNT` | 100000 | 条目数 |

超限返回 `archive_too_large`，提示“去掉 `.git` 后仍超过上限，请用 Finder 直接复制
整个书库目录”。构建过程中累计条目数、未压缩字节与已写出的压缩字节，任一超限立即
中止并删临时文件；不做静默截断，也不做 Zip64（上限远低于 4 GiB）。

写作会话进行中导出：返回 `activeSessions > 0`，弹窗提示“导出的是当前磁盘快照，
正在保存的那一章可能是半截”。不阻塞。

### 4.5 导入

复用现有分片上传：`POST /import/upload`（2 MiB/片，`uploadId`，暂存在
`<当前库>/.motai/uploads/`），成功后 `POST /library/import/preview`。

**预览**（只读暂存文件，不写书库）：

1. `stat` 暂存文件；`> LIBRARY_PACKAGE_MAX_BYTES` → `archive_too_large`。
2. `readZip()`：解析中央目录，校验路径、CRC、条目数、声明大小、重复条目、符号
   链接条目；目录条目（名字以 `/` 结尾）跳过；拒绝 absolute / `..` / 盘符 / 反斜杠 /
   NUL。
3. 读 `motai-library.json`：`format === 'motai-library'`、`formatVersion === 1`；
   缺失或更高版本 → `unsupported_format`。
4. 枚举 `books/<id>/`：id 匹配 `^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$`；每个目录必须有
   `book.json`，可解析，`id` 与目录名一致，`title` 非空；重复 id 拒绝。标题/作者以
   `book.json` 为准；章数与字数优先取清单，清单没登记的书显示「—」，不阻塞导入。
   未知的顶层条目忽略并记 warning；`books/` 与 `library/skeleton/` 之外的路径一律
   不落盘。
5. 与当前库比对：`<root>/<id>` 已有同名条目（目录或文件）→ `conflict`，读出已有
   书名；同名不同 id → `sameTitleAs` 提示（不算冲突）。
6. 活动会话：`ctx.get('agents')` 的 cwd 落在某本冲突书的目录里 → 该本 `busy`，
   替换项禁用；服务不可用时记 warning，不假装安全。
7. 骨架：包内有 `library/skeleton/`、当前库没有 `.motai/skeleton` → `install`；
   当前库已有 → `keep`。
8. 返回：清单摘要、逐本 `{ id, title, chapters, words, bytes, conflict, busy,
   existingTitle?, sameTitleAs? }`、`skeleton`、`warnings`、总计。

预览阶段不创建、不移动、不删除任何书库文件。

**提交** `POST /library/import/commit { uploadId, import: string[], replace: string[] }`：

1. `import` 去重、非空；`replace ⊆ import`。`replace` 只对**当前已存在**的目标生效；
   目标已不在就按新书导入，不报错。
2. 重读 zip，重新校验（预览到提交之间库可能变了）：原本选“新书”但现在有同 id 且
   不在 `replace` → 该书 `book_conflict` 失败，不静默跳过。
3. 建 `<root>/.motai/import/<yyyymmdd-hhmmss>-<rand>/`。
4. 逐本顺序处理：
   - 解到 `<temp>/<id>/`；写文件统一走 `repo.ensureDir` + `repo.writeBytes`（保留原
     字节，不转码），目录 0755、文件 0644。
   - 解完后再次校验 `book.json`（id / title）。
   - 需要替换：先查活动会话（§4.5 第 6 条），忙 → `book_busy`，不动旧书；否则把
     旧书 `rename` 到 `<root>/.motai/trash/<同一时间戳>/<id>/`。
   - `rename(<temp>/<id>, <root>/<id>)`；失败则尝试把 trash 里的旧书 rename 回来，
     仍失败就把两个路径都报给用户。
   - `ensureRepo` + `commitSnapshot('从备份包导入')`，尽力而为；没 git 只 warning。
5. 骨架按预览结论安装（只在该位置为空时）。
6. 清理：删临时根；暂存 zip 在**全部成功**时删，有失败时保留（1 小时暂存清理
   兜底），客户端可用同一 `uploadId` 只重试失败的书。
7. 返回 `{ imported: [...], replaced: [...], skipped: [...], failed: [{ id, code,
   message }], skeleton, trashDir? }`；单本失败不影响其他书，客户端逐条显示。
   单本失败用 200 的 `failed[]` 表达；只有整包级失败（临时目录建不出来、zip 读不了）
   才走 `import_failed`。

### 4.6 冲突与回退

| 情形 | 默认 | 用户可选 |
|---|---|---|
| 同 id，当前库没有 | 勾选，导入 | 取消勾选 |
| 同 id，当前库已有 | **不勾选** | 勾选 + 选「替换」 |
| 同 id，有活动会话 | 不勾选，替换禁用 | 关闭会话后重试 |
| 同名、不同 id | 勾选，导入 | 取消勾选；不合并 |
| 包内 id 重复 / `book.json` 不一致 | 整包预览拒绝 | — |

- 替换不是删除：旧书整体进 `.motai/trash/`，路径在结果里给出。trash 不自动清理，
  也不进备份包；`DETAIL` 里说明可手动删。
- 不做“并进已有书”，导入单位始终是整本书。

### 4.7 大小、性能与实现

- ZIP 写入器从 `src/core/epub.ts` 抽出到 `src/core/zip.ts`：CRC32、DOS 时间戳、
  local header、central directory、EOCD；EPUB 继续用 stored 版本，书库包用
  “文本 deflate + 图片 stored”。
- 读取器支持 stored 与 deflate（`node:zlib.inflateRawSync`），先按中央目录声明
  的大小做上限检查，再解压；以中央目录为准，兼容带 data descriptor（bit 3）的
  外部 ZIP；CRC 不一致整包拒绝。
- 导出是同步请求（写盘 + 压缩）；按小说体量通常 1–3 秒。客户端显示忙碌态，
  禁止重复提交。不做后台任务与断点续传（§10）。
- 500 章、百万字级别的库通常仍是几十 MiB；上限主要防误选整个 `Documents` 或带
  大量图片的库。

## 5. API 与类型

| 方法 | 路径 | 请求 | 响应 |
|---|---|---|---|
| GET | `/health` | — | 增加 `libraryRootSource`、`libraryRootEditable`、`libraryRootDefault`、`libraryExists`、`libraryRootWarning?` |
| POST | `/library/check` | `{ path }` | `LibraryCheck` |
| POST | `/library/switch` | `{ path, confirm?, create? }` | `{ health, state, seeded, warnings }` |
| POST | `/library/export` | `{ destDir }` | `LibraryExportResult` |
| POST | `/library/import/preview` | `{ uploadId }` | `LibraryImportPreview` |
| POST | `/library/import/commit` | `{ uploadId, import, replace }` | `LibraryImportResult` |
| POST | `/import/upload` / `/import/discard` | 现有 | 复用，不新增第二套上传 |

`core/types.ts` 新增：

```ts
export type LibraryRootSource = 'env' | 'config' | 'default'

export interface LibraryCheck {
  path: string
  editable: boolean
  absolute: boolean
  unsafe: boolean
  insideCurrent: boolean
  containsCurrent: boolean
  sameRoot: boolean
  exists: boolean
  isDirectory: boolean
  isEmpty: boolean
  isLibrary: boolean
  parentExists: boolean
  writable: boolean
  bookCount: number
  entryCount: number
  needsConfirm: boolean
  canUse: boolean
}
```

`LibraryExportResult`：`{ path, bytes, books, warnings, activeSessions }`。
`LibraryImportPreview`：`{ formatVersion, createdAt, appVersion, libraryName, books,
skeleton, warnings, totalBytes, totalBooks }`，每本书
`{ id, title, author, chapters: number | null, words: number | null, bytes,
conflict, busy, existingTitle?, sameTitleAs? }`。
`LibraryImportResult`：`{ imported, replaced, skipped, failed, skeleton, trashDir? }`。

## 6. 客户端交互

设置页「书库」一节：

```
书库
  根目录  /Users/liupeng/Documents/MoTai            [更改…]
          默认位置 · 12 本书
  备份    [导出书库…]   [导入书库…]
          全部书稿与设定，不含版本历史；一个 zip 文件
  版本与能力 …
```

- 来源显示：`默认位置` / `自定义位置` / `由 MOTAI_LIBRARY 指定`。最后一种时
  `更改…` 置灰，旁边说明“移除环境变量并重启后可在这里改”。
- `libraryExists: false`：路径标红，显示「书库位置不存在」+「重新选择」「创建空书库」
  两个出口（后者发 `create: true`）；`/state` 的错误同时进顶部横幅。此时**导出/导入
  按钮禁用**——分片上传会在暂存目录里 `mkdir -p`，不能在书库不可用时偷偷把目录造出来。
- 同一时间只允许一个书库操作（切换 / 导出 / 导入）；一个弹窗开着时另外两个按钮禁用，
  避免上传到一半切库、暂存文件落在旧根。设置页有未保存改动时，切换前先提示保存：
  切换只种**已保存**的设置，不会把输入框里没提交的值带过去。
- `更改…` 弹窗：
  - 路径输入 + `浏览…`。`ctx.get('uiWorkspace')?.pickDirectory?.()` 存在时用系统/
    应用内选择器；不存在时退化为纯输入。
  - 输入防抖 300 ms 调 `/library/check`；用序号丢弃过期响应。
  - 就地结论：空文件夹（将作为新书库）/ 已有 N 本书 / 有 M 项但不像书库（需确认）/
    父目录不存在 / 不可写 / 是文件 / 不能指向当前库内部。
  - `containsCurrent` 时额外提示“旧库里的书不会出现在新书架”。
  - 提交成功后关闭弹窗，更新路径、来源与“书架 N 本”，给「去书架」。
- `导出书库…` 弹窗：目标文件夹 + 预计文件名 + 书数/字数 + 活动会话提示；执行中
  显示忙碌；完成显示实际路径、大小、warning；提供「再导一次」。
- `导入书库…` 弹窗：
  1. 文件选择（`.zip`），显示文件名与大小；超过 256 MiB 先提示。
  2. 分片上传进度；可取消（取消时 `/import/discard`）。
  3. 预览表：书名 / 作者 / 章数 / 字数 / 状态；冲突行默认不勾，勾上后出现
     「替换」；忙的书禁用替换；顶部「全选可导入」；骨架一行说明“将安装 / 保留现有”。
  4. 提交后逐本结果：成功、替换（带 trash 路径）、跳过、失败原因；有失败时给
     「重试失败的」（同一 `uploadId`，只提交失败的那几本），全部成功给「刷新书架」。
- 所有弹窗复用 `dialog.tsx` 的焦点陷阱与 Esc；Esc/取消不改任何东西；错误显示在
  弹窗内，不只丢到顶部横幅。
- `i18n.ts` 的 `zh` / `en` 两套字典同步新增；不硬编码中文。
- 上传逻辑复用 `import.tsx` 的切片方式（`IMPORT_CHUNK_BYTES`、`readBase64`），
  抽成共用函数，避免两套分片代码。

## 7. 代码落点

| 文件 | 改动 |
|---|---|
| `src/host/paths.ts` | 根解析、配置读写、mtime 缓存、优先级、warning |
| `src/core/zip.ts`（新） | CRC32 / DOS 时间戳 / stored+deflate 写入 / 中央目录读取 / 路径安全 |
| `src/core/epub.ts` | 删除内联 ZIP 写入，改用 `zip.ts` 的 `zipStored` |
| `src/core/archive.ts`（新） | 书库遍历、清单、导出条目、导入计划与解压（走 `BookRepo`） |
| `src/core/repo.ts` + `src/host/repo.ts` | 新增 `writeBytes(path, bytes)`；`DirEntry.type` 增加 `symlink`（导出跳过链接，避免走出书目录） |
| `src/core/types.ts` | 新增 `LibraryRootSource` / `LibraryCheck` / 导出与导入类型；`HealthReport` 补字段 |
| `src/core/service.ts` | `ready()` 的父目录策略；不新增 service 方法，导出/导入复用 `state()` / `readSettings()` / `createStatePort` |
| `src/host/index.ts` | `library` / `serviceFor(root)` / `ensureLibrary()`；新路由；turn-stopping 按 cwd 取服务；活动会话检查；导出/导入校验 |
| `src/host/proposal.ts` | 卡片依赖从固定 `service` 改成按会话 cwd 的 `serviceFor(root)` + `bookDir(root, bookId)` |
| `src/preset/index.ts` + `tools.ts` | `getService(cwd)` 解析器与按根缓存；四个工具取服务 |
| `src/client/api.ts` | 新增 check/switch/export/preview/commit 方法 |
| `src/client/ctx.ts` | `UiWorkspaceService` 补可选的 `pickDirectory()`（没有就退化为手输） |
| `src/client/views/settings.tsx` | 书库一节、三个弹窗、状态与错误 |
| `src/client/i18n.ts` | 中英文文案 |
| `docs/LIMITATIONS.md`、`docs/DETAIL.zh.md`、`docs/DETAIL.md`、`docs/FEATURES.md`、`CHANGELOG.md` | 去掉“只能改环境变量”的限制；补备份/换机说明 |

## 8. 错误处理

| 错误码 | 状态 | 用户看到的下一步 |
|---|---|---|
| `env_override` | 409 | 说明由环境变量指定；移除并重启后可改 |
| `unsafe_path` | 400 | 不能选系统根 / 家目录 / DSH 数据目录 |
| `not_directory` | 400 | 选一个文件夹 |
| `not_writable` | 400 | 换一个可写目录 |
| `needs_confirm` | 409 | 回答“仍要使用这个目录吗”后重试 |
| `same_root` | 400 | 已经是当前书库 |
| `inside_library` | 400 | 新库不能在旧库内部；备份包不能放在书库里 |
| `library_missing` | 409 | 父目录不存在；可「创建空书库」 |
| `empty_library` | 409 | 书库还是空的，没有可导出的书 |
| `archive_too_large` | 413 | 超过 256 MiB / 512 MiB；用 Finder 直接复制 |
| `archive_corrupt` | 400 | 不是完整 ZIP，或 CRC 校验失败 |
| `unsupported_format` | 400 | 不是墨台书库包，或格式版本更高 |
| `book_conflict` | 200 逐条 | 该书已存在；重开预览并选择替换 |
| `book_busy` | 200 逐条 | 关闭这本书的写作会话后再替换 |
| `import_failed` | 500 | 整包失败的原因；单本失败在 200 的 `failed[]` 里 |

原则：能在弹窗内就地解决的，不丢到顶部横幅；能恢复的给具体动作，不把用户困在
错误里。`book_conflict` / `book_busy` 是 commit 结果 `failed[]` 里的逐本条码（HTTP
仍为 200）；`import_failed` 只用于整包级失败。

## 9. 测试

### 9.1 `scripts/smoke.mjs`（真临时目录 + 真路由）

- 根解析：默认 / 配置 / 环境变量优先级；损坏 JSON 回退 + warning；`MOTAI_CONFIG_FILE`。
- 切换：空目录成功；非空需 `confirm`；环境变量锁定拒绝；`/`、家目录、库内部拒绝；
  父目录不存在不自动建；成功后有种子设置与骨架；旧库文件未变。
- 父目录策略：根不存在 + 父存在 → 创建；父也不存在 → `library_missing`。
- 导出：两本书（含 `world/`、`publish.json`、一张图片）导出到临时目录；解 ZIP 断言
  清单、条目、无 `.git` / `.motai`、CRC 正确、deflate 可读。
- 导入：导出包导入到干净根，逐文件比对（忽略 `.git` / `.motai`）；导入后有初始提交。
- 冲突：同 id 再导一次 → 预览标冲突、默认跳过、库不变；选替换 → 旧书进 trash、
  新内容到位、另一本不动。
- 拒绝：`book.json` 与目录名不一致、`../` 条目、符号链接条目、`formatVersion: 2`、
  缺清单、重复 id；断言没有文件写到 `.motai/import` 之外。
- 活动会话：mock `agents` 返回 cwd 在目标书内 → 替换返回 `book_busy`。
- 旧会话（预设）：切库后以旧书目录为 `exec.agent.session.header.cwd` 调 `motai_book`
  的 `execute`，断言解析到旧根并读到旧书；显式传新库之外的 `bookId` 时返回 `not_found`。
- 旧会话（宿主钩子）：把 host 的 ctx mock 扩出 `on` 与 `agents`；切库后触发
  `agent/turn-stopping`（cwd 在旧书），断言提交落在旧书目录，新库里同 id 的书没有
  多出提交。
- 路由集合：`expectedRoutes` 加上 `/library/check`、`/library/switch`、
  `/library/export`、`/library/import/preview`、`/library/import/commit`。

### 9.2 `scripts/ui-smoke/scenario.tsx`

- 设置页显示根目录、来源、书数；环境变量时 `更改…` 禁用。
- 三个弹窗的开启/取消/Esc；check 的主要结论；导出成功后路径；导入预览勾选与冲突
  替换；错误显示在弹窗内。

### 9.3 真机验收

1. 桌面端点「浏览…」弹出系统选择框，选到外接盘。
2. 切到空目录：书架 0 本、设置沿用、旧库文件未变；切回旧目录书架恢复。
3. 切库前开着的写作会话，在切库后 `motai_book read` 仍返回旧书。
4. 导出到 iCloud 目录，`unzip -t` 通过；用独立的 `MOTAI_CONFIG_FILE` + 临时库模拟
   干净机器导入，两本书内容逐文件一致。
5. 同包二次导入：默认全部跳过；替换一本后旧书在 `.motai/trash/`。

## 10. 不做

- 多书库列表 / 切换器（仍然只有一个“当前库”）。
- 切库时搬或复制旧书（决策 3）。
- 云同步、加密/口令、增量或差异备份、自动定时备份。
- 导入设置、DSH 会话、git 历史。
- 把包并进已有书（导入单位是整本书）。
- 原样备份损坏的书或自动修复（先修好再备份）。
- 后台任务、断点续传、导出取消后的续传。
- 超过上限的 Zip64（>4 GiB）。
- 现有单本书导出（md/txt/epub）保持不变：它解决交稿，不解决备份。

## 11. 风险与待验证

| 风险 | 处理 |
|---|---|
| Web profile 没有 `uiWorkspace.pickDirectory` | 退化为手输路径；`check` 仍完整校验 |
| 导出时 agent 正在写章节 | 快照可能半截；导出弹窗提示，不阻塞 |
| 256 MiB 的 zip 在内存里构造 | 文本库远低于上限；超限明确拒绝，不做静默 |
| Windows 上 rename 覆盖配置失败 | 先删后 rename；仍失败则删临时文件并报错 |
| 旧会话跨库解析带来的多服务实例 | 按根缓存 + 每根独立写锁；与现有已知限制一致 |
| `~/.motai` 被多个 profile 共用 | 文档写清；需要隔离就用 `MOTAI_LIBRARY` |
| 外部盘未挂载时误建空库 | 父目录不存在不创建（§3.3） |
| 导入包来自更高 schema 版本的书 | 导入的是文件，不重写；未知字段原样保留，书架按现有规则读 |
