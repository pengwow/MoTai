/**
 * Book layout on disk (v0.3 §7.1). The directory tree is the source of truth; the
 * only derived files live under `.motai/` and are safe to delete.
 */
import { join } from 'node:path'
import { invalid, notFound } from './errors'

export const BOOK_META_FILE = 'book.json'
export const CHAPTERS_DIR = 'chapters'
export const SETTING_DIR = 'setting'
export const PRIVATE_DIR = '.motai'
export const LORE_DIR = `${SETTING_DIR}/lore`
/** Per-chapter beats (细纲): same relative path as the chapter, under the setting dir. */
export const BEATS_DIR = `${SETTING_DIR}/beats`

/**
 * On-disk layout generation (v0.3 §7.1 vs v2 layered layout).
 *
 * A book keeps the layout it was created with: `schemaVersion: 2` (or absent for
 * books written before v2 existed) decides which directory tree every reader and
 * writer uses. The chapter tree is identical in both, so only the documents and
 * beats root branch.
 */
export type BookLayout = 1 | 2
export const LAYOUT_V2 = 2

/** v2 layers: truth, people, skeleton, live state, discipline. Prose stays in `chapters/`. */
export const WORLD_DIR = 'world'
export const ARCS_DIR = `${WORLD_DIR}/arcs`
export const CAST_DIR = 'cast'
export const PLOT_DIR = 'plot'
export const PLOT_BEATS_DIR = `${PLOT_DIR}/beats`
export const STATE_DIR = 'state'
export const CRAFT_DIR = 'craft'
/** Navigation page the writing agent reads first. */
export const README_FILE = 'README.md'
/** Shape of one chapter; a seed file, never a chapter itself. */
export const CHAPTER_TEMPLATE_FILE = `${CHAPTERS_DIR}/_template.md`

export const DOC_LAYERS = ['world', 'cast', 'plot', 'state', 'craft'] as const
export type DocLayer = (typeof DOC_LAYERS)[number]

/** Root directory of a v2 layer. */
export const DOC_LAYER_DIR: Record<DocLayer, string> = {
  world: WORLD_DIR,
  cast: CAST_DIR,
  plot: PLOT_DIR,
  state: STATE_DIR,
  craft: CRAFT_DIR,
}

/** Which layout a book meta describes; missing means the pre-v2 tree. */
export function bookLayout(meta: { schemaVersion?: number }): BookLayout {
  return meta.schemaVersion === LAYOUT_V2 ? LAYOUT_V2 : 1
}

/** Beats root for a layout: v1 keeps `setting/beats/`, v2 uses `plot/beats/`. */
export function beatsDir(layout: BookLayout): string {
  return layout === LAYOUT_V2 ? PLOT_BEATS_DIR : BEATS_DIR
}
export const STATS_FILE = `${PRIVATE_DIR}/stats.json`
/**
 * Where the writing agent drops a cover it designed.
 *
 * Derived, deletable, and outside `book.json`: the draft is a source file, the
 * adopted cover is the data URL in the metadata. Keeping them separate means a
 * bad generation never overwrites a cover the writer already has.
 */
export const COVERS_DIR = `${PRIVATE_DIR}/covers`
export const PLUGIN_STATE_FILE = `${PRIVATE_DIR}/state.json`

/**
 * The AI analysis pass (docs/specs/…-layer-analysis-design.md).
 *
 * Everything here is derived and deletable: extract cards are the cache that makes
 * four layers share one reading of the manuscript, and each run is a staging area
 * whose documents only reach `world/`, `cast/`, … after the author applies them.
 */
export const ANALYSIS_DIR = `${PRIVATE_DIR}/analysis`
export const ANALYSIS_EXTRACT_DIR = `${ANALYSIS_DIR}/extract`
export const ANALYSIS_RUNS_DIR = `${ANALYSIS_DIR}/runs`
export const ANALYSIS_MANIFEST_FILE = `${ANALYSIS_DIR}/manifest.json`
export const ANALYSIS_RUN_META = 'run.json'
export const ANALYSIS_PENDING = 'pending.txt'
export const ANALYSIS_REPORT = 'report.md'
export const ANALYSIS_STAGED_DIR = 'files'
export const ANALYSIS_SNAPSHOT_DIR = 'chapters'
export const DEFAULT_VOLUME = 'vol-01'
export const CHAPTER_EXT = '.md'

const ILLEGAL_FILENAME = /[\\/:*?"<>|\u0000-\u001f]/g
const CHAPTER_PATTERN = /^ch-(\d{3,})-(.*)\.md$/i
const PLAIN_CHAPTER = /^(.+)\.md$/i

/** Illegal characters removed, whitespace collapsed, bounded length. */
export function sanitizeTitle(title: string): string {
  const cleaned = title
    .replace(ILLEGAL_FILENAME, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  const bounded = cleaned.slice(0, 60).trim()
  return bounded.length > 0 ? bounded : 'untitled'
}

export function sanitizeVolume(volume: string): string {
  const cleaned = volume.replace(ILLEGAL_FILENAME, '-').replace(/^\.+/, '').trim()
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(cleaned)) {
    throw invalid(`invalid volume id: ${volume}`)
  }
  return cleaned
}

export function chapterFileName(number: number, title: string): string {
  return `ch-${String(number).padStart(4, '0')}-${sanitizeTitle(title)}${CHAPTER_EXT}`
}

export interface ParsedChapterName {
  number: number
  title: string
}

export function parseChapterFileName(name: string): ParsedChapterName | null {
  const numbered = CHAPTER_PATTERN.exec(name)
  if (numbered) {
    const number = Number(numbered[1])
    const title = numbered[2].trim() || `ch-${number}`
    return Number.isFinite(number) ? { number, title } : null
  }
  const plain = PLAIN_CHAPTER.exec(name)
  if (plain) return { number: 0, title: plain[1].trim() || name }
  return null
}

/** Reject `..`, absolute paths, backslashes, and anything escaping the book dir. */
export function assertChapterPath(chapterId: string): string {
  if (!chapterId || chapterId.trim() !== chapterId) {
    throw invalid('chapter id is empty or padded')
  }
  if (chapterId.includes('\0') || chapterId.includes('\\')) {
    throw invalid(`invalid chapter id: ${chapterId}`)
  }
  if (chapterId.startsWith('/') || chapterId.includes('..')) {
    throw invalid(`invalid chapter id: ${chapterId}`)
  }
  if (!chapterId.toLowerCase().endsWith(CHAPTER_EXT)) {
    throw invalid(`chapter id must end with ${CHAPTER_EXT}: ${chapterId}`)
  }
  const segments = chapterId.split('/').filter((part) => part.length > 0)
  if (segments.length === 0 || segments.some((part) => part === '.' || part === '..')) {
    throw invalid(`invalid chapter id: ${chapterId}`)
  }
  if (segments[0] !== CHAPTERS_DIR) {
    throw notFound(`chapter outside ${CHAPTERS_DIR}/: ${chapterId}`)
  }
  return segments.join('/')
}

const LORE_PATTERN = /\.md$/i

/**
 * Validate a lore path: always `setting/lore/<group?>/<name>.md`, never escaping
 * the book directory. Groups are directory names; the file name is the entry name.
 */
export function assertLorePath(path: string): string {
  if (!path || path.trim() !== path) throw invalid('lore path is empty or padded')
  if (path.includes('\0') || path.includes('\\') || path.startsWith('/') || path.includes('..')) {
    throw invalid(`invalid lore path: ${path}`)
  }
  if (!LORE_PATTERN.test(path)) throw invalid(`lore path must end with .md: ${path}`)
  const segments = path.split('/').filter((part) => part.length > 0)
  if (segments.some((part) => part === '.' || part === '..')) {
    throw invalid(`invalid lore path: ${path}`)
  }
  if (segments.length < 3 || segments[0] !== SETTING_DIR || segments[1] !== 'lore') {
    throw notFound(`lore path outside ${LORE_DIR}/: ${path}`)
  }
  return segments.join('/')
}

/** `setting/lore/人物/江烬.md` → group `人物`, name `江烬`. */
export function splitLorePath(path: string): { group: string; name: string } {
  const segments = assertLorePath(path).split('/')
  const file = segments[segments.length - 1] ?? ''
  const name = file.replace(LORE_PATTERN, '')
  const group = segments.slice(2, -1).join('/')
  return { group, name }
}

export function lorePath(group: string, name: string): string {
  const cleanedName = sanitizeTitle(name)
  const cleanGroup = group.trim().length > 0 ? sanitizeTitle(group) : ''
  return cleanGroup.length > 0
    ? `${LORE_DIR}/${cleanGroup}/${cleanedName}${CHAPTER_EXT}`
    : `${LORE_DIR}/${cleanedName}${CHAPTER_EXT}`
}

/**
 * `chapters/vol-01/ch-0001-开端.md` → `<beats>/vol-01/ch-0001-开端.md`.
 *
 * Beats live beside the chapter they describe, mirrored by path: the mapping is
 * obvious on disk and structural changes only have to move the mirror.
 */
export function beatsPath(chapterId: string, layout: BookLayout = 1): string {
  const rel = assertChapterPath(chapterId)
  return `${beatsDir(layout)}/${rel.slice(CHAPTERS_DIR.length + 1)}`
}

/**
 * Validate a v2 document path: `<layer>/<...>.md`, inside the book, never a
 * chapter and never a beats file (both have their own writers).
 */
export function assertDocPath(path: string): string {
  if (!path || path.trim() !== path) throw invalid('doc path is empty or padded')
  if (path.includes('\0') || path.includes('\\') || path.startsWith('/') || path.includes('..')) {
    throw invalid(`invalid doc path: ${path}`)
  }
  if (!LORE_PATTERN.test(path)) throw invalid(`doc path must end with .md: ${path}`)
  const segments = path.split('/').filter((part) => part.length > 0)
  if (segments.length < 2 || segments.some((part) => part === '.' || part === '..')) {
    throw invalid(`invalid doc path: ${path}`)
  }
  const layer = segments[0] as DocLayer
  if (!DOC_LAYERS.includes(layer)) throw notFound(`doc path outside the v2 layers: ${path}`)
  if (layer === 'plot' && segments[1] === 'beats') {
    throw invalid(`beats are not a document: ${path}`)
  }
  return segments.join('/')
}

/** Layer a validated doc path belongs to. */
export function docLayerOf(path: string): DocLayer {
  return assertDocPath(path).split('/')[0] as DocLayer
}

export function joinUnder(root: string, relativePath: string): string {
  return join(root, relativePath)
}

export function chapterNumberOrThrow(id: string): number {
  const parsed = parseChapterFileName(id.split('/').pop() ?? '')
  if (!parsed) throw invalid(`chapter file name is not a chapter: ${id}`)
  return parsed.number
}

export function bookIdPattern(value: string): boolean {
  return /^b_[a-z0-9]{6,}$/.test(value)
}

/**
 * Whether a directory name can be used as a book id.
 *
 * New books always get a generated `b_…` id, but a book the writer moved into the
 * library keeps its own folder name, and adopting it back into the shelf must not
 * depend on that name looking generated. Everything path-related therefore checks
 * "one safe segment" instead — never a leading dot, never a separator.
 */
export function isBookDirName(value: string): boolean {
  if (value.length === 0 || value.length > 120) return false
  if (value.startsWith('.')) return false
  return !value.includes('/') && !value.includes('\\')
}

export function newBookId(now: number = Date.now()): string {
  const rand = Math.random().toString(36).slice(2, 8)
  return `b_${now.toString(36)}${rand}`
}

/** Client-facing title for a volume directory: `vol-01` → `01`, else the raw id. */
export function volumeDisplayNumber(volumeId: string): string {
  const match = /^vol-(\S+)$/.exec(volumeId)
  return match ? match[1] : volumeId
}
