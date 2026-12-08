/**
 * Wire types shared by the Host half and the Client half.
 *
 * No Host imports and no Node built-ins: the Client bundle imports this module for
 * types only, and nothing here may pull runtime weight into the browser.
 */

/** HTTP verbs this bundle registers on the gated `/api/motai` prefix. */
export type ApiVerb = 'GET' | 'POST'

/** M0 spike verdicts (docs/specs/2026-12-08-motai-design-v0.3.md §14.1). */
export type SpikeId = 'S1' | 'S2' | 'S3' | 'S4' | 'S5' | 'S6'

export type SpikeStatus = 'ok' | 'pending' | 'unverified'

export interface ApiOk<T> {
  ok: true
  data: T
}

export interface ApiErr {
  ok: false
  code: string
  message: string
  details?: unknown
}

export type ApiResult<T> = ApiOk<T> | ApiErr

/** Stable machine codes; the Client localizes them, the Host logs `message`. */
export type MotaiErrorCode =
  | 'not_found'
  | 'conflict'
  | 'invalid_argument'
  | 'limit_exceeded'
  | 'unavailable'
  | 'internal'

export type ChapterStatus = 'draft' | 'done'

export interface HealthReport {
  /** Bundle version from package.json. */
  version: string
  api: { prefix: string; verbs: ApiVerb[] }
  /** Host services this bundle can see right now (`ctx.get(name)`). */
  capabilities: Record<string, boolean>
  /** Where books live on disk. */
  libraryRoot: string
  spikes: Record<SpikeId, SpikeStatus>
}

/** `book.json` on disk. The file is the source of truth; ids stay stable. */
/**
 * A book cover.
 *
 * Both variants travel as a data URL inside `book.json` so the whole metadata
 * stays one plain JSON file (no sidecar assets, no new route, still greppable and
 * `git`-diffable). That is only affordable because the payload is small: a
 * generated cover is a ~2 KB SVG, and an uploaded one is downscaled in the browser
 * to 480×640 JPEG before it is sent. The Host refuses anything over
 * `COVER_MAX_CHARS`.
 */
export interface BookCover {
  /** `svg` for covers generated here, `image` for the ones the writer uploaded. */
  kind: 'svg' | 'image'
  /** `data:image/svg+xml;utf8,…` or `data:image/jpeg;base64,…`. */
  url: string
}

export interface BookMeta {
  schemaVersion: 1
  id: string
  title: string
  author: string
  summary: string
  /** Ordered by the writer; capped at 8, 24 characters each. */
  tags?: string[]
  /** Absent means "no artwork yet" — the shelf then draws the `coverColor` gradient. */
  cover?: BookCover
  coverColor: string
  order: number
  createdAt: string
  updatedAt: string
  /** Display titles for volume directories, e.g. `{ "vol-01": "第一卷 风起" }`. */
  volumeTitles?: Record<string, string>
}

export interface BookListEntry {
  id: string
  title: string
  author: string
  summary: string
  tags: string[]
  /** Data URL when the book has artwork; the shelf falls back to `coverColor`. */
  coverUrl?: string
  coverColor: string
  chapterCount: number
  words: number
  updatedAt: string
}

export interface ChapterNode {
  /** Path relative to the book directory, e.g. `chapters/vol-01/ch-0001-开端.md`. */
  id: string
  title: string
  /** Display number parsed from the file name; 0 when the name has none. */
  number: number
  words: number
  status: ChapterStatus
}

export interface VolumeNode {
  /** Volume directory name, e.g. `vol-01`; empty string for the ungrouped root. */
  id: string
  /** Display title: `book.json`'s `volumeTitles[id]` when set, else the directory name. */
  title: string
  chapters: ChapterNode[]
}

export interface BookTree {
  book: BookMeta
  volumes: VolumeNode[]
  words: number
}

export interface ChapterContent {
  id: string
  title: string
  content: string
  /** Content hash the Client must echo back to save. */
  etag: string
  words: number
}

export interface SaveChapterResult {
  etag: string
  words: number
  updatedAt: string
}

export interface OpenSessionResult {
  workspaceId: string
  /** The writing session bound to this book (created on first use). */
  sessionId: string
  workspaceCreated: boolean
  sessionCreated: boolean
}

/** Which writing action the panel asks the agent to perform (v0.3 §12.3). */
export type WriteMode = 'continue' | 'review' | 'rewrite' | 'beats'

export interface WriteRequestInput {
  bookId: string
  chapterId?: string
  mode: WriteMode
  /** Free-form extra instruction from the user. */
  instruction?: string
  /** Selected text, for `rewrite`. */
  selection?: string
  /** Explicit session; omitted means "the book's bound writing session". */
  sessionId?: string
}

export interface WriteRequestResult {
  sessionId: string
  requestId: string
  mode: WriteMode
}

/**
 * Last answer of the book's writing session.
 *
 * The conversation is no longer opened for the user, so this is how a review or
 * a "what I changed" note reaches the panel: `text` is empty until the session
 * answers, and `truncated` marks an answer cut to the receipt budget.
 */
export interface SessionReceipt {
  sessionId: string | null
  text: string
  truncated: boolean
}

/** Library-wide preferences, persisted in `<libraryRoot>/.motai/state.json`. */
export interface MotaiSettings {
  /** Editor autosave debounce, clamped to 200–5000 ms. */
  autosaveMs: number
  /** Bytes of the lore index the writing prompt may carry, clamped to 4–64 KiB. */
  contextBudgetBytes: number
  defaultExportFormat: 'md' | 'txt'
  /** Commit one snapshot per agent turn inside the book directory. */
  snapshotPerTurn: boolean
}

/**
 * One recently written chapter, across the whole library.
 *
 * Derived from the per-chapter `mtimeMs` the Host already keeps in `stats.json`
 * (`ensureStats`), so the bookshelf can say "you were in chapter 2 twelve minutes
 * ago" without any new bookkeeping and without inventing activity data.
 */
export interface RecentChapter {
  bookId: string
  bookTitle: string
  coverColor: string
  chapterId: string
  chapterTitle: string
  chapterNumber: number
  volumeTitle: string
  words: number
  /** Last write time, ISO 8601. */
  at: string
}

/** Chapters touched per day over the last week; `days` are local ISO dates. */
export interface ShelfActivity {
  days: string[]
  counts: number[]
}

export interface MotaiState {
  schemaVersion: string
  books: BookListEntry[]
  lastBookId: string | null
  settings: MotaiSettings
  /** Newest first, capped at 12. Empty on a fresh library. */
  recent: RecentChapter[]
  activity: ShelfActivity
}

/** How much of a lore entry the writing context injects (v0.3 §7.4). */
export type LoreLevel = 'name' | 'brief' | 'full'

export interface LoreEntry {
  /** Path relative to the book directory, e.g. `setting/lore/人物/江烬.md`. */
  path: string
  group: string
  /** File name without extension; the entry's stable name. */
  name: string
  title: string
  level: LoreLevel
  aliases: string[]
  words: number
  summary: string
}

export interface LoreContent extends LoreEntry {
  content: string
}

/** How a bulk lore import is read; `auto` sniffs JSON vs CSV. */
export type LoreImportFormat = 'auto' | 'json' | 'csv'

/** One parsed row of a bulk lore import, before the service validates it. */
export interface LoreImportRow {
  /** Entry name: becomes the file name and the `title` frontmatter. */
  name: string
  group?: string
  title?: string
  aliases: string[]
  level?: LoreLevel
  body: string
}

export interface LoreImportResult {
  imported: number
  overwritten: number
  skipped: number
  failed: Array<{ name: string; reason: string }>
  /** Row-level parse complaints (missing names, bad JSON…). */
  errors: string[]
  paths: string[]
  format: 'json' | 'csv'
}

export type ExportScope = 'book' | 'volume' | 'chapter'
export type ExportFormat = 'md' | 'txt' | 'epub'

/** Per-chapter beats (细纲): a small Markdown plan stored beside the chapter. */
export interface BeatsContent {
  chapterId: string
  /** Path relative to the book directory, e.g. `setting/beats/vol-01/ch-0001-开端.md`. */
  path: string
  content: string
  words: number
  exists: boolean
}

/** One row of the whole-book beats overview. */
export interface BeatsOverviewRow {
  chapterId: string
  title: string
  volume: string
  /** Chapter word count. */
  words: number
  /** Beats word count; 0 when the chapter has none. */
  beatsWords: number
  /** First line of the beats, for the list preview. */
  excerpt: string
}

export interface BeatsOverview {
  rows: BeatsOverviewRow[]
  chapters: number
  planned: number
  words: number
}

export interface ExportResult {
  filename: string
  /** Markdown/plain text as-is; base64 when `encoding` is `base64` (EPUB). */
  content: string
  encoding: 'text' | 'base64'
  chapters: number
  words: number
  /** Non-fatal notes, e.g. images that could not be embedded in an EPUB. */
  warnings?: string[]
}

/** One per-turn version of a book: a git commit inside the book directory. */
export interface SnapshotEntry {
  /** Full commit hash; `restore` takes this. */
  ref: string
  /** Abbreviated hash for display. */
  short: string
  /** Commit time (ISO 8601). */
  time: string
  subject: string
}

export interface SnapshotListResult {
  versions: SnapshotEntry[]
  /** Whether this book has a version history at all (needs `git` on the machine). */
  isRepo: boolean
}

/** How an imported manuscript is cut into chapters (v0.3 §7.5). */
export type ImportPatternId = 'cn' | 'cn-chapter' | 'markdown' | 'chapter-en'

export interface ImportPatternInfo {
  id: ImportPatternId
  label: { zh: string; en: string }
  /** One example heading this rule matches, shown next to the rule in the picker. */
  sample: string
}

/** One row of the import preview table. */
export interface ImportChapterPreview {
  /** 1-based position in the new book. */
  index: number
  title: string
  /** Volume heading above the chapter; empty when the manuscript has none. */
  volume: string
  words: number
  excerpt: string
}

export interface ImportPreview {
  fileName: string
  encoding: string
  patternId: ImportPatternId
  /** Every rule the client may re-run the split with. */
  patterns: ImportPatternInfo[]
  /** Whether volume headings were honoured for this split. */
  volumes: boolean
  chapterCount: number
  volumeCount: number
  words: number
  /** First `IMPORT_PREVIEW_CHAPTERS` chapters only. */
  chapters: ImportChapterPreview[]
  truncated: boolean
  /** Non-fatal notes: encoding fallback, preamble kept as a chapter, no headings found. */
  warnings: string[]
}

/** One staged chunk accepted by `POST /import/upload`. */
export interface ImportUploadResult {
  uploadId: string
  /** Bytes staged so far, so the client can show progress without trusting itself. */
  size: number
}

export interface ImportResult {
  book: BookMeta
  chapterCount: number
  volumeCount: number
  words: number
  encoding: string
  warnings: string[]
}

/**
 * Upper bound for one imported manuscript. A finished web novel runs 10–30 MB, so
 * the cap is generous; the file itself travels in `IMPORT_CHUNK_BYTES` slices.
 */
export const IMPORT_MAX_BYTES = 64 * 1024 * 1024
/** Raw bytes per upload chunk: base64 makes this ~2.7 MiB, under the 4 MiB body cap. */
export const IMPORT_CHUNK_BYTES = 2 * 1024 * 1024
/** Upper bound for chapters produced by one import (a 2000-chapter serial fits). */
export const IMPORT_MAX_CHAPTERS = 5000
/** Rows the preview response carries. */
export const IMPORT_PREVIEW_CHAPTERS = 12

/** Upper bound for one chapter body (v0.3 §8.1). */
export const CHAPTER_MAX_BYTES = 2 * 1024 * 1024

/** Upper bound for any JSON request body this bundle accepts. */
export const REQUEST_MAX_BYTES = 4 * 1024 * 1024
