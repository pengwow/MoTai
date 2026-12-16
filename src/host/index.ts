/**
 * Host half entry: wires the book service to the gated `/api/motai/*` routes.
 *
 * Scope (M2): bookshelf, volume/chapter tree, chapter read/save with an optimistic
 * `etag`, the writing workspace/session binding, and the trigger that hands a
 * writing request to the `motai-writer` agent. Snapshots and exports follow in M3.
 */
import { Buffer } from 'node:buffer'
import { statSync } from 'node:fs'
import { realpath, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, dirname, join, resolve, sep } from 'node:path'
import type {
  AnalysisLayer,
  AnalysisLive,
  ApiResult,
  ApiVerb,
  BeatsContent,
  ChapterStatus,
  DocGenAction,
  ExportScope,
  HealthReport,
  ImageModelSettings,
  ImageModelView,
  ImageTestResult,
  ImportPreview,
  LibraryCheck,
  LibraryExportResult,
  LibraryImportBook,
  LibraryImportFailure,
  LibraryImportPreview,
  LibraryImportResult,
  LibraryRootSource,
  LibrarySwitchResult,
  LoreLevel,
  ModelCatalogView,
  MotaiModelFailure,
  MotaiModelGroup,
  MotaiModelSelection,
  OpenSessionResult,
  MotaiSettings,
  PendingAnswerItem,
  PendingQuestion,
  PendingView,
  PendingViewSet,
  PublishView,
  SessionStateView,
  SnapshotListResult,
  WriteMode,
  WriteQuote,
  WriteRequestResult,
} from '../core/types'
import { IMPORT_CHUNK_BYTES, IMPORT_MAX_BYTES, REQUEST_MAX_BYTES } from '../core/types'
import { previewManuscript } from '../core/import'
import { REWRITE_CLOSE, REWRITE_OPEN } from '../core/rewrite'
import { countWords } from '../core/words'
import { paletteHints } from '../core/palette'
import {
  applyAnalysisEvent,
  EMPTY_LIVE,
  isAnalysisLayer,
  type AnalysisEventLike,
  type AnalysisLiveState,
} from '../core/analysis'
import { ANALYSIS_DIR, COVERS_DIR, LAYOUT_V2, assertMediaPath, bookLayout } from '../core/layout'
import { normalizeForm, presetForm } from '../core/forms'
import { ASSET_MEDIA_MAX_BYTES } from '../core/production'
import { describeLayers } from '../core/layers'
import { searchDocs, type SearchDoc, type SearchScope } from '../core/search'
import { buildDocPromptText, draftPath } from '../core/docgen'
import { installedVersion } from './version'
import { revealInFileManager, revealPlan } from './reveal'
import { MotaiError, conflict, notFound, unavailable } from '../core/errors'
import {
  IMAGE_DOWNLOAD_TIMEOUT_MS,
  IMAGE_MAX_BYTES,
  IMAGE_PROBE_TIMEOUT_MS,
  IMAGE_PROVIDER_PRESETS,
  IMAGE_REQUEST_TIMEOUT_MS,
  buildImageRequest,
  credentialIdOf,
  describeImageError,
  imageAuthHeaders,
  imagePromptOf,
  isHttpUrl,
  isImageProviderId,
  normalizeBaseUrl,
  parseImageResponse,
  sniffImageMime,
  type ImageAnswer,
} from '../core/image-model'
import {
  MotaiService,
  STATE_DOC_FILES,
  normalizeModelSelection,
  sameModelSelection,
  type SessionSlot,
  type StateDocName,
} from '../core/service'
import type { BookRepo } from '../core/repo'
import { nodeBookRepo } from './repo'
import { createStatePort } from './state'
import {
  configFilePath,
  defaultLibraryRoot,
  libraryOfCwd,
  libraryPath,
  resolveLibraryRoot,
  writeLibraryRoot,
} from './paths'
import { commitSnapshot, ensureRepo, isRepo, listSnapshots, restoreSnapshot } from './git'
import { appendChunk, dropStaged, readStaged, stagingPath, sweepStaged } from './upload'
import { actionCardsOf, registerWriteProposal } from './proposal'
import {
  LIBRARY_PACKAGE_MAX_BYTES,
  collectLibrary,
  extractBook,
  extractSkeleton,
  parseLibraryPackage,
  shouldDeflate,
} from '../core/archive'
import { writeZip } from '../core/zip'

/**
 * Author quotes are context, not a second manuscript.
 *
 * Six passages and 4000 characters is roughly one long paragraph each: enough to
 * point at "this sentence", far below the point where the prompt crowds out the
 * chapter itself. Anything past the budget is cut with a visible note.
 */
const QUOTE_MAX_COUNT = 6
const QUOTE_BUDGET_CHARS = 4000

/** The only Host service this bundle requires. */
export const inject = ['connection']

/**
 * 版本号不写字面量：workflow 发版时只改 `package.json`，写死一份常量必然对不上。
 * 也不在模块级缓存：插件升级只换 profile 里的文件，已加载的模块不会重新求值，
 * 缓存一次就会一直报旧版本。读不到时是空串，界面就不显示版本
 * （`HealthReport.version` 空串 = 未知）。
 */
const API_PREFIX = '/api/motai'
/** The agent preset that writes in a book (declared by this bundle's patch). */
const WRITER_PRESET = 'motai-writer'
const VERBS: ApiVerb[] = ['GET', 'POST']

const CAPABILITIES = [
  'storageDomain',
  'tools',
  'sessionController',
  'modelController',
  'agentDefaultModel',
  'subprocess',
  'workspaceRegistry',
  'actionCards',
  'systemPrompt',
  'workspaceChanges',
  'userQuestions',
  'credentials',
] as const

interface FetchRoute {
  path: string
  methods: ApiVerb[]
  requestBody: 'buffered' | 'streaming'
  fetch(request: Request): Promise<Response>
}

/**
 * The registry's Workspace as this bundle reads it (structural: the Host types are
 * not importable from a profile-linked bundle). `attachSession` and `setTitle` are
 * the two repairs MoTai needs on an existing registration, so both stay optional.
 */
interface WorkspaceLike {
  id: string
  path?: string
  title?: string
  setTitle?(title: string): Promise<void>
  attachSession?(sessionId: string): Promise<void>
}

interface WorkspaceRegistryLike {
  resolveByPath(path: string): Promise<WorkspaceLike | undefined>
  create(path: string, title?: string): Promise<WorkspaceLike>
}

interface SessionControllerLike {
  /**
   * `workspaceId` and `cwd` are mutually exclusive; a Workspace id makes the Host
   * attach the new Session to that Workspace, which is what the Client UI reads
   * to label the conversation.
   */
  create(input: { cwd?: string; workspaceId?: string; agentPreset?: string }): Promise<{ sessionId: string }>
  prompt(
    request: {
      requestId: string
      sessionId: string
      mode: 'queue' | 'steer'
      content: Array<{ type: 'text'; text: string }>
    },
    signal: AbortSignal,
  ): Promise<unknown>
  /** Install a selection on one Session (the Host also remembers it as default). */
  selectModel?(request: MotaiModelSelection & { sessionId: string }): Promise<unknown>
  /**
   * Passive state of one live Session: whether a turn is running and what the
   * inbox holds. Optional — a profile without it simply reports "idle".
   */
  state?(
    request: { sessionId: string },
    signal: AbortSignal,
  ): Promise<{
    running?: boolean
    queue?: Array<{ rpcId?: string; placement?: string }> | null
    pendingInput?: string[]
  }>
  /** Read projections; `modelSelection` is how the Session's current model is known. */
  projections?(
    request: { sessionId: string },
    signal: AbortSignal,
  ): Promise<{ values?: Record<string, unknown> } | null>
  /**
   * End the Session's running turn. 「停止」 on the analysis pane must stop the
   * Agent, not only mark the run: otherwise it keeps writing staged files behind
   * a pane that already says "stopped". Optional — a profile without it still
   * marks the run cancelled.
   */
  cancel?(request: { sessionId: string }): unknown | Promise<unknown>
  /**
   * The live root Agent of one Session, or a failure. Answering an
   * `ask_user_question` needs the exact instance, not just the id.
   */
  resolveAgent?(sessionId: string): Promise<{ agent?: { id: string } } | { error?: unknown }>
}

/** The structured-question service (optional in a minimal profile). */
interface UserQuestionsLike {
  answer?(
    agent: { id: string },
    callId: string,
    answer: { answers: PendingAnswerItem[] },
  ): boolean | Promise<boolean>
}

/** The catalog as the Host describes it; only the displayed fields are read. */
interface ModelCatalogLike {
  default?: unknown
  groups?: Array<{
    id: string
    name: string
    models: Array<{
      id: string
      name: string
      description?: string
      reasoning?: {
        efforts?: Array<{ id: string; name: string; description?: string }>
        defaultEffort?: string
      }
    }>
  }>
  failures?: Array<{ id: string; name: string; message: string }>
}

/** `ctx.modelController`: the Host's routable-model catalog. */
interface ModelControllerLike {
  catalog?(): Promise<ModelCatalogLike>
}

/** `ctx.agentDefaultModel`: the profile-wide default, owned by the Host. */
interface DefaultModelLike {
  currentSelection?(): unknown
  saveSelection?(next: MotaiModelSelection): Promise<void>
}

/** One derived chat message, as far as a receipt needs it. */
interface SessionMessageLike {
  role?: string
  content?: unknown
}

/** A live session: only the derived history is read here. */
interface SessionLike {
  deriveMessages?: () => SessionMessageLike[]
}

/**
 * `ctx.sessions`, the Session store.
 *
 * Read-only and optional: the panel asks for the last answer so it can show a
 * review *without* the user leaving the manuscript. A profile without the store
 * just reports an empty receipt.
 */
interface SessionsLike {
  get?(id: string): SessionLike | undefined
}

interface ScheduleLike {
  create(input: Record<string, unknown>, actorSessionId?: string): Promise<{ id?: string }>
  /** A miss is a value (`code: 'schedule_not_found'`), not a throw. */
  view(input: { id: string }): Promise<{ code?: string }>
  edit(input: Record<string, unknown>): Promise<{ code?: string }>
}

/** How much of an answer the panel receives; a review is long but bounded. */
const RECEIPT_MAX_BYTES = 24 * 1024

/** The Session-event feed carries two arguments; `on` stays a single-payload generic otherwise. */
interface HostContextOn {
  (name: 'session/event', listener: (session: { id?: string }, event: AnalysisEventLike) => unknown): unknown
  (
    name: 'agent/assistant-stream',
    listener: (payload: { agent?: { id?: string }; frame?: { type?: string } }) => unknown,
  ): unknown
  <T>(name: string, listener: (payload: T) => unknown): unknown
}

interface HostContext {
  connection: { fetch: { register(route: FetchRoute): () => void } }
  effect(run: () => (() => void) | void): () => void
  get?(name: string): unknown
  on?: HostContextOn
}

/** Payload of `agent/turn-stopping` as far as snapshots need it. */
interface TurnStoppingPayload {
  agent?: { id: string; session?: { id?: string; header?: { cwd?: string } } }
  turn?: number
  signal?: AbortSignal
}

type RouteHandler = (request: Request, url: URL) => Promise<unknown>

/* ------------------------------ HTTP helpers ------------------------------ */

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  })
}

function failure(cause: unknown): Response {
  if (cause instanceof MotaiError) {
    return json(
      {
        ok: false,
        code: cause.code,
        message: cause.message,
        ...(cause.details === undefined ? {} : { details: cause.details }),
      } satisfies ApiResult<never>,
      cause.status,
    )
  }
  const message = cause instanceof Error ? cause.message : String(cause)
  return json({ ok: false, code: 'internal', message } satisfies ApiResult<never>, 500)
}

function route(method: ApiVerb, suffix: string, run: RouteHandler): FetchRoute {
  return {
    path: `${API_PREFIX}${suffix}`,
    methods: [method],
    requestBody: 'buffered',
    async fetch(request: Request): Promise<Response> {
      try {
        const url = new URL(request.url)
        return json({ ok: true, data: await run(request, url) } satisfies ApiResult<unknown>)
      } catch (cause) {
        return failure(cause)
      }
    },
  }
}

/**
 * 媒体读取：返回裸字节而不是 JSON 包一层。
 *
 * 参考图与成片从 `assets/media/` 出，路径先过 `assertMediaPath` 再落到书目录内，
 * 所以这条路由不需要额外的越界兜底。
 */
function bytesRoute(suffix: string, run: (url: URL) => Promise<Response>): FetchRoute {
  return {
    path: `${API_PREFIX}${suffix}`,
    methods: ['GET'],
    requestBody: 'buffered',
    async fetch(request: Request): Promise<Response> {
      try {
        return await run(new URL(request.url))
      } catch (cause) {
        return failure(cause)
      }
    },
  }
}

function invalid(message: string): MotaiError {
  return new MotaiError('invalid_argument', message, 400)
}

/*
 * 图片模型这一段只在本文件里用：凭据库是可选服务，供应商调用要超时与字节上限，
 * 两者都不该让 core 知道。core 只负责把设置翻成请求、把响应翻回一张图。
 */

/** The slice of the DSH credential service this bundle needs (structural: not importable). */
interface CredentialStoreLike {
  describeRecord(key: string): Promise<{ configured: boolean }>
  readRecord(key: string): Promise<{ kind?: string; key?: unknown } | undefined>
  modifyRecord(
    key: string,
    mutate: (
      current: { kind?: string; key?: unknown } | undefined,
    ) => Promise<{ kind: string; key: string } | undefined>,
  ): Promise<unknown>
}

/** One fetch with a hard deadline; a timeout is the vendor's failure, not the user's. */
async function fetchWithin(url: string, init: RequestInit, ms: number): Promise<Response> {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(ms) })
  } catch (cause) {
    const name = cause instanceof Error ? cause.name : ''
    if (name === 'TimeoutError' || name === 'AbortError') {
      throw unavailable(`图片服务商没有在 ${Math.round(ms / 1000)} 秒内返回`)
    }
    throw unavailable(`连不上图片服务商：${cause instanceof Error ? cause.message : String(cause)}`)
  }
}

/**
 * Read a response body, stopping at the byte cap.
 *
 * `arrayBuffer()` would hold whatever the vendor sends; a wrong URL can answer with
 * a multi-hundred-megabyte error page, so the cap is enforced while streaming.
 */
async function readCapped(response: Response): Promise<Uint8Array> {
  const declared = Number(response.headers.get('content-length') ?? '0')
  if (Number.isFinite(declared) && declared > IMAGE_MAX_BYTES) {
    throw new MotaiError('limit_exceeded', '图片服务商返回的图超过 6 MB', 502)
  }
  const body = response.body
  if (body === null) return new Uint8Array()
  const reader = body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > IMAGE_MAX_BYTES) {
      await reader.cancel().catch(() => undefined)
      throw new MotaiError('limit_exceeded', '图片服务商返回的图超过 6 MB', 502)
    }
    chunks.push(value)
  }
  const bytes = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  return bytes
}

/** Both answer shapes end here: bytes in, a data URL out. */
async function imageAnswerToDataUrl(answer: ImageAnswer): Promise<string> {
  if (answer.kind === 'b64') {
    const bytes = Buffer.from(answer.data, 'base64')
    if (bytes.byteLength === 0) throw new MotaiError('unavailable', '图片服务商返回了空图', 502)
    if (bytes.byteLength > IMAGE_MAX_BYTES) {
      throw new MotaiError('limit_exceeded', '图片服务商返回的图超过 6 MB', 502)
    }
    const mime = sniffImageMime(bytes)
    if (mime === null) throw new MotaiError('unavailable', '图片服务商返回的内容不是图片', 502)
    return `data:${mime};base64,${bytes.toString('base64')}`
  }
  const response = await fetchWithin(answer.url, { method: 'GET' }, IMAGE_DOWNLOAD_TIMEOUT_MS)
  if (!response.ok) {
    throw new MotaiError('unavailable', `下载图片失败（HTTP ${response.status}）`, 502)
  }
  const bytes = await readCapped(response)
  const mime = sniffImageMime(bytes)
  if (mime === null) throw new MotaiError('unavailable', '下载到的内容不是图片', 502)
  return `data:${mime};base64,${Buffer.from(bytes).toString('base64')}`
}

/** One real generation against the vendor; the only place the key reaches a header. */
async function drawWithVendor(
  config: Pick<ImageModelSettings, 'provider' | 'baseUrl' | 'model'>,
  key: string,
  prompt: string,
): Promise<string> {
  const request = buildImageRequest(config, prompt)
  const headers = {
    ...(request.init.headers as Record<string, string>),
    ...imageAuthHeaders(key),
  }
  const response = await fetchWithin(
    request.url,
    { ...request.init, headers },
    IMAGE_REQUEST_TIMEOUT_MS,
  )
  const text = await response.text()
  if (!response.ok) throw unavailable(describeImageError(response.status, text))
  let body: unknown
  try {
    body = JSON.parse(text)
  } catch {
    throw new MotaiError('unavailable', '图片服务商的返回不是 JSON', 502)
  }
  const answer = parseImageResponse(body)
  if (answer === null) {
    throw new MotaiError('unavailable', '返回里没有图：检查模型 ID 与接口地址', 502)
  }
  return imageAnswerToDataUrl(answer)
}

/**
 * Free connectivity probe: `/models` proves the address and the key without billing.
 *
 * `unsupported` means the endpoint answered 404/405 — some OpenAI-compatible
 * gateways only implement the generation path — and the caller falls back to one
 * real image instead of claiming the config is broken.
 */
async function probeVendor(
  config: Pick<ImageModelSettings, 'baseUrl'>,
  key: string,
): Promise<{ ok: true } | { ok: false; unsupported: boolean; message: string }> {
  const url = `${normalizeBaseUrl(config.baseUrl)}/models`
  const response = await fetchWithin(url, { headers: imageAuthHeaders(key) }, IMAGE_PROBE_TIMEOUT_MS)
  if (response.ok) return { ok: true }
  const text = await response.text().catch(() => '')
  if (response.status === 404 || response.status === 405) {
    return { ok: false, unsupported: true, message: '' }
  }
  return { ok: false, unsupported: false, message: describeImageError(response.status, text) }
}

async function readJson(request: Request): Promise<Record<string, unknown>> {
  const declared = Number(request.headers.get('content-length') ?? '0')
  if (Number.isFinite(declared) && declared > REQUEST_MAX_BYTES) {
    throw new MotaiError('limit_exceeded', 'request body too large', 413)
  }
  const text = await request.text()
  if (text.length > REQUEST_MAX_BYTES) {
    throw new MotaiError('limit_exceeded', 'request body too large', 413)
  }
  if (text.trim().length === 0) return {}
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw invalid('body must be valid JSON')
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw invalid('body must be a JSON object')
  }
  return parsed as Record<string, unknown>
}

function requiredString(body: Record<string, unknown>, key: string, max = 400): string {
  const value = body[key]
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw invalid(`${key} is required`)
  }
  if (value.length > max) throw invalid(`${key} is too long`)
  return value
}

function optionalString(
  body: Record<string, unknown>,
  key: string,
  max = 400,
): string | undefined {
  const value = body[key]
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'string') throw invalid(`${key} must be a string`)
  if (value.length > max) throw invalid(`${key} is too long`)
  return value
}

function revisionOf(body: Record<string, unknown>): { expectedRevision?: number } {
  const value = body.expectedRevision
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
    ? { expectedRevision: value }
    : {}
}

function query(url: URL, key: string): string {
  const value = url.searchParams.get(key)
  if (!value) throw invalid(`${key} is required`)
  return value
}

/** Same, for a param that may legitimately be absent (an empty path = the book dir). */
function queryOptional(url: URL, key: string): string {
  return url.searchParams.get(key) ?? ''
}

/**
 * 出处的入参：`{ path, text, para? }`。
 *
 * 客户端只说"哪篇文档 + 选中的文字"，指纹由宿主从原文算——所以这里不接 `hash`。
 */
function sourceInputOf(
  body: Record<string, unknown>,
  key: string,
): { path: string; text: string; para?: number } | undefined {
  const value = body[key]
  if (value === undefined || value === null) return undefined
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw invalid(`${key} must be an object`)
  }
  const raw = value as Record<string, unknown>
  const path = requiredString(raw, 'path', 400)
  const text = requiredString(raw, 'text', 4000)
  const para = Number(raw.para)
  return {
    path,
    text,
    ...(Number.isInteger(para) && para > 0 ? { para } : {}),
  }
}

/** 制作条目的 `fields`：一张平铺的字符串表，前端按形态的 `fields` 裁剪。 */
function stringRecordOf(
  body: Record<string, unknown>,
  key: string,
): Record<string, string> | undefined {
  const value = body[key]
  if (value === undefined) return undefined
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw invalid(`${key} must be an object of strings`)
  }
  const out: Record<string, string> = {}
  for (const [name, item] of Object.entries(value as Record<string, unknown>)) {
    if (typeof item !== 'string') throw invalid(`${key}.${name} must be a string`)
    out[name] = item
  }
  return out
}

const MEDIA_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  svg: 'image/svg+xml',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  m4a: 'audio/mp4',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
}

function mediaTypeOf(path: string): string {
  const ext = path.slice(path.lastIndexOf('.') + 1).toLowerCase()
  return MEDIA_TYPES[ext] ?? 'application/octet-stream'
}

function localeOf(body: Record<string, unknown>): 'zh' | 'en' {
  return body.locale === 'en' ? 'en' : 'zh'
}

/** Same choice, read from a query string (the GET routes). */
function localeParam(url: URL): 'zh' | 'en' {
  return url.searchParams.get('locale') === 'en' ? 'en' : 'zh'
}

function statusOf(body: Record<string, unknown>): ChapterStatus {
  return body.status === 'done' ? 'done' : 'draft'
}

function docOf(url: URL | Record<string, unknown>, key: string): StateDocName {
  const raw =
    url instanceof URL ? url.searchParams.get(key) ?? '' : String((url as Record<string, unknown>)[key] ?? '')
  if (raw in STATE_DOC_FILES) return raw as StateDocName
  throw invalid(`${key} must be one of ${Object.keys(STATE_DOC_FILES).join(' | ')}`)
}

function loreLevelOf(body: Record<string, unknown>): LoreLevel | undefined {
  const level = body.level
  return level === 'name' || level === 'brief' || level === 'full' ? level : undefined
}

function stringList(body: Record<string, unknown>, key: string): string[] | undefined {
  const value = body[key]
  if (value === undefined || value === null) return undefined
  if (!Array.isArray(value)) throw invalid(`${key} must be an array of strings`)
  return value.filter((item): item is string => typeof item === 'string')
}

/**
 * Quoted passages, parsed loosely on purpose.
 *
 * A quote is a convenience the author added to the composer: a malformed one must
 * not fail the whole write request (that would lose the instruction too), so bad
 * entries are dropped here and the remaining ones are validated against the book
 * when the prompt is assembled.
 */
function quoteListOf(body: Record<string, unknown>): WriteQuote[] | undefined {
  const value = body['quotes']
  if (value === undefined || value === null) return undefined
  if (!Array.isArray(value)) return undefined
  const quotes: WriteQuote[] = []
  for (const item of value) {
    if (typeof item !== 'object' || item === null) continue
    const record = item as Record<string, unknown>
    const chapterId = typeof record['chapterId'] === 'string' ? record['chapterId'] : ''
    const text = typeof record['text'] === 'string' ? record['text'] : ''
    if (chapterId.length === 0 || text.trim().length === 0) continue
    quotes.push({ chapterId, text })
  }
  return quotes.length > 0 ? quotes : undefined
}

function booleanOf(body: Record<string, unknown>, key: string, fallback: boolean): boolean {
  const value = body[key]
  return typeof value === 'boolean' ? value : fallback
}

/**
 * Base64 is the only way to ship raw file bytes through a JSON route, and it
 * inflates the payload 4/3 — so the size gate runs before `Buffer` allocates.
 */
function base64Bytes(body: Record<string, unknown>, key: string, max: number): Uint8Array {
  const value = body[key]
  if (typeof value !== 'string' || value.length === 0) throw invalid(`${key} is required`)
  if (value.length > Math.ceil((max * 4) / 3) + 16) {
    throw new MotaiError('limit_exceeded', `${key} is larger than ${max} bytes`, 413)
  }
  const decoded = Buffer.from(value, 'base64')
  if (decoded.length === 0) throw invalid(`${key} is not valid base64`)
  if (decoded.length > max) {
    throw new MotaiError('limit_exceeded', `${key} is larger than ${max} bytes`, 413)
  }
  return new Uint8Array(decoded)
}

/**
 * A manuscript arrives either as a staged upload id (the normal path — files are
 * 10 MB+) or inline base64 (small files and the smoke check).
 */
async function importBytes(
  body: Record<string, unknown>,
  library: string,
): Promise<Uint8Array> {
  const uploadId = optionalString(body, 'uploadId', 40)
  if (uploadId) {
    void sweepStaged(library).catch(() => undefined)
    return readStaged(library, uploadId)
  }
  return base64Bytes(body, 'contentBase64', IMPORT_MAX_BYTES)
}

function scopeOf(body: Record<string, unknown>): ExportScope {
  return body.scope === 'volume' || body.scope === 'chapter' ? body.scope : 'book'
}

/* --------------------------------- plugin --------------------------------- */

export function apply(ctx: HostContext) {
  const initialRoot = resolveLibraryRoot()
  let library = initialRoot.root
  let rootSource: LibraryRootSource = initialRoot.source
  let rootWarning: string | undefined = initialRoot.warning

  const createService = (root: string): MotaiService =>
    new MotaiService(nodeBookRepo, createStatePort(nodeBookRepo, root), root)

  /**
   * One service per root, kept for the session lifetime: old writing sessions keep
   * talking to their original library after a switch, and the current root never
   * disappears from the map.
   */
  const services = new Map<string, MotaiService>()
  const serviceFor = (root: string): MotaiService => {
    const known = services.get(root)
    if (known) {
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

  /** Cheap per-request refresh: a hand edit or a switch route is visible next call. */
  const ensureLibrary = (): void => {
    let next: ReturnType<typeof resolveLibraryRoot>
    try {
      next = resolveLibraryRoot()
    } catch {
      return
    }
    rootSource = next.source
    rootWarning = next.warning
    if (next.root === library) return
    library = next.root
    service = serviceFor(library)
  }

  const hasService = (name: string): boolean => {
    try {
      return typeof ctx.get === 'function' ? Boolean(ctx.get(name)) : false
    } catch {
      return false
    }
  }

  const libraryExists = (): boolean => {
    try {
      return statSync(library).isDirectory()
    } catch {
      return false
    }
  }

  const health = (): HealthReport => ({
    version: installedVersion(),
    api: { prefix: API_PREFIX, verbs: VERBS },
    capabilities: Object.fromEntries(
      CAPABILITIES.map((name) => [name, hasService(name)]),
    ),
    libraryRoot: library,
    libraryRootSource: rootSource,
    libraryRootEditable: rootSource !== 'env',
    libraryRootDefault: defaultLibraryRoot(),
    libraryExists: libraryExists(),
    platform: process.platform,
    ...(rootWarning ? { libraryRootWarning: rootWarning } : {}),
    spikes: {
      S1: 'unverified',
      S2: 'unverified',
      S3: 'ok',
      S4: 'pending',
      S5: 'pending',
      S6: 'pending',
    },
  })

  const serviceOf = <T>(name: string): T | undefined =>
    (typeof ctx.get === 'function' ? ctx.get(name) : undefined) as T | undefined

  const credentials = (): CredentialStoreLike | undefined =>
    serviceOf<CredentialStoreLike>('credentials')

  /**
   * Whether this provider holds a key. `describeRecord` is the only read that
   * never touches the value, so it is what the Settings page is allowed to see.
   */
  const imageHasKey = async (provider: ImageModelSettings['provider']): Promise<boolean> => {
    const store = credentials()
    if (store === undefined) return false
    try {
      return (await store.describeRecord(credentialIdOf(provider))).configured
    } catch {
      return false
    }
  }

  /** The key itself, read immediately before the one request that needs it. */
  const imageKeyOf = async (
    provider: ImageModelSettings['provider'],
  ): Promise<string | undefined> => {
    const store = credentials()
    if (store === undefined) return undefined
    const record = await store.readRecord(credentialIdOf(provider))
    if (record === undefined || record.kind !== 'api-key') return undefined
    const value = typeof record.key === 'string' ? record.key.trim() : ''
    return value.length > 0 ? value : undefined
  }

  /**
   * Store one provider's key.
   *
   * `modifyRecord` is the only write path (a read-decide-replace under one lock),
   * and each provider has its own record so switching vendors never overwrites a
   * key the user may switch back to.
   */
  const setImageKey = async (
    provider: ImageModelSettings['provider'],
    key: string,
  ): Promise<void> => {
    const store = credentials()
    if (store === undefined) {
      throw unavailable('这台 Host 没有凭据库，密钥无处存放')
    }
    await store.modifyRecord(credentialIdOf(provider), async () => ({ kind: 'api-key', key }))
  }

  const imageView = async (): Promise<ImageModelView> => {
    const settings = await service.readImageModel()
    return {
      settings,
      hasKey: await imageHasKey(settings.provider),
      presets: [...IMAGE_PROVIDER_PRESETS],
    }
  }

  /** What a request posts over the saved settings, validated field by field. */
  const imageConfigOf = async (
    body: Record<string, unknown>,
  ): Promise<{ config: ImageModelSettings; saved: ImageModelSettings }> => {
    const saved = await service.readImageModel()
    const provider = body.provider === undefined ? saved.provider : body.provider
    if (!isImageProviderId(provider)) throw invalid('provider is not a known image provider')
    const baseUrl =
      body.baseUrl === undefined ? saved.baseUrl : optionalString(body, 'baseUrl', 2048) ?? ''
    const model = body.model === undefined ? saved.model : optionalString(body, 'model', 200) ?? ''
    return {
      config: {
        provider,
        baseUrl: normalizeBaseUrl(baseUrl),
        model: model.trim(),
        lastCheck: saved.lastCheck,
      },
      saved,
    }
  }

  const scheduleReady = (): boolean => Boolean(serviceOf<ScheduleLike>('schedule'))

  /**
   * Every publish write returns the same view the GET does.
   *
   * The service does not know whether this profile mounts a schedule service; the
   * Host does. Without this, toggling any state would make the reminder switch
   * claim "unavailable" until the next reload.
   */
  const publishViewNow = (view: PublishView): PublishView => ({
    ...view,
    reminder: { ...view.reminder, available: scheduleReady() },
  })

  const publishReply = async (pending: Promise<PublishView>): Promise<PublishView> =>
    publishViewNow(await pending)

  const bookDirOf = (bookId: string): string => join(library, bookId)

  /* ------------------------------- models -------------------------------- */

  const sessionControllerOf = (): SessionControllerLike | undefined =>
    serviceOf<SessionControllerLike>('sessionController')

  /**
   * The model a book falls back to: MoTai's own copy first, then the Host's.
   *
   * MoTai keeps its own because a Session pick (`selectModel`) also rewrites the
   * Host default in the background; reading through the settings value keeps the
   * settings page honest about what it controls (v0.3 §12.7).
   */
  const defaultSelection = async (): Promise<MotaiModelSelection | null> => {
    const settings = await service.readSettings()
    if (settings.defaultModel) return settings.defaultModel
    return normalizeModelSelection(serviceOf<DefaultModelLike>('agentDefaultModel')?.currentSelection?.())
  }

  /** Push the settings default to the Host so its own new Sessions agree with MoTai. */
  const publishDefault = async (selection: MotaiModelSelection | null): Promise<void> => {
    const target = serviceOf<DefaultModelLike>('agentDefaultModel')
    if (!target?.saveSelection) return
    if (!selection) return
    try {
      await target.saveSelection(selection)
    } catch (cause) {
      console.warn('[motai] default model not published:', cause instanceof Error ? cause.message : cause)
    }
  }

  /** How the Session looks right now: `undefined` = could not be read. */
  const sessionSelectionOf = async (
    controller: SessionControllerLike,
    sessionId: string,
  ): Promise<MotaiModelSelection | null | undefined> => {
    if (!controller.projections) return undefined
    try {
      const value = await controller.projections({ sessionId }, AbortSignal.timeout(3_000))
      const entry = value?.values?.['modelSelection'] as { next?: unknown } | undefined
      return normalizeModelSelection(entry?.next ?? null)
    } catch {
      return undefined
    }
  }

  /** One read for both pickers; the client never merges default and book itself. */
  const catalogFor = async (bookId: string | null): Promise<ModelCatalogView> => {
    const meta = bookId ? await service.readBook(bookId) : null
    const modelController = serviceOf<ModelControllerLike>('modelController')
    const fallback = await defaultSelection()
    let fromHost: MotaiModelSelection | null = null
    let groups: MotaiModelGroup[] = []
    let failures: MotaiModelFailure[] = []
    if (modelController?.catalog) {
      try {
        const catalog = await modelController.catalog()
        fromHost = normalizeModelSelection(catalog.default ?? null)
        groups = (catalog.groups ?? []).map((group) => ({
          id: group.id,
          name: group.name,
          models: (group.models ?? []).map((model) => {
            const efforts = model.reasoning?.efforts ?? []
            return {
              id: model.id,
              name: model.name,
              ...(model.description ? { description: model.description } : {}),
              ...(efforts.length > 0
                ? {
                    reasoning: {
                      efforts: efforts.map((effort) => ({
                        id: effort.id,
                        name: effort.name,
                        ...(effort.description ? { description: effort.description } : {}),
                      })),
                      ...(model.reasoning?.defaultEffort
                        ? { defaultEffort: model.reasoning.defaultEffort }
                        : {}),
                    },
                  }
                : {}),
            }
          }),
        }))
        failures = (catalog.failures ?? []).map((failure) => ({
          id: failure.id,
          name: failure.name,
          message: failure.message,
        }))
      } catch (cause) {
        // A provider that cannot be listed is information, not a reason to fail:
        // the settings page shows it instead of quietly losing models.
        failures = [
          {
            id: 'catalog',
            name: 'model catalog',
            message: cause instanceof Error ? cause.message : String(cause),
          },
        ]
      }
    }
    const fallbackDefault = fallback ?? fromHost
    const book = normalizeModelSelection(meta?.model ?? null)
    return {
      default: fallbackDefault,
      book,
      effective: book ?? fallbackDefault,
      groups,
      failures,
      unavailable: typeof modelController?.catalog !== 'function',
    }
  }

  /**
   * Pin this book to a model, or release it back to the default.
   *
   * Only the book is written; the profile default stays where the settings page put
   * it. The next writing request applies it (v0.3 §12.7).
   */
  const pinBookModel = async (body: Record<string, unknown>): Promise<ModelCatalogView> => {
    const bookId = requiredString(body, 'bookId', 80)
    const pinned = body.pin === false ? null : normalizeModelSelection(body)
    if (body.pin !== false && !pinned) throw invalid('model pin needs a provider and a model')
    await service.setBookModel(bookId, pinned)
    return catalogFor(bookId)
  }

  /**
   * Remember the model in the book the first time it writes.
   *
   * Done here rather than at book creation so a book imported or created before
   * any default existed still gets one. Once written, changing the default no
   * longer moves this book — which is exactly what the settings page promises.
   */
  const seedBookModel = async (bookId: string): Promise<void> => {
    const meta = await service.readBook(bookId)
    if (meta.model) return
    const seed = await defaultSelection()
    if (!seed) return
    await service.setBookModel(bookId, seed)
  }

  /**
   * Make the writing Session actually use the book's model.
   *
   * Normally this costs one projection read and no writes: the Session already
   * holds it. The write only happens when something left them out of sync — a
   * fresh Session, a switch made through the Host's own UI, or a book that was
   * retargeted while its Session was cold.
   */
  const assertSessionModel = async (bookId: string, sessionId: string): Promise<void> => {
    const controller = sessionControllerOf()
    if (!controller?.selectModel) return
    const meta = await service.readBook(bookId)
    const target = normalizeModelSelection(meta.model ?? null) ?? (await defaultSelection())
    if (!target) return
    const current = await sessionSelectionOf(controller, sessionId)
    if (current === undefined) {
      // No projection surface: fall back to "apply once per Session per process".
      if (appliedModels.get(sessionId) === modelSignature(target)) return
    } else if (current !== null && sameModelSelection(current, target)) {
      appliedModels.set(sessionId, modelSignature(target))
      return
    }
    await controller.selectModel({ sessionId, ...target })
    appliedModels.set(sessionId, modelSignature(target))
  }

  /**
   * Models already installed by this process, for the profiles where the
   * projection read is not available. Process-local on purpose: it is only ever
   * used to avoid a redundant write, never as a source of truth.
   */
  const appliedModels = new Map<string, string>()
  const modelSignature = (selection: MotaiModelSelection): string =>
    `${selection.provider}\u0000${selection.model}\u0000${selection.reasoningEffort ?? ''}`

  /** Snapshot failures must never break editing or an agent turn; the log keeps the reason. */
  const trySnapshot = async (bookDir: string, subject: string): Promise<void> => {
    try {
      await commitSnapshot(bookDir, subject)
    } catch (cause) {
      console.warn(`[motai] snapshot failed for ${bookDir}:`, cause instanceof Error ? cause.message : cause)
    }
  }

  /**
   * Per-turn version (v0.3 §12.5): when a writing session closes a turn, whatever
   * the agent changed under the book directory becomes one commit. Registered as a
   * `turn-stopping` listener, which is `serial` — returning is enough, and a throw
   * would be the only way to disturb the turn, so every failure is swallowed.
   */
  const bindTurnSnapshots = (): void => {
    if (typeof ctx.on !== 'function') return
    ctx.on<TurnStoppingPayload>('agent/turn-stopping', async (payload) => {
      try {
        const cwd = payload?.agent?.session?.header?.cwd
        if (typeof cwd !== 'string' || cwd.length === 0) return
        // A session belongs to the library its cwd lives in, even after a switch.
        // Falling back to the current service could snapshot the wrong book when the
        // same id exists in both libraries.
        const root = (await libraryOfCwd(nodeBookRepo, cwd)) ?? library
        const sessionService = serviceFor(root)
        const book = await sessionService.bookFromDir(cwd)
        if (!book) return
        // An analysis turn is not a manuscript change: it stages documents under
        // `.motai/`, so there is nothing to snapshot — but the run needs to know the
        // turn ended, or the panel would show a progress bar that never moves again.
        const session = payload?.agent?.session
        const sessionId =
          typeof session?.id === 'string' ? session.id : (payload?.agent?.id ?? '')
        if (sessionId.length > 0 && (await sessionService.markAnalysisTurnEnded(book.id, sessionId))) {
          return
        }
        if (!(await sessionService.readSettings()).snapshotPerTurn) return
        // Books created before versioning existed get their repository here, on the
        // first agent turn that changes them; nothing else in the profile is touched.
        const turn = typeof payload.turn === 'number' ? payload.turn : 0
        await trySnapshot(join(root, book.id), `第 ${turn} 轮（Agent）`)
      } catch (cause) {
        console.warn('[motai] turn snapshot skipped:', cause instanceof Error ? cause.message : cause)
      }
    })
  }

  /**
   * The book's DSH workspace: one book directory, one workspace, titled like the
   * book (v0.3 §4 D1). `registry.create` reuses the registration for the same
   * canonical path, so this is also the repair path for a workspace that owns the
   * book directory but still carries an automatic title — the directory itself is
   * `b_<id>`, a name no reader should ever see in the sidebar.
   * @returns the workspace, or `undefined` in a profile that mounts no workspace UI.
   */
  const bookWorkspace = async (
    bookId: string,
  ): Promise<{ workspace: WorkspaceLike; created: boolean } | undefined> => {
    const registry = serviceOf<WorkspaceRegistryLike>('workspaceRegistry')
    if (!registry) return undefined
    const meta = await service.readBook(bookId)
    const dir = join(library, bookId)
    const existing = await registry.resolveByPath(dir)
    if (!existing) return { workspace: await registry.create(dir, meta.title), created: true }
    // Only an automatic title is replaced (absent, or the directory's own name): a
    // workspace the reader renamed in the sidebar keeps the name they gave it.
    const automatic = !existing.title || existing.title === basename(dir)
    if (automatic && existing.title !== meta.title && typeof existing.setTitle === 'function') {
      try {
        await existing.setTitle(meta.title)
      } catch (cause) {
        console.warn(
          `[motai] workspace title not updated for ${bookId}:`,
          cause instanceof Error ? cause.message : cause,
        )
      }
    }
    return { workspace: existing, created: false }
  }

  /**
   * Make an already bound Session a member of the book's workspace.
   *
   * A Session created with only a `cwd` never enters `Workspace.sessionIds`, and
   * that list is the single source the Client labels a conversation from — which
   * is why a book opened from its panel showed "选择工作区" instead of its name.
   * Best-effort: a failed attach costs the chip, never the writing session.
   */
  const attachToWorkspace = async (workspace: WorkspaceLike, sessionId: string): Promise<void> => {
    if (typeof workspace.attachSession !== 'function') return
    try {
      await workspace.attachSession(sessionId)
    } catch (cause) {
      console.warn(
        `[motai] session ${sessionId} not attached to workspace ${workspace.id}:`,
        cause instanceof Error ? cause.message : cause,
      )
    }
  }

  /**
   * The writing session bound to this book.
   *
   * The mapping is the plugin's own bookkeeping (§9.3 `bookSessions`) because a
   * linked bundle cannot use the domain tables; the Session itself stays
   * authoritative. Creation names the *workspace* rather than the directory so the
   * new Session is born a member of the book's workspace.
   *
   * @param bookId - book whose session is wanted.
   * @param workspace - the book's workspace when the caller already resolved it.
   * @returns the session and whether this call created it.
   */
  const ensureSession = async (
    bookId: string,
    workspace?: WorkspaceLike,
    slot: SessionSlot = 'write',
  ): Promise<{ sessionId: string; sessionCreated: boolean }> => {
    const controller = serviceOf<SessionControllerLike>('sessionController')
    if (!controller) {
      throw new MotaiError('unavailable', 'sessionController is unavailable in this profile', 503)
    }
    await service.readBook(bookId)
    const target = workspace ?? (await bookWorkspace(bookId))?.workspace
    const stored = await service.sessionFor(bookId, slot)
    if (stored) {
      if (target) await attachToWorkspace(target, stored)
      await seedBookModel(bookId)
      return { sessionId: stored, sessionCreated: false }
    }
    const created = await controller.create({
      ...(target ? { workspaceId: target.id } : { cwd: join(library, bookId) }),
      agentPreset: WRITER_PRESET,
    })
    // `create` with a Workspace already attaches, but the plugin states the
    // membership itself: the Client's workspace chip reads nothing else, and this
    // bundle must not depend on which Host build it lands in.
    if (target) await attachToWorkspace(target, created.sessionId)
    await service.bindSession(bookId, created.sessionId, slot)
    await seedBookModel(bookId)
    return { sessionId: created.sessionId, sessionCreated: true }
  }

  /**
   * The analysis session: same book, same preset, a separate conversation.
   *
   * Separate so a twenty-chapter pass cannot occupy the writing conversation: the
   * author keeps writing while the book is being read back, and the reading has its
   * own context to spend.
   */
  const ensureAnalysisSession = async (bookId: string): Promise<{ sessionId: string }> => {
    const target = await bookWorkspace(bookId)
    if (!target) {
      throw new MotaiError('unavailable', 'workspaceRegistry is unavailable in this profile', 503)
    }
    const session = await ensureSession(bookId, target.workspace, 'analysis')
    return { sessionId: session.sessionId }
  }

  /** Open (or reuse) the book's writing session; the UI needs both identities. */
  const openWritingSession = async (bookId: string): Promise<OpenSessionResult> => {
    const target = await bookWorkspace(bookId)
    if (!target) {
      throw new MotaiError('unavailable', 'workspaceRegistry is unavailable in this profile', 503)
    }
    const session = await ensureSession(bookId, target.workspace)
    return {
      workspaceId: target.workspace.id,
      workspaceCreated: target.created,
      ...session,
    }
  }

  /** Stable machine code of a Remote failure, without importing the error class. */
  const codeOf = (cause: unknown): string => {
    const code = (cause as { code?: unknown } | undefined)?.code
    return typeof code === 'string' ? code : ''
  }

  const modeOf = (body: Record<string, unknown>): WriteMode => {
    if (body.mode === 'instruct') return 'instruct'
    if (body.mode === 'review') return 'review'
    if (body.mode === 'rewrite') return 'rewrite'
    if (body.mode === 'beats') return 'beats'
    if (body.mode === 'state') return 'state'
    if (body.mode === 'cover') return 'cover'
    return 'continue'
  }

  const MODE_LABEL: Record<WriteMode, string> = {
    continue: '接着往下写这一章',
    instruct: '按作者的要求处理这一章',
    review: '严格审这一章，只给问题清单',
    rewrite: '改写选中的片段',
    beats: '先把这一章的细纲写出来',
    state: '按这一章更新状态文件（事实 / 人物状态 / 伏笔 / 钩子 / 桥段）',
    cover: '给这本书设计一张封面',
  }

  /**
   * The brief for a book cover.
   *
   * Cover mode is the one task that has nothing to do with the manuscript, so it
   * gets its own prompt instead of the writing template: no chapter, no beats, no
   * outline — just the book's identity and a hard contract on what the file may
   * contain. The contract matters because the result is drawn inside an `<img>`
   * on the shelf: no external fonts, no `<image>`, no scripts, and the title has
   * to be real text at a size that survives a 180 px card.
   */
  const buildCoverPrompt = async (bookId: string, instruction?: string): Promise<string> => {
    const meta = await service.readBook(bookId)
    const path = `${COVERS_DIR}/cover.svg`
    const tags = (meta.tags ?? []).join('、')
    const lines = [
      '【封面设计】给这本书画一张竖版封面，存成一个纯 SVG 文件。这一条与正文无关，不要读章节，也不要改任何其它文件。',
      '',
      `书：《${meta.title}》`,
      meta.author.trim() ? `作者：${meta.author.trim()}` : '',
      tags ? `标签：${tags}` : '',
      meta.summary.trim() ? `简介：${meta.summary.trim()}` : '',
      `存到：${path}`,
      instruction?.trim() ? `作者对封面的要求：${instruction.trim()}` : '',
      '',
      '硬性要求（会被程序检查，逐条照做）：',
      `1. 根元素写成 \`<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800" viewBox="0 0 480 640">\`，只画一个文件。`,
      '2. 只允许 rect / circle / ellipse / path / line / polyline / polygon / text / tspan / g / defs / linearGradient / radialGradient / stop。'
        + '不允许 `<image>`、`<foreignObject>`、`<script>`、外部字体（font-family 用 `Songti SC, STSong, serif`）；'
        + '除了根元素必须带的 `xmlns="http://www.w3.org/2000/svg"`，不要再出现任何 http(s) 链接或 `@import`。',
      '3. 四周留 24px 安全边距，任何图形都不要压到画布边缘之外。',
      `4. 书名必须用 \`<text>\` 真实写在封面上，不要转成路径：字号 ≥ 36，最多 3 行，行高 56，`
        + '起点 x=54，最后一行基线不超过 y=560；中文加 `letter-spacing="6"`。',
      meta.author.trim()
        ? `5. 作者名用 16px 小字放在左下（x=56，y≈588，opacity 0.7）。`
        : '5. 没有作者，就不要画作者名。',
      '6. 底色从下面六组里挑一组，不要自创配色：',
      paletteHints(),
      '7. 风格：平面、克制、有留白，像文学书的封面；一个几何主体（圆 / 弧 / 竖条 / 细网格）+ 一处强调色，'
        + '可以加一个 34×34 的方章（accent 色圆角方块 + 一个白色汉字）。不要写实插画，不要重阴影，总元素不超过 40 个。',
      '8. 不要动正文、设定、细纲或任何其它文件；只写这一个 SVG。写完只回一行：`已保存 ' + path + '`。',
    ]
    return lines.filter((line) => line !== '').join('\n')
  }

  /**
   * The brief for a book that the author created with the opening wizard.
   *
   * The wizard's answers already sit in `.motai/guide.json`, so the prompt names the
   * file instead of repeating it: one source for the brief, and a skill that can be
   * re-run by hand if the first session was interrupted. The skill carries the
   * document-by-document recipe; this prompt only says "do it once, do not write prose".
   */
  const buildGuidePrompt = async (bookId: string): Promise<string> => {
    const brief = await service.readGuide(bookId)
    if (brief === null) throw invalid('this book has no opening guide')
    const meta = await service.readBook(bookId)
    const skipLabels: Record<string, string> = {
      position: '定位',
      story: '故事与主角',
      world: '世界观',
      outline: '大纲',
    }
    const skipped = brief.guide.skipped
      .map((id) => skipLabels[id] ?? id)
      .filter((label) => label.length > 0)
    return [
      '【开书引导】这本书刚建好，作者选了引导创建。先加载技能 motai-start（用 skill 工具），再按它把骨架搭好。',
      '',
      `书：《${meta.title}》 · 写作语言：${brief.locale === 'en' ? '英文' : '中文'}`,
      '过程说明和最后的汇报都用这本书的语言（中文书写中文，英文书写英文）；不要先写一句英文旁白，直接调用工具。',
      '作者的完整选择在 .motai/guide.json（用 read 读取）；再读 README.md 与要改的骨架文档。',
      '按技能里的顺序写：定位与总纲 → 世界观三层规则 → 主角卡与人物索引 → 文风与温度 → 情节线状态 → 第一章细纲 → 初始状态。',
      '作者没填的项按类型给建议并标「（建议，可改）」；拿不准的写「（待定）」，不要编。主角姓名与类型都缺时只问一次，问完继续。',
      skipped.length > 0
        ? `作者交给 Agent 的部分：${skipped.join('、')}。按技能给一次建议并标「（建议，可改）」，不要为了填空反复追问；同人原著这类无法推断的信息按技能问一次。`
        : '',
      '这次不写 chapters/ 正文，不改 book.json，不问已经给出的信息。写完用一段话汇报：写了哪些文件、下一步三条建议。',
    ].join('\n')
  }

  /** Assemble the instruction the writing agent receives (§12.4 budgets, trimmed for M2). */
  const buildWritePrompt = async (input: {
    bookId: string
    chapterId?: string
    mode: WriteMode
    instruction?: string
    selection?: string
    quotes?: WriteQuote[]
  }): Promise<string> => {
    if (input.mode === 'cover') return buildCoverPrompt(input.bookId, input.instruction)
    const [meta, tree] = await Promise.all([
      service.readBook(input.bookId),
      service.readTree(input.bookId),
    ])
    const chapters = tree.volumes.flatMap((volume) => volume.chapters)
    const current = input.chapterId
      ? chapters.find((chapter) => chapter.id === input.chapterId)
      : undefined
    const index = current ? chapters.indexOf(current) : chapters.length - 1
    const recent = chapters
      .slice(Math.max(0, index - 2), Math.max(1, index))
      .map((chapter) => `- ${chapter.id}（${chapter.title}，${chapter.words} 字）`)
    const settings = await service.readSettings()
    const layout = bookLayout(meta)
    const layered = layout === LAYOUT_V2
    const readContext = async (name: string): Promise<string> =>
      ((await service.readContextDoc(input.bookId, name))?.content ?? '').trim()
    const trimTail = (text: string | null, maxChars: number): string => {
      if (!text) return ''
      const body = text.trim()
      return body.length > maxChars ? `…${body.slice(-maxChars)}` : body
    }
    const trimHead = (text: string, maxChars: number): string =>
      text.length > maxChars ? `${text.slice(0, maxChars)}…` : text
    const outlineText = await readContext('outline')
    const beats = current ? await service.readBeats(input.bookId, current.id) : null

    // A layered book is navigated, not dumped: README says what each of the six
    // layers is for, the live state travels with every prompt because it changes
    // every chapter, and the truth layer is read on demand through motai_context.
    const layeredLines: string[] = []
    if (layered) {
      const layerTable = describeLayers(await service.bookLayers(input.bookId))
      const [readme, rules, style, castIndex, facts, castState, foreshadow, hooks, tropes] =
        await Promise.all([
          readContext('README.md'),
          readContext('world.rules'),
          // The style sheet is short and constrains the sentence itself; carrying it
          // beats hoping the session remembers to open `world/style.md` during its
          // self-check.
          readContext('style'),
          readContext('cast.index'),
          readContext('state.facts'),
          readContext('state.cast'),
          readContext('state.foreshadowing'),
          readContext('state.hooks'),
          readContext('state.tropes'),
        ])
      layeredLines.push(
        readme.length > 0
          ? `这本书的工程导航（各层怎么分工、先读哪些、每章要更新哪些）：\n${trimHead(readme, 1600)}`
          : '',
        layerTable,
        rules.length > 0 ? `世界观规则（不能违反，前 2000 字）：\n${trimHead(rules, 2000)}` : '',
        style.length > 0
          ? `文风纪律（硬约束，写前对一遍，前 1200 字）：\n${trimHead(style, 1200)}`
          : '',
        castIndex.length > 0 ? `人物索引：\n${trimHead(castIndex, 1200)}` : '',
        facts.length > 0 ? `已确立事实（锁死，改要写“改于 ch-00xx”）：\n${trimTail(facts, 1500)}` : '',
        castState.length > 0 ? `人物当前状态：\n${trimTail(castState, 1200)}` : '',
        foreshadow.length > 0 ? `未结算伏笔：\n${trimTail(foreshadow, 900)}` : '',
        hooks.length > 0 ? `未接住的钩子：\n${trimTail(hooks, 700)}` : '',
        tropes.length > 0 ? `桥段记录（避免重复用同一条）：\n${trimTail(tropes, 700)}` : '',
        '真相层在 world/（时间线、线索账本、单元 A/B 面）：写到某个单元时再用 motai_context read 那个 arc，不要一次全读。',
        '标了「自定义层」的目录是作者自己的分类（考据、术语、场次表等）：它们不在识别范围，也不进每章上下文；'
          + '要用里面的资料就用 motai_context read 对应文件，不要往不存在的目录里写。',
      )
    }
    const lore = layered
      ? ''
      : await service.loreIndex(input.bookId, settings.contextBudgetBytes)
    const progress = layered ? null : await service.readDoc(input.bookId, 'progress')
    // Quotes are validated against this book and cut to budget here, not at the
    // route: only the tree knows which chapters exist, and only the prompt knows
    // how much room the rest of it takes.
    const quoteLines: string[] = []
    if (input.quotes !== undefined && input.quotes.length > 0) {
      let used = 0
      let cut = false
      for (const quote of input.quotes.slice(0, QUOTE_MAX_COUNT)) {
        const chapter = chapters.find((item) => item.id === quote.chapterId)
        if (!chapter) continue
        const text = quote.text.trim()
        const room = QUOTE_BUDGET_CHARS - used
        if (room <= 0) {
          cut = true
          break
        }
        const body = text.length > room ? text.slice(0, room) : text
        if (body.length < text.length) cut = true
        used += body.length
        quoteLines.push(
          `[${quoteLines.length + 1}] ${chapter.title}（${countWords(body)} 字）`,
          '<<<',
          body,
          '>>>',
        )
      }
      if (cut) quoteLines.push('（引用过长，已截断）')
    }
    const lines = [
      `【写作任务】${MODE_LABEL[input.mode]}`,
      '',
      `书：《${meta.title}》`,
      current
        ? `当前章：${current.id}（${current.title}，${current.words} 字，${current.status === 'done' ? '已完成' : '草稿'}）`
        : '当前章：未指定，请先用 motai_structure 的 tree 确认要写哪一章',
      // 「完成」是作者对这一版正文的判断，不是禁止编辑：正文一改它就会退回草稿，
      // 所以这里约定的是"什么时候该动它"，不是"能不能动"。
      current?.status === 'done'
        ? '这一章已标记完成（定稿）：作者没有明确要求就不要改写它的正文；只改他指出来的地方。'
          + '改写之后它会自动退回草稿，不需要你另外标记。'
        : '',
      recent.length > 0 ? `前文章节：\n${recent.join('\n')}` : '',
      input.instruction?.trim() ? `作者要求：${input.instruction.trim()}` : '',
      input.selection?.trim()
        ? `选中片段（属于当前章）：\n<<<\n${input.selection.trim()}\n>>>`
        : '',
      quoteLines.length > 0
        ? ['作者引用的片段（只作参照，不要改写它们；要改哪段由作者另行指示）：', ...quoteLines].join('\n')
        : '',
      outlineText.length > 0 ? `大纲（前 4000 字）：\n${trimHead(outlineText, 4000)}` : '',
      beats?.exists
        ? `本章细纲（${beats.path}，先按它写）：\n${beats.content.trim().slice(0, 4000)}`
        : beats
          ? `本章细纲：还没有，需要时写到 ${beats.path}（5–8 个 beat，一个 beat 一行）`
          : '',
      ...layeredLines.filter((line) => line.length > 0),
      progress?.content.trim() ? `最近进度：\n${trimTail(progress.content, 1200)}` : '',
      lore.trim().length > 0 ? `资料索引（按分组，显示级别决定详细度；需要细节请 motai_lore read）：\n${lore}` : '',
      '',
      input.mode === 'continue' || input.mode === 'instruct'
        ? '整章重写或大段改动时：先加载技能 motai-proposal，再调 propose_action（action 为 motai/write-proposal，details.proposed 放整章新正文），然后停手等作者点「应用」；小修小补直接用文件工具改。'
        : '',
      input.mode === 'rewrite'
        ? [
            '这次只改写选中的片段，**不要动任何文件**（作者会在正文上方看到「改写前 / 改写后」，自己决定采纳还是放弃）。',
            `把改写结果用两行标记包起来原样输出：先单独一行 ${REWRITE_OPEN}，接着写改写后的文字（保留原有分段），最后单独一行 ${REWRITE_CLOSE}。`,
            '标记之外最多一句话说明改了什么；不要输出整章，也不要解释写作思路。',
          ].join('\n')
        : '',
      input.mode === 'beats'
        ? `只做细纲：把 5–8 个 beat 写进 ${beats?.path ?? (layered ? 'plot/beats/<卷>/<章文件名>.md' : 'setting/beats/<卷>/<章文件名>.md')}（每行 \`- beat：目标 / 冲突 / 转折 / 结尾钩子\`），不要动正文，写完停手等作者确认。`
        : input.mode === 'rewrite'
          ? '只交这一个片段：不写文件、不追加进度、不改角色状态。'
          : input.mode === 'review'
            // 审稿是「先听意见」：这一条要是顺手改了稿，作者就失去了自己判断的机会。
            ? '这次只交清单：不写文件、不追加进度、不改角色状态。作者看完再决定改哪几处。'
            : '按 motai-workflow 的步骤做：先用 motai_context 读需要的大纲/进度/角色状态，正文用文件工具直接改当前章的 .md，',
      input.mode === 'state'
        ? '这次只整理状态、不改正文：按当前章核对 state/ 下的五份文件（facts / cast-state / foreshadowing / hooks / tropes），' +
          '缺的用 motai_context append 补上，写错的直接改文件；拿不准的标 TODO，不要编一条事实。'
        : '',
      input.mode === 'beats' || input.mode === 'rewrite' || input.mode === 'review'
        ? ''
        : layered
          ? '本章落定后用 motai_context append 更新：state.facts（新事实带 [ch-序号] 锚点）、state.cast（只改变了的行）、' +
            'state.foreshadowing 或 state.hooks（新埋的伏笔 / 钩子，或标记结算）、state.tropes（这一章用了哪条桥段）；只动当前章。'
          : '改完用 motai_context append 往 progress 追加一行进展（人物有变化时也追加 characterStates）；只动当前章。',
    ]
    return lines.filter((line) => line !== '').join('\n')
  }

  /**
   * Send one prompt to a book's session for a role.
   *
   * Shared by the writing actions and document generation: both need the same
   * "settle the model, queue it, and reopen a session the Host has archived" dance.
   */
  const sendToSession = async (input: {
    bookId: string
    slot: SessionSlot
    content: string
    /** Reuse the draft id as the request id, so its receipt can be looked up later. */
    requestId?: string
    sessionId?: string
    label: string
  }): Promise<{ sessionId: string; requestId: string }> => {
    const controller = serviceOf<SessionControllerLike>('sessionController')
    if (!controller) {
      throw new MotaiError('unavailable', 'sessionController is unavailable in this profile', 503)
    }
    const explicit = input.sessionId?.trim()
    let sessionId = explicit ?? (await ensureSession(input.bookId, undefined, input.slot)).sessionId
    const requestId =
      input.requestId ?? `motai-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
    const send = async (target: string): Promise<void> => {
      // The model is part of the request, so it is settled right before it is sent:
      // a retry after `session/not-found` gets a fresh Session and needs it again.
      try {
        await assertSessionModel(input.bookId, target)
      } catch (cause) {
        console.warn(
          '[motai] model not applied to the writing session:',
          cause instanceof Error ? cause.message : cause,
        )
      }
      await controller.prompt(
        {
          requestId,
          sessionId: target,
          mode: 'queue',
          content: [{ type: 'text', text: input.content }],
        },
        AbortSignal.timeout(15_000),
      )
    }
    try {
      await send(sessionId)
    } catch (cause) {
      if (codeOf(cause) !== 'session/not-found') {
        const reason = cause instanceof Error ? cause.message : String(cause)
        throw new MotaiError('unavailable', `${input.label} session refused the request: ${reason}`, 503)
      }
      // The bound Session was archived or deleted: forget it and open a fresh one.
      await service.clearSession(input.bookId, input.slot)
      sessionId = (await ensureSession(input.bookId, undefined, input.slot)).sessionId
      await send(sessionId)
    }
    return { sessionId, requestId }
  }

  const promptWriter = async (
    input: {
      bookId: string
      chapterId?: string
      mode: WriteMode
      instruction?: string
      selection?: string
      quotes?: WriteQuote[]
      sessionId?: string
    },
  ): Promise<WriteRequestResult> => {
    const content = await buildWritePrompt(input)
    const sent = await sendToSession({
      bookId: input.bookId,
      slot: 'write',
      content,
      label: 'writing',
      ...(input.sessionId === undefined ? {} : { sessionId: input.sessionId }),
    })
    return { sessionId: sent.sessionId, requestId: sent.requestId, mode: input.mode }
  }

  /**
   * The instruction for a document draft.
   *
   * Five sections, in this order: what to write, the author's requirement, the material
   * it may consult, the output discipline, and where to leave the draft. The draft path
   * is absolute on purpose — the session's cwd is the book, but an absolute path cannot
   * be misread.
   */
  const buildDocPrompt = async (input: {
    bookId: string
    requestId: string
    path: string
    action: DocGenAction
    instruction: string
  }): Promise<string> => {
    const [meta, layers, current, readme, outline, cast, facts] = await Promise.all([
      service.readBook(input.bookId),
      service.bookLayers(input.bookId),
      service.readBookDoc(input.bookId, { path: input.path }),
      service.readContextDoc(input.bookId, 'README.md'),
      service.readContextDoc(input.bookId, 'plot.outline'),
      service.readContextDoc(input.bookId, 'cast.index'),
      service.readContextDoc(input.bookId, 'state.facts'),
    ])
    if (current === null) throw notFound(`document not found: ${input.path}`)
    const layerId = input.path.split('/')[0] ?? ''
    const layer = layers.find((entry) => entry.id === layerId)
    return buildDocPromptText({
      bookTitle: meta.title,
      path: input.path,
      layerId,
      layerTitle: layer?.title ?? null,
      layerHint: layer?.hint ?? '',
      action: input.action,
      instruction: input.instruction,
      current: current.content,
      readme: readme?.content ?? '',
      outline: outline?.content ?? '',
      cast: cast?.content ?? '',
      facts: facts?.content ?? '',
      draftFile: join(library, input.bookId, draftPath(input.requestId, 'md')),
    })
  }

  /* -------------------------- analysis live progress ------------------------- */

  /**
   * Runs whose Session events this Host folds into live progress, keyed by Session.
   *
   * One book has one analysis Session, but events arrive per Session, so the key is
   * the Session and the run id is checked before answering. Registration happens
   * *before* the prompt goes out (start / continue). A run that began before this
   * Host started has no watch and therefore no live block: the panel then says so
   * instead of attaching mid-way and reporting a 0 it cannot vouch for.
   */
  interface AnalysisWatch {
    bookId: string
    runId: string
    chapters: Array<{ id: string; title: string }>
    state: AnalysisLiveState
  }

  const analysisWatches = new Map<string, AnalysisWatch>()

  const watchAnalysis = async (bookId: string, runId: string, sessionId: string): Promise<void> => {
    const known = analysisWatches.get(sessionId)
    if (known !== undefined && known.runId === runId) return
    const run = await service.analysisRun(bookId, runId)
    if (run === null) return
    // `run.json` freezes ids and hashes, not titles: the tree still owns the name
    // the panel shows while reading.
    const titles = new Map<string, string>()
    const tree = await service.readTree(bookId)
    for (const volume of tree.volumes) {
      for (const chapter of volume.chapters) titles.set(chapter.id, chapter.title)
    }
    analysisWatches.set(sessionId, {
      bookId,
      runId,
      chapters: run.chapters.map((chapter) => ({
        id: chapter.id,
        title: titles.get(chapter.id) ?? chapter.id,
      })),
      state: { ...EMPTY_LIVE },
    })
  }

  /** The pane's live block for one run; null when this Host is not watching it. */
  const liveOf = (sessionId: string, runId: string): AnalysisLive | null => {
    const watch = analysisWatches.get(sessionId)
    if (watch === undefined || watch.runId !== runId) return null
    const state = watch.state
    return {
      updatedAt: state.updatedAt === 0 ? null : new Date(state.updatedAt).toISOString(),
      streamingAt: state.streamingAt === 0 ? null : new Date(state.streamingAt).toISOString(),
      reads: state.reads.length,
      readNow: state.readNow,
      cards: state.cards.length,
      staged: state.staged.length,
      writingNow: state.writingNow,
      line: state.line,
      report: state.report,
    }
  }

  /**
   * Two feeds: committed Session events say what happened; the process-local
   * assistant stream says the model is still generating — the difference between
   * "writing cards" and "stuck", which a card count cannot tell apart.
   */
  const bindAnalysisLive = (): void => {
    if (typeof ctx.on !== 'function') return
    ctx.on('session/event', (session, event) => {
      const sessionId = typeof session?.id === 'string' ? session.id : ''
      if (sessionId.length === 0) return
      // Every Session is watched for questions; only analysis runs get progress.
      trackPendingCall(sessionId, event)
      const watch = analysisWatches.get(sessionId)
      if (watch === undefined) return
      watch.state = applyAnalysisEvent(watch.state, event, {
        runId: watch.runId,
        chapters: watch.chapters,
      })
    })
    ctx.on('agent/assistant-stream', (payload) => {
      const sessionId = typeof payload?.agent?.id === 'string' ? payload.agent.id : ''
      const watch = analysisWatches.get(sessionId)
      if (watch === undefined) return
      const type = payload?.frame?.type
      if (type === 'start' || type === 'chunk') watch.state.streamingAt = Date.now()
    })
  }

  /* --------------------------- session pending input ------------------------- */

  /**
   * Questions a Session is blocked on, keyed by tool-call id.
   *
   * Fed by `session/event`: an `ask_user_question` call carries the wording and the
   * options, and its tool result closes the entry. Memory only — if this Host
   * restarts while a Session waits, the panel still learns "input required" from
   * `/session/state`, it just has no wording to show and offers the jump instead.
   */
  interface PendingCall {
    sessionId: string
    callId: string
    questions: PendingQuestion[]
    askedAt: number
  }

  const pendingCalls = new Map<string, PendingCall>()

  /** Tool arguments arrive as a JSON string; a malformed one names no question. */
  function toolArguments(raw: unknown): Record<string, unknown> {
    if (typeof raw !== 'string' || raw.length === 0) return {}
    try {
      const parsed: unknown = JSON.parse(raw)
      return parsed !== null && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {}
    } catch {
      return {}
    }
  }

  /** Keep only the fields the card renders; anything else in the call is dropped. */
  function questionListOf(args: Record<string, unknown>): PendingQuestion[] {
    if (!Array.isArray(args.questions)) return []
    const questions: PendingQuestion[] = []
    for (const entry of args.questions) {
      if (entry === null || typeof entry !== 'object') continue
      const record = entry as Record<string, unknown>
      const id = typeof record.id === 'string' ? record.id : ''
      const question = typeof record.question === 'string' ? record.question : ''
      if (id.length === 0 || question.length === 0) continue
      const options: NonNullable<PendingQuestion['options']> = []
      if (Array.isArray(record.options)) {
        for (const option of record.options) {
          if (option === null || typeof option !== 'object') continue
          const label = (option as { label?: unknown }).label
          const description = (option as { description?: unknown }).description
          if (typeof label !== 'string' || label.length === 0) continue
          options.push({ label, ...(typeof description === 'string' ? { description } : {}) })
        }
      }
      questions.push({
        id,
        question,
        ...(typeof record.detail === 'string' ? { detail: record.detail } : {}),
        ...(typeof record.header === 'string' ? { header: record.header } : {}),
        ...(options.length > 0 ? { options } : {}),
        ...(record.multiSelect === true ? { multiSelect: true } : {}),
      })
    }
    return questions
  }

  function trackPendingCall(sessionId: string, event: AnalysisEventLike): void {
    const data = event.data ?? {}
    if (event.type === 'tool/call') {
      if (data.name !== 'ask_user_question') return
      const callId = typeof data.callId === 'string' ? data.callId : ''
      if (callId.length === 0) return
      const questions = questionListOf(toolArguments(data.arguments))
      if (questions.length === 0) return
      pendingCalls.set(callId, {
        sessionId,
        callId,
        questions,
        askedAt: typeof event.time === 'number' ? event.time : Date.now(),
      })
      return
    }
    if (event.type === 'tool/result') {
      const message = data.message
      const callId =
        message !== null && typeof message === 'object'
          ? (message as { toolCallId?: unknown }).toolCallId
          : undefined
      if (typeof callId === 'string') pendingCalls.delete(callId)
      return
    }
    // The answer arrives as a user message; a turn ending drops whatever is left.
    if (event.type === 'turn/end' || event.type === 'user/message') {
      for (const [key, call] of pendingCalls) {
        if (call.sessionId === sessionId) pendingCalls.delete(key)
      }
    }
  }

  /** The question an event watch knows about, or a bare "input required" from state. */
  const pendingFor = async (sessionId: string): Promise<PendingView | null> => {
    const calls = [...pendingCalls.values()]
      .filter((call) => call.sessionId === sessionId)
      .sort((left, right) => left.askedAt - right.askedAt)
    const call = calls[0]
    if (call !== undefined) {
      return {
        sessionId,
        kind: 'question',
        callId: call.callId,
        questions: call.questions,
        askedAt: new Date(call.askedAt).toISOString(),
      }
    }
    const controller = sessionControllerOf()
    let input: string[] = []
    try {
      const state =
        typeof controller?.state === 'function'
          ? await controller.state({ sessionId }, AbortSignal.timeout(3_000))
          : null
      input = (state?.pendingInput ?? []).filter((item): item is string => typeof item === 'string')
    } catch {
      return null
    }
    if (input.length === 0) return null
    const kind: PendingView['kind'] = input.includes('approval')
      ? 'approval'
      : input.includes('question')
        ? 'question'
        : 'other'
    return { sessionId, kind, callId: null, questions: [], askedAt: null }
  }

  const pendingViewSetOf = async (bookId: string): Promise<PendingViewSet> => {
    const writing = await service.sessionFor(bookId)
    const analysis = await service.analysisSession(bookId)
    const [writingView, analysisView] = await Promise.all([
      writing === null ? null : pendingFor(writing),
      analysis === null ? null : pendingFor(analysis),
    ])
    return { writing: writingView, analysis: analysisView }
  }

  /** Validate the batch: one item per question, each with a selection or a sentence. */
  function answerListOf(raw: unknown): PendingAnswerItem[] {
    if (!Array.isArray(raw) || raw.length === 0) throw invalid('answers must be a non-empty array')
    const answers: PendingAnswerItem[] = []
    for (const entry of raw) {
      if (entry === null || typeof entry !== 'object') throw invalid('each answer must be an object')
      const record = entry as Record<string, unknown>
      const id = typeof record.id === 'string' ? record.id : ''
      if (id.length === 0) throw invalid('each answer needs an id')
      const selected = Array.isArray(record.selected)
        ? record.selected.filter((item): item is string => typeof item === 'string')
        : []
      const custom =
        typeof record.custom === 'string' && record.custom.trim().length > 0
          ? record.custom.trim()
          : undefined
      if (selected.length === 0 && custom === undefined) throw invalid(`answer ${id} is empty`)
      answers.push({ id, selected, ...(custom === undefined ? {} : { custom }) })
    }
    return answers
  }

  const answerPending = async (
    body: Record<string, unknown>,
  ): Promise<{ accepted: boolean; queued: boolean }> => {
    const bookId = requiredString(body, 'bookId', 80)
    const sessionId = requiredString(body, 'sessionId', 160)
    const callId = requiredString(body, 'callId', 160)
    const answers = answerListOf(body.answers)
    const writing = await service.sessionFor(bookId)
    const analysis = await service.analysisSession(bookId)
    if (sessionId !== writing && sessionId !== analysis) {
      throw invalid('session does not belong to this book')
    }
    const controller = sessionControllerOf()
    if (typeof controller?.resolveAgent !== 'function') {
      throw new MotaiError('unavailable', 'sessionController cannot resolve the session', 503)
    }
    const questions = serviceOf<UserQuestionsLike>('userQuestions')
    if (questions?.answer === undefined) {
      throw new MotaiError('unavailable', 'userQuestions is unavailable in this profile', 503)
    }
    const resolved = await controller.resolveAgent(sessionId)
    const agent = (resolved as { agent?: { id?: unknown } }).agent
    if (agent === undefined || typeof agent.id !== 'string') throw notFound('session is not live')
    try {
      // DSH checks the live Agent by identity (`agents.get(id) === agent`), not
      // just by id. Passing `{ id }` here makes every answer look like it came
      // from a dead caller: "human interaction requires the exact live calling
      // agent". Keep the resolved instance intact.
      const accepted = await questions.answer(agent as { id: string }, callId, { answers })
      pendingCalls.delete(callId)
      return { accepted: true, queued: accepted === false }
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause)
      // DSH already has a reply on its way: from the author's side, it was answered.
      if (message.includes('REPLY_QUEUED')) {
        pendingCalls.delete(callId)
        return { accepted: true, queued: true }
      }
      // Keep the call tracked: the card stays, so the answer can be retried.
      throw conflict(message)
    }
  }

  /* ------------------------------ analysis pass ----------------------------- */

  /** Display names for the five layers, used in prompts and commit subjects. */
  const ANALYSIS_LAYER_LABEL: Record<AnalysisLayer, string> = {
    world: '设定',
    cast: '人物',
    plot: '情节',
    beats: '细纲',
    state: '状态',
  }

  /** `ch-0001–ch-0020`, the shortest honest description of a batch. */
  const chapterRangeLabel = (run: { chapters: Array<{ id: string }> }): string => {
    const number = (id: string): string => /ch-(\d{3,})/i.exec(id)?.[1] ?? ''
    const from = number(run.chapters[0]?.id ?? '')
    const to = number(run.chapters.at(-1)?.id ?? '')
    if (from.length === 0 || to.length === 0) return `${run.chapters.length} 章`
    return `ch-${from}–ch-${to}`
  }

  /**
   * The brief for one analysis run.
   *
   * Deliberately small: what each layer produces, the extract card format and the
   * auto-region contract live in the `motai-analyze` skill, so they can be revised
   * without touching the Host. The prompt only says which layer, which chapters,
   * where the snapshots and the staging area are, and where to stop.
   */
  const buildAnalysisPrompt = async (
    bookId: string,
    runId: string,
    extract: readonly string[],
    reuse: readonly string[],
  ): Promise<string> => {
    const run = await service.analysisRun(bookId, runId)
    if (!run) throw new MotaiError('not_found', `analysis run not found: ${runId}`, 404)
    const base = `${ANALYSIS_DIR}/runs/${run.runId}`
    const label = ANALYSIS_LAYER_LABEL[run.layer]
    const lines = [
      `【识别任务】层=${label}（${run.layer}）· ${run.chapters.length} 章（${chapterRangeLabel(run)}）· 深度=${run.depth === 'deep' ? '精读' : '标准'}`,
      `章节快照（只读）：${base}/chapters/；逐章清单与字数：${base}/pending.txt`,
      extract.length > 0
        ? `需要新抽底稿的 ${extract.length} 章：${extract.map((id) => basename(id)).join('、')}`
        : '这一批的底稿都已在库里：直接装配，不要重读正文。',
      reuse.length > 0
        ? `直接复用已有底稿的 ${reuse.length} 章：${reuse.map((id) => basename(id)).join('、')}（在 ${ANALYSIS_DIR}/extract/ 下）`
        : '',
      `步骤：① 加载技能 motai-analyze；② 逐章读快照，底稿写到 ${ANALYSIS_DIR}/extract/<章 id 去掉 chapters/ 前缀>.md` +
        `（如 chapters/vol-01/ch-0007-x.md → ${ANALYSIS_DIR}/extract/vol-01/ch-0007-x.md；` +
        `${ANALYSIS_DIR}/extract/chapters/ 下已有的旧卡直接复用）；` +
        `③ 把${label}层暂存文档写到 ${base}/files/<书内路径>（只写自动区，区外一字不动）；④ 最后写 ${base}/report.md。`,
      run.layer === 'beats'
        ? `这一层是细纲：不用底稿，读每一章快照，把 5–8 个 beat 写进 ${base}/files/plot/beats/<卷>/<章>.md。`
        : '',
      run.depth === 'deep'
        ? '精读档：每 4 章派一个子代理抽底稿（回传同一格式），你只负责合并与装配。'
        : '',
      '不要改 chapters/ 下的书稿，不要改任何层文档本体，不要建 world/arcs，不要 git 提交；只有作者点「应用」才会落盘。',
    ]
    return lines.filter((line) => line.length > 0).join('\n')
  }

  /**
   * Start one batch: freeze the chapters, wake the analysis Session, hand it the brief.
   *
   * The run directory is written before the prompt goes out, so a refused request
   * leaves nothing pretending to be running: the run is discarded and the error
   * surfaces in the dialog.
   */
  /** Hand one prepared run to its Session; the run is already on disk. */
  const sendAnalysisPrompt = async (
    bookId: string,
    sessionId: string,
    run: { runId: string },
    extract: readonly string[],
    reuse: readonly string[],
  ): Promise<void> => {
    const controller = sessionControllerOf()
    if (!controller) {
      throw new MotaiError('unavailable', 'sessionController is unavailable in this profile', 503)
    }
    const content = await buildAnalysisPrompt(bookId, run.runId, extract, reuse)
    try {
      await assertSessionModel(bookId, sessionId)
    } catch (cause) {
      console.warn(
        '[motai] model not applied to the analysis session:',
        cause instanceof Error ? cause.message : cause,
      )
    }
    try {
      await controller.prompt(
        {
          requestId: `motai-analysis-${run.runId}-${Math.random().toString(36).slice(2, 8)}`,
          sessionId,
          mode: 'queue',
          content: [{ type: 'text', text: content }],
        },
        AbortSignal.timeout(15_000),
      )
    } catch (cause) {
      const reason = cause instanceof Error ? cause.message : String(cause)
      throw new MotaiError('unavailable', `analysis session refused the request: ${reason}`, 503)
    }
  }

  const startAnalysisRun = async (
    body: Record<string, unknown>,
  ): Promise<{ runId: string; sessionId: string }> => {
    const bookId = requiredString(body, 'bookId', 80)
    const layer = requiredString(body, 'layer', 20)
    if (!isAnalysisLayer(layer)) throw invalid(`unknown analysis layer: ${layer}`)
    const volume = optionalString(body, 'volume', 40) ?? null
    const depth = body.depth === 'deep' ? 'deep' : 'standard'
    const overwriteBeats = body.overwriteBeats === true

    if (!sessionControllerOf()) {
      throw new MotaiError('unavailable', 'sessionController is unavailable in this profile', 503)
    }
    const session = await ensureAnalysisSession(bookId)
    const { run, extract, reuse } = await service.startAnalysis(bookId, {
      bookId,
      layer,
      volume,
      depth,
      overwriteBeats,
      sessionId: session.sessionId,
    })
    // Watch before the prompt: the first `read` can land before the first status poll.
    await watchAnalysis(bookId, run.runId, session.sessionId)
    try {
      await sendAnalysisPrompt(bookId, session.sessionId, run, extract, reuse)
    } catch (cause) {
      // Nothing was read yet: drop the run so the panel does not show a live
      // progress bar for a request that never reached the Session.
      analysisWatches.delete(session.sessionId)
      await service.discardAnalysis(bookId, run.runId).catch(() => undefined)
      throw cause
    }
    return { runId: run.runId, sessionId: session.sessionId }
  }

  /**
   * Re-hand an interrupted run to the Session.
   *
   * Same run directory, same frozen chapters; the cards written before the turn
   * died are reused, so this is a resume rather than a restart.
   */
  const continueAnalysisRun = async (
    body: Record<string, unknown>,
  ): Promise<{ runId: string; sessionId: string }> => {
    const bookId = requiredString(body, 'bookId', 80)
    const runId = requiredString(body, 'runId', 60)
    if (!sessionControllerOf()) {
      throw new MotaiError('unavailable', 'sessionController is unavailable in this profile', 503)
    }
    const session = await ensureAnalysisSession(bookId)
    const { run, extract, reuse } = await service.resumeAnalysis(
      bookId,
      runId,
      session.sessionId,
    )
    await watchAnalysis(bookId, run.runId, session.sessionId)
    await sendAnalysisPrompt(bookId, session.sessionId, run, extract, reuse)
    return { runId: run.runId, sessionId: session.sessionId }
  }

  /** Flatten one message's text blocks (structural: the Host types are not importable here). */
  const textOfMessage = (message: SessionMessageLike): string => {
    const content = message.content
    if (typeof content === 'string') return content
    if (!Array.isArray(content)) return ''
    let text = ''
    for (const part of content) {
      if (part === null || typeof part !== 'object') continue
      const block = part as { type?: unknown; text?: unknown }
      if (block.type === 'text' && typeof block.text === 'string') text += block.text
    }
    return text
  }

  /**
   * Last assistant answer of a session, for the panel's in-place receipt.
   *
   * A review produces no file change, so the panel cannot notice it the way it
   * notices a rewritten chapter; this gives it something to show without sending
   * the user to the conversation.
   */
  const lastAnswer = (sessionId: string): { text: string; truncated: boolean } => {
    const sessions = serviceOf<SessionsLike>('sessions')
    const session = sessions?.get?.(sessionId)
    const messages = typeof session?.deriveMessages === 'function' ? session.deriveMessages() : []
    for (let index = messages.length - 1; index >= 0; index -= 1) {
      const message = messages[index]
      if (message?.role !== 'assistant') continue
      const text = textOfMessage(message).trim()
      if (text.length === 0) continue
      const bytes = new TextEncoder().encode(text)
      if (bytes.length <= RECEIPT_MAX_BYTES) return { text, truncated: false }
      // Keep the opening, which carries the verdict; the tail stays in the session.
      return { text: new TextDecoder().decode(bytes.slice(0, RECEIPT_MAX_BYTES)), truncated: true }
    }
    return { text: '', truncated: false }
  }

  /** The `requestId` a user message carries (the id the panel sent with the prompt). */
  const rpcIdOf = (message: SessionMessageLike): string => {
    const source = (message as { source?: { rpcId?: unknown } }).source
    return typeof source?.rpcId === 'string' ? source.rpcId : ''
  }

  /**
   * What the session answered *to one request*.
   *
   * The session is shared by every action the panel offers, and they queue: with
   * only "the last answer" to go on, a fresh request inherits the previous one's
   * reply — the panel showed a rewrite fragment under「审稿」for exactly this
   * reason. So the answer is looked up by request id: find the user message the
   * prompt became, then read the assistant messages until the next request starts.
   */
  const answerOf = (
    sessionId: string,
    requestId: string,
  ): { accepted: boolean; text: string; truncated: boolean } => {
    const sessions = serviceOf<SessionsLike>('sessions')
    const session = sessions?.get?.(sessionId)
    const messages = typeof session?.deriveMessages === 'function' ? session.deriveMessages() : []
    let at = -1
    for (let index = messages.length - 1; index >= 0; index -= 1) {
      if (messages[index]?.role === 'user' && rpcIdOf(messages[index]!) === requestId) {
        at = index
        break
      }
    }
    if (at < 0) return { accepted: false, text: '', truncated: false }
    let text = ''
    for (let index = at + 1; index < messages.length; index += 1) {
      const message = messages[index]!
      // The next request's turn begins here: everything after it belongs to it.
      if (message.role === 'user' && rpcIdOf(message).length > 0) break
      if (message.role !== 'assistant') continue
      const body = textOfMessage(message).trim()
      // A turn streams several assistant messages; the last one is the answer.
      if (body.length > 0) text = body
    }
    const bytes = new TextEncoder().encode(text)
    if (bytes.length <= RECEIPT_MAX_BYTES) return { accepted: true, text, truncated: false }
    return {
      accepted: true,
      text: new TextDecoder().decode(bytes.slice(0, RECEIPT_MAX_BYTES)),
      truncated: true,
    }
  }

  /** Passive state of a book's writing session; no live session reads as idle. */
  const sessionStateOf = async (bookId: string): Promise<SessionStateView> => {
    const sessionId = await service.sessionFor(bookId)
    if (!sessionId) return { sessionId: null, running: false, queue: [], pendingInput: [] }
    const controller = serviceOf<SessionControllerLike>('sessionController')
    if (typeof controller?.state !== 'function') {
      return { sessionId, running: false, queue: [], pendingInput: [] }
    }
    try {
      const state = await controller.state({ sessionId }, AbortSignal.timeout(5_000))
      return {
        sessionId,
        running: state.running === true,
        queue: (state.queue ?? []).map((item) => ({
          requestId: typeof item.rpcId === 'string' ? item.rpcId : null,
          placement: typeof item.placement === 'string' ? item.placement : 'queued',
        })),
        pendingInput: (state.pendingInput ?? []).filter((item) => typeof item === 'string'),
      }
    } catch {
      // A session that is not live has no readable queue; that is not an error.
      return { sessionId, running: false, queue: [], pendingInput: [] }
    }
  }

  /* ---------------------------- library switching --------------------------- */

  const pathInside = (child: string, parent: string): boolean => {
    const left = child.replace(/[\\/]+$/, '')
    const right = parent.replace(/[\\/]+$/, '')
    return left !== right && left.startsWith(`${right}${sep}`)
  }

  /**
   * `realpath` of the deepest existing ancestor plus the missing tail.
   *
   * A target that does not exist yet (the "create this folder" case) still has to
   * compare correctly against the current root on macOS, where `/var` is a symlink
   * to `/private/var`: resolving only the existing side would miss an inside-root
   * path and let the user pick a library inside the library.
   */
  const realOrResolved = async (value: string): Promise<string> => {
    const missing: string[] = []
    let current = resolve(value)
    for (;;) {
      try {
        const real = await realpath(current)
        return missing.length === 0 ? real : join(real, ...missing.reverse())
      } catch {
        const parent = dirname(current)
        if (parent === current) return resolve(value)
        missing.push(basename(current))
        current = parent
      }
    }
  }

  const countBooks = async (root: string): Promise<number> => {
    const entries = await nodeBookRepo.listDir(root).catch(() => null)
    if (!entries) return 0
    let count = 0
    for (const entry of entries) {
      if (entry.type !== 'directory' || entry.name.startsWith('.')) continue
      const raw = await nodeBookRepo.readText(join(root, entry.name, 'book.json')).catch(() => null)
      if (!raw) continue
      try {
        const meta = JSON.parse(raw) as { id?: unknown }
        if (meta.id === entry.name) count += 1
      } catch {
        // A broken book.json is not counted; the shelf reports it separately.
      }
    }
    return count
  }

  const canWrite = async (path: string): Promise<boolean> => {
    const probe = join(path, `.motai-write-test-${process.pid.toString(36)}-${Date.now().toString(36)}`)
    try {
      await nodeBookRepo.writeText(probe, 'ok')
      await nodeBookRepo.remove(probe)
      return true
    } catch {
      return false
    }
  }

  /** Validate a candidate root without creating or moving anything. */
  const checkLibrary = async (raw: string): Promise<LibraryCheck> => {
    const resolved = resolveLibraryRoot()
    const { path, absolute } = libraryPath(raw)
    const realTarget = await realOrResolved(path)
    const realCurrent = await realOrResolved(library)
    const home = homedir()
    const configDir = dirname(configFilePath())
    const dshHome = process.env.DSH_HOME?.trim() ? resolve(process.env.DSH_HOME.trim()) : ''
    const volumeRoot = dirname(path) === path
    const unsafe =
      !absolute ||
      volumeRoot ||
      path === resolve(home) ||
      path === configDir ||
      (dshHome.length > 0 && path === dshHome)
    const sameRoot = realTarget === realCurrent
    const insideCurrent = pathInside(realTarget, realCurrent)
    const containsCurrent = pathInside(realCurrent, realTarget)
    // Read-only stat is fine anywhere; listing and the write probe are not. Doing
    // either inside a rejected path (home, `$DSH_HOME`) would be a side effect of a
    // check that can never succeed, so those fields stay at their "no" values.
    const inspect = absolute && !unsafe
    const info = await nodeBookRepo.stat(path).catch(() => null)
    const exists = info !== null
    const isDirectory = info?.type === 'directory'
    let entryCount = 0
    let isEmpty = false
    let isLibrary = false
    let bookCount = 0
    if (isDirectory && inspect) {
      const entries = await nodeBookRepo.listDir(path).catch(() => [])
      entryCount = entries.length
      isEmpty = entryCount === 0
      bookCount = await countBooks(path)
      const privateDir = await nodeBookRepo.stat(join(path, '.motai')).catch(() => null)
      isLibrary = privateDir?.type === 'directory' || bookCount > 0
    }
    const parentInfo = await nodeBookRepo.stat(dirname(path)).catch(() => null)
    const parentExists = parentInfo?.type === 'directory'
    const writable = !inspect
      ? false
      : isDirectory
        ? await canWrite(path)
        : parentExists
          ? await canWrite(dirname(path))
          : false
    const needsConfirm = exists && isDirectory && !isEmpty && !isLibrary
    const canUse = absolute && !unsafe && !insideCurrent && !sameRoot && isDirectory && writable
    return {
      path,
      editable: resolved.source !== 'env',
      absolute,
      unsafe,
      insideCurrent,
      containsCurrent,
      sameRoot,
      exists,
      isDirectory,
      isEmpty,
      isLibrary,
      parentExists,
      writable,
      bookCount,
      entryCount,
      needsConfirm,
      canUse,
    }
  }

  const copyTree = async (repo: BookRepo, from: string, to: string): Promise<void> => {
    await repo.ensureDir(to)
    const entries = await repo.listDir(from)
    for (const entry of entries) {
      if (entry.type === 'symlink') continue
      const source = join(from, entry.name)
      const target = join(to, entry.name)
      if (entry.type === 'directory') {
        await copyTree(repo, source, target)
      } else {
        const bytes = await repo.readBytes(source)
        if (bytes) await repo.writeBytes(target, bytes)
      }
    }
  }

  /** Repoint the library. Books are never moved; only the bootstrap and the new library's seed are written. */
  const switchLibrary = async (
    raw: string,
    confirm: boolean,
    create: boolean,
  ): Promise<LibrarySwitchResult> => {
    const checked = await checkLibrary(raw)
    if (!checked.editable) {
      throw new MotaiError('env_override', 'library root is pinned by MOTAI_LIBRARY', 409)
    }
    if (!checked.absolute || checked.unsafe) {
      throw new MotaiError('unsafe_path', `not a usable library path: ${checked.path}`, 400)
    }
    if (checked.sameRoot) {
      throw new MotaiError('same_root', 'this is already the active library', 409)
    }
    if (checked.insideCurrent) {
      throw new MotaiError('inside_library', 'the new library cannot live inside the current one', 400)
    }
    if (checked.exists && !checked.isDirectory) {
      throw new MotaiError('not_directory', `not a directory: ${checked.path}`, 400)
    }
    if (!checked.exists && !checked.parentExists && !create) {
      throw new MotaiError(
        'library_missing',
        `parent folder does not exist: ${dirname(checked.path)}`,
        409,
      )
    }
    if (checked.needsConfirm && !confirm) {
      throw new MotaiError(
        'needs_confirm',
        'the folder is not empty and does not look like a library',
        409,
      )
    }
    if (checked.exists && !checked.writable) {
      throw new MotaiError('not_writable', `not writable: ${checked.path}`, 400)
    }

    const warnings: string[] = []
    if (!checked.exists) {
      try {
        await nodeBookRepo.ensureDir(checked.path)
      } catch (cause) {
        throw new MotaiError(
          'not_writable',
          `could not create ${checked.path}: ${cause instanceof Error ? cause.message : String(cause)}`,
          400,
        )
      }
    }

    let previousSettings: MotaiSettings | null = null
    try {
      previousSettings = await service.readSettings()
    } catch (cause) {
      warnings.push(`previous settings could not be read: ${cause instanceof Error ? cause.message : String(cause)}`)
    }

    const seeded = { settings: false, skeleton: false }
    const nextStateFile = join(checked.path, '.motai', 'state.json')
    const nextStateInfo = await nodeBookRepo.stat(nextStateFile).catch(() => null)
    if (!nextStateInfo && previousSettings) {
      await createStatePort(nodeBookRepo, checked.path).write({
        lastBookId: null,
        sessions: {},
        settings: previousSettings,
      })
      seeded.settings = true
    }

    const previousSkeleton = join(library, '.motai', 'skeleton')
    const nextSkeleton = join(checked.path, '.motai', 'skeleton')
    const skeletonInfo = await nodeBookRepo.stat(previousSkeleton).catch(() => null)
    const nextSkeletonInfo = await nodeBookRepo.stat(nextSkeleton).catch(() => null)
    if (skeletonInfo?.type === 'directory' && !nextSkeletonInfo) {
      try {
        await copyTree(nodeBookRepo, previousSkeleton, nextSkeleton)
        seeded.skeleton = true
      } catch (cause) {
        warnings.push(`skeleton could not be copied: ${cause instanceof Error ? cause.message : String(cause)}`)
      }
    }

    const candidate = serviceFor(checked.path)
    const state = await candidate.state()
    writeLibraryRoot(checked.path)
    ensureLibrary()
    return { health: health(), state, seeded, warnings }
  }

  /* ------------------------------ backups ------------------------------- */

  interface AgentLike {
    session?: { header?: { cwd?: string } }
  }

  /**
   * Live agents and their cwds. `available: false` means the profile has no agents
   * service; the caller must warn instead of claiming "no session is running".
   */
  const agentCwds = (): { cwds: string[]; available: boolean } => {
    const agents = serviceOf<{ list?: () => unknown }>('agents')
    if (!agents || typeof agents.list !== 'function') return { cwds: [], available: false }
    try {
      const list = agents.list()
      if (!Array.isArray(list)) return { cwds: [], available: false }
      const cwds: string[] = []
      for (const entry of list) {
        const cwd = (entry as AgentLike | null)?.session?.header?.cwd
        if (typeof cwd === 'string' && cwd.length > 0) cwds.push(cwd)
      }
      return { cwds, available: true }
    } catch {
      return { cwds: [], available: false }
    }
  }

  /** A cwd is "in" a root when it is the root or below it, after symlink resolution. */
  const insideLibrary = async (cwd: string, root: string): Promise<boolean> => {
    const target = await realOrResolved(cwd)
    const base = await realOrResolved(root)
    return target === base || pathInside(target, base)
  }

  const bookBusy = async (bookDir: string, cwds: string[]): Promise<boolean> => {
    for (const cwd of cwds) {
      if (await insideLibrary(cwd, bookDir)) return true
    }
    return false
  }

  const titleOfInstalledBook = async (id: string): Promise<string | undefined> => {
    const raw = await nodeBookRepo.readText(join(library, id, 'book.json')).catch(() => null)
    if (raw === null) return undefined
    try {
      const meta = JSON.parse(raw) as { title?: unknown }
      return typeof meta.title === 'string' ? meta.title.trim() || undefined : undefined
    } catch {
      return undefined
    }
  }

  /** Read the staged package once, with the size gate before allocating. */
  const stagedPackage = async (uploadId: string): Promise<Uint8Array> => {
    const path = stagingPath(library, uploadId)
    const info = await stat(path).catch(() => null)
    if (!info || !info.isFile()) {
      throw new MotaiError('not_found', `upload not found: ${uploadId} (it may have expired)`, 404)
    }
    if (info.size > LIBRARY_PACKAGE_MAX_BYTES) {
      throw new MotaiError(
        'archive_too_large',
        `library package is larger than ${LIBRARY_PACKAGE_MAX_BYTES} bytes`,
        413,
      )
    }
    return readStaged(library, uploadId)
  }

  const localDate = (now: Date): string => {
    const year = now.getFullYear()
    const month = String(now.getMonth() + 1).padStart(2, '0')
    const day = String(now.getDate()).padStart(2, '0')
    return `${year}-${month}-${day}`
  }

  /** `MoTai-YYYY-MM-DD.zip`, then `-2`, `-3`… without overwriting an older backup. */
  const uniqueExportName = async (dest: string): Promise<string> => {
    const base = `MoTai-${localDate(new Date())}`
    for (let index = 1; index <= 99; index += 1) {
      const name = index === 1 ? `${base}.zip` : `${base}-${index}.zip`
      const info = await nodeBookRepo.stat(join(dest, name)).catch(() => null)
      if (!info) return name
    }
    throw new MotaiError('conflict', 'too many backups in this folder for today', 409)
  }

  const importTimestamp = (now: Date): string => {
    const pad = (value: number): string => String(value).padStart(2, '0')
    return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
  }

  const verifyImportedBook = async (dir: string, id: string): Promise<void> => {
    const raw = await nodeBookRepo.readText(join(dir, 'book.json')).catch(() => null)
    if (raw === null) throw new MotaiError('archive_corrupt', `imported book has no book.json: ${id}`, 400)
    let meta: unknown
    try {
      meta = JSON.parse(raw)
    } catch {
      throw new MotaiError('archive_corrupt', `imported book.json is not valid JSON: ${id}`, 400)
    }
    const record = meta as { id?: unknown; title?: unknown }
    if (!record || typeof record !== 'object' || record.id !== id) {
      throw new MotaiError('archive_corrupt', `imported book.json id does not match its folder: ${id}`, 400)
    }
    if (typeof record.title !== 'string' || record.title.trim().length === 0) {
      throw new MotaiError('archive_corrupt', `imported book.json has no title: ${id}`, 400)
    }
  }

  const routes: FetchRoute[] = [
    route('GET', '/health', async () => health()),

    route('GET', '/state', async () => service.state()),

    route('POST', '/library/check', async (request) => {
      const body = await readJson(request)
      return checkLibrary(requiredString(body, 'path', 4096))
    }),

    route('POST', '/library/switch', async (request) => {
      const body = await readJson(request)
      return switchLibrary(
        requiredString(body, 'path', 4096),
        body.confirm === true,
        body.create === true,
      )
    }),

    route('POST', '/library/export', async (request): Promise<LibraryExportResult> => {
      const body = await readJson(request)
      const dest = libraryPath(requiredString(body, 'destDir', 4096)).path
      const info = await stat(dest).catch(() => null)
      if (!info || !info.isDirectory()) {
        throw new MotaiError('not_directory', `not a directory: ${dest}`, 400)
      }
      const realDest = await realOrResolved(dest)
      const realLibrary = await realOrResolved(library)
      if (realDest === realLibrary || pathInside(realDest, realLibrary)) {
        throw new MotaiError('inside_library', 'the backup folder cannot live inside the library', 400)
      }
      if (!(await canWrite(dest))) {
        throw new MotaiError('not_writable', `not writable: ${dest}`, 400)
      }

      const state = await service.state()
      if (state.books.length === 0) {
        throw new MotaiError('empty_library', 'there are no books to export', 409)
      }
      const agents = agentCwds()
      const collected = await collectLibrary({
        repo: nodeBookRepo,
        libraryRoot: library,
        books: state.books.map((book) => ({
          id: book.id,
          title: book.title,
          author: book.author,
          chapterCount: book.chapterCount,
          words: book.words,
        })),
        broken: state.broken.map((book) => ({ dir: book.dir, reason: book.reason })),
        appVersion: installedVersion(),
      })
      const bytes = writeZip(collected.entries, { deflate: shouldDeflate })
      if (bytes.length > LIBRARY_PACKAGE_MAX_BYTES) {
        throw new MotaiError(
          'archive_too_large',
          `library package is larger than ${LIBRARY_PACKAGE_MAX_BYTES} bytes`,
          413,
        )
      }

      const name = await uniqueExportName(dest)
      const target = join(dest, name)
      const temporary = join(dest, `.${name}.tmp-${process.pid.toString(36)}-${Date.now().toString(36)}`)
      try {
        await nodeBookRepo.writeBytes(temporary, bytes)
        await nodeBookRepo.rename(temporary, target)
      } catch (cause) {
        await nodeBookRepo.remove(temporary).catch(() => undefined)
        throw new MotaiError(
          'not_writable',
          `could not write ${target}: ${cause instanceof Error ? cause.message : String(cause)}`,
          400,
        )
      }

      let activeSessions = 0
      for (const cwd of agents.cwds) {
        if (await insideLibrary(cwd, library)) activeSessions += 1
      }
      const warnings = [...collected.manifest.warnings]
      if (!agents.available) {
        warnings.push('active sessions could not be checked; the export is a disk snapshot')
      }
      return {
        path: target,
        bytes: bytes.length,
        books: state.books.length,
        warnings,
        activeSessions,
      }
    }),

    route('POST', '/library/import/preview', async (request): Promise<LibraryImportPreview> => {
      const body = await readJson(request)
      const uploadId = requiredString(body, 'uploadId', 40)
      const bytes = await stagedPackage(uploadId)
      const parsed = parseLibraryPackage(bytes)
      const state = await service.state()
      const agents = agentCwds()
      const warnings = [...parsed.warnings]
      if (!agents.available) {
        warnings.push('active sessions could not be checked; replacing a busy book may interrupt a running session')
      }

      const books: LibraryImportBook[] = []
      for (const book of parsed.books) {
        const dir = join(library, book.id)
        const existing = await nodeBookRepo.stat(dir).catch(() => null)
        const conflict = existing !== null
        const sameTitle = state.books.find(
          (entry) => entry.id !== book.id && entry.title === book.title,
        )
        books.push({
          id: book.id,
          title: book.title,
          author: book.author,
          chapters: book.chapters,
          words: book.words,
          bytes: book.bytes,
          conflict,
          busy: conflict && agents.available ? await bookBusy(dir, agents.cwds) : false,
          ...(conflict
            ? { existingTitle: (await titleOfInstalledBook(book.id)) ?? undefined }
            : {}),
          ...(sameTitle ? { sameTitleAs: sameTitle.title } : {}),
        })
      }
      const skeletonDir = await nodeBookRepo.stat(join(library, '.motai', 'skeleton')).catch(() => null)
      return {
        formatVersion: parsed.manifest.formatVersion,
        createdAt: parsed.manifest.createdAt,
        appVersion: parsed.manifest.appVersion,
        libraryName: parsed.manifest.libraryName,
        books,
        skeleton: parsed.skeleton && !skeletonDir ? 'install' : 'keep',
        warnings,
        totalBytes: bytes.length,
        totalBooks: parsed.books.length,
      }
    }),

    route('POST', '/library/import/commit', async (request): Promise<LibraryImportResult> => {
      const body = await readJson(request)
      const uploadId = requiredString(body, 'uploadId', 40)
      const requested = (stringList(body, 'import') ?? []).map((id) => id.trim()).filter((id) => id.length > 0)
      if (requested.length === 0) throw invalid('select at least one book to import')
      if (requested.length > 2000) throw invalid('too many books selected')
      const selected = [...new Set(requested)]
      const replace = new Set(
        (stringList(body, 'replace') ?? []).map((id) => id.trim()).filter((id) => id.length > 0),
      )
      for (const id of selected) {
        if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(id)) {
          throw invalid(`invalid book id: ${id}`)
        }
      }

      const bytes = await stagedPackage(uploadId)
      const parsed = parseLibraryPackage(bytes)
      const available = new Map(parsed.books.map((book) => [book.id, book]))
      const missing = selected.filter((id) => !available.has(id))
      if (missing.length > 0) throw invalid(`library package has no book: ${missing.join(', ')}`)

      const stamp = `${importTimestamp(new Date())}-${Math.random().toString(36).slice(2, 6)}`
      const tempRoot = join(library, '.motai', 'import', stamp)
      const trashRoot = join(library, '.motai', 'trash', stamp)
      try {
        await nodeBookRepo.ensureDir(tempRoot)
      } catch (cause) {
        throw new MotaiError(
          'import_failed',
          `could not create the import folder: ${cause instanceof Error ? cause.message : String(cause)}`,
          500,
        )
      }

      const agents = agentCwds()
      const imported: string[] = []
      const replaced: string[] = []
      const failed: LibraryImportFailure[] = []
      let trashUsed = false
      let skeleton: 'installed' | 'kept' = 'kept'

      const fail = (id: string, cause: unknown): void => {
        failed.push({
          id,
          code: cause instanceof MotaiError ? cause.code : 'import_failed',
          message: cause instanceof Error ? cause.message : String(cause),
        })
      }

      for (const id of selected) {
        const dir = join(library, id)
        const existing = await nodeBookRepo.stat(dir).catch(() => null)
        const wantsReplace = replace.has(id) && existing !== null
        try {
          if (existing && !wantsReplace) {
            throw new MotaiError(
              'book_conflict',
              `a book with this id already exists: ${id}`,
              409,
            )
          }
          if (wantsReplace && agents.available && (await bookBusy(dir, agents.cwds))) {
            throw new MotaiError('book_busy', `a writing session is using this book: ${id}`, 409)
          }

          const stagingBook = join(tempRoot, id)
          await nodeBookRepo.remove(stagingBook).catch(() => undefined)
          await extractBook({
            repo: nodeBookRepo,
            entries: parsed.entries,
            id,
            destDir: stagingBook,
          })
          await verifyImportedBook(stagingBook, id)

          if (wantsReplace) {
            if (agents.available && (await bookBusy(dir, agents.cwds))) {
              throw new MotaiError('book_busy', `a writing session is using this book: ${id}`, 409)
            }
            await nodeBookRepo.ensureDir(trashRoot)
            const trashBook = join(trashRoot, id)
            await nodeBookRepo.remove(trashBook).catch(() => undefined)
            await nodeBookRepo.rename(dir, trashBook)
            try {
              await nodeBookRepo.rename(stagingBook, dir)
            } catch (cause) {
              // Put the old book back rather than leaving the shelf without it.
              await nodeBookRepo.rename(trashBook, dir).catch(() => undefined)
              throw new MotaiError(
                'not_writable',
                `could not install ${id}; the old book should still be at ${dir} (backup: ${trashBook}): ${cause instanceof Error ? cause.message : String(cause)}`,
                500,
              )
            }
            trashUsed = true
            replaced.push(id)
          } else {
            try {
              await nodeBookRepo.rename(stagingBook, dir)
            } catch (cause) {
              if (await nodeBookRepo.stat(dir).catch(() => null)) {
                throw new MotaiError('book_conflict', `a book with this id appeared during import: ${id}`, 409)
              }
              throw cause
            }
          }
          imported.push(id)
          try {
            await ensureRepo(dir)
            await commitSnapshot(dir, '从备份包导入')
          } catch (cause) {
            console.warn('[motai] import snapshot skipped:', cause instanceof Error ? cause.message : cause)
          }
        } catch (cause) {
          fail(id, cause)
        }
      }

      if (parsed.skeleton) {
        const skeletonTarget = join(library, '.motai', 'skeleton')
        const existing = await nodeBookRepo.stat(skeletonTarget).catch(() => null)
        if (!existing) {
          try {
            await extractSkeleton({
              repo: nodeBookRepo,
              entries: parsed.entries,
              destDir: skeletonTarget,
            })
            skeleton = 'installed'
          } catch (cause) {
            failed.push({
              id: 'library/skeleton',
              code: 'import_failed',
              message: `could not install the book skeleton: ${cause instanceof Error ? cause.message : String(cause)}`,
            })
          }
        }
      }

      await nodeBookRepo.remove(tempRoot).catch(() => undefined)
      if (failed.length === 0) {
        await dropStaged(library, uploadId).catch(() => undefined)
      }
      const skipped = parsed.books
        .map((book) => book.id)
        .filter((id) => !selected.includes(id))
      return {
        imported,
        replaced,
        skipped,
        failed,
        skeleton,
        ...(trashUsed ? { trashDir: trashRoot } : {}),
      }
    }),

    route('POST', '/settings/save', async (request) => {
      const body = await readJson(request)
      const rawDefault = body.defaultModel
      const defaultModel =
        rawDefault === undefined ? undefined : rawDefault === null ? null : normalizeModelSelection(rawDefault)
      // `null` is "back to the Host default"; anything else must be a whole selection.
      if (defaultModel === null && rawDefault !== null) {
        throw invalid('defaultModel needs a provider and a model')
      }
      const saved = await service.saveSettings({
        ...(body.autosaveMs === undefined ? {} : { autosaveMs: Number(body.autosaveMs) }),
        ...(body.contextBudgetBytes === undefined
          ? {}
          : { contextBudgetBytes: Number(body.contextBudgetBytes) }),
        ...(body.defaultExportFormat === 'md' || body.defaultExportFormat === 'txt'
          ? { defaultExportFormat: body.defaultExportFormat }
          : {}),
        ...(typeof body.snapshotPerTurn === 'boolean'
          ? { snapshotPerTurn: body.snapshotPerTurn }
          : {}),
        ...(body.dailyGoal === undefined ? {} : { dailyGoal: Number(body.dailyGoal) }),
        ...(body.weeklyGoal === undefined ? {} : { weeklyGoal: Number(body.weeklyGoal) }),
        ...(body.shelfModules && typeof body.shelfModules === 'object' && !Array.isArray(body.shelfModules)
          ? { shelfModules: body.shelfModules as MotaiSettings['shelfModules'] }
          : {}),
        ...(defaultModel === undefined ? {} : { defaultModel }),
      })
      // The Host keeps its own default for Sessions started outside MoTai; mirror
      // the settings value so both surfaces answer the same question.
      if (defaultModel !== undefined) await publishDefault(defaultModel)
      return saved
    }),

    /*
     * 图片模型：设置与出图。
     *
     * 密钥只在这三条写/用它的路由里出现，而且不出本进程：客户端拿到的是
     * `hasKey` 和一张排好版的图，永远不是 key 本身。
     */
    route('GET', '/image-model', async () => imageView()),

    route('POST', '/image-model/save', async (request) => {
      const body = await readJson(request)
      const { config } = await imageConfigOf(body)
      if (!isHttpUrl(config.baseUrl)) throw invalid('baseUrl must be an http(s) URL')
      if (config.model.length === 0) throw invalid('model is required')
      const saved = await service.saveImageModel(config)
      // A blank key field means "keep the stored one"; the record is written only
      // when the user actually pasted something.
      const apiKey = optionalString(body, 'apiKey', 4096)?.trim()
      if (apiKey !== undefined && apiKey.length > 0) await setImageKey(saved.provider, apiKey)
      return imageView()
    }),

    route('POST', '/image-model/test', async (request): Promise<ImageTestResult> => {
      const body = await readJson(request)
      const { config, saved } = await imageConfigOf(body)
      // What the user is testing may be an unsaved draft; only a check of exactly
      // the stored config updates the stored `lastCheck`.
      const sameAsSaved =
        config.provider === saved.provider &&
        config.baseUrl === saved.baseUrl &&
        config.model === saved.model
      const posted = optionalString(body, 'apiKey', 4096)?.trim()
      const key =
        posted !== undefined && posted.length > 0 ? posted : await imageKeyOf(config.provider)
      const started = Date.now()
      const done = async (result: { ok: boolean; message: string }): Promise<ImageTestResult> => {
        if (sameAsSaved) await service.recordImageCheck(result).catch(() => undefined)
        return { ...result, ms: Date.now() - started }
      }
      if (!isHttpUrl(config.baseUrl)) {
        return done({ ok: false, message: '接口地址要填 http(s) 开头的完整地址' })
      }
      if (config.model.length === 0) return done({ ok: false, message: '还没填模型 ID' })
      if (key === undefined) {
        return done({ ok: false, message: '还没有密钥：先在下面粘贴服务商的 API Key' })
      }
      try {
        const probe = await probeVendor(config, key)
        if (probe.ok) {
          return done({ ok: true, message: '地址与密钥可用（这一步没有出图，不计费）' })
        }
        if (!probe.unsupported) return done({ ok: false, message: probe.message })
        // This gateway has no /models: one billed image is the only real proof.
        await drawWithVendor(config, key, '一张安静的灰蓝色纸质纹理，纯背景，没有任何文字')
        return done({ ok: true, message: '这家没有免费的探测接口，已真实出图验证（这一次会计费）' })
      } catch (cause) {
        return done({ ok: false, message: cause instanceof Error ? cause.message : String(cause) })
      }
    }),

    route('POST', '/book/cover-image', async (request) => {
      const body = await readJson(request)
      const title = requiredString(body, 'title', 120).trim()
      const author = optionalString(body, 'author', 80)?.trim() ?? ''
      const summary = optionalString(body, 'summary', 2000)?.trim() ?? ''
      const hint = optionalString(body, 'hint', 200)?.trim()
      const settings = await service.readImageModel()
      if (settings.baseUrl.length === 0 || settings.model.length === 0) {
        throw invalid('还没配置图片模型：先在「设置 → 图片模型」里填好服务商和模型')
      }
      const key = await imageKeyOf(settings.provider)
      if (key === undefined) {
        throw invalid('图片模型还没有密钥：先在「设置 → 图片模型」里保存 API Key')
      }
      const image = await drawWithVendor(
        settings,
        key,
        imagePromptOf({ title, author, summary, ...(hint === undefined || hint.length === 0 ? {} : { hint }) }),
      )
      return { image }
    }),

    route('GET', '/book/tree', async (_request, url) =>
      service.readTree(query(url, 'bookId')),
    ),

    // Pickup point for a cover the agent drew: the client polls it while it waits.
    route('GET', '/book/cover-draft', async (_request, url) =>
      service.readCoverDraft(query(url, 'bookId')),
    ),

    route('POST', '/book/open', async (request) => {
      const body = await readJson(request)
      const bookId = requiredString(body, 'bookId', 80)
      await service.markOpened(bookId)
      return service.readTree(bookId)
    }),

    route('POST', '/book/create', async (request) => {
      const body = await readJson(request)
      const created = await service.createBook({
        title: requiredString(body, 'title', 200),
        author: optionalString(body, 'author', 200),
        summary: optionalString(body, 'summary', 2000),
        tags: body.tags,
        cover: body.cover,
        locale: localeOf(body),
        ...(body.serialStatus === undefined ? {} : { serialStatus: body.serialStatus }),
        ...(body.plannedChapters === undefined ? {} : { plannedChapters: body.plannedChapters }),
        ...(body.guide === undefined ? {} : { guide: body.guide }),
      })
      // A book starts its version history immediately (v0.3 D2); a machine without
      // `git` still gets a usable book, just without per-turn versions.
      try {
        await ensureRepo(bookDirOf(created.book.id))
        await commitSnapshot(bookDirOf(created.book.id), '创建书稿')
      } catch (cause) {
        console.warn('[motai] git init skipped:', cause instanceof Error ? cause.message : cause)
      }
      return created
    }),

    route('POST', '/import/upload', async (request) => {
      const body = await readJson(request)
      const uploadId = requiredString(body, 'uploadId', 40).toLowerCase()
      const index = Number(body.index)
      if (!Number.isInteger(index) || index < 0 || index > 4096) {
        throw invalid('index must be a small non-negative integer')
      }
      // Sweeping on every chunk would stat the whole staging directory per request.
      if (index === 0) void sweepStaged(library).catch(() => undefined)
      // A library package can be much larger than one manuscript; the chunk cap is
      // still per-request, only the total staged bytes differ.
      const maxBytes = body.kind === 'library' ? LIBRARY_PACKAGE_MAX_BYTES : IMPORT_MAX_BYTES
      return appendChunk(
        library,
        uploadId,
        index,
        base64Bytes(body, 'contentBase64', IMPORT_CHUNK_BYTES),
        maxBytes,
      )
    }),

    route('POST', '/import/discard', async (request) => {
      const body = await readJson(request)
      await dropStaged(library, requiredString(body, 'uploadId', 40))
      return { discarded: true }
    }),

    route('POST', '/import/preview', async (request) => {
      const body = await readJson(request)
      return previewManuscript({
        fileName: requiredString(body, 'fileName', 300),
        bytes: await importBytes(body, library),
        patternId: optionalString(body, 'patternId', 40),
        volumes: booleanOf(body, 'volumes', true),
      }) satisfies ImportPreview
    }),

    route('POST', '/import/commit', async (request) => {
      const body = await readJson(request)
      const imported = await service.importBook({
        title: requiredString(body, 'title', 200),
        author: optionalString(body, 'author', 200),
        locale: localeOf(body),
        fileName: requiredString(body, 'fileName', 300),
        bytes: await importBytes(body, library),
        patternId: optionalString(body, 'patternId', 40),
        volumes: booleanOf(body, 'volumes', true),
      })
      try {
        const dir = bookDirOf(imported.book.id)
        await ensureRepo(dir)
        await commitSnapshot(dir, '导入书稿')
      } catch (cause) {
        console.warn('[motai] git init skipped:', cause instanceof Error ? cause.message : cause)
      }
      const uploadId = optionalString(body, 'uploadId', 40)
      if (uploadId) await dropStaged(library, uploadId).catch(() => undefined)
      return imported
    }),

    route('POST', '/book/update', async (request) => {
      const body = await readJson(request)
      return service.updateBook({
        bookId: requiredString(body, 'bookId', 80),
        title: optionalString(body, 'title', 200),
        author: optionalString(body, 'author', 200),
        summary: optionalString(body, 'summary', 2000),
        tags: body.tags,
        // Keep the "absent vs null" distinction: absent leaves the cover alone.
        ...('cover' in body ? { cover: body.cover } : {}),
        ...(body.serialStatus === undefined ? {} : { serialStatus: body.serialStatus }),
        ...('plannedChapters' in body ? { plannedChapters: body.plannedChapters } : {}),
      })
    }),

    // Repair path for a directory that holds a manuscript but cannot be listed:
    // the folder was renamed, its book.json was edited into invalid JSON, or it is a
    // copy of a book. The directory name becomes the id; the manuscript is untouched.
    route('POST', '/book/adopt', async (request) => {
      const body = await readJson(request)
      return service.adoptBook(requiredString(body, 'dir', 120))
    }),

    /**
     * The navigation page (`README.md`): one document outside the five layers, at the
     * book root, where `assertDocPath` refuses to go — so it has its own pair of
     * verbs instead of `/doc?path=`.
     *
     * One route, two verbs: the Host's fetch registry refuses a second registration
     * for the same path, and that refusal fails the whole plugin activation.
     */
    {
      path: `${API_PREFIX}/book/readme`,
      methods: ['GET', 'POST'],
      requestBody: 'buffered',
      async fetch(request: Request): Promise<Response> {
        try {
          if (request.method === 'POST') {
            const body = await readJson(request)
            if (typeof body.content !== 'string') throw invalid('content must be a string')
            const written = await service.writeReadme(
              requiredString(body, 'bookId', 80),
              body.content,
            )
            return json({ ok: true, data: written } satisfies ApiResult<unknown>)
          }
          const bookId = new URL(request.url).searchParams.get('bookId') ?? ''
          const found = await service.readReadme(bookId)
          return json({
            ok: true,
            data: { content: found?.content ?? '', words: found?.words ?? 0, exists: found !== null },
          } satisfies ApiResult<unknown>)
        } catch (cause) {
          return failure(cause)
        }
      },
    },

    route('POST', '/book/delete', async (request) => {
      const body = await readJson(request)
      await service.deleteBook(requiredString(body, 'bookId', 80))
      return { deleted: true }
    }),

    route('GET', '/chapter', async (_request, url) =>
      service.readChapter(query(url, 'bookId'), query(url, 'chapterId')),
    ),

    route('POST', '/chapter/create', async (request) => {
      const body = await readJson(request)
      return service.createChapter({
        bookId: requiredString(body, 'bookId', 80),
        volume: optionalString(body, 'volume', 40),
        title: optionalString(body, 'title', 120),
        locale: localeOf(body),
      })
    }),

    route('POST', '/chapter/save', async (request) => {
      const body = await readJson(request)
      const content = body.content
      if (typeof content !== 'string') throw invalid('content must be a string')
      const etag = body.etag
      if (etag !== undefined && etag !== null && typeof etag !== 'string') {
        throw invalid('etag must be a string')
      }
      return service.saveChapter({
        bookId: requiredString(body, 'bookId', 80),
        chapterId: requiredString(body, 'chapterId', 400),
        content,
        etag: etag ?? null,
        force: body.force === true,
      })
    }),

    route('POST', '/chapter/rename', async (request) => {
      const body = await readJson(request)
      return service.renameChapter({
        bookId: requiredString(body, 'bookId', 80),
        chapterId: requiredString(body, 'chapterId', 400),
        title: requiredString(body, 'title', 120),
      })
    }),

    route('POST', '/chapter/delete', async (request) => {
      const body = await readJson(request)
      await service.deleteChapter({
        bookId: requiredString(body, 'bookId', 80),
        chapterId: requiredString(body, 'chapterId', 400),
      })
      return { deleted: true }
    }),

    route('POST', '/chapter/status', async (request) => {
      const body = await readJson(request)
      return service.setChapterStatus({
        bookId: requiredString(body, 'bookId', 80),
        chapterId: requiredString(body, 'chapterId', 400),
        status: statusOf(body),
      })
    }),

    /** The absolute and book-relative path of a chapter — for 复制路径 / 在 Finder 中显示. */
    route('GET', '/book/path', async (_request, url) => {
      const bookId = query(url, 'bookId')
      const rel = queryOptional(url, 'path')
      return {
        relative: rel,
        absolute: service.bookPath(bookId, rel.length > 0 ? rel : undefined),
      }
    }),

    route('POST', '/reveal', async (request) => {
      const body = await readJson(request)
      const bookId = requiredString(body, 'bookId', 80)
      const rel = optionalString(body, 'path', 400)
      const target = service.bookPath(bookId, rel ?? undefined)
      const plan = revealPlan(target)
      // `dryRun` is what the smoke test uses: it reports the command this platform
      // would run without opening anything on the machine running the tests.
      if (body.dryRun === true) {
        return { platform: process.platform, revealed: false, target, command: plan.command, args: plan.args }
      }
      revealInFileManager(target)
      return { platform: process.platform, revealed: true, target, command: plan.command }
    }),

    route('POST', '/session/open', async (request) => {
      const body = await readJson(request)
      return openWritingSession(requiredString(body, 'bookId', 80))
    }),

    route('GET', '/lore/list', async (_request, url) =>
      service.listLore(query(url, 'bookId')),
    ),

    route('GET', '/lore', async (_request, url) =>
      service.readLore(query(url, 'bookId'), query(url, 'path')),
    ),

    route('POST', '/lore/save', async (request) => {
      const body = await readJson(request)
      const content = body.content
      if (typeof content !== 'string') throw invalid('content must be a string')
      return service.saveLore({
        bookId: requiredString(body, 'bookId', 80),
        path: optionalString(body, 'path', 400),
        group: optionalString(body, 'group', 120),
        title: requiredString(body, 'title', 200),
        level: loreLevelOf(body),
        aliases: stringList(body, 'aliases'),
        content,
      })
    }),

    route('POST', '/lore/import', async (request) => {
      const body = await readJson(request)
      return service.importLore({
        bookId: requiredString(body, 'bookId', 80),
        text: typeof body.content === 'string' ? body.content : '',
        format:
          body.format === 'json' || body.format === 'csv' || body.format === 'auto'
            ? body.format
            : 'auto',
        group: optionalString(body, 'group', 40),
        mode: body.mode === 'overwrite' ? 'overwrite' : 'skip',
      })
    }),

    route('POST', '/lore/delete', async (request) => {
      const body = await readJson(request)
      await service.deleteLore(requiredString(body, 'bookId', 80), requiredString(body, 'path', 400))
      return { deleted: true }
    }),

    route('GET', '/lore/search', async (_request, url) =>
      service.searchLore(query(url, 'bookId'), url.searchParams.get('q') ?? ''),
    ),

    /**
     * Full-text search inside one book: the prose of every chapter, and (when asked)
     * the book's documents — setting, cast, plot, beats, state, the author's own
     * layers, plus a v1 book's fixed documents and lore entries.
     *
     * Reading every chapter on each keystroke would be too much, so the Client
     * debounces; the Host just answers one query honestly, with the cap it applied.
     */
    route('GET', '/search', async (_request, url) => {
      const bookId = query(url, 'bookId')
      const raw = (url.searchParams.get('q') ?? '').trim()
      const asked = url.searchParams.get('scope')
      const scope: SearchScope | 'all' = asked === 'docs' || asked === 'all' ? asked : 'body'
      const caseSensitive = url.searchParams.get('case') === '1'
      await service.readBook(bookId)
      if (raw.length === 0) {
        return { hits: [], total: 0, docs: 0, truncated: false, chapters: 0, scannedDocs: 0 }
      }
      const docs: SearchDoc[] = []
      let chapters = 0
      if (scope !== 'docs') {
        const tree = await service.readTree(bookId)
        for (const volume of tree.volumes) {
          for (const chapter of volume.chapters) {
            chapters += 1
            const content = await service.readChapter(bookId, chapter.id)
            docs.push({
              scope: 'body',
              id: chapter.id,
              title: chapter.title,
              group: volume.title,
              text: content.content,
            })
          }
        }
      }
      let scannedDocs = 0
      if (scope !== 'body') {
        const view = await service.listDocs(bookId)
        for (const layer of view.layers) {
          for (const ref of layer.docs) {
            if (!ref.exists) continue
            const content = await service.readBookDoc(bookId, { path: ref.path })
            if (content === null) continue
            scannedDocs += 1
            docs.push({
              scope: 'docs',
              id: ref.path,
              title: ref.title,
              group: layer.title ?? layer.id,
              layer: layer.id,
              text: content.content,
            })
          }
        }
        if (view.layout === 1) {
          // A v1 book keeps its documents under `setting/` and has no layer table.
          const fixed: Array<{ doc: StateDocName; title: string }> = [
            { doc: 'outline', title: '大纲' },
            { doc: 'progress', title: '进度' },
            { doc: 'characterStates', title: '人物状态' },
            { doc: 'style', title: '文风' },
          ]
          for (const entry of fixed) {
            const content = await service.readDoc(bookId, entry.doc)
            if (content === null) continue
            scannedDocs += 1
            docs.push({
              scope: 'docs',
              id: content.path,
              title: entry.title,
              group: '设定',
              layer: 'setting',
              text: content.content,
            })
          }
          for (const entry of await service.listLore(bookId)) {
            const full = await service.readLore(bookId, entry.path)
            scannedDocs += 1
            docs.push({
              scope: 'docs',
              id: entry.path,
              title: entry.title,
              group: `资料 · ${entry.group}`,
              layer: 'lore',
              text: full.content,
            })
          }
        }
      }
      return {
        ...searchDocs(docs, { query: raw, caseSensitive }),
        chapters,
        scannedDocs,
        scope,
      }
    }),

    route('GET', '/lore/index', async (_request, url) => {
      const bookId = query(url, 'bookId')
      return { index: await service.loreIndex(bookId), entries: (await service.listLore(bookId)).length }
    }),

    // v2 layered documents: one route for the slot the panel knows by name and the
    // path of a document the author created (`world/arcs/*`, cast cards).
    route('GET', '/docs', async (_request, url) => service.listDocs(query(url, 'bookId'))),

    // The rail's tabs, without any document bodies: the panel only needs ids, titles
    // and the hint it shows in the skeleton's layer picker.
    route('GET', '/book/layers', async (_request, url) => ({
      layers: await service.bookLayers(query(url, 'bookId')),
    })),

    route('GET', '/doc', async (_request, url) => {
      const bookId = query(url, 'bookId')
      const slot = url.searchParams.get('slot')?.trim() ?? ''
      const path = url.searchParams.get('path')?.trim() ?? ''
      if (slot.length > 0 || path.length > 0) {
        const found = await service.readBookDoc(bookId, { slot, path })
        return found
          ? { ref: found.ref, found: true, content: found.content, words: found.words }
          : { ref: null, found: false, content: '', words: 0 }
      }
      const doc = docOf(url, 'doc')
      const found = await service.readDoc(bookId, doc)
      return found
        ? { doc, path: found.path, found: true, content: found.content, words: found.words }
        : { doc, path: `setting/${STATE_DOC_FILES[doc]}`, found: false, content: '', words: 0 }
    }),

    route('GET', '/beats', async (_request, url) => {
      const beats: BeatsContent = await service.readBeats(
        query(url, 'bookId'),
        query(url, 'chapterId'),
      )
      return beats
    }),

    route('GET', '/beats/overview', async (_request, url) => {
      return service.beatsOverview(query(url, 'bookId'))
    }),

    route('POST', '/beats/save', async (request) => {
      const body = await readJson(request)
      return service.saveBeats({
        bookId: requiredString(body, 'bookId', 80),
        chapterId: requiredString(body, 'chapterId', 400),
        content: typeof body.content === 'string' ? body.content : '',
      })
    }),

    route('POST', '/doc/create', async (request) => {
      const body = await readJson(request)
      const written = await service.createBookDoc(
        requiredString(body, 'bookId', 80),
        requiredString(body, 'layer', 64),
      )
      return { ref: written.ref, content: written.content, words: written.words }
    }),

    route('POST', '/doc/delete', async (request) => {
      const body = await readJson(request)
      const deleted = await service.deleteBookDoc(requiredString(body, 'bookId', 80), {
        ...(typeof body.slot === 'string' ? { slot: body.slot } : {}),
        ...(typeof body.path === 'string' ? { path: body.path } : {}),
      })
      return { deleted: true, path: deleted }
    }),

    route('POST', '/doc/restore', async (request) => {
      const body = await readJson(request)
      const written = await service.restoreBookDoc(
        requiredString(body, 'bookId', 80),
        requiredString(body, 'slot', 40),
      )
      return { ref: written.ref, content: written.content, words: written.words }
    }),

    // Document generation: the agent writes a draft under `.motai/docgen/`, the panel
    // previews it, and only `apply` touches the document.
    route('POST', '/doc/generate', async (request) => {
      const body = await readJson(request)
      const bookId = requiredString(body, 'bookId', 80)
      const action =
        body.action === 'append' ? 'append' : body.action === 'replace' ? 'replace' : null
      if (action === null) throw invalid('action must be "replace" or "append"')
      const started = await service.startDocGeneration({
        bookId,
        path: requiredString(body, 'path', 400),
        action,
        ...(typeof body.instruction === 'string' ? { instruction: body.instruction } : {}),
      })
      const content = await buildDocPrompt({
        bookId,
        requestId: started.requestId,
        path: started.path,
        action: started.action,
        instruction: started.instruction,
      })
      try {
        const sent = await sendToSession({
          bookId,
          slot: 'docgen',
          content,
          requestId: started.requestId,
          label: 'document',
        })
        return {
          requestId: started.requestId,
          sessionId: sent.sessionId,
          action: started.action,
          base: started.base,
          baseWords: started.baseWords,
        }
      } catch (cause) {
        // A session that refuses the prompt must not leave a draft nobody can apply.
        await service
          .discardDocGeneration({ bookId, requestId: started.requestId })
          .catch(() => undefined)
        throw cause
      }
    }),

    route('GET', '/doc/generate/status', async (_request, url) => {
      const bookId = query(url, 'bookId')
      const requestId = query(url, 'requestId')
      const generation = await service.docGenerationStatus({ bookId, requestId })
      const sessionId = await service.sessionFor(bookId, 'docgen')
      const answer = sessionId === null ? '' : answerOf(sessionId, requestId).text
      return { ...generation, answer }
    }),

    route('POST', '/doc/generate/apply', async (request) => {
      const body = await readJson(request)
      return service.applyDocGeneration({
        bookId: requiredString(body, 'bookId', 80),
        requestId: requiredString(body, 'requestId', 80),
        ...(body.force === true ? { force: true } : {}),
      })
    }),

    route('POST', '/doc/generate/discard', async (request) => {
      const body = await readJson(request)
      await service.discardDocGeneration({
        bookId: requiredString(body, 'bookId', 80),
        requestId: requiredString(body, 'requestId', 80),
      })
      return { discarded: true as const }
    }),

    route('GET', '/doc/generate/latest', async (_request, url) =>
      service.latestDocGeneration(query(url, 'bookId'), query(url, 'path')),
    ),

    route('POST', '/doc/save', async (request) => {
      const body = await readJson(request)
      const content = body.content
      if (typeof content !== 'string') throw invalid('content must be a string')
      const bookId = requiredString(body, 'bookId', 80)
      const slot = typeof body.slot === 'string' ? body.slot.trim() : ''
      const path = typeof body.path === 'string' ? body.path.trim() : ''
      if (slot.length > 0 || path.length > 0) {
        const written = await service.saveBookDoc(bookId, { slot, path, content })
        return { ref: written.ref, path: written.ref.path, words: written.words }
      }
      const written = await service.writeDoc(bookId, docOf(body, 'doc'), content)
      return { doc: written.doc, path: written.path, words: written.words }
    }),

    // The library's book skeleton: what a NEW v2 book starts with. Library-level on
    // purpose — editing it must not touch a book that already exists.
    route('GET', '/skeleton', async (_request, url) => service.skeletonView(localeParam(url))),

    route('GET', '/skeleton/doc', async (_request, url) =>
      service.readSkeletonDoc(query(url, 'path'), localeParam(url)),
    ),

    route('POST', '/skeleton/doc/save', async (request) => {
      const body = await readJson(request)
      if (typeof body.content !== 'string') throw invalid('content must be a string')
      return service.saveSkeletonDoc({
        path: requiredString(body, 'path', 400),
        content: body.content,
        locale: localeOf(body),
      })
    }),

    route('POST', '/skeleton/doc/create', async (request) => {
      const body = await readJson(request)
      return service.createSkeletonDoc(requiredString(body, 'layer', 20), localeOf(body))
    }),

    route('POST', '/skeleton/doc/delete', async (request) => {
      const body = await readJson(request)
      const removed = await service.deleteSkeletonDoc(requiredString(body, 'path', 400))
      return { deleted: true, path: removed }
    }),

    route('POST', '/skeleton/doc/restore', async (request) => {
      const body = await readJson(request)
      return service.restoreSkeletonDoc(requiredString(body, 'path', 400), localeOf(body))
    }),

    route('POST', '/skeleton/reset', async () => {
      await service.resetSkeleton()
      return { reset: true }
    }),

    // Custom layers of the skeleton. The directory name is the layer id and cannot be
    // renamed (paths in books and prompts point at it); only the declaration changes.
    route('POST', '/skeleton/layer/create', async (request) => {
      const body = await readJson(request)
      return service.createSkeletonLayer({
        id: requiredString(body, 'id', 64),
        ...(typeof body.title === 'string' ? { title: body.title } : {}),
        ...(typeof body.hint === 'string' ? { hint: body.hint } : {}),
        locale: localeOf(body),
      })
    }),

    route('POST', '/skeleton/layer/update', async (request) => {
      const body = await readJson(request)
      return service.updateSkeletonLayer({
        id: requiredString(body, 'id', 64),
        ...(typeof body.title === 'string' ? { title: body.title } : {}),
        ...(typeof body.hint === 'string' ? { hint: body.hint } : {}),
        locale: localeOf(body),
      })
    }),

    route('POST', '/skeleton/layer/delete', async (request) => {
      const body = await readJson(request)
      return service.deleteSkeletonLayer(
        requiredString(body, 'id', 64),
        localeOf(body),
      )
    }),

    route('POST', '/skeleton/extract', async (request) => {
      const body = await readJson(request)
      return service.extractSkeleton({
        bookId: requiredString(body, 'bookId', 80),
        mode: body.mode === 'content' ? 'content' : 'structure',
        locale: localeOf(body),
      })
    }),

    route('POST', '/skeleton/apply', async (request) => {
      const body = await readJson(request)
      const entries = Array.isArray(body.docs) ? body.docs : []
      return service.applySkeleton({
        docs: entries.map((entry) => {
          const item = (entry ?? {}) as Record<string, unknown>
          return {
            path: requiredString(item, 'path', 400),
            content: typeof item.content === 'string' ? item.content : '',
          }
        }),
        locale: localeOf(body),
      })
    }),

    route('POST', '/doc/append', async (request) => {
      const body = await readJson(request)
      const written = await service.appendDoc(
        requiredString(body, 'bookId', 80),
        docOf(body, 'doc'),
        requiredString(body, 'text', 8000),
      )
      return { doc: written.doc, path: written.path, words: written.words }
    }),

    route('POST', '/export', async (request) => {
      const body = await readJson(request)
      const settings = await service.readSettings()
      return service.exportBook({
        bookId: requiredString(body, 'bookId', 80),
        scope: scopeOf(body),
        volume: optionalString(body, 'volume', 60),
        chapterId: optionalString(body, 'chapterId', 400),
        format:
          body.format === 'md' || body.format === 'txt' || body.format === 'epub'
            ? body.format
            : settings.defaultExportFormat,
      })
    }),

    /* ------------------------------- publish -------------------------------- */

    route('GET', '/publish', async (_request, url) =>
      service.publishView(query(url, 'bookId'), {
        scheduleAvailable: scheduleReady(),
      }),
    ),

    route('POST', '/publish/plan/save', async (request) => {
      const body = await readJson(request)
      return publishReply(service.savePublishPlan({
        bookId: requiredString(body, 'bookId', 80),
        plan: body.plan,
        ...revisionOf(body),
      }))
    }),

    route('POST', '/publish/platform/save', async (request) => {
      const body = await readJson(request)
      return publishReply(service.savePublishPlatform({
        bookId: requiredString(body, 'bookId', 80),
        platformBook: body.platformBook,
        rules: body.rules,
        ...revisionOf(body),
      }))
    }),

    route('POST', '/publish/chapter/state', async (request) => {
      const body = await readJson(request)
      const to = requiredString(body, 'to', 20)
      if (
        to !== 'ready' &&
        to !== 'uploaded' &&
        to !== 'scheduled' &&
        to !== 'published' &&
        to !== 'blocked' &&
        to !== 'skipped'
      ) {
        throw invalid('unknown publish state')
      }
      return publishReply(service.setPublishState({
        bookId: requiredString(body, 'bookId', 80),
        chapterId: requiredString(body, 'chapterId', 400),
        to,
        ...revisionOf(body),
        ...(typeof body.reason === 'string' ? { reason: body.reason } : {}),
        ...(body.reset === true ? { reset: true } : {}),
        ...(typeof body.platformChapterId === 'string' || body.platformChapterId === null
          ? { platformChapterId: body.platformChapterId }
          : {}),
        ...(typeof body.platformUrl === 'string' || body.platformUrl === null
          ? { platformUrl: body.platformUrl }
          : {}),
        ...(typeof body.scheduledAt === 'string' || body.scheduledAt === null
          ? { scheduledAt: body.scheduledAt }
          : {}),
        ...(typeof body.publishedAt === 'string' || body.publishedAt === null
          ? { publishedAt: body.publishedAt }
          : {}),
      }))
    }),

    route('POST', '/publish/chapter/plan', async (request) => {
      const body = await readJson(request)
      return publishReply(service.setPublishChapterPlan({
        bookId: requiredString(body, 'bookId', 80),
        chapterId: requiredString(body, 'chapterId', 400),
        ...revisionOf(body),
        ...('plannedAt' in body
          ? { plannedAt: body.plannedAt === null ? null : String(body.plannedAt) }
          : {}),
        ...('titleOverride' in body
          ? { titleOverride: body.titleOverride === null ? null : String(body.titleOverride) }
          : {}),
        ...(typeof body.note === 'string' ? { note: body.note } : {}),
      }))
    }),

    route('POST', '/publish/queue/add', async (request) => {
      const body = await readJson(request)
      const chapterIds = Array.isArray(body.chapterIds)
        ? body.chapterIds.filter((value): value is string => typeof value === 'string').slice(0, 500)
        : []
      if (chapterIds.length === 0) throw invalid('chapterIds is required')
      return publishReply(service.addPublishQueue({
        bookId: requiredString(body, 'bookId', 80),
        chapterIds,
        ...revisionOf(body),
      }))
    }),

    route('POST', '/publish/reflow', async (request) => {
      const body = await readJson(request)
      const result = await service.reflowPublish({
        bookId: requiredString(body, 'bookId', 80),
        ...revisionOf(body),
      })
      return { ...result, view: publishViewNow(result.view) }
    }),

    route('POST', '/publish/pack', async (request) => {
      const body = await readJson(request)
      const chapterIds = Array.isArray(body.chapterIds)
        ? body.chapterIds.filter((value): value is string => typeof value === 'string').slice(0, 500)
        : undefined
      return service.buildPublishPack({
        bookId: requiredString(body, 'bookId', 80),
        ...(chapterIds === undefined ? {} : { chapterIds }),
      })
    }),

    route('POST', '/publish/reminder', async (request) => {
      const body = await readJson(request)
      const bookId = requiredString(body, 'bookId', 80)
      const enabled = body.enabled === true
      const schedule = serviceOf<ScheduleLike>('schedule')
      if (!schedule) {
        throw new MotaiError('unavailable', '当前 profile 没有自动化任务服务', 503)
      }
      const current = await service.publishView(bookId, { scheduleAvailable: true })
      const time = typeof body.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(body.time)
        ? body.time
        : current.reminder.time
      if (!enabled) {
        if (current.reminder.scheduleId) {
          try {
            await schedule.edit({ id: current.reminder.scheduleId, action: 'delete' })
          } catch {
            // The task may already be gone; the ledger should still reflect "off".
          }
        }
        return publishReply(service.savePublishReminder({ bookId, enabled: false, time, scheduleId: null }))
      }
      const meta = await service.readBook(bookId)
      const sessionId = await service.sessionFor(bookId)
      const target = sessionId
        ? { kind: 'session', sessionId }
        : {
            kind: 'new_once',
            create: { cwd: bookDirOf(bookId), agentPreset: WRITER_PRESET },
          }
      const timing = { kind: 'daily', daily: { time, time_zone: 'Asia/Shanghai' } }
      const title = `墨台发布提醒 · ${meta.title}`.slice(0, 120)
      const prompt = [
        '[墨台发布提醒] 这是发布台生成的提醒，不是写作指令。',
        '读取当前书目录的 publish.json，按 plan 计算今天需要放进番茄存稿箱的章节、上传截止时间与当前存稿缓冲。',
        '用三行以内告诉作者：章节、截止、缓冲。',
        '不要修改任何文件，不要续写或改写正文。',
        '没有到期章节时只回：“今天没有要传的章节。”',
      ].join('\n')
      let scheduleId = current.reminder.scheduleId
      if (scheduleId) {
        try {
          const viewed = await schedule.view({ id: scheduleId })
          if (viewed.code !== undefined) {
            scheduleId = null
          } else {
            const edited = await schedule.edit({
              id: scheduleId,
              action: 'update',
              patch: { title, prompt, timing, target },
            })
            // Update conflicts / misses are values too; recreate rather than keep a
            // ledger pointing at a task that is not there.
            if (edited.code !== undefined) scheduleId = null
          }
        } catch {
          scheduleId = null
        }
      }
      if (!scheduleId) {
        let created: { id?: string }
        try {
          created = await schedule.create({ title, prompt, timing, target })
        } catch (cause) {
          // The bound writing session may have gone away since it was recorded; a
          // reminder still needs a home, so fall back to a fresh one-shot session.
          if (target.kind !== 'session') throw cause
          created = await schedule.create({
            title,
            prompt,
            timing,
            target: { kind: 'new_once', create: { cwd: bookDirOf(bookId), agentPreset: WRITER_PRESET } },
          })
        }
        scheduleId = created.id ?? null
      }
      if (!scheduleId) throw new MotaiError('unavailable', '自动化任务没有返回 id', 503)
      return publishReply(service.savePublishReminder({ bookId, enabled: true, time, scheduleId }))
    }),

    route('POST', '/chapter/move', async (request) => {
      const body = await readJson(request)
      return service.moveChapter({
        bookId: requiredString(body, 'bookId', 80),
        chapterId: requiredString(body, 'chapterId', 400),
        volume: requiredString(body, 'volume', 60),
      })
    }),

    route('POST', '/volume/rename', async (request) => {
      const body = await readJson(request)
      return service.renameVolume({
        bookId: requiredString(body, 'bookId', 80),
        volume: requiredString(body, 'volume', 60),
        title: typeof body.title === 'string' ? body.title : '',
      })
    }),

    route('POST', '/volume/delete', async (request) => {
      const body = await readJson(request)
      return service.deleteVolume({
        bookId: requiredString(body, 'bookId', 80),
        volume: requiredString(body, 'volume', 60),
        mergeInto: optionalString(body, 'mergeInto', 60),
      })
    }),

    route('POST', '/chapter/place', async (request) => {
      const body = await readJson(request)
      const index = Number(body.index)
      if (!Number.isInteger(index) || index < 0 || index > 100000) {
        throw invalid('index must be a non-negative integer')
      }
      return service.moveChapterTo({
        bookId: requiredString(body, 'bookId', 80),
        chapterId: requiredString(body, 'chapterId', 400),
        volume: requiredString(body, 'volume', 60),
        index,
      })
    }),

    route('POST', '/chapter/reorder', async (request) => {
      const body = await readJson(request)
      const delta = body.delta === -1 ? -1 : 1
      return service.reorderChapter({
        bookId: requiredString(body, 'bookId', 80),
        chapterId: requiredString(body, 'chapterId', 400),
        delta,
      })
    }),

    route('POST', '/chapter/renumber', async (request) => {
      const body = await readJson(request)
      return service.renumberChapters({
        bookId: requiredString(body, 'bookId', 80),
        volume: optionalString(body, 'volume', 60),
      })
    }),

    route('GET', '/version/list', async (_request, url) => {
      const bookId = query(url, 'bookId')
      await service.readBook(bookId)
      const dir = bookDirOf(bookId)
      const repo = await isRepo(dir)
      const limit = Number(url.searchParams.get('limit') ?? '30')
      const versions = repo ? await listSnapshots(dir, limit) : []
      return { versions, isRepo: repo } satisfies SnapshotListResult
    }),

    route('POST', '/version/create', async (request) => {
      const body = await readJson(request)
      const bookId = requiredString(body, 'bookId', 80)
      await service.readBook(bookId)
      const reason = optionalString(body, 'reason', 200)?.trim()
      const snapshot = await commitSnapshot(
        bookDirOf(bookId),
        reason && reason.length > 0 ? reason : '手动快照',
      )
      return { version: snapshot }
    }),

    route('POST', '/version/restore', async (request) => {
      const body = await readJson(request)
      const bookId = requiredString(body, 'bookId', 80)
      const ref = requiredString(body, 'ref', 80)
      await service.readBook(bookId)
      const snapshot = await restoreSnapshot(bookDirOf(bookId), ref)
      return { version: snapshot }
    }),

    route('POST', '/write-request', async (request) => {
      const body = await readJson(request)
      return promptWriter({
        bookId: requiredString(body, 'bookId', 80),
        chapterId: optionalString(body, 'chapterId', 400),
        mode: modeOf(body),
        instruction: optionalString(body, 'instruction', 2000),
        selection: optionalString(body, 'selection', 4000),
        quotes: quoteListOf(body),
        sessionId: optionalString(body, 'sessionId', 120),
      })
    }),

    /**
     * Start the opening-guide task for a book the wizard created.
     *
     * Separate from `/write-request`: that route speaks about a chapter, and this
     * task has no chapter. It reads `.motai/guide.json` so the call can be retried
     * after a failed session without losing the author's answers.
     */
    route('POST', '/guide/start', async (request) => {
      const body = await readJson(request)
      const bookId = requiredString(body, 'bookId', 80)
      const content = await buildGuidePrompt(bookId)
      const sent = await sendToSession({
        bookId,
        slot: 'write',
        content,
        label: 'opening guide',
      })
      return { sessionId: sent.sessionId, requestId: sent.requestId }
    }),

    /**
     * Everything both model pickers need: the catalog, the default, and this book.
     *
     * `bookId` is optional so the settings page can read the same shape without
     * pretending to be a book (its `book` is then always null).
     *
     * One route, two verbs. The Host's fetch registry refuses a second registration
     * for the same **path** (`exact Fetch route "/api/motai/models" is already
     * registered`), and the refusal fails the whole plugin activation — so the verb
     * is dispatched here instead of registering `route('GET')` + `route('POST')`.
     */
    {
      path: `${API_PREFIX}/models`,
      methods: ['GET', 'POST'],
      requestBody: 'buffered',
      async fetch(request: Request): Promise<Response> {
        try {
          const data =
            request.method === 'GET'
              ? await catalogFor(new URL(request.url).searchParams.get('bookId') ?? null)
              : await pinBookModel(await readJson(request))
          return json({ ok: true, data } satisfies ApiResult<unknown>)
        } catch (cause) {
          return failure(cause)
        }
      },
    },

    /**
     * What the writing session answered last, so the panel can show it in place.
     * Read-only and best-effort: no store, no live session, or no answer yet all
     * come back as an empty receipt.
     */
    route('GET', '/session/receipt', async (_request, url) => {
      const bookId = query(url, 'bookId')
      await service.readBook(bookId)
      const sessionId = await service.sessionFor(bookId)
      if (!sessionId) return { sessionId: null, text: '', truncated: false }
      // Optional: the analysis views ask without one and want "the last answer".
      const requestId = url.searchParams.get('requestId') ?? ''
      // With an id the answer belongs to that request; without one this stays the
      // legacy "whatever was answered last" (the analysis views read it that way).
      if (requestId) return { sessionId, ...answerOf(sessionId, requestId) }
      return { sessionId, ...lastAnswer(sessionId) }
    }),

    /** Whether the writing session is busy, so the panel can say "queued" honestly. */
    route('GET', '/session/state', async (_request, url) =>
      sessionStateOf(query(url, 'bookId')),
    ),

    /**
     * What the book's two sessions are blocked on: the writing one and the
     * analysis one. Each entry carries the questions when this Host saw the call,
     * or only `kind` when it learned about it from `/session/state`.
     */
    route('GET', '/session/pending', async (_request, url) =>
      pendingViewSetOf(query(url, 'bookId')),
    ),

    /** Answer a continued `ask_user_question`; the reply is steered into the Session. */
    route('POST', '/session/answer', async (request) => answerPending(await readJson(request))),

    /* ----------------------------- analysis pass ---------------------------- */

    /**
     * Disk facts plus the live block. The live block only exists while this Host
     * watches the run's Session; after a restart it is null and the panel says so
     * instead of resurrecting a position it no longer knows.
     */
    route('GET', '/analysis/status', async (_request, url) => {
      const bookId = query(url, 'bookId')
      const status = await service.analysisStatus(bookId)
      if (status.runId === null) return status
      const run = await service.analysisRun(bookId, status.runId)
      if (run === null) return status
      return { ...status, live: liveOf(run.sessionId, run.runId) }
    }),

    route('GET', '/analysis/coverage', async (_request, url) =>
      service.analysisCoverage(query(url, 'bookId')),
    ),

    /** Last answer of the analysis Session; the result view shows it beside the report. */
    route('GET', '/analysis/receipt', async (_request, url) => {
      const bookId = query(url, 'bookId')
      await service.readBook(bookId)
      const sessionId = await service.sessionFor(bookId, 'analysis')
      if (!sessionId) return { sessionId: null, text: '', truncated: false }
      return { sessionId, ...lastAnswer(sessionId) }
    }),

    route('POST', '/analysis/start', async (request) =>
      startAnalysisRun(await readJson(request)),
    ),

    route('POST', '/analysis/continue', async (request) =>
      continueAnalysisRun(await readJson(request)),
    ),

    /**
     * Stop means stop: mark the run, then end the Session's turn. Without the
     * second half the Agent keeps writing staged files behind a pane that already
     * says "stopped". A Session that ended on its own has nothing to cancel, and
     * that failure must not undo the mark.
     */
    route('POST', '/analysis/cancel', async (request) => {
      const body = await readJson(request)
      const bookId = requiredString(body, 'bookId', 80)
      const runId = requiredString(body, 'runId', 60)
      const run = await service.analysisRun(bookId, runId)
      const cancelled = await service.cancelAnalysis(bookId, runId)
      if (run !== null) {
        try {
          await sessionControllerOf()?.cancel?.({ sessionId: run.sessionId })
        } catch (cause) {
          console.warn(
            '[motai] analysis cancel could not stop the Session:',
            cause instanceof Error ? cause.message : cause,
          )
        }
      }
      return cancelled
    }),

    route('GET', '/analysis/staged', async (_request, url) =>
      service.readAnalysisStaged(
        query(url, 'bookId'),
        query(url, 'runId'),
        query(url, 'path'),
      ),
    ),

    /**
     * Apply the selected staged documents, then snapshot once.
     *
     * The commit belongs here rather than in `core/service.ts`: the service must not
     * import `host/git.ts`. A failed commit never fails the apply — the files are
     * already written, and the version panel is the only thing that would notice.
     */
    route('POST', '/analysis/apply', async (request) => {
      const body = await readJson(request)
      const bookId = requiredString(body, 'bookId', 80)
      const runId = requiredString(body, 'runId', 60)
      const paths = Array.isArray(body.paths)
        ? body.paths.filter((path): path is string => typeof path === 'string')
        : []
      if (paths.length === 0) throw invalid('paths is required')
      if (paths.length > 500) throw invalid('too many paths')
      const run = await service.analysisRun(bookId, runId)
      const result = await service.applyAnalysis(bookId, runId, paths)
      let commit: string | null = null
      if (result.applied > 0 && run) {
        const subject = `分析：${ANALYSIS_LAYER_LABEL[run.layer]} ${chapterRangeLabel(run)}`
        commit = await commitSnapshot(bookDirOf(bookId), subject)
          .then((snapshot) => snapshot?.short ?? null)
          .catch(() => null)
      }
      return { ...result, commit }
    }),

    route('POST', '/analysis/discard', async (request) => {
      const body = await readJson(request)
      await service.discardAnalysis(
        requiredString(body, 'bookId', 80),
        requiredString(body, 'runId', 60),
      )
      return { discarded: true }
    }),

    /* ------------------------------ 制作（P0–P2） ------------------------------ */

    route('GET', '/prod/list', async (_request, url) =>
      service.listProductions(query(url, 'bookId'))),

    route('GET', '/prod/meta', async (_request, url) =>
      service.readProduction(query(url, 'bookId'), query(url, 'productionId'))),

    route('GET', '/prod/items', async (_request, url) =>
      service.listProdItems(query(url, 'bookId'), query(url, 'productionId'))),

    route('GET', '/prod/item', async (_request, url) =>
      service.readProdItem(query(url, 'bookId'), query(url, 'productionId'), query(url, 'path'))),

    route('GET', '/prod/prompt', async (_request, url) =>
      service.readProdPrompt(query(url, 'bookId'), query(url, 'productionId'), query(url, 'path'))),

    route('GET', '/prod/takes', async (_request, url) =>
      service.listProdTakes(query(url, 'bookId'), query(url, 'productionId'), query(url, 'path'))),

    route('GET', '/prod/assets', async (_request, url) => service.listAssets(query(url, 'bookId'))),

    route('GET', '/prod/stale', async (_request, url) =>
      service.prodStaleReport(query(url, 'bookId'), query(url, 'productionId'))),

    bytesRoute('/prod/media', async (url) => {
      const bookId = query(url, 'bookId')
      const rel = assertMediaPath(query(url, 'path'))
      const bytes = await nodeBookRepo.readBytes(join(bookDirOf(bookId), rel))
      if (bytes === null) throw notFound(`media not found: ${rel}`)
      // `Uint8Array<ArrayBufferLike>` 在 TS 5.7 的 BodyInit 里过不了，运行时完全合法。
      return new Response(bytes as unknown as BodyInit, {
        headers: {
          'content-type': mediaTypeOf(rel),
          'cache-control': 'no-store',
        },
      })
    }),

    route('POST', '/prod/create', async (request) => {
      const body = await readJson(request)
      // 两种入口：给 `preset`（内置形态的 id）或直接给整份 `form`（自定义形态）。
      const presetId = optionalString(body, 'preset', 32)
      const form = body.form !== undefined ? normalizeForm(body.form) : presetId ? presetForm(presetId) : null
      if (form === null) throw invalid('form or a known preset is required')
      const id = optionalString(body, 'id', 24)
      return service.createProduction(requiredString(body, 'bookId', 80), {
        ...(id ? { id } : {}),
        title: requiredString(body, 'title', 120),
        form,
      })
    }),

    route('POST', '/prod/item/save', async (request) => {
      const body = await readJson(request)
      // 出处只能整体绑定或解除；单独写路径/指纹会留下"路径对、哈希错"的半坏条目。
      if (body.source !== undefined || body.sourceHash !== undefined) {
        throw invalid('source cannot be written directly; use `link` or `unlink`')
      }
      const fields = stringRecordOf(body, 'fields')
      const link = sourceInputOf(body, 'link')
      const status = body.status === 'approved' ? 'approved' : body.status === 'draft' ? 'draft' : undefined
      return service.saveProdItem(
        requiredString(body, 'bookId', 80),
        requiredString(body, 'productionId', 24),
        requiredString(body, 'path', 400),
        {
          ...(optionalString(body, 'title', 200) ? { title: optionalString(body, 'title', 200)! } : {}),
          ...(fields ? { fields } : {}),
          ...(typeof body.body === 'string' ? { body: body.body } : {}),
          ...(status ? { status } : {}),
          ...(link ? { link } : {}),
          ...(body.unlink === true ? { unlink: true } : {}),
          ...(optionalString(body, 'etag', 40) ? { etag: optionalString(body, 'etag', 40)! } : {}),
        },
      )
    }),

    route('POST', '/prod/item/create', async (request) => {
      const body = await readJson(request)
      const from = sourceInputOf(body, 'from')
      return service.createProdItem(
        requiredString(body, 'bookId', 80),
        requiredString(body, 'productionId', 24),
        optionalString(body, 'parent', 300) ?? '',
        {
          title: optionalString(body, 'title', 200) ?? '',
          ...(from ? { from } : {}),
        },
      )
    }),

    route('POST', '/prod/item/move', async (request) => {
      const body = await readJson(request)
      const to = Number(body.to)
      if (!Number.isInteger(to) || to < 1 || to > 5000) throw invalid('to must be a small positive integer')
      return service.moveProdItem(
        requiredString(body, 'bookId', 80),
        requiredString(body, 'productionId', 24),
        requiredString(body, 'path', 400),
        to,
      )
    }),

    route('POST', '/prod/item/delete', async (request) => {
      const body = await readJson(request)
      await service.deleteProdItem(
        requiredString(body, 'bookId', 80),
        requiredString(body, 'productionId', 24),
        requiredString(body, 'path', 400),
      )
      return { deleted: true }
    }),

    route('POST', '/prod/scene/delete', async (request) => {
      const body = await readJson(request)
      return service.deleteProdScene(
        requiredString(body, 'bookId', 80),
        requiredString(body, 'productionId', 24),
        requiredString(body, 'dir', 200),
      )
    }),

    route('POST', '/prod/asset/save', async (request) => {
      const body = await readJson(request)
      const type = requiredString(body, 'type', 20)
      if (!['cast', 'scene', 'prop', 'style', 'voice'].includes(type)) {
        throw invalid(`unknown asset type: ${type}`)
      }
      const refs = Array.isArray(body.refs)
        ? body.refs.filter((ref): ref is string => typeof ref === 'string')
        : []
      return service.saveAsset(requiredString(body, 'bookId', 80), requiredString(body, 'id', 200), {
        title: requiredString(body, 'title', 120),
        type: type as 'cast' | 'scene' | 'prop' | 'style' | 'voice',
        refs,
        license: optionalString(body, 'license', 200) ?? '',
        body: typeof body.body === 'string' ? body.body : '',
        ...(optionalString(body, 'source', 200) ? { source: optionalString(body, 'source', 200)! } : {}),
      })
    }),

    route('POST', '/prod/media/upload', async (request) => {
      const body = await readJson(request)
      const uploadId = requiredString(body, 'uploadId', 40).toLowerCase()
      const index = Number(body.index)
      if (!Number.isInteger(index) || index < 0 || index > 4096) {
        throw invalid('index must be a small non-negative integer')
      }
      if (index === 0) void sweepStaged(library).catch(() => undefined)
      const staged = await appendChunk(
        library,
        uploadId,
        index,
        base64Bytes(body, 'contentBase64', IMPORT_CHUNK_BYTES),
        ASSET_MEDIA_MAX_BYTES,
      )
      if (body.last !== true) return { ...staged, done: false }
      const bytes = await readStaged(library, uploadId)
      const name = requiredString(body, 'name', 200)
      try {
        const put = await service.putAssetMedia(requiredString(body, 'bookId', 80), name, bytes)
        return { ...put, done: true }
      } finally {
        await dropStaged(library, uploadId).catch(() => undefined)
      }
    }),
  ]

  bindTurnSnapshots()
  bindAnalysisLive()

  // `motai/write-proposal` cards: a big rewrite is shown before it lands on disk. The
  // action-cards service is optional, so a profile without it keeps working unchanged.
  const cards = actionCardsOf((name) => (typeof ctx.get === 'function' ? ctx.get(name) : undefined))
  if (cards) {
    ctx.effect(() => {
      const dispose = registerWriteProposal({
        cards,
        serviceFor,
        libraryOfCwd: (cwd) => libraryOfCwd(nodeBookRepo, cwd),
        bookDir: (root, bookId) => join(root, bookId),
        snapshot: commitSnapshot,
      })
      return () => dispose?.()
    })
  }

  ctx.effect(() => {
    const dispose = routes.map((entry) =>
      ctx.connection.fetch.register({
        ...entry,
        async fetch(request: Request): Promise<Response> {
          try {
            ensureLibrary()
          } catch (cause) {
            console.warn('[motai] library refresh failed:', cause instanceof Error ? cause.message : cause)
          }
          return entry.fetch(request)
        },
      }),
    )
    return () => {
      for (const release of dispose) release()
    }
  })
}
