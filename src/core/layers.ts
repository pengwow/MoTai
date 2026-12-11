/**
 * A book's document layers, including the author's own.
 *
 * The four built-in layers are named by the writing protocol (prompt, skills, the
 * analysis pass), so they are fixed. A **custom layer** is any other top-level
 * directory that holds Markdown; its display name and one-line hint live in
 * `<layer>/_layer.json`:
 *
 *     { "title": "研究", "hint": "现实考据与参考记录" }
 *
 * The declaration is optional — a directory with documents and no declaration is
 * still a layer, titled by its directory name — and it is never a document itself.
 * Nothing here touches the disk; `service.ts` does the walking.
 */
import {
  ASSETS_DIR,
  CHAPTERS_DIR,
  DOC_LAYERS,
  PRIVATE_DIR,
  PRODUCTIONS_DIR,
  SETTING_DIR,
  assertDocPathShape,
  type DocLayer,
} from './layout'
import { invalid } from './errors'
import type { LayerView } from './types'

/**
 * Display metadata for one layer, as the panel and the prompt see it. `title` is
 * `null` for a built-in layer: the Client names those in the reader's language.
 */
export type LayerInfo = LayerView

export interface LayerDeclaration {
  title: string
  hint: string
}

/** Metadata file of a custom layer. Not a document: never listed, never edited as Markdown. */
export const LAYER_DECLARATION_FILE = '_layer.json'

/** Lower-case slug, 2–24 characters, so it stays a readable directory name. */
export const LAYER_ID_PATTERN = /^[a-z][a-z0-9-]{1,23}$/

export const LAYER_TITLE_MAX = 24
export const LAYER_HINT_MAX = 120

/** How many custom layers one book (and one skeleton) may have. */
export const MAX_CUSTOM_LAYERS = 4

/**
 * Ids a custom layer may not take: the built-in layers own them.
 *
 * `assets/` and `productions/` are production roots, not layers — they hold `.md`
 * inside subdirectories, so the "top-level directory with Markdown" rule would
 * otherwise pick them up once a production exists.
 */
export const RESERVED_LAYER_IDS: readonly string[] = [
  ...DOC_LAYERS,
  CHAPTERS_DIR,
  SETTING_DIR,
  PRIVATE_DIR,
  ASSETS_DIR,
  PRODUCTIONS_DIR,
]

/**
 * Built-in layer titles and hints, in Chinese: this file feeds the agent's prompt,
 * which is Chinese by protocol. The panel never shows these (built-in tabs are i18n).
 */
export const BUILTIN_LAYER_TITLES: Record<DocLayer, string> = {
  world: '设定',
  cast: '人物',
  plot: '情节',
  state: '状态',
}

export const BUILTIN_LAYER_HINTS: Record<DocLayer, string> = {
  world: '世界规则、文风纪律、真相时间线、线索账本、卷弧',
  cast: '人物索引，一人一卡的人物卡',
  plot: '全书总纲、情节线状态机、每章细纲',
  state: '已确立事实、人物状态、伏笔、钩子、桥段',
}

export function isReservedLayerId(id: string): boolean {
  return RESERVED_LAYER_IDS.includes(id)
}

export function isLayerId(value: string): boolean {
  return LAYER_ID_PATTERN.test(value)
}

/** Validate an author-supplied layer id (the directory name). */
export function assertLayerId(id: string): string {
  if (!isLayerId(id)) throw invalid(`invalid layer id: ${id}`)
  if (isReservedLayerId(id)) throw invalid(`layer id is reserved: ${id}`)
  return id
}

/**
 * Whether a top-level directory name can be a layer id.
 *
 * Looser than `isLayerId`: a directory the author created by hand is a layer too
 * (title = its name), so only the rules that would break paths are enforced here.
 * `isLayerId` is the slug rule the 「新建层」 dialog applies.
 */
export function isLayerDirName(name: string): boolean {
  if (name.length === 0 || name.length > 64) return false
  if (name.trim() !== name) return false
  if (name.startsWith('.') || name.includes('/') || name.includes('\\') || name.includes('\0')) return false
  return !isReservedLayerId(name)
}

export function isLayerDeclarationPath(path: string): boolean {
  const segments = path.split('/')
  return (
    segments.length === 2 &&
    segments[1] === LAYER_DECLARATION_FILE &&
    isLayerDirName(segments[0] ?? '')
  )
}

function clip(text: string, max: number): string {
  const clean = text.trim()
  const chars = [...clean]
  return chars.length > max ? chars.slice(0, max).join('') : clean
}

/**
 * Read `_layer.json`.
 *
 * A broken or unreadable declaration must not make the layer disappear (its files
 * are still there), so any failure falls back to the directory name.
 */
export function parseLayerDeclaration(raw: string | null, fallbackTitle: string): LayerDeclaration {
  const fallback = clip(fallbackTitle, LAYER_TITLE_MAX)
  const clean = (raw ?? '').trim()
  if (clean.length === 0) return { title: fallback, hint: '' }
  let data: unknown
  try {
    data = JSON.parse(clean)
  } catch {
    return { title: fallback, hint: '' }
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { title: fallback, hint: '' }
  const record = data as Record<string, unknown>
  const title = typeof record.title === 'string' ? clip(record.title, LAYER_TITLE_MAX) : ''
  const hint = typeof record.hint === 'string' ? clip(record.hint, LAYER_HINT_MAX) : ''
  return { title: title.length > 0 ? title : fallback, hint }
}

/** Serialise a declaration, normalising what the author typed. */
export function layerDeclarationJson(input: { title: string; hint?: string }): string {
  const title = clip(input.title, LAYER_TITLE_MAX)
  const hint = clip(input.hint ?? '', LAYER_HINT_MAX)
  return `${JSON.stringify({ title, hint }, null, 2)}\n`
}

/**
 * First document of a brand-new layer.
 *
 * A layer with a declaration but no document would be invisible in the panel
 * (the tab lists documents), so creating a layer always seeds one.
 */
export function layerStarterDoc(title: string, hint: string, locale: 'zh' | 'en'): string {
  const cleanTitle = clip(title, LAYER_TITLE_MAX) || 'Layer'
  const cleanHint = clip(hint, LAYER_HINT_MAX)
  if (locale === 'en') {
    return `# ${cleanTitle}

${cleanHint.length > 0 ? `> ${cleanHint}\n\n` : ''}## Purpose

- (what belongs in this layer, and what does not)
`
  }
  return `# ${cleanTitle}

${cleanHint.length > 0 ? `> ${cleanHint}\n\n` : ''}## 用途

- （这一层放什么、不放什么）
`
}

/** Built-in layers first, in protocol order; the author's layers after, alphabetically. */
export function sortLayers(layers: readonly LayerInfo[]): LayerInfo[] {
  const rank = (layer: LayerInfo): number => {
    if (!layer.builtin) return DOC_LAYERS.length
    const index = DOC_LAYERS.indexOf(layer.id as DocLayer)
    return index === -1 ? DOC_LAYERS.length : index
  }
  return [...layers].sort((left, right) => {
    const delta = rank(left) - rank(right)
    return delta !== 0 ? delta : left.id.localeCompare(right.id)
  })
}

/** The directory block of the agent's prompt: one line per layer, chapters last. */
export function describeLayers(layers: readonly LayerInfo[]): string {
  const lines = ['本书按目录分层组织文档（每层一类，先读 README.md 的分工，再按需取用）：']
  for (const layer of sortLayers(layers)) {
    const title = layer.title ?? BUILTIN_LAYER_TITLES[layer.id as DocLayer] ?? layer.id
    const hint = layer.hint || BUILTIN_LAYER_HINTS[layer.id as DocLayer] || ''
    const tail = hint.length > 0 ? `：${hint}` : ''
    const mark = layer.builtin ? '' : '（自定义层）'
    lines.push(`- ${layer.id}/（${title}）${tail}${mark}`)
  }
  lines.push(`- ${CHAPTERS_DIR}/：正文，一章一个文件，文件名前缀是章序号`)
  return lines.join('\n')
}

/**
 * Validate a document path against the book's actual layers.
 *
 * Shape rules come from the layout module; this adds the membership check, so a
 * request for `random/note.md` in a book without a `random` layer is rejected
 * instead of creating a directory nothing can display.
 */
export function assertLayerDocPath(path: string, layerIds: readonly string[]): string {
  const clean = assertDocPathShape(path)
  const id = clean.split('/')[0] ?? ''
  if (!layerIds.includes(id)) throw invalid(`no such layer in this book: ${id}`)
  return clean
}
