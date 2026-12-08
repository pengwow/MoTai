/**
 * Host half entry: wires the book service to the gated `/api/motai/*` routes.
 *
 * Scope (M2): bookshelf, volume/chapter tree, chapter read/save with an optimistic
 * `etag`, the writing workspace/session binding, and the trigger that hands a
 * writing request to the `motai-writer` agent. Snapshots and exports follow in M3.
 */
import { Buffer } from 'node:buffer'
import { join } from 'node:path'
import type {
  ApiResult,
  ApiVerb,
  BeatsContent,
  ChapterStatus,
  ExportScope,
  HealthReport,
  ImportPreview,
  LoreLevel,
  OpenSessionResult,
  SnapshotListResult,
  WriteMode,
  WriteRequestResult,
} from '../core/types'
import { IMPORT_CHUNK_BYTES, IMPORT_MAX_BYTES, REQUEST_MAX_BYTES } from '../core/types'
import { previewManuscript } from '../core/import'
import { REWRITE_CLOSE, REWRITE_OPEN } from '../core/rewrite'
import { MotaiError } from '../core/errors'
import { MotaiService, STATE_DOC_FILES, type StateDocName } from '../core/service'
import { nodeBookRepo } from './repo'
import { createStatePort } from './state'
import { libraryRoot } from './paths'
import { commitSnapshot, ensureRepo, isRepo, listSnapshots, restoreSnapshot } from './git'
import { appendChunk, dropStaged, readStaged, sweepStaged } from './upload'
import { actionCardsOf, registerWriteProposal } from './proposal'

/** The only Host service this bundle requires. */
export const inject = ['connection']

const VERSION = '0.20.0'
const API_PREFIX = '/api/motai'
/** The agent preset that writes in a book (declared by this bundle's patch). */
const WRITER_PRESET = 'motai-writer'
const VERBS: ApiVerb[] = ['GET', 'POST']

const CAPABILITIES = [
  'storageDomain',
  'tools',
  'sessionController',
  'subprocess',
  'workspaceRegistry',
  'actionCards',
  'systemPrompt',
  'workspaceChanges',
] as const

interface FetchRoute {
  path: string
  methods: ApiVerb[]
  requestBody: 'buffered' | 'streaming'
  fetch(request: Request): Promise<Response>
}

interface WorkspaceRegistryLike {
  resolveByPath(path: string): Promise<{ id: string } | undefined>
  create(path: string, title?: string): Promise<{ id: string }>
}

interface SessionControllerLike {
  create(input: { cwd?: string; agentPreset?: string }): Promise<{ sessionId: string }>
  prompt(
    request: {
      requestId: string
      sessionId: string
      mode: 'queue' | 'steer'
      content: Array<{ type: 'text'; text: string }>
    },
    signal: AbortSignal,
  ): Promise<unknown>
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

/** How much of an answer the panel receives; a review is long but bounded. */
const RECEIPT_MAX_BYTES = 24 * 1024

interface HostContext {
  connection: { fetch: { register(route: FetchRoute): () => void } }
  effect(run: () => (() => void) | void): () => void
  get?(name: string): unknown
  on?<T>(name: string, listener: (payload: T) => unknown): unknown
}

/** Payload of `agent/turn-stopping` as far as snapshots need it. */
interface TurnStoppingPayload {
  agent?: { id: string; session?: { header?: { cwd?: string } } }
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

function invalid(message: string): MotaiError {
  return new MotaiError('invalid_argument', message, 400)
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

function query(url: URL, key: string): string {
  const value = url.searchParams.get(key)
  if (!value) throw invalid(`${key} is required`)
  return value
}

function localeOf(body: Record<string, unknown>): 'zh' | 'en' {
  return body.locale === 'en' ? 'en' : 'zh'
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
  const library = libraryRoot()
  const service = new MotaiService(
    nodeBookRepo,
    createStatePort(nodeBookRepo, library),
    library,
  )

  const hasService = (name: string): boolean => {
    try {
      return typeof ctx.get === 'function' ? Boolean(ctx.get(name)) : false
    } catch {
      return false
    }
  }

  const health = (): HealthReport => ({
    version: VERSION,
    api: { prefix: API_PREFIX, verbs: VERBS },
    capabilities: Object.fromEntries(
      CAPABILITIES.map((name) => [name, hasService(name)]),
    ),
    libraryRoot: library,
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

  const bookDirOf = (bookId: string): string => join(library, bookId)

  /** Snapshot failures must never break editing or an agent turn; the log keeps the reason. */
  const trySnapshot = async (bookId: string, subject: string): Promise<void> => {
    try {
      await commitSnapshot(bookDirOf(bookId), subject)
    } catch (cause) {
      console.warn(`[motai] snapshot failed for ${bookId}:`, cause instanceof Error ? cause.message : cause)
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
        const book = await service.bookFromDir(cwd)
        if (!book) return
        if (!(await service.readSettings()).snapshotPerTurn) return
        // Books created before versioning existed get their repository here, on the
        // first agent turn that changes them; nothing else in the profile is touched.
        const turn = typeof payload.turn === 'number' ? payload.turn : 0
        await trySnapshot(book.id, `第 ${turn} 轮（Agent）`)
      } catch (cause) {
        console.warn('[motai] turn snapshot skipped:', cause instanceof Error ? cause.message : cause)
      }
    })
  }

  const ensureWorkspace = async (bookId: string): Promise<OpenSessionResult> => {
    const registry = serviceOf<WorkspaceRegistryLike>('workspaceRegistry')
    if (!registry) {
      throw new MotaiError('unavailable', 'workspaceRegistry is unavailable in this profile', 503)
    }
    const meta = await service.readBook(bookId)
    const dir = join(library, bookId)
    const existing = await registry.resolveByPath(dir)
    const workspace = existing ?? (await registry.create(dir, meta.title))
    const workspaceCreated = !existing
    const session = await ensureSession(bookId)
    return { workspaceId: workspace.id, workspaceCreated, ...session }
  }

  /**
   * The writing session bound to this book. The mapping is the plugin's own
   * bookkeeping (§9.3 `bookSessions`) because a linked bundle cannot use the
   * domain tables; the Session itself stays authoritative.
   */
  const ensureSession = async (
    bookId: string,
  ): Promise<{ sessionId: string; sessionCreated: boolean }> => {
    const controller = serviceOf<SessionControllerLike>('sessionController')
    if (!controller) {
      throw new MotaiError('unavailable', 'sessionController is unavailable in this profile', 503)
    }
    await service.readBook(bookId)
    const stored = await service.sessionFor(bookId)
    if (stored) return { sessionId: stored, sessionCreated: false }
    const created = await controller.create({
      cwd: join(library, bookId),
      agentPreset: WRITER_PRESET,
    })
    await service.bindSession(bookId, created.sessionId)
    return { sessionId: created.sessionId, sessionCreated: true }
  }

  /** Stable machine code of a Remote failure, without importing the error class. */
  const codeOf = (cause: unknown): string => {
    const code = (cause as { code?: unknown } | undefined)?.code
    return typeof code === 'string' ? code : ''
  }

  const modeOf = (body: Record<string, unknown>): WriteMode => {
    if (body.mode === 'review') return 'review'
    if (body.mode === 'rewrite') return 'rewrite'
    if (body.mode === 'beats') return 'beats'
    return 'continue'
  }

  const MODE_LABEL: Record<WriteMode, string> = {
    continue: '接着往下写这一章',
    review: '严格审这一章，只给问题清单',
    rewrite: '改写选中的片段',
    beats: '先把这一章的细纲写出来',
  }

  /** Assemble the instruction the writing agent receives (§12.4 budgets, trimmed for M2). */
  const buildWritePrompt = async (input: {
    bookId: string
    chapterId?: string
    mode: WriteMode
    instruction?: string
    selection?: string
  }): Promise<string> => {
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
    const [outline, progress, lore] = await Promise.all([
      service.readDoc(input.bookId, 'outline'),
      service.readDoc(input.bookId, 'progress'),
      service.loreIndex(input.bookId, settings.contextBudgetBytes),
    ])
    const trimTail = (text: string | null, maxChars: number): string => {
      if (!text) return ''
      const body = text.trim()
      return body.length > maxChars ? `…${body.slice(-maxChars)}` : body
    }
    const beats = current ? await service.readBeats(input.bookId, current.id) : null
    const lines = [
      `【写作任务】${MODE_LABEL[input.mode]}`,
      '',
      `书：《${meta.title}》`,
      current
        ? `当前章：${current.id}（${current.title}，${current.words} 字，${current.status === 'done' ? '已完成' : '草稿'}）`
        : '当前章：未指定，请先用 motai_structure 的 tree 确认要写哪一章',
      recent.length > 0 ? `前文章节：\n${recent.join('\n')}` : '',
      input.instruction?.trim() ? `作者要求：${input.instruction.trim()}` : '',
      input.selection?.trim()
        ? `选中片段（属于当前章）：\n<<<\n${input.selection.trim()}\n>>>`
        : '',
      outline?.content.trim() ? `大纲（前 4000 字）：\n${outline.content.trim().slice(0, 4000)}` : '',
      beats?.exists
        ? `本章细纲（${beats.path}，先按它写）：\n${beats.content.trim().slice(0, 4000)}`
        : beats
          ? `本章细纲：还没有，需要时写到 ${beats.path}（5–8 个 beat，一个 beat 一行）`
          : '',
      progress?.content.trim() ? `最近进度：\n${trimTail(progress.content, 1200)}` : '',
      lore.trim().length > 0 ? `资料索引（按分组，显示级别决定详细度；需要细节请 motai_lore read）：\n${lore}` : '',
      '',
      input.mode === 'continue'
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
        ? `只做细纲：把 5–8 个 beat 写进 ${beats?.path ?? 'setting/beats/<卷>/<章文件名>.md'}（每行 \`- beat：目标 / 冲突 / 转折 / 结尾钩子\`），不要动正文，写完停手等作者确认。`
        : input.mode === 'rewrite'
          ? '只交这一个片段：不写文件、不追加进度、不改角色状态。'
          : '按 motai-workflow 的步骤做：先用 motai_context 读需要的大纲/进度/角色状态，正文用文件工具直接改当前章的 .md，',
      input.mode === 'beats' || input.mode === 'rewrite'
        ? ''
        : '改完用 motai_context append 往 progress 追加一行进展（人物有变化时也追加 characterStates）；只动当前章。',
    ]
    return lines.filter((line) => line !== '').join('\n')
  }

  const promptWriter = async (
    input: {
      bookId: string
      chapterId?: string
      mode: WriteMode
      instruction?: string
      selection?: string
      sessionId?: string
    },
  ): Promise<WriteRequestResult> => {
    const controller = serviceOf<SessionControllerLike>('sessionController')
    if (!controller) {
      throw new MotaiError('unavailable', 'sessionController is unavailable in this profile', 503)
    }
    const content = await buildWritePrompt(input)
    const explicit = input.sessionId?.trim()
    let sessionId = explicit ?? (await ensureSession(input.bookId)).sessionId
    const requestId = `motai-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
    const send = async (target: string): Promise<void> => {
      await controller.prompt(
        {
          requestId,
          sessionId: target,
          mode: 'queue',
          content: [{ type: 'text', text: content }],
        },
        AbortSignal.timeout(15_000),
      )
    }
    try {
      await send(sessionId)
    } catch (cause) {
      if (codeOf(cause) !== 'session/not-found') {
        const reason = cause instanceof Error ? cause.message : String(cause)
        throw new MotaiError('unavailable', `writing session refused the request: ${reason}`, 503)
      }
      // The bound Session was archived or deleted: forget it and open a fresh one.
      await service.clearSession(input.bookId)
      sessionId = (await ensureSession(input.bookId)).sessionId
      await send(sessionId)
    }
    return { sessionId, requestId, mode: input.mode }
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

  const routes: FetchRoute[] = [
    route('GET', '/health', async () => health()),

    route('GET', '/state', async () => service.state()),

    route('POST', '/settings/save', async (request) => {
      const body = await readJson(request)
      return service.saveSettings({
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
      })
    }),

    route('GET', '/book/tree', async (_request, url) =>
      service.readTree(query(url, 'bookId')),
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
      return appendChunk(
        library,
        uploadId,
        index,
        base64Bytes(body, 'contentBase64', IMPORT_CHUNK_BYTES),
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
      })
    }),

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

    route('POST', '/session/open', async (request) => {
      const body = await readJson(request)
      return ensureWorkspace(requiredString(body, 'bookId', 80))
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

    route('GET', '/lore/index', async (_request, url) => {
      const bookId = query(url, 'bookId')
      return { index: await service.loreIndex(bookId), entries: (await service.listLore(bookId)).length }
    }),

    route('GET', '/doc', async (_request, url) => {
      const bookId = query(url, 'bookId')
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

    route('POST', '/doc/save', async (request) => {
      const body = await readJson(request)
      const content = body.content
      if (typeof content !== 'string') throw invalid('content must be a string')
      const written = await service.writeDoc(
        requiredString(body, 'bookId', 80),
        docOf(body, 'doc'),
        content,
      )
      return { doc: written.doc, path: written.path, words: written.words }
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
        sessionId: optionalString(body, 'sessionId', 120),
      })
    }),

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
      return { sessionId, ...lastAnswer(sessionId) }
    }),
  ]

  bindTurnSnapshots()

  // `motai/write-proposal` cards: a big rewrite is shown before it lands on disk. The
  // action-cards service is optional, so a profile without it keeps working unchanged.
  const cards = actionCardsOf((name) => (typeof ctx.get === 'function' ? ctx.get(name) : undefined))
  if (cards) {
    ctx.effect(() => {
      const dispose = registerWriteProposal({
        cards,
        service,
        bookDir: bookDirOf,
        snapshot: commitSnapshot,
      })
      return () => dispose?.()
    })
  }

  ctx.effect(() => {
    const dispose = routes.map((entry) => ctx.connection.fetch.register(entry))
    return () => {
      for (const release of dispose) release()
    }
  })
}
