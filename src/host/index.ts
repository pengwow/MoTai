/**
 * Host half of the MoTai bundle (skeleton).
 *
 * Scope today: prove M0 spikes S3 (gated `/api/motai/*` routes on the Web GUI
 * origin) and report which Host services the plugin can see. Books, chapters,
 * snapshots, tools and the agent preset land in M1/M2 — see
 * docs/specs/2026-12-08-motai-design-v0.3.md §8.2, §9, §12.
 *
 * Hard rule from the design: this directory is the only place that may touch the
 * Host `ctx`. The bundle is built to `index.js` with no runtime imports, so it
 * installs without dependencies.
 */
import type {
  ApiResult,
  ApiVerb,
  HealthReport,
  MotaiState,
  SpikeId,
  SpikeStatus,
} from '../core/types'

/** The only Host service the skeleton cannot work without. */
export const inject = ['connection']

const VERSION = '0.1.0-skeleton'
const API_PREFIX = '/api/motai'
const VERBS: ApiVerb[] = ['GET', 'POST']

/** Services the eventual implementation wants; reported so M0 can spot a gap. */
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

/** `ctx.connection.fetch.register` route shape (`docs/subsystems/web-server.md`). */
interface FetchRoute {
  path: string
  methods: ApiVerb[]
  requestBody: 'buffered' | 'streaming'
  fetch(request: Request): Promise<Response>
}

interface HostContext {
  connection: { fetch: { register(route: FetchRoute): () => void } }
  effect(run: () => (() => void) | void): () => void
  get?(name: string): unknown
}

const SPIKE_STATUS: Record<SpikeId, SpikeStatus> = {
  S1: 'unverified',
  S2: 'unverified',
  S3: 'ok',
  S4: 'pending',
  S5: 'pending',
  S6: 'pending',
}

const DEFAULT_STATE: MotaiState = {
  schemaVersion: VERSION,
  books: [],
  lastBookId: null,
  settings: {
    autosaveMs: 800,
    contextBudgetBytes: 32 * 1024,
    defaultExportFormat: 'md',
  },
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  })
}

function ok<T>(data: T): Response {
  return json({ ok: true, data } satisfies ApiResult<T>)
}

function fail(code: string, message: string, status: number): Response {
  return json({ ok: false, code, message } satisfies ApiResult<never>, status)
}

function hasService(ctx: HostContext, name: string): boolean {
  try {
    return typeof ctx.get === 'function' ? Boolean(ctx.get(name)) : false
  } catch {
    return false
  }
}

function route(
  path: string,
  methods: ApiVerb[],
  fetch: (request: Request) => Promise<Response>,
): FetchRoute {
  return { path, methods, requestBody: 'buffered', fetch }
}

export function apply(ctx: HostContext) {
  const health = (): HealthReport => ({
    version: VERSION,
    api: { prefix: API_PREFIX, verbs: VERBS },
    capabilities: Object.fromEntries(
      CAPABILITIES.map((name) => [name, hasService(ctx, name)]),
    ),
    spikes: SPIKE_STATUS,
  })

  const routes: FetchRoute[] = [
    route(`${API_PREFIX}/health`, ['GET'], async () => ok(health())),
    route(`${API_PREFIX}/state`, ['GET'], async () => ok(DEFAULT_STATE)),
    route(`${API_PREFIX}/ping`, ['POST'], async (request) => {
      const body = await request.text()
      if (body.length > 64 * 1024) {
        return fail('limit_exceeded', 'ping body exceeds 64 KiB', 413)
      }
      return ok({ method: request.method, bytes: body.length })
    }),
  ]

  ctx.effect(() => {
    const dispose = routes.map((entry) => ctx.connection.fetch.register(entry))
    return () => {
      for (const release of dispose) release()
    }
  })
}
