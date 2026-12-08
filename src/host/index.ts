/**
 * Host half entry: wires the book service to the gated `/api/motai/*` routes.
 *
 * Scope (M1): bookshelf, volume/chapter tree, chapter read/save with an optimistic
 * `etag`, optional workspace creation for the writing session. Agent integration,
 * snapshots and exports follow in M2/M3.
 */
import { homedir } from 'node:os'
import { join } from 'node:path'
import type {
  ApiResult,
  ApiVerb,
  ChapterStatus,
  HealthReport,
  OpenSessionResult,
} from '../core/types'
import { REQUEST_MAX_BYTES } from '../core/types'
import { MotaiError } from '../core/errors'
import { MotaiService } from '../core/service'
import { nodeBookRepo } from './repo'
import { createStatePort } from './state'

/** The only Host service this bundle requires. */
export const inject = ['connection']

const VERSION = '0.2.0'
const API_PREFIX = '/api/motai'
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

interface HostContext {
  connection: { fetch: { register(route: FetchRoute): () => void } }
  effect(run: () => (() => void) | void): () => void
  get?(name: string): unknown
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

/* --------------------------------- plugin --------------------------------- */

export function apply(ctx: HostContext) {
  const libraryRoot =
    process.env.MOTAI_LIBRARY?.trim() || join(homedir(), 'Documents', 'MoTai')
  const service = new MotaiService(
    nodeBookRepo,
    createStatePort(nodeBookRepo, libraryRoot),
    libraryRoot,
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
    libraryRoot,
    spikes: {
      S1: 'unverified',
      S2: 'unverified',
      S3: 'ok',
      S4: 'pending',
      S5: 'pending',
      S6: 'pending',
    },
  })

  const ensureWorkspace = async (bookId: string): Promise<OpenSessionResult> => {
    const registry = (typeof ctx.get === 'function'
      ? ctx.get('workspaceRegistry')
      : undefined) as WorkspaceRegistryLike | undefined
    if (!registry) {
      throw new MotaiError(
        'unavailable',
        'workspaceRegistry is unavailable in this profile',
        503,
      )
    }
    const meta = await service.readBook(bookId)
    const dir = join(libraryRoot, bookId)
    const existing = await registry.resolveByPath(dir)
    if (existing) return { workspaceId: existing.id, created: false }
    const workspace = await registry.create(dir, meta.title)
    return { workspaceId: workspace.id, created: true }
  }

  const routes: FetchRoute[] = [
    route('GET', '/health', async () => health()),

    route('GET', '/state', async () => service.state()),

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
      return service.createBook({
        title: requiredString(body, 'title', 200),
        author: optionalString(body, 'author', 200),
        locale: localeOf(body),
      })
    }),

    route('POST', '/book/update', async (request) => {
      const body = await readJson(request)
      return service.updateBook({
        bookId: requiredString(body, 'bookId', 80),
        title: optionalString(body, 'title', 200),
        author: optionalString(body, 'author', 200),
        summary: optionalString(body, 'summary', 2000),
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
  ]

  ctx.effect(() => {
    const dispose = routes.map((entry) => ctx.connection.fetch.register(entry))
    return () => {
      for (const release of dispose) release()
    }
  })
}
