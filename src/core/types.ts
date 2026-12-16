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
  | 'not_directory'
  | 'not_writable'
  | 'library_missing'
  | 'env_override'
  | 'unsafe_path'
  | 'needs_confirm'
  | 'same_root'
  | 'inside_library'
  | 'empty_library'
  | 'archive_too_large'
  | 'archive_corrupt'
  | 'unsupported_format'
  | 'book_busy'
  | 'book_conflict'
  | 'import_failed'

/** Where the active library root came from. */
export type LibraryRootSource = 'env' | 'config' | 'default'

export type ChapterStatus = 'draft' | 'done'

export interface HealthReport {
  /** 正在跑的这份代码的版本（读它旁边的 package.json）；空串 = 读不到，界面不显示。 */
  version: string
  api: { prefix: string; verbs: ApiVerb[] }
  /** Host services this bundle can see right now (`ctx.get(name)`). */
  capabilities: Record<string, boolean>
  /** Where books live on disk. */
  libraryRoot: string
  /** `env` when MOTAI_LIBRARY pins it (the settings page then only reports it). */
  libraryRootSource: LibraryRootSource
  /** False when the root is pinned by the environment. */
  libraryRootEditable: boolean
  /** `~/Documents/MoTai`, shown as the fallback in the settings dialog. */
  libraryRootDefault: string
  /** True only when the root exists and is a directory. */
  libraryExists: boolean
  /**
   * Host OS (`darwin` / `win32` / `linux`).
   *
   * The panel names the file manager from this: 「在 Finder 中显示」/「在资源管理器中显示」/
   * 「在文件管理器中显示」.
   */
  platform: string
  /** A broken/newer bootstrap file, or a missing explicit root. */
  libraryRootWarning?: string
  spikes: Record<SpikeId, SpikeStatus>
}

/** Result of `POST /library/check`; computed without creating anything. */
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

/** Result of `POST /library/switch`. */
export interface LibrarySwitchResult {
  health: HealthReport
  state: MotaiState
  seeded: { settings: boolean; skeleton: boolean }
  warnings: string[]
}

/** Result of `POST /library/export`; the archive is written to `path`, not downloaded. */
export interface LibraryExportResult {
  path: string
  bytes: number
  /** How many books went into the package. */
  books: number
  warnings: string[]
  /** Writing sessions whose cwd sits inside the current library. */
  activeSessions: number
}

/** One book row in the import preview. */
export interface LibraryImportBook {
  id: string
  title: string
  author: string
  chapters: number | null
  words: number | null
  bytes: number
  /** `<root>/<id>` already exists; the default is to leave it unchecked. */
  conflict: boolean
  /** An active writing session owns this book; replacing it is refused. */
  busy: boolean
  /** Title of the existing book when `conflict` is true. */
  existingTitle?: string
  /** Another book already has this title under a different id. */
  sameTitleAs?: string
}

/** Result of `POST /library/import/preview`; nothing on disk has changed yet. */
export interface LibraryImportPreview {
  formatVersion: number
  createdAt: string
  appVersion: string
  libraryName: string
  books: LibraryImportBook[]
  skeleton: 'install' | 'keep'
  warnings: string[]
  /** Size of the uploaded package in bytes. */
  totalBytes: number
  totalBooks: number
}

/** One book that could not be imported; other books still proceed. */
export interface LibraryImportFailure {
  id: string
  code: MotaiErrorCode
  message: string
}

/** Result of `POST /library/import/commit`. */
export interface LibraryImportResult {
  imported: string[]
  replaced: string[]
  skipped: string[]
  failed: LibraryImportFailure[]
  skeleton: 'installed' | 'kept'
  /** Present when at least one old book was moved aside; its parent directory. */
  trashDir?: string
}

/** `book.json` on disk. The file is the source of truth; ids stay stable. */
/**
 * A book cover.
 *
 * Both variants travel as a data URL inside `book.json` so the whole metadata
 * stays one plain JSON file (no sidecar assets, no new route, still greppable and
 * `git`-diffable). That is only affordable because the payload is small: a
 * generated cover is a ~2 KB SVG, and an uploaded one is downscaled in the browser
 * to 600×800 JPEG before it is sent. The Host refuses anything over
 * `COVER_MAX_CHARS`.
 */
export interface BookCover {
  /** `svg` for covers generated here, `image` for the ones the writer uploaded. */
  kind: 'svg' | 'image'
  /** `data:image/svg+xml;utf8,…` or `data:image/jpeg;base64,…`. */
  url: string
}

/**
 * A cover the writing agent left on disk, ready to be adopted into `book.json`.
 *
 * `svg` drafts travel as their source text (a few KB); raster drafts travel as
 * base64 and are downscaled in the browser before they are adopted.
 */
export interface CoverDraft {
  exists: boolean
  /** Path relative to the book directory, e.g. `.motai/covers/cover.svg`. */
  path?: string
  kind?: 'svg' | 'image'
  /** Data URL. */
  url?: string
  bytes?: number
  /** ISO 8601 write time, so the client can tell a new draft from the old one. */
  updatedAt?: string
}

/** Which vendor's image API a cover request goes to. */
export type ImageProviderId =
  | 'ark'
  | 'dashscope'
  | 'openai'
  | 'siliconflow'
  | 'zhipu'
  | 'custom'

/**
 * The image model that draws AI covers.
 *
 * Deliberately separate from `MotaiSettings.defaultModel`: DSH's model catalog is
 * chat-only, while image generation is another endpoint with its own price and its
 * own key. Stored in `<library>/.motai/state.json`; the key itself lives in the DSH
 * credential store (`motai/image-<provider>`), never in the library — a library is
 * user data that may be synced or committed.
 */
export interface ImageModelSettings {
  provider: ImageProviderId
  /** Root URL the adapter appends its path to, e.g. `https://api.openai.com/v1`. */
  baseUrl: string
  /** Vendor model id, or an inference endpoint id. */
  model: string
  /** Last connectivity check. Diagnostic only; never a credential. */
  lastCheck: { at: string; ok: boolean; message: string } | null
}

/** One row of the provider picker; fills the address and a suggested model. */
export interface ImageProviderPreset {
  id: ImageProviderId
  name: string
  baseUrl: string
  model: string
  /** Example price written next to 「测试连接」. */
  priceNote: string
  /** The vendor's image API is submit-then-poll; not wired in the first release. */
  async: boolean
}

/** What Settings renders: the model config plus whether this provider's key exists. */
export interface ImageModelView {
  settings: ImageModelSettings
  /** True when the `motai/image-<provider>` record exists; the value never leaves the Host. */
  hasKey: boolean
  presets: ImageProviderPreset[]
}

/** Result of one connectivity check (the test button). */
export interface ImageTestResult {
  ok: boolean
  message: string
  ms: number
}

/**
 * Where a book stands in its serialisation. Missing on disk means `serial`
 * (连载中): an old library simply keeps showing the default badge.
 */
export type BookSerialStatus = 'serial' | 'completed' | 'paused'

export interface BookMeta {
  /** 1: `setting/…` tree; 2: the layered v2 tree (see layout.ts). Absent means 1. */
  schemaVersion: 1 | 2
  id: string
  title: string
  author: string
  summary: string
  /** Ordered by the writer; capped at 8, 24 characters each. */
  tags?: string[]
  /** Absent means "no artwork yet" — the shelf then draws the `coverColor` gradient. */
  cover?: BookCover
  /** Serial state for the cover badge. Absent means `serial` (连载). */
  serialStatus?: BookSerialStatus
  /**
   * Planned chapter count, written by the author. Absent/0 = no plan yet; the
   * shelf then shows how many chapters exist without drawing a target bar.
   */
  plannedChapters?: number
  coverColor: string
  order: number
  createdAt: string
  updatedAt: string
  /** Display titles for volume directories, e.g. `{ "vol-01": "第一卷 风起" }`. */
  volumeTitles?: Record<string, string>
  /**
   * The model this book writes with (v0.3 §12.7).
   *
   * Stored with the book, not with the profile, because a writer runs several
   * books at once and a lone global default would make them fight over it. Written
   * once when the book's first writing session opens (the default of that moment),
   * then only by the composer's model capsule. Absent means "seed from the default".
   */
  model?: MotaiModelSelection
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
  /** Always present in the list: a missing status reads as `serial`. */
  serialStatus: BookSerialStatus
  /** Absent when the author has not set a chapter plan. */
  plannedChapters?: number
}

/**
 * What the author chose in the opening wizard (`docs/superpowers/specs/2026-12-15-motai-start-guide-design.md`).
 *
 * It is written to `<book>/.motai/guide.json` at creation and then read by the
 * writing agent: the wizard only collects the decisions, the `motai-start` skill
 * turns them into world rules, cast cards and an outline. Kept out of `book.json`
 * on purpose — that file is the shelf's metadata, and this is a one-time brief.
 */
export type GuideScene = 'short' | 'novella' | 'serial' | 'fanfic'
export type GuideLength = 'short' | 'medium' | 'long'
export type GuidePov = 'first' | 'third-limited' | 'third-omniscient' | 'multi'
export type GuideStructure = 'three-act' | 'four-beat' | 'webnovel'
export type GuideTemperature = 1 | 2 | 3 | 4 | 5
/** A wizard step the author explicitly handed to the agent instead of deciding. */
export type GuideStepId = 'position' | 'story' | 'world' | 'outline'
export type FanficKind = 'extend' | 'sequel' | 'if' | 'au' | 'cp' | 'crossover' | 'oc'
export type FanficCp = 'canon' | 'semi-canon' | 'fandom' | 'original'

export interface BookGuide {
  version: 1
  scene: GuideScene
  length: GuideLength
  genre: string
  pov: GuidePov
  temperature: GuideTemperature
  /**
   * Steps marked 「交给 Agent」. Empty means every shown value was the author's
   * decision; a listed step is tentative and the skill must propose, not assume.
   */
  skipped: GuideStepId[]
  fanfic?: {
    source: string
    characters: string
    anchor: string
    kind: FanficKind
    cp: FanficCp
  }
  story: {
    want: string
    obstacle: string
    stake: string
    conflict: string
    firstHook: string
  }
  protagonist: {
    name: string
    identity: string
    drive: string
    never: string
    speech: string
  }
  world: {
    physics: string
    cost: string
    society: string
    taboo: string
  }
  outline: {
    structure: GuideStructure
    volumes: string[]
    endState: string
  }
}

/** What starting the opening-guide task returns: the session to watch and its answer. */
export interface GuideStartResult {
  sessionId: string
  requestId: string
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

/**
 * Fixed documents of the v2 layered layout.
 *
 * The slot is the stable identity the panel and the agent use; the on-disk path
 * may move between layouts, so nothing outside `core` should hardcode it.
 */
export type BookDocSlot =
  | 'world.rules'
  | 'world.timeline'
  | 'world.clues'
  | 'cast.index'
  | 'plot.machine'
  | 'plot.outline'
  | 'state.facts'
  | 'state.cast'
  | 'state.foreshadowing'
  | 'state.hooks'
  | 'state.tropes'
  | 'world.style'

/**
 * One layer of a book: the four built-in ones plus the author's own.
 *
 * `title` is `null` for a built-in layer, whose name the Client localises; a custom
 * layer carries the title from its `_layer.json` (or its directory name).
 */
export interface LayerView {
  id: string
  title: string | null
  hint: string
  builtin: boolean
}

/** One document (fixed slot or a discovered card/arc file). */
export interface BookDocRef {
  /** A built-in layer id, or a custom layer's id. */
  layer: string
  /** Path relative to the book directory, e.g. `world/arcs/arc-01.md`. */
  path: string
  /** Present for the seeded documents; absent for `world/arcs/*` and cast cards. */
  slot?: BookDocSlot
  /** Display title: the slot's name, or the file's first H1 / derived name. */
  title: string
  /** Cast cards only: the tier declared in the card's frontmatter. */
  tier?: 'S' | 'A' | 'B' | 'C'
  exists: boolean
}

export interface BookDocLayer {
  id: string
  title: string | null
  hint: string
  builtin: boolean
  docs: BookDocRef[]
}

/**
 * The library-level book skeleton (settings → 书骨架).
 *
 * `source: 'builtin'` means no custom skeleton exists yet, so the built-in seeds are
 * what a new book gets; touching any document switches it to `custom`.
 */
export type SkeletonSource = 'builtin' | 'custom'

/** `contract` paths cannot be removed, `optional` ones can be turned off, the rest are the author's. */
export type SkeletonTier = 'contract' | 'optional' | 'custom'

/**
 * Where a skeleton document sits: a layer id, or one of the two roots that are not
 * documents of a layer (`readme`, `chapters`).
 */
export type SkeletonLayer = string

/** One document in the skeleton list. */
export interface SkeletonDocRef {
  path: string
  layer: SkeletonLayer
  tier: SkeletonTier
  title: string
  words: number
  /** `false` for an optional document that is turned off — listed so it can be restored. */
  enabled: boolean
}

export interface SkeletonView {
  source: SkeletonSource
  /** When the custom skeleton was last written; `null` for the built-in one. */
  updatedAt: string | null
  /** Grouping order and titles: the built-in layers, then the author's. */
  layers: LayerView[]
  docs: SkeletonDocRef[]
}

export interface SkeletonDocContent {
  path: string
  tier: SkeletonTier
  title: string
  content: string
  words: number
}

/** How much of a book's own text an extraction carries over. */
export type SkeletonExtractMode = 'structure' | 'content'

export interface SkeletonExtractDoc {
  path: string
  title: string
  content: string
  words: number
  /** `create` when the current skeleton has no such path, `update` when it does. */
  action: 'create' | 'update'
}

/** Extraction preview: nothing is written until the panel posts it back to `apply`. */
export interface SkeletonExtractView {
  bookId: string
  bookTitle: string
  mode: SkeletonExtractMode
  docs: SkeletonExtractDoc[]
}

/** Everything the panel's layer tabs render, in display order. */
export interface BookDocsView {
  layout: 1 | 2
  layers: BookDocLayer[]
}

export interface BookDocContent {
  ref: BookDocRef
  content: string
  words: number
}

/* ---------------------------- document generation --------------------------- */

/**
 * How a generated draft lands: `replace` swaps the document, `append` adds it after
 * the existing text. The author picks it in the dialog; the agent only writes a draft.
 */
export type DocGenAction = 'replace' | 'append'

export type DocGenState = 'running' | 'ready' | 'stalled'

export interface DocGenStart {
  requestId: string
  sessionId: string
  action: DocGenAction
  /** Hash of the document when generation started, so a later edit is detectable. */
  base: string
  baseWords: number
}

export interface DocGenStatus {
  requestId: string
  state: DocGenState
  action: DocGenAction
  path: string
  words: number
  createdAt: string
  /** The generation session's answer for this request; empty while it has not replied. */
  answer: string
  baseWords: number
  /** Draft Markdown; only filled once the draft is ready. */
  content: string
}

export interface DocGenApplied {
  path: string
  content: string
  words: number
}

/** Newest unapplied draft of one document, for the bar in reading mode. */
export interface DocGenLatest {
  requestId: string
  action: DocGenAction
  createdAt: string
  words: number
}

/* -------------------------------- analysis -------------------------------- */

/**
 * Layers the AI pass can fill.
 *
 * `beats` is the odd one out: it is a per-chapter artefact (one file per chapter)
 * rather than a corpus-wide document, so it reads the chapter text directly
 * instead of going through the shared extract cards the other four layers use.
 */
export type AnalysisLayer = 'world' | 'cast' | 'plot' | 'beats' | 'state'

export type AnalysisDepth = 'standard' | 'deep'

/** `extract` while chapters are still being read; `assemble` while the layer is written. */
export type AnalysisPhase = 'extract' | 'assemble' | 'done'

export type AnalysisRunState = 'idle' | 'running' | 'ready' | 'interrupted' | 'cancelled'

/** One extract card is valid for exactly one (content hash, depth) pair. */
export interface AnalysisExtractRef {
  hash: string
  depth: AnalysisDepth
  runId: string
  at: string
}

/**
 * `.motai/analysis/manifest.json`: derived, deletable, and outside git.
 *
 * `coverage` is what decides whether a layer still has work: a chapter is done
 * for a layer when it is listed here with the hash it had at apply time.
 */
export interface AnalysisManifest {
  version: 1
  chapters: Record<string, AnalysisExtractRef>
  coverage: Partial<
    Record<AnalysisLayer, { chapters: Record<string, string>; updatedAt: string }>
  >
}

/** A chapter frozen into a run: later edits do not change what that run reads. */
export interface AnalysisChapterRef {
  id: string
  hash: string
  words: number
}

/** `runs/<runId>/run.json`; the Host owns it, the Agent never writes it. */
export interface AnalysisRunMeta {
  runId: string
  sessionId: string
  layer: AnalysisLayer
  volume: string | null
  depth: AnalysisDepth
  overwriteBeats: boolean
  chapters: AnalysisChapterRef[]
  createdAt: string
  turnEndedAt: string | null
  cancelledAt: string | null
}

export type AnalysisStagedKind = 'create' | 'update' | 'noop' | 'skip' | 'invalid'

export interface AnalysisStagedFile {
  path: string
  kind: AnalysisStagedKind
  added: number
  removed: number
}

/**
 * What the run's Session is doing right now, read from its own events.
 *
 * The disk only says what has landed; an Agent that drops twenty cards in one bash
 * script looks like "0, then 20" on disk. These fields come from `tool/call` and
 * `assistant/message`, so the panel can say "reading chapter 7" or "writing
 * cast/char-0010.md" while it is happening — and stop the guessing.
 */
export interface AnalysisLive {
  /** Last event seen for this run (any kind). */
  updatedAt: string | null
  /** Last model-stream frame; recent means "still generating", not "stuck". */
  streamingAt: string | null
  /** Chapters of this batch whose snapshot was read in this run. */
  reads: number
  /** Title of the chapter being read now (the last `read` seen). */
  readNow: string | null
  /** Cards of this batch written in this run. */
  cards: number
  /** Staged documents written in this run. */
  staged: number
  /** Staged document being written now, book-relative (`cast/char-0010.md`). */
  writingNow: string | null
  /** Last thing the Agent said in this run, trimmed. */
  line: string | null
  /** This run has written `report.md`. */
  report: boolean
}

/** One question of an `ask_user_question` call, as the panel renders it. */
export interface PendingQuestion {
  id: string
  question: string
  detail?: string
  header?: string
  options?: Array<{ label: string; description?: string }>
  multiSelect?: boolean
}

/**
 * What one of a book's sessions is waiting for.
 *
 * `questions` is empty when only `pendingInput` is known (a Host that restarted, or
 * an approval that carries no structured question): the panel then shows a plain
 * "waiting for you" line and a jump instead of inventing options.
 */
export interface PendingView {
  sessionId: string
  kind: 'question' | 'approval' | 'other'
  callId: string | null
  questions: PendingQuestion[]
  askedAt: string | null
}

/** The book's two sessions: the one writing, and the one analyzing. */
export interface PendingViewSet {
  writing: PendingView | null
  analysis: PendingView | null
}

/** One answered question; the panel sends one item per question of the call. */
export interface PendingAnswerItem {
  id: string
  selected: string[]
  custom?: string
}

export interface AnalysisStatus {
  runId: string | null
  /** Session that runs this analysis; the panel's 「去会话」 jumps to it. */
  sessionId: string | null
  layer: AnalysisLayer | null
  depth: AnalysisDepth | null
  phase: AnalysisPhase
  state: AnalysisRunState
  scope: { chapters: number; words: number }
  done: number
  staged: AnalysisStagedFile[]
  report: string | null
  reportTruncated: boolean
  createdAt: string | null
  /**
   * Newest write under the run (a card, a staged file). `null` means nothing has
   * landed yet — the panel uses it to show "still working" instead of a dead bar.
   */
  lastActivityAt: string | null
  /**
   * Live activity from the run's Session. `null` when the Host is not watching
   * this run (it restarted, or the run predates the watch): the panel then shows
   * only what is on disk instead of inventing a position.
   */
  live?: AnalysisLive | null
}

/** Per-layer progress for the tab header and the "识别" button's disabled state. */
export interface AnalysisCoverage {
  layer: AnalysisLayer
  covered: number
  pending: number
  total: number
  updatedAt: string | null
}

export interface AnalysisCoverageView {
  layers: AnalysisCoverage[]
}

export interface AnalysisStartInput {
  bookId: string
  layer: AnalysisLayer
  volume?: string | null
  depth?: AnalysisDepth
  overwriteBeats?: boolean
}

/** One staged document next to the file it would replace. */
export interface AnalysisStagedContent {
  path: string
  staged: string
  target: string
  exists: boolean
}

export interface AnalysisApplyResult {
  applied: number
  skipped: number
  /** Short ref of the snapshot taken after the write, or null when nothing changed. */
  commit: string | null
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
  /**
   * The chapter's status after this write. A write that changes the text reopens a
   * settled chapter (`draft`); an unchanged one keeps it.
   */
  status: ChapterStatus
}

export interface OpenSessionResult {
  workspaceId: string
  /** The writing session bound to this book (created on first use). */
  sessionId: string
  workspaceCreated: boolean
  sessionCreated: boolean
}

/** Which writing action the panel asks the agent to perform (v0.3 §12.3). */
/**
 * `cover` is the odd one out: it does not touch the manuscript, it asks the agent
 * to draw a book cover and leave it in `<book>/.motai/covers/`.
 *
 * `instruct` is the composer's plain "do what I typed" action: same context as
 * `continue`, but nothing in the prompt says "carry on from the last sentence",
 * so an instruction like 「优化」 is not read as 「接着往下写」.
 */
export type WriteMode = 'continue' | 'instruct' | 'review' | 'rewrite' | 'beats' | 'state' | 'cover'

/**
 * One passage the author pulled into the composer as context.
 *
 * Quotes are *reference*, not a target: they travel with whatever action the
 * author picks next, and the prompt says the agent must not rewrite them.
 */
export interface WriteQuote {
  chapterId: string
  text: string
}

export interface WriteRequestInput {
  bookId: string
  chapterId?: string
  mode: WriteMode
  /** Free-form extra instruction from the user. */
  instruction?: string
  /** Selected text, for `rewrite`. */
  selection?: string
  /** Passages quoted into the composer; unknown chapters are dropped by the Host. */
  quotes?: WriteQuote[]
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
  /**
   * True when the session has already taken this request in. Absent on the
   * legacy "whatever was answered last" form of the route.
   */
  accepted?: boolean
}

/** One request the writing session has taken but not started yet. */
export interface SessionQueueItem {
  /** The `requestId` the panel sent with the prompt, when the session kept it. */
  requestId: string | null
  placement: string
}

/**
 * Whether the book's writing session is busy, and what is waiting behind it.
 *
 * The panel serialises its own action queue, so a session-side queue only grows
 * when something else (a chat turn) holds the session. Seeing it is still the
 * point: a request that is waiting must not look like a request that is running.
 */
export interface SessionStateView {
  sessionId: string | null
  running: boolean
  queue: SessionQueueItem[]
  pendingInput: string[]
}

/**
 * One model choice, in the shape the Host's LLM services already use.
 *
 * Deliberately a plain value: `provider` is a profile routing id and `model` is
 * that provider's own id, so MoTai never has to understand either one.
 */
export interface MotaiModelSelection {
  provider: string
  model: string
  /** Only set for models that expose more than one reasoning effort. */
  reasoningEffort?: string
}

/** One selectable reasoning level of a model, e.g. `low` / `medium` / `high`. */
export interface MotaiReasoningEffort {
  id: string
  name: string
  description?: string
}

export interface MotaiModelReasoning {
  efforts: MotaiReasoningEffort[]
  defaultEffort?: string
}

/** One routable model, as the settings picker lists it. */
export interface MotaiModelChoice {
  id: string
  name: string
  description?: string
  reasoning?: MotaiModelReasoning
}

/** Models grouped by the provider that serves them. */
export interface MotaiModelGroup {
  id: string
  name: string
  models: MotaiModelChoice[]
}

/** A provider whose model list could not be read, kept visible instead of dropped. */
export interface MotaiModelFailure {
  id: string
  name: string
  message: string
}

/**
 * Everything the two pickers need, in one read.
 *
 * `default` is what new books start with, `book` is what this book pinned (null
 * means "still following the default") and `effective` is the one that will
 * actually be used, already resolved — the client never has to merge these.
 */
export interface ModelCatalogView {
  default: MotaiModelSelection | null
  book: MotaiModelSelection | null
  effective: MotaiModelSelection | null
  groups: MotaiModelGroup[]
  failures: MotaiModelFailure[]
  /** True when this profile exposes no LLM/controller service at all. */
  unavailable: boolean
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
  /**
   * The model a book gets when its first writing session opens.
   *
   * MoTai owns this copy so the promise on the settings page ("this only affects
   * books you start from now on") stays true even after the composer switches a
   * book: the Host's own default is a single value that every session pick would
   * otherwise overwrite. `null` means "whatever the profile default is".
   */
  defaultModel: MotaiModelSelection | null
  /**
   * Daily word goal, `0` = no goal. Default is 0 on purpose: MoTai does not put a
   * target on a writer who never asked for one. The shelf shows the goal, its
   * progress bar and "how many words to go" only while this is above 0.
   */
  dailyGoal: number
  /** Weekly word goal, `0` = no goal. Only used for the shelf's week-progress line. */
  weeklyGoal: number
  /** Which shelf-home modules the author wants to see; missing keys mean shown. */
  shelfModules: ShelfModules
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

/**
 * The daily word ledger: local calendar day (`YYYY-MM-DD`) → net words written that
 * day. A negative value is a day the author cut more than they added; readers clamp
 * it to zero. Absent, empty or unreadable all mean "no history yet" — the shelf
 * must never fail because an older library never had a ledger.
 */
export type WordLedger = Record<string, number>

/**
 * Everything the shelf's writing cards need, derived from the word ledger.
 *
 * Every number here has one origin (the ledger) so "today", the streak, the seven
 * bars and the year map can never disagree with each other.
 */
export interface ShelfWriting {
  /** Today's net words, never below 0. */
  today: number
  /** Yesterday's net words, never below 0. */
  yesterday: number
  /** Rolling seven local days ending today, oldest first. */
  week: { days: string[]; words: number[] }
  /**
   * Days in a row with words > 0, counting back from today. A day that has not been
   * written yet keeps yesterday's streak alive; once today has words the run starts
   * at today.
   */
  streak: number
  /** Longest run of consecutive days with words > 0 anywhere in the ledger. */
  longest: number
  /** Monday through today (local calendar week). */
  weekWords: number
  /** Days elapsed this week, Monday = 1 … Sunday = 7. */
  weekDays: number
  /** 53 Monday-first week columns × 7 days, one entry per day; future days are 0. */
  year: { days: string[]; words: number[] }
  /** Days with words > 0 inside the year map (future days excluded). */
  writtenDays: number
  /** Sum of words inside the year map. */
  yearWords: number
  /** Earliest day the ledger holds; `null` while it is empty. */
  since: string | null
}

/** Draft chapters still waiting for a final pass, counted from per-chapter status. */
export interface ShelfTriage {
  /** Chapters marked `draft` that already have words (empty new chapters do not nag). */
  drafts: number
  /** The books those drafts live in, most drafts first. */
  books: Array<{ bookId: string; title: string; drafts: number }>
}

/** The blocks of the shelf home the author can switch on and off in Settings. */
export type ShelfModuleId =
  | 'today'
  | 'streak'
  | 'triage'
  | 'hero'
  | 'activity'
  | 'recent'
  | 'week'
  /** The 连载 / 完结 / 暂停 badge on each book cover. */
  | 'status'
  /** The chapter-progress bar at the bottom of each book card. */
  | 'progress'

/** Unknown keys read as `true`: a library from before this setting shows everything. */
export type ShelfModules = Record<ShelfModuleId, boolean>

/**
 * A directory in the library that looks like a book but cannot be opened.
 *
 * The book list is a scan of the library root, so a `book.json` that a text editor
 * broke — or a folder the writer renamed after creating the book — used to make the
 * whole book vanish from the shelf with no message. These are surfaced instead, and
 * each one can be adopted back into the shelf without touching the manuscript.
 */
export type BrokenBookReason =
  /** No `book.json` file in a directory that otherwise looks like a book. */
  | 'missing-meta'
  /** A `book.json` that is not readable JSON, or lacks a title/id. */
  | 'invalid-meta'
  /** `book.json` names a different id than the directory (folder was renamed). */
  | 'id-mismatch'
  /** Another directory already owns this book's id (a copy of a book). */
  | 'duplicate-id'

export interface BrokenBook {
  /** Directory name under the library root; also the id it will adopt. */
  dir: string
  reason: BrokenBookReason
  /** Title from `book.json` when it parsed, so the row is recognisable. */
  title?: string
  /** The id inside `book.json`, when it disagrees with the directory. */
  id?: string
  /** Chapters found on disk, to show that a repair keeps them. */
  chapterCount: number
}

export interface MotaiState {
  schemaVersion: string
  books: BookListEntry[]
  lastBookId: string | null
  settings: MotaiSettings
  /** Newest first, capped at 12. Empty on a fresh library. */
  recent: RecentChapter[]
  activity: ShelfActivity
  /** Derived from the daily word ledger; all zeros when no ledger exists yet. */
  writing: ShelfWriting
  /** Draft chapters waiting for a final pass. */
  triage: ShelfTriage
  /** Directories that could not be listed; empty when everything reads cleanly. */
  broken: BrokenBook[]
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
/**
 * Ceiling for one library backup package. Lives here (not in `archive.ts`) so the
 * browser half can refuse an oversized file before uploading it; `archive.ts`
 * imports and re-exports it for the Host.
 */
export const LIBRARY_PACKAGE_MAX_BYTES = 256 * 1024 * 1024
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

/* --------------------------------- publish -------------------------------- */

/** Where one chapter stands in the publishing queue. Absence of a record = not queued. */
export type PublishState = 'ready' | 'uploaded' | 'scheduled' | 'published' | 'blocked' | 'skipped'

/** Derived warnings shown next to a queued chapter; none of them changes the state. */
export type PublishFlag =
  | 'late'
  | 'awaiting-confirm'
  | 'stale'
  | 'short'
  | 'draft-again'
  | 'long-title'
  | 'has-images'
  | 'orphan'

export interface PublishCadence {
  /** Local `HH:mm`, sorted and unique. */
  times: string[]
  /** Chapters per slot, 1–10. */
  chaptersPerSlot: number
  /** ISO weekdays (Mon 1 … Sun 7); empty means every day. */
  weekdays: number[]
}

export interface PublishPlan {
  enabled: boolean
  timezone: string
  /** RFC 3339 instant of the first slot. */
  startAt: string
  cadence: PublishCadence
  /** Upload lead in hours: `uploadBy = plannedAt - leadHours`. */
  leadHours: number
  buffer: { target: number; warnBelow: number }
  /** Local dates `YYYY-MM-DD` without slots. */
  exceptions: string[]
}

export interface PublishRules {
  minWords: number
  titleMax: number
  summaryMax: number
  tagsMax: number
  allowImages: boolean
}

export interface PublishMilestones {
  account: boolean
  verified: boolean
  contracted: boolean
  bookCreated: boolean
  listed: boolean
}

export interface PublishPlatformBook {
  category: string
  platformTags: string[]
  /** `null` means "use `book.json`"; a string overrides it for the platform only. */
  overrides: { title: string | null; summary: string | null }
  url: string | null
  milestones: PublishMilestones
}

export interface PublishChapterRecord {
  state: PublishState
  /** The writer hand-edited `plannedAt`; replanning skips it but it still takes a slot. */
  pinned: boolean
  plannedAt: string | null
  uploadBy: string | null
  uploadedAt: string | null
  scheduledAt: string | null
  publishedAt: string | null
  platformChapterId: string | null
  platformUrl: string | null
  reason: string | null
  /** SHA-256 of the publish text at the moment it entered uploaded/scheduled/published. */
  contentHash: string | null
  titleOverride: string | null
  note: string
  updatedAt: string
}

export interface PublishRetiredRecord extends PublishChapterRecord {
  retiredAt: string
  retiredReason: string
}

export interface PublishLogEntry {
  at: string
  chapterId: string
  action: string
  detail: string
}

export interface PublishReminder {
  enabled: boolean
  /** Local `HH:mm`. */
  time: string
  /** Host schedule id, when one was created. */
  scheduleId: string | null
}

/** `<book>/publish.json`: the plan, the platform profile and the per-chapter ledger. */
export interface PublishDoc {
  schemaVersion: 1
  revision: number
  platform: 'fanqie'
  plan: PublishPlan
  platformBook: PublishPlatformBook
  rules: PublishRules
  chapters: Record<string, PublishChapterRecord>
  retired: Record<string, PublishRetiredRecord>
  reminder: PublishReminder
  log: PublishLogEntry[]
}

export interface PublishQueueItem {
  chapterId: string
  title: string
  words: number
  state: PublishState
  plannedAt: string | null
  uploadBy: string | null
  note: string
  reason: string | null
  flags: PublishFlag[]
}

export interface PublishLedgerItem {
  chapterId: string
  title: string
  state: PublishState
  plannedAt: string | null
  uploadedAt: string | null
  scheduledAt: string | null
  publishedAt: string | null
  platformUrl: string | null
  retired: boolean
  flags: PublishFlag[]
}

export interface PublishView {
  revision: number
  plan: PublishPlan
  platformBook: PublishPlatformBook
  rules: PublishRules
  queue: PublishQueueItem[]
  ledger: PublishLedgerItem[]
  log: PublishLogEntry[]
  buffer: { count: number; target: number; warnBelow: number; days: number }
  attention: {
    due: string[]
    today: string[]
    late: string[]
    awaiting: string[]
    stale: string[]
    blocked: string[]
    orphan: string[]
  }
  readiness: { score: number; total: number; missing: string[] }
  reminder: {
    available: boolean
    enabled: boolean
    time: string
    scheduleId: string | null
  }
}

export interface PublishPackFile {
  chapterId: string
  title: string
  body: string
  words: number
  warnings: string[]
}

export interface PublishPack {
  book: {
    title: string
    author: string
    summary: string
    category: string
    tags: string[]
  }
  files: PublishPackFile[]
  warnings: string[]
  generatedAt: string
}

/** Upper bound for one publish plan's exception dates. */
export const PUBLISH_MAX_EXCEPTIONS = 120
/** Upper bound for one platform tag list. */
export const PUBLISH_MAX_TAGS = 20
/** Upper bound for one publish pack request. */
export const PUBLISH_PACK_MAX_CHAPTERS = 100
/** Upper bound for the merged publish pack text. */
export const PUBLISH_PACK_MAX_BYTES = 8 * 1024 * 1024
/** Log entries kept in `publish.json`; older entries fall off. */
export const PUBLISH_LOG_MAX = 200

/* ------------------------------------------------------------------------- *
 * 制作（P0–P2）
 *
 * 一本书内新增 `assets/` 与 `productions/` 两个增量目录（设计稿 §3）。这里只有
 * 线上类型：客户端也会 import，所以不得带任何 Node 内建或运行期重量。
 * ------------------------------------------------------------------------- */

/**
 * 介质：代码唯一认识的四种"输出长什么样"。
 *
 * 形态（短剧 / 有声书 / 绘本 / 广播剧 …）是数据，由 `ProductionForm` 描述；
 * 介质决定卡片、预览与派发交给哪类执行器。
 */
export type Medium = 'text' | 'image' | 'audio' | 'video'

/** 字段类型：界面对这五种做渲染，其余一律按文本。 */
export type FieldKind = 'text' | 'number' | 'enum' | 'assets' | 'list'

export interface FormField {
  key: string
  label: string
  kind: FieldKind
  /** `kind: 'enum'` 时的可选值，第一项为默认。 */
  options?: string[]
}

/**
 * 形态模板。整份存进 `production.json`，是**快照**——以后再改内置预设，
 * 已经建好的工程不受影响。
 */
export interface ProductionForm {
  name: string
  /** 序列单元的中文名：镜 / 章 / 页 / 段 / 集 … */
  unit: string
  /** 条目文件名前缀（`sh` / `p`）；为空时文件名不带前缀。 */
  prefix: string | null
  medium: Medium
  fields: FormField[]
  /** 卡片上显示哪几个字段（按此顺序）。 */
  card: string[]
  /** 没有执行器的形态（纯文本）不派发。 */
  executor?: { stage: 'image' | 'audio' | 'video'; outputExt: string[] }
}

/** 一个制作工程（`productions/<id>/`）的 `production.json`。 */
export interface ProductionMeta {
  schemaVersion: 1
  id: string
  title: string
  /** 形态快照；读不出来时整个工程按"只读 + 提示"处理。 */
  form: ProductionForm
  source?: { from: string; note?: string }
  /** 执行器 id；缺省时派发时再选，或落回内置 `motai-demo`。 */
  executor?: string
  /** 场景/分组的显示名：`{ "ep-01/sc-01": "破庙" }`，与 `book.json` 的 volumeTitles 同套路。 */
  sceneTitles?: Record<string, string>
  createdAt: string
}

/** 条目状态；"过期"是算出来的，不落盘（设计稿 §5）。 */
export type ItemStatus = 'draft' | 'approved'

/** 序列条目：视频=镜、有声书=章、绘本=页。 */
export interface ProdItem {
  /** 相对 `productions/<id>/items/` 的路径，去掉 `.md`，例如 `ep-01/sc-01/sh-001`。 */
  path: string
  title: string
  /** frontmatter 里的全部标量字段，按形态的 `fields` 声明裁剪。 */
  fields: Record<string, string>
  body: string
  status: ItemStatus
  /** 出处：书目录相对路径（章节 / 剧本 / 设定文档都算）。 */
  source?: string
  /** 出处那一段的指纹；判定只看它，不看段号。 */
  sourceHash?: string
  /** 建立时的段号，只用于显示与跳转。 */
  sourcePara?: number
  /** 建立时那段的前 40 字，指纹对不上时说明"原本是哪一段"。 */
  sourceExcerpt?: string
  /** 正文 + 字段的 hash，写回时当乐观锁用。 */
  etag?: string
  /** 由服务层算出来，不落盘。 */
  stale?: boolean
  /** 解析降级时的原因（手改坏了），有值时界面标"这一条读不出来"。 */
  warning?: string
}

export type AssetType = 'cast' | 'scene' | 'prop' | 'style' | 'voice'

/** 资产卡（`assets/<type>/<id>.md`）。 */
export interface AssetCard {
  /** `cast/jiang-jin` 形式，全局唯一。 */
  id: string
  type: AssetType
  title: string
  /** 相对书目录的媒体路径，例如 `assets/media/jiang-jin-front.png`。 */
  refs: string[]
  /** 来源与授权，必填——合规会在这一步断掉（设计稿 §3.6）。 */
  license: string
  status: 'ready' | 'draft' | 'incomplete'
  body: string
  /** 对应哪张设定卡（漂移提示用）；与条目的 `source` 不是一回事。 */
  source?: string
  /** 被多少条目引用，服务层算。 */
  usage?: number
  /** 缺失的媒体文件，服务层算。 */
  missing?: string[]
}

export type TakeStage = 'video' | 'image' | 'tts'

/** 一次生成的审计记录（`takes/.../tk-01.json`），必须进版本。 */
export interface TakeMeta {
  take: string
  item: string
  stage: TakeStage
  executor: string
  model?: string
  seed?: number | null
  params: Record<string, string | number | null>
  promptHash: string
  output: string
  bytes?: number
  ms?: number
  cost?: number
  error: { code: string; message: string } | null
  picked: boolean
  /** 假执行器产物：界面显示"占位"角标，不放播放器。 */
  placeholder?: boolean
  createdAt: string
}

/** 执行器配置（书库级 `state.json` 的 `executors`），墨台不存密钥。 */
export interface ExecutorConfig {
  label: string
  command: string
  /** `{order}` `{out}` `{take}` 三个占位符。 */
  args: string[]
  timeoutMs?: number
}

export type QueueState = 'queued' | 'running' | 'done' | 'failed' | 'cancelled' | 'interrupted'

export interface QueueEntry {
  id: string
  bookId: string
  productionId: string
  item: string
  take: string
  stage: TakeStage
  state: QueueState
  startedAt?: string
  endedAt?: string
  progress?: number
  note?: string
  error?: string
}

/** 制作工程列表的一行：`meta` 为 null 时表示目录在但读不出来，界面按只读处理。 */
export interface ProductionEntry {
  id: string
  meta: ProductionMeta | null
  warning?: string
}

/** 摘要：一条目走到哪一步（卡片的三段进度条用它，不必为每镜单独拉一次 takes）。 */
export interface ItemCoverage {
  /** 提示词文件存在。 */
  prompt: boolean
  /** 已生成的 take 数。 */
  takes: number
  /** 有选中的 take。 */
  picked: boolean
  /** 选中成片的媒体文件（相对书目录）；占位产物或文件缺失时不给。 */
  frame?: string
}

/** 出处状态：原文那一段还在不在、改成什么样了。 */
export type SourceKind = 'fresh' | 'edited' | 'stale' | 'missing'

export interface ItemSourceState {
  kind: SourceKind
  /** 那一段现在的序号；`stale` / `missing` 时没有。 */
  index?: number
}

/** 过期报告：三张表都按"条目路径 → 是否过期"给出，全部算出来、不落盘。 */
export interface StaleReport {
  items: Record<string, boolean>
  prompts: Record<string, boolean>
  takes: Record<string, boolean>
  coverage: Record<string, ItemCoverage>
  /** 有出处的条目才有：出处现在是什么状态。 */
  sources: Record<string, ItemSourceState>
}

/** 渲染单的读回结果。 */
export interface PromptDoc {
  text: string
  sourceHash?: string
}
