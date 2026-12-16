/**
 * Typed access to the Host routes.
 *
 * Reads and writes both go through `/api/motai/*` for now: the editor must work
 * before a writing workspace exists (S5 in the design tracks moving book reads to
 * the host Remote + file watch once agent turns land).
 */
import type {
  AnalysisApplyResult,
  AnalysisCoverageView,
  AnalysisStagedContent,
  AnalysisStartInput,
  AnalysisStatus,
  ApiResult,
  AssetCard,
  ProdItem,
  ProductionEntry,
  ProductionForm,
  ProductionMeta,
  PromptDoc,
  StaleReport,
  TakeMeta,
  BeatsContent,
  BeatsOverview,
  BookMeta,
  BookGuide,
  GuideStartResult,
  BookTree,
  BookDocContent,
  BookDocsView,
  ChapterContent,
  DocGenAction,
  DocGenApplied,
  DocGenLatest,
  DocGenStart,
  DocGenStatus,
  ChapterNode,
  ChapterStatus,
  HealthReport,
  LibraryCheck,
  LibraryExportResult,
  LibraryImportPreview,
  LibraryImportResult,
  MotaiState,
  OpenSessionResult,
  ExportResult,
  ExportScope,
  BookCover,
  BookSerialStatus,
  CoverDraft,
  ImageModelSettings,
  ImageModelView,
  ImageTestResult,
  LayerView,
  LoreContent,
  LoreEntry,
  LoreImportFormat,
  LoreImportResult,
  LoreLevel,
  ModelCatalogView,
  MotaiModelSelection,
  MotaiSettings,
  PublishPack,
  PublishPlatformBook,
  PublishRules,
  PublishState,
  PublishView,
  SaveChapterResult,
  SessionReceipt,
  SessionStateView,
  ImportPatternId,
  ImportPreview,
  ImportResult,
  ImportUploadResult,
  SkeletonDocContent,
  SkeletonExtractMode,
  SkeletonExtractView,
  SkeletonView,
  SnapshotEntry,
  PendingAnswerItem,
  PendingViewSet,
  SnapshotListResult,
  WriteRequestInput,
  WriteRequestResult,
} from '../core/types'
import type { SearchResult, SearchScope } from '../core/search'

const BASE = '/api/motai'

export class ApiError extends Error {
  readonly code: string
  readonly status: number
  readonly details: unknown

  constructor(code: string, message: string, status: number, details?: unknown) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.status = status
    this.details = details
  }

  get isConflict(): boolean {
    return this.code === 'conflict'
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${BASE}${path}`, {
    credentials: 'same-origin',
    ...init,
    headers: { accept: 'application/json', ...(init?.headers ?? {}) },
  })
  const body = (await response.json().catch(() => null)) as ApiResult<T> | null
  if (!body || body.ok !== true) {
    const code = body && body.ok === false ? body.code : 'internal'
    const message = body && body.ok === false ? body.message : `HTTP ${response.status}`
    throw new ApiError(code, message, response.status, body && body.ok === false ? body.details : undefined)
  }
  return body.data
}

function post<T>(path: string, body: unknown): Promise<T> {
  return call<T>(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

export const api = {
  health: (): Promise<HealthReport> => call('/health'),
  state: (): Promise<MotaiState> => call('/state'),

  /* -------------------------------- library -------------------------------- */

  libraryCheck: (path: string): Promise<LibraryCheck> => post('/library/check', { path }),
  switchLibrary: (input: {
    path: string
    confirm?: boolean
    create?: boolean
  }): Promise<{
    health: HealthReport
    state: MotaiState
    seeded: { settings: boolean; skeleton: boolean }
    warnings: string[]
  }> => post('/library/switch', input),
  exportLibrary: (destDir: string): Promise<LibraryExportResult> =>
    post('/library/export', { destDir }),
  libraryImportPreview: (uploadId: string): Promise<LibraryImportPreview> =>
    post('/library/import/preview', { uploadId }),
  libraryImportCommit: (input: {
    uploadId: string
    import: string[]
    replace?: string[]
  }): Promise<LibraryImportResult> => post('/library/import/commit', input),

  tree: (bookId: string): Promise<BookTree> =>
    call(`/book/tree?bookId=${encodeURIComponent(bookId)}`),
  /**
   * Whatever cover the writing agent last left in `<book>/.motai/covers/`.
   *
   * `exists: false` is the normal answer while a request is still running, which
   * is why the AI flow polls instead of waiting on the write request itself.
   */
  coverDraft: (bookId: string): Promise<CoverDraft> =>
    call(`/book/cover-draft?bookId=${encodeURIComponent(bookId)}`),
  /** The image model behind AI covers; the key is reduced to `hasKey`. */
  imageModel: (): Promise<ImageModelView> => call('/image-model'),
  saveImageModel: (
    input: ImageModelSettings & { apiKey?: string },
  ): Promise<ImageModelView> => post('/image-model/save', input),
  /** One connectivity check: free probe first, a billed image only if the vendor has no `/models`. */
  testImageModel: (
    input: Partial<ImageModelSettings> & { apiKey?: string },
  ): Promise<ImageTestResult> => post('/image-model/test', input),
  /**
   * Draw a cover with the configured image model.
   *
   * The answer is the vendor's image as a data URL; the client crops it, typesets
   * the title and re-encodes it under the `book.json` payload cap. A brand-new
   * book has no directory yet, so `bookId` is optional and only used for logging.
   */
  generateCoverImage: (input: {
    bookId?: string
    title: string
    author: string
    summary: string
    hint?: string
  }): Promise<{ image: string }> => post('/book/cover-image', input),
  openBook: (bookId: string): Promise<BookTree> => post('/book/open', { bookId }),
  createBook: (input: {
    title: string
    author?: string
    summary?: string
    tags?: string[]
    cover?: BookCover | null
    serialStatus?: BookSerialStatus
    plannedChapters?: number
    locale: 'zh' | 'en'
    /** Only for the guided flow; written to `.motai/guide.json` by the Host. */
    guide?: BookGuide
  }): Promise<{ book: BookMeta; tree: BookTree }> => post('/book/create', input),
  /** Ask the writing agent to turn `.motai/guide.json` into the book's skeleton. */
  startGuide: (bookId: string): Promise<GuideStartResult> =>
    post('/guide/start', { bookId }),
  updateBook: (input: {
    bookId: string
    title?: string
    author?: string
    summary?: string
    tags?: string[]
    /** `null` removes the cover; omit to keep it. */
    cover?: BookCover | null
    serialStatus?: BookSerialStatus
    /** `null` clears the plan; omit to keep it. */
    plannedChapters?: number | null
  }): Promise<BookMeta> => post('/book/update', input),
  deleteBook: (bookId: string): Promise<{ deleted: true }> =>
    post('/book/delete', { bookId }),
  /**
   * Repair a directory that holds a manuscript but cannot be listed.
   *
   * `dir` is the folder name under the library root, which becomes the book id.
   */
  adoptBook: (dir: string): Promise<{ book: BookMeta; tree: BookTree }> =>
    post('/book/adopt', { dir }),

  readChapter: (bookId: string, chapterId: string): Promise<ChapterContent> =>
    call(
      `/chapter?bookId=${encodeURIComponent(bookId)}&chapterId=${encodeURIComponent(chapterId)}`,
    ),
  saveChapter: (input: {
    bookId: string
    chapterId: string
    content: string
    etag: string | null
    force?: boolean
  }): Promise<SaveChapterResult> => post('/chapter/save', input),
  createChapter: (input: {
    bookId: string
    volume?: string
    title?: string
    locale: 'zh' | 'en'
  }): Promise<ChapterNode> => post('/chapter/create', input),
  renameChapter: (input: {
    bookId: string
    chapterId: string
    title: string
  }): Promise<ChapterNode> => post('/chapter/rename', input),
  deleteChapter: (input: { bookId: string; chapterId: string }): Promise<{ deleted: true }> =>
    post('/chapter/delete', input),
  setChapterStatus: (input: {
    bookId: string
    chapterId: string
    status: ChapterStatus
  }): Promise<unknown> => post('/chapter/status', input),

  listLore: (bookId: string): Promise<LoreEntry[]> =>
    call(`/lore/list?bookId=${encodeURIComponent(bookId)}`),
  searchLore: (bookId: string, q: string): Promise<LoreEntry[]> =>
    call(`/lore/search?bookId=${encodeURIComponent(bookId)}&q=${encodeURIComponent(q)}`),
  readLore: (bookId: string, path: string): Promise<LoreContent> =>
    call(`/lore?bookId=${encodeURIComponent(bookId)}&path=${encodeURIComponent(path)}`),
  saveLore: (input: {
    bookId: string
    path?: string
    group?: string
    title: string
    level?: LoreLevel
    aliases?: string[]
    content: string
  }): Promise<LoreContent> => post('/lore/save', input),
  deleteLore: (input: { bookId: string; path: string }): Promise<{ deleted: true }> =>
    post('/lore/delete', input),
  readDoc: (
    bookId: string,
    doc: 'outline' | 'progress' | 'characterStates' | 'style',
  ): Promise<{ doc: string; path: string; found: boolean; content: string; words: number }> =>
    call(`/doc?bookId=${encodeURIComponent(bookId)}&doc=${doc}`),
  writeDoc: (
    input: { bookId: string; doc: 'outline' | 'progress' | 'characterStates' | 'style'; content: string },
  ): Promise<{ doc: string; path: string; words: number }> => post('/doc/save', input),
  appendDoc: (
    input: { bookId: string; doc: 'outline' | 'progress' | 'characterStates' | 'style'; text: string },
  ): Promise<{ doc: string; path: string; words: number }> => post('/doc/append', input),
  /** The book's navigation page (`README.md`, v2 only): the one doc outside every layer. */
  readReadme: (bookId: string): Promise<{ content: string; words: number; exists: boolean }> =>
    call(`/book/readme?bookId=${encodeURIComponent(bookId)}`),
  saveReadme: (input: {
    bookId: string
    content: string
  }): Promise<{ content: string; words: number }> => post('/book/readme', input),
  /** The layered documents of a v2 book; a v1 book answers with no layers. */
  listDocs: (bookId: string): Promise<BookDocsView> =>
    call(`/docs?bookId=${encodeURIComponent(bookId)}`),
  /** The book's layer table (built-in four, then the author's): the rail's tabs. */
  bookLayers: (bookId: string): Promise<{ layers: LayerView[] }> =>
    call(`/book/layers?bookId=${encodeURIComponent(bookId)}`),
  readBookDoc: (
    input: { bookId: string; slot?: string; path?: string },
  ): Promise<{ ref: BookDocContent['ref'] | null; found: boolean; content: string; words: number }> => {
    const query = input.slot !== undefined
      ? `slot=${encodeURIComponent(input.slot)}`
      : `path=${encodeURIComponent(input.path ?? '')}`
    return call(`/doc?bookId=${encodeURIComponent(input.bookId)}&${query}`)
  },
  saveBookDoc: (
    input: { bookId: string; slot?: string; path?: string; content: string },
  ): Promise<{ ref: BookDocContent['ref']; path: string; words: number }> =>
    post('/doc/save', input),
  /** Next numbered document in a layer, with its blank skeleton. */
  createBookDoc: (
    input: { bookId: string; layer: string },
  ): Promise<{ ref: BookDocContent['ref']; content: string; words: number }> =>
    post('/doc/create', input),
  deleteBookDoc: (
    input: { bookId: string; slot?: string; path?: string },
  ): Promise<{ deleted: true; path: string }> => post('/doc/delete', input),
  /** Start a document generation: agent writes a draft under `.motai/docgen/`. */
  startDocGeneration: (input: {
    bookId: string
    path: string
    action: DocGenAction
    instruction?: string
  }): Promise<DocGenStart> => post('/doc/generate', input),
  /** Poll one draft. `ready` carries the content; `stalled` carries the session answer. */
  docGenerationStatus: (input: { bookId: string; requestId: string }): Promise<DocGenStatus> =>
    call(
      `/doc/generate/status?bookId=${encodeURIComponent(input.bookId)}&requestId=${encodeURIComponent(input.requestId)}`,
    ),
  /** Write the draft into the document: `force` overrides only the changed-since guard. */
  applyDocGeneration: (input: {
    bookId: string
    requestId: string
    force?: boolean
  }): Promise<DocGenApplied> => post('/doc/generate/apply', input),
  discardDocGeneration: (input: {
    bookId: string
    requestId: string
  }): Promise<{ discarded: true }> => post('/doc/generate/discard', input),
  /** Newest unapplied draft of one document (the bar in reading mode), or null. */
  latestDocGeneration: (bookId: string, path: string): Promise<DocGenLatest | null> =>
    call(
      `/doc/generate/latest?bookId=${encodeURIComponent(bookId)}&path=${encodeURIComponent(path)}`,
    ),
  /** Put a deleted seed document back, exactly as a new book would have written it. */
  restoreBookDoc: (
    input: { bookId: string; slot: string },
  ): Promise<{ ref: BookDocContent['ref']; content: string; words: number }> =>
    post('/doc/restore', input),
  /* ------------------------------ book skeleton ----------------------------- */

  /** The library's skeleton: what every book created from now on starts with. */
  skeleton: (locale?: 'zh' | 'en'): Promise<SkeletonView> =>
    call(`/skeleton${locale ? `?locale=${locale}` : ''}`),
  readSkeletonDoc: (path: string, locale?: 'zh' | 'en'): Promise<SkeletonDocContent> =>
    call(
      `/skeleton/doc?path=${encodeURIComponent(path)}${locale ? `&locale=${locale}` : ''}`,
    ),
  saveSkeletonDoc: (input: {
    path: string
    content: string
    locale?: 'zh' | 'en'
  }): Promise<SkeletonDocContent> => post('/skeleton/doc/save', input),
  /** Next numbered document in a layer, with that layer's blank skeleton. */
  createSkeletonDoc: (input: {
    layer: string
    locale?: 'zh' | 'en'
  }): Promise<SkeletonDocContent> => post('/skeleton/doc/create', input),
  /** Removing an optional document turns it off; a contract document is refused here. */
  deleteSkeletonDoc: (path: string): Promise<{ deleted: true; path: string }> =>
    post('/skeleton/doc/delete', { path }),
  restoreSkeletonDoc: (input: {
    path: string
    locale?: 'zh' | 'en'
  }): Promise<SkeletonDocContent> => post('/skeleton/doc/restore', input),
  resetSkeleton: (): Promise<{ reset: true }> => post('/skeleton/reset', {}),
  /** Add a custom layer to the skeleton: directory, `_layer.json`, one starter document. */
  createSkeletonLayer: (input: {
    id: string
    title?: string
    hint?: string
    locale?: 'zh' | 'en'
  }): Promise<SkeletonView> => post('/skeleton/layer/create', input),
  /** Rename a layer / rewrite its hint; the directory name (the id) never changes. */
  updateSkeletonLayer: (input: {
    id: string
    title?: string
    hint?: string
    locale?: 'zh' | 'en'
  }): Promise<SkeletonView> => post('/skeleton/layer/update', input),
  /** Delete a custom layer and its documents from the skeleton. */
  deleteSkeletonLayer: (input: {
    id: string
    locale?: 'zh' | 'en'
  }): Promise<SkeletonView> => post('/skeleton/layer/delete', input),
  /** Preview only: the book's structure as a proposed skeleton, nothing written yet. */
  extractSkeleton: (input: {
    bookId: string
    mode: SkeletonExtractMode
    locale?: 'zh' | 'en'
  }): Promise<SkeletonExtractView> => post('/skeleton/extract', input),
  /** Replace the whole skeleton atomically — extraction commits through here. */
  applySkeleton: (input: {
    docs: ReadonlyArray<{ path: string; content: string }>
    locale?: 'zh' | 'en'
  }): Promise<SkeletonView> => post('/skeleton/apply', input),

  exportBook: (input: {
    bookId: string
    scope?: ExportScope
    volume?: string
    chapterId?: string
    format?: 'md' | 'txt' | 'epub'
  }): Promise<ExportResult> => post('/export', input),
  /** Absolute + book-relative path of one file in a book (章行的「复制路径」). */
  bookPath: (input: { bookId: string; path: string }): Promise<{ absolute: string; relative: string }> =>
    call(`/book/path?bookId=${encodeURIComponent(input.bookId)}&path=${encodeURIComponent(input.path)}`),
  /** Let the Host open the OS file manager on this file (「在 Finder 中显示」). */
  reveal: (input: {
    bookId: string
    path: string
  }): Promise<{ platform: string; revealed: boolean; target: string; command?: string }> =>
    post('/reveal', input),
  /**
   * Models this profile can route, plus what the default and this book use.
   *
   * One read for both pickers: the Host already resolves `effective`, so the
   * client never has to decide whether the book or the default wins.
   */
  models: (bookId?: string): Promise<ModelCatalogView> =>
    call(bookId ? `/models?bookId=${encodeURIComponent(bookId)}` : '/models'),
  /** Pin this book's writing session to a model; `null` releases it to the default. */
  pinModel: (input: {
    bookId: string
    pin: MotaiModelSelection | null
  }): Promise<ModelCatalogView> =>
    post('/models', { bookId: input.bookId, ...(input.pin ?? {}), ...(input.pin ? {} : { pin: false }) }),
  /** Library-wide preferences; the Host clamps out-of-range numbers. */
  saveSettings: (patch: Partial<MotaiSettings>): Promise<MotaiSettings> =>
    post('/settings/save', patch),
  moveChapter: (input: {
    bookId: string
    chapterId: string
    volume: string
  }): Promise<ChapterNode> => post('/chapter/move', input),
  renumberChapters: (input: { bookId: string; volume?: string }): Promise<{ renamed: number }> =>
    post('/chapter/renumber', input),
  renameVolume: (input: { bookId: string; volume: string; title: string }): Promise<BookTree> =>
    post('/volume/rename', input),
  /** A volume that still holds chapters must carry `mergeInto`; prose is never dropped silently. */
  deleteVolume: (input: {
    bookId: string
    volume: string
    mergeInto?: string
  }): Promise<BookTree> => post('/volume/delete', input),
  /** Drag & drop: `index` counts the target volume after the chapter is lifted out. */
  moveChapterTo: (input: {
    bookId: string
    chapterId: string
    volume: string
    index: number
  }): Promise<{ tree: BookTree; chapterId: string }> => post('/chapter/place', input),
  reorderChapter: (input: {
    bookId: string
    chapterId: string
    delta: -1 | 1
  }): Promise<ChapterNode> => post('/chapter/reorder', input),

  /** Bulk import a cast sheet / setting dump into `setting/lore/`. */
  importLore: (input: {
    bookId: string
    content: string
    format?: LoreImportFormat
    group?: string
    mode?: 'skip' | 'overwrite'
  }): Promise<LoreImportResult> => post('/lore/import', input),

  /** Beats (细纲) of one chapter; `exists: false` means "not planned yet". */
  readBeats: (bookId: string, chapterId: string): Promise<BeatsContent> =>
    call(
      `/beats?bookId=${encodeURIComponent(bookId)}&chapterId=${encodeURIComponent(chapterId)}`,
    ),
  /** Whole-book beats overview for the rail's 全书法 tab. */
  beatsOverview: (bookId: string): Promise<BeatsOverview> =>
    call(`/beats/overview?bookId=${encodeURIComponent(bookId)}`),
  saveBeats: (input: {
    bookId: string
    chapterId: string
    content: string
  }): Promise<BeatsContent> => post('/beats/save', input),

  /** Stage one slice of a manuscript; base64 keeps the transport JSON-only. */
  uploadChunk: (input: {
    uploadId: string
    index: number
    contentBase64: string
    /** A library package uses its own 256 MiB staging cap. */
    kind?: 'library'
  }): Promise<ImportUploadResult> => post('/import/upload', input),
  /** Drop staged bytes the user walked away from. */
  discardUpload: (uploadId: string): Promise<{ discarded: boolean }> =>
    post('/import/discard', { uploadId }),
  /** Split a manuscript with a named rule, without writing anything. */
  previewImport: (input: {
    fileName: string
    uploadId?: string
    contentBase64?: string
    patternId?: ImportPatternId
    volumes?: boolean
  }): Promise<ImportPreview> => post('/import/preview', input),
  /** Create a book from the previewed manuscript; the server re-splits with the same rule. */
  importBook: (input: {
    title: string
    author?: string
    fileName: string
    uploadId?: string
    contentBase64?: string
    patternId?: ImportPatternId
    volumes?: boolean
    locale?: 'zh' | 'en'
  }): Promise<ImportResult> => post('/import/commit', input),

  openSession: (bookId: string): Promise<OpenSessionResult> =>
    post('/session/open', { bookId }),
  /** Hand a writing request to the book's `motai-writer` session. */
  writeRequest: (input: WriteRequestInput): Promise<WriteRequestResult> =>
    post('/write-request', input),
  /**
   * The answer to one request, or (without an id) whatever was answered last.
   * The id form is what keeps a queued action from showing another one's reply.
   */
  sessionReceipt: (bookId: string, requestId?: string): Promise<SessionReceipt> =>
    call(
      `/session/receipt?bookId=${encodeURIComponent(bookId)}`
      + (requestId === undefined ? '' : `&requestId=${encodeURIComponent(requestId)}`),
    ),
  /** Full-text search inside one book; `scope` picks prose, documents, or both. */
  search: (input: {
    bookId: string
    q: string
    scope: SearchScope | 'all'
    caseSensitive?: boolean
  }): Promise<SearchResult> =>
    call(
      `/search?bookId=${encodeURIComponent(input.bookId)}`
      + `&q=${encodeURIComponent(input.q)}`
      + `&scope=${input.scope}`
      + `&case=${input.caseSensitive === true ? 1 : 0}`,
    ),
  /** Is the writing session mid-turn, and what is waiting inside it? */
  sessionState: (bookId: string): Promise<SessionStateView> =>
    call(`/session/state?bookId=${encodeURIComponent(bookId)}`),
  /** What the book's two sessions are blocked on (a question or an approval). */
  pendingOf: (bookId: string): Promise<PendingViewSet> =>
    call(`/session/pending?bookId=${encodeURIComponent(bookId)}`),
  /** Answer a continued `ask_user_question`; the reply is steered into the session. */
  answerQuestion: (input: {
    bookId: string
    sessionId: string
    callId: string
    answers: PendingAnswerItem[]
  }): Promise<{ accepted: boolean; queued: boolean }> => post('/session/answer', input),

  listVersions: (bookId: string, limit = 30): Promise<SnapshotListResult> =>
    call(`/version/list?bookId=${encodeURIComponent(bookId)}&limit=${limit}`),
  createVersion: (input: { bookId: string; reason?: string }): Promise<{ version: SnapshotEntry | null }> =>
    post('/version/create', input),
  restoreVersion: (input: { bookId: string; ref: string }): Promise<{ version: SnapshotEntry | null }> =>
    post('/version/restore', input),

  /* --------------------------------- publish -------------------------------- */

  publish: (bookId: string): Promise<PublishView> =>
    call(`/publish?bookId=${encodeURIComponent(bookId)}`),

  savePublishPlan: (input: {
    bookId: string
    plan: unknown
    expectedRevision?: number
  }): Promise<PublishView> => post('/publish/plan/save', input),

  savePublishPlatform: (input: {
    bookId: string
    platformBook: PublishPlatformBook
    rules: PublishRules
    expectedRevision?: number
  }): Promise<PublishView> => post('/publish/platform/save', input),

  setPublishState: (input: {
    bookId: string
    chapterId: string
    to: PublishState
    expectedRevision?: number
    reason?: string
    reset?: boolean
    platformChapterId?: string | null
    platformUrl?: string | null
    scheduledAt?: string | null
    publishedAt?: string | null
  }): Promise<PublishView> => post('/publish/chapter/state', input),

  setPublishChapterPlan: (input: {
    bookId: string
    chapterId: string
    plannedAt?: string | null
    titleOverride?: string | null
    note?: string
    expectedRevision?: number
  }): Promise<PublishView> => post('/publish/chapter/plan', input),

  addPublishQueue: (input: {
    bookId: string
    chapterIds: string[]
    expectedRevision?: number
  }): Promise<PublishView> => post('/publish/queue/add', input),

  reflowPublish: (input: {
    bookId: string
    expectedRevision?: number
  }): Promise<{ view: PublishView; previous: Record<string, string | null>; moved: number }> =>
    post('/publish/reflow', input),

  buildPublishPack: (input: {
    bookId: string
    chapterIds?: string[]
  }): Promise<PublishPack> => post('/publish/pack', input),

  setPublishReminder: (input: {
    bookId: string
    enabled: boolean
    time?: string
  }): Promise<PublishView> => post('/publish/reminder', input),

  /* ------------------------------ analysis pass ----------------------------- */

  analysisStatus: (bookId: string): Promise<AnalysisStatus> =>
    call(`/analysis/status?bookId=${encodeURIComponent(bookId)}`),
  analysisCoverage: (bookId: string): Promise<AnalysisCoverageView> =>
    call(`/analysis/coverage?bookId=${encodeURIComponent(bookId)}`),
  /** Per-layer progress, for the tab header and the disabled state of 「识别」. */
  analysisReceipt: (bookId: string): Promise<SessionReceipt> =>
    call(`/analysis/receipt?bookId=${encodeURIComponent(bookId)}`),
  startAnalysis: (
    input: AnalysisStartInput,
  ): Promise<{ runId: string; sessionId: string }> => post('/analysis/start', input),
  /** Re-open an interrupted run: its cards are reused, not re-read. */
  continueAnalysis: (input: { bookId: string; runId: string }): Promise<{ runId: string }> =>
    post('/analysis/continue', input),
  cancelAnalysis: (input: { bookId: string; runId: string }): Promise<unknown> =>
    post('/analysis/cancel', input),
  readStaged: (input: {
    bookId: string
    runId: string
    path: string
  }): Promise<AnalysisStagedContent> =>
    call(
      `/analysis/staged?bookId=${encodeURIComponent(input.bookId)}&runId=${encodeURIComponent(
        input.runId,
      )}&path=${encodeURIComponent(input.path)}`,
    ),
  applyAnalysis: (input: {
    bookId: string
    runId: string
    paths: string[]
  }): Promise<AnalysisApplyResult> => post('/analysis/apply', input),
  discardAnalysis: (input: { bookId: string; runId: string }): Promise<unknown> =>
    post('/analysis/discard', input),

  /* -------------------------------- 制作 -------------------------------- */

  prodList: (bookId: string): Promise<ProductionEntry[]> =>
    call(`/prod/list?bookId=${encodeURIComponent(bookId)}`),
  prodMeta: (bookId: string, productionId: string): Promise<ProductionEntry | null> =>
    call(
      `/prod/meta?bookId=${encodeURIComponent(bookId)}&productionId=${encodeURIComponent(productionId)}`,
    ),
  prodCreate: (input: {
    bookId: string
    title: string
    /** 内置形态 id；与 `form` 二选一。 */
    preset?: string
    /** 自定义形态：整份模板。 */
    form?: ProductionForm
    id?: string
  }): Promise<ProductionMeta> => post('/prod/create', input),
  prodItems: (bookId: string, productionId: string): Promise<ProdItem[]> =>
    call(
      `/prod/items?bookId=${encodeURIComponent(bookId)}&productionId=${encodeURIComponent(productionId)}`,
    ),
  prodItem: (bookId: string, productionId: string, path: string): Promise<ProdItem | null> =>
    call(
      `/prod/item?bookId=${encodeURIComponent(bookId)}&productionId=${encodeURIComponent(
        productionId,
      )}&path=${encodeURIComponent(path)}`,
    ),
  prodItemCreate: (input: {
    bookId: string
    productionId: string
    parent: string
    title: string
    /** 出处：这一段原文与它在文档里的段号（指纹由宿主算，客户端不提交）。 */
    from?: { path: string; text: string; para?: number }
  }): Promise<ProdItem> => post('/prod/item/create', input),
  prodItemSave: (input: {
    bookId: string
    productionId: string
    path: string
    title?: string
    fields?: Record<string, string>
    body?: string
    status?: string
    source?: string
    sourceHash?: string
    etag?: string
  }): Promise<{ item: ProdItem; etag: string }> => post('/prod/item/save', input),
  prodItemMove: (input: {
    bookId: string
    productionId: string
    path: string
    to: number
  }): Promise<ProdItem[]> => post('/prod/item/move', input),
  prodItemDelete: (input: {
    bookId: string
    productionId: string
    path: string
  }): Promise<{ deleted: boolean }> => post('/prod/item/delete', input),
  prodSceneDelete: (input: {
    bookId: string
    productionId: string
    dir: string
  }): Promise<{ removed: number }> => post('/prod/scene/delete', input),
  prodAssets: (bookId: string): Promise<AssetCard[]> =>
    call(`/prod/assets?bookId=${encodeURIComponent(bookId)}`),
  prodAssetSave: (input: {
    bookId: string
    id: string
    type: string
    title: string
    refs: string[]
    license: string
    body: string
    source?: string
  }): Promise<AssetCard> => post('/prod/asset/save', input),
  prodStale: (bookId: string, productionId: string): Promise<StaleReport> =>
    call(
      `/prod/stale?bookId=${encodeURIComponent(bookId)}&productionId=${encodeURIComponent(productionId)}`,
    ),
  prodPrompt: (bookId: string, productionId: string, path: string): Promise<PromptDoc | null> =>
    call(
      `/prod/prompt?bookId=${encodeURIComponent(bookId)}&productionId=${encodeURIComponent(
        productionId,
      )}&path=${encodeURIComponent(path)}`,
    ),
  prodTakes: (bookId: string, productionId: string, path: string): Promise<TakeMeta[]> =>
    call(
      `/prod/takes?bookId=${encodeURIComponent(bookId)}&productionId=${encodeURIComponent(
        productionId,
      )}&path=${encodeURIComponent(path)}`,
    ),
  /** 媒体直链：`<img src>` / `<video src>` 直接用，不需要先取成 blob。 */
  prodMediaUrl: (bookId: string, path: string): string =>
    `${BASE}/prod/media?bookId=${encodeURIComponent(bookId)}&path=${encodeURIComponent(path)}`,
  /** 分片上传一张参考图：切 2 MiB，最后一片带 `last: true`。 */
  prodUploadMedia: async (
    bookId: string,
    file: { name: string; bytes: Uint8Array },
    chunkBytes: number,
  ): Promise<{ path: string; bytes: number }> => {
    const uploadId = `u${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
    let index = 0
    for (let offset = 0; offset < file.bytes.length; offset += chunkBytes) {
      const slice = file.bytes.subarray(offset, offset + chunkBytes)
      const last = offset + chunkBytes >= file.bytes.length
      const reply = await post<{ path?: string; bytes?: number; done: boolean }>(
        '/prod/media/upload',
        {
          bookId,
          uploadId,
          index,
          name: file.name,
          contentBase64: bytesToBase64(slice),
          last,
        },
      )
      if (last) return { path: reply.path ?? '', bytes: reply.bytes ?? 0 }
      index += 1
    }
    throw new ApiError('invalid_argument', 'empty upload', 400)
  },
}

/** base64 without pulling a Buffer into the client bundle. */
function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

/** Human-readable message for an unknown failure. */
export function messageOf(cause: unknown): string {
  if (cause instanceof ApiError) return `[${cause.code}] ${cause.message}`
  return cause instanceof Error ? cause.message : String(cause)
}
