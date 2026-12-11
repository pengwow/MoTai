/**
 * 制作内容的读写（设计稿 §3）。
 *
 * 只依赖 `BookRepo` 与 `node` 内建，不 import 宿主。所有路径先过 `layout.ts` 的
 * 校验器再落盘；坏文件按单条降级，绝不让整张表打不开——用户在磁盘上直接改这些
 * 文件是墨台的前提。
 */
import { join } from 'node:path'
import type { BookRepo } from './repo'
import {
  ASSETS_DIR,
  ASSETS_MEDIA_DIR,
  MEDIA_EXTENSIONS,
  PRODUCTION_META_FILE,
  PRODUCTIONS_DIR,
  assertAssetPath,
  assertItemPath,
  assertMediaPath,
  assertProductionId,
  assertPromptPath,
  assertSceneDir,
  assertTakePath,
  sanitizeTitle,
} from './layout'
import {
  emptyFrontmatter,
  fmList,
  fmSet,
  fmString,
  parseFrontmatter,
  serializeFrontmatter,
  type Frontmatter,
} from './prod-format'
import { defaultFields, formFromProfile, normalizeForm } from './forms'
import type {
  AssetCard,
  AssetType,
  ItemStatus,
  ProdItem,
  ProductionForm,
  ProductionMeta,
  TakeMeta,
} from './types'
import { invalid, limitExceeded, notFound } from './errors'

/** `root` 是书目录的绝对路径。 */
export interface ProdDeps {
  repo: BookRepo
  root: string
}

/** 条目 frontmatter 里由代码管理的键，其余都当形态字段。 */
const RESERVED_ITEM_KEYS = new Set([
  'title',
  'no',
  'status',
  'source',
  'sourcehash',
  'sourcepara',
  'sourceexcerpt',
])

const ASSET_TYPES: readonly AssetType[] = ['cast', 'scene', 'prop', 'style', 'voice']

/** 单张参考图上限，与 EPUB 的既有上限一致。 */
export const ASSET_MEDIA_MAX_BYTES = 8 * 1024 * 1024
/** 一个作品的媒体总量上限。 */
export const ASSET_MEDIA_TOTAL_BYTES = 64 * 1024 * 1024
/** 单条条目正文上限（前端编辑器的实际约束，不是传输上限）。 */
export const ITEM_BODY_MAX_BYTES = 256 * 1024

import { sha8 } from './hash'
import { linkSource, resolveSource } from './source'

export { sha8 }

function prodDir(deps: ProdDeps, id: string): string {
  return join(deps.root, PRODUCTIONS_DIR, assertProductionId(id))
}

function itemsDir(deps: ProdDeps, id: string): string {
  return join(prodDir(deps, id), 'items')
}

function promptsDir(deps: ProdDeps, id: string): string {
  return join(prodDir(deps, id), 'prompts')
}

function takesDir(deps: ProdDeps, id: string): string {
  return join(prodDir(deps, id), 'takes')
}

/** 递归列出 `dir` 下的 `.md`，返回相对该目录的 posix 路径（已排序）。 */
async function walkMd(deps: ProdDeps, dir: string): Promise<string[]> {
  const out: string[] = []
  const visit = async (absolute: string, prefix: string): Promise<void> => {
    const entries = await deps.repo.listDir(absolute).catch(() => [])
    for (const entry of entries) {
      if (entry.name.startsWith('.') || entry.name.startsWith('_')) continue
      const next = prefix.length > 0 ? `${prefix}/${entry.name}` : entry.name
      if (entry.type === 'directory') {
        await visit(join(absolute, entry.name), next)
      } else if (entry.type === 'file' && entry.name.toLowerCase().endsWith('.md')) {
        out.push(next)
      }
    }
  }
  await visit(dir, '')
  return out.sort()
}

/* ------------------------------- production ------------------------------- */

export interface LoadedProduction {
  id: string
  meta: ProductionMeta | null
  /** 读不出来时的原因；`meta` 为 null 时界面按"只读 + 提示升级"处理。 */
  warning?: string
  /** 老文件只有 `profile`：已按内置预设换算，`listProductions` 会写回整份 form。 */
  legacy?: boolean
}

function normalizeMeta(
  id: string,
  raw: unknown,
): { meta: ProductionMeta | null; warning?: string; legacy?: boolean } {
  if (!raw || typeof raw !== 'object') return { meta: null, warning: 'production.json 不是对象' }
  const value = raw as Partial<ProductionMeta>
  if (typeof value.title !== 'string' || value.title.trim().length === 0) {
    return { meta: null, warning: 'production.json 缺 title' }
  }
  // 新文件有整份 `form`；0.2.x 的老文件只有一个 `profile`，按内置预设换算。
  let form = normalizeForm((value as { form?: unknown }).form)
  const legacy = form === null
  if (form === null) form = formFromProfile((value as { profile?: unknown }).profile)
  if (form === null) {
    return { meta: null, warning: 'production.json 的 form 读不出来' }
  }
  const source =
    value.source && typeof value.source === 'object' && typeof value.source.from === 'string'
      ? {
          from: value.source.from,
          ...(typeof value.source.note === 'string' ? { note: value.source.note } : {}),
        }
      : undefined
  return {
    meta: {
      schemaVersion: 1,
      id,
      title: value.title,
      form,
      ...(source ? { source } : {}),
      ...(typeof value.executor === 'string' && value.executor.length > 0
        ? { executor: value.executor }
        : {}),
      createdAt: typeof value.createdAt === 'string' ? value.createdAt : new Date(0).toISOString(),
    },
    ...(legacy ? { legacy: true } : {}),
  }
}

export async function loadProduction(
  deps: ProdDeps,
  id: string,
): Promise<LoadedProduction | null> {
  const dir = prodDir(deps, id)
  const stat = await deps.repo.stat(dir)
  if (!stat || stat.type !== 'directory') return null
  const raw = await deps.repo.readText(join(dir, PRODUCTION_META_FILE))
  if (raw === null) return { id, meta: null, warning: `缺 ${PRODUCTION_META_FILE}` }
  try {
    const parsed = normalizeMeta(id, JSON.parse(raw))
    return {
      id,
      meta: parsed.meta,
      ...(parsed.warning ? { warning: parsed.warning } : {}),
      ...(parsed.legacy ? { legacy: true } : {}),
    }
  } catch {
    return { id, meta: null, warning: `${PRODUCTION_META_FILE} 读不出来` }
  }
}

export async function listProductions(deps: ProdDeps): Promise<LoadedProduction[]> {
  const entries = await deps.repo.listDir(join(deps.root, PRODUCTIONS_DIR)).catch(() => [])
  const out: LoadedProduction[] = []
  for (const entry of entries) {
    if (entry.type !== 'directory' || entry.name.startsWith('.')) continue
    if (!/^[a-z][a-z0-9_-]{1,23}$/.test(entry.name)) continue
    const loaded = await loadProduction(deps, entry.name)
    if (!loaded) continue
    // 老文件顺手升级成"整份 form"的新形状：一次写回，之后就是普通文件。
    if (loaded.legacy && loaded.meta) {
      await writeMeta(deps, loaded.meta).catch(() => undefined)
      out.push({ id: loaded.id, meta: loaded.meta })
      continue
    }
    out.push(loaded)
  }
  return out.sort((a, b) => a.id.localeCompare(b.id))
}

async function writeMeta(deps: ProdDeps, meta: ProductionMeta): Promise<void> {
  const dir = prodDir(deps, meta.id)
  await deps.repo.writeText(join(dir, PRODUCTION_META_FILE), `${JSON.stringify(meta, null, 2)}\n`)
}

function newProductionId(): string {
  const id = `p_${Date.now().toString(36).slice(-6)}${Math.floor(Math.random() * 1296).toString(36)}`
  return assertProductionId(id)
}

export async function createProduction(
  deps: ProdDeps,
  input: { id?: string; title: string; form: unknown; source?: ProductionMeta['source'] },
): Promise<ProductionMeta> {
  const title = input.title.trim()
  if (title.length === 0) throw invalid('production title is empty')
  const form = normalizeForm(input.form)
  if (form === null) throw invalid('form is not a usable production form')
  const id = input.id ? assertProductionId(input.id) : newProductionId()
  const dir = prodDir(deps, id)
  if (await deps.repo.stat(dir)) throw invalid(`production already exists: ${id}`)

  const meta: ProductionMeta = {
    schemaVersion: 1,
    id,
    title,
    form,
    ...(input.source ? { source: input.source } : {}),
    createdAt: new Date().toISOString(),
  }
  await deps.repo.ensureDir(itemsDir(deps, id))
  await deps.repo.ensureDir(promptsDir(deps, id))
  await deps.repo.ensureDir(takesDir(deps, id))
  // `.keep` 让空目录进 git（否则新建的制作工程在版本里是空的）。
  for (const sub of ['items', 'prompts', 'takes']) {
    await deps.repo.writeText(join(prodDir(deps, id), sub, '.keep'), '')
  }
  await writeMeta(deps, meta)
  return meta
}

/* ---------------------------------- items --------------------------------- */

function decodeItem(path: string, raw: string): ProdItem {
  const fm = parseFrontmatter(raw)
  const title = fmString(fm, 'title') ?? titleFromPath(path)
  const fields: Record<string, string> = {}
  for (const key of fm.order) {
    if (RESERVED_ITEM_KEYS.has(key.toLowerCase())) continue
    for (const value of fm.lists[key] ?? []) fields[key] = value
  }
  const status = fmString(fm, 'status') === 'approved' ? 'approved' : 'draft'
  const para = Number(fmString(fm, 'sourcePara'))
  return {
    path,
    title,
    fields,
    body: fm.body,
    status,
    etag: sha8(raw),
    ...(fmString(fm, 'source') ? { source: fmString(fm, 'source')! } : {}),
    ...(fmString(fm, 'sourceHash') ? { sourceHash: fmString(fm, 'sourceHash')! } : {}),
    ...(Number.isFinite(para) && para > 0 ? { sourcePara: Math.floor(para) } : {}),
    ...(fmString(fm, 'sourceExcerpt') ? { sourceExcerpt: fmString(fm, 'sourceExcerpt')! } : {}),
  }
}

function titleFromPath(path: string): string {
  const file = path.slice(path.lastIndexOf('/') + 1).replace(/\.md$/i, '')
  const parts = file.split('-')
  return parts.length > 2 ? parts.slice(2).join('-') : file
}

function encodeItem(item: ProdItem): string {
  const fm: Frontmatter = emptyFrontmatter(item.body)
  fm.hasHeader = true
  fmSet(fm, 'title', item.title)
  fmSet(fm, 'no', item.path.slice(item.path.lastIndexOf('/') + 1).split('-')[0] ?? '')
  for (const [key, value] of Object.entries(item.fields)) fmSet(fm, key, value)
  fmSet(fm, 'status', item.status)
  if (item.source) fmSet(fm, 'source', item.source)
  if (item.sourceHash) fmSet(fm, 'sourceHash', item.sourceHash)
  if (item.sourcePara !== undefined) fmSet(fm, 'sourcePara', String(item.sourcePara))
  if (item.sourceExcerpt) fmSet(fm, 'sourceExcerpt', item.sourceExcerpt)
  return serializeFrontmatter(fm)
}

export async function listItems(
  deps: ProdDeps,
  productionId: string,
): Promise<ProdItem[]> {
  const paths = await walkMd(deps, itemsDir(deps, productionId))
  const out: ProdItem[] = []
  for (const path of paths) {
    const raw = await deps.repo.readText(join(itemsDir(deps, productionId), path))
    if (raw === null) continue
    const item = decodeItem(path, raw)
    out.push(item)
  }
  return out
}

/** 读这个工程自己的形态快照；读不出来返回 `null`。 */
async function formOf(deps: ProdDeps, productionId: string): Promise<ProductionForm | null> {
  const loaded = await loadProduction(deps, productionId)
  return loaded?.meta?.form ?? null
}

export async function readItem(
  deps: ProdDeps,
  productionId: string,
  path: string,
): Promise<ProdItem | null> {
  const rel = assertItemPath(`${PRODUCTIONS_DIR}/${productionId}/items/${path.replace(/^\/+/, '')}`)
    .slice(`${PRODUCTIONS_DIR}/${productionId}/items/`.length)
  const raw = await deps.repo.readText(join(itemsDir(deps, productionId), rel))
  if (raw === null) return null
  return decodeItem(rel, raw)
}

export interface SavedItem {
  item: ProdItem
  etag: string
}

function etagOf(text: string): string {
  return sha8(text)
}

export async function saveItem(
  deps: ProdDeps,
  productionId: string,
  path: string,
  input: {
    title?: string
    fields?: Record<string, string>
    body?: string
    status?: ItemStatus
    /** 绑定（或重绑）出处；与 `unlink` 互斥。 */
    link?: { path: string; text: string; para?: number }
    /** 解除出处：四个字段一起清掉。 */
    unlink?: boolean
    etag?: string
  },
): Promise<SavedItem> {
  const rel = assertItemPath(
    `${PRODUCTIONS_DIR}/${productionId}/items/${path.replace(/^\/+/, '')}`,
  ).slice(`${PRODUCTIONS_DIR}/${productionId}/items/`.length)
  const absolute = join(itemsDir(deps, productionId), rel)
  const raw = await deps.repo.readText(absolute)
  if (raw === null) throw notFound(`item not found: ${path}`)

  const current = decodeItem(rel, raw)

  if (input.etag !== undefined && input.etag !== etagOf(raw)) {
    throw invalid('item changed elsewhere')
  }
  if (input.body !== undefined && Buffer.byteLength(input.body, 'utf8') > ITEM_BODY_MAX_BYTES) {
    throw limitExceeded(`item body over ${ITEM_BODY_MAX_BYTES} bytes`)
  }

  if (input.link !== undefined && input.unlink === true) {
    throw invalid('link and unlink cannot be used together')
  }
  const linked = input.link === undefined ? null : await linkSource(deps, input.link)
  const next: ProdItem = {
    ...current,
    ...(input.title !== undefined ? { title: input.title.trim() || current.title } : {}),
    ...(input.fields !== undefined ? { fields: input.fields } : {}),
    ...(input.body !== undefined ? { body: input.body } : {}),
    ...(input.status !== undefined ? { status: input.status } : {}),
  }
  if (linked !== null) {
    next.source = linked.path
    next.sourceHash = linked.hash
    next.sourcePara = linked.para
    next.sourceExcerpt = linked.excerpt
  } else if (input.unlink === true) {
    delete next.source
    delete next.sourceHash
    delete next.sourcePara
    delete next.sourceExcerpt
  }
  const text = encodeItem(next)
  await deps.repo.writeText(absolute, text)
  return { item: { ...next, path: rel }, etag: etagOf(text) }
}

/** 一个父目录里下一份可用序号：取同前缀的最大序号 + 1。 */
async function nextSeq(deps: ProdDeps, dir: string, prefix: string): Promise<number> {
  const entries = await deps.repo.listDir(dir).catch(() => [])
  let max = 0
  for (const entry of entries) {
    if (entry.type !== 'file') continue
    const match = new RegExp(`^${prefix}-(\\d{3})-`).exec(entry.name)
    if (match) max = Math.max(max, Number(match[1]))
  }
  return max + 1
}

export async function createItem(
  deps: ProdDeps,
  productionId: string,
  parent: string,
  input: { title: string; from?: { path: string; text: string; para?: number } },
): Promise<ProdItem> {
  const form = await formOf(deps, productionId)
  if (!form) throw notFound(`production not found: ${productionId}`)
  const prefix = form.prefix ?? 'it'
  const cleanParent = parent.replace(/^\/+|\/+$/g, '')
  const dir = cleanParent.length > 0 ? join(itemsDir(deps, productionId), cleanParent) : itemsDir(deps, productionId)
  await deps.repo.ensureDir(dir)
  const seq = await nextSeq(deps, dir, prefix)
  const title = input.title.trim() || '未命名'
  const name = `${prefix}-${String(seq).padStart(3, '0')}-${sanitizeTitle(title)}.md`
  const rel = cleanParent.length > 0 ? `${cleanParent}/${name}` : name
  // 出处先算：拿不到就抛错，不留下半个条目（文件还没写）。
  const linked = input.from === undefined ? null : await linkSource(deps, input.from)
  const item: ProdItem = {
    path: rel,
    title,
    fields: defaultFields(form),
    body: '',
    status: 'draft',
    ...(linked === null
      ? {}
      : {
          source: linked.path,
          sourceHash: linked.hash,
          sourcePara: linked.para,
          sourceExcerpt: linked.excerpt,
        }),
  }
  await deps.repo.writeText(join(itemsDir(deps, productionId), rel), encodeItem(item))
  return item
}

function siblingsOf(items: ProdItem[], path: string): ProdItem[] {
  const parent = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : ''
  return items.filter((item) => {
    const own = item.path.includes('/') ? item.path.slice(0, item.path.lastIndexOf('/')) : ''
    return own === parent
  })
}

/** 同父目录内调序：`to` 是目标位置（同目录内的新序号，从 1 起）。整组重编号。 */
export async function moveItem(
  deps: ProdDeps,
  productionId: string,
  path: string,
  to: number,
): Promise<ProdItem[]> {
  const form = await formOf(deps, productionId)
  if (!form) throw notFound(`production not found: ${productionId}`)
  const items = await listItems(deps, productionId)
  const siblings = siblingsOf(items, path)
  const index = siblings.findIndex((item) => item.path === path)
  if (index === -1) throw notFound(`item not found: ${path}`)

  const ordered = [...siblings]
  const [moved] = ordered.splice(index, 1)
  const target = Math.max(0, Math.min(ordered.length, Math.trunc(to) - 1))
  ordered.splice(target, 0, moved!)

  const prefix = form.prefix ?? 'it'
  const parent = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : ''
  const dir = parent.length > 0 ? join(itemsDir(deps, productionId), parent) : itemsDir(deps, productionId)

  const result: ProdItem[] = []
  for (const [position, item] of ordered.entries()) {
    const seq = String(position + 1).padStart(3, '0')
    const name = `${prefix}-${seq}-${sanitizeTitle(item.title)}.md`
    const nextPath = parent.length > 0 ? `${parent}/${name}` : name
    if (nextPath !== item.path) {
      await deps.repo.rename(join(itemsDir(deps, productionId), item.path), join(dir, name))
    }
    result.push({ ...item, path: nextPath })
  }

  // 内容里的 `no` 跟着改（文件名是权威，`no` 只是给人读的）。
  for (const [position, item] of result.entries()) {
    const raw = await deps.repo.readText(join(itemsDir(deps, productionId), item.path))
    if (raw === null) continue
    const fm = parseFrontmatter(raw)
    fmSet(fm, 'no', String(position + 1).padStart(3, '0'))
    await deps.repo.writeText(join(itemsDir(deps, productionId), item.path), serializeFrontmatter(fm))
  }

  return result
}

export async function deleteItem(
  deps: ProdDeps,
  productionId: string,
  path: string,
): Promise<void> {
  const rel = assertItemPath(
    `${PRODUCTIONS_DIR}/${productionId}/items/${path.replace(/^\/+/, '')}`,
  ).slice(`${PRODUCTIONS_DIR}/${productionId}/items/`.length)
  const absolute = join(itemsDir(deps, productionId), rel)
  if (!(await deps.repo.stat(absolute))) throw notFound(`item not found: ${path}`)
  await deps.repo.remove(absolute)
}

/** 删一整场：`items/` 下的目录连同里面的条目一起消失。 */
export async function deleteScene(
  deps: ProdDeps,
  productionId: string,
  dir: string,
): Promise<{ dir: string; removed: number }> {
  const rel = assertSceneDir(dir)
  const absolute = join(itemsDir(deps, productionId), rel)
  const info = await deps.repo.stat(absolute)
  if (!info) throw notFound(`scene not found: ${dir}`)
  if (info.type !== 'directory') throw invalid(`not a scene directory: ${dir}`)
  const removed = (await walkMd(deps, absolute)).length
  await deps.repo.remove(absolute)
  return { dir: rel, removed }
}

/* --------------------------------- assets --------------------------------- */

function assetDirOf(type: AssetType): string {
  return `${ASSETS_DIR}/${type}`
}

function decodeAsset(id: string, type: AssetType, raw: string): AssetCard {
  const fm = parseFrontmatter(raw)
  const refs = fmList(fm, 'refs')
  const license = fmString(fm, 'license') ?? ''
  return {
    id,
    type,
    title: fmString(fm, 'title') ?? id.slice(id.lastIndexOf('/') + 1),
    refs,
    license,
    status: license.length > 0 ? (refs.length > 0 ? 'ready' : 'draft') : 'incomplete',
    body: fm.body,
    ...(fmString(fm, 'source') ? { source: fmString(fm, 'source')! } : {}),
  }
}

/** 补上"缺哪几张参考图"，缺了就算未完成——写和读走同一条规则。 */
async function withMissing(deps: ProdDeps, card: AssetCard): Promise<AssetCard> {
  const missing: string[] = []
  for (const ref of card.refs) {
    if (!(await deps.repo.stat(join(deps.root, ref)))) missing.push(ref)
  }
  return missing.length > 0 ? { ...card, missing, status: 'incomplete' } : card
}

export async function listAssets(deps: ProdDeps): Promise<AssetCard[]> {
  const out: AssetCard[] = []
  for (const type of ASSET_TYPES) {
    const dir = join(deps.root, assetDirOf(type))
    for (const rel of await walkMd(deps, dir)) {
      const raw = await deps.repo.readText(join(dir, rel))
      if (raw === null) continue
      const id = `${type}/${rel.replace(/\.md$/i, '')}`
      out.push(await withMissing(deps, decodeAsset(id, type, raw)))
    }
  }
  return out
}

export async function readAsset(deps: ProdDeps, id: string): Promise<AssetCard | null> {
  const [type, ...rest] = id.split('/')
  if (!ASSET_TYPES.includes(type as AssetType) || rest.length === 0) return null
  const rel = assertAssetPath(`${assetDirOf(type as AssetType)}/${rest.join('/')}.md`)
  const raw = await deps.repo.readText(join(deps.root, rel))
  if (raw === null) return null
  return decodeAsset(id, type as AssetType, raw)
}

function assetRelOf(id: string, type: AssetType): string {
  const bare = id.includes('/') ? id.split('/').slice(1).join('/') : id
  if (bare.length === 0) throw invalid(`invalid asset id: ${id}`)
  return assertAssetPath(`${assetDirOf(type)}/${bare}.md`)
}

export async function saveAsset(
  deps: ProdDeps,
  id: string,
  input: {
    title: string
    type: AssetType
    refs: string[]
    license: string
    body: string
    source?: string
  },
): Promise<AssetCard> {
  const rel = assetRelOf(id, input.type)
  const fm: Frontmatter = emptyFrontmatter(input.body)
  fm.hasHeader = true
  fmSet(fm, 'title', input.title)
  fmSet(fm, 'type', input.type)
  if (input.refs.length > 0) fmSet(fm, 'refs', input.refs.join(', '))
  fmSet(fm, 'license', input.license)
  if (input.source) fmSet(fm, 'source', input.source)
  const absolute = join(deps.root, rel)
  await deps.repo.ensureDir(absolute.slice(0, absolute.lastIndexOf('/')))
  const text = serializeFrontmatter(fm)
  await deps.repo.writeText(absolute, text)
  return withMissing(deps, decodeAsset(id, input.type, text))
}

/** 媒体文件名：可读前缀 + 6 位内容 hash，重名不覆盖。 */
export async function putAssetMedia(
  deps: ProdDeps,
  name: string,
  bytes: Uint8Array,
): Promise<{ path: string; bytes: number }> {
  if (bytes.byteLength === 0) throw invalid('media file is empty')
  if (bytes.byteLength > ASSET_MEDIA_MAX_BYTES) {
    throw limitExceeded(`media file over ${ASSET_MEDIA_MAX_BYTES} bytes`)
  }
  const ext = name.slice(name.lastIndexOf('.') + 1).toLowerCase()
  if (!name.includes('.') || !MEDIA_EXTENSIONS.includes(ext)) {
    throw invalid(`unsupported media extension: ${name}`)
  }
  const usage = await mediaUsage(deps)
  if (usage + bytes.byteLength > ASSET_MEDIA_TOTAL_BYTES) {
    throw limitExceeded(`book media over ${ASSET_MEDIA_TOTAL_BYTES} bytes`)
  }
  const stem = sanitizeTitle(name.slice(0, name.lastIndexOf('.'))).slice(0, 40) || 'media'
  const file = `${stem}-${sha8(Buffer.from(bytes).toString('base64')).slice(0, 6)}.${ext}`
  const rel = assertMediaPath(`${ASSETS_MEDIA_DIR}/${file}`)
  await deps.repo.ensureDir(join(deps.root, ASSETS_MEDIA_DIR))
  await deps.repo.writeBytes(join(deps.root, rel), bytes)
  return { path: rel, bytes: bytes.byteLength }
}

async function mediaUsage(deps: ProdDeps): Promise<number> {
  const entries = await deps.repo.listDir(join(deps.root, ASSETS_MEDIA_DIR)).catch(() => [])
  let total = 0
  for (const entry of entries) {
    if (entry.type !== 'file') continue
    const stat = await deps.repo.stat(join(deps.root, ASSETS_MEDIA_DIR, entry.name))
    if (stat) total += stat.size
  }
  return total
}

/* ---------------------------------- stale --------------------------------- */

export interface StaleReport {
  items: Record<string, boolean>
  prompts: Record<string, boolean>
  takes: Record<string, boolean>
  coverage: Record<string, import('./types').ItemCoverage>
  sources: Record<string, import('./types').ItemSourceState>
}

async function assetHashes(deps: ProdDeps): Promise<Record<string, string>> {
  const out: Record<string, string> = {}
  for (const asset of await listAssets(deps)) {
    const media: string[] = []
    for (const ref of asset.refs) {
      const bytes = await deps.repo.readBytes(join(deps.root, ref)).catch(() => null)
      media.push(bytes ? sha8(Buffer.from(bytes).toString('base64')) : 'missing')
    }
    out[asset.id] = sha8(`${asset.title}|${asset.license}|${media.join(',')}|${asset.body}`)
  }
  return out
}

/** 条目引用的资产 id（`assets:` 字段，中英文逗号都认）。 */
export function assetIdsOf(item: Pick<ProdItem, 'fields'>): string[] {
  return (item.fields.assets ?? '')
    .split(/[,，]/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
}

export function promptSourceHash(item: ProdItem, assetHashesById: Record<string, string>): string {
  const ids = [...new Set(assetIdsOf(item))].sort()
  const assetPart = ids.map((id) => `${id}:${assetHashesById[id] ?? 'absent'}`).join(',')
  return sha8(`${encodeItem(item)}|${assetPart}`)
}

export async function staleReport(
  deps: ProdDeps,
  productionId: string,
): Promise<StaleReport> {
  const assets = await assetHashes(deps)
  const items = await listItems(deps, productionId)
  const report: StaleReport = { items: {}, prompts: {}, takes: {}, coverage: {}, sources: {} }

  // 同一篇文档一次调用只读一次：一章 20 镜不能读 20 遍。
  const docs = new Map<string, string | null>()
  for (const item of items) {
    if (item.source === undefined || item.sourceHash === undefined) {
      report.items[item.path] = false
    } else {
      if (!docs.has(item.source)) {
        docs.set(item.source, await deps.repo.readText(join(deps.root, item.source)).catch(() => null))
      }
      const state = resolveSource(
        {
          hash: item.sourceHash,
          ...(item.sourceExcerpt === undefined ? {} : { excerpt: item.sourceExcerpt }),
          ...(item.sourcePara === undefined ? {} : { para: item.sourcePara }),
        },
        docs.get(item.source) ?? null,
      )
      report.sources[item.path] = state
      report.items[item.path] = state.kind !== 'fresh'
    }

    const expected = promptSourceHash(item, assets)
    const promptPath = join(promptsDir(deps, productionId), `${item.path}.md`)
    const promptRaw = await deps.repo.readText(promptPath)
    const takes = await listTakes(deps, productionId, item.path)
    const picked = takes.find((take) => take.picked && take.error === null) ?? null
    let frame: string | undefined
    if (picked !== null) {
      const rel = picked.output.includes('/')
        ? picked.output
        : `${PRODUCTIONS_DIR}/${productionId}/takes/${item.path}/${picked.output}`
      if (!picked.placeholder && (await deps.repo.stat(join(deps.root, rel))) !== null) frame = rel
    }
    report.coverage[item.path] = {
      prompt: promptRaw !== null,
      takes: takes.length,
      picked: picked !== null,
      ...(frame === undefined ? {} : { frame }),
    }
    if (promptRaw === null) {
      report.prompts[item.path] = false
    } else {
      const fm = parseFrontmatter(promptRaw)
      report.prompts[item.path] = fmString(fm, 'sourceHash') !== expected
      const promptHash = sha8(serializeFrontmatter(fm))
      for (const take of takes) report.takes[`${item.path}/${take.take}`] = take.promptHash !== promptHash
    }
  }
  return report
}

/* ---------------------------------- takes --------------------------------- */

export async function listTakes(
  deps: ProdDeps,
  productionId: string,
  itemPath: string,
): Promise<TakeMeta[]> {
  const dir = join(takesDir(deps, productionId), itemPath)
  const entries = await deps.repo.listDir(dir).catch(() => [])
  const out: TakeMeta[] = []
  for (const entry of entries) {
    if (entry.type !== 'file' || !entry.name.endsWith('.json')) continue
    const raw = await deps.repo.readText(join(dir, entry.name))
    if (raw === null) continue
    try {
      const parsed = JSON.parse(raw) as TakeMeta
      if (typeof parsed.take === 'string' && typeof parsed.output === 'string') out.push(parsed)
    } catch {
      // 坏 meta 只让这一条消失，列表照常返回其余。
    }
  }
  return out.sort((a, b) => a.take.localeCompare(b.take))
}

export interface PromptDoc {
  text: string
  sourceHash?: string
}

export async function readPrompt(
  deps: ProdDeps,
  productionId: string,
  itemPath: string,
): Promise<PromptDoc | null> {
  const rel = assertPromptPath(`${PRODUCTIONS_DIR}/${productionId}/prompts/${itemPath}.md`)
  const raw = await deps.repo.readText(join(deps.root, rel))
  if (raw === null) return null
  const fm = parseFrontmatter(raw)
  const sourceHash = fmString(fm, 'sourceHash')
  return { text: fm.body, ...(sourceHash ? { sourceHash } : {}) }
}

/**
 * 渲染单：`spec/stage/sourceHash` + `param.*` + 多行 `ref:`，正文是渲染好的纯文本。
 * `refs` 用数组写，因为同一个键会出现多次。
 */
export async function writePrompt(
  deps: ProdDeps,
  productionId: string,
  itemPath: string,
  input: {
    text: string
    sourceHash: string
    stage: string
    params?: Record<string, string>
    refs?: string[]
  },
): Promise<void> {
  const rel = assertPromptPath(`${PRODUCTIONS_DIR}/${productionId}/prompts/${itemPath}.md`)
  const fm: Frontmatter = emptyFrontmatter(input.text)
  fm.hasHeader = true
  fmSet(fm, 'spec', '1')
  fmSet(fm, 'stage', input.stage)
  fmSet(fm, 'sourceHash', input.sourceHash)
  for (const [key, value] of Object.entries(input.params ?? {})) fmSet(fm, `param.${key}`, value)
  for (const ref of input.refs ?? []) fmSet(fm, 'ref', ref)
  const absolute = join(deps.root, rel)
  await deps.repo.ensureDir(absolute.slice(0, absolute.lastIndexOf('/')))
  await deps.repo.writeText(absolute, serializeFrontmatter(fm))
}

export async function writeTakeMeta(
  deps: ProdDeps,
  productionId: string,
  itemPath: string,
  meta: TakeMeta,
): Promise<void> {
  const rel = assertTakePath(`${PRODUCTIONS_DIR}/${productionId}/takes/${itemPath}/${meta.take}.json`)
  const absolute = join(deps.root, rel)
  await deps.repo.ensureDir(absolute.slice(0, absolute.lastIndexOf('/')))
  await deps.repo.writeText(absolute, `${JSON.stringify(meta, null, 2)}\n`)
}

export { ASSET_TYPES }
