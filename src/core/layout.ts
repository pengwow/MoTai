/**
 * Book layout on disk (v0.3 §7.1). The directory tree is the source of truth; the
 * only derived files live under `.motai/` and are safe to delete.
 */
import { join } from 'node:path'
import { CHAPTER_EXT, ILLEGAL_FILENAME, sanitizeTitle } from './chapter-file'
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
/** Navigation page the writing agent reads first. */
export const README_FILE = 'README.md'
/** Shape of one chapter; a seed file, never a chapter itself. */
export const CHAPTER_TEMPLATE_FILE = `${CHAPTERS_DIR}/_template.md`

/**
 * 制作内容的两个增量根目录（设计稿 §3.1）。
 *
 * `assets/` 是作品级资产库（跨形态复用），`productions/` 是一条形态一个制作工程。
 * 两者都不是「层」：`layers.ts` 把它们排除在自定义层之外。
 */
export const ASSETS_DIR = 'assets'
export const ASSETS_MEDIA_DIR = `${ASSETS_DIR}/media`
export const PRODUCTIONS_DIR = 'productions'
export const PRODUCTION_META_FILE = 'production.json'

/** 资产卡与执行器产物允许的媒体扩展名。 */
export const MEDIA_EXTENSIONS: readonly string[] = [
  'png',
  'jpg',
  'jpeg',
  'webp',
  'gif',
  'svg',
  'mp4',
  'mov',
  'm4a',
  'mp3',
  'wav',
]

/**
 * 新建/导入书时写入的 `.gitignore`。
 *
 * 成片按扩展名排除：当前每轮 Agent 结束都会 `git add -A` 提交一次，一段 1080p
 * 片段几 MB，几轮就是几个 G，而且不可逆。同目录的 `tk-*.json` 是审计记录，必须跟着版本。
 */
export const BOOK_GITIGNORE = [
  '.motai/',
  '*.tmp',
  '.DS_Store',
  '',
  '# 成片不进版本，只留同目录的 tk-*.json',
  'productions/*/takes/**/*.mp4',
  'productions/*/takes/**/*.mov',
  'productions/*/takes/**/*.m4a',
  'productions/*/takes/**/*.mp3',
  'productions/*/takes/**/*.wav',
  'productions/*/takes/**/*.png',
  'productions/*/takes/**/*.jpg',
  '',
].join('\n')

export const DOC_LAYERS = ['world', 'cast', 'plot', 'state'] as const
export type DocLayer = (typeof DOC_LAYERS)[number]

/** Root directory of a v2 layer. */
export const DOC_LAYER_DIR: Record<DocLayer, string> = {
  world: WORLD_DIR,
  cast: CAST_DIR,
  plot: PLOT_DIR,
  state: STATE_DIR,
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
/** The opening brief the wizard wrote; read by the `motai-start` skill. */
export const GUIDE_FILE = `${PRIVATE_DIR}/guide.json`
export const PLUGIN_STATE_FILE = `${PRIVATE_DIR}/state.json`

/**
 * The AI analysis pass lives in `core/analysis.ts` because the Client renders its
 * paths too, and this module pulls `node:path` in. Re-exported here so the Host and
 * the service keep one import site for everything under the book directory.
 */
export {
  ANALYSIS_DIR,
  ANALYSIS_EXTRACT_DIR,
  ANALYSIS_MANIFEST_FILE,
  ANALYSIS_PENDING,
  ANALYSIS_REPORT,
  ANALYSIS_RUNS_DIR,
  ANALYSIS_RUN_META,
  ANALYSIS_SNAPSHOT_DIR,
  ANALYSIS_STAGED_DIR,
} from './analysis'
export const DEFAULT_VOLUME = 'vol-01'

/**
 * Chapter naming lives in `chapter-file.ts` (no `node:path`), because the Client
 * needs it too: the rail resolves `[ch-0007]` citations against the chapter tree.
 */
export {
  CHAPTER_EXT,
  chapterFileName,
  chapterNumberOf,
  chapterNumberOrThrow,
  parseChapterFileName,
  sanitizeTitle,
  type ParsedChapterName,
} from './chapter-file'

export function sanitizeVolume(volume: string): string {
  const cleaned = volume.replace(ILLEGAL_FILENAME, '-').replace(/^\.+/, '').trim()
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(cleaned)) {
    throw invalid(`invalid volume id: ${volume}`)
  }
  return cleaned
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
 * Split a book-relative path into segments, rejecting anything that could escape
 * the book directory. Shared by the production validators below.
 */
function relativeSegments(path: string, what: string): string[] {
  if (!path || path.trim() !== path) throw invalid(`${what} is empty or padded`)
  if (path.includes('\0') || path.includes('\\') || path.startsWith('/') || path.includes('..')) {
    throw invalid(`invalid ${what}: ${path}`)
  }
  const segments = path.split('/').filter((part) => part.length > 0)
  if (segments.length === 0) throw invalid(`invalid ${what}: ${path}`)
  for (const part of segments) {
    if (part === '.' || part === '..') throw invalid(`invalid ${what}: ${path}`)
    if (part.startsWith('.')) throw invalid(`invalid ${what}: ${path}`)
    if (part.toLowerCase() === '_layer.json') throw invalid(`invalid ${what}: ${path}`)
  }
  return segments
}

/** 制作工程 id：小写字母开头，2–24 字，可带连字符与下划线（默认 `p_xxxxxxxx`）。 */
export function assertProductionId(id: string): string {
  if (!/^[a-z][a-z0-9_-]{1,23}$/.test(id)) throw invalid(`invalid production id: ${id}`)
  return id
}

function productionSubpath(path: string, sub: 'items' | 'prompts' | 'takes', what: string): string[] {
  const segments = relativeSegments(path, what)
  if (segments.length < 4 || segments[0] !== PRODUCTIONS_DIR || segments[2] !== sub) {
    throw notFound(`${what} outside ${PRODUCTIONS_DIR}/<id>/${sub}/: ${path}`)
  }
  assertProductionId(segments[1] ?? '')
  return segments
}

/**
 * 场目录相对 `items/` 的段：`sc-02` 或 `ep-01/sc-02`。
 *
 * 空串是条目根，删它会清空整个工程的条目，所以在这里就拒掉——删除入口只能
 * 指向一个真的"场"。
 */
export function assertSceneDir(dir: string): string {
  const clean = dir.trim()
  if (clean.length === 0) throw invalid('refusing to delete the items root')
  const segments = relativeSegments(clean, 'scene dir')
  if (segments.length > 3) throw invalid(`scene dir is too deep: ${dir}`)
  return segments.join('/')
}

/** `productions/<id>/items/<...>.md` */
export function assertItemPath(path: string): string {
  const segments = productionSubpath(path, 'items', 'item path')
  if (!LORE_PATTERN.test(path)) throw invalid(`item path must end with .md: ${path}`)
  return segments.join('/')
}

/** `productions/<id>/prompts/<...>.md` */
export function assertPromptPath(path: string): string {
  const segments = productionSubpath(path, 'prompts', 'prompt path')
  if (!LORE_PATTERN.test(path)) throw invalid(`prompt path must end with .md: ${path}`)
  return segments.join('/')
}

/** `productions/<id>/takes/<...>/tk-01.mp4` 或同名 `.json`。 */
export function assertTakePath(path: string): string {
  const segments = productionSubpath(path, 'takes', 'take path')
  if (segments.length < 5) throw invalid(`take path is too shallow: ${path}`)
  const file = segments[segments.length - 1] ?? ''
  const ext = file.includes('.') ? file.slice(file.lastIndexOf('.') + 1).toLowerCase() : ''
  if (ext !== 'json' && !MEDIA_EXTENSIONS.includes(ext)) {
    throw invalid(`take path has an unsupported extension: ${path}`)
  }
  if (!/^tk-[a-z0-9-]+\./i.test(file)) throw invalid(`take file must be named tk-*: ${path}`)
  return segments.join('/')
}

/** `assets/<type>/<id>.md` */
export function assertAssetPath(path: string): string {
  const segments = relativeSegments(path, 'asset path')
  if (segments.length < 3 || segments[0] !== ASSETS_DIR || segments[1] === 'media') {
    throw notFound(`asset path outside ${ASSETS_DIR}/<type>/: ${path}`)
  }
  if (!LORE_PATTERN.test(path)) throw invalid(`asset path must end with .md: ${path}`)
  return segments.join('/')
}

/**
 * 制作条目的出处：书目录里的一篇 Markdown。
 *
 * 章节、剧本、自定义层文档都算，所以这里**不**检查"是不是章节"；只保证它是书内
 * 相对路径、`.md` 结尾，且不在 `productions/` 里（避免条目引用自己的产物）。
 */
export function assertSourcePath(path: string): string {
  const segments = relativeSegments(path, 'source path')
  const file = segments[segments.length - 1] ?? ''
  if (!file.toLowerCase().endsWith('.md')) {
    throw invalid(`source path must be a .md document: ${path}`)
  }
  if (segments[0] === PRODUCTIONS_DIR) {
    throw invalid(`source path cannot be inside ${PRODUCTIONS_DIR}/: ${path}`)
  }
  return segments.join('/')
}

/** `assets/media/<file>.<ext>`，扩展名走白名单。 */
export function assertMediaPath(path: string): string {
  const segments = relativeSegments(path, 'media path')
  if (segments.length < 3 || segments[0] !== ASSETS_DIR || segments[1] !== 'media') {
    throw notFound(`media path outside ${ASSETS_MEDIA_DIR}/: ${path}`)
  }
  const file = segments[segments.length - 1] ?? ''
  const ext = file.includes('.') ? file.slice(file.lastIndexOf('.') + 1).toLowerCase() : ''
  if (!MEDIA_EXTENSIONS.includes(ext)) throw invalid(`unsupported media extension: ${path}`)
  return segments.join('/')
}

/**
 * Shape of a v2 document path: `<layer>/<...>.md`, inside the book, never a chapter
 * and never a beats file (both have their own writers).
 *
 * This half knows nothing about which layers a book has; `layers.ts` adds that
 * membership check against the book's own layer list.
 */
export function assertDocPathShape(path: string): string {
  if (!path || path.trim() !== path) throw invalid('doc path is empty or padded')
  if (path.includes('\0') || path.includes('\\') || path.startsWith('/') || path.includes('..')) {
    throw invalid(`invalid doc path: ${path}`)
  }
  if (!LORE_PATTERN.test(path)) throw invalid(`doc path must end with .md: ${path}`)
  const segments = path.split('/').filter((part) => part.length > 0)
  if (segments.length < 2 || segments.some((part) => part === '.' || part === '..')) {
    throw invalid(`invalid doc path: ${path}`)
  }
  if (segments[0] === 'plot' && segments[1] === 'beats') {
    throw invalid(`beats are not a document: ${path}`)
  }
  return segments.join('/')
}

/**
 * Validate a document path in one of the four built-in layers.
 *
 * The skeleton's seed table and the analysis pass are written against these layers,
 * so they keep this stricter entry point; author-facing paths go through
 * `assertLayerDocPath` instead.
 */
export function assertDocPath(path: string): string {
  const clean = assertDocPathShape(path)
  const layer = clean.split('/')[0] as DocLayer
  if (!DOC_LAYERS.includes(layer)) throw notFound(`doc path outside the v2 layers: ${path}`)
  return clean
}

/** Layer a validated doc path belongs to. */
export function docLayerOf(path: string): DocLayer {
  return assertDocPath(path).split('/')[0] as DocLayer
}

export function joinUnder(root: string, relativePath: string): string {
  return join(root, relativePath)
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
