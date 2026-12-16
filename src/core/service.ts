/**
 * The one write entry point for the book library (v0.3 §8.1).
 *
 * Files under the library root are the source of truth. Everything in `.motai/`
 * (chapter word counts, statuses, and the plugin's last-book pointer) is derived
 * and safe to delete.
 */
import { createHash } from 'node:crypto'
import { basename, dirname, extname, join, sep } from 'node:path'
import type {
  AnalysisApplyResult,
  AnalysisChapterRef,
  AnalysisCoverageView,
  AnalysisDepth,
  AnalysisExtractRef,
  AnalysisLayer,
  AnalysisManifest,
  AnalysisPhase,
  AnalysisRunMeta,
  AnalysisRunState,
  AnalysisStagedContent,
  AnalysisStagedFile,
  AnalysisStartInput,
  AnalysisStatus,
  BeatsContent,
  BeatsOverview,
  BeatsOverviewRow,
  BookListEntry,
  BookSerialStatus,
  LoreImportFormat,
  LoreImportResult,
  ExportFormat,
  ExportResult,
  ExportScope,
  MotaiSettings,
  MotaiModelSelection,
  LoreContent,
  LoreEntry,
  LoreLevel,
  ImportResult,
  BookMeta,
  BookCover,
  BrokenBook,
  BookTree,
  AssetCard,
  ProdItem,
  ProductionMeta,
  TakeMeta,
  BookDocContent,
  BookDocRef,
  BookDocSlot,
  BookDocsView,
  BookGuide,
  ChapterContent,
  ChapterNode,
  ChapterStatus,
  CoverDraft,
  ImageModelSettings,
  DocGenAction,
  DocGenApplied,
  DocGenLatest,
  DocGenStatus,
  MotaiState,
  PublishChapterRecord,
  PublishDoc,
  PublishLedgerItem,
  PublishPack,
  PublishPackFile,
  PublishQueueItem,
  PublishState,
  PublishView,
  RecentChapter,
  SaveChapterResult,
  ShelfActivity,
  ShelfModuleId,
  ShelfModules,
  ShelfTriage,
  WordLedger,
  SkeletonDocContent,
  SkeletonDocRef,
  SkeletonExtractMode,
  SkeletonExtractView,
  SkeletonView,
  VolumeNode,
} from './types'
import {
  CHAPTER_MAX_BYTES,
  IMPORT_MAX_CHAPTERS,
  PUBLISH_PACK_MAX_BYTES,
  PUBLISH_PACK_MAX_CHAPTERS,
} from './types'
import { MotaiError, conflict, invalid, limitExceeded, notFound } from './errors'
import { normalizeImageModelSettings } from './image-model'
import {
  BOOK_SUMMARY_MAX,
  COVER_UPLOAD_MAX_BYTES,
  PLANNED_CHAPTERS_MAX,
  invalidBookTitleChars,
} from './book-input'
import {
  PUBLISH_FILE,
  applyPublishPlan,
  applyPublishTransition,
  defaultPublishDoc,
  flagsOf,
  hashPublishText,
  normalizePlatformBook,
  normalizePlan,
  normalizePublishDoc,
  normalizeRules,
  publishBuffer,
  publishText,
  pushPublishLog,
  readinessOf,
} from './publish'
import { countWords } from './words'
import { addWords, normalizeLedger, summarizeWriting } from './ledger'
import { decodeManuscript, splitManuscript, importPattern, titleFromFileName } from './import'
import * as production from './production'
import { buildEpub, type EpubChapter, type EpubImage } from './epub'
import {
  DOC_SLOTS,
  DOC_SLOT_ORDER,
  SKELETON_DIRS,
  docRefForSlot,
  isDocSlot,
  nextDocPath,
  slotOfPath,
  tierOfContent,
  titleFromContent,
} from './docs'
import {
  BUILTIN_SKELETON_PATHS,
  SKELETON_TITLE_TOKEN,
  bookSkeleton,
  firstChapterTitle,
  newDocSkeleton,
  seedDocContent,
  type NewDocLayer,
  type SkeletonFile,
  type SkeletonLocale,
} from './templates'
import {
  DOCGEN_DIR,
  DOCGEN_INSTRUCTION_MAX,
  DOCGEN_MAX_BYTES,
  DOCGEN_STALL_MS,
  assertRequestId,
  composeDraft,
  contentHash,
  draftPath,
  isExpired,
  newRequestId,
  parseDraftMeta,
  unwrapFence,
  type DocGenMeta,
} from './docgen'
import {
  LAYER_DECLARATION_FILE,
  MAX_CUSTOM_LAYERS,
  assertLayerDocPath,
  assertLayerId,
  isLayerDeclarationPath,
  isLayerDirName,
  layerDeclarationJson,
  layerStarterDoc,
  parseLayerDeclaration,
  type LayerInfo,
} from './layers'
import {
  SKELETON_CONTRACT_PATHS,
  SKELETON_MAX_BYTES,
  SKELETON_OPTIONAL_PATHS,
  assertSkeletonPath,
  extractSkeletonDoc,
  fillSkeletonTitle,
  nextSkeletonPath,
  skeletonLayerOf,
  skeletonTier,
  sortSkeletonPaths,
} from './skeleton'
import {
  DOC_LAYERS,
  CHAPTER_TEMPLATE_FILE,
  type BookLayout,
  type DocLayer,
  ANALYSIS_DIR,
  ANALYSIS_EXTRACT_DIR,
  ANALYSIS_MANIFEST_FILE,
  ANALYSIS_PENDING,
  ANALYSIS_REPORT,
  ANALYSIS_RUNS_DIR,
  ANALYSIS_RUN_META,
  ANALYSIS_SNAPSHOT_DIR,
  ANALYSIS_STAGED_DIR,
  BOOK_META_FILE,
  BOOK_GITIGNORE,
  CHAPTERS_DIR,
  LAYOUT_V2,
  LORE_DIR,
  DEFAULT_VOLUME,
  PRIVATE_DIR,
  COVERS_DIR,
  GUIDE_FILE,
  README_FILE,
  SETTING_DIR,
  STATS_FILE,
  assertChapterPath,
  assertDocPath,
  assertLorePath,
  beatsDir,
  beatsPath,
  bookLayout,
  chapterFileName,
  lorePath,
  bookIdPattern,
  isBookDirName,
  newBookId,
  parseChapterFileName,
  sanitizeTitle,
  sanitizeVolume,
  splitLorePath,
  volumeDisplayNumber,
} from './layout'
import type { BookRepo } from './repo'
import { normalizeGuide } from './guide'
import {
  DEFAULT_LORE_LEVEL,
  parseLoreDocument,
  serializeLoreDocument,
  summarizeLoreBody,
} from './lore'
import { parseLoreImport } from './lore-import'
import {
  ANALYSIS_LAYERS,
  analysisExtractRelPath,
  analysisRunRelPath,
  analysisSnapshotRelPath,
  analysisStagedRelPath,
  coverageOf,
  isAnalysisLayer,
  scopeBatch,
  spliceAutoRegion,
} from './analysis'

/**
 * A book keeps three conversations: the one that writes, the one that reads it back,
 * and the one that fills documents. They are separate so a long read-back or a document
 * generation never queues behind the author's next chapter.
 */
export type SessionSlot = 'write' | 'analysis' | 'docgen'

export interface PluginState {
  lastBookId: string | null
  /** bookId → the Session that writes in that book (v0.3 §9.3 `bookSessions`). */
  sessions: Record<string, string>
  /**
   * bookId → the Session that reads the manuscript for the analysis pass.
   *
   * Kept apart from `sessions` on purpose: an analysis run can take a long time,
   * and the writing conversation must stay usable while it does.
   */
  analysisSessions?: Record<string, string>
  /** bookId → the Session that writes document drafts for the AI 生成 pane. */
  docgenSessions?: Record<string, string>
  /** Library-wide preferences; absent in state files written before M4. */
  settings?: MotaiSettings
  /**
   * The image model behind AI covers; absent until first configured.
   *
   * The API key is deliberately not here: a library is user data that may be
   * synced or committed, so the key lives in the DSH credential store instead.
   */
  imageModel?: ImageModelSettings
  /**
   * Daily word ledger: `YYYY-MM-DD` (local) → net words written that day. Optional:
   * libraries from before the ledger simply lack it and read as an empty history.
   */
  daily?: WordLedger
}

/** Local calendar day, `YYYY-MM-DD`. Local, not UTC: "today" must match the wall clock. */
function localDay(date: Date): string {
  const month = `${date.getMonth() + 1}`.padStart(2, '0')
  const day = `${date.getDate()}`.padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

/** The last seven local days, oldest first — the shelf's small bar chart. */
function lastSevenDays(): string[] {
  const today = new Date()
  const days: string[] = []
  for (let offset = 6; offset >= 0; offset -= 1) {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - offset)
    days.push(localDay(date))
  }
  return days
}

/** Persisted by the Host under `<libraryRoot>/.motai/state.json`. */
export interface StatePort {
  read(): Promise<PluginState>
  write(state: PluginState): Promise<void>
}

interface StatsEntry {
  words: number
  mtimeMs: number
  status: ChapterStatus
}

interface Stats {
  chapters: Record<string, StatsEntry>
}

interface ScannedChapter {
  id: string
  volumeId: string
  number: number
  title: string
}

/** Setting documents the agent may read and append to (v0.3 §12.2 `motai_context`). */
export type StateDocName = 'outline' | 'progress' | 'characterStates' | 'style'

/** `setting/<file>` mapping; the file names are part of the on-disk contract. */
export const STATE_DOC_FILES: Record<StateDocName, string> = {
  outline: 'outline.md',
  progress: 'progress.md',
  characterStates: 'character-states.md',
  style: 'style.md',
}

/**
 * The v1 document names, mapped onto the v2 slot that carries the same job.
 *
 * `progress` has no v2 twin (the live state is split five ways), so it lands on the
 * facts file, which is the one the next chapter actually depends on.
 */
const CONTEXT_DOC_ALIASES: Record<string, BookDocSlot> = {
  outline: 'plot.outline',
  progress: 'state.facts',
  characterStates: 'state.cast',
  style: 'world.style',
}

/** Upper bound for one chapter's beats: a plan, not a draft. */
export const BEATS_MAX_BYTES = 32 * 1024

/** Upper bound for one lore entry body. */
export const LORE_MAX_BYTES = 128 * 1024

/** Appending past this keeps one setting document readable by an agent. */
export const STATE_DOC_MAX_BYTES = 256 * 1024

export interface StateDocContent {
  doc: StateDocName
  /** Path relative to the book directory, e.g. `setting/outline.md`. */
  path: string
  content: string
  words: number
}

const SHELF_MODULE_IDS: ShelfModuleId[] = [
  'today',
  'streak',
  'triage',
  'hero',
  'activity',
  'recent',
  'week',
  'status',
  'progress',
]

/**
 * Missing keys mean "shown": a library from before this setting existed opens with
 * every block it always had. Only an explicit `false` hides something.
 */
export function normalizeShelfModules(raw: unknown): ShelfModules {
  const input = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const out = {} as ShelfModules
  for (const id of SHELF_MODULE_IDS) {
    out[id] = typeof input[id] === 'boolean' ? (input[id] as boolean) : true
  }
  return out
}

/** Goals are the author's own numbers; 0 means "no goal" and is the default. */
const GOAL_MAX = 1_000_000

export const DEFAULT_SETTINGS: MotaiSettings = {
  autosaveMs: 800,
  contextBudgetBytes: 32 * 1024,
  defaultExportFormat: 'md',
  snapshotPerTurn: true,
  defaultModel: null,
  // We do not put a word target on a writer who never asked for one.
  dailyGoal: 0,
  weeklyGoal: 0,
  shelfModules: normalizeShelfModules(undefined),
}

const AUTOSAVE_RANGE = [200, 5000] as const
const BUDGET_RANGE = [4 * 1024, 64 * 1024] as const

/** Provider/model ids are routing keys, not display text: keep them opaque and bounded. */
export const MODEL_ID_MAX_CHARS = 120

/**
 * Accept only a complete, well-formed selection.
 *
 * A half-written model (no provider, or no model id) is worse than none: it would
 * be sent to the Host and rejected at call time, far from where it was written.
 */
export function normalizeModelSelection(raw: unknown): MotaiModelSelection | null {
  if (!raw || typeof raw !== 'object') return null
  const input = raw as Record<string, unknown>
  const provider = typeof input.provider === 'string' ? input.provider.trim() : ''
  const model = typeof input.model === 'string' ? input.model.trim() : ''
  if (provider.length === 0 || model.length === 0) return null
  if (provider.length > MODEL_ID_MAX_CHARS || model.length > MODEL_ID_MAX_CHARS) return null
  const effort = typeof input.reasoningEffort === 'string' ? input.reasoningEffort.trim() : ''
  return {
    provider,
    model,
    ...(effort.length > 0 ? { reasoningEffort: effort.slice(0, MODEL_ID_MAX_CHARS) } : {}),
  }
}

/** Two selections are the same when every field that changes a request matches. */
export function sameModelSelection(
  a: MotaiModelSelection | null,
  b: MotaiModelSelection | null,
): boolean {
  if (a === null || b === null) return a === b
  return a.provider === b.provider && a.model === b.model
    && (a.reasoningEffort ?? '') === (b.reasoningEffort ?? '')
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const parsed = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(parsed)) return fallback
  return Math.min(max, Math.max(min, Math.round(parsed)))
}

/** Unknown or out-of-range values fall back to the default rather than error out. */
export function normalizeSettings(raw: unknown): MotaiSettings {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Partial<MotaiSettings>
  return {
    autosaveMs: clampInt(input.autosaveMs, AUTOSAVE_RANGE[0], AUTOSAVE_RANGE[1], DEFAULT_SETTINGS.autosaveMs),
    contextBudgetBytes: clampInt(
      input.contextBudgetBytes,
      BUDGET_RANGE[0],
      BUDGET_RANGE[1],
      DEFAULT_SETTINGS.contextBudgetBytes,
    ),
    defaultExportFormat: input.defaultExportFormat === 'txt' ? 'txt' : 'md',
    snapshotPerTurn:
      typeof input.snapshotPerTurn === 'boolean'
        ? input.snapshotPerTurn
        : DEFAULT_SETTINGS.snapshotPerTurn,
    defaultModel: normalizeModelSelection(input.defaultModel),
    dailyGoal: clampInt(input.dailyGoal, 0, GOAL_MAX, DEFAULT_SETTINGS.dailyGoal),
    weeklyGoal: clampInt(input.weeklyGoal, 0, GOAL_MAX, DEFAULT_SETTINGS.weeklyGoal),
    shelfModules: normalizeShelfModules(input.shelfModules),
  }
}

const STATE_SCHEMA = 'motai/1'
const COVER_COLORS = ['#3b5b8c', '#7a5a8f', '#2f6f63', '#8c5a3b', '#4d5f8a', '#7a6a3b']

/** Tags are a shelf label, not a taxonomy: a few short ones or none. */
export const TAG_MAX_COUNT = 8
export const TAG_MAX_CHARS = 24
/** Covers ride inside `book.json`; keep one book's metadata small. */
export const COVER_MAX_CHARS = 220_000
const COVER_PREFIXES = ['data:image/svg+xml', 'data:image/jpeg', 'data:image/png', 'data:image/webp']
/** Source files the agent may leave; anything else in the folder is ignored. */
const MIME_BY_EXT: Record<string, string> = {
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
}

function coverKindOf(name: string): 'svg' | 'image' | null {
  const mime = MIME_BY_EXT[extname(name).toLowerCase()]
  if (!mime) return null
  return mime === 'image/svg+xml' ? 'svg' : 'image'
}

/** Trim, drop blanks, de-duplicate, cap. Order is the writer's. */
export function normalizeTags(input: unknown): string[] {
  if (!Array.isArray(input)) return []
  const seen = new Set<string>()
  const tags: string[] = []
  for (const raw of input) {
    if (typeof raw !== 'string') continue
    const tag = raw.trim().replace(/\s+/g, ' ').slice(0, TAG_MAX_CHARS)
    if (tag.length === 0) continue
    const key = tag.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    tags.push(tag)
    if (tags.length >= TAG_MAX_COUNT) break
  }
  return tags
}

/**
 * Book-card metadata: serial state (badge on the cover) and the author's own
 * chapter plan (denominator of the progress bar, never a default goal).
 */
function normalizeSerialStatus(raw: unknown): BookSerialStatus {
  return raw === 'completed' || raw === 'paused' ? raw : 'serial'
}

/** Read side never throws: a damaged value simply means "no plan yet". */
function normalizePlannedChapters(raw: unknown): number | undefined {
  const value =
    typeof raw === 'number'
      ? raw
      : typeof raw === 'string' && raw.trim() !== ''
        ? Number(raw)
        : Number.NaN
  if (!Number.isFinite(value)) return undefined
  const rounded = Math.round(value)
  return rounded >= 1 ? Math.min(rounded, PLANNED_CHAPTERS_MAX) : undefined
}

/** Write side: undefined keeps, null/0 clears, anything else must be a sane positive integer. */
function parsePlannedChapters(raw: unknown): number | undefined {
  if (raw === null || raw === undefined) return undefined
  const value =
    typeof raw === 'number'
      ? raw
      : typeof raw === 'string' && raw.trim() !== ''
        ? Number(raw)
        : Number.NaN
  if (!Number.isFinite(value)) throw invalid('plannedChapters must be a number or null')
  const rounded = Math.round(value)
  if (rounded <= 0) return undefined
  if (rounded > PLANNED_CHAPTERS_MAX) {
    throw invalid(`plannedChapters cannot exceed ${PLANNED_CHAPTERS_MAX}`)
  }
  return rounded
}

function parseSerialStatus(raw: unknown): BookSerialStatus {
  if (raw === 'serial' || raw === 'completed' || raw === 'paused') return raw
  throw invalid('serialStatus must be serial, completed or paused')
}

/** The same whitelist the new-book form uses; the API is not a second front door. */
function assertBookTitle(title: string): void {
  const bad = invalidBookTitleChars(title)
  if (bad.length > 0) {
    throw invalid(`title contains unsupported characters: ${bad.slice(0, 6).join(' ')}`)
  }
}

/** `undefined` keeps the current cover; `null` removes it. */
/**
 * Same shape as `normalizeCover`, but never throws.
 *
 * `readMeta` sits inside a `try` whose `catch` reports "no such book", so a single
 * hand-edited cover field (or one written by an older version) must not make a book
 * disappear from the shelf. Bad input reads as "this book has no artwork".
 */
function readCoverField(input: unknown): BookCover | undefined {
  if (!input || typeof input !== 'object') return undefined
  const record = input as Record<string, unknown>
  const url = typeof record.url === 'string' ? record.url.trim() : ''
  if (url.length === 0 || url.length > COVER_MAX_CHARS) return undefined
  if (!COVER_PREFIXES.some((prefix) => url.startsWith(prefix))) return undefined
  return { kind: record.kind === 'image' ? 'image' : 'svg', url }
}

export function normalizeCover(input: unknown): BookCover | null | undefined {
  if (input === undefined) return undefined
  if (input === null) return null
  if (typeof input !== 'object') throw invalid('cover must be an object or null')
  const record = input as Record<string, unknown>
  const url = typeof record.url === 'string' ? record.url.trim() : ''
  const kind = record.kind === 'image' ? 'image' : 'svg'
  if (url.length === 0) return null
  if (url.length > COVER_MAX_CHARS) throw invalid('cover is too large')
  if (!COVER_PREFIXES.some((prefix) => url.startsWith(prefix))) {
    throw invalid('cover must be a data URL image')
  }
  return { kind, url }
}

const TEMPLATES: Record<'zh' | 'en', Record<string, string>> = {
  zh: {
    outline: '# 大纲\n\n## 主线\n\n## 支线\n',
    progress: '# 进度\n\n- 已写到：\n- 下一章打算写：\n',
    characterStates: '# 角色状态\n\n| 角色 | 所在 | 知道什么 | 关系变化 |\n| --- | --- | --- | --- |\n',
    firstChapter: '第一章',
  },
  en: {
    outline: '# Outline\n\n## Main line\n\n## Subplots\n',
    progress: '# Progress\n\n- Written through:\n- Next chapter:\n',
    characterStates: '# Character states\n\n| Character | Location | Knows | Relationship changes |\n| --- | --- | --- | --- |\n',
    firstChapter: 'Chapter 1',
  },
}

function hash(content: string): string {
  return createHash('sha1').update(content, 'utf8').digest('hex').slice(0, 16)
}

function byteLength(content: string): number {
  return new TextEncoder().encode(content).length
}

/** Image extensions an EPUB reader is expected to render. */
const EPUB_IMAGE_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  avif: 'image/avif',
}
/** One image cap and one per-export cap: a photo-heavy chapter must not blow up memory. */
const EPUB_IMAGE_MAX_BYTES = 8 * 1024 * 1024
const EPUB_IMAGE_TOTAL_BYTES = 64 * 1024 * 1024
const EPUB_IMAGE_MAX_COUNT = 200
const IMAGE_REF = /!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g

/**
 * Text export: keep the prose, drop the Markdown scaffolding a `.txt` reader would
 * show as noise. Only heading marks and emphasis are removed — anything more clever
 * would start editing the author's words.
 */
function toPlainText(markdown: string): string {
  return markdown
    .replace(/^#{1,6}[ \t]+/gm, '')
    .replace(/\*\*([^*\n]+)\*\*/g, '$1')
    .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1$2')
    .replace(/`([^`\n]+)`/g, '$1')
}

function iso(now: number = Date.now()): string {
  return new Date(now).toISOString()
}

/** The report is a note, not a document: cap it so a runaway answer cannot bloat a poll. */
const ANALYSIS_REPORT_MAX = 8 * 1024

/** `<yyyymmdd>-<6 random>`: sorts by day, unique enough for one library. */
function nextAnalysisRunId(now: Date = new Date()): string {
  const month = `${now.getMonth() + 1}`.padStart(2, '0')
  const day = `${now.getDate()}`.padStart(2, '0')
  return `${now.getFullYear()}${month}${day}-${Math.random().toString(36).slice(2, 8)}`
}

export interface CreateBookInput {
  title: string
  author?: string
  summary?: string
  tags?: unknown
  cover?: unknown
  /** Absent / `serial` = 连载; the badge can be changed in the book form later. */
  serialStatus?: unknown
  /** Optional chapter plan (1–PLANNED_CHAPTERS_MAX); absent = no plan. */
  plannedChapters?: unknown
  locale?: 'zh' | 'en'
  /** The opening wizard's answers; written to `.motai/guide.json` for `motai-start`. */
  guide?: unknown
}

export interface ImportBookInput {
  title: string
  author?: string
  locale?: 'zh' | 'en'
  fileName: string
  /** Raw file bytes: the service owns decoding so the client never guesses. */
  bytes: Uint8Array
  patternId?: string
  /** Honour volume headings in the manuscript (default true). */
  volumes?: boolean
}

export interface CreateChapterInput {
  bookId: string
  volume?: string
  title?: string
  locale?: 'zh' | 'en'
}

export interface SaveChapterInput {
  bookId: string
  chapterId: string
  content: string
  etag?: string | null
  force?: boolean
}

export interface UpdateBookInput {
  bookId: string
  title?: string
  author?: string
  summary?: string
  tags?: unknown
  /** `undefined` keeps, `null` removes. */
  cover?: unknown
  /** `undefined` keeps the current state. */
  serialStatus?: unknown
  /** `undefined` keeps, `null` (or 0) clears the plan. */
  plannedChapters?: unknown
}

/** Resolve an image src against the chapter directory, never escaping the book. */
function normalizeRelative(chapterDir: string, src: string): string | null {
  const cleaned = src.split('#')[0]!.split('?')[0]!.trim()
  if (cleaned.length === 0) return null
  if (cleaned.startsWith('/')) return null
  const parts = `${chapterDir}${cleaned}`.split('/')
  const stack: string[] = []
  for (const part of parts) {
    if (part === '' || part === '.') continue
    if (part === '..') {
      if (stack.length === 0) return null
      stack.pop()
      continue
    }
    stack.push(part)
  }
  return stack.length > 0 ? stack.join('/') : null
}

function localeOfTree(tree: BookTree): 'zh' | 'en' {
  return /[\u4e00-\u9fff]/.test(tree.book.title) ? 'zh' : 'en'
}

/** `book.json` may carry volume display titles; drop junk entries instead of trusting it. */
function normalizeVolumeTitles(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {}
  if (!raw || typeof raw !== 'object') return out
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof value !== 'string') continue
    const title = value.trim()
    if (key.length === 0 || key.length > 60 || title.length === 0) continue
    out[key] = title.slice(0, 60)
  }
  return out
}

/** An outline skeleton that mirrors the imported structure, so step ① of the writing pipeline has something to read. */
function outlineFromImport(
  title: string,
  chapters: { title: string; volume: string }[],
  locale: 'zh' | 'en',
): string {
  const head = locale === 'en' ? '# Outline' : '# 大纲'
  const note =
    locale === 'en'
      ? `(imported from \`${title}\`; fill in the main line and subplots)`
      : `（导入自《${title}》，主线与支线待补写）`
  const structure = locale === 'en' ? '## Structure' : '## 结构'
  const lines: string[] = [head, '', note, '', structure, '']
  let volume = ''
  let shown = 0
  for (const chapter of chapters) {
    if (shown >= 200) {
      lines.push(locale === 'en' ? '- …' : '- ……')
      break
    }
    if (chapter.volume !== volume) {
      volume = chapter.volume
      lines.push(`- ${volume.length > 0 ? volume : locale === 'en' ? 'Unfiled' : '未分卷'}`)
    }
    lines.push(`  - ${chapter.title}`)
    shown += 1
  }
  return `${lines.join('\n')}\n`
}

export class MotaiService {
  private readonly writeLocks = new Map<string, Promise<unknown>>()

  constructor(
    private readonly repo: BookRepo,
    private readonly statePort: StatePort,
    readonly libraryRoot: string,
  ) {}

  /** Creates the library root and its private directory once. */
  private init: Promise<void> | null = null

  private async ready(): Promise<void> {
    this.init ??= (async () => {
      const existing = await this.repo.stat(this.libraryRoot)
      if (existing) {
        if (existing.type !== 'directory') {
          throw new MotaiError('not_directory', `not a directory: ${this.libraryRoot}`, 409)
        }
      } else {
        // Do not create a root whose parent is gone: an unmounted external disk
        // would otherwise get a fresh empty directory at the mount point and the
        // author would think every book vanished.
        const parent = await this.repo.stat(dirname(this.libraryRoot))
        if (!parent || parent.type !== 'directory') {
          throw new MotaiError(
            'library_missing',
            `library folder is unavailable: ${this.libraryRoot}`,
            409,
          )
        }
        await this.repo.ensureDir(this.libraryRoot)
      }
      await this.repo.ensureDir(join(this.libraryRoot, PRIVATE_DIR))
    })().catch((cause: unknown) => {
      // A rejected init must not be cached: the author can create the directory
      // and retry without restarting the plugin.
      this.init = null
      throw cause
    })
    await this.init
  }

  /* ------------------------------- read side ------------------------------- */

  async state(): Promise<MotaiState> {
    const [shelf, pluginState] = await Promise.all([this.scanShelf(), this.readState()])
    return {
      schemaVersion: STATE_SCHEMA,
      books: shelf.books,
      lastBookId: pluginState.lastBookId,
      settings: normalizeSettings(pluginState.settings),
      recent: shelf.recent,
      activity: shelf.activity,
      // A library without a ledger (older version, or the file was lost) reads as an
      // empty history: all zeros, never an error.
      writing: summarizeWriting(normalizeLedger(pluginState.daily), new Date()),
      triage: shelf.triage,
      broken: shelf.broken,
    }
  }

  async readSettings(): Promise<MotaiSettings> {
    await this.ready()
    return normalizeSettings((await this.readState()).settings)
  }

  async saveSettings(patch: Partial<MotaiSettings>): Promise<MotaiSettings> {
    await this.ready()
    const saved = await this.updateState((state) => {
      const current = normalizeSettings(state.settings)
      return {
        ...state,
        settings: normalizeSettings({
          ...current,
          ...patch,
          // Merged key by key so flipping one switch never resets the others.
          shelfModules: normalizeShelfModules({ ...current.shelfModules, ...(patch.shelfModules ?? {}) }),
        }),
      }
    })
    return normalizeSettings(saved.settings)
  }

  /**
   * The image model behind AI covers.
   *
   * A library that never configured one answers the preset defaults, so the
   * Settings page shows what to fill in instead of an empty form.
   */
  async readImageModel(): Promise<ImageModelSettings> {
    await this.ready()
    const state = await this.readState()
    return normalizeImageModelSettings(state.imageModel)
  }

  /**
   * Save the non-secret half of the image model.
   *
   * The key is not a parameter: it belongs to the credential store, which only the
   * Host can reach. Passing an incomplete config is the caller's error, not a
   * silent reset — a mistyped address must not wipe a working one.
   */
  async saveImageModel(patch: Partial<ImageModelSettings>): Promise<ImageModelSettings> {
    await this.ready()
    const saved = await this.updateState((state) => ({
      ...state,
      imageModel: normalizeImageModelSettings({ ...normalizeImageModelSettings(state.imageModel), ...patch }),
    }))
    return normalizeImageModelSettings(saved.imageModel)
  }

  /** Remember how the last connectivity check went; diagnostics only. */
  async recordImageCheck(result: { ok: boolean; message: string }): Promise<ImageModelSettings> {
    return this.saveImageModel({
      lastCheck: { at: new Date().toISOString(), ok: result.ok, message: result.message },
    })
  }

  async listBooks(): Promise<BookListEntry[]> {
    return (await this.scanShelf()).books
  }

  /**
   * One pass over the library: the book list plus what the shelf needs to look
   * like a desk rather than an empty grid — the last chapters touched and a
   * seven-day count of them.
   *
   * The per-chapter write time is already in `stats.json`, so nothing new is
   * recorded here; a book that was never opened simply contributes nothing.
   */
  private async scanShelf(): Promise<{
    books: BookListEntry[]
    recent: RecentChapter[]
    activity: ShelfActivity
    triage: ShelfTriage
    broken: BrokenBook[]
  }> {
    await this.ready()
    const entries = await this.repo.listDir(this.libraryRoot).catch(() => [])
    const books: Array<BookListEntry & { order: number }> = []
    const touched: RecentChapter[] = []
    const days = lastSevenDays()
    const perDay = new Map<string, number>(days.map((day) => [day, 0]))
    const dirs = entries
      .filter((entry) => entry.type === 'directory' && !entry.name.startsWith('.'))
      .map((entry) => entry.name)
      .sort()
    const brokenBooks: BrokenBook[] = []
    const draftsByBook: Array<{ bookId: string; title: string; drafts: number }> = []
    const metas = new Map<string, BookMeta | null>()
    for (const dir of dirs) metas.set(dir, await this.readMeta(dir))
    // A directory owns its id. Anything else that claims the same id is a copy, and
    // the copy is what gets reported — not the original, which is still healthy.
    const owned = new Set(dirs.filter((dir) => metas.get(dir)?.id === dir))

    for (const dir of dirs) {
      const meta = metas.get(dir) ?? null
      if (!meta || meta.id !== dir) {
        const broken = await this.describeBroken(dir, meta, owned)
        if (broken) brokenBooks.push(broken)
        continue
      }
      const scanned = await this.scanChapters(dir)
      const stats = await this.ensureStats(dir, scanned)
      books.push({
        id: meta.id,
        title: meta.title,
        author: meta.author,
        summary: meta.summary,
        tags: meta.tags ?? [],
        ...(meta.cover?.url ? { coverUrl: meta.cover.url } : {}),
        coverColor: meta.coverColor,
        chapterCount: scanned.length,
        words: Object.values(stats).reduce((sum, item) => sum + item.words, 0),
        updatedAt: meta.updatedAt,
        serialStatus: meta.serialStatus ?? 'serial',
        ...(meta.plannedChapters ? { plannedChapters: meta.plannedChapters } : {}),
        order: meta.order,
      })

      // 「待定稿」counts chapters that have text but were not marked 定稿. A chapter
      // that is still empty is not nagging anyone.
      let drafts = 0
      for (const chapter of scanned) {
        const stat = stats[chapter.id]
        if (stat && stat.status === 'draft' && stat.words > 0) drafts += 1
      }
      if (drafts > 0) draftsByBook.push({ bookId: meta.id, title: meta.title, drafts })

      for (const chapter of scanned) {
        const stat = stats[chapter.id]
        if (!stat) continue
        const at = new Date(stat.mtimeMs)
        touched.push({
          bookId: meta.id,
          bookTitle: meta.title,
          coverColor: meta.coverColor,
          chapterId: chapter.id,
          chapterTitle: chapter.title,
          chapterNumber: chapter.number,
          volumeTitle: meta.volumeTitles?.[chapter.volumeId]?.trim() || chapter.volumeId,
          words: stat.words,
          at: at.toISOString(),
        })
        const day = localDay(at)
        if (perDay.has(day)) perDay.set(day, (perDay.get(day) ?? 0) + 1)
      }
    }

    touched.sort((a, b) => b.at.localeCompare(a.at))
    return {
      books: books
        .sort((a, b) => b.order - a.order || b.updatedAt.localeCompare(a.updatedAt))
        .map((book) => ({
          id: book.id,
          title: book.title,
          author: book.author,
          summary: book.summary,
          tags: book.tags,
          ...(book.coverUrl ? { coverUrl: book.coverUrl } : {}),
          coverColor: book.coverColor,
          chapterCount: book.chapterCount,
          words: book.words,
          updatedAt: book.updatedAt,
          serialStatus: book.serialStatus,
          ...(book.plannedChapters ? { plannedChapters: book.plannedChapters } : {}),
        })),
      recent: touched.slice(0, 12),
      activity: { days, counts: days.map((day) => perDay.get(day) ?? 0) },
      triage: {
        drafts: draftsByBook.reduce((sum, item) => sum + item.drafts, 0),
        books: draftsByBook.sort((a, b) => b.drafts - a.drafts || a.title.localeCompare(b.title)),
      },
      broken: brokenBooks,
    }
  }

  /**
   * Decide whether a directory that did not read cleanly is worth reporting.
   *
   * The library root is a normal folder the writer can put anything in, so a stray
   * directory is not a problem to report. A book is only reported when something in
   * it proves it was one: a parseable `book.json`, a `book.json` that exists but is
   * broken, or a `chapters/` directory with Markdown in it.
   */
  private async describeBroken(
    dir: string,
    meta: BookMeta | null,
    owned: Set<string>,
  ): Promise<BrokenBook | null> {
    const absolute = join(this.libraryRoot, dir)
    const raw = await this.repo.readText(join(absolute, BOOK_META_FILE))
    const chapters = (await this.scanChapters(dir)).length
    if (meta) {
      const fallback = meta.id.length > 0 ? meta.id : undefined
      return {
        dir,
        reason: fallback && owned.has(fallback) ? 'duplicate-id' : 'id-mismatch',
        ...(fallback ? { id: fallback } : {}),
        title: meta.title,
        chapterCount: chapters,
      }
    }
    if (raw === null) {
      // No metadata at all: only a directory that holds chapters is a lost book.
      if (chapters === 0) return null
      return { dir, reason: 'missing-meta', chapterCount: chapters }
    }
    return { dir, reason: 'invalid-meta', chapterCount: chapters }
  }

  /** Records the book the panel last opened (a derived pointer, safe to lose). */
  async markOpened(bookId: string): Promise<void> {
    await this.requireMeta(bookId)
    await this.updateState((state) => ({ ...state, lastBookId: bookId }))
  }

  async readBook(bookId: string): Promise<BookMeta> {
    await this.ready()
    return this.requireMeta(bookId)
  }

  /**
   * The opening brief written by the wizard, if this book had one.
   *
   * A missing, half-written or hand-edited file reads as `null`: the brief is an
   * input to a one-time task, never a reason the shelf or the writing desk fails
   * to open a book.
   */
  async readGuide(bookId: string): Promise<{ locale: 'zh' | 'en'; guide: BookGuide } | null> {
    await this.ready()
    await this.requireMeta(bookId)
    const raw = await this.repo.readText(this.absolute(bookId, GUIDE_FILE))
    if (raw === null || raw.trim().length === 0) return null
    try {
      const parsed = JSON.parse(raw) as { locale?: unknown; guide?: unknown }
      return {
        locale: parsed.locale === 'en' ? 'en' : 'zh',
        guide: normalizeGuide(parsed.guide),
      }
    } catch {
      return null
    }
  }

  async readTree(bookId: string): Promise<BookTree> {
    await this.ready()
    const meta = await this.requireMeta(bookId)
    const scanned = await this.scanChapters(bookId)
    const stats = await this.ensureStats(bookId, scanned)
    const titles = meta.volumeTitles ?? {}
    const volumes = new Map<string, VolumeNode>()
    for (const chapter of scanned) {
      const bucket = volumes.get(chapter.volumeId) ?? {
        id: chapter.volumeId,
        title: titles[chapter.volumeId]?.trim() || chapter.volumeId,
        chapters: [],
      }
      bucket.chapters.push({
        id: chapter.id,
        title: chapter.title,
        number: chapter.number,
        words: stats[chapter.id]?.words ?? 0,
        status: stats[chapter.id]?.status ?? 'draft',
      })
      volumes.set(chapter.volumeId, bucket)
    }
    const ordered = [...volumes.values()].sort((a, b) => {
      if (a.id === '') return 1
      if (b.id === '') return -1
      return a.id.localeCompare(b.id)
    })
    const words = Object.values(stats).reduce((sum, item) => sum + item.words, 0)
    return { book: meta, volumes: ordered, words }
  }

  async readChapter(bookId: string, chapterId: string): Promise<ChapterContent> {
    await this.ready()
    const rel = assertChapterPath(chapterId)
    const absolute = this.absolute(bookId, rel)
    const content = await this.repo.readText(absolute)
    if (content === null) throw notFound(`chapter not found: ${rel}`)
    const parsed = parseChapterFileName(rel.split('/').pop() ?? '')
    const stat = await this.repo.stat(absolute)
    await this.patchStats(bookId, rel, {
      words: countWords(content),
      mtimeMs: stat?.mtimeMs ?? Date.now(),
      reopenOnMtime: true,
    })
    return {
      id: rel,
      title: parsed?.title ?? rel,
      content,
      etag: hash(content),
      words: countWords(content),
    }
  }

  /**
   * Session map of one slot.
   *
   * A table instead of a ternary: the third slot made the old `slot === 'write' ? … : …`
   * shape a place where a new role could silently land in the wrong map.
   */
  private sessionField(slot: SessionSlot): keyof PluginState {
    if (slot === 'write') return 'sessions'
    if (slot === 'analysis') return 'analysisSessions'
    return 'docgenSessions'
  }

  /** The Session already bound to this book, for one of its roles. */
  async sessionFor(bookId: string, slot: SessionSlot = 'write'): Promise<string | null> {
    const state = await this.readState()
    return (state[this.sessionField(slot)] as Record<string, string> | undefined)?.[bookId] ?? null
  }

  /** Remember which session works in this book; the mapping is derived state. */
  async bindSession(bookId: string, sessionId: string, slot: SessionSlot = 'write'): Promise<void> {
    await this.updateState((state) => {
      const field = this.sessionField(slot)
      const current = (state[field] as Record<string, string> | undefined) ?? {}
      if (current[bookId] === sessionId) return state
      return { ...state, [field]: { ...current, [bookId]: sessionId } }
    })
  }

  /** Drop a mapping whose Session no longer exists (archived or deleted). */
  async clearSession(bookId: string, slot: SessionSlot = 'write'): Promise<void> {
    await this.updateState((state) => {
      const field = this.sessionField(slot)
      const current = state[field] as Record<string, string> | undefined
      if (!current || current[bookId] === undefined) return state
      const next = { ...current }
      delete next[bookId]
      return { ...state, [field]: next }
    })
  }

  /**
   * Match a session working directory back to its book (the agent works in the
   * book directory).
   *
   * Two spellings reach this: the configured library path, and the canonical path
   * of the book's DSH workspace — the Host resolves a Session's cwd through
   * `realpath`, so a symlinked library root (or a symlinked `~/Documents`) makes
   * the two differ. The book id is the directory name, so a directory that matches
   * the library's own folder name plus a known id still resolves.
   */
  async bookFromDir(dir: string): Promise<BookMeta | null> {
    await this.ready()
    const normalized = dir.replace(/[\\/]+$/, '')
    const leaf = basename(normalized)
    const parent = basename(normalized.slice(0, Math.max(0, normalized.length - leaf.length - 1)))
    const books = await this.listBooks()
    const hit = books.find((entry) => join(this.libraryRoot, entry.id) === normalized
      || (leaf === entry.id && parent === basename(this.libraryRoot)))
    return hit ? this.readBook(hit.id) : null
  }

  /** Read one setting document; `null` when the file is absent (e.g. `style.md`). */
  async readDoc(bookId: string, doc: StateDocName): Promise<StateDocContent | null> {
    await this.ready()
    await this.requireMeta(bookId)
    const name = STATE_DOC_FILES[doc]
    if (!name) throw invalid(`unknown state document: ${String(doc)}`)
    const relative = `${SETTING_DIR}/${name}`
    const content = await this.repo.readText(this.absolute(bookId, relative))
    if (content === null) return null
    return { doc, path: relative, content, words: countWords(content) }
  }

  /** Replace one setting document outright (outline/style are authored documents). */
  async writeDoc(bookId: string, doc: StateDocName, content: string): Promise<StateDocContent> {
    await this.ready()
    const meta = await this.requireMeta(bookId)
    const name = STATE_DOC_FILES[doc]
    if (!name) throw invalid(`unknown state document: ${String(doc)}`)
    if (byteLength(content) > STATE_DOC_MAX_BYTES) {
      throw limitExceeded(`${STATE_DOC_FILES[doc]} exceeds ${STATE_DOC_MAX_BYTES} bytes`)
    }
    const relative = `${SETTING_DIR}/${name}`
    const absolute = this.absolute(bookId, relative)
    const lockKey = `${bookId}\u0000${relative}`
    return this.withLock(lockKey, async () => {
      const next = content.replace(/\r\n/g, '\n')
      await this.repo.ensureDir(join(this.bookDir(bookId), SETTING_DIR))
      await this.repo.writeText(absolute, next)
      await this.writeMeta(bookId, { ...meta, updatedAt: iso() })
      return { doc, path: relative, content: next, words: countWords(next) }
    })
  }

  /** Append to a setting document, creating its parent directory when needed. */
  async appendDoc(bookId: string, doc: StateDocName, text: string): Promise<StateDocContent> {
    await this.ready()
    const meta = await this.requireMeta(bookId)
    const name = STATE_DOC_FILES[doc]
    if (!name) throw invalid(`unknown state document: ${String(doc)}`)
    const addition = text.trim()
    if (addition.length === 0) throw invalid('text is required to append')
    const relative = `${SETTING_DIR}/${name}`
    const absolute = this.absolute(bookId, relative)
    const lockKey = `${bookId}\u0000${relative}`
    return this.withLock(lockKey, async () => {
      const current = (await this.repo.readText(absolute)) ?? ''
      const separator = current.length === 0 || current.endsWith('\n') ? '' : '\n'
      const next = `${current}${separator}${addition}\n`
      if (byteLength(next) > STATE_DOC_MAX_BYTES) {
        throw limitExceeded(`${relative} exceeds ${STATE_DOC_MAX_BYTES} bytes`)
      }
      await this.repo.ensureDir(join(this.bookDir(bookId), SETTING_DIR))
      await this.repo.writeText(absolute, next)
      await this.writeMeta(bookId, { ...meta, updatedAt: iso() })
      return { doc, path: relative, content: next, words: countWords(next) }
    })
  }

  /* ------------------------------ layered docs ----------------------------- */

  /* -------------------------------- layers -------------------------------- */

  /**
   * The book's document layers, built-in four first.
   *
   * Read from the directory tree on every call instead of a manifest: a directory the
   * author created by hand is a layer as soon as it holds Markdown, which is what keeps
   * a written file from being invisible in the panel.
   */
  async bookLayers(bookId: string): Promise<LayerInfo[]> {
    await this.ready()
    const meta = await this.requireMeta(bookId)
    if (bookLayout(meta) !== LAYOUT_V2) return []
    return this.layersAt(this.bookDir(bookId))
  }

  private async layerIds(bookId: string): Promise<string[]> {
    return (await this.layersAt(this.bookDir(bookId))).map((layer) => layer.id)
  }

  /** Layer table of one book (or of the library skeleton): built-ins, then the author's. */
  private async layersAt(root: string): Promise<LayerInfo[]> {
    const layers: LayerInfo[] = DOC_LAYERS.map((id) => ({
      id,
      title: null,
      hint: '',
      builtin: true,
    }))
    for (const id of await this.customLayerDirsAt(root)) {
      const raw = await this.repo.readText(join(root, id, LAYER_DECLARATION_FILE))
      const declaration = parseLayerDeclaration(raw, id)
      layers.push({ id, title: declaration.title, hint: declaration.hint, builtin: false })
    }
    return layers
  }

  /**
   * Top-level directories that are layers.
   *
   * Something has to be in there — a document, or at least a declaration (an empty
   * layer is a legitimate state) — so an unrelated empty directory is not a tab.
   */
  private async customLayerDirsAt(root: string): Promise<string[]> {
    const entries = await this.repo.listDir(root).catch(() => [])
    const dirs: string[] = []
    for (const entry of entries) {
      if (entry.type !== 'directory') continue
      if (!isLayerDirName(entry.name)) continue
      const absolute = join(root, entry.name)
      const declared = (await this.repo.stat(join(absolute, LAYER_DECLARATION_FILE))) !== null
      if (!declared && (await this.walkLore(absolute, '')).length === 0) continue
      dirs.push(entry.name)
    }
    return dirs.sort()
  }

  /**
   * Every document a v2 book has: the seeded slots plus whatever the author added
   * (arcs, cast cards, notes in their own layers). A v1 book has no layers — the panel
   * keeps its old tabs there — so it answers `layout: 1` with an empty list.
   */
  async listDocs(bookId: string): Promise<BookDocsView> {
    await this.ready()
    const meta = await this.requireMeta(bookId)
    const layout = bookLayout(meta)
    if (layout !== LAYOUT_V2) return { layout, layers: [] }
    const entries = await this.layersAt(this.bookDir(bookId))
    const ids = entries.map((layer) => layer.id)
    const layers = new Map<string, BookDocRef[]>()
    const push = (doc: BookDocRef): void => {
      const bucket = layers.get(doc.layer) ?? []
      bucket.push(doc)
      layers.set(doc.layer, bucket)
    }
    for (const slot of DOC_SLOT_ORDER) {
      const definition = DOC_SLOTS[slot]
      const exists = (await this.repo.stat(this.absolute(bookId, definition.path))) !== null
      push(docRefForSlot(slot, exists))
    }
    for (const path of await this.discoverDocs(bookId, ids)) {
      const content = (await this.repo.readText(this.absolute(bookId, path))) ?? ''
      const layer = path.split('/')[0] ?? ''
      push({
        layer,
        path,
        title: titleFromContent(path, content),
        ...(layer === 'cast' && tierOfContent(content) !== undefined
          ? { tier: tierOfContent(content)! }
          : {}),
        exists: true,
      })
    }
    return {
      layout,
      layers: entries.map((layer) => ({ ...layer, docs: layers.get(layer.id) ?? [] })),
    }
  }

  /**
   * The documents the author creates, as opposed to the seeded slots.
   *
   * Every layer is walked, not just `world/arcs/` and `cast/`: a custom skeleton can
   * put documents anywhere, and a 「新建」 note in an unusual layer used to vanish from
   * the list on the next load. `plot/beats/` is skipped — those are per-chapter beat
   * sheets, not layer documents.
   */
  private async discoverDocs(bookId: string, ids: readonly string[]): Promise<string[]> {
    const found: string[] = []
    for (const id of ids) {
      for (const relative of await this.walkLore(this.absolute(bookId, id), '')) {
        if (id === 'plot' && relative.startsWith('beats/')) continue
        const path = assertLayerDocPath(`${id}/${relative}`, ids)
        if (slotOfPath(path) === undefined) found.push(path)
      }
    }
    return found.sort()
  }

  /** Turn `{slot}` or `{path}` into a document reference, refusing v1 books. */
  private async resolveDocRef(
    bookId: string,
    meta: BookMeta,
    input: { slot?: string; path?: string },
  ): Promise<BookDocRef> {
    if (bookLayout(meta) !== LAYOUT_V2) throw invalid('this book uses the v1 layout')
    const slot = input.slot?.trim() ?? ''
    const wanted = input.path?.trim() ?? ''
    if (slot.length > 0 && wanted.length > 0) throw invalid('pass slot or path, not both')
    if (slot.length === 0 && wanted.length === 0) throw invalid('slot or path is required')
    let target: string
    if (slot.length > 0) {
      if (!isDocSlot(slot)) throw invalid(`unknown doc slot: ${slot}`)
      target = DOC_SLOTS[slot].path
    } else {
      target = assertLayerDocPath(wanted, await this.layerIds(bookId))
    }
    const known = slotOfPath(target)
    const absolute = this.absolute(bookId, target)
    const exists = (await this.repo.stat(absolute)) !== null
    if (known !== undefined) return docRefForSlot(known, exists)
    const content = exists ? ((await this.repo.readText(absolute)) ?? '') : ''
    return {
      layer: target.split('/')[0] ?? '',
      path: target,
      title: titleFromContent(target, content),
      exists,
    }
  }

  /**
   * Resolve the name a caller uses for a context document onto its layer path.
   *
   * v1 books only have the four `setting/` names; v2 books answer to their slots
   * (`state.facts`) and to any path inside the five layers. The old names keep
   * working on a v2 book by mapping onto the nearest slot, so a prompt or tool
   * written before the layout change does not need to know which book it is in.
   */
  private async contextDocPath(meta: BookMeta, name: string): Promise<string> {
    const clean = name.trim()
    if (clean.length === 0) throw invalid('doc name is required')
    if (bookLayout(meta) !== LAYOUT_V2) {
      const file = STATE_DOC_FILES[clean as StateDocName]
      if (file === undefined) throw invalid(`unknown state document: ${clean}`)
      return `${SETTING_DIR}/${file}`
    }
    // The navigation page is not part of a layer, but it is the first thing the
    // agent should read, so it is addressable by its own name.
    if (clean === README_FILE) return README_FILE
    const aliased = CONTEXT_DOC_ALIASES[clean]
    if (aliased !== undefined) return DOC_SLOTS[aliased].path
    if (isDocSlot(clean)) return DOC_SLOTS[clean].path
    if (clean.includes('/')) return assertLayerDocPath(clean, await this.layerIds(meta.id))
    throw invalid(`unknown document for this book: ${clean}`)
  }

  /** Read a context document by v1 name, v2 slot, or a path inside the book. */
  async readContextDoc(
    bookId: string,
    name: string,
  ): Promise<{ path: string; content: string; words: number } | null> {
    await this.ready()
    const meta = await this.requireMeta(bookId)
    const path = await this.contextDocPath(meta, name)
    const content = await this.repo.readText(this.absolute(bookId, path))
    if (content === null) return null
    return { path, content, words: countWords(content) }
  }

  /** Append a block to a context document (the agent's progress/state channel). */
  async appendContextDoc(
    bookId: string,
    name: string,
    text: string,
  ): Promise<{ path: string; words: number }> {
    await this.ready()
    const meta = await this.requireMeta(bookId)
    const path = await this.contextDocPath(meta, name)
    const addition = text.trim()
    if (addition.length === 0) throw invalid('text is required to append')
    const absolute = this.absolute(bookId, path)
    return this.withLock(`${bookId}\u0000${path}`, async () => {
      const current = (await this.repo.readText(absolute)) ?? ''
      const separator = current.length === 0 || current.endsWith('\n') ? '' : '\n'
      const next = `${current}${separator}${addition}\n`
      if (byteLength(next) > STATE_DOC_MAX_BYTES) {
        throw limitExceeded(`${path} exceeds ${STATE_DOC_MAX_BYTES} bytes`)
      }
      const parent = path.split('/').slice(0, -1).join('/')
      if (parent.length > 0) await this.repo.ensureDir(join(this.bookDir(bookId), parent))
      await this.repo.writeText(absolute, next)
      await this.writeMeta(bookId, { ...meta, updatedAt: iso() })
      return { path, words: countWords(next) }
    })
  }

  /**
   * Create the next blank document in one layer and return it.
   *
   * Numbered file name, plain ASCII, skeleton from the same templates the seed
   * documents come from: the writer edits the heading, never the path.
   */
  async createBookDoc(bookId: string, layer: string): Promise<BookDocContent> {
    await this.ready()
    const meta = await this.requireMeta(bookId)
    if (bookLayout(meta) !== LAYOUT_V2) throw invalid('this book uses the v1 layout')
    const layers = await this.bookLayers(bookId)
    const target = layers.find((entry) => entry.id === layer)
    if (target === undefined) throw invalid(`unknown layer: ${layer}`)
    const taken = (await this.listDocs(bookId)).layers.flatMap((entry) =>
      entry.docs.map((doc) => doc.path),
    )
    const path = nextDocPath(target.id, taken)
    const content = newDocSkeleton(target.id, this.localeOf(meta.title))
    const ref = await this.resolveDocRef(bookId, meta, { path })
    const absolute = this.absolute(bookId, path)
    return this.withLock(`${bookId}\u0000${path}`, async () => {
      const parent = path.split('/').slice(0, -1).join('/')
      await this.repo.ensureDir(join(this.bookDir(bookId), parent))
      await this.repo.writeText(absolute, content)
      await this.writeMeta(bookId, { ...meta, updatedAt: iso() })
      const tier = target.id === 'cast' ? tierOfContent(content) : undefined
      return {
        ref: {
          ...ref,
          title: titleFromContent(path, content),
          ...(tier === undefined ? {} : { tier }),
          exists: true,
        },
        content,
        words: countWords(content),
      }
    })
  }

  /** Delete one document; a seeded slot then shows up as "not created" and can be restored. */
  async deleteBookDoc(bookId: string, input: { slot?: string; path?: string }): Promise<string> {
    await this.ready()
    const meta = await this.requireMeta(bookId)
    const ref = await this.resolveDocRef(bookId, meta, input)
    const absolute = this.absolute(bookId, ref.path)
    if ((await this.repo.stat(absolute)) === null) throw notFound(`document not found: ${ref.path}`)
    await this.repo.remove(absolute)
    await this.writeMeta(bookId, { ...meta, updatedAt: iso() })
    return ref.path
  }

  /** Put a deleted seed document back, exactly as a new book would have written it. */
  async restoreBookDoc(bookId: string, slot: string): Promise<BookDocContent> {
    await this.ready()
    const meta = await this.requireMeta(bookId)
    if (bookLayout(meta) !== LAYOUT_V2) throw invalid('this book uses the v1 layout')
    if (!isDocSlot(slot)) throw invalid(`unknown doc slot: ${slot}`)
    const definition = DOC_SLOTS[slot]
    // One source for template text: whatever the library skeleton holds for that path,
    // falling back to the built-in seed. So editing `world/rules.md` in the skeleton and
    // then restoring a deleted copy in an old book gives the edited template back.
    const custom = await this.readCustomSkeleton()
    const stored = custom?.files.get(definition.path)
    const content =
      stored === undefined
        ? seedDocContent(definition.path, this.localeOf(meta.title), meta.title)
        : fillSkeletonTitle(stored, meta.title)
    if (content === undefined) throw notFound(`no seed template for ${slot}`)
    const ref = docRefForSlot(slot, true)
    const absolute = this.absolute(bookId, definition.path)
    return this.withLock(`${bookId}\u0000${definition.path}`, async () => {
      const parent = definition.path.split('/').slice(0, -1).join('/')
      if (parent.length > 0) await this.repo.ensureDir(join(this.bookDir(bookId), parent))
      await this.repo.writeText(absolute, content)
      await this.writeMeta(bookId, { ...meta, updatedAt: iso() })
      return { ref, content, words: countWords(content) }
    })
  }

  /* ----------------------------- book skeleton ----------------------------- */

  /**
   * Where the library's custom skeleton lives.
   *
   * It mirrors a book's directory (`world/rules.md`, …) and has no manifest: the
   * presence of a document is what a new book gets, so a deleted optional document is
   * simply "off" and there is no list to fall out of sync. It sits under the library's
   * private `.motai/`, which the shelf scan skips because it starts with a dot.
   */
  private skeletonDir(): string {
    return join(this.libraryRoot, PRIVATE_DIR, 'skeleton')
  }

  private skeletonPath(path: string): string {
    return join(this.skeletonDir(), ...path.split('/'))
  }

  /** Every file under `root`; `walkLore` only sees Markdown, and a layer declares itself in JSON. */
  private async walkFiles(root: string, prefix: string): Promise<string[]> {
    const entries = await this.repo.listDir(root).catch(() => [])
    const found: string[] = []
    for (const entry of entries) {
      const relative = prefix.length > 0 ? `${prefix}/${entry.name}` : entry.name
      if (entry.type === 'directory') {
        found.push(...(await this.walkFiles(join(root, entry.name), relative)))
      } else {
        found.push(relative)
      }
    }
    return found
  }

  /** Ids of the layers the skeleton currently has (built-ins always included). */
  private async skeletonLayerIds(): Promise<string[]> {
    return (await this.layersAt(this.skeletonDir())).map((layer) => layer.id)
  }

  /**
   * A layer id from a request.
   *
   * Only the rules that would break a path are checked here; whether the id names a
   * built-in layer, or no layer at all, is answered by the layer table below so the
   * caller gets the specific reason instead of "invalid id".
   */
  private layerIdFromInput(id: string): string {
    const clean = id.trim()
    if (
      clean.length === 0 ||
      clean !== id ||
      clean.startsWith('.') ||
      clean.includes('/') ||
      clean.includes('\\')
    ) {
      throw invalid(`invalid layer id: ${id}`)
    }
    return clean
  }

  /**
   * The custom skeleton on disk.
   *
   * `null` means the author never customized one — the built-in templates are in
   * force. Anything the path validator refuses is ignored rather than repaired: a
   * stray `notes.txt` is not part of a skeleton.
   */
  private async readCustomSkeleton(): Promise<{
    files: Map<string, string>
    /** Newest file mtime, so the page can say when it was last touched. */
    updatedAt: string
  } | null> {
    const root = this.skeletonDir()
    const relatives = await this.walkFiles(root, '')
    if (relatives.length === 0) return null
    const ids = await this.skeletonLayerIds()
    const files = new Map<string, string>()
    let newest = 0
    for (const relative of relatives) {
      let path: string
      try {
        path = assertSkeletonPath(relative, ids)
      } catch {
        continue
      }
      const absolute = this.skeletonPath(path)
      const content = await this.repo.readText(absolute)
      if (content === null) continue
      files.set(path, content)
      const info = await this.repo.stat(absolute)
      if (info !== null) newest = Math.max(newest, info.mtimeMs)
    }
    if (files.size === 0) return null
    return { files, updatedAt: new Date(newest).toISOString() }
  }

  /** One built-in seed, with the title left as a token so a new book can fill it in. */
  private builtinSkeleton(path: string, locale: SkeletonLocale): string {
    return seedDocContent(path, locale, SKELETON_TITLE_TOKEN) ?? ''
  }

  /**
   * Seed documents for a book about to be created.
   *
   * Contract documents are always present: if a contract file is missing from a custom
   * skeleton (hand-deleted, or an older skeleton), the built-in template fills the gap
   * rather than giving the book a prompt that points at nothing.
   */
  private async skeletonFiles(locale: SkeletonLocale, title: string): Promise<SkeletonFile[]> {
    const custom = await this.readCustomSkeleton()
    if (custom === null) return bookSkeleton(locale, title)
    const files = new Map(custom.files)
    for (const path of SKELETON_CONTRACT_PATHS) {
      if (!files.has(path)) files.set(path, this.builtinSkeleton(path, locale))
    }
    return sortSkeletonPaths([...files.keys()]).map((path) => ({
      path,
      content: fillSkeletonTitle(files.get(path) ?? '', title),
    }))
  }

  private async writeSkeletonFile(path: string, content: string): Promise<void> {
    const parent = path.split('/').slice(0, -1)
    // `README.md` sits at the skeleton root, so the root has to exist on its own.
    await this.repo.ensureDir(
      parent.length > 0 ? join(this.skeletonDir(), ...parent) : this.skeletonDir(),
    )
    await this.repo.writeText(this.skeletonPath(path), content)
  }

  /**
   * Copy the built-in skeleton into the library before the first edit.
   *
   * Editing one document must not silently drop the other thirteen: the promise on the
   * page is "改任何一份，就会生成你自己的骨架副本", so the copy happens first and the
   * edit lands on a complete skeleton.
   */
  private async ensureCustomSkeleton(locale: SkeletonLocale): Promise<void> {
    if ((await this.readCustomSkeleton()) !== null) return
    for (const path of BUILTIN_SKELETON_PATHS) {
      const seed = seedDocContent(path, locale, SKELETON_TITLE_TOKEN)
      if (seed !== undefined) await this.writeSkeletonFile(path, seed)
    }
  }

  /**
   * What the settings page lists: every contract and optional path (off ones included,
   * so they can be restored), plus the author's own documents.
   */
  async skeletonView(locale: SkeletonLocale = 'zh'): Promise<SkeletonView> {
    await this.ready()
    const custom = await this.readCustomSkeleton()
    const layers = await this.layersAt(this.skeletonDir())
    const ids = layers.map((layer) => layer.id)
    // A custom skeleton already holds the seeds it inherited, so the list is a union.
    // A layer's `_layer.json` is metadata, not a document: it travels in `files` but
    // never gets a row here.
    const paths = sortSkeletonPaths([
      ...new Set([
        ...SKELETON_CONTRACT_PATHS,
        ...SKELETON_OPTIONAL_PATHS,
        ...(custom === null
          ? []
          : [...custom.files.keys()].filter((path) => !isLayerDeclarationPath(path))),
      ]),
    ])
    const docs: SkeletonDocRef[] = paths.map((path) => {
      const stored = custom === null ? undefined : custom.files.get(path)
      const tier = skeletonTier(path)
      const content = stored ?? this.builtinSkeleton(path, locale)
      return {
        path,
        layer: skeletonLayerOf(path, ids),
        tier,
        title: titleFromContent(path, content),
        words: countWords(content),
        // A contract document is never "off": the writing protocol names its path.
        enabled: stored !== undefined || tier === 'contract' || custom === null,
      }
    })
    return {
      source: custom === null ? 'builtin' : 'custom',
      updatedAt: custom === null ? null : custom.updatedAt,
      layers,
      docs,
    }
  }

  /** Read one skeleton document; an off optional document reads as its built-in template. */
  async readSkeletonDoc(path: string, locale: SkeletonLocale = 'zh'): Promise<SkeletonDocContent> {
    await this.ready()
    const clean = assertSkeletonPath(path, await this.skeletonLayerIds())
    const tier = skeletonTier(clean)
    const custom = await this.readCustomSkeleton()
    const stored = custom === null ? undefined : custom.files.get(clean)
    if (stored === undefined && tier === 'custom') {
      throw notFound(`no skeleton document: ${clean}`)
    }
    const content = stored ?? this.builtinSkeleton(clean, locale)
    return {
      path: clean,
      tier,
      title: titleFromContent(clean, content),
      content,
      words: countWords(content),
    }
  }

  /** Write one skeleton document, creating the skeleton from the built-ins if needed. */
  async saveSkeletonDoc(input: {
    path: string
    content: string
    locale?: SkeletonLocale
  }): Promise<SkeletonDocContent> {
    await this.ready()
    const clean = assertSkeletonPath(input.path, await this.skeletonLayerIds())
    if (byteLength(input.content) > SKELETON_MAX_BYTES) {
      throw limitExceeded(`${clean} exceeds ${SKELETON_MAX_BYTES} bytes`)
    }
    await this.ensureCustomSkeleton(input.locale ?? 'zh')
    return this.withLock(`skeleton\u0000${clean}`, async () => {
      await this.writeSkeletonFile(clean, input.content)
      return {
        path: clean,
        tier: skeletonTier(clean),
        title: titleFromContent(clean, input.content),
        content: input.content,
        words: countWords(input.content),
      }
    })
  }

  /** Add a document type to the skeleton: a numbered note in that layer. */
  async createSkeletonDoc(layer: string, locale: SkeletonLocale = 'zh'): Promise<SkeletonDocContent> {
    await this.ready()
    const layers = await this.layersAt(this.skeletonDir())
    const target = layers.find((entry) => entry.id === layer)
    if (target === undefined) throw invalid(`unknown layer: ${layer}`)
    const view = await this.skeletonView(locale)
    const path = nextSkeletonPath(target.id, view.docs.map((doc) => doc.path))
    return this.saveSkeletonDoc({
      path,
      content: newDocSkeleton(target.id as NewDocLayer, locale),
      locale,
    })
  }

  /**
   * Remove a document from the skeleton.
   *
   * Contract paths are refused — the prompt, the skills and the analysis pass all name
   * them, so a book without them is a book whose instructions point at nothing. An
   * optional path is simply "turned off": the file goes, the row stays as a way back.
   */
  async deleteSkeletonDoc(path: string): Promise<string> {
    await this.ready()
    const clean = assertSkeletonPath(path, await this.skeletonLayerIds())
    if (skeletonTier(clean) === 'contract') {
      throw invalid(`contract documents cannot be removed: ${clean}`)
    }
    const absolute = this.skeletonPath(clean)
    if ((await this.repo.stat(absolute)) === null) throw notFound(`no skeleton document: ${clean}`)
    await this.repo.remove(absolute)
    return clean
  }

  /** Put a seeded document back to its built-in template. */
  async restoreSkeletonDoc(path: string, locale: SkeletonLocale = 'zh'): Promise<SkeletonDocContent> {
    await this.ready()
    const clean = assertSkeletonPath(path, await this.skeletonLayerIds())
    const seed = seedDocContent(clean, locale, SKELETON_TITLE_TOKEN)
    if (seed === undefined) throw notFound(`no built-in template for ${clean}`)
    return this.saveSkeletonDoc({ path: clean, content: seed, locale })
  }

  /** Drop the custom skeleton; the next new book gets the built-in one again. */
  async resetSkeleton(): Promise<void> {
    await this.ready()
    await this.repo.remove(this.skeletonDir())
  }

  /**
   * Add a layer to the skeleton: the directory, its declaration, and one document.
   *
   * The starter document is not decoration: a layer with no Markdown would be a
   * directory nothing lists, so creating a layer always leaves something to open.
   */
  async createSkeletonLayer(input: {
    id: string
    title?: string
    hint?: string
    locale?: SkeletonLocale
  }): Promise<SkeletonView> {
    await this.ready()
    const locale = input.locale ?? 'zh'
    const id = assertLayerId(input.id.trim())
    const layers = await this.layersAt(this.skeletonDir())
    if (layers.some((layer) => layer.id === id)) throw invalid(`layer already exists: ${id}`)
    const custom = layers.filter((layer) => !layer.builtin).length
    if (custom >= MAX_CUSTOM_LAYERS) {
      throw invalid(`a skeleton can hold at most ${MAX_CUSTOM_LAYERS} custom layers`)
    }
    const title = (input.title ?? '').trim() || id
    const hint = (input.hint ?? '').trim()
    await this.ensureCustomSkeleton(locale)
    await this.writeSkeletonFile(
      `${id}/${LAYER_DECLARATION_FILE}`,
      layerDeclarationJson({ title, hint }),
    )
    await this.writeSkeletonFile(`${id}/index.md`, layerStarterDoc(title, hint, locale))
    return this.skeletonView(locale)
  }

  /**
   * Rename a layer or rewrite its one-line hint.
   *
   * Only the declaration changes: the directory name is the layer id, and moving it
   * would invalidate every path an editor or the agent already holds.
   */
  async updateSkeletonLayer(input: {
    id: string
    title?: string
    hint?: string
    locale?: SkeletonLocale
  }): Promise<SkeletonView> {
    await this.ready()
    const locale = input.locale ?? 'zh'
    const id = this.layerIdFromInput(input.id)
    const layers = await this.layersAt(this.skeletonDir())
    const layer = layers.find((entry) => entry.id === id)
    if (layer === undefined) throw notFound(`no such layer: ${id}`)
    if (layer.builtin) throw invalid(`built-in layers cannot be renamed: ${id}`)
    const raw = await this.repo.readText(this.skeletonPath(`${id}/${LAYER_DECLARATION_FILE}`))
    const current = parseLayerDeclaration(raw, id)
    await this.writeSkeletonFile(
      `${id}/${LAYER_DECLARATION_FILE}`,
      layerDeclarationJson({
        title: input.title === undefined ? current.title : input.title,
        hint: input.hint === undefined ? current.hint : input.hint,
      }),
    )
    return this.skeletonView(locale)
  }

  /** Delete a custom layer from the skeleton, documents included. Built-ins are refused. */
  async deleteSkeletonLayer(id: string, locale: SkeletonLocale = 'zh'): Promise<SkeletonView> {
    await this.ready()
    const clean = this.layerIdFromInput(id)
    const layers = await this.layersAt(this.skeletonDir())
    const layer = layers.find((entry) => entry.id === clean)
    if (layer === undefined) throw notFound(`no such layer: ${clean}`)
    if (layer.builtin) throw invalid(`built-in layers cannot be deleted: ${clean}`)
    await this.repo.remove(this.skeletonPath(clean))
    return this.skeletonView(locale)
  }

  /**
   * Read a book's document set as a proposed skeleton.
   *
   * Nothing is written: the page shows this list, then posts back what it wants via
   * `applySkeleton`. Per-book content (arcs, cast cards, beat sheets) is skipped — see
   * `extractableFromBook` for why.
   */
  async extractSkeleton(input: {
    bookId: string
    mode: SkeletonExtractMode
    locale?: SkeletonLocale
  }): Promise<SkeletonExtractView> {
    await this.ready()
    const meta = await this.requireMeta(input.bookId)
    if (bookLayout(meta) !== LAYOUT_V2) {
      throw invalid('only a layered book has a skeleton to extract')
    }
    const current = await this.readCustomSkeleton()
    const layers = await this.bookLayers(input.bookId)
    const ids = layers.map((layer) => layer.id)
    const docs: SkeletonExtractView['docs'] = []
    const paths: string[] = []
    for (const layer of layers) {
      for (const relative of await this.walkLore(this.absolute(input.bookId, layer.id), '')) {
        paths.push(`${layer.id}/${relative}`)
      }
      // A custom layer's declaration is what makes it a named layer in the new books,
      // so it travels with the documents.
      if (!layer.builtin) paths.push(`${layer.id}/${LAYER_DECLARATION_FILE}`)
    }
    // Two skeleton documents live outside the layers and would otherwise be missed:
    // the navigation page at the root, and the chapter template.
    for (const outside of [README_FILE, CHAPTER_TEMPLATE_FILE]) {
      if ((await this.repo.stat(this.absolute(input.bookId, outside))) !== null) {
        paths.push(outside)
      }
    }
    for (const path of sortSkeletonPaths(paths)) {
      let clean: string
      try {
        clean = assertSkeletonPath(path, ids)
      } catch {
        continue
      }
      const content = await this.repo.readText(this.absolute(input.bookId, clean))
      if (content === null) continue
      const declaration = isLayerDeclarationPath(clean)
      const title = declaration
        ? parseLayerDeclaration(content, clean.split('/')[0] ?? '').title
        : titleFromContent(clean, content)
      // The declaration is JSON metadata: copied verbatim, never run through the
      // "keep the headings" pass that shapes prose.
      const extracted = declaration
        ? { path: clean, content }
        : extractSkeletonDoc({
            path: clean,
            content,
            mode: input.mode,
            bookTitle: meta.title,
            fallbackTitle: title,
            layerIds: ids,
          })
      if (extracted === null) continue
      docs.push({
        path: extracted.path,
        title: declaration ? `${title} · ${LAYER_DECLARATION_FILE}` : title,
        content: extracted.content,
        words: countWords(extracted.content),
        action: current !== null && current.files.has(extracted.path) ? 'update' : 'create',
      })
    }
    return { bookId: input.bookId, bookTitle: meta.title, mode: input.mode, docs }
  }

  /**
   * Replace the whole skeleton with the given documents.
   *
   * Written to a temporary directory and swapped in, so a failure half way leaves the
   * previous skeleton in place. Missing contract documents are filled from the
   * built-ins; an empty list is refused.
   */
  async applySkeleton(input: {
    docs: ReadonlyArray<{ path: string; content: string }>
    locale?: SkeletonLocale
  }): Promise<SkeletonView> {
    await this.ready()
    const locale = input.locale ?? 'zh'
    // Which layers the result may use: the ones the skeleton already has, plus any
    // layer that arrives with its own `_layer.json`. A document alone cannot invent a
    // layer, so `random/x.md` in a partial payload is still refused.
    const existing = await this.skeletonLayerIds()
    const declared = new Set<string>()
    for (const doc of input.docs) {
      if (isLayerDeclarationPath(doc.path)) declared.add(doc.path.split('/')[0] ?? '')
    }
    const ids = [...new Set([...existing, ...declared])]
    const custom = ids.filter((id) => !DOC_LAYERS.includes(id as DocLayer))
    if (custom.length > MAX_CUSTOM_LAYERS) {
      throw invalid(`a skeleton can hold at most ${MAX_CUSTOM_LAYERS} custom layers`)
    }
    const files = new Map<string, string>()
    for (const doc of input.docs) {
      const clean = assertSkeletonPath(doc.path, ids)
      if (files.has(clean)) throw invalid(`duplicate skeleton path: ${clean}`)
      if (byteLength(doc.content) > SKELETON_MAX_BYTES) {
        throw limitExceeded(`${clean} exceeds ${SKELETON_MAX_BYTES} bytes`)
      }
      files.set(clean, doc.content)
    }
    if (files.size === 0) throw invalid('a skeleton needs at least one document')
    for (const path of SKELETON_CONTRACT_PATHS) {
      if (!files.has(path)) files.set(path, this.builtinSkeleton(path, locale))
    }

    const dir = this.skeletonDir()
    const temp = `${dir}.tmp-${Date.now().toString(36)}`
    const backup = `${dir}.old-${Date.now().toString(36)}`
    await this.repo.remove(temp)
    await this.repo.ensureDir(temp)
    for (const path of sortSkeletonPaths([...files.keys()])) {
      const segments = path.split('/')
      if (segments.length > 1) {
        await this.repo.ensureDir(join(temp, ...segments.slice(0, -1)))
      }
      await this.repo.writeText(join(temp, ...segments), files.get(path) ?? '')
    }

    const replacing = (await this.repo.stat(dir)) !== null
    try {
      if (replacing) await this.repo.rename(dir, backup)
      await this.repo.rename(temp, dir)
      if (replacing) await this.repo.remove(backup)
    } catch (cause) {
      // Put the old skeleton back rather than leaving the library without one.
      if (replacing && (await this.repo.stat(dir)) === null) {
        await this.repo.rename(backup, dir).catch(() => undefined)
      }
      await this.repo.remove(temp)
      throw cause
    }
    return this.skeletonView(locale)
  }

  /** Seed language of a book, from its title: Chinese titles get the Chinese skeleton. */
  private localeOf(title: string): 'zh' | 'en' {
    return /[\u4e00-\u9fff]/.test(title) ? 'zh' : 'en'
  }

  /** Read one v2 document; `null` when the file is not there yet (a normal empty state). */
  async readBookDoc(
    bookId: string,
    input: { slot?: string; path?: string },
  ): Promise<BookDocContent | null> {
    await this.ready()
    const meta = await this.requireMeta(bookId)
    const ref = await this.resolveDocRef(bookId, meta, input)
    const content = await this.repo.readText(this.absolute(bookId, ref.path))
    if (content === null) return null
    return { ref: { ...ref, exists: true }, content, words: countWords(content) }
  }

  /**
   * The book's navigation page.
   *
   * `README.md` sits at the book root, and the layer paths all require two segments,
   * so it cannot go through `readBookDoc`. It is still a document the author edits —
   * the rail opens it from the title row — hence its own pair of methods.
   */
  async readReadme(bookId: string): Promise<{ content: string; words: number } | null> {
    await this.ready()
    const meta = await this.requireMeta(bookId)
    if (bookLayout(meta) !== LAYOUT_V2) throw notFound('this book has no README')
    const content = await this.repo.readText(this.absolute(bookId, README_FILE))
    if (content === null) return null
    return { content, words: countWords(content) }
  }

  /**
   * Write it back, without touching `updatedAt`: the navigation page is not part of
   * the manuscript, and editing it should not jump this book to the top of the shelf.
   */
  async writeReadme(bookId: string, content: string): Promise<{ content: string; words: number }> {
    await this.ready()
    const meta = await this.requireMeta(bookId)
    if (bookLayout(meta) !== LAYOUT_V2) throw notFound('this book has no README')
    if (byteLength(content) > STATE_DOC_MAX_BYTES) {
      throw limitExceeded(`${README_FILE} exceeds ${STATE_DOC_MAX_BYTES} bytes`)
    }
    const absolute = this.absolute(bookId, README_FILE)
    return this.withLock(`${bookId}\u0000${README_FILE}`, async () => {
      const next = content.replace(/\r\n/g, '\n')
      await this.repo.writeText(absolute, next)
      return { content: next, words: countWords(next) }
    })
  }

  /** Replace one v2 document; creating an arc sheet or a card is the same call. */
  async saveBookDoc(
    bookId: string,
    input: { slot?: string; path?: string; content: string },
  ): Promise<BookDocContent> {
    await this.ready()
    const meta = await this.requireMeta(bookId)
    const ref = await this.resolveDocRef(bookId, meta, input)
    if (byteLength(input.content) > STATE_DOC_MAX_BYTES) {
      throw limitExceeded(`${ref.path} exceeds ${STATE_DOC_MAX_BYTES} bytes`)
    }
    const absolute = this.absolute(bookId, ref.path)
    return this.withLock(`${bookId}\u0000${ref.path}`, async () => {
      const next = input.content.replace(/\r\n/g, '\n')
      const parent = ref.path.split('/').slice(0, -1).join('/')
      if (parent.length > 0) await this.repo.ensureDir(join(this.bookDir(bookId), parent))
      await this.repo.writeText(absolute, next)
      await this.writeMeta(bookId, { ...meta, updatedAt: iso() })
      const title = ref.slot === undefined ? titleFromContent(ref.path, next) : ref.title
      return { ref: { ...ref, title, exists: true }, content: next, words: countWords(next) }
    })
  }

  /* ---------------------------- document generation --------------------------- */

  /**
   * Start a generation: validate the target, remember the version it is based on.
   *
   * Nothing is sent here (the Host owns the session); this only writes the metadata the
   * draft will be checked against. Starting a second generation for the same document
   * drops the previous draft, which is what the dialog warns about.
   */
  async startDocGeneration(input: {
    bookId: string
    path: string
    action: DocGenAction
    instruction?: string
  }): Promise<{
    requestId: string
    path: string
    action: DocGenAction
    base: string
    baseWords: number
    instruction: string
  }> {
    await this.ready()
    const meta = await this.requireMeta(input.bookId)
    if (bookLayout(meta) !== LAYOUT_V2) throw invalid('this book uses the v1 layout')
    if (input.action !== 'replace' && input.action !== 'append') {
      throw invalid(`unknown generation action: ${String(input.action)}`)
    }
    const instruction = (input.instruction ?? '').trim()
    if (instruction.length > DOCGEN_INSTRUCTION_MAX) {
      throw invalid(`instruction exceeds ${DOCGEN_INSTRUCTION_MAX} characters`)
    }
    const ids = await this.layerIds(input.bookId)
    const path = assertLayerDocPath(input.path, ids)
    const content = await this.repo.readText(this.absolute(input.bookId, path))
    if (content === null) throw notFound(`document not found: ${path}`)
    const requestId = newRequestId()
    await this.pruneDocgen(input.bookId, { path })
    const draftMeta: DocGenMeta = {
      requestId,
      path,
      action: input.action,
      base: contentHash(content),
      baseWords: countWords(content),
      createdAt: iso(),
    }
    await this.repo.ensureDir(this.absolute(input.bookId, DOCGEN_DIR))
    await this.repo.writeText(
      this.absolute(input.bookId, draftPath(requestId, 'json')),
      `${JSON.stringify(draftMeta, null, 2)}\n`,
    )
    return {
      requestId,
      path,
      action: input.action,
      base: draftMeta.base,
      baseWords: draftMeta.baseWords,
      instruction,
    }
  }

  /** Where one generation's draft lives (relative to the book). */
  private docgenRead(bookId: string, requestId: string): Promise<string | null> {
    return this.repo.readText(this.absolute(bookId, draftPath(requestId, 'json')))
  }

  private async readDocgenMeta(bookId: string, requestId: string): Promise<DocGenMeta | null> {
    return parseDraftMeta(await this.docgenRead(bookId, requestId))
  }

  /**
   * Remove drafts: everything expired, plus (optionally) the one for a document.
   *
   * A draft is only a draft while its metadata exists; an orphan `.md` is swept too.
   */
  private async pruneDocgen(bookId: string, options?: { path?: string }): Promise<void> {
    const root = this.absolute(bookId, DOCGEN_DIR)
    const entries = await this.repo.listDir(root).catch(() => [])
    for (const entry of entries) {
      const match = /^([a-z0-9-]+)\.(md|json)$/i.exec(entry.name)
      if (match?.[1] === undefined) continue
      const requestId = match[1]
      if (!/^docgen-[a-z0-9]{8,12}$/.test(requestId)) continue
      const meta = await this.readDocgenMeta(bookId, requestId)
      const sweep =
        meta === null ||
        isExpired(meta.createdAt) ||
        (options?.path !== undefined && meta.path === options.path)
      if (sweep) await this.removeDocgenFiles(bookId, requestId)
    }
  }

  private async removeDocgenFiles(bookId: string, requestId: string): Promise<void> {
    await this.repo.remove(this.absolute(bookId, draftPath(requestId, 'md')))
    await this.repo.remove(this.absolute(bookId, draftPath(requestId, 'json')))
  }

  /** Poll one draft: running / ready / stalled. The content is only read when ready. */
  async docGenerationStatus(input: {
    bookId: string
    requestId: string
  }): Promise<DocGenStatus> {
    await this.ready()
    await this.requireMeta(input.bookId)
    const requestId = assertRequestId(input.requestId)
    const meta = await this.readDocgenMeta(input.bookId, requestId)
    if (meta === null) throw notFound(`no generation draft: ${requestId}`)
    const raw = await this.repo.readText(this.absolute(input.bookId, draftPath(requestId, 'md')))
    const content = raw === null ? '' : unwrapFence(raw)
    const ready = raw !== null && content.trim().length > 0
    const stalled = !ready && Date.now() - Date.parse(meta.createdAt) > DOCGEN_STALL_MS
    return {
      requestId,
      state: ready ? 'ready' : stalled ? 'stalled' : 'running',
      action: meta.action,
      path: meta.path,
      words: countWords(content),
      createdAt: meta.createdAt,
      answer: '',
      baseWords: meta.baseWords,
      content: ready ? content : '',
    }
  }

  /**
   * Apply a draft: the only place a generated word lands in the book.
   *
   * `force` covers exactly one thing — the document changed since generation started.
   * A removed document, an empty draft or an oversized one stays refused.
   */
  async applyDocGeneration(input: {
    bookId: string
    requestId: string
    force?: boolean
  }): Promise<DocGenApplied> {
    await this.ready()
    const meta = await this.requireMeta(input.bookId)
    if (bookLayout(meta) !== LAYOUT_V2) throw invalid('this book uses the v1 layout')
    const requestId = assertRequestId(input.requestId)
    const draftMeta = await this.readDocgenMeta(input.bookId, requestId)
    if (draftMeta === null) throw notFound(`no generation draft: ${requestId}`)
    const raw = await this.repo.readText(this.absolute(input.bookId, draftPath(requestId, 'md')))
    if (raw === null) throw notFound('the draft has not been written yet')
    const draft = unwrapFence(raw)
    if (draft.trim().length === 0) throw invalid('the generation draft is empty')
    if (byteLength(draft) > DOCGEN_MAX_BYTES) {
      throw limitExceeded(`the generation draft exceeds ${DOCGEN_MAX_BYTES} bytes`)
    }
    const ids = await this.layerIds(input.bookId)
    const path = assertLayerDocPath(draftMeta.path, ids)
    const absolute = this.absolute(input.bookId, path)
    return this.withLock(`${input.bookId}\u0000${path}`, async () => {
      const current = await this.repo.readText(absolute)
      if (current === null) throw notFound(`document not found: ${path}`)
      if (!input.force && contentHash(current) !== draftMeta.base) {
        throw conflict('the document changed while the draft was generated', {
          path,
          baseWords: draftMeta.baseWords,
          words: countWords(current),
        })
      }
      const next = composeDraft(current, draft, draftMeta.action)
      if (byteLength(next) > STATE_DOC_MAX_BYTES) {
        throw limitExceeded(`${path} exceeds ${STATE_DOC_MAX_BYTES} bytes`)
      }
      const parent = path.split('/').slice(0, -1).join('/')
      if (parent.length > 0) await this.repo.ensureDir(join(this.bookDir(input.bookId), parent))
      await this.repo.writeText(absolute, next)
      await this.writeMeta(input.bookId, { ...meta, updatedAt: iso() })
      await this.removeDocgenFiles(input.bookId, requestId)
      return { path, content: next, words: countWords(next) }
    })
  }

  /** Throw a draft away. Idempotent: the panel may call it after the draft is gone. */
  async discardDocGeneration(input: { bookId: string; requestId: string }): Promise<void> {
    await this.ready()
    await this.requireMeta(input.bookId)
    const requestId = assertRequestId(input.requestId)
    await this.removeDocgenFiles(input.bookId, requestId)
  }

  /** Newest unapplied draft for one document, for the bar in reading mode. */
  async latestDocGeneration(bookId: string, path: string): Promise<DocGenLatest | null> {
    await this.ready()
    const meta = await this.requireMeta(bookId)
    if (bookLayout(meta) !== LAYOUT_V2) return null
    const ids = await this.layerIds(bookId)
    const clean = assertLayerDocPath(path, ids)
    await this.pruneDocgen(bookId)
    const entries = await this.repo.listDir(this.absolute(bookId, DOCGEN_DIR)).catch(() => [])
    let newest: { meta: DocGenMeta; words: number } | null = null
    for (const entry of entries) {
      const match = /^([a-z0-9-]+)\.json$/i.exec(entry.name)
      if (match?.[1] === undefined) continue
      const draftMeta = await this.readDocgenMeta(bookId, match[1])
      if (draftMeta === null || draftMeta.path !== clean) continue
      const raw = await this.repo.readText(
        this.absolute(bookId, draftPath(draftMeta.requestId, 'md')),
      )
      const words = raw === null ? 0 : countWords(unwrapFence(raw))
      if (words === 0) continue
      if (newest === null || draftMeta.createdAt > newest.meta.createdAt) {
        newest = { meta: draftMeta, words }
      }
    }
    if (newest === null) return null
    return {
      requestId: newest.meta.requestId,
      action: newest.meta.action,
      createdAt: newest.meta.createdAt,
      words: newest.words,
    }
  }

  /* ---------------------------------- lore --------------------------------- */

  /** Every lore entry in the book, grouped by directory in path order. */
  async listLore(bookId: string): Promise<LoreEntry[]> {
    await this.ready()
    await this.requireMeta(bookId)
    const root = this.absolute(bookId, LORE_DIR)
    const paths = await this.walkLore(root, '')
    const entries: LoreEntry[] = []
    for (const relative of paths) {
      const entry = await this.loreEntry(bookId, relative)
      if (entry) entries.push(entry)
    }
    return entries.sort(
      (a, b) => a.group.localeCompare(b.group) || a.title.localeCompare(b.title),
    )
  }

  async readLore(bookId: string, path: string): Promise<LoreContent> {
    await this.ready()
    await this.requireMeta(bookId)
    const relative = assertLorePath(path)
    const raw = await this.repo.readText(this.absolute(bookId, relative))
    if (raw === null) throw notFound(`lore entry not found: ${relative}`)
    const { group, name } = splitLorePath(relative)
    const document = parseLoreDocument(raw, name)
    return {
      path: relative,
      group,
      name,
      title: document.title,
      level: document.level,
      aliases: document.aliases,
      words: countWords(document.body),
      summary: summarizeLoreBody(document.body),
      content: document.body,
    }
  }

  /** Create or overwrite one entry. `path` alone edits; group+title creates. */
  async saveLore(input: {
    bookId: string
    path?: string
    group?: string
    title: string
    level?: LoreLevel
    aliases?: string[]
    content: string
  }): Promise<LoreContent> {
    await this.ready()
    const meta = await this.requireMeta(input.bookId)
    const title = input.title.trim()
    if (title.length === 0) throw invalid('title is required')
    const relative = input.path
      ? assertLorePath(input.path)
      : lorePath(input.group ?? '', title)
    const absolute = this.absolute(input.bookId, relative)
    const lockKey = `${input.bookId}\u0000${relative}`
    return this.withLock(lockKey, async () => {
      const level = input.level && ['name', 'brief', 'full'].includes(input.level)
        ? input.level
        : DEFAULT_LORE_LEVEL
      const body = input.content.replace(/\r\n/g, '\n')
      if (byteLength(body) > LORE_MAX_BYTES) {
        throw limitExceeded(`lore entry exceeds ${LORE_MAX_BYTES} bytes`)
      }
      const serialized = serializeLoreDocument({
        title,
        aliases: (input.aliases ?? []).map((alias) => alias.trim()).filter((alias) => alias.length > 0),
        level,
        body,
      })
      await this.repo.ensureDir(join(absolute, '..'))
      await this.repo.writeText(absolute, serialized)
      await this.writeMeta(input.bookId, { ...meta, updatedAt: iso() })
      return this.readLore(input.bookId, relative)
    })
  }

  /**
   * Bulk import of lore entries (cast sheets, setting dumps). Rows are validated and
   * saved one at a time: a bad row lands in `failed`, the rest still import.
   */
  async importLore(input: {
    bookId: string
    text: string
    format?: LoreImportFormat
    /** Fallback group when a row carries none. */
    group?: string
    mode?: 'skip' | 'overwrite'
  }): Promise<LoreImportResult> {
    await this.ready()
    await this.requireMeta(input.bookId)
    const parsed = parseLoreImport(input.text, input.format ?? 'auto')
    const errors = [...parsed.errors]
    const result: LoreImportResult = {
      imported: 0,
      overwritten: 0,
      skipped: 0,
      failed: [],
      errors,
      paths: [],
      format: parsed.format,
    }
    if (parsed.rows.length === 0) {
      errors.push('没有可导入的条目')
      return result
    }
    if (parsed.rows.length > 2000) {
      throw limitExceeded('import exceeds 2000 lore entries')
    }
    const overwrite = input.mode === 'overwrite'
    const fallbackGroup = (input.group ?? '').trim()
    for (const row of parsed.rows) {
      const group = (row.group ?? fallbackGroup).trim()
      const relative = lorePath(group, row.name)
      try {
        const exists = (await this.repo.stat(this.absolute(input.bookId, relative))) !== null
        if (exists && !overwrite) {
          result.skipped += 1
          continue
        }
        await this.saveLore({
          bookId: input.bookId,
          path: relative,
          title: row.title?.trim() || row.name,
          ...(row.level ? { level: row.level } : {}),
          aliases: row.aliases,
          content: row.body,
        })
        if (exists) result.overwritten += 1
        else result.imported += 1
        result.paths.push(relative)
      } catch (cause) {
        result.failed.push({
          name: row.name,
          reason: cause instanceof Error ? cause.message : String(cause),
        })
      }
    }
    return result
  }

  async deleteLore(bookId: string, path: string): Promise<void> {
    await this.ready()
    const meta = await this.requireMeta(bookId)
    const relative = assertLorePath(path)
    const absolute = this.absolute(bookId, relative)
    if ((await this.repo.stat(absolute)) === null) {
      throw notFound(`lore entry not found: ${relative}`)
    }
    await this.repo.remove(absolute)
    await this.writeMeta(bookId, { ...meta, updatedAt: iso() })
  }

  /** Substring search over title, aliases, and body. */
  async searchLore(bookId: string, query: string): Promise<LoreEntry[]> {
    await this.ready()
    const needle = query.trim().toLowerCase()
    if (needle.length === 0) return []
    const entries = await this.listLore(bookId)
    const matches: LoreEntry[] = []
    for (const entry of entries) {
      const haystack = [entry.title, entry.name, ...entry.aliases, entry.summary]
        .join('\n')
        .toLowerCase()
      if (haystack.includes(needle)) {
        matches.push(entry)
        continue
      }
      const full = await this.readLore(bookId, entry.path)
      if (full.content.toLowerCase().includes(needle)) matches.push(entry)
    }
    return matches
  }

  /**
   * Grouped digest for the writing context (§12.4). Degrades level by level when
   * over budget and always reports what was left out — a silent truncation would
   * make the agent believe it saw everything.
   */
  async loreIndex(bookId: string, budgetBytes = 32 * 1024): Promise<string> {
    await this.ready()
    const entries = await this.listLore(bookId)
    if (entries.length === 0) return ''
    const groups = new Map<string, LoreEntry[]>()
    for (const entry of entries) {
      const bucket = groups.get(entry.group) ?? []
      bucket.push(entry)
      groups.set(entry.group, bucket)
    }
    const blocks: string[] = []
    const skipped: Array<{ group: string; count: number }> = []
    let used = 0
    const detail: Record<LoreLevel, number> = { name: 0, brief: 260, full: 1600 }
    for (const [group, items] of groups) {
      const lines: string[] = [`## ${group.length > 0 ? group : '未分组'}`]
      const omitted: string[] = []
      for (const item of items) {
        const allowed = detail[item.level]
        const label = `- ${item.title}${item.aliases.length > 0 ? `（别名：${item.aliases.join('、')}）` : ''}`
        let line = label
        if (allowed > 0) {
          const excerpt = item.level === 'full'
            ? await this.readLore(bookId, item.path).then((full) => full.content.slice(0, allowed))
            : item.summary.slice(0, allowed)
          if (excerpt.trim().length > 0) line += `：${excerpt.replace(/\s+/g, ' ').trim()}`
        }
        const size = byteLength(line) + 1
        if (used + size > budgetBytes) {
          omitted.push(item.title)
          continue
        }
        used += size
        lines.push(line)
      }
      if (omitted.length > 0) {
        lines.push(`- （${omitted.length} 条未注入：${omitted.slice(0, 6).join('、')}${omitted.length > 6 ? '…' : ''}）`)
        skipped.push({ group: group.length > 0 ? group : '未分组', count: omitted.length })
      }
      blocks.push(lines.join('\n'))
    }
    return blocks.join('\n\n')
  }

  private async walkLore(root: string, prefix: string): Promise<string[]> {
    const entries = await this.repo.listDir(root).catch(() => [])
    const found: string[] = []
    for (const entry of entries) {
      const relative = prefix.length > 0 ? `${prefix}/${entry.name}` : entry.name
      if (entry.type === 'directory') {
        found.push(...(await this.walkLore(join(root, entry.name), relative)))
      } else if (/\.md$/i.test(entry.name)) {
        found.push(relative)
      }
    }
    return found
  }

  private async loreEntry(bookId: string, relative: string): Promise<LoreEntry | null> {
    const path = assertLorePath(`${LORE_DIR}/${relative}`)
    const raw = await this.repo.readText(this.absolute(bookId, path))
    if (raw === null) return null
    const { group, name } = splitLorePath(path)
    const document = parseLoreDocument(raw, name)
    return {
      path,
      group,
      name,
      title: document.title,
      level: document.level,
      aliases: document.aliases,
      words: countWords(document.body),
      summary: summarizeLoreBody(document.body),
    }
  }

  /* -------------------------------- export --------------------------------- */

  /** Assemble the manuscript as one Markdown document (§7.5 export scope). */
  async exportBook(input: {
    bookId: string
    scope?: ExportScope
    volume?: string
    chapterId?: string
    format?: ExportFormat
  }): Promise<ExportResult> {
    await this.ready()
    const tree = await this.readTree(input.bookId)
    const title = tree.book.title
    const scope: ExportScope =
      input.scope === 'volume' || input.scope === 'chapter' ? input.scope : 'book'
    /** 卷在导出里的标题：有自己名字就「第 1 卷 · 灯芯」，否则「第1卷」。 */
    const volumeHeading = (volume: VolumeNode): string => {
      if (volume.id.length === 0) return volume.title
      const named = volume.title.trim().length > 0 && volume.title !== volume.id
      return named
        ? `${volumeDisplayNumber(volume.id)} · ${volume.title}`
        : `第${volumeDisplayNumber(volume.id)}卷`
    }
    const allChapters = tree.volumes.flatMap((volume) => volume.chapters)
    const blocks: string[] = []
    let chapters = 0
    let words = 0
    for (const volume of tree.volumes) {
      if (scope === 'volume' && input.volume && volume.id !== input.volume) continue
      const volumes: string[] = []
      for (const node of volume.chapters) {
        if (scope === 'chapter' && input.chapterId && node.id !== input.chapterId) continue
        if (scope === 'volume' && input.volume && volume.id !== input.volume) continue
        const content = await this.readChapter(input.bookId, node.id)
        volumes.push(`## ${node.title}\n\n${content.content.trim()}`)
        chapters += 1
        words += node.words
      }
      if (volumes.length === 0) continue
      blocks.push([`# ${volumeHeading(volume)}`, '', volumes.join('\n\n')].join('\n'))
    }
    const heading = scope === 'book' ? `# ${title}\n\n` : `# ${title}\n\n`
    /*
     * 导出文件叫什么，是作者第一眼看到的东西：整书用书名，单章用这一章的章名，
     * 单卷用卷名（和正文里那个一级标题一致）。「单章导出.md」那种占位名没有任何
     * 信息，下载下来还得自己改。
     */
    const chapter = scope === 'chapter' && input.chapterId
      ? allChapters.find((node) => node.id === input.chapterId)
      : undefined
    const volume = scope === 'volume' && input.volume
      ? tree.volumes.find((item) => item.id === input.volume)
      : undefined
    const name =
      scope === 'book'
        ? title
        : scope === 'chapter'
          ? chapter?.title ?? title
          : volume !== undefined
            ? volumeHeading(volume)
            : title
    const format: ExportFormat =
      input.format === 'txt' || input.format === 'epub' ? input.format : 'md'
    if (format === 'epub') {
      // EPUB is a ZIP: the bytes are binary, so they travel base64-encoded.
      const collected: (EpubChapter & { chapterRel: string })[] = []
      for (const volume of tree.volumes) {
        if (scope === 'volume' && input.volume && volume.id !== input.volume) continue
        for (const node of volume.chapters) {
          if (scope === 'chapter' && input.chapterId && node.id !== input.chapterId) continue
          const content = await this.readChapter(input.bookId, node.id)
          collected.push({
            title: node.title,
            markdown: content.content,
            volume: volume.title,
            chapterRel: node.id,
          })
        }
      }

      // Images are read from the book directory only: a manuscript cannot make the
      // exporter read arbitrary paths, and remote URLs stay as literal text.
      const warnings: string[] = []
      const entryOf = new Map<string, string>() // `${chapterRel}\u0000${src}` → OEBPS path
      const images: EpubImage[] = []
      const readFor = new Map<string, string>() // book-relative path → OEBPS path
      let imageBytes = 0
      for (const chapter of collected) {
        const dir = chapter.chapterRel.replace(/[^/]+$/, '')
        for (const match of chapter.markdown.matchAll(IMAGE_REF)) {
          const src = (match[2] ?? '').trim()
          if (src.length === 0) continue
          if (/^[a-z]+:/i.test(src) || src.startsWith('//')) {
            warnings.push(`图片不是本机文件，未打包：${src}`)
            continue
          }
          const relative = normalizeRelative(dir, src)
          if (!relative) {
            warnings.push(`图片路径越界，未打包：${src}`)
            continue
          }
          const known = readFor.get(relative)
          if (known) {
            entryOf.set(`${chapter.chapterRel}\u0000${src}`, known)
            continue
          }
          const extension = relative.split('.').pop()?.toLowerCase() ?? ''
          const mediaType = EPUB_IMAGE_TYPES[extension]
          if (!mediaType) {
            warnings.push(`不支持的图片格式，未打包：${src}`)
            continue
          }
          if (images.length >= EPUB_IMAGE_MAX_COUNT) {
            warnings.push(`图片数量超过 ${EPUB_IMAGE_MAX_COUNT} 张，后面的未打包`)
            break
          }
          const bytes = await this.repo.readBytes(this.absolute(input.bookId, relative))
          if (bytes === null) {
            warnings.push(`图片不存在，未打包：${src}`)
            continue
          }
          if (bytes.length > EPUB_IMAGE_MAX_BYTES || imageBytes + bytes.length > EPUB_IMAGE_TOTAL_BYTES) {
            warnings.push(`图片过大，未打包：${src}`)
            continue
          }
          imageBytes += bytes.length
          const entry = `images/img-${String(images.length + 1).padStart(4, '0')}.${extension}`
          images.push({ name: entry, mediaType, bytes })
          readFor.set(relative, entry)
          entryOf.set(`${chapter.chapterRel}\u0000${src}`, entry)
        }
      }

      const epub = buildEpub({
        title: scope === 'book' ? title : `${title} · ${name}`,
        author: tree.book.author,
        locale: localeOfTree(tree),
        chapters: collected.map(({ chapterRel: _rel, ...rest }) => rest),
        ...(images.length > 0 ? { images } : {}),
        resolveImage: (src, _chapter, index) =>
          entryOf.get(`${collected[index]?.chapterRel ?? ''}\u0000${src}`) ?? null,
      })
      return {
        filename: `${sanitizeTitle(name)}.epub`,
        content: Buffer.from(epub.bytes).toString('base64'),
        encoding: 'base64',
        chapters: collected.length,
        words: epub.words,
        ...(warnings.length > 0 ? { warnings: [...new Set(warnings)].slice(0, 20) } : {}),
      }
    }
    const markdown = `${heading}${blocks.join('\n\n')}\n`
    return {
      filename: `${sanitizeTitle(name)}.${format}`,
      content: format === 'txt' ? toPlainText(markdown) : markdown,
      encoding: 'text',
      chapters,
      words,
    }
  }

  /* --------------------------------- beats --------------------------------- */

  /** Read the beats (细纲) of one chapter; `exists: false` is a normal empty state. */
  async readBeats(bookId: string, chapterId: string): Promise<BeatsContent> {
    await this.ready()
    const rel = assertChapterPath(chapterId)
    if ((await this.repo.stat(this.absolute(bookId, rel))) === null) {
      throw notFound(`chapter not found: ${rel}`)
    }
    const meta = await this.requireMeta(bookId)
    const path = beatsPath(rel, bookLayout(meta))
    const content = (await this.repo.readText(this.absolute(bookId, path))) ?? ''
    return {
      chapterId: rel,
      path,
      content,
      words: countWords(content),
      exists: content.length > 0,
    }
  }

  /**
   * The cover the writing agent last left in `<book>/.motai/covers/`.
   *
   * The agent cannot hand bytes back through a chat answer, so the draft is a file
   * and this is the pickup point: newest `.svg` (source text, a few KB) or raster
   * (base64, downscaled by the browser before it is adopted). The directory is
   * derived data, so an empty or missing one is not an error — it just means "no
   * draft yet", which is what the client polls for.
   */
  async readCoverDraft(bookId: string): Promise<CoverDraft> {
    await this.ready()
    await this.requireMeta(bookId)
    const dir = this.absolute(bookId, COVERS_DIR)
    const entries = await this.repo.listDir(dir).catch(() => [])
    const candidates: { name: string; kind: 'svg' | 'image'; mtimeMs: number; size: number }[] = []
    for (const entry of entries) {
      if (entry.type !== 'file') continue
      const kind = coverKindOf(entry.name)
      if (!kind) continue
      const info = await this.repo.stat(join(dir, entry.name))
      if (!info || info.size === 0 || info.size > COVER_UPLOAD_MAX_BYTES) continue
      candidates.push({ name: entry.name, kind, mtimeMs: info.mtimeMs, size: info.size })
    }
    // Newest first, and a candidate that turns out not to *be* a cover (a truncated
    // `.svg`, a re-encoded `.png` with no magic) is skipped rather than reported as
    // "no draft" — otherwise one bad file blinds the pickup for every later draw.
    candidates.sort((left, right) => right.mtimeMs - left.mtimeMs)
    for (const candidate of candidates) {
      const absolute = join(dir, candidate.name)
      const url =
        candidate.kind === 'svg'
          ? await this.coverSvgUrl(absolute)
          : await this.coverImageUrl(absolute, candidate.name)
      if (!url) continue
      return {
        exists: true,
        path: `${COVERS_DIR}/${candidate.name}`,
        kind: candidate.kind,
        url,
        bytes: candidate.size,
        updatedAt: new Date(candidate.mtimeMs).toISOString(),
      }
    }
    return { exists: false }
  }

  /** SVG travel as their source: no base64 bloat, and still readable in git. */
  private async coverSvgUrl(absolute: string): Promise<string | null> {
    const text = await this.repo.readText(absolute)
    if (!text) return null
    const body = text.replace(/^\uFEFF/, '').trim()
    if (!body.startsWith('<svg')) return null
    // Rendered through `<img>`, where scripts never run — but the cover is stored in
    // `book.json` and may be drawn by something less careful later, so refuse it here
    // rather than depend on every future caller.
    if (/<script|foreignObject|\son[a-z]+\s*=/i.test(body)) return null
    const url = `data:image/svg+xml;utf8,${encodeURIComponent(body)}`
    // Measured on the *data URL*, not the source: that is what `book.json` stores and
    // what `normalizeCover` caps, so anything served here is also savable. Checking
    // the source instead would let a draft through that fails at "保存".
    if (url.length > COVER_MAX_CHARS) return null
    return url
  }

  /** Raster drafts go over as base64; the client resizes before adopting. */
  private async coverImageUrl(absolute: string, name: string): Promise<string | null> {
    const mime = MIME_BY_EXT[extname(name).toLowerCase()]
    if (!mime) return null
    const bytes = await this.repo.readBytes(absolute)
    if (!bytes || bytes.byteLength === 0) return null
    return `data:${mime};base64,${Buffer.from(bytes).toString('base64')}`
  }

  /**
   * Whole-book beats overview: which chapters are planned and what the plan starts
   * with. Beats files are small (≤32 KiB) so reading them all beats a stale index.
   */
  async beatsOverview(bookId: string): Promise<BeatsOverview> {
    await this.ready()
    const tree = await this.readTree(bookId)
    const layout = bookLayout(tree.book)
    const rows: BeatsOverviewRow[] = []
    let planned = 0
    let words = 0
    for (const volume of tree.volumes) {
      for (const chapter of volume.chapters) {
        words += chapter.words
        const path = beatsPath(chapter.id, layout)
        const content = (await this.repo.readText(this.absolute(bookId, path))) ?? ''
        const beatsWords = countWords(content)
        if (beatsWords > 0) planned += 1
        rows.push({
          chapterId: chapter.id,
          title: chapter.title,
          volume: volume.title,
          words: chapter.words,
          beatsWords,
          excerpt: summarizeLoreBody(content, 80),
        })
      }
    }
    return { rows, chapters: rows.length, planned, words }
  }

  /** Chapter ids (paths) that already have beats, for the tree's `beats` flag. */
  async listBeats(bookId: string): Promise<string[]> {
    await this.ready()
    const meta = await this.requireMeta(bookId)
    const root = join(this.bookDir(bookId), ...beatsDir(bookLayout(meta)).split('/'))
    const relative = await this.walkLore(root, '')
    return relative.map((path) => `${CHAPTERS_DIR}/${path}`)
  }

  async saveBeats(input: {
    bookId: string
    chapterId: string
    content: string
  }): Promise<BeatsContent> {
    await this.ready()
    const rel = assertChapterPath(input.chapterId)
    if ((await this.repo.stat(this.absolute(input.bookId, rel))) === null) {
      throw notFound(`chapter not found: ${rel}`)
    }
    if (byteLength(input.content) > BEATS_MAX_BYTES) {
      throw limitExceeded(`beats exceed ${BEATS_MAX_BYTES} bytes`)
    }
    const meta = await this.requireMeta(input.bookId)
    const path = beatsPath(rel, bookLayout(meta))
    const absolute = this.absolute(input.bookId, path)
    if (input.content.trim().length === 0) {
      await this.repo.remove(absolute)
      return { chapterId: rel, path, content: '', words: 0, exists: false }
    }
    const beatsRoot = beatsDir(bookLayout(meta))
    await this.repo.ensureDir(
      join(this.bookDir(input.bookId), beatsRoot, ...path.split('/').slice(2, -1)),
    )
    await this.repo.writeText(absolute, input.content)
    return {
      chapterId: rel,
      path,
      content: input.content,
      words: countWords(input.content),
      exists: true,
    }
  }

  /* ------------------------------- write side ------------------------------ */

  async createBook(input: CreateBookInput): Promise<{ book: BookMeta; tree: BookTree }> {
    await this.ready()
    const title = input.title?.trim()
    if (!title) throw invalid('title is required')
    assertBookTitle(title)
    // Validated before the first directory is made: a malformed brief is a client
    // bug, and a bug must not leave a half-created book behind.
    const guide = input.guide === undefined ? undefined : normalizeGuide(input.guide)
    const locale = input.locale === 'en' ? 'en' : 'zh'
    const serialStatus =
      input.serialStatus === undefined ? 'serial' : parseSerialStatus(input.serialStatus)
    const plannedChapters = parsePlannedChapters(input.plannedChapters)
    const id = newBookId()
    const dir = this.bookDir(id)
    const now = iso()
    const order =
      (await this.allMetas()).reduce((max, meta) => Math.max(max, meta.order), 0) + 1
    const meta: BookMeta = {
      schemaVersion: LAYOUT_V2,
      id,
      title,
      author: (input.author ?? '').trim(),
      summary: (input.summary ?? '').slice(0, BOOK_SUMMARY_MAX),
      tags: normalizeTags(input.tags),
      ...(() => {
        const cover = normalizeCover(input.cover)
        return cover ? { cover } : {}
      })(),
      ...(serialStatus !== 'serial' ? { serialStatus } : {}),
      ...(plannedChapters !== undefined ? { plannedChapters } : {}),
      coverColor: COVER_COLORS[order % COVER_COLORS.length] ?? COVER_COLORS[0]!,
      order,
      createdAt: now,
      updatedAt: now,
    }
    await this.repo.ensureDir(join(dir, CHAPTERS_DIR, DEFAULT_VOLUME))
    for (const relative of SKELETON_DIRS) {
      await this.repo.ensureDir(join(dir, ...relative.split('/')))
    }
    await this.repo.ensureDir(join(dir, PRIVATE_DIR))
    // Made up front: the agent is later told to save a cover here, and a path that
    // does not exist yet is the usual reason a drawing lands somewhere else.
    await this.repo.ensureDir(join(dir, COVERS_DIR))
    await this.repo.writeText(join(dir, BOOK_META_FILE), `${JSON.stringify(meta, null, 2)}\n`)
    await this.repo.writeText(join(dir, '.gitignore'), BOOK_GITIGNORE)
    await this.writeSkeleton(id, locale, title)
    if (guide !== undefined) {
      await this.repo.writeText(
        this.absolute(id, GUIDE_FILE),
        `${JSON.stringify({ version: 1, locale, createdAt: now, guide }, null, 2)}\n`,
      )
    }
    await this.createChapter({
      bookId: id,
      volume: DEFAULT_VOLUME,
      title: firstChapterTitle(locale),
      locale,
    })
    await this.updateState((state) => ({ ...state, lastBookId: id }))
    const tree = await this.readTree(id)
    return { book: meta, tree }
  }

  /**
   * Write the v2 seed documents: `README.md` navigation first, then the six layers.
   *
   * Runs once per book. Every file is a skeleton with hints, never example content,
   * because an example the author did not write would be read back as a fact.
   */
  private async writeSkeleton(bookId: string, locale: 'zh' | 'en', title: string): Promise<void> {
    const dir = this.bookDir(bookId)
    for (const file of await this.skeletonFiles(locale, title)) {
      const segments = file.path.split('/')
      const parent = segments.slice(0, -1)
      if (parent.length > 0) await this.repo.ensureDir(join(dir, ...parent))
      await this.repo.writeText(join(dir, ...segments), file.content)
    }
  }

  /**
   * Create a book from an existing manuscript (v0.3 §7.5). The split was previewed
   * by the client with the same rule; this call is the single write, so a failed
   * import leaves nothing behind but an incomplete directory the shelf ignores.
   */
  async importBook(input: ImportBookInput): Promise<ImportResult> {
    await this.ready()
    const title = input.title?.trim()
    if (!title) throw invalid('title is required')
    const locale = input.locale === 'en' ? 'en' : 'zh'
    const decoded = decodeManuscript(input.bytes)
    const split = splitManuscript(
      decoded.text,
      importPattern(input.patternId),
      input.volumes !== false,
      titleFromFileName(input.fileName),
    )
    if (split.chapters.length === 0) throw invalid('the manuscript is empty')
    if (split.chapters.length > IMPORT_MAX_CHAPTERS) {
      throw limitExceeded(`import exceeds ${IMPORT_MAX_CHAPTERS} chapters`)
    }
    for (const chapter of split.chapters) {
      if (byteLength(chapter.body) > CHAPTER_MAX_BYTES) {
        throw limitExceeded(`chapter is larger than ${CHAPTER_MAX_BYTES} bytes: ${chapter.title}`)
      }
    }

    const id = newBookId()
    const dir = this.bookDir(id)
    const now = iso()
    const order = (await this.allMetas()).reduce((max, meta) => Math.max(max, meta.order), 0) + 1
    const meta: BookMeta = {
      schemaVersion: LAYOUT_V2,
      id,
      title,
      author: (input.author ?? '').trim(),
      summary: '',
      coverColor: COVER_COLORS[order % COVER_COLORS.length] ?? COVER_COLORS[0]!,
      order,
      createdAt: now,
      updatedAt: now,
    }
    await this.repo.ensureDir(join(dir, CHAPTERS_DIR, DEFAULT_VOLUME))
    for (const relative of SKELETON_DIRS) {
      await this.repo.ensureDir(join(dir, ...relative.split('/')))
    }
    await this.repo.ensureDir(join(dir, PRIVATE_DIR))
    // Made up front: the agent is later told to save a cover here, and a path that
    // does not exist yet is the usual reason a drawing lands somewhere else.
    await this.repo.ensureDir(join(dir, COVERS_DIR))
    await this.repo.writeText(join(dir, BOOK_META_FILE), `${JSON.stringify(meta, null, 2)}\n`)
    await this.repo.writeText(join(dir, '.gitignore'), BOOK_GITIGNORE)
    await this.writeSkeleton(id, locale, title)
    // The imported chapter list belongs in the outline, above the skeleton's hints.
    await this.repo.writeText(
      join(dir, 'plot', 'outline.md'),
      outlineFromImport(title, split.chapters, locale),
    )

    // Chapters outside any volume heading land in vol-01, so real volumes start after it.
    const unfiled = split.chapters.some((chapter) => chapter.volume.length === 0)
    let nextVolume = unfiled ? 2 : 1
    const volumeIds = new Map<string, string>()
    const counters = new Map<string, number>()
    // Stats are collected and written once: `patchStats` rewrites the whole JSON, so
    // calling it per chapter turns a 1500-chapter import into quadratic disk writes.
    const stats: Record<string, StatsEntry> = {}
    for (const chapter of split.chapters) {
      let volumeId = DEFAULT_VOLUME
      if (chapter.volume.length > 0) {
        const known = volumeIds.get(chapter.volume)
        if (known) {
          volumeId = known
        } else {
          volumeId = `vol-${String(nextVolume).padStart(2, '0')}`
          nextVolume += 1
          volumeIds.set(chapter.volume, volumeId)
          await this.repo.ensureDir(join(dir, CHAPTERS_DIR, volumeId))
        }
      }
      const number = (counters.get(volumeId) ?? 0) + 1
      counters.set(volumeId, number)
      const rel = `${CHAPTERS_DIR}/${volumeId}/${chapterFileName(number, chapter.title)}`
      const body = chapter.body.length > 0 ? `${chapter.body}\n` : ''
      // Written directly: `saveChapter` would bump `updatedAt` and re-lock per chapter.
      const absolute = this.absolute(id, rel)
      await this.repo.writeText(absolute, body)
      const stat = await this.repo.stat(absolute)
      stats[rel] = { words: chapter.words, mtimeMs: stat?.mtimeMs ?? Date.now(), status: 'draft' }
    }
    await this.writeStats(id, stats)

    await this.writeMeta(id, meta)
    await this.updateState((state) => ({ ...state, lastBookId: id }))
    await this.readTree(id)
    return {
      book: meta,
      chapterCount: split.chapters.length,
      volumeCount: volumeIds.size,
      words: split.words,
      encoding: decoded.encoding,
      warnings: [...decoded.warnings, ...split.warnings],
    }
  }

  async updateBook(input: UpdateBookInput): Promise<BookMeta> {
    await this.ready()
    const meta = await this.requireMeta(input.bookId)
    const cover = normalizeCover(input.cover)
    const nextTitle =
      input.title === undefined ? meta.title : input.title.trim() || meta.title
    // Imported books may carry a filename with punctuation this form never writes.
    // Keep them editable: only a title the author actually changes is re-checked.
    if (input.title !== undefined && nextTitle !== meta.title) assertBookTitle(nextTitle)
    const next: BookMeta = {
      ...meta,
      title: nextTitle,
      author: input.author === undefined ? meta.author : input.author.trim(),
      summary:
        input.summary === undefined ? meta.summary : input.summary.slice(0, BOOK_SUMMARY_MAX),
      tags: input.tags === undefined ? (meta.tags ?? []) : normalizeTags(input.tags),
      updatedAt: iso(),
    }
    if (input.serialStatus !== undefined) {
      const serialStatus = parseSerialStatus(input.serialStatus)
      // `serial` is the default, so storing it as "absent" keeps old files clean
      // and lets a book switch back from 完结/暂停 without a stale field.
      if (serialStatus === 'serial') delete next.serialStatus
      else next.serialStatus = serialStatus
    }
    if (input.plannedChapters !== undefined) {
      const plannedChapters = parsePlannedChapters(input.plannedChapters)
      if (plannedChapters === undefined) delete next.plannedChapters
      else next.plannedChapters = plannedChapters
    }
    if (cover === null) delete next.cover
    else if (cover) next.cover = cover
    if (!next.title) throw invalid('title is required')
    await this.writeMeta(input.bookId, next)
    return next
  }

  /**
   * Pin (or release) the model this book writes with.
   *
   * `null` puts the book back on the default. Never touches the profile default:
   * that one belongs to the settings page, so a book can be switched for one
   * difficult chapter without silently changing what the next book starts with.
   */
  async setBookModel(
    bookId: string,
    selection: MotaiModelSelection | null,
  ): Promise<BookMeta> {
    await this.ready()
    const meta = await this.requireMeta(bookId)
    if (sameModelSelection(meta.model ?? null, selection)) return meta
    const next: BookMeta = { ...meta, updatedAt: iso() }
    if (selection === null) delete next.model
    else next.model = selection
    await this.writeMeta(bookId, next)
    return next
  }

  /**
   * Take a directory that already holds a manuscript and make it a book again.
   *
   * This is the one repair the shelf offers when a directory cannot be listed: the
   * writer renamed the folder after creating the book, a text editor saved a broken
   * `book.json`, or a copy of a book was dropped into the library. The directory name
   * wins — it is where the files actually are — so the metadata is rewritten to match
   * it, and whatever the old `book.json` said is carried over field by field. The
   * manuscript is never touched: chapter files, beats, lore and covers stay exactly
   * where they were.
   *
   * The book's writing session is moved to the new id, so adopting a renamed folder
   * does not silently strand the conversation the writer has been having about it.
   */
  async adoptBook(dir: string): Promise<{ book: BookMeta; tree: BookTree }> {
    await this.ready()
    if (!isBookDirName(dir)) throw invalid('not a book directory name')
    const absolute = join(this.libraryRoot, dir)
    const info = await this.repo.stat(absolute)
    if (!info || info.type !== 'directory') throw notFound(`no such directory: ${dir}`)

    const previous = await this.readMeta(dir)
    const now = iso()
    const order =
      previous?.order ??
      (await this.allMetas()).reduce((max, meta) => Math.max(max, meta.order), 0) + 1
    const title = previous?.title?.trim() || dir
    // A folder that still carries `setting/` is a v1 book somebody moved; anything
    // else (a copy, a renamed folder, a hand-made manuscript) is seeded with the v2
    // layered skeleton. The manuscript itself is never touched either way.
    const legacy = (await this.repo.stat(join(absolute, SETTING_DIR))) !== null
    const layout: 1 | 2 = legacy ? 1 : LAYOUT_V2
    const meta: BookMeta = {
      schemaVersion: layout,
      id: dir,
      title,
      author: previous?.author ?? '',
      summary: previous?.summary ?? '',
      tags: previous?.tags ?? [],
      ...(previous?.cover ? { cover: previous.cover } : {}),
      coverColor: previous?.coverColor ?? COVER_COLORS[order % COVER_COLORS.length] ?? COVER_COLORS[0]!,
      order,
      createdAt: previous?.createdAt ?? now,
      updatedAt: now,
      ...(previous?.volumeTitles ? { volumeTitles: previous.volumeTitles } : {}),
      ...(previous?.model ? { model: previous.model } : {}),
    }

    // A moved book may be missing the folders a book normally has; make them so the
    // tree, stats and cover pickup all work from here on. Only files that are
    // missing get written, so an adopted v1 book keeps its own documents; the
    // language just has to be sane — a Chinese title gets the Chinese skeleton.
    const locale = /[\u4e00-\u9fff]/.test(title) ? 'zh' : 'en'
    await this.repo.ensureDir(join(absolute, CHAPTERS_DIR, DEFAULT_VOLUME))
    await this.repo.ensureDir(join(absolute, PRIVATE_DIR))
    await this.repo.ensureDir(join(absolute, COVERS_DIR))
    await this.writeMeta(dir, meta)
    if (layout === LAYOUT_V2) {
      for (const relative of SKELETON_DIRS) {
        await this.repo.ensureDir(join(absolute, ...relative.split('/')))
      }
      for (const file of await this.skeletonFiles(locale, title)) {
        const segments = file.path.split('/')
        const path = join(absolute, ...segments)
        if (segments.length > 1) {
          await this.repo.ensureDir(join(absolute, ...segments.slice(0, -1)))
        }
        if ((await this.repo.stat(path)) === null) await this.repo.writeText(path, file.content)
      }
    } else {
      const template = TEMPLATES[locale]
      await this.repo.ensureDir(join(absolute, SETTING_DIR, 'lore'))
      for (const [name, content] of [
        ['outline.md', template.outline],
        ['progress.md', template.progress],
        ['character-states.md', template.characterStates],
      ] as const) {
        const path = join(absolute, SETTING_DIR, name)
        if ((await this.repo.stat(path)) === null) {
          await this.repo.writeText(path, content)
        }
      }
    }

    if (previous && previous.id !== dir) {
      // The old id's session cannot be reused: a session is created with the book
      // directory as its cwd, and that path is gone the moment the folder was
      // renamed — keeping the binding would hand every later request to a workspace
      // that no longer exists. So the binding is dropped and the next writing
      // request opens a fresh session in the adopted folder; the old conversation is
      // still in the session list.
      await this.updateState((current) => {
        const oldId = previous.id
        const sessions = { ...current.sessions }
        delete sessions[oldId]
        delete sessions[dir]
        return {
          ...current,
          sessions,
          lastBookId: current.lastBookId === oldId ? dir : current.lastBookId,
        }
      })
    }

    return { book: meta, tree: await this.readTree(dir) }
  }

  async deleteBook(bookId: string): Promise<void> {
    await this.ready()
    await this.requireMeta(bookId)
    await this.repo.remove(this.bookDir(bookId))
    await this.updateState((state) => {
      if (state.lastBookId !== bookId) return state
      const sessions = { ...(state.sessions ?? {}) }
      delete sessions[bookId]
      return { lastBookId: null, sessions }
    })
  }

  async createChapter(input: CreateChapterInput): Promise<ChapterNode> {
    await this.ready()
    const meta = await this.requireMeta(input.bookId)
    const scanned = await this.scanChapters(input.bookId)
    const nextNumber = scanned.reduce((max, chapter) => Math.max(max, chapter.number), 0) + 1
    const volume = input.volume ? sanitizeVolume(input.volume) : this.defaultVolume(scanned)
    const locale = input.locale === 'en' ? 'en' : 'zh'
    const title = input.title?.trim() || (locale === 'en' ? `Chapter ${nextNumber}` : `第${nextNumber}章`)
    const name = chapterFileName(nextNumber, title)
    const id = `${CHAPTERS_DIR}/${volume}/${name}`
    const absolute = this.absolute(input.bookId, id)
    await this.repo.ensureDir(join(this.bookDir(input.bookId), CHAPTERS_DIR, volume))
    await this.repo.writeText(absolute, '')
    const stat = await this.repo.stat(absolute)
    await this.patchStats(input.bookId, id, {
      words: 0,
      mtimeMs: stat?.mtimeMs ?? Date.now(),
    })
    await this.writeMeta(input.bookId, { ...meta, updatedAt: iso() })
    return {
      id,
      title: parseChapterFileName(name)?.title ?? title,
      number: nextNumber,
      words: 0,
      status: 'draft',
    }
  }

  async saveChapter(input: SaveChapterInput): Promise<SaveChapterResult> {
    await this.ready()
    const rel = assertChapterPath(input.chapterId)
    if (byteLength(input.content) > CHAPTER_MAX_BYTES) {
      throw limitExceeded(`chapter exceeds ${CHAPTER_MAX_BYTES} bytes`)
    }
    const lockKey = `${input.bookId}\u0000${rel}`
    return this.withLock(lockKey, async () => {
      const meta = await this.requireMeta(input.bookId)
      const absolute = this.absolute(input.bookId, rel)
      const current = await this.repo.readText(absolute)
      const currentEtag = current === null ? null : hash(current)
      if (!input.force && input.etag != null && input.etag !== currentEtag) {
        throw conflict('chapter changed elsewhere', {
          etag: currentEtag,
          content: current ?? '',
        })
      }
      const changed = input.content !== (current ?? '')
      await this.repo.writeText(absolute, input.content)
      const stat = await this.repo.stat(absolute)
      const words = countWords(input.content)
      // Text that changed reopens the chapter; a ⌘S with nothing to write keeps it
      // settled (otherwise saving twice would silently undo a 「完成」).
      const saved = await this.patchStats(input.bookId, rel, {
        words,
        mtimeMs: stat?.mtimeMs ?? Date.now(),
        ...(changed ? { status: 'draft' as const } : {}),
      })
      const updatedAt = iso()
      await this.writeMeta(input.bookId, { ...meta, updatedAt })
      return { etag: hash(input.content), words, updatedAt, status: saved.status }
    })
  }

  async renameChapter(input: {
    bookId: string
    chapterId: string
    title: string
  }): Promise<ChapterNode> {
    await this.ready()
    const rel = assertChapterPath(input.chapterId)
    const oldName = rel.split('/').pop() ?? ''
    const parsed = parseChapterFileName(oldName)
    if (!parsed) throw invalid(`not a chapter file: ${rel}`)
    const name = chapterFileName(parsed.number, input.title)
    const nextRel = rel.replace(/[^/]+$/, name)
    const absolute = this.absolute(input.bookId, rel)
    if (await this.repo.stat(absolute) === null) throw notFound(`chapter not found: ${rel}`)
    if (nextRel !== rel) {
      const target = this.absolute(input.bookId, nextRel)
      if (await this.repo.stat(target)) throw conflict(`chapter already exists: ${nextRel}`)
      await this.repo.rename(absolute, target)
      await this.moveBeats(input.bookId, rel, nextRel)
      await this.moveStats(input.bookId, rel, nextRel)
      await this.movePublishRecord(input.bookId, rel, nextRel)
    }
    const meta = await this.requireMeta(input.bookId)
    await this.writeMeta(input.bookId, { ...meta, updatedAt: iso() })
    const stats = await this.readStats(input.bookId)
    return {
      id: nextRel,
      title: parseChapterFileName(name)?.title ?? input.title,
      number: parsed.number,
      words: stats[nextRel]?.words ?? 0,
      status: stats[nextRel]?.status ?? 'draft',
    }
  }

  /** Move a chapter to another volume, then compact both volumes' numbers. */
  async moveChapter(input: {
    bookId: string
    chapterId: string
    volume: string
  }): Promise<ChapterNode> {
    await this.ready()
    const rel = assertChapterPath(input.chapterId)
    const meta = await this.requireMeta(input.bookId)
    const so = await this.scanChapters(input.bookId)
    const source = so.find((chapter) => chapter.id === rel)
    if (!source) throw notFound(`chapter not found: ${rel}`)
    const target = sanitizeVolume(input.volume)
    if (target === source.volumeId) {
      const tree = await this.readTree(input.bookId)
      const node = tree.volumes
        .flatMap((volume) => volume.chapters)
        .find((chapter) => chapter.id === rel)
      if (!node) throw notFound(`chapter not found: ${rel}`)
      return node
    }
    const fileName = rel.split('/').pop() ?? ''
    const nextRel = `${CHAPTERS_DIR}/${target}/${fileName}`
    if ((await this.repo.stat(this.absolute(input.bookId, nextRel))) !== null) {
      throw conflict(`chapter already exists in ${target}: ${fileName}`)
    }
    await this.repo.ensureDir(join(this.bookDir(input.bookId), CHAPTERS_DIR, target))
    await this.repo.rename(this.absolute(input.bookId, rel), this.absolute(input.bookId, nextRel))
    await this.moveBeats(input.bookId, rel, nextRel)
    await this.moveStats(input.bookId, rel, nextRel)
    await this.movePublishRecord(input.bookId, rel, nextRel)
    await this.renumberVolume(input.bookId, target)
    if (source.volumeId.length > 0) await this.renumberVolume(input.bookId, source.volumeId)
    await this.writeMeta(input.bookId, { ...meta, updatedAt: iso() })
    const tree = await this.readTree(input.bookId)
    const node = tree.volumes
      .filter((volume) => volume.id === target)
      .flatMap((volume) => volume.chapters)
      .find((chapter) => chapter.title === source.title)
    if (!node) throw notFound(`chapter not found after move: ${nextRel}`)
    return node
  }

  /** Renumber chapters sequentially (whole book or one volume) without touching text. */
  async renumberChapters(input: {
    bookId: string
    volume?: string
  }): Promise<{ renamed: number }> {
    await this.ready()
    const meta = await this.requireMeta(input.bookId)
    const scanned = await this.scanChapters(input.bookId)
    const volumes = new Set(scanned.map((chapter) => chapter.volumeId))
    const targets = input.volume ? [sanitizeVolume(input.volume)] : [...volumes]
    let renamed = 0
    for (const volumeId of targets) renamed += await this.renumberVolume(input.bookId, volumeId)
    await this.writeMeta(input.bookId, { ...meta, updatedAt: iso() })
    return { renamed }
  }

  /** Swap a chapter with its neighbour inside the volume (the tree's 上移/下移). */
  /** Give a volume a display title (Chinese allowed); an empty title clears it. */
  async renameVolume(input: {
    bookId: string
    volume: string
    title: string
  }): Promise<BookTree> {
    await this.ready()
    const volume = sanitizeVolume(input.volume)
    const meta = await this.requireMeta(input.bookId)
    const titles = { ...(meta.volumeTitles ?? {}) }
    const title = input.title.trim().slice(0, 60)
    if (title.length === 0) delete titles[volume]
    else titles[volume] = title
    await this.writeMeta(input.bookId, { ...meta, volumeTitles: titles, updatedAt: iso() })
    return this.readTree(input.bookId)
  }

  /**
   * Remove a volume. A volume that still holds chapters must name a `mergeInto`
   * target: deleting prose is never a side effect of tidying the structure.
   */
  async deleteVolume(input: {
    bookId: string
    volume: string
    mergeInto?: string
  }): Promise<BookTree> {
    await this.ready()
    if (!input.volume.trim()) throw invalid('the ungrouped root cannot be deleted')
    const volume = sanitizeVolume(input.volume)
    const meta = await this.requireMeta(input.bookId)
    const scanned = await this.scanChapters(input.bookId)
    const inVolume = scanned.filter((chapter) => chapter.volumeId === volume)
    const target = input.mergeInto ? sanitizeVolume(input.mergeInto) : null
    if (target === volume) throw invalid('cannot merge a volume into itself')
    if (inVolume.length > 0 && !target) {
      throw conflict(`volume still has ${inVolume.length} chapters: merge them first`)
    }
    if (target) {
      await this.repo.ensureDir(join(this.bookDir(input.bookId), CHAPTERS_DIR, target))
      let number = scanned
        .filter((chapter) => chapter.volumeId === target)
        .reduce((max, chapter) => Math.max(max, chapter.number), 0)
      for (const chapter of inVolume) {
        number += 1
        const rel = `${CHAPTERS_DIR}/${target}/${chapterFileName(number, chapter.title)}`
        await this.repo.rename(this.absolute(input.bookId, chapter.id), this.absolute(input.bookId, rel))
        await this.moveBeats(input.bookId, chapter.id, rel)
        await this.moveStats(input.bookId, chapter.id, rel)
        await this.movePublishRecord(input.bookId, chapter.id, rel)
      }
      await this.renumberVolume(input.bookId, target)
    }
    await this.repo.remove(join(this.bookDir(input.bookId), CHAPTERS_DIR, volume))
    const titles = { ...(meta.volumeTitles ?? {}) }
    delete titles[volume]
    await this.writeMeta(input.bookId, { ...meta, volumeTitles: titles, updatedAt: iso() })
    return this.readTree(input.bookId)
  }

  /**
   * Place a chapter at an explicit position (drag & drop). `index` counts the target
   * volume's chapters *after* the chapter itself is removed, so dropping "before
   * chapter N" means the index that chapter will have afterwards.
   */
  async moveChapterTo(input: {
    bookId: string
    chapterId: string
    volume: string
    index: number
  }): Promise<{ tree: BookTree; chapterId: string }> {
    await this.ready()
    const rel = assertChapterPath(input.chapterId)
    const meta = await this.requireMeta(input.bookId)
    const target = sanitizeVolume(input.volume)
    const scanned = await this.scanChapters(input.bookId)
    const source = scanned.find((chapter) => chapter.id === rel)
    if (!source) throw notFound(`chapter not found: ${rel}`)
    const inTarget = scanned
      .filter((chapter) => chapter.volumeId === target)
      .sort((a, b) => a.number - b.number)
    let movedId = rel
    if (source.volumeId !== target) {
      await this.repo.ensureDir(join(this.bookDir(input.bookId), CHAPTERS_DIR, target))
      const number =
        inTarget.reduce((max, chapter) => Math.max(max, chapter.number), 0) + 1
      movedId = `${CHAPTERS_DIR}/${target}/${chapterFileName(number, source.title)}`
      await this.repo.rename(this.absolute(input.bookId, rel), this.absolute(input.bookId, movedId))
      await this.moveBeats(input.bookId, rel, movedId)
      await this.moveStats(input.bookId, rel, movedId)
      await this.movePublishRecord(input.bookId, rel, movedId)
    }
    const order = inTarget.map((chapter) => chapter.id).filter((id) => id !== rel)
    const at = Number.isInteger(input.index)
      ? Math.max(0, Math.min(order.length, input.index))
      : order.length
    order.splice(at, 0, movedId)
    await this.renumberVolumeWithOrder(input.bookId, target, order)
    if (source.volumeId !== target) await this.renumberVolume(input.bookId, source.volumeId)
    await this.writeMeta(input.bookId, { ...meta, updatedAt: iso() })
    // The file is renamed by the compaction above, so report where the chapter ended up:
    // the caller keeps its selection instead of the editor jumping to chapter one.
    const chapterId = `${CHAPTERS_DIR}/${target}/${chapterFileName(at + 1, source.title)}`
    return { tree: await this.readTree(input.bookId), chapterId }
  }

  async reorderChapter(input: {
    bookId: string
    chapterId: string
    delta: -1 | 1
  }): Promise<ChapterNode> {
    await this.ready()
    const meta = await this.requireMeta(input.bookId)
    const rel = assertChapterPath(input.chapterId)
    const scanned = await this.scanChapters(input.bookId)
    const mine = scanned.find((chapter) => chapter.id === rel)
    if (!mine) throw notFound(`chapter not found: ${rel}`)
    const siblings = scanned
      .filter((chapter) => chapter.volumeId === mine.volumeId)
      .sort((a, b) => a.number - b.number)
    const index = siblings.findIndex((chapter) => chapter.id === rel)
    const target = index + input.delta
    if (target < 0 || target >= siblings.length) {
      const tree = await this.readTree(input.bookId)
      const node = tree.volumes
        .flatMap((volume) => volume.chapters)
        .find((chapter) => chapter.id === rel)
      if (!node) throw notFound(`chapter not found: ${rel}`)
      return node
    }
    const order = siblings.slice()
    const swap = order[index] as ScannedChapter
    order[index] = order[target] as ScannedChapter
    order[target] = swap
    await this.renumberVolumeWithOrder(
      input.bookId,
      mine.volumeId,
      order.map((chapter) => chapter.id),
    )
    await this.writeMeta(input.bookId, { ...meta, updatedAt: iso() })
    const tree = await this.readTree(input.bookId)
    const list = tree.volumes
      .filter((volume) => volume.id === mine.volumeId)
      .flatMap((volume) => volume.chapters)
    const moved = list[target]
    if (!moved) throw notFound(`chapter not found after reorder: ${rel}`)
    return moved
  }

  private async renumberVolume(bookId: string, volumeId: string): Promise<number> {
    const scanned = await this.scanChapters(bookId)
    const order = scanned
      .filter((chapter) => chapter.volumeId === volumeId)
      .sort((a, b) => a.number - b.number)
      .map((chapter) => chapter.id)
    return this.renumberVolumeWithOrder(bookId, volumeId, order)
  }

  /**
   * Two-phase rename (temp name, then final name) so a number that shifts onto an
   * occupied file never collides mid-way. `order` decides who becomes ch-0001.
   */
  private async renumberVolumeWithOrder(
    bookId: string,
    volumeId: string,
    order: string[],
  ): Promise<number> {
    const scanned = await this.scanChapters(bookId)
    const byId = new Map(scanned.map((chapter) => [chapter.id, chapter]))
    const plans = order
      .map((id, index) => {
        const chapter = byId.get(id)
        if (!chapter) return null
        const target = `${CHAPTERS_DIR}/${volumeId}/${chapterFileName(index + 1, chapter.title)}`
        return { from: chapter.id, to: target }
      })
      .filter((plan): plan is { from: string; to: string } => plan !== null)
      .filter((plan) => plan.from !== plan.to)
    if (plans.length === 0) return 0
    const stamp = Date.now().toString(36)
    const temps = plans.map((plan, index) => ({
      ...plan,
      temp: `${plan.from}.renumber-${stamp}-${index}`,
    }))
    for (const plan of temps) {
      await this.repo.rename(this.absolute(bookId, plan.from), this.absolute(bookId, plan.temp))
      await this.moveBeats(bookId, plan.from, plan.temp)
      await this.moveStats(bookId, plan.from, plan.temp)
      await this.movePublishRecord(bookId, plan.from, plan.temp)
    }
    for (const plan of temps) {
      await this.repo.rename(this.absolute(bookId, plan.temp), this.absolute(bookId, plan.to))
      await this.moveBeats(bookId, plan.temp, plan.to)
      await this.moveStats(bookId, plan.temp, plan.to)
      await this.movePublishRecord(bookId, plan.temp, plan.to)
    }
    return plans.length
  }

  async deleteChapter(input: { bookId: string; chapterId: string }): Promise<void> {
    await this.ready()
    const rel = assertChapterPath(input.chapterId)
    const absolute = this.absolute(input.bookId, rel)
    if (await this.repo.stat(absolute) === null) throw notFound(`chapter not found: ${rel}`)
    const meta = await this.requireMeta(input.bookId)
    await this.repo.remove(absolute)
    await this.repo
      .remove(this.absolute(input.bookId, beatsPath(rel, bookLayout(meta))))
      .catch(() => undefined)
    const stats = await this.readStats(input.bookId)
    delete stats[rel]
    await this.writeStats(input.bookId, stats)
    await this.retirePublishRecord(input.bookId, rel)
    await this.writeMeta(input.bookId, { ...meta, updatedAt: iso() })
  }

  async setChapterStatus(input: {
    bookId: string
    chapterId: string
    status: ChapterStatus
  }): Promise<{ words: number; mtimeMs: number; status: ChapterStatus }> {
    await this.ready()
    const rel = assertChapterPath(input.chapterId)
    const stats = await this.readStats(input.bookId)
    const previous = stats[rel]
    if (!previous) throw notFound(`chapter not indexed: ${rel}`)
    const next: StatsEntry = { ...previous, status: input.status }
    stats[rel] = next
    await this.writeStats(input.bookId, stats)
    return next
  }

  /* -------------------------------- publish -------------------------------- */

  private publishPath(bookId: string): string {
    return join(this.bookDir(bookId), PUBLISH_FILE)
  }

  private async readPublish(bookId: string): Promise<PublishDoc> {
    await this.requireMeta(bookId)
    const raw = await this.repo.readText(this.publishPath(bookId))
    if (raw === null) return defaultPublishDoc(new Date())
    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch {
      throw invalid('publish.json 不是有效的 JSON')
    }
    return normalizePublishDoc(parsed, new Date())
  }

  private async writePublish(bookId: string, doc: PublishDoc): Promise<void> {
    await this.repo.writeText(this.publishPath(bookId), `${JSON.stringify(doc, null, 2)}\n`)
  }

  private publishChapters(
    tree: BookTree,
  ): Array<{ id: string; title: string; words: number; status: ChapterStatus }> {
    return tree.volumes.flatMap((volume) =>
      volume.chapters.map((chapter) => ({
        id: chapter.id,
        title: chapter.title,
        words: chapter.words,
        status: chapter.status,
      })),
    )
  }

  private newPublishRecord(now: Date): PublishChapterRecord {
    return {
      state: 'ready',
      pinned: false,
      plannedAt: null,
      uploadBy: null,
      uploadedAt: null,
      scheduledAt: null,
      publishedAt: null,
      platformChapterId: null,
      platformUrl: null,
      reason: null,
      contentHash: null,
      titleOverride: null,
      note: '',
      updatedAt: now.toISOString(),
    }
  }

  private async publishTextOf(
    bookId: string,
    chapterId: string,
    title: string,
  ): Promise<{ body: string; warnings: string[]; hash: string }> {
    const content = (await this.repo.readText(this.absolute(bookId, chapterId))) ?? ''
    const parsed = publishText(content)
    return {
      body: parsed.body,
      warnings: parsed.warnings,
      hash: hashPublishText(title, parsed.body),
    }
  }

  private async publishViewLocked(
    bookId: string,
    options: { scheduleAvailable?: boolean },
  ): Promise<PublishView> {
    const doc = await this.readPublish(bookId)
    const tree = await this.readTree(bookId)
    const stats = await this.readStats(bookId)
    const chapters = this.publishChapters(tree)
    const byId = new Map(chapters.map((chapter) => [chapter.id, chapter]))
    const now = new Date()
    const queue: PublishQueueItem[] = []
    const ledger: PublishLedgerItem[] = []
    const attention = {
      due: [] as string[],
      today: [] as string[],
      late: [] as string[],
      awaiting: [] as string[],
      stale: [] as string[],
      blocked: [] as string[],
      orphan: [] as string[],
    }
    const pushUnique = (target: string[], value: string): void => {
      if (!target.includes(value)) target.push(value)
    }

    for (const [chapterId, record] of Object.entries(doc.chapters)) {
      const chapter = byId.get(chapterId)
      if (!chapter) {
        attention.orphan.push(chapterId)
        ledger.push({
          chapterId,
          title: parseChapterFileName(chapterId.split('/').pop() ?? '')?.title ?? chapterId,
          state: record.state,
          plannedAt: record.plannedAt,
          uploadedAt: record.uploadedAt,
          scheduledAt: record.scheduledAt,
          publishedAt: record.publishedAt,
          platformUrl: record.platformUrl,
          retired: false,
          flags: ['orphan'],
        })
        continue
      }
      const title = record.titleOverride ?? chapter.title
      // Only live queue states need their prose read: `stale` matters before the
      // next upload, and `has-images` matters for the pack. Published history can
      // be thousands of chapters, so it is only re-read when its file changed after
      // the recorded publish time (then it may be `stale`).
      const publishedAt = record.publishedAt ? new Date(record.publishedAt).getTime() : Number.NaN
      const changedAfterPublish =
        record.state === 'published' &&
        Number.isFinite(publishedAt) &&
        (stats[chapterId]?.mtimeMs ?? 0) > publishedAt - 60_000
      const inspectText =
        record.state === 'ready' ||
        record.state === 'uploaded' ||
        record.state === 'scheduled' ||
        changedAfterPublish
      const text = inspectText ? await this.publishTextOf(bookId, chapterId, title) : null
      const stale =
        text !== null &&
        (record.state === 'uploaded' ||
          record.state === 'scheduled' ||
          record.state === 'published') &&
        record.contentHash !== null &&
        record.contentHash !== text.hash
      const flags = flagsOf({
        record,
        chapterStatus: chapter.status,
        words: chapter.words,
        title,
        stale,
        hasImages: text?.warnings.some((warning) => warning.startsWith('图片')) ?? false,
        now,
        rules: doc.rules,
      })
      const item: PublishQueueItem = {
        chapterId,
        title,
        words: chapter.words,
        state: record.state,
        plannedAt: record.plannedAt,
        uploadBy: record.uploadBy,
        note: record.note,
        reason: record.reason,
        flags,
      }
      if (record.state !== 'published' && record.state !== 'skipped') queue.push(item)
      ledger.push({
        chapterId,
        title,
        state: record.state,
        plannedAt: record.plannedAt,
        uploadedAt: record.uploadedAt,
        scheduledAt: record.scheduledAt,
        publishedAt: record.publishedAt,
        platformUrl: record.platformUrl,
        retired: false,
        flags,
      })
      if (flags.includes('late')) pushUnique(attention.late, chapterId)
      if (flags.includes('awaiting-confirm')) pushUnique(attention.awaiting, chapterId)
      if (flags.includes('stale')) pushUnique(attention.stale, chapterId)
      if (record.state === 'blocked') pushUnique(attention.blocked, chapterId)
      if (record.state === 'ready') {
        const uploadBy = record.uploadBy ? new Date(record.uploadBy).getTime() : Number.NaN
        if (Number.isFinite(uploadBy) && uploadBy <= now.getTime()) pushUnique(attention.due, chapterId)
        else if (Number.isFinite(uploadBy) && uploadBy <= now.getTime() + 86_400_000) {
          pushUnique(attention.today, chapterId)
        }
      }
    }

    for (const [chapterId, record] of Object.entries(doc.retired)) {
      ledger.push({
        chapterId,
        title: parseChapterFileName(chapterId.split('/').pop() ?? '')?.title ?? chapterId,
        state: record.state,
        plannedAt: record.plannedAt,
        uploadedAt: record.uploadedAt,
        scheduledAt: record.scheduledAt,
        publishedAt: record.publishedAt,
        platformUrl: record.platformUrl,
        retired: true,
        flags: ['orphan'],
      })
    }

    const attentionRank = (item: PublishQueueItem): number =>
      item.state === 'blocked' ||
      item.flags.some((flag) => flag === 'late' || flag === 'awaiting-confirm' || flag === 'stale' || flag === 'draft-again')
        ? 0
        : 1
    queue.sort((left, right) => {
      const rank = attentionRank(left) - attentionRank(right)
      if (rank !== 0) return rank
      return (left.plannedAt ?? '9999').localeCompare(right.plannedAt ?? '9999')
    })
    ledger.sort((left, right) =>
      (right.publishedAt ?? right.plannedAt ?? '').localeCompare(left.publishedAt ?? left.plannedAt ?? ''),
    )

    return {
      revision: doc.revision,
      plan: doc.plan,
      platformBook: doc.platformBook,
      rules: doc.rules,
      queue: queue.slice(0, 100),
      ledger: ledger.slice(0, 200),
      log: doc.log.slice(-50),
      buffer: publishBuffer(doc, now),
      attention,
      readiness: readinessOf(tree.book, doc.platformBook),
      reminder: {
        available: options.scheduleAvailable === true,
        enabled: doc.reminder.enabled,
        time: doc.reminder.time,
        scheduleId: doc.reminder.scheduleId,
      },
    }
  }

  /** The publish desk's read: plan, queue, ledger, warnings and readiness. */
  async publishView(
    bookId: string,
    options: { scheduleAvailable?: boolean } = {},
  ): Promise<PublishView> {
    await this.ready()
    return this.publishViewLocked(bookId, options)
  }

  private async publishLock<T>(bookId: string, run: () => Promise<T>): Promise<T> {
    return this.withLock(`publish\u0000${bookId}`, run)
  }

  async savePublishPlan(input: {
    bookId: string
    plan: unknown
    expectedRevision?: number
  }): Promise<PublishView> {
    await this.ready()
    return this.publishLock(input.bookId, async () => {
      const doc = await this.readPublish(input.bookId)
      if (input.expectedRevision !== undefined && input.expectedRevision !== doc.revision) {
        throw conflict('发布计划在别处改过了', { revision: doc.revision })
      }
      const plan = normalizePlan(input.plan, doc.plan)
      let next: PublishDoc = { ...doc, plan, revision: doc.revision + 1 }
      if (plan.enabled) {
        const tree = await this.readTree(input.bookId)
        next = applyPublishPlan(next, this.publishChapters(tree), new Date()).doc
      }
      await this.writePublish(input.bookId, next)
      return this.publishViewLocked(input.bookId, {})
    })
  }

  async savePublishPlatform(input: {
    bookId: string
    platformBook: unknown
    rules: unknown
    expectedRevision?: number
  }): Promise<PublishView> {
    await this.ready()
    return this.publishLock(input.bookId, async () => {
      const doc = await this.readPublish(input.bookId)
      if (input.expectedRevision !== undefined && input.expectedRevision !== doc.revision) {
        throw conflict('平台信息在别处改过了', { revision: doc.revision })
      }
      const next: PublishDoc = {
        ...doc,
        platformBook: normalizePlatformBook(input.platformBook, doc.platformBook),
        rules: normalizeRules(input.rules, doc.rules),
        revision: doc.revision + 1,
      }
      await this.writePublish(input.bookId, next)
      return this.publishViewLocked(input.bookId, {})
    })
  }

  async setPublishState(input: {
    bookId: string
    chapterId: string
    to: PublishState
    expectedRevision?: number
    platformChapterId?: string | null
    platformUrl?: string | null
    scheduledAt?: string | null
    publishedAt?: string | null
    reason?: string
    reset?: boolean
  }): Promise<PublishView> {
    await this.ready()
    return this.publishLock(input.bookId, async () => {
      const doc = await this.readPublish(input.bookId)
      if (input.expectedRevision !== undefined && input.expectedRevision !== doc.revision) {
        throw conflict('发布台账在别处改过了', { revision: doc.revision })
      }
      const tree = await this.readTree(input.bookId)
      const chapter = this.publishChapters(tree).find((item) => item.id === input.chapterId)
      if (!chapter) throw notFound(`chapter not found: ${input.chapterId}`)
      const record = doc.chapters[input.chapterId]
      if (!record) throw notFound('chapter is not in the publish queue')
      const title = record.titleOverride ?? chapter.title
      const text = await this.publishTextOf(input.bookId, input.chapterId, title)
      const nextRecord = applyPublishTransition({
        record,
        to: input.to,
        now: new Date(),
        hash: text.hash,
        ...(input.reason === undefined ? {} : { reason: input.reason }),
        ...(input.reset === undefined ? {} : { reset: input.reset }),
        ...(input.platformChapterId === undefined ? {} : { platformChapterId: input.platformChapterId }),
        ...(input.platformUrl === undefined ? {} : { platformUrl: input.platformUrl }),
        ...(input.scheduledAt === undefined ? {} : { scheduledAt: input.scheduledAt }),
        ...(input.publishedAt === undefined ? {} : { publishedAt: input.publishedAt }),
      })
      const next = pushPublishLog(
        { ...doc, chapters: { ...doc.chapters, [input.chapterId]: nextRecord }, revision: doc.revision + 1 },
        {
          at: iso(),
          chapterId: input.chapterId,
          action: input.to,
          detail: input.reason ?? '',
        },
      )
      await this.writePublish(input.bookId, next)
      return this.publishViewLocked(input.bookId, {})
    })
  }

  async setPublishChapterPlan(input: {
    bookId: string
    chapterId: string
    plannedAt?: string | null
    titleOverride?: string | null
    note?: string
    expectedRevision?: number
  }): Promise<PublishView> {
    await this.ready()
    return this.publishLock(input.bookId, async () => {
      const doc = await this.readPublish(input.bookId)
      if (input.expectedRevision !== undefined && input.expectedRevision !== doc.revision) {
        throw conflict('发布台账在别处改过了', { revision: doc.revision })
      }
      const record = doc.chapters[input.chapterId]
      if (!record) throw notFound('chapter is not in the publish queue')
      const next: PublishChapterRecord = { ...record, updatedAt: iso() }
      if (input.plannedAt !== undefined) {
        if (input.plannedAt === null) {
          next.pinned = false
          next.plannedAt = null
          next.uploadBy = null
        } else {
          const at = new Date(input.plannedAt)
          if (!Number.isFinite(at.getTime())) throw invalid('plannedAt must be a valid time')
          next.pinned = true
          next.plannedAt = at.toISOString()
          next.uploadBy = new Date(at.getTime() - doc.plan.leadHours * 3_600_000).toISOString()
        }
      }
      if (input.titleOverride !== undefined) {
        next.titleOverride =
          input.titleOverride === null ? null : input.titleOverride.trim().slice(0, 200) || null
      }
      if (input.note !== undefined) next.note = input.note.slice(0, 2_000)
      const updated = pushPublishLog(
        { ...doc, chapters: { ...doc.chapters, [input.chapterId]: next }, revision: doc.revision + 1 },
        { at: iso(), chapterId: input.chapterId, action: 'planned', detail: '' },
      )
      await this.writePublish(input.bookId, updated)
      return this.publishViewLocked(input.bookId, {})
    })
  }

  async addPublishQueue(input: {
    bookId: string
    chapterIds: string[]
    expectedRevision?: number
  }): Promise<PublishView> {
    await this.ready()
    return this.publishLock(input.bookId, async () => {
      const doc = await this.readPublish(input.bookId)
      if (input.expectedRevision !== undefined && input.expectedRevision !== doc.revision) {
        throw conflict('发布台账在别处改过了', { revision: doc.revision })
      }
      const tree = await this.readTree(input.bookId)
      const byId = new Map(this.publishChapters(tree).map((chapter) => [chapter.id, chapter]))
      const chapters = { ...doc.chapters }
      for (const chapterId of input.chapterIds) {
        const chapter = byId.get(chapterId)
        if (!chapter) throw notFound(`chapter not found: ${chapterId}`)
        if (chapter.status !== 'done') throw invalid(`chapter is not done: ${chapterId}`)
        const existing = chapters[chapterId]
        if (existing?.state === 'published') throw conflict('chapter is already published')
        if (existing && existing.state !== 'blocked' && existing.state !== 'skipped') continue
        chapters[chapterId] = this.newPublishRecord(new Date())
      }
      let next: PublishDoc = { ...doc, chapters, revision: doc.revision + 1 }
      if (next.plan.enabled) {
        next = applyPublishPlan(next, this.publishChapters(tree), new Date()).doc
      }
      await this.writePublish(input.bookId, next)
      return this.publishViewLocked(input.bookId, {})
    })
  }

  async reflowPublish(input: { bookId: string; expectedRevision?: number }): Promise<{
    view: PublishView
    previous: Record<string, string | null>
    moved: number
  }> {
    await this.ready()
    return this.publishLock(input.bookId, async () => {
      const doc = await this.readPublish(input.bookId)
      if (input.expectedRevision !== undefined && input.expectedRevision !== doc.revision) {
        throw conflict('发布计划在别处改过了', { revision: doc.revision })
      }
      const tree = await this.readTree(input.bookId)
      const result = applyPublishPlan(doc, this.publishChapters(tree), new Date())
      const next = pushPublishLog(
        { ...result.doc, revision: doc.revision + 1 },
        { at: iso(), chapterId: '', action: 'reflow', detail: `${result.moved} chapters` },
      )
      await this.writePublish(input.bookId, next)
      return {
        view: await this.publishViewLocked(input.bookId, {}),
        previous: result.previous,
        moved: result.moved,
      }
    })
  }

  async buildPublishPack(input: {
    bookId: string
    chapterIds?: string[]
  }): Promise<PublishPack> {
    await this.ready()
    const doc = await this.readPublish(input.bookId)
    const tree = await this.readTree(input.bookId)
    const byId = new Map(this.publishChapters(tree).map((chapter) => [chapter.id, chapter]))
    const now = new Date()
    // An explicit selection is "these chapters", whatever their state: copying the
    // text of an already-uploaded chapter is a normal thing to do.
    const explicit = (input.chapterIds ?? []).filter(
      (chapterId) => doc.chapters[chapterId] !== undefined && byId.has(chapterId),
    )
    let ids = explicit
    if (explicit.length === 0 && (input.chapterIds?.length ?? 0) > 0) {
      throw invalid('所选章节已不在书中')
    }
    if (ids.length === 0) {
      ids = Object.entries(doc.chapters)
        .filter(([, record]) => record.state === 'ready')
        .filter(([, record]) => {
          const uploadBy = record.uploadBy ? new Date(record.uploadBy).getTime() : Number.NaN
          return Number.isFinite(uploadBy) && uploadBy <= now.getTime() + 86_400_000
        })
        .sort(([, left], [, right]) =>
          (left.plannedAt ?? '').localeCompare(right.plannedAt ?? ''),
        )
        .map(([chapterId]) => chapterId)
    }
    if (ids.length === 0) {
      ids = Object.entries(doc.chapters)
        .filter(([, record]) => record.state === 'ready')
        .sort(([, left], [, right]) =>
          (left.plannedAt ?? '').localeCompare(right.plannedAt ?? ''),
        )
        .slice(0, 3)
        .map(([chapterId]) => chapterId)
    }
    if (ids.length === 0) throw invalid('没有可发布的章节')
    if (ids.length > PUBLISH_PACK_MAX_CHAPTERS) {
      throw limitExceeded(`一次最多生成 ${PUBLISH_PACK_MAX_CHAPTERS} 章`)
    }
    const files: PublishPackFile[] = []
    const warnings: string[] = []
    let bytes = 0
    for (const chapterId of ids) {
      const chapter = byId.get(chapterId)
      const record = doc.chapters[chapterId]
      if (!chapter || !record) continue
      const title = record.titleOverride ?? chapter.title
      const text = await this.publishTextOf(input.bookId, chapterId, title)
      const chapterWarnings = [...text.warnings]
      if (chapter.words < doc.rules.minWords) chapterWarnings.push(`字数低于 ${doc.rules.minWords}`)
      if (title.length > doc.rules.titleMax) chapterWarnings.push(`标题超过 ${doc.rules.titleMax} 字`)
      if (chapter.status === 'draft') chapterWarnings.push('章节还是草稿')
      bytes += new TextEncoder().encode(text.body).length
      if (bytes > PUBLISH_PACK_MAX_BYTES) throw limitExceeded('发布包超过 8 MiB，请分批')
      files.push({ chapterId, title, body: text.body, words: chapter.words, warnings: chapterWarnings })
      warnings.push(...chapterWarnings)
    }
    return {
      book: {
        title: doc.platformBook.overrides.title ?? tree.book.title,
        author: tree.book.author,
        summary: doc.platformBook.overrides.summary ?? tree.book.summary,
        category: doc.platformBook.category,
        tags: doc.platformBook.platformTags,
      },
      files,
      warnings: [...new Set(warnings)],
      generatedAt: now.toISOString(),
    }
  }

  async savePublishReminder(input: {
    bookId: string
    enabled: boolean
    time?: string
    scheduleId?: string | null
  }): Promise<PublishView> {
    await this.ready()
    return this.publishLock(input.bookId, async () => {
      const doc = await this.readPublish(input.bookId)
      const next: PublishDoc = {
        ...doc,
        reminder: {
          enabled: input.enabled,
          time: input.time && /^([01]\d|2[0-3]):[0-5]\d$/.test(input.time) ? input.time : doc.reminder.time,
          scheduleId:
            input.scheduleId === undefined ? doc.reminder.scheduleId : input.scheduleId || null,
        },
        revision: doc.revision + 1,
      }
      await this.writePublish(input.bookId, next)
      return this.publishViewLocked(input.bookId, {})
    })
  }

  /** Keep the ledger with the chapter when the file moves; best-effort by design. */
  private async movePublishRecord(bookId: string, from: string, to: string): Promise<void> {
    if (from === to) return
    await this.publishLock(bookId, async () => {
      try {
        const raw = await this.repo.readText(this.publishPath(bookId))
        if (raw === null) return
        const doc = normalizePublishDoc(JSON.parse(raw), new Date())
        const record = doc.chapters[from]
        if (!record) return
        const chapters = { ...doc.chapters }
        delete chapters[from]
        chapters[to] = { ...record, updatedAt: iso() }
        await this.writePublish(bookId, { ...doc, chapters, revision: doc.revision + 1 })
      } catch {
        // The ledger is bookkeeping; a chapter move must never fail because of it.
      }
    })
  }

  /** Retire a deleted chapter's record instead of erasing its platform history. */
  private async retirePublishRecord(bookId: string, chapterId: string): Promise<void> {
    await this.publishLock(bookId, async () => {
      try {
        const raw = await this.repo.readText(this.publishPath(bookId))
        if (raw === null) return
        const doc = normalizePublishDoc(JSON.parse(raw), new Date())
        const record = doc.chapters[chapterId]
        if (!record) return
        const chapters = { ...doc.chapters }
        delete chapters[chapterId]
        await this.writePublish(bookId, {
          ...doc,
          chapters,
          retired: {
            ...doc.retired,
            [chapterId]: { ...record, retiredAt: iso(), retiredReason: 'chapter-deleted' },
          },
          revision: doc.revision + 1,
        })
      } catch {
        // Same as above: never fail the manuscript operation for the ledger's sake.
      }
    })
  }

  /* ------------------------------- analysis -------------------------------- */

  /** Narrow an untrusted layer name from a request body. */
  private analysisLayerOf(layer: unknown): AnalysisLayer {
    if (!isAnalysisLayer(layer)) throw invalid(`unknown analysis layer: ${String(layer)}`)
    return layer
  }

  /**
   * Read `manifest.json` and drop entries for chapters that no longer exist.
   *
   * A renamed chapter gets a new id, so its old card can never be matched again;
   * pruning on read keeps the file from growing without bound. A corrupt file is
   * treated as "never analyzed": the cost is re-reading, never a wrong merge.
   */
  private async readAnalysisManifest(
    bookId: string,
    chapters: ReadonlyArray<{ id: string }>,
  ): Promise<AnalysisManifest> {
    const raw = await this.repo.readText(this.absolute(bookId, ANALYSIS_MANIFEST_FILE))
    let manifest: AnalysisManifest = { version: 1, chapters: {}, coverage: {} }
    if (raw !== null) {
      try {
        const parsed = JSON.parse(raw) as Partial<AnalysisManifest>
        if (parsed && typeof parsed === 'object') {
          const extracts: Record<string, AnalysisExtractRef> = {}
          for (const [id, card] of Object.entries(parsed.chapters ?? {})) {
            if (!card || typeof card !== 'object') continue
            if (typeof card.hash !== 'string') continue
            if (card.depth !== 'standard' && card.depth !== 'deep') continue
            extracts[id] = {
              hash: card.hash,
              depth: card.depth,
              runId: typeof card.runId === 'string' ? card.runId : '',
              at: typeof card.at === 'string' ? card.at : '',
            }
          }
          const coverage: AnalysisManifest['coverage'] = {}
          for (const layer of ANALYSIS_LAYERS) {
            const entry = parsed.coverage?.[layer]
            if (!entry || typeof entry !== 'object') continue
            const applied: Record<string, string> = {}
            for (const [id, hash] of Object.entries(entry.chapters ?? {})) {
              if (typeof hash === 'string') applied[id] = hash
            }
            coverage[layer] = {
              chapters: applied,
              updatedAt: typeof entry.updatedAt === 'string' ? entry.updatedAt : '',
            }
          }
          manifest = { version: 1, chapters: extracts, coverage }
        }
      } catch {
        // Keep the empty manifest; re-reading the book is the safe direction.
      }
    }
    const known = new Set(chapters.map((chapter) => chapter.id))
    for (const id of Object.keys(manifest.chapters)) {
      if (!known.has(id)) delete manifest.chapters[id]
    }
    for (const layer of ANALYSIS_LAYERS) {
      const entry = manifest.coverage[layer]
      if (!entry) continue
      for (const id of Object.keys(entry.chapters)) {
        if (!known.has(id)) delete entry.chapters[id]
      }
    }
    return manifest
  }

  private async writeAnalysisManifest(bookId: string, manifest: AnalysisManifest): Promise<void> {
    await this.repo.ensureDir(this.absolute(bookId, ANALYSIS_DIR))
    await this.repo.writeText(
      this.absolute(bookId, ANALYSIS_MANIFEST_FILE),
      `${JSON.stringify(manifest, null, 2)}\n`,
    )
  }

  /** Every chapter with its content hash, in reading order. */
  private async analysisChapters(bookId: string): Promise<{
    chapters: Array<AnalysisChapterRef & { volume: string; title: string; content: string }>
    layout: BookLayout
  }> {
    const meta = await this.requireMeta(bookId)
    const tree = await this.readTree(bookId)
    const chapters: Array<AnalysisChapterRef & { volume: string; title: string; content: string }> =
      []
    for (const volume of tree.volumes) {
      for (const chapter of volume.chapters) {
        const content = (await this.repo.readText(this.absolute(bookId, chapter.id))) ?? ''
        chapters.push({
          id: chapter.id,
          hash: createHash('sha256').update(content).digest('hex'),
          words: chapter.words,
          volume: volume.id,
          title: chapter.title,
          content,
        })
      }
    }
    return { chapters, layout: bookLayout(meta) }
  }

  /** Chapter id → its beats path, only for the chapters whose beats file exists. */
  private async beatsIndex(
    bookId: string,
    layout: BookLayout,
    chapters: ReadonlyArray<{ id: string }>,
  ): Promise<Record<string, string>> {
    const found: Record<string, string> = {}
    for (const chapter of chapters) {
      const path = beatsPath(chapter.id, layout)
      const stat = await this.repo.stat(this.absolute(bookId, path))
      if (stat?.type === 'file') found[chapter.id] = path
    }
    return found
  }

  /** Runs on disk, newest first. */
  private async listAnalysisRuns(bookId: string): Promise<AnalysisRunMeta[]> {
    const root = this.absolute(bookId, ANALYSIS_RUNS_DIR)
    const entries = await this.repo.listDir(root).catch(() => [])
    const runs: AnalysisRunMeta[] = []
    for (const entry of entries) {
      if (entry.type !== 'directory') continue
      const raw = await this.repo.readText(join(root, entry.name, ANALYSIS_RUN_META))
      if (raw === null) continue
      try {
        const parsed = JSON.parse(raw) as Partial<AnalysisRunMeta>
        if (typeof parsed.runId !== 'string' || parsed.runId !== entry.name) continue
        if (!isAnalysisLayer(parsed.layer)) continue
        if (!Array.isArray(parsed.chapters)) continue
        runs.push({
          runId: parsed.runId,
          sessionId: typeof parsed.sessionId === 'string' ? parsed.sessionId : '',
          layer: parsed.layer,
          volume: typeof parsed.volume === 'string' ? parsed.volume : null,
          depth: parsed.depth === 'deep' ? 'deep' : 'standard',
          overwriteBeats: parsed.overwriteBeats === true,
          chapters: parsed.chapters.filter(
            (chapter): chapter is AnalysisChapterRef =>
              Boolean(chapter) && typeof chapter.id === 'string' && typeof chapter.hash === 'string',
          ),
          createdAt: typeof parsed.createdAt === 'string' ? parsed.createdAt : '',
          turnEndedAt: typeof parsed.turnEndedAt === 'string' ? parsed.turnEndedAt : null,
          cancelledAt: typeof parsed.cancelledAt === 'string' ? parsed.cancelledAt : null,
        })
      } catch {
        // A half-written run.json is an unfinished run; leave it out of the list.
      }
    }
    return runs.sort((left, right) => right.createdAt.localeCompare(left.createdAt))
  }

  private async writeAnalysisRun(bookId: string, run: AnalysisRunMeta): Promise<void> {
    const path = `${analysisRunRelPath(run.runId)}/${ANALYSIS_RUN_META}`
    await this.repo.writeText(this.absolute(bookId, path), `${JSON.stringify(run, null, 2)}\n`)
  }

  /** Derived from the files on disk, never stored (design §4.3). */
  private async runState(bookId: string, run: AnalysisRunMeta): Promise<AnalysisRunState> {
    if (run.cancelledAt !== null) return 'cancelled'
    const report = await this.repo.stat(
      this.absolute(bookId, `${analysisRunRelPath(run.runId)}/${ANALYSIS_REPORT}`),
    )
    if (report?.type === 'file') return 'ready'
    return run.turnEndedAt !== null ? 'interrupted' : 'running'
  }

  private async readAnalysisReport(bookId: string, runId: string): Promise<string | null> {
    return this.repo.readText(
      this.absolute(bookId, `${analysisRunRelPath(runId)}/${ANALYSIS_REPORT}`),
    )
  }

  /** Staged documents of one run, relative to the layer root (`cast/char-0001.md`). */
  private async walkStaged(bookId: string, runId: string): Promise<string[]> {
    const root = this.absolute(bookId, `${analysisRunRelPath(runId)}/${ANALYSIS_STAGED_DIR}`)
    const found: string[] = []
    const walk = async (relative: string): Promise<void> => {
      const entries = await this.repo.listDir(
        relative.length === 0 ? root : join(root, ...relative.split('/')),
      ).catch(() => [])
      for (const entry of entries) {
        const next = relative.length === 0 ? entry.name : `${relative}/${entry.name}`
        if (entry.type === 'directory') await walk(next)
        else if (next.toLowerCase().endsWith('.md')) found.push(next)
      }
    }
    await walk('')
    return found.sort()
  }

  /** Where a staged document may land: a v2 layer document, or a beats file. */
  private targetPathIsValid(path: string, layer: AnalysisLayer): boolean {
    if (path.length === 0 || path.includes('\\') || path.includes('..')) return false
    if (path.startsWith('/')) return false
    if (!path.toLowerCase().endsWith('.md')) return false
    if (layer === 'beats') return path.startsWith(`${beatsDir(LAYOUT_V2)}/`)
    try {
      assertDocPath(path)
      return true
    } catch {
      return false
    }
  }

  /** What applying this run would do, one row per staged document. */
  private async stagedFiles(bookId: string, run: AnalysisRunMeta): Promise<AnalysisStagedFile[]> {
    const rows: AnalysisStagedFile[] = []
    for (const path of await this.walkStaged(bookId, run.runId)) {
      const staged =
        (await this.repo.readText(
          this.absolute(bookId, analysisStagedRelPath(run.runId, path)),
        )) ?? ''
      if (staged.trim().length === 0) {
        rows.push({ path, kind: 'skip', added: 0, removed: 0 })
        continue
      }
      if (!this.targetPathIsValid(path, run.layer)) {
        rows.push({ path, kind: 'invalid', added: 0, removed: 0 })
        continue
      }
      const target = (await this.repo.readText(this.absolute(bookId, path))) ?? ''
      const merged = spliceAutoRegion(target, staged)
      rows.push({
        path,
        kind: merged.kind === 'create' ? 'create' : merged.kind,
        added: merged.added,
        removed: merged.removed,
      })
    }
    return rows
  }

  /**
   * Where this chapter's card is, accepting the older `extract/chapters/…` spelling.
   *
   * The skill says "mirror the chapter path", and the first runs fairly read that as
   * including the leading `chapters/`. The host's canonical path drops it; both are
   * accepted so a run in progress is never reported as "0 cards" while cards sit on
   * disk. New runs migrate the old spelling (see `migrateExtractCards`).
   */
  private async extractCardPath(bookId: string, chapterId: string): Promise<string | null> {
    for (const path of [analysisExtractRelPath(chapterId), `${ANALYSIS_EXTRACT_DIR}/${chapterId}`]) {
      const stat = await this.repo.stat(this.absolute(bookId, path))
      if (stat?.type === 'file') return path
    }
    return null
  }

  /** Move cards written under `extract/chapters/…` to the canonical path. */
  private async migrateExtractCards(bookId: string, chapterIds: ReadonlyArray<string>): Promise<void> {
    for (const chapterId of chapterIds) {
      const legacy = `${ANALYSIS_EXTRACT_DIR}/${chapterId}`
      const canonical = analysisExtractRelPath(chapterId)
      const from = this.absolute(bookId, legacy)
      if ((await this.repo.stat(from))?.type !== 'file') continue
      if ((await this.repo.stat(this.absolute(bookId, canonical)))?.type === 'file') continue
      const parent = canonical.split('/').slice(0, -1).join('/')
      await this.repo.ensureDir(join(this.bookDir(bookId), parent))
      await this.repo.rename(from, this.absolute(bookId, canonical))
    }
  }

  /**
   * Record the cards this run has produced so far.
   *
   * The Agent writes cards; the Host only checks that the file exists and that the
   * frozen hash still matches. Without this the next run would re-read chapters it
   * already read — and a cancelled run's cards would be wasted.
   */
  private async reconcileCards(
    bookId: string,
    run: AnalysisRunMeta,
    manifest: AnalysisManifest,
  ): Promise<AnalysisManifest> {
    let dirty = false
    for (const chapter of run.chapters) {
      if ((await this.extractCardPath(bookId, chapter.id)) === null) continue
      const card = manifest.chapters[chapter.id]
      const usable =
        card !== undefined &&
        card.hash === chapter.hash &&
        (run.depth === 'standard' || card.depth === 'deep')
      if (usable) continue
      manifest.chapters[chapter.id] = {
        hash: chapter.hash,
        depth: run.depth,
        runId: run.runId,
        at: iso(),
      }
      dirty = true
    }
    if (dirty) await this.writeAnalysisManifest(bookId, manifest)
    return manifest
  }

  /** Per-layer progress for the tab header and the disabled state of 「识别」. */
  async analysisCoverage(bookId: string): Promise<AnalysisCoverageView> {
    await this.ready()
    const meta = await this.requireMeta(bookId)
    if (bookLayout(meta) !== LAYOUT_V2) return { layers: [] }
    const { chapters, layout } = await this.analysisChapters(bookId)
    const manifest = await this.readAnalysisManifest(bookId, chapters)
    const beats = await this.beatsIndex(bookId, layout, chapters)
    return {
      layers: ANALYSIS_LAYERS.map((layer) => ({
        layer,
        ...coverageOf(chapters, manifest, layer, beats),
        updatedAt: manifest.coverage[layer]?.updatedAt ?? null,
      })),
    }
  }

  /**
   * Freeze one batch and prepare the run directory.
   *
   * The chapters are copied into the run so that editing the manuscript while the
   * pass runs cannot mix two versions into one batch; the hashes recorded here are
   * what the next run compares against.
   */
  async startAnalysis(
    bookId: string,
    input: AnalysisStartInput & { sessionId: string },
  ): Promise<{ run: AnalysisRunMeta; extract: string[]; reuse: string[] }> {
    await this.ready()
    const meta = await this.requireMeta(bookId)
    if (bookLayout(meta) !== LAYOUT_V2) throw invalid('this book uses the v1 layout')
    const layer = this.analysisLayerOf(input.layer)
    const depth: AnalysisDepth = input.depth === 'deep' ? 'deep' : 'standard'
    const volume = input.volume?.trim() ? input.volume.trim() : null

    // One open run at a time, including one waiting to be reviewed: a second run
    // would hide the first one's result, and the panel only ever shows the newest.
    for (const existing of await this.listAnalysisRuns(bookId)) {
      if ((await this.runState(bookId, existing)) !== 'cancelled') {
        throw conflict('another analysis run is still open')
      }
    }

    const { chapters, layout } = await this.analysisChapters(bookId)
    await this.migrateExtractCards(bookId, chapters.map((chapter) => chapter.id))
    const manifest = await this.readAnalysisManifest(bookId, chapters)
    const beats = await this.beatsIndex(bookId, layout, chapters)
    const scope = scopeBatch({
      chapters,
      extracts: manifest.chapters,
      coverage: manifest.coverage[layer]?.chapters ?? {},
      beats,
      layer,
      volume,
      depth,
      overwriteBeats: input.overwriteBeats === true,
    })
    if (scope.batch.length === 0) throw invalid('nothing to analyze')

    const byId = new Map(chapters.map((chapter) => [chapter.id, chapter]))
    const picked = scope.batch.map((entry) => byId.get(entry.id)!).filter(Boolean)
    const runId = nextAnalysisRunId()
    const run: AnalysisRunMeta = {
      runId,
      sessionId: input.sessionId,
      layer,
      volume,
      depth,
      overwriteBeats: input.overwriteBeats === true,
      chapters: picked.map((chapter) => ({
        id: chapter.id,
        hash: chapter.hash,
        words: chapter.words,
      })),
      createdAt: iso(),
      turnEndedAt: null,
      cancelledAt: null,
    }

    await this.repo.ensureDir(this.absolute(bookId, analysisRunRelPath(runId)))
    await this.repo.ensureDir(
      this.absolute(bookId, `${analysisRunRelPath(runId)}/${ANALYSIS_SNAPSHOT_DIR}`),
    )
    await this.repo.ensureDir(
      this.absolute(bookId, `${analysisRunRelPath(runId)}/${ANALYSIS_STAGED_DIR}`),
    )
    await this.writeAnalysisRun(bookId, run)

    const pending: string[] = []
    for (const chapter of picked) {
      const snapshot = analysisSnapshotRelPath(runId, chapter.id)
      const snapshotDir = snapshot.split('/').slice(0, -1).join('/')
      await this.repo.ensureDir(join(this.bookDir(bookId), snapshotDir))
      await this.repo.writeText(this.absolute(bookId, snapshot), chapter.content)
      if (!scope.extract.includes(chapter.id)) continue
      pending.push(
        [chapter.id, chapter.title, String(chapter.words), snapshot].join('\t'),
      )
    }
    await this.repo.writeText(
      this.absolute(bookId, `${analysisRunRelPath(runId)}/${ANALYSIS_PENDING}`),
      `${pending.join('\n')}${pending.length > 0 ? '\n' : ''}`,
    )

    return { run, extract: scope.extract, reuse: scope.reuse }
  }

  /** Everything the panel needs to draw the run: state, progress, staged rows, report. */
  async analysisStatus(bookId: string): Promise<AnalysisStatus> {
    await this.ready()
    const meta = await this.requireMeta(bookId)
    const empty: AnalysisStatus = {
      runId: null,
      sessionId: null,
      layer: null,
      depth: null,
      phase: 'done',
      state: 'idle',
      scope: { chapters: 0, words: 0 },
      done: 0,
      staged: [],
      report: null,
      reportTruncated: false,
      createdAt: null,
      lastActivityAt: null,
    }
    if (bookLayout(meta) !== LAYOUT_V2) return empty

    const runs = await this.listAnalysisRuns(bookId)
    const run = runs[0]
    if (!run) return empty

    const tree = await this.readTree(bookId)
    const all = tree.volumes.flatMap((volume) => volume.chapters)
    const manifest = await this.reconcileCards(
      bookId,
      run,
      await this.readAnalysisManifest(bookId, all),
    )
    const state = await this.runState(bookId, run)

    let done = 0
    for (const chapter of run.chapters) {
      const card = manifest.chapters[chapter.id]
      if (card !== undefined && card.hash === chapter.hash) done += 1
    }

    const report = await this.readAnalysisReport(bookId, run.runId)
    const state_phase: AnalysisPhase =
      done < run.chapters.length ? 'extract' : report === null ? 'assemble' : 'done'
    const staged = await this.stagedFiles(bookId, run)

    // "Still alive" evidence: the newest card or staged write. Without it a slow
    // chapter looks exactly like a dead run, which is what the progress bar cannot
    // tell apart on its own.
    let activity = 0
    for (const chapter of run.chapters) {
      const card = await this.extractCardPath(bookId, chapter.id)
      if (card === null) continue
      const stat = await this.repo.stat(this.absolute(bookId, card))
      if (stat) activity = Math.max(activity, stat.mtimeMs)
    }
    for (const file of staged) {
      const stat = await this.repo.stat(
        this.absolute(bookId, analysisStagedRelPath(run.runId, file.path)),
      )
      if (stat) activity = Math.max(activity, stat.mtimeMs)
    }

    return {
      runId: run.runId,
      sessionId: run.sessionId,
      layer: run.layer,
      depth: run.depth,
      phase: state_phase,
      state,
      scope: {
        chapters: run.chapters.length,
        words: run.chapters.reduce((sum, chapter) => sum + chapter.words, 0),
      },
      done,
      staged,
      report: report === null ? null : report.slice(0, ANALYSIS_REPORT_MAX),
      reportTruncated: report !== null && report.length > ANALYSIS_REPORT_MAX,
      createdAt: run.createdAt,
      lastActivityAt: activity > 0 ? new Date(activity).toISOString() : null,
    }
  }

  private async requireRun(bookId: string, runId: string): Promise<AnalysisRunMeta> {
    const found = (await this.listAnalysisRuns(bookId)).find((run) => run.runId === runId)
    if (!found) throw notFound(`analysis run not found: ${runId}`)
    return found
  }

  /** One staged document next to the file it would replace (for the side-by-side view). */
  async readAnalysisStaged(
    bookId: string,
    runId: string,
    path: string,
  ): Promise<AnalysisStagedContent> {
    await this.ready()
    const meta = await this.requireMeta(bookId)
    if (bookLayout(meta) !== LAYOUT_V2) throw invalid('this book uses the v1 layout')
    const run = await this.requireRun(bookId, runId)
    if (!this.targetPathIsValid(path, run.layer)) throw invalid(`invalid staged path: ${path}`)
    const staged =
      (await this.repo.readText(
        this.absolute(bookId, analysisStagedRelPath(run.runId, path)),
      )) ?? null
    if (staged === null) throw notFound(`staged document not found: ${path}`)
    const target = (await this.repo.readText(this.absolute(bookId, path))) ?? ''
    return { path, staged, target, exists: target.length > 0 }
  }

  /**
   * Write the selected documents back, then drop the run.
   *
   * Only the AI block is replaced; everything the author wrote outside it is kept
   * byte for byte. The snapshot commit belongs to the Host (`core/` must not import
   * `host/git.ts`), so the returned result carries no commit.
   */
  async applyAnalysis(
    bookId: string,
    runId: string,
    paths: readonly string[],
  ): Promise<AnalysisApplyResult> {
    await this.ready()
    const meta = await this.requireMeta(bookId)
    if (bookLayout(meta) !== LAYOUT_V2) throw invalid('this book uses the v1 layout')
    const run = await this.requireRun(bookId, runId)
    if ((await this.runState(bookId, run)) !== 'ready') {
      throw conflict('this run has no report yet')
    }

    let applied = 0
    let skipped = 0
    for (const path of paths) {
      if (!this.targetPathIsValid(path, run.layer)) {
        skipped += 1
        continue
      }
      const staged = await this.repo.readText(
        this.absolute(bookId, analysisStagedRelPath(run.runId, path)),
      )
      if (staged === null) {
        skipped += 1
        continue
      }
      const target = (await this.repo.readText(this.absolute(bookId, path))) ?? ''
      const merged = spliceAutoRegion(target, staged)
      if (merged.kind === 'invalid' || merged.kind === 'noop') {
        skipped += 1
        continue
      }
      const absolute = this.absolute(bookId, path)
      const parent = path.split('/').slice(0, -1).join('/')
      if (parent.length > 0) await this.repo.ensureDir(join(this.bookDir(bookId), parent))
      await this.repo.writeText(absolute, merged.content)
      applied += 1
    }

    if (applied > 0) {
      const tree = await this.readTree(bookId)
      const all = tree.volumes.flatMap((volume) => volume.chapters)
      const manifest = await this.readAnalysisManifest(bookId, all)
      const coverage = manifest.coverage[run.layer] ?? { chapters: {}, updatedAt: iso() }
      const chapters = { ...coverage.chapters }
      for (const chapter of run.chapters) chapters[chapter.id] = chapter.hash
      manifest.coverage[run.layer] = { chapters, updatedAt: iso() }
      await this.writeAnalysisManifest(bookId, manifest)
      await this.writeMeta(bookId, { ...meta, updatedAt: iso() })
    }

    await this.repo.remove(this.absolute(bookId, analysisRunRelPath(run.runId)))
    return { applied, skipped, commit: null }
  }

  /** Drop a run without touching the book; the extract cards stay for the next batch. */
  async discardAnalysis(bookId: string, runId: string): Promise<void> {
    await this.ready()
    await this.requireMeta(bookId)
    await this.requireRun(bookId, runId)
    await this.repo.remove(this.absolute(bookId, analysisRunRelPath(runId)))
  }

  /** Soft cancel: the Agent may still finish the card it is writing (design §4.3). */
  async cancelAnalysis(bookId: string, runId: string): Promise<AnalysisRunMeta> {
    await this.ready()
    await this.requireMeta(bookId)
    const run = await this.requireRun(bookId, runId)
    if (run.cancelledAt !== null) return run
    const next: AnalysisRunMeta = { ...run, cancelledAt: iso() }
    await this.writeAnalysisRun(bookId, next)
    return next
  }

  /**
   * The analysis Session stopped its turn: remember it so the panel can offer
   * 「继续」 instead of a progress bar that will never move again.
   */
  async markAnalysisTurnEnded(bookId: string, sessionId: string): Promise<boolean> {
    const runs = await this.listAnalysisRuns(bookId)
    let marked = false
    for (const run of runs) {
      if (run.sessionId !== sessionId) continue
      if (run.turnEndedAt !== null) continue
      await this.writeAnalysisRun(bookId, { ...run, turnEndedAt: iso() })
      marked = true
    }
    return marked
  }

  /**
   * Resume an interrupted run: same frozen batch, same run directory.
   *
   * Cards written before the turn died are reused, so 「继续」 never re-reads a
   * chapter it already read. `turnEndedAt` goes back to null — the run is running
   * again from the panel's point of view.
   */
  async resumeAnalysis(
    bookId: string,
    runId: string,
    sessionId: string,
  ): Promise<{ run: AnalysisRunMeta; extract: string[]; reuse: string[] }> {
    await this.ready()
    const meta = await this.requireMeta(bookId)
    if (bookLayout(meta) !== LAYOUT_V2) throw invalid('this book uses the v1 layout')
    const run = await this.requireRun(bookId, runId)
    if ((await this.runState(bookId, run)) !== 'interrupted') {
      throw conflict('only an interrupted run can continue')
    }

    const tree = await this.readTree(bookId)
    const all = tree.volumes.flatMap((volume) => volume.chapters)
    const manifest = await this.reconcileCards(
      bookId,
      run,
      await this.readAnalysisManifest(bookId, all),
    )

    const extract: string[] = []
    const reuse: string[] = []
    if (run.layer !== 'beats') {
      for (const chapter of run.chapters) {
        const card = manifest.chapters[chapter.id]
        const usable =
          card !== undefined &&
          card.hash === chapter.hash &&
          (run.depth === 'standard' || card.depth === 'deep')
        if (usable) reuse.push(chapter.id)
        else extract.push(chapter.id)
      }
    }

    const next: AnalysisRunMeta = { ...run, sessionId, turnEndedAt: null }
    await this.writeAnalysisRun(bookId, next)
    return { run: next, extract, reuse }
  }

  /** One run, for the Host's prompt builder. */
  async analysisRun(bookId: string, runId: string): Promise<AnalysisRunMeta | null> {
    return (await this.listAnalysisRuns(bookId)).find((run) => run.runId === runId) ?? null
  }

  /** The Session behind the newest analysis run, for 「去会话」 and pending questions. */
  async analysisSession(bookId: string): Promise<string | null> {
    await this.ready()
    const meta = await this.requireMeta(bookId)
    if (bookLayout(meta) !== LAYOUT_V2) return null
    const runs = await this.listAnalysisRuns(bookId)
    return runs[0]?.sessionId ?? null
  }

  /* -------------------------------- helpers -------------------------------- */

  private bookDir(bookId: string): string {
    // One safe segment, not the generated `b_…` shape: a book adopted from a folder
    // the writer named keeps that name as its id.
    if (!bookIdPattern(bookId) && !isBookDirName(bookId)) {
      throw invalid(`invalid book id: ${bookId}`)
    }
    return join(this.libraryRoot, bookId)
  }

  private absolute(bookId: string, rel: string): string {
    return join(this.bookDir(bookId), ...rel.split('/'))
  }

  /**
   * Absolute path of a book, or of one file inside it.
   *
   * `rel` is book-relative (`chapters/vol-01/ch-0001-开端.md`) — the same string the
   * agent sees as its workspace path. Anything that climbs out of the book is
   * refused here, so the copy/reveal routes cannot be turned into a file browser.
   */
  bookPath(bookId: string, rel?: string): string {
    if (rel === undefined || rel.length === 0) return this.bookDir(bookId)
    const target = this.absolute(bookId, rel)
    if (!target.startsWith(`${this.bookDir(bookId)}${sep}`)) {
      throw invalid(`path escapes the book: ${rel}`)
    }
    return target
  }

  private defaultVolume(scanned: ScannedChapter[]): string {
    const volumes = scanned
      .map((chapter) => chapter.volumeId)
      .filter((id) => id.length > 0)
      .sort((a, b) => a.localeCompare(b))
    return volumes.at(-1) ?? DEFAULT_VOLUME
  }

  private async requireMeta(bookId: string): Promise<BookMeta> {
    const meta = await this.readMeta(bookId)
    if (!meta) throw notFound(`book not found: ${bookId}`)
    return meta
  }

  private async readMeta(bookId: string): Promise<BookMeta | null> {
    if (!isBookDirName(bookId)) return null
    const raw = await this.repo.readText(join(this.libraryRoot, bookId, BOOK_META_FILE))
    if (raw === null) return null
    try {
      const parsed = JSON.parse(raw) as Partial<BookMeta>
      if (typeof parsed.title !== 'string' || typeof parsed.id !== 'string') return null
      // Every field BookMeta declares has to be carried here. Anything missing is
      // dropped by the ~18 `writeMeta({ ...meta })` call sites that keep a
      // timestamp fresh — which is how tags and covers used to vanish one chapter
      // save after they were written.
      const tags = normalizeTags(parsed.tags)
      const cover = readCoverField(parsed.cover)
      // Tolerant on purpose: a hand-edited/unknown status reads as 连载 and a
      // damaged chapter plan reads as "no plan", never hiding the book.
      const serialStatus = normalizeSerialStatus(parsed.serialStatus)
      const plannedChapters = normalizePlannedChapters(parsed.plannedChapters)
      return {
        // A meta written before v2 has no field at all; an unknown value is treated
        // as v1 rather than guessed, so a hand-edited file never half-migrates.
        schemaVersion: parsed.schemaVersion === LAYOUT_V2 ? LAYOUT_V2 : 1,
        id: parsed.id,
        title: parsed.title,
        author: typeof parsed.author === 'string' ? parsed.author : '',
        summary: typeof parsed.summary === 'string' ? parsed.summary : '',
        ...(tags.length > 0 ? { tags } : {}),
        ...(cover ? { cover } : {}),
        ...(serialStatus !== 'serial' ? { serialStatus } : {}),
        ...(plannedChapters !== undefined ? { plannedChapters } : {}),
        coverColor: typeof parsed.coverColor === 'string' ? parsed.coverColor : COVER_COLORS[0]!,
        order: typeof parsed.order === 'number' ? parsed.order : 0,
        createdAt: typeof parsed.createdAt === 'string' ? parsed.createdAt : iso(),
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : iso(),
        ...(parsed.volumeTitles && typeof parsed.volumeTitles === 'object'
          ? { volumeTitles: normalizeVolumeTitles(parsed.volumeTitles) }
          : {}),
        ...(normalizeModelSelection(parsed.model)
          ? { model: normalizeModelSelection(parsed.model)! }
          : {}),
      }
    } catch {
      return null
    }
  }

  private async writeMeta(bookId: string, meta: BookMeta): Promise<void> {
    await this.repo.writeText(
      join(this.libraryRoot, bookId, BOOK_META_FILE),
      `${JSON.stringify(meta, null, 2)}\n`,
    )
  }

  private async allMetas(): Promise<BookMeta[]> {
    const entries = await this.repo.listDir(this.libraryRoot).catch(() => [])
    const metas: BookMeta[] = []
    for (const entry of entries) {
      if (entry.type !== 'directory' || entry.name.startsWith('.')) continue
      const meta = await this.readMeta(entry.name)
      if (meta) metas.push(meta)
    }
    return metas
  }

  private async scanChapters(bookId: string): Promise<ScannedChapter[]> {
    const root = join(this.libraryRoot, bookId, CHAPTERS_DIR)
    const entries = await this.repo.listDir(root).catch(() => [])
    const out: ScannedChapter[] = []
    const takeFile = (volumeId: string, name: string): void => {
      const parsed = parseChapterFileName(name)
      if (!parsed) return
      out.push({
        id: volumeId ? `${CHAPTERS_DIR}/${volumeId}/${name}` : `${CHAPTERS_DIR}/${name}`,
        volumeId,
        number: parsed.number,
        title: parsed.title,
      })
    }
    for (const entry of entries) {
      // `.` hides plugin bookkeeping and `_` marks a template (`_template.md`):
      // neither is a chapter, and both are things a writer leaves in the folder.
      if (entry.name.startsWith('.') || entry.name.startsWith('_')) continue
      if (entry.type === 'file') {
        takeFile('', entry.name)
        continue
      }
      const inner = await this.repo.listDir(join(root, entry.name)).catch(() => [])
      for (const child of inner) {
        if (child.type !== 'file') continue
        if (child.name.startsWith('.') || child.name.startsWith('_')) continue
        takeFile(entry.name, child.name)
      }
    }
    return out.sort((a, b) => {
      if (a.volumeId !== b.volumeId) return a.volumeId.localeCompare(b.volumeId)
      return a.number - b.number || a.title.localeCompare(b.title)
    })
  }

  private async ensureStats(
    bookId: string,
    scanned: ScannedChapter[],
  ): Promise<Record<string, StatsEntry>> {
    // Serialized per book: two overlapping scans would otherwise both see the same
    // "previous" row and record the same words twice in the daily ledger.
    return this.withLock(`stats:${bookId}`, async () => {
      const stats = await this.readStats(bookId)
      let dirty = false
      const next: Record<string, StatsEntry> = {}
      for (const chapter of scanned) {
        const absolute = this.absolute(bookId, chapter.id)
        const stat = await this.repo.stat(absolute)
        if (!stat) continue
        const previous = stats[chapter.id]
        if (previous && previous.mtimeMs === stat.mtimeMs) {
          next[chapter.id] = previous
          continue
        }
        const content = (await this.repo.readText(absolute)) ?? ''
        const words = countWords(content)
        // Reached only for a chapter that is new here or whose file moved since the
        // last index: either way this row describes different text, so it is a draft.
        next[chapter.id] = {
          words,
          mtimeMs: stat.mtimeMs,
          status: 'draft',
        }
        dirty = true
        // A file may have been written by a native editor or an Agent turn instead of
        // saveChapter. `previous` exists only for text this Host already counted, so
        // imports and first scans never show up as "written today"; the change is
        // credited to the day the file was last written, not the day we noticed.
        if (previous) await this.recordWords(localDay(new Date(stat.mtimeMs)), words - previous.words)
      }
      if (dirty || Object.keys(next).length !== Object.keys(stats).length) {
        await this.writeStats(bookId, next)
      }
      return next
    })
  }

  private async readStats(bookId: string): Promise<Record<string, StatsEntry>> {
    const raw = await this.repo.readText(join(this.libraryRoot, bookId, STATS_FILE))
    if (raw === null) return {}
    try {
      const parsed = JSON.parse(raw) as Stats
      const chapters = parsed?.chapters
      if (!chapters || typeof chapters !== 'object') return {}
      const clean: Record<string, StatsEntry> = {}
      for (const [key, value] of Object.entries(chapters)) {
        if (
          value &&
          typeof value === 'object' &&
          typeof (value as StatsEntry).words === 'number' &&
          typeof (value as StatsEntry).mtimeMs === 'number'
        ) {
          const entry = value as StatsEntry
          clean[key] = {
            words: entry.words,
            mtimeMs: entry.mtimeMs,
            status: entry.status === 'done' ? 'done' : 'draft',
          }
        }
      }
      return clean
    } catch {
      return {}
    }
  }

  private async writeStats(bookId: string, chapters: Record<string, StatsEntry>): Promise<void> {
    await this.repo.ensureDir(join(this.libraryRoot, bookId, PRIVATE_DIR))
    await this.repo.writeText(
      join(this.libraryRoot, bookId, STATS_FILE),
      `${JSON.stringify({ chapters }, null, 2)}\n`,
    )
  }

  /**
   * Write one chapter's entry, keeping its status unless the patch says otherwise.
   *
   * `reopenOnMtime` is for the readers (chapter open, tree scan): a file whose mtime
   * moved since it was indexed was written by an editor or an Agent turn, and a
   * settled chapter reopens — 「完成」 describes this version of the text, not a
   * permission, so it cannot outlive the text it was given for.
   */
  private async patchStats(
    bookId: string,
    chapterId: string,
    patch: { words: number; mtimeMs: number; status?: ChapterStatus; reopenOnMtime?: boolean },
  ): Promise<StatsEntry> {
    return this.withLock(`stats:${bookId}`, async () => {
      const stats = await this.readStats(bookId)
      const previous = stats[chapterId]
      const moved = previous !== undefined && previous.mtimeMs !== patch.mtimeMs
      const next: StatsEntry = {
        words: patch.words,
        mtimeMs: patch.mtimeMs,
        status: patch.status ?? (patch.reopenOnMtime === true && moved ? 'draft' : previous?.status ?? 'draft'),
      }
      stats[chapterId] = next
      await this.writeStats(bookId, stats)
      // Only a chapter the Host had already counted can produce a delta: a new or
      // imported chapter starts its own baseline instead of counting as today's work.
      if (previous) await this.recordWords(localDay(new Date(patch.mtimeMs)), patch.words - previous.words)
      return next
    })
  }

  /**
   * Add a chapter's word change to the local day's ledger row.
   *
   * Deliberately swallowed: the ledger is a convenience on top of the manuscript, and
   * a failed ledger write (read-only folder, full disk) must never fail the save that
   * triggered it. A missing row simply means that day has no recorded words.
   */
  private async recordWords(day: string, delta: number): Promise<void> {
    if (!Number.isFinite(delta) || Math.round(delta) === 0) return
    try {
      await this.updateState((state) => {
        const current = normalizeLedger(state.daily)
        const next = addWords(current, day, delta)
        if (next === current) return state
        return { ...state, daily: next }
      })
    } catch {
      /* bookkeeping only */
    }
  }

  /**
   * Beats follow their chapter. Best-effort: a missing beats file is normal, and a
   * failed move must never fail the chapter move (the beats are a plan, the chapter
   * is the manuscript).
   */
  /** Mirror path without validating the file name: two-phase renumber uses temp names. */
  private beatsFileOf(chapterRel: string, layout: BookLayout): string {
    return `${beatsDir(layout)}/${chapterRel.slice(CHAPTERS_DIR.length + 1)}`
  }

  private async moveBeats(bookId: string, fromChapter: string, toChapter: string): Promise<void> {
    const meta = await this.requireMeta(bookId)
    const layout = bookLayout(meta)
    const fromRel = this.beatsFileOf(fromChapter, layout)
    const toRel = this.beatsFileOf(toChapter, layout)
    const from = this.absolute(bookId, fromRel)
    const to = this.absolute(bookId, toRel)
    if ((await this.repo.stat(from)) === null) return
    try {
      await this.repo.ensureDir(
        join(this.bookDir(bookId), beatsDir(layout), ...toRel.split('/').slice(2, -1)),
      )
      await this.repo.rename(from, to)
    } catch {
      // Beats are regenerable; a stale file is better than a half-renamed chapter.
    }
  }

  private async moveStats(bookId: string, from: string, to: string): Promise<void> {
    const stats = await this.readStats(bookId)
    const entry = stats[from]
    if (!entry) return
    delete stats[from]
    stats[to] = entry
    await this.writeStats(bookId, stats)
  }

  private async readState(): Promise<PluginState> {
    return this.statePort.read()
  }

  private async writeState(state: PluginState): Promise<void> {
    await this.statePort.write(state)
  }

  /**
   * Read-modify-write of the library state, one at a time.
   *
   * Every caller below is `{ ...(await readState()), field }`, so two requests that
   * overlap (open a book while a session gets bound; save settings while a book
   * opens) would each write a snapshot that predates the other's field and silently
   * drop it. Serializing on one key keeps the whole file consistent; the writes are
   * tiny and rare, so the queue costs nothing measurable.
   */
  private async updateState(
    mutate: (current: PluginState) => PluginState,
  ): Promise<PluginState> {
    return this.withLock('state.json', async () => {
      const current = await this.readState()
      const next = mutate(current)
      // A no-op mutation (binding a session that is already bound) writes nothing.
      if (next !== current) await this.writeState(next)
      return next
    })
  }

  private async withLock<T>(key: string, run: () => Promise<T>): Promise<T> {
    const previous = this.writeLocks.get(key) ?? Promise.resolve()
    const next = previous.then(run, run)
    this.writeLocks.set(
      key,
      next.then(
        () => undefined,
        () => undefined,
      ),
    )
    try {
      return await next
    } finally {
      if (this.writeLocks.get(key) === next) this.writeLocks.delete(key)
    }
  }

  /* -------------------------------- 制作 -------------------------------- */

  /**
   * 制作内容（`assets/` 与 `productions/`）的薄门面。业务规则在 `production.ts`，
   * 这里只负责：确认书存在、串行锁、以及把资产的"被引用次数"补上。
   */

  private prodDeps(bookId: string): production.ProdDeps {
    return { repo: this.repo, root: join(this.libraryRoot, bookId) }
  }

  async listProductions(bookId: string): Promise<production.LoadedProduction[]> {
    await this.ready()
    await this.requireMeta(bookId)
    return production.listProductions(this.prodDeps(bookId))
  }

  async createProduction(
    bookId: string,
    input: { id?: string; title: string; form: unknown; source?: ProductionMeta['source'] },
  ): Promise<ProductionMeta> {
    await this.ready()
    await this.requireMeta(bookId)
    return this.withLock(`prod\0${bookId}`, () =>
      production.createProduction(this.prodDeps(bookId), input),
    )
  }

  async readProduction(bookId: string, productionId: string): Promise<production.LoadedProduction | null> {
    await this.ready()
    await this.requireMeta(bookId)
    return production.loadProduction(this.prodDeps(bookId), productionId)
  }

  async listProdItems(bookId: string, productionId: string): Promise<ProdItem[]> {
    await this.ready()
    await this.requireMeta(bookId)
    return production.listItems(this.prodDeps(bookId), productionId)
  }

  async readProdItem(bookId: string, productionId: string, path: string): Promise<ProdItem | null> {
    await this.ready()
    await this.requireMeta(bookId)
    return production.readItem(this.prodDeps(bookId), productionId, path)
  }

  async saveProdItem(
    bookId: string,
    productionId: string,
    path: string,
    input: Parameters<typeof production.saveItem>[3],
  ): Promise<production.SavedItem> {
    await this.ready()
    await this.requireMeta(bookId)
    return this.withLock(`prod\0${bookId}\0${productionId}`, () =>
      production.saveItem(this.prodDeps(bookId), productionId, path, input),
    )
  }

  async createProdItem(
    bookId: string,
    productionId: string,
    parent: string,
    input: Parameters<typeof production.createItem>[3],
  ): Promise<ProdItem> {
    await this.ready()
    await this.requireMeta(bookId)
    return this.withLock(`prod\0${bookId}\0${productionId}`, () =>
      production.createItem(this.prodDeps(bookId), productionId, parent, input),
    )
  }

  async moveProdItem(
    bookId: string,
    productionId: string,
    path: string,
    to: number,
  ): Promise<ProdItem[]> {
    await this.ready()
    await this.requireMeta(bookId)
    return this.withLock(`prod\0${bookId}\0${productionId}`, () =>
      production.moveItem(this.prodDeps(bookId), productionId, path, to),
    )
  }

  async deleteProdItem(bookId: string, productionId: string, path: string): Promise<void> {
    await this.ready()
    await this.requireMeta(bookId)
    await this.withLock(`prod\0${bookId}\0${productionId}`, () =>
      production.deleteItem(this.prodDeps(bookId), productionId, path),
    )
  }

  async deleteProdScene(
    bookId: string,
    productionId: string,
    dir: string,
  ): Promise<{ removed: number }> {
    await this.ready()
    await this.requireMeta(bookId)
    const result = await this.withLock(`prod\0${bookId}\0${productionId}`, () =>
      production.deleteScene(this.prodDeps(bookId), productionId, dir),
    )
    return { removed: result.removed }
  }

  /** 资产列表，附上"被多少条目引用"——改形象前要让人知道影响面。 */
  async listAssets(bookId: string): Promise<AssetCard[]> {
    await this.ready()
    await this.requireMeta(bookId)
    const deps = this.prodDeps(bookId)
    const [assets, productions] = await Promise.all([
      production.listAssets(deps),
      production.listProductions(deps),
    ])
    const usage: Record<string, number> = {}
    for (const loaded of productions) {
      if (!loaded.meta) continue
      for (const item of await production.listItems(deps, loaded.id)) {
        for (const id of production.assetIdsOf(item)) usage[id] = (usage[id] ?? 0) + 1
      }
    }
    return assets.map((asset) => ({ ...asset, usage: usage[asset.id] ?? 0 }))
  }

  async readAsset(bookId: string, id: string): Promise<AssetCard | null> {
    await this.ready()
    await this.requireMeta(bookId)
    return production.readAsset(this.prodDeps(bookId), id)
  }

  async saveAsset(
    bookId: string,
    id: string,
    input: Parameters<typeof production.saveAsset>[2],
  ): Promise<AssetCard> {
    await this.ready()
    await this.requireMeta(bookId)
    return this.withLock(`prod\0${bookId}`, () =>
      production.saveAsset(this.prodDeps(bookId), id, input),
    )
  }

  async putAssetMedia(
    bookId: string,
    name: string,
    bytes: Uint8Array,
  ): Promise<{ path: string; bytes: number }> {
    await this.ready()
    await this.requireMeta(bookId)
    return this.withLock(`prod\0${bookId}`, () =>
      production.putAssetMedia(this.prodDeps(bookId), name, bytes),
    )
  }

  async prodStaleReport(bookId: string, productionId: string): Promise<production.StaleReport> {
    await this.ready()
    await this.requireMeta(bookId)
    return production.staleReport(this.prodDeps(bookId), productionId)
  }

  async readProdPrompt(bookId: string, productionId: string, itemPath: string) {
    await this.ready()
    await this.requireMeta(bookId)
    return production.readPrompt(this.prodDeps(bookId), productionId, itemPath)
  }

  async writeProdPrompt(
    bookId: string,
    productionId: string,
    itemPath: string,
    input: Parameters<typeof production.writePrompt>[3],
  ): Promise<void> {
    await this.ready()
    await this.requireMeta(bookId)
    await this.withLock(`prod\0${bookId}\0${productionId}`, () =>
      production.writePrompt(this.prodDeps(bookId), productionId, itemPath, input),
    )
  }

  async listProdTakes(bookId: string, productionId: string, itemPath: string): Promise<TakeMeta[]> {
    await this.ready()
    await this.requireMeta(bookId)
    return production.listTakes(this.prodDeps(bookId), productionId, itemPath)
  }

  /** Exposed for the Host's state file implementation. */
  get stateFile(): string {
    return join(this.libraryRoot, PRIVATE_DIR, 'state.json')
  }

}
