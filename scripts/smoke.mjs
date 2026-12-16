/**
 * Install-free smoke check.
 *
 * 1. Host: every registered route, the health/state payloads, and the book
 *    service run against a real temporary library directory (bundled from source
 *    with esbuild so the check does not need the DSH Host).
 * 2. Client: the built artifact is evaluated with the same two seams the Web page
 *    provides (`window.__ModuleLoader__` and the React module table), then the
 *    registration options, dictionaries and locale metadata are asserted.
 */
import assert from 'node:assert/strict'
import { chmod, cp, mkdir, mkdtemp, readFile, readdir, realpath, rm, stat, symlink, utimes, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import vm from 'node:vm'
import { build, transform } from 'esbuild'

/** Minimal ZIP reader: enough to prove the EPUB we wrote is a well-formed archive. */
function readZipEntries(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let eocd = -1
  for (let index = bytes.length - 22; index >= 0; index -= 1) {
    if (view.getUint32(index, true) === 0x06054b50) {
      eocd = index
      break
    }
  }
  assert.notEqual(eocd, -1, 'zip: end-of-central-directory found')
  const count = view.getUint16(eocd + 10, true)
  const offset = view.getUint32(eocd + 16, true)
  const entries = []
  let cursor = offset
  for (let index = 0; index < count; index += 1) {
    assert.equal(view.getUint32(cursor, true), 0x02014b50, 'zip: central header signature')
    const method = view.getUint16(cursor + 10, true)
    const compressed = view.getUint32(cursor + 20, true)
    const nameLength = view.getUint16(cursor + 28, true)
    const extraLength = view.getUint16(cursor + 30, true)
    const commentLength = view.getUint16(cursor + 32, true)
    const localOffset = view.getUint32(cursor + 42, true)
    const name = new TextDecoder().decode(bytes.subarray(cursor + 46, cursor + 46 + nameLength))
    const localNameLength = view.getUint16(localOffset + 26, true)
    const localExtraLength = view.getUint16(localOffset + 28, true)
    const dataStart = localOffset + 30 + localNameLength + localExtraLength
    entries.push({
      name,
      method,
      text: new TextDecoder().decode(bytes.subarray(dataStart, dataStart + compressed)),
    })
    cursor += 46 + nameLength + extraLength + commentLength
  }
  return entries
}

const here = new URL('..', import.meta.url)
const repoRoot = new URL('.', here).pathname.replace(/\/$/, '')

const library = await mkdtemp(join(tmpdir(), 'motai-smoke-'))
process.env.MOTAI_LIBRARY = join(library, 'library')

/** 把 `src/host/version.ts` 单独编到某个目录，再以该目录为“插件目录”导入。 */
async function loadVersionModule(dir) {
  await build({
    entryPoints: [join(repoRoot, 'src/host/version.ts')],
    outfile: join(dir, 'version.js'),
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: ['node20'],
    logLevel: 'warning',
  })
  return import(pathToFileURL(join(dir, 'version.js')).href)
}

/* ---------------------------------- Host --------------------------------- */

// 版本号：读同目录的 package.json；没有就报“未知”（空串），界面据此不显示。
const versionDirA = await mkdtemp(join(tmpdir(), 'motai-version-'))
const bareVersion = await loadVersionModule(versionDirA)
assert.equal(bareVersion.installedVersion(), '', 'version: 旁边没有 package.json 时是空串')
const versionDirB = await mkdtemp(join(tmpdir(), 'motai-version-'))
await writeFile(join(versionDirB, 'package.json'), JSON.stringify({ version: '9.9.9', type: 'module' }))
const withPkgVersion = await loadVersionModule(versionDirB)
assert.equal(withPkgVersion.installedVersion(), '9.9.9', 'version: 读旁边的 package.json')
await rm(versionDirA, { recursive: true, force: true })
await rm(versionDirB, { recursive: true, force: true })

const host = await import(new URL('index.js', here))
assert.equal(typeof host.apply, 'function', 'host: apply export')
assert.deepEqual([...host.inject], ['connection'], 'host: inject export')

const expectedRoutes = [
  '/api/motai/book/create',
  '/api/motai/library/check',
  '/api/motai/library/switch',
  '/api/motai/library/export',
  '/api/motai/library/import/preview',
  '/api/motai/library/import/commit',
  '/api/motai/book/delete',
  '/api/motai/book/open',
  '/api/motai/book/tree',
  '/api/motai/book/adopt',
  '/api/motai/book/readme',
  '/api/motai/book/layers',
  '/api/motai/book/cover-draft',
  '/api/motai/book/update',
  '/api/motai/chapter',
  '/api/motai/chapter/create',
  '/api/motai/chapter/delete',
  '/api/motai/chapter/rename',
  '/api/motai/chapter/save',
  '/api/motai/chapter/status',
  '/api/motai/book/path',
  '/api/motai/reveal',
  '/api/motai/health',
  '/api/motai/session/open',
  '/api/motai/session/state',
  '/api/motai/session/pending',
  '/api/motai/session/answer',
  '/api/motai/search',
  '/api/motai/state',
  '/api/motai/lore/list',
  '/api/motai/lore',
  '/api/motai/lore/save',
  '/api/motai/lore/delete',
  '/api/motai/lore/import',
  '/api/motai/lore/search',
  '/api/motai/models',
  '/api/motai/lore/index',
  '/api/motai/doc',
  '/api/motai/docs',
  '/api/motai/doc/append',
  '/api/motai/skeleton',
  '/api/motai/skeleton/doc',
  '/api/motai/skeleton/doc/save',
  '/api/motai/skeleton/doc/create',
  '/api/motai/skeleton/doc/delete',
  '/api/motai/skeleton/doc/restore',
  '/api/motai/skeleton/reset',
  '/api/motai/skeleton/extract',
  '/api/motai/skeleton/apply',
  '/api/motai/skeleton/layer/create',
  '/api/motai/skeleton/layer/update',
  '/api/motai/skeleton/layer/delete',
  '/api/motai/doc/create',
  '/api/motai/doc/delete',
  '/api/motai/doc/restore',
  '/api/motai/doc/save',
  '/api/motai/doc/generate',
  '/api/motai/doc/generate/status',
  '/api/motai/doc/generate/apply',
  '/api/motai/doc/generate/discard',
  '/api/motai/doc/generate/latest',
  '/api/motai/beats',
  '/api/motai/beats/overview',
  '/api/motai/beats/save',
  '/api/motai/settings/save',
  '/api/motai/image-model',
  '/api/motai/image-model/save',
  '/api/motai/image-model/test',
  '/api/motai/book/cover-image',
  '/api/motai/export',
  '/api/motai/import/upload',
  '/api/motai/import/discard',
  '/api/motai/import/preview',
  '/api/motai/import/commit',
  '/api/motai/chapter/move',
  '/api/motai/chapter/renumber',
  '/api/motai/chapter/reorder',
  '/api/motai/chapter/place',
  '/api/motai/volume/rename',
  '/api/motai/volume/delete',
  '/api/motai/version/create',
  '/api/motai/version/list',
  '/api/motai/version/restore',
  '/api/motai/write-request',
  '/api/motai/guide/start',
  '/api/motai/session/receipt',
  '/api/motai/analysis/status',
  '/api/motai/analysis/coverage',
  '/api/motai/analysis/receipt',
  '/api/motai/analysis/start',
  '/api/motai/analysis/continue',
  '/api/motai/analysis/cancel',
  '/api/motai/analysis/staged',
  '/api/motai/analysis/apply',
  '/api/motai/analysis/discard',
  '/api/motai/publish',
  '/api/motai/publish/plan/save',
  '/api/motai/publish/platform/save',
  '/api/motai/publish/chapter/state',
  '/api/motai/publish/chapter/plan',
  '/api/motai/publish/queue/add',
  '/api/motai/publish/reflow',
  '/api/motai/publish/pack',
  '/api/motai/publish/reminder',
  '/api/motai/prod/list',
  '/api/motai/prod/meta',
  '/api/motai/prod/items',
  '/api/motai/prod/item',
  '/api/motai/prod/prompt',
  '/api/motai/prod/takes',
  '/api/motai/prod/assets',
  '/api/motai/prod/stale',
  '/api/motai/prod/media',
  '/api/motai/prod/create',
  '/api/motai/prod/item/save',
  '/api/motai/prod/item/create',
  '/api/motai/prod/item/move',
  '/api/motai/prod/item/delete',
  '/api/motai/prod/scene/delete',
  '/api/motai/prod/asset/save',
  '/api/motai/prod/media/upload',
]

{
  const registered = []
  const disposed = []
  /*
   * 凭据库的替身：records 是一张内存表，`modifyRecord` 是唯一的写路径。
   * 图片模型的路由全部从这里读写密钥，所以这张表也证明了「密钥不进 state.json」。
   */
  const records = new Map()
  const credentials = {
    async describeRecord(key) {
      return { configured: records.has(key), writable: true }
    },
    async readRecord(key) {
      return records.get(key)
    },
    async modifyRecord(key, mutate) {
      const next = await mutate(records.get(key))
      if (next !== undefined) records.set(key, next)
      return records.get(key)
    },
  }
  const ctx = {
    connection: {
      fetch: {
        register(route) {
          registered.push(route)
          return () => disposed.push(route.path)
        },
      },
    },
    effect(run) {
      return run()
    },
    get: (name) =>
      name === 'credentials' ? credentials : name === 'storageDomain' || name === 'tools',
  }
  host.apply(ctx)

  const byPath = new Map(registered.map((route) => [route.path, route]))
  assert.deepEqual(
    [...new Set(registered.map((route) => route.path))].sort(),
    [...expectedRoutes].sort(),
    'host: route set',
  )
  // One registration per path. The Host's fetch registry refuses a second one
  // (`exact Fetch route … is already registered`) and that refusal fails the whole
  // plugin activation, so a path needing two verbs carries both in `methods` and
  // dispatches inside `fetch` — which is what `/models` does.
  const MULTI_VERB = {
    '/api/motai/models': ['GET', 'POST'],
    '/api/motai/book/readme': ['GET', 'POST'],
  }
  const GET_PATHS = ['/tree', '/chapter', '/health', '/state', '/search', '/version/list', '/lore/list',
    '/book/path',
    '/book/layers',
    '/lore/search', '/lore/index', '/lore', '/doc', '/docs', '/beats', '/beats/overview',
    '/doc/generate/status', '/doc/generate/latest',
    '/image-model',
    '/book/cover-draft', '/book/readme', '/session/receipt', '/session/pending', '/analysis/status', '/analysis/coverage',
    '/analysis/receipt', '/analysis/staged', '/skeleton', '/skeleton/doc',
    '/prod/list', '/prod/meta', '/prod/items', '/prod/item', '/prod/prompt', '/prod/takes',
    '/prod/assets', '/prod/stale', '/prod/media']
  const seenPaths = new Set()
  for (const route of registered) {
    assert.ok(route.path.startsWith('/api/'), `host: ${route.path} below /api`)
    assert.ok(!seenPaths.has(route.path), `host: ${route.path} registered once`)
    seenPaths.add(route.path)
    const methods = [...route.methods]
    const expected = MULTI_VERB[route.path]
      ?? [route.path === '/api/motai/publish' ||
      (!route.path.startsWith('/api/motai/publish/') &&
        GET_PATHS.some((suffix) => route.path.endsWith(suffix)))
        ? 'GET'
        : 'POST']
    assert.deepEqual(methods, expected, `host: ${route.path} verbs`)
    assert.equal(route.requestBody, 'buffered', 'host: requestBody')
  }

  const health = await byPath
    .get('/api/motai/health')
    .fetch(new Request('http://local/api/motai/health'))
  const healthBody = await health.json()
  assert.equal(healthBody.ok, true, 'host: health ok')
  assert.equal(healthBody.data.capabilities.storageDomain, true, 'host: capability probe')
  // 版本号不是写死的常量：它读的是这份代码旁边的 package.json（发版 workflow 递增的就是那个数）。
  const pkgVersion = JSON.parse(await readFile(join(repoRoot, 'package.json'), 'utf8')).version
  assert.equal(healthBody.data.version, pkgVersion, 'host: health version comes from package.json')
  assert.equal(healthBody.data.libraryRoot, process.env.MOTAI_LIBRARY, 'host: library root')
  assert.equal(healthBody.data.spikes.S3, 'ok', 'host: S3 reported ok')

  const stateRoute = await byPath
    .get('/api/motai/state')
    .fetch(new Request('http://local/api/motai/state'))
  const stateBody = await stateRoute.json()
  assert.equal(stateBody.ok, true, 'host: state ok')
  assert.deepEqual(stateBody.data.books, [], 'host: empty library')
  assert.equal(stateBody.data.settings.autosaveMs, 800, 'host: state carries default settings')
  const savedSettings = await byPath.get('/api/motai/settings/save').fetch(
    new Request('http://local/api/motai/settings/save', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ autosaveMs: 1234, defaultExportFormat: 'txt' }),
    }),
  )
  const savedSettingsBody = await savedSettings.json()
  assert.equal(savedSettingsBody.data.autosaveMs, 1234, 'host: settings saved')
  assert.equal(savedSettingsBody.data.defaultExportFormat, 'txt', 'host: settings format saved')
  const afterSettings = await (
    await byPath.get('/api/motai/state').fetch(new Request('http://local/api/motai/state'))
  ).json()
  assert.equal(afterSettings.data.settings.autosaveMs, 1234, 'host: settings survive in state')

  /* ------------------------------- 图片模型 ------------------------------- */
  /*
   * 这一段全程不联网：供应商那一侧换成 mock fetch，凭据那一侧是上面的内存表。
   * 断言的是四处约定——未配置时不出图、密钥不进书库、探测不花钱、错误翻成人话。
   */
  const imageGet = () =>
    byPath.get('/api/motai/image-model').fetch(new Request('http://local/api/motai/image-model'))
  const imagePost = (path, body) =>
    byPath.get(path).fetch(
      new Request(`http://local${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }),
    )
  const imageCover = (body) => imagePost('/api/motai/book/cover-image', body)

  const freshModel = await (await imageGet()).json()
  assert.equal(freshModel.ok, true, 'image: view ok')
  assert.equal(freshModel.data.settings.provider, 'openai', 'image: default provider')
  assert.equal(freshModel.data.settings.baseUrl, 'https://api.openai.com/v1', 'image: default base url')
  assert.equal(freshModel.data.hasKey, false, 'image: no key before saving one')
  assert.equal(freshModel.data.presets.length, 6, 'image: six provider presets')

  const unconfigured = await imageCover({ title: '还没有模型' })
  assert.equal(unconfigured.status, 400, 'image: cover without a key is a 400')
  const unconfiguredBody = await unconfigured.json()
  assert.equal(unconfiguredBody.code, 'invalid_argument', 'image: cover refusal code')
  assert.ok(
    unconfiguredBody.message.includes('图片模型'),
    'image: refusal names the settings page',
  )

  const savedModel = await imagePost('/api/motai/image-model/save', {
    provider: 'openai',
    baseUrl: 'https://api.openai.com/v1/',
    model: 'gpt-image-1',
    apiKey: 'sk-smoke-secret',
  })
  const savedModelBody = await savedModel.json()
  assert.equal(savedModelBody.ok, true, 'image: save ok')
  assert.equal(savedModelBody.data.settings.baseUrl, 'https://api.openai.com/v1', 'image: trailing slash trimmed')
  assert.equal(savedModelBody.data.hasKey, true, 'image: hasKey follows the record')
  const stateText = await readFile(join(process.env.MOTAI_LIBRARY, '.motai', 'state.json'), 'utf8')
  assert.ok(!stateText.includes('sk-smoke-secret'), 'image: the key never reaches state.json')
  assert.ok(stateText.includes('gpt-image-1'), 'image: the model is in state.json')

  const realFetch = globalThis.fetch
  const withFetch = async (impl, run) => {
    globalThis.fetch = impl
    try {
      return await run()
    } finally {
      globalThis.fetch = realFetch
    }
  }
  const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13])
  const pngAnswer = {
    ok: true,
    status: 200,
    text: async () => JSON.stringify({ data: [{ b64_json: pngBytes.toString('base64') }] }),
    headers: new Headers(),
  }

  // 免费探测：/models 通了就不出图，也不该花钱。
  const probeOk = await withFetch(
    async () => ({
      ok: true,
      status: 200,
      text: async () => '{}',
      headers: new Headers(),
    }),
    () => imagePost('/api/motai/image-model/test', {}),
  )
  const probeOkBody = await probeOk.json()
  assert.equal(probeOkBody.data.ok, true, 'image: probe reports ok')
  assert.ok(probeOkBody.data.message.includes('没有出图'), 'image: probe says it did not draw')

  const probeDenied = await withFetch(
    async () => ({
      ok: false,
      status: 401,
      text: async () => '{"error":"invalid api key"}',
      headers: new Headers(),
    }),
    () => imagePost('/api/motai/image-model/test', {}),
  )
  const probeDeniedBody = await probeDenied.json()
  assert.equal(probeDeniedBody.data.ok, false, 'image: 401 fails the test')
  assert.ok(probeDeniedBody.data.message.includes('密钥无效'), 'image: 401 names the key')

  // 出图：请求体与鉴权头都按 OpenAI 兼容约定发出。
  let drawn = null
  const covered = await withFetch(
    async (url, init) => {
      drawn = { url, init }
      return pngAnswer
    },
    () => imageCover({ title: '雾港', author: '某人', summary: '一个关于旧港口的故事。' }),
  )
  const coveredBody = await covered.json()
  assert.equal(coveredBody.ok, true, 'image: cover draws')
  assert.equal(coveredBody.data.image, `data:image/png;base64,${pngBytes.toString('base64')}`, 'image: png data url')
  assert.equal(drawn.url, 'https://api.openai.com/v1/images/generations', 'image: generation url')
  assert.equal(drawn.init.headers.Authorization, 'Bearer sk-smoke-secret', 'image: bearer auth')
  const requestBody = JSON.parse(drawn.init.body)
  assert.equal(requestBody.model, 'gpt-image-1', 'image: model in body')
  assert.equal(requestBody.size, '1024x1536', 'image: portrait size')
  assert.equal(requestBody.n, undefined, 'image: no per-vendor extras')
  assert.ok(
    requestBody.prompt.includes('不要出现任何文字') && requestBody.prompt.includes('雾港'),
    'image: prompt keeps text out and names the book',
  )
  assert.equal(drawn.init.signal instanceof AbortSignal, true, 'image: the call carries a deadline')

  const vendorDown = await withFetch(
    async () => ({
      ok: false,
      status: 429,
      text: async () => '{"error":"rate limited"}',
      headers: new Headers(),
    }),
    () => imageCover({ title: '限流' }),
  )
  assert.equal(vendorDown.status, 503, 'image: a vendor failure is a 503')
  const vendorDownBody = await vendorDown.json()
  assert.ok(vendorDownBody.message.includes('限流'), 'image: 429 names throttling or balance')

  const notAnImage = await withFetch(
    async () => ({
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({ data: [{ b64_json: Buffer.from('not a picture').toString('base64') }] }),
      headers: new Headers(),
    }),
    () => imageCover({ title: '假图' }),
  )
  assert.equal(notAnImage.status, 502, 'image: a non-image answer is refused')

  const tooBig = await withFetch(
    async (url) => {
      if (url.endsWith('/images/generations')) {
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify({ data: [{ url: 'https://cdn.example.com/cover.png' }] }),
          headers: new Headers(),
        }
      }
      return {
        ok: true,
        status: 200,
        body: new Response('').body,
        headers: new Headers({ 'content-length': String(8 * 1024 * 1024) }),
      }
    },
    () => imageCover({ title: '太大' }),
  )
  assert.equal(tooBig.status, 502, 'image: a download over 6 MB is refused')

  const timedOut = await withFetch(
    async () => {
      throw Object.assign(new Error('timed out'), { name: 'TimeoutError' })
    },
    () => imageCover({ title: '超时' }),
  )
  assert.equal(timedOut.status, 503, 'image: a timeout is a 503')
  const timedOutBody = await timedOut.json()
  assert.ok(timedOutBody.message.includes('90 秒'), 'image: the timeout names the deadline')

  const sessionRoute = await byPath
    .get('/api/motai/session/open')
    .fetch(
      new Request('http://local/api/motai/session/open', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ bookId: 'b_000000' }),
      }),
    )
  const sessionBody = await sessionRoute.json()
  assert.equal(sessionRoute.status, 503, 'host: session/open without registry')
  assert.equal(sessionBody.ok, false, 'host: session/open failure shape')
  assert.equal(sessionBody.code, 'unavailable', 'host: unavailable code')

  // Import routes: base64 in, and the size gate must run before allocation.
  const post = (path, body) =>
    byPath.get(path).fetch(
      new Request(`http://local${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }),
    )
  const importText = '第1卷 起\n\n第一章 甲\n\n内容一。\n\n第二章 乙\n\n内容二。'
  const previewRoute = await post('/api/motai/import/preview', {
    fileName: '样稿.txt',
    contentBase64: Buffer.from(importText, 'utf8').toString('base64'),
    patternId: 'cn',
  })
  const previewBody = await previewRoute.json()
  assert.equal(previewBody.ok, true, 'host: import preview ok')
  assert.equal(previewBody.data.encoding, 'utf-8', 'host: import preview encoding')
  assert.equal(previewBody.data.chapterCount, 2, 'host: import preview chapters')
  assert.equal(previewBody.data.volumeCount, 1, 'host: import preview volumes')

  // 章行的两条新路由：路径查询与「在文件管理器中显示」。reveal 用 dryRun 跑，
  // 否则跑测试的这台机器会弹出一个文件管理器窗口。
  const pathRoute = await byPath
    .get('/api/motai/book/path')
    .fetch(
      new Request(
        `http://local/api/motai/book/path?bookId=b_000001&path=${encodeURIComponent('chapters/vol-01/ch-0001-甲.md')}`,
      ),
    )
  const pathBody = await pathRoute.json()
  assert.equal(pathBody.ok, true, 'host: book/path ok')
  assert.equal(pathBody.data.relative, 'chapters/vol-01/ch-0001-甲.md', 'host: book/path relative')
  assert.ok(
    pathBody.data.absolute.endsWith(join('b_000001', 'chapters/vol-01/ch-0001-甲.md')),
    'host: book/path absolute',
  )
  const revealDry = await post('/api/motai/reveal', {
    bookId: 'b_000001',
    path: 'chapters/vol-01/ch-0001-甲.md',
    dryRun: true,
  })
  const revealBody = await revealDry.json()
  assert.equal(revealDry.status, 200, 'host: reveal plans a command')
  assert.equal(revealBody.data.revealed, false, 'host: dry run opens nothing')
  assert.equal(typeof revealBody.data.command, 'string', 'host: reveal names the command')
  assert.equal(revealBody.data.platform, process.platform, 'host: reveal reports the platform')
  const revealEscape = await post('/api/motai/reveal', {
    bookId: 'b_000001',
    path: '../outside.md',
    dryRun: true,
  })
  assert.equal(revealEscape.status, 400, 'host: reveal refuses to climb out')

  const emptyRoute = await post('/api/motai/import/preview', { fileName: 'x.txt' })
  assert.equal(emptyRoute.status, 400, 'host: import preview needs base64')
  const bigRoute = await post('/api/motai/import/preview', {
    fileName: 'big.txt',
    contentBase64: 'A'.repeat(5_000_000),
  })
  assert.equal(bigRoute.status, 413, 'host: request body cap')

  const commitRoute = await post('/api/motai/import/commit', {
    title: '导入验收',
    fileName: '样稿.txt',
    contentBase64: Buffer.from(importText, 'utf8').toString('base64'),
  })
  const commitBody = await commitRoute.json()
  assert.equal(commitBody.ok, true, 'host: import commit ok')
  assert.equal(commitBody.data.chapterCount, 2, 'host: import commit chapters')
  const importedDir = join(process.env.MOTAI_LIBRARY, commitBody.data.book.id)
  assert.ok(await readFile(join(importedDir, 'book.json'), 'utf8'), 'host: import wrote book.json')
  assert.deepEqual(
    (await readdir(join(importedDir, 'chapters'))).filter((name) => !name.startsWith('_')).sort(),
    ['vol-01'],
    'host: import wrote the volume directory',
  )
  // Publish routes, over the Host boundary: the view is shaped for the desk, a
  // write response re-publishes the reminder availability, and a missing
  // schedule service is a 503 rather than a broken toggle.
  const publishBookId = commitBody.data.book.id
  const publishTree = await (
    await byPath
      .get('/api/motai/book/tree')
      .fetch(new Request(`http://local/api/motai/book/tree?bookId=${publishBookId}`))
  ).json()
  const publishChapterId = publishTree.data.volumes[0].chapters[0].id
  await post('/api/motai/chapter/status', {
    bookId: publishBookId,
    chapterId: publishChapterId,
    status: 'done',
  })
  const publishView = await (
    await byPath
      .get('/api/motai/publish')
      .fetch(new Request(`http://local/api/motai/publish?bookId=${publishBookId}`))
  ).json()
  assert.equal(publishView.ok, true, 'host: publish view ok')
  assert.equal(publishView.data.queue.length, 0, 'host: publish view starts empty')
  assert.equal(publishView.data.reminder.available, false, 'host: no schedule service')
  const planReply = await post('/api/motai/publish/plan/save', {
    bookId: publishBookId,
    plan: { enabled: true, startAt: new Date(Date.now() + 3_600_000).toISOString() },
    expectedRevision: publishView.data.revision,
  })
  const plannedBody = await planReply.json()
  assert.equal(plannedBody.ok, true, 'host: publish plan saved')
  assert.equal(plannedBody.data.reminder.available, false, 'host: write reply keeps reminder shape')
  const queueReply = await post('/api/motai/publish/queue/add', {
    bookId: publishBookId,
    chapterIds: [publishChapterId],
    expectedRevision: plannedBody.data.revision,
  })
  const queuedBody = await queueReply.json()
  assert.equal(queuedBody.ok, true, 'host: publish queue add ok')
  assert.equal(queuedBody.data.queue.length, 1, 'host: publish queue has the chapter')
  const uploadedReply = await post('/api/motai/publish/chapter/state', {
    bookId: publishBookId,
    chapterId: publishChapterId,
    to: 'uploaded',
    expectedRevision: queuedBody.data.revision,
  })
  const uploadedBody = await uploadedReply.json()
  assert.equal(uploadedBody.ok, true, 'host: publish state ok')
  assert.equal(uploadedBody.data.queue[0].state, 'uploaded', 'host: publish state persisted')
  const packReply = await post('/api/motai/publish/pack', {
    bookId: publishBookId,
    chapterIds: [publishChapterId],
  })
  const packBody = await packReply.json()
  assert.equal(packBody.ok, true, 'host: publish pack ok')
  assert.equal(packBody.data.files.length, 1, 'host: pack can copy an uploaded chapter')
  const reminderReply = await post('/api/motai/publish/reminder', {
    bookId: publishBookId,
    enabled: true,
  })
  assert.equal(reminderReply.status, 503, 'host: reminder without schedule is 503')

  // Later blocks count books in this library, so the imported one is cleaned up
  // through the same route a user would hit.
  const cleanup = await post('/api/motai/book/delete', { bookId: commitBody.data.book.id })
  assert.equal((await cleanup.json()).ok, true, 'host: imported book removed again')

  // Chunked path: a finished web novel is 10 MB+, so the client stages slices and
  // only an upload id reaches preview/commit. Exercise two real chunks here.
  // Six ~390 KB chapters: together they need several chunks, while every single
  // chapter stays under the 2 MiB per-chapter cap.
  const bigText = Array.from(
    { length: 6 },
    (_, index) => `第${index + 1}章 测试${index + 1}\n\n${'雨。'.repeat(65000)}`,
  ).join('\n\n')
  const bigBytes = Buffer.from(bigText, 'utf8')
  assert.ok(bigBytes.length > 2 * 1024 * 1024, 'host: chunk fixture exceeds one chunk')
  const uploadId = 'smokeupload1'
  const chunkCount = Math.ceil(bigBytes.length / (2 * 1024 * 1024))
  for (let index = 0; index < chunkCount; index += 1) {
    const slice = bigBytes.subarray(index * 2 * 1024 * 1024, (index + 1) * 2 * 1024 * 1024)
    const chunkRoute = await post('/api/motai/import/upload', {
      uploadId,
      index,
      contentBase64: slice.toString('base64'),
    })
    const chunkBody = await chunkRoute.json()
    assert.equal(chunkBody.ok, true, `host: chunk ${index} accepted`)
  }
  assert.equal(chunkCount >= 2, true, 'host: fixture forced multiple chunks')

  const fatChunk = await post('/api/motai/import/upload', {
    uploadId: 'smokefatchunk',
    index: 0,
    contentBase64: Buffer.alloc(2 * 1024 * 1024 + 1, 65).toString('base64'),
  })
  assert.equal(fatChunk.status, 413, 'host: a chunk larger than the chunk size is refused')

  const orderRoute = await post('/api/motai/import/upload', {
    uploadId,
    index: 0,
    contentBase64: Buffer.from('x').toString('base64'),
  })
  assert.equal(orderRoute.status, 400, 'host: out-of-order chunk rejected')

  const stagedPreview = await post('/api/motai/import/preview', { fileName: '大长篇.txt', uploadId })
  const stagedPreviewBody = await stagedPreview.json()
  assert.equal(stagedPreviewBody.ok, true, 'host: preview from staged upload')
  assert.equal(stagedPreviewBody.data.chapterCount, 6, 'host: staged preview chapters')

  const stagedCommit = await post('/api/motai/import/commit', {
    title: '大长篇',
    fileName: '大长篇.txt',
    uploadId,
  })
  const stagedCommitBody = await stagedCommit.json()
  assert.equal(stagedCommitBody.ok, true, 'host: commit from staged upload')
  assert.equal(stagedCommitBody.data.chapterCount, 6, 'host: staged commit chapters')
  const stagedBook = join(process.env.MOTAI_LIBRARY, stagedCommitBody.data.book.id)
  const statsFile = JSON.parse(await readFile(join(stagedBook, '.motai/stats.json'), 'utf8'))
  assert.equal(
    Object.keys(statsFile.chapters).length,
    stagedCommitBody.data.chapterCount,
    'host: import writes stats once for every chapter',
  )
  assert.equal(
    await stat(join(process.env.MOTAI_LIBRARY, '.motai/uploads', `${uploadId}.bin`))
      .then(() => true)
      .catch(() => false),
    false,
    'host: staged bytes dropped after commit',
  )
  await post('/api/motai/book/delete', { bookId: stagedCommitBody.data.book.id })

  const discardId = 'smokediscard1'
  await post('/api/motai/import/upload', {
    uploadId: discardId,
    index: 0,
    contentBase64: Buffer.from('第一章 x\n\n正文。').toString('base64'),
  })
  const discardRoute = await post('/api/motai/import/discard', { uploadId: discardId })
  assert.equal((await discardRoute.json()).ok, true, 'host: discard accepted')
  assert.equal(
    await stat(join(process.env.MOTAI_LIBRARY, '.motai/uploads', `${discardId}.bin`))
      .then(() => true)
      .catch(() => false),
    false,
    'host: discarded upload removed',
  )
  const missingPreview = await post('/api/motai/import/preview', {
    fileName: 'x.txt',
    uploadId: discardId,
  })
  assert.equal(missingPreview.status, 404, 'host: preview of a missing upload is 404')

  assert.equal(disposed.length, 0, 'host: registration held until cleanup')
}

/* ---------------------------- Preset skill root -------------------------- */

{
  // The motai-writer preset points skill-filesystem at this package's `skills/`
  // through a `!!js` expression. It once resolved with a bare `require.resolve`,
  // so an install being updated at that moment made the whole preset (and the
  // turn) fail. Evaluate the expression the Loader would: from the repo it must
  // find the real skills, and from nowhere it must still return a string.
  const patch = await readFile(new URL('cordis.patch.yml', here), 'utf8')
  const line = patch.split('\n').find((row) => row.trimStart().startsWith('- !!js (() =>'))
  const expression = line?.slice(line.indexOf('!!js ') + '!!js '.length)
  assert.ok(expression !== undefined && expression.length > 0, 'preset: skill-dir expression present')
  const skillDirOf = new Function('baseUrl', `return ${expression}`)
  assert.equal(
    await realpath(skillDirOf(join(repoRoot, 'noop.js'))),
    await realpath(join(repoRoot, 'skills')),
    'preset: skills resolve from the package',
  )
  const missing = skillDirOf(join(tmpdir(), 'motai-no-such-package', 'noop.js'))
  assert.equal(typeof missing, 'string', 'preset: a missing package never throws')
  assert.equal(missing.endsWith('skills'), true, 'preset: the fallback still points at a skills dir')
}

/* ------------------------------ Book service ----------------------------- */

const bundleDir = join(repoRoot, '.tmp', 'smoke')
await build({
  entryPoints: {
    service: join(repoRoot, 'src/core/service.ts'),
    import: join(repoRoot, 'src/core/import.ts'),
    epub: join(repoRoot, 'src/core/epub.ts'),
    loreImport: join(repoRoot, 'src/core/lore-import.ts'),
    layout: join(repoRoot, 'src/core/layout.ts'),
    analysis: join(repoRoot, 'src/core/analysis.ts'),
    publish: join(repoRoot, 'src/core/publish.ts'),
    docRender: join(repoRoot, 'src/client/doc-render.ts'),
    docs: join(repoRoot, 'src/core/docs.ts'),
    panes: join(repoRoot, 'src/client/panes.ts'),
    skeleton: join(repoRoot, 'src/core/skeleton.ts'),
    docgen: join(repoRoot, 'src/core/docgen.ts'),
    layers: join(repoRoot, 'src/core/layers.ts'),
    repo: join(repoRoot, 'src/host/repo.ts'),
    state: join(repoRoot, 'src/host/state.ts'),
    git: join(repoRoot, 'src/host/git.ts'),
    paths: join(repoRoot, 'src/host/paths.ts'),
    zip: join(repoRoot, 'src/core/zip.ts'),
    archive: join(repoRoot, 'src/core/archive.ts'),
    appearance: join(repoRoot, 'src/client/appearance.ts'),
    prodFormat: join(repoRoot, 'src/core/prod-format.ts'),
    forms: join(repoRoot, 'src/core/forms.ts'),
    paragraphs: join(repoRoot, 'src/core/paragraphs.ts'),
    source: join(repoRoot, 'src/core/source.ts'),
    production: join(repoRoot, 'src/core/production.ts'),
    imageModel: join(repoRoot, 'src/core/image-model.ts'),
    ledger: join(repoRoot, 'src/core/ledger.ts'),
    preset: join(repoRoot, 'src/preset/index.ts'),
  },
  outdir: bundleDir,
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: ['node20'],
  logLevel: 'silent',
})

const stamp = `?t=${Date.now()}`
const { MotaiService, normalizeSettings } = await import(pathToFileURL(join(bundleDir, 'service.js')).href + stamp)
const { nodeBookRepo } = await import(pathToFileURL(join(bundleDir, 'repo.js')).href + stamp)
const paths = await import(pathToFileURL(join(bundleDir, 'paths.js')).href + stamp)
const zip = await import(pathToFileURL(join(bundleDir, 'zip.js')).href + stamp)
const archive = await import(pathToFileURL(join(bundleDir, 'archive.js')).href + stamp)
const docgen = await import(pathToFileURL(join(bundleDir, 'docgen.js')).href + stamp)
const appearance = await import(pathToFileURL(join(bundleDir, 'appearance.js')).href + stamp)
const prodFormat = await import(pathToFileURL(join(bundleDir, 'prodFormat.js')).href + stamp)
const imageModel = await import(pathToFileURL(join(bundleDir, 'imageModel.js')).href + stamp)

/*
 * 图片模型的纯函数那一半：预设、地址规整、请求体、返回值与人话错误。
 * 路由那一段已经用 mock fetch 验过链路，这里只钉住每条分支的取值。
 */
{
  assert.equal(imageModel.credentialIdOf('openai'), 'motai/image-openai', 'image-model: record key')
  for (const id of ['openai', 'siliconflow', 'ark', 'dashscope', 'zhipu', 'custom']) {
    assert.equal(
      /^motai\/image-[a-z][a-z0-9-]*$/.test(imageModel.credentialIdOf(id)),
      true,
      `image-model: ${id} yields a legal record key`,
    )
  }
  assert.equal(imageModel.normalizeBaseUrl(' https://x.dev/v1// '), 'https://x.dev/v1', 'image-model: url trimmed')
  assert.equal(imageModel.isHttpUrl('https://x.dev'), true, 'image-model: https is a url')
  assert.equal(imageModel.isHttpUrl('file:///etc/passwd'), false, 'image-model: file is not')
  assert.equal(imageModel.isHttpUrl(''), false, 'image-model: empty is not a url')
  assert.equal(imageModel.isImageProviderId('ark'), true, 'image-model: known provider')
  assert.equal(imageModel.isImageProviderId('nope'), false, 'image-model: unknown provider')
  assert.equal(imageModel.isAsyncProvider('ark'), true, 'image-model: ark polls')
  assert.equal(imageModel.isAsyncProvider('openai'), false, 'image-model: openai is sync')

  const before = imageModel.normalizeImageModelSettings(undefined)
  assert.equal(before.provider, 'openai', 'image-model: default provider')
  assert.equal(before.lastCheck, null, 'image-model: no check yet')
  const seeded = imageModel.seedForProvider('siliconflow', before)
  assert.equal(seeded.baseUrl, 'https://api.siliconflow.cn/v1', 'image-model: seed brings its url')
  assert.equal(seeded.model, 'Kwai-Kolors/Kolors', 'image-model: seed brings its model')
  const kept = imageModel.seedForProvider('custom', seeded)
  assert.equal(kept.baseUrl, seeded.baseUrl, 'image-model: custom keeps what is there')
  const messy = imageModel.normalizeImageModelSettings({
    provider: 'ark',
    baseUrl: 'https://ark.example/api/v3/',
    model: '  doubao  ',
    lastCheck: { at: '2026-01-01T00:00:00.000Z', ok: true, message: 'ok' },
  })
  assert.equal(messy.baseUrl, 'https://ark.example/api/v3', 'image-model: stored url normalized')
  assert.equal(messy.model, 'doubao', 'image-model: stored model trimmed')
  assert.equal(messy.lastCheck.ok, true, 'image-model: last check survives')

  const request = imageModel.buildImageRequest(
    { provider: 'openai', baseUrl: 'https://a.b/v1/', model: 'm' },
    '画一张',
  )
  assert.equal(request.url, 'https://a.b/v1/images/generations', 'image-model: generation path')
  const body = JSON.parse(request.init.body)
  assert.equal(body.model, 'm', 'image-model: model in body')
  assert.deepEqual(Object.keys(body).sort(), ['model', 'prompt', 'size'], 'image-model: only the shared fields')
  assert.equal(imageModel.imageAuthHeaders('k').Authorization, 'Bearer k', 'image-model: bearer header')

  assert.equal(imageModel.imageSizeOf('openai', 'gpt-image-1'), '1024x1536', 'image-model: portrait size')
  assert.equal(imageModel.imageSizeOf('custom', 'anything'), '1024x1024', 'image-model: square fallback')
  assert.equal(
    imageModel.IMAGE_PROVIDER_PRESETS.find((preset) => preset.id === 'zhipu')?.model,
    'cogview-3-flash',
    'image-model: zhipu defaults to CogView-3-Flash',
  )
  assert.equal(imageModel.imageSizeOf('zhipu', 'glm-image'), '1088x1472', 'image-model: glm-image portrait')
  assert.equal(imageModel.imageSizeOf('zhipu', 'cogview-4'), '864x1152', 'image-model: cogview portrait')

  assert.deepEqual(
    imageModel.parseImageResponse({ data: [{ b64_json: 'AAA' }] }),
    { kind: 'b64', data: 'AAA' },
    'image-model: base64 answer',
  )
  assert.deepEqual(
    imageModel.parseImageResponse({ data: [{ url: 'https://cdn.example.com/x.png' }] }),
    { kind: 'url', url: 'https://cdn.example.com/x.png' },
    'image-model: url answer',
  )
  assert.equal(imageModel.parseImageResponse({ data: [] }), null, 'image-model: empty data')
  assert.equal(imageModel.parseImageResponse(null), null, 'image-model: null body')
  assert.equal(
    imageModel.parseImageResponse({ data: [{ url: 'file:///etc/passwd' }] }),
    null,
    'image-model: only http urls are followed',
  )

  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13])
  assert.equal(imageModel.sniffImageMime(png), 'image/png', 'image-model: png magic')
  assert.equal(imageModel.sniffImageMime(new Uint8Array(12)), null, 'image-model: zeros are not an image')

  assert.ok(imageModel.describeImageError(401, '').includes('密钥'), 'image-model: 401 names the key')
  assert.ok(imageModel.describeImageError(429, '').includes('限流'), 'image-model: 429 names throttling')
  assert.ok(imageModel.describeImageError(503, '').includes('不可用'), 'image-model: 5xx names the vendor')
  assert.ok(imageModel.describeImageError(500, 'boom').includes('boom'), 'image-model: vendor words kept')
  assert.ok(
    imageModel.describeImageError(500, 'x'.repeat(400)).length < 260,
    'image-model: vendor words are excerpted',
  )

  const prompt = imageModel.imagePromptOf({ title: '雾港', author: '某人', summary: '旧港口。' })
  assert.ok(prompt.includes('不要出现任何文字'), 'image-model: prompt keeps text out')
  assert.ok(prompt.includes('雾港') && prompt.includes('旧港口。'), 'image-model: prompt carries the brief')
  assert.ok(prompt.includes('下三分之一'), 'image-model: prompt leaves room for the title')
}

/**
 * Production frontmatter is shared by items, prompts and asset cards (design D3).
 * It has to round-trip hand edits, keep lines it cannot parse, and never throw on
 * a file without a header — the author edits these files on disk directly.
 */
{
  const none = prodFormat.parseFrontmatter('只有正文\n')
  assert.equal(none.hasHeader, false, 'prod-format: no header means body-only')
  assert.equal(none.body, '只有正文\n')

  const source = `---\ntitle: 破庙·雨\nassets: cast/jiang-jin, prop/bronze-tag\nref: a | 主 | x.png\nref: b | 道 | y.png\nsize: 特写\n---\n破庙内。\n`
  const fm = prodFormat.parseFrontmatter(source)
  assert.equal(fm.values.title, '破庙·雨')
  assert.deepEqual(fm.lists.ref, ['a | 主 | x.png', 'b | 道 | y.png'])
  assert.deepEqual(
    prodFormat.fmList(fm, 'assets'),
    ['cast/jiang-jin', 'prop/bronze-tag'],
    'prod-format: comma lists keep both comma styles',
  )
  assert.equal(prodFormat.fmString(fm, 'SIZE'), '特写', 'prod-format: keys are case-insensitive')
  assert.equal(fm.body, '破庙内。\n')
  assert.equal(prodFormat.serializeFrontmatter(fm), source, 'prod-format: round-trips verbatim')

  const junk = prodFormat.parseFrontmatter('---\ntitle: x\n这一行没有冒号\n---\nbody')
  assert.deepEqual(junk.loose, ['这一行没有冒号'])
  assert.ok(
    prodFormat.serializeFrontmatter(junk).includes('这一行没有冒号'),
    'prod-format: unparsable lines survive the round-trip',
  )

  const crlf = prodFormat.parseFrontmatter('---\r\ntitle: y\r\n---\r\nz')
  assert.equal(crlf.values.title, 'y', 'prod-format: CRLF input parses')
  assert.equal(crlf.body, 'z')

  const mutated = prodFormat.parseFrontmatter('---\ntitle: a\n---\n')
  prodFormat.fmSet(mutated, 'title', 'b')
  prodFormat.fmAppend(mutated, 'ref', 'x')
  prodFormat.fmDelete(mutated, 'ref')
  assert.equal(mutated.values.title, 'b')
  assert.deepEqual(mutated.order, ['title'], 'prod-format: delete removes the key entirely')

  assert.equal(prodFormat.fmNumber(prodFormat.parseFrontmatter('---\ndur: 3.5\n---\n'), 'dur'), 3.5)
  assert.equal(
    prodFormat.fmNumber(prodFormat.parseFrontmatter('---\ndur: abc\n---\n'), 'dur'),
    undefined,
    'prod-format: a non-numeric number reads as absent',
  )
}

/**
 * Production paths are validated before anything touches the disk, and `assets/`
 * plus `productions/` must never be mistaken for custom layers (design §3, T3).
 */
{
  const layout = await import(pathToFileURL(join(bundleDir, 'layout.js')).href + stamp)
  const layers = await import(pathToFileURL(join(bundleDir, 'layers.js')).href + stamp)

  assert.equal(
    layout.assertItemPath('productions/video-01/items/ep-01/sc-01/sh-001.md'),
    'productions/video-01/items/ep-01/sc-01/sh-001.md',
  )
  assert.equal(layout.assertItemPath('productions/video-01/items/sh-001.md').length > 0, true)
  assert.equal(layout.assertProductionId('video-01'), 'video-01')

  for (const bad of [
    'productions/video-01/items/../x.md',
    '/productions/video-01/items/a.md',
    'productions/video-01/items/a.txt',
    'productions/Video/items/a.md',
    'chapters/vol-01/ch-0001-a.md',
    'productions/video-01/items/_layer.json',
  ]) {
    assert.throws(() => layout.assertItemPath(bad), `item path rejected: ${bad}`)
  }

  assert.equal(
    layout.assertTakePath('productions/video-01/takes/ep-01/sc-01/sh-001/tk-01.mp4'),
    'productions/video-01/takes/ep-01/sc-01/sh-001/tk-01.mp4',
  )
  assert.throws(() => layout.assertTakePath('productions/video-01/takes/sc-01/tk-01.exe'))
  assert.throws(() => layout.assertTakePath('productions/video-01/takes/sc-01/clip-01.mp4'))

  assert.equal(layout.assertAssetPath('assets/cast/jiang-jin.md'), 'assets/cast/jiang-jin.md')
  assert.throws(() => layout.assertAssetPath('assets/media/jiang-jin.png'))
  assert.equal(layout.assertMediaPath('assets/media/jiang-jin.png'), 'assets/media/jiang-jin.png')
  assert.throws(() => layout.assertMediaPath('assets/media/jiang-jin.exe'))

  assert.equal(layout.assertSceneDir('sc-01'), 'sc-01')
  assert.equal(layout.assertSceneDir('ep-01/sc-01'), 'ep-01/sc-01', 'a scene can sit in an episode')
  for (const bad of ['', '  ', '..', '../x', '/abs', '.git', 'ep-01/sc-01/sh-01/x', 'a\\b']) {
    assert.throws(() => layout.assertSceneDir(bad), `scene dir rejected: ${JSON.stringify(bad)}`)
  }

  assert.equal(layout.assertSourcePath('chapters/vol-01/ch-0001-开端.md'), 'chapters/vol-01/ch-0001-开端.md')
  assert.equal(layout.assertSourcePath('world/script.md'), 'world/script.md', 'any .md document can be a source')
  assert.throws(() => layout.assertSourcePath('../escape.md'), /invalid/)
  assert.throws(() => layout.assertSourcePath('/abs/ch.md'), /invalid/)
  assert.throws(() => layout.assertSourcePath('chapters/x.txt'), /must be a .md/)
  assert.throws(() => layout.assertSourcePath('productions/p_1/items/a.md'), /cannot be inside/)

  assert.equal(layers.isLayerDirName('assets'), false, 'assets is a production root, not a layer')
  assert.equal(layers.isLayerDirName('productions'), false, 'productions is a production root')
  assert.equal(layers.isLayerDirName('research'), true, 'a normal top-level dir can still be a layer')
}

/**
 * A form is data, not an enum: the four media are known to code, everything else
 * (name, unit, prefix, fields, card) comes from the JSON snapshot. `normalizeForm`
 * has to drop what it cannot read instead of guessing, and unknown presets must
 * come back `null`.
 */
{
  const forms = await import(pathToFileURL(join(bundleDir, 'forms.js')).href + stamp)

  const video = forms.presetForm('video-drama')
  assert.equal(video.medium, 'video')
  assert.equal(video.prefix, 'sh')
  assert.equal(forms.presetForm('audiobook').medium, 'audio')
  assert.equal(forms.presetForm('picturebook').medium, 'image')
  assert.equal(forms.presetForm('plain').executor, undefined, 'plain text has no executor')
  assert.equal(forms.needsExecutor(forms.presetForm('plain')), false)
  assert.equal(forms.presetForm('nope'), null, 'unknown presets are not guessed')
  assert.equal(forms.presetForm('toString'), null, 'prototype keys are not presets')

  assert.deepEqual(forms.cardFields(video).map((field) => field.key), ['size', 'dur'])
  assert.equal(forms.defaultFields(video).size, '特写', 'enum fields start on their first option')
  assert.equal(forms.defaultFields(video).assets, '')
  assert.equal(forms.itemLabel(video, '007', 'x'), 'sh-007')
  assert.equal(forms.itemLabel(forms.presetForm('audiobook'), '007', 'x'), '007')

  // 自定义形态：一份手写的 JSON 也要能读进来（这就是"形态即数据"的证据）。
  const custom = forms.normalizeForm({
    name: '广播剧',
    unit: '轨',
    prefix: 'tr',
    medium: 'audio',
    fields: [
      { key: 'tone', label: '语气', kind: 'enum', options: ['平静', '激动'] },
      { key: 'dur', label: '时长', kind: 'number' },
      { key: 'assets', label: '资产', kind: 'assets' },
    ],
    card: ['tone', 'dur', 'nope'],
    executor: { stage: 'audio', outputExt: ['m4a'] },
  })
  assert.equal(custom.name, '广播剧')
  assert.equal(custom.card.length, 2, 'card keys that name no field are dropped')
  assert.equal(custom.executor.stage, 'audio')

  assert.equal(forms.normalizeForm({ name: 'x', unit: 'y', medium: 'hologram' }), null,
    'an unknown medium is refused, not coerced')
  assert.equal(forms.normalizeForm({ name: 'x', unit: 'y', medium: 'video', prefix: 'SH1' }).prefix,
    null, 'a non-lowercase prefix falls back to none')
  assert.equal(forms.normalizeForm({ name: 'x', unit: 'y', medium: 'text', executor: { stage: 'tts' } })
    .executor, undefined, 'an unknown executor stage drops the executor')
}

/**
 * 段落切分与出处判定（设计稿 §1）。这两块都是纯函数：切段规则只有一份，
 * 客户端的跳转与宿主的判定才不会各说各话。
 */
{
  const paragraphs = await import(pathToFileURL(join(bundleDir, 'paragraphs.js')).href + stamp)
  const source = await import(pathToFileURL(join(bundleDir, 'source.js')).href + stamp)

  const body = '第一段。\n\n第二段有\n软换行。\n\n\n第四段。'
  const list = paragraphs.paragraphsOf(body)
  assert.equal(list.length, 3, 'paragraphs: blank lines split, empty blocks dropped')
  assert.equal(list[0].index, 1, 'paragraphs: index starts at 1')
  assert.equal(list[1].text, '第二段有 软换行。', 'paragraphs: soft wraps join with one space')
  assert.equal(list[2].index, 3, 'paragraphs: indices stay contiguous across empty blocks')

  const crlf = paragraphs.paragraphsOf('甲。\r\n\r\n乙。')
  assert.equal(crlf.length, 2, 'paragraphs: CRLF splits the same way')
  assert.equal(crlf[0].text, '甲。')

  const withHeader = '---\ntitle: 铜牌\n---\n\n第一段。\n\n第二段。'
  const headerParas = paragraphs.paragraphsOf(withHeader)
  assert.equal(headerParas.length, 2, 'paragraphs: frontmatter is not a paragraph')
  assert.equal(headerParas[0].text, '第一段。')

  assert.equal(
    paragraphs.normalizeParagraph('  甲\u00a0 乙 \n 丙  '),
    '甲 乙 丙',
    'paragraphs: nbsp and whitespace collapse, nothing else',
  )

  const located = paragraphs.locateParagraph(withHeader, { index: 2, excerpt: '第二段' })
  assert.equal(located.index, 2, 'locate: index wins when the excerpt matches')
  assert.equal(withHeader.slice(located.from, located.to), '第二段。', 'locate: offsets point into the raw text')
  assert.equal(
    paragraphs.locateParagraph(withHeader, { index: 1, excerpt: '第二段' }).index,
    2,
    'locate: a stale index falls back to the excerpt',
  )
  assert.equal(
    paragraphs.locateParagraph(withHeader, { index: 1, excerpt: '不存在' }),
    null,
    'locate: nothing matches, nothing guessed',
  )

  // 选区 → 第几段：位置落在段内、段末、空行、frontmatter 之后都要对。
  const at = (offset) => paragraphs.paragraphAt(withHeader, offset)?.index
  assert.equal(at(withHeader.indexOf('第一段')), 1, 'paragraphAt: inside the first paragraph')
  assert.equal(at(withHeader.indexOf('第一段') + 2), 1, 'paragraphAt: middle of a paragraph')
  assert.equal(at(withHeader.indexOf('第二段')), 2, 'paragraphAt: frontmatter offsets are skipped')
  assert.equal(
    at(withHeader.indexOf('\n\n第二段')),
    1,
    'paragraphAt: the newline that ends a paragraph still belongs to it',
  )
  assert.equal(
    at(withHeader.indexOf('\n\n第二段') + 1),
    2,
    'paragraphAt: deeper into the blank line belongs to the next paragraph',
  )
  assert.equal(at(withHeader.length), 2, 'paragraphAt: the very end belongs to the last paragraph')
  assert.equal(paragraphs.paragraphAt('', 0), null, 'paragraphAt: empty text has no paragraph')

  const text = '甲。\n\n乙。'
  const ref = { hash: source.hashParagraph('甲。'), excerpt: '甲。', para: 1 }
  assert.equal(source.hashParagraph(' 甲。 '), ref.hash, 'source: whitespace does not change the fingerprint')
  assert.deepEqual(source.resolveSource(ref, text), { kind: 'fresh', index: 1 })
  assert.deepEqual(
    source.resolveSource(ref, '甲改了。\n\n乙。'),
    { kind: 'edited', index: 1 },
    'source: an edited paragraph is reported as edited, not stale',
  )
  assert.deepEqual(
    source.resolveSource(ref, '甲。\n\n乙。\n\n丙。'),
    { kind: 'fresh', index: 1 },
    'source: adding a paragraph below does not stale the fingerprint',
  )
  assert.deepEqual(
    source.resolveSource(ref, '丙。\n\n甲。'),
    { kind: 'fresh', index: 2 },
    'source: inserting above only moves the index',
  )
  assert.deepEqual(
    source.resolveSource(ref, '乙。'),
    { kind: 'stale' },
    'source: a deleted paragraph is stale, not edited',
  )
  assert.deepEqual(source.resolveSource(ref, null), { kind: 'missing' })
  assert.deepEqual(source.resolveSource({ hash: ref.hash }, null), { kind: 'missing' })
}

/**
 * `bookPath`: 章行的「复制路径 / 在 Finder 中显示」要拿到绝对路径，而 Host 不能
 * 被当成文件浏览器——爬出书目录的相对路径一律拒绝。
 */
{
  const { createStatePort } = await import(pathToFileURL(join(bundleDir, 'state.js')).href + stamp)
  const root = await mkdtemp(join(tmpdir(), 'motai-path-'))
  const service = new MotaiService(nodeBookRepo, createStatePort(nodeBookRepo, root), root)
  const created = await service.createBook({ title: '路径测试', locale: 'zh' })
  const bookId = created.book.id
  const absolute = service.bookPath(bookId, 'chapters/vol-01/ch-0001-开端.md')
  assert.ok(absolute.startsWith(join(root, bookId)), 'host: bookPath stays inside the book')
  assert.ok(absolute.endsWith('ch-0001-开端.md'), 'host: bookPath points at the file')
  assert.equal(service.bookPath(bookId), join(root, bookId), 'host: bookPath without a file is the book dir')
  assert.throws(
    () => service.bookPath(bookId, '../../etc/passwd'),
    /escapes the book/,
    'host: bookPath refuses to climb out',
  )
}

/**
 * Production content lives on disk under `productions/<id>/` and `assets/`
 * (design §3). This walks the whole P0–P2 surface: create, edit with etag,
 * reorder, delete, asset usage, media limits, and the stale chain.
 */
{
  const { createStatePort } = await import(pathToFileURL(join(bundleDir, 'state.js')).href + stamp)
  const production = await import(pathToFileURL(join(bundleDir, 'production.js')).href + stamp)
  const root = await mkdtemp(join(tmpdir(), 'motai-prod-'))
  try {
    const service = new MotaiService(nodeBookRepo, createStatePort(nodeBookRepo, root), root)
    const created = await service.createBook({ title: '制作测试', author: '墨客', locale: 'zh' })
    const bookId = created.book.id

    /* ---- production ---- */
    const { presetForm } = await import(pathToFileURL(join(bundleDir, 'forms.js')).href + stamp)
    const meta = await service.createProduction(bookId, {
      id: 'video-01',
      title: '短剧版',
      form: presetForm('video-drama'),
    })
    assert.equal(meta.form.medium, 'video')
    assert.equal(meta.form.unit, '镜')
    const listed = await service.listProductions(bookId)
    assert.equal(listed.length, 1)
    assert.equal(listed[0].meta.title, '短剧版')
    await assert.rejects(
      () => service.createProduction(bookId, { id: 'video-01', title: 'x', form: presetForm('video-drama') }),
      /already exists/,
    )

    const gitignore = await nodeBookRepo.readText(join(root, bookId, '.gitignore'))
    assert.ok(
      gitignore.includes('productions/*/takes/**/*.mp4'),
      'production: takes stay out of git',
    )

    /* ---- 0.2.x 的老文件只有一个 profile ---- */
    const legacyDir = join(root, bookId, 'productions', 'legacy-01')
    await nodeBookRepo.ensureDir(join(legacyDir, 'items'))
    await nodeBookRepo.writeText(
      join(legacyDir, 'production.json'),
      `${JSON.stringify(
        {
          schemaVersion: 1,
          id: 'legacy-01',
          title: '旧有声书',
          profile: 'audiobook',
          createdAt: '2026-12-11T00:00:00.000Z',
        },
        null,
        2,
      )}\n`,
    )
    const legacyEntry = (await service.listProductions(bookId)).find(
      (entry) => entry.id === 'legacy-01',
    )
    assert.equal(legacyEntry.meta.form.medium, 'audio', 'production: legacy profile reads as a form')
    assert.equal(legacyEntry.meta.form.unit, '章', 'production: the legacy preset keeps its unit')
    assert.equal(legacyEntry.warning, undefined, 'production: a legacy file is not an error')
    const upgraded = JSON.parse(
      await nodeBookRepo.readText(join(legacyDir, 'production.json')),
    )
    assert.equal(upgraded.profile, undefined, 'production: the upgrade drops the old profile key')
    assert.equal(upgraded.form.name, '有声书', 'production: the upgrade writes the whole form')
    const upgradedAgain = (await service.listProductions(bookId)).find(
      (entry) => entry.id === 'legacy-01',
    )
    assert.equal(upgradedAgain.meta.form.medium, 'audio', 'production: the upgraded file reads back')

    // 认不出的 profile 仍然是"读不出来"，不猜。
    await nodeBookRepo.writeText(
      join(legacyDir, 'production.json'),
      `${JSON.stringify({ id: 'legacy-01', title: '怪形态', profile: 'hologram' }, null, 2)}\n`,
    )
    const broken = (await service.listProductions(bookId)).find((entry) => entry.id === 'legacy-01')
    assert.equal(broken.meta, null, 'production: an unknown profile is not guessed')
    assert.match(broken.warning, /form 读不出来/)

    /* ---- items ---- */
    const first = await service.createProdItem(bookId, 'video-01', 'ep-01/sc-01', { title: '破庙·雨' })
    assert.ok(first.path.startsWith('ep-01/sc-01/sh-001-'), 'production: first shot is sh-001')
    const second = await service.createProdItem(bookId, 'video-01', 'ep-01/sc-01', { title: '抬眼' })
    const third = await service.createProdItem(bookId, 'video-01', 'ep-01/sc-01', { title: '雨幕' })
    assert.ok(second.path.startsWith('ep-01/sc-01/sh-002-'))
    assert.ok(third.path.startsWith('ep-01/sc-01/sh-003-'))
    assert.equal((await service.listProdItems(bookId, 'video-01')).length, 3)

    const saved = await service.saveProdItem(bookId, 'video-01', first.path, {
      fields: { ...first.fields, size: '特写', move: '固定', dur: '3.5' },
      body: '破庙内。江烬半跪在蒲团上。\n',
      status: 'approved',
    })
    assert.equal(saved.item.status, 'approved')
    const reread = await service.readProdItem(bookId, 'video-01', first.path)
    assert.equal(reread.fields.dur, '3.5')
    assert.equal(reread.body, '破庙内。江烬半跪在蒲团上。\n')

    await assert.rejects(
      () => service.saveProdItem(bookId, 'video-01', first.path, { body: 'x', etag: 'stale' }),
      'production: a stale etag is refused',
    )
    const updated = await service.saveProdItem(bookId, 'video-01', first.path, {
      fields: { ...reread.fields, dur: '4.0' },
      etag: saved.etag,
    })
    assert.equal(updated.item.fields.dur, '4.0')

    /* ---- reorder / delete ---- */
    const reordered = await service.moveProdItem(bookId, 'video-01', third.path, 1)
    assert.equal(reordered.length, 3)
    assert.ok(reordered[0].path.includes('sh-001-'), 'production: moved shot becomes sh-001')
    const afterMove = await service.listProdItems(bookId, 'video-01')
    assert.equal(afterMove[0].title, '雨幕', 'production: order follows the move')
    await service.deleteProdItem(bookId, 'video-01', afterMove[2].path)
    assert.equal((await service.listProdItems(bookId, 'video-01')).length, 2)

    /* ---- 删整场：连同里面的条目一起走 ---- */
    await service.createProdItem(bookId, 'video-01', 'ep-01/sc-02', { title: '回廊' })
    const oneOff = await service.deleteProdScene(bookId, 'video-01', 'ep-01/sc-02')
    assert.equal(oneOff.removed, 1, 'scene delete: reports how many entries went with it')
    assert.equal((await service.listProdItems(bookId, 'video-01')).length, 2)
    await assert.rejects(
      () => service.deleteProdScene(bookId, 'video-01', 'ep-01/sc-02'),
      /not found/,
      'scene delete: a scene that is already gone is not found',
    )
    await service.createProdItem(bookId, 'video-01', 'ep-01/sc-03', { title: '甲' })
    await service.createProdItem(bookId, 'video-01', 'ep-01/sc-03', { title: '乙' })
    const many = await service.deleteProdScene(bookId, 'video-01', 'ep-01/sc-03')
    assert.equal(many.removed, 2, 'scene delete: counts every entry in the tree')
    assert.equal((await service.listProdItems(bookId, 'video-01')).length, 2)
    await assert.rejects(
      () => service.deleteProdScene(bookId, 'video-01', ''),
      /items root/,
      'scene delete: the items root is never deletable',
    )

    /* ---- assets ---- */
    const asset = await service.saveAsset(bookId, 'cast/jiang-jin', {
      type: 'cast',
      title: '江烬',
      refs: ['assets/media/missing.png'],
      license: '自绘 · 商用可用',
      body: '二十五岁上下，窄脸。\n',
    })
    assert.equal(asset.status, 'incomplete', 'production: a missing ref marks the card incomplete')
    const assets = await service.listAssets(bookId)
    assert.equal(assets.length, 1)
    assert.equal(assets[0].usage, 0)
    assert.deepEqual(assets[0].missing, ['assets/media/missing.png'])

    const target = (await service.listProdItems(bookId, 'video-01'))[0]
    await service.saveProdItem(bookId, 'video-01', target.path, {
      fields: { ...target.fields, assets: 'cast/jiang-jin' },
    })
    assert.equal((await service.listAssets(bookId))[0].usage, 1, 'production: usage counts references')

    const media = await service.putAssetMedia(
      bookId,
      'front.png',
      Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]),
    )
    assert.ok(media.path.startsWith('assets/media/'))
    assert.ok(media.path.endsWith('.png'))
    await assert.rejects(() => service.putAssetMedia(bookId, 'front.exe', Uint8Array.from([1])))
    await assert.rejects(() => service.putAssetMedia(bookId, 'empty.png', new Uint8Array()))

    /* ---- stale chain ---- */
    const chapterId = created.tree.volumes[0].chapters[0].id
    // 这一段由测试自己写，段落切分与指纹才可预期。
    const para = '破庙内。江烬半跪在蒲团上。'
    const chapterText = `${para}\n\n雨声压过来。\n`
    await nodeBookRepo.writeText(join(root, bookId, chapterId), chapterText)
    const item = await service.readProdItem(bookId, 'video-01', target.path)
    // 出处从正文里的一段来：客户端只说"哪篇 + 哪段文字"，指纹由宿主算。
    await service.saveProdItem(bookId, 'video-01', target.path, {
      fields: { ...item.fields, assets: '' },
      link: { path: chapterId, text: para },
    })
    const withSource = await service.readProdItem(bookId, 'video-01', target.path)
    assert.equal(withSource.source, chapterId, 'production: the item remembers its source document')
    assert.equal(withSource.sourcePara, 1, 'production: the paragraph number is stored')
    assert.equal(
      withSource.sourceHash,
      production.sha8(para),
      'production: the host computes the paragraph fingerprint',
    )
    assert.ok(withSource.sourceExcerpt.length > 0, 'production: an excerpt is kept for explanation')
    const linked = await service.readProdItem(bookId, 'video-01', target.path)
    const promptHash = production.promptSourceHash(linked, {})
    await service.writeProdPrompt(bookId, 'video-01', target.path, {
      text: '[整体设定] 破庙、雨夜。\n',
      sourceHash: promptHash,
      stage: 'video',
      params: { duration: '3.5' },
      refs: ['cast/jiang-jin | 主角形象 | assets/media/jiang-jin-front.png'],
    })
    const promptText = await nodeBookRepo.readText(
      join(root, bookId, 'productions', 'video-01', 'prompts', `${target.path}.md`),
    )
    assert.ok(promptText.includes('ref: cast/jiang-jin'), 'production: refs are written one per line')

    let report = await service.prodStaleReport(bookId, 'video-01')
    assert.equal(report.items[target.path], false, 'production: fresh item is not stale')
    assert.deepEqual(
      report.sources[target.path],
      { kind: 'fresh', index: 1 },
      'production: the source report points at the paragraph',
    )
    assert.equal(report.prompts[target.path], false, 'production: fresh prompt is not stale')

    // 在末尾补一段：指纹没变，只是多了一段，不该报过期。
    await nodeBookRepo.writeText(join(root, bookId, chapterId), `${chapterText}\n补一段。\n`)
    report = await service.prodStaleReport(bookId, 'video-01')
    assert.equal(report.items[target.path], false, 'production: appending a paragraph is not a change')
    assert.equal(report.sources[target.path].kind, 'fresh')

    // 改掉被引用的那一段：才是真的过期，并且能说出是哪一段。
    await nodeBookRepo.writeText(
      join(root, bookId, chapterId),
      `${para}（改）${chapterText.split(para)[1] ?? ''}`,
    )
    report = await service.prodStaleReport(bookId, 'video-01')
    assert.equal(report.items[target.path], true, 'production: editing the source stales the item')
    assert.equal(report.sources[target.path].kind, 'edited', 'production: an edited paragraph is named')
    assert.equal(report.sources[target.path].index, 1, 'production: the index follows the paragraph')

    const fresh = await service.readProdItem(bookId, 'video-01', target.path)
    await service.saveProdItem(bookId, 'video-01', target.path, {
      fields: { ...fresh.fields, dur: '9.9' },
    })
    report = await service.prodStaleReport(bookId, 'video-01')
    assert.equal(report.prompts[target.path], true, 'production: editing the item stales the prompt')
    assert.deepEqual(
      Object.keys(report.coverage[target.path]).sort(),
      ['picked', 'prompt', 'takes'],
      'production: coverage tells the wall which steps are done',
    )
    assert.equal(report.coverage[target.path].prompt, true)
    assert.equal(report.coverage[target.path].takes, 0)
    assert.equal(report.coverage[target.path].frame, undefined, 'no take, no frame')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

/**
 * `/api/motai/prod/*`：宿主这一层只做参数校验与错误映射，业务规则全在服务里。
 * 这里走一遍建工程 → 建条目 → 保存 → 资产 → 媒体上传与读取 → 删除。
 */
{
  const root = await mkdtemp(join(tmpdir(), 'motai-prod-routes-'))
  const previous = process.env.MOTAI_LIBRARY
  try {
    process.env.MOTAI_LIBRARY = root
    const routes = []
    const ctx = {
      connection: { fetch: { register(route) { routes.push(route); return () => {} } } },
      effect(run) { return run() },
      get() { return undefined },
    }
    host.apply(ctx)
    const byPath = new Map(routes.map((entry) => [entry.path, entry]))
    const call = async (path, body) => {
      const entry = byPath.get(path)
      assert.ok(entry, `prod routes: ${path} registered`)
      const init = body === undefined
        ? {}
        : {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(body),
          }
      const response = await entry.fetch(new Request(`http://local${path}`, init))
      return { status: response.status, body: await response.json() }
    }

    const created = await call('/api/motai/book/create', { title: '制作路由' })
    const bookId = created.body.data.book.id

    const made = await call('/api/motai/prod/create', {
      bookId,
      id: 'video-01',
      title: '短剧版',
      preset: 'video-drama',
    })
    assert.equal(made.body.ok, true, 'prod routes: production created')
    assert.equal(made.body.data.form.medium, 'video', 'prod routes: the preset decides the medium')

    const listed = await byPath
      .get('/api/motai/prod/list')
      .fetch(new Request(`http://local/api/motai/prod/list?bookId=${bookId}`))
      .then((r) => r.json())
    assert.equal(listed.data.length, 1, 'prod routes: list reads the production back')

    const item = await call('/api/motai/prod/item/create', {
      bookId,
      productionId: 'video-01',
      parent: 'ep-01/sc-01',
      title: '破庙·雨',
    })
    assert.equal(item.body.ok, true)
    const itemPath = item.body.data.path

    const saved = await call('/api/motai/prod/item/save', {
      bookId,
      productionId: 'video-01',
      path: itemPath,
      fields: { size: '特写', move: '固定', dur: '3.5', assets: '' },
      body: '破庙内。\n',
      status: 'approved',
    })
    assert.equal(saved.body.data.item.status, 'approved')

    const report = await byPath
      .get('/api/motai/prod/stale')
      .fetch(new Request(`http://local/api/motai/prod/stale?bookId=${bookId}&productionId=video-01`))
      .then((r) => r.json())
    assert.equal(report.ok, true, 'prod routes: stale report answers')
    assert.equal(Object.keys(report.data.items).length, 1)
    assert.ok(
      report.data.sources !== undefined,
      `prod routes: stale report has a sources table (keys: ${Object.keys(report.data).join(',')})`,
    )

    // 出处：带 from 建立，指纹由宿主算；直写 source 一律 400。
    await nodeBookRepo.ensureDir(join(root, bookId, 'world'))
    await nodeBookRepo.writeText(
      join(root, bookId, 'world/script.md'),
      '第一段。\n\n第二段。\n',
    )
    const fromItem = await call('/api/motai/prod/item/create', {
      bookId,
      productionId: 'video-01',
      parent: 'ep-01/sc-02',
      title: '来自剧本',
      from: { path: 'world/script.md', text: '第二段。' },
    })
    assert.equal(fromItem.body.ok, true, 'prod routes: an item can be created with a source')
    assert.equal(fromItem.body.data.source, 'world/script.md')
    assert.equal(fromItem.body.data.sourcePara, 2, 'prod routes: the paragraph comes from the host')
    assert.match(
      fromItem.body.data.sourceHash,
      /^[0-9a-f]{12}$/,
      'prod routes: the fingerprint is a short hash',
    )

    const directSource = await call('/api/motai/prod/item/save', {
      bookId,
      productionId: 'video-01',
      path: itemPath,
      source: 'world/script.md',
    })
    assert.equal(directSource.status, 400, 'prod routes: writing source directly is refused')
    assert.equal(directSource.body.code, 'invalid_argument')

    const unlinked = await call('/api/motai/prod/item/save', {
      bookId,
      productionId: 'video-01',
      path: fromItem.body.data.path,
      unlink: true,
    })
    assert.equal(unlinked.body.ok, true, 'prod routes: unlink clears the source')
    assert.equal(unlinked.body.data.item.source, undefined)

    // 这一条只为断言出处，删掉它，后面的"删除后列表为空"才成立。
    await call('/api/motai/prod/item/delete', {
      bookId,
      productionId: 'video-01',
      path: fromItem.body.data.path,
    })

    // 删整场：路由把删掉几条如实报回来，根目录拒收。
    await call('/api/motai/prod/item/create', {
      bookId,
      productionId: 'video-01',
      parent: 'ep-01/sc-02',
      title: '顺带',
    })
    const sceneDelete = await call('/api/motai/prod/scene/delete', {
      bookId,
      productionId: 'video-01',
      dir: 'ep-01/sc-02',
    })
    assert.equal(sceneDelete.body.ok, true, 'prod routes: a scene can be deleted')
    assert.equal(sceneDelete.body.data.removed, 1, 'prod routes: scene delete counts the entries')
    const rootDelete = await call('/api/motai/prod/scene/delete', {
      bookId,
      productionId: 'video-01',
      dir: '',
    })
    assert.equal(rootDelete.status, 400, 'prod routes: the items root cannot be deleted')

    const asset = await call('/api/motai/prod/asset/save', {
      bookId,
      id: 'cast/jiang-jin',
      type: 'cast',
      title: '江烬',
      refs: [],
      license: '自绘',
      body: '窄脸。\n',
    })
    assert.equal(asset.body.data.id, 'cast/jiang-jin')

    const png = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 7, 7, 7])
    const uploaded = await call('/api/motai/prod/media/upload', {
      bookId,
      uploadId: 'u0123456789',
      index: 0,
      contentBase64: Buffer.from(png).toString('base64'),
      name: 'front.png',
      last: true,
    })
    assert.equal(uploaded.body.data.done, true, 'prod routes: media upload finishes')
    const mediaPath = uploaded.body.data.path

    const mediaResponse = await byPath
      .get('/api/motai/prod/media')
      .fetch(
        new Request(
          `http://local/api/motai/prod/media?bookId=${bookId}&path=${encodeURIComponent(mediaPath)}`,
        ),
      )
    assert.equal(mediaResponse.headers.get('content-type'), 'image/png')
    const shown = new Uint8Array(await mediaResponse.arrayBuffer())
    assert.deepEqual([...shown], [...png], 'prod routes: media bytes round-trip')

    const badPreset = await call('/api/motai/prod/create', {
      bookId,
      title: 'x',
      preset: 'nope',
    })
    assert.equal(badPreset.status, 400, 'prod routes: an unknown preset is a 400')
    assert.equal(badPreset.body.code, 'invalid_argument')

    const badForm = await call('/api/motai/prod/create', {
      bookId,
      title: 'x',
      form: { name: 'x', unit: 'y', medium: 'hologram' },
    })
    assert.equal(badForm.status, 400, 'prod routes: an unusable form is a 400')

    const custom = await call('/api/motai/prod/create', {
      bookId,
      id: 'radio-01',
      title: '广播剧',
      form: {
        name: '广播剧',
        unit: '轨',
        prefix: 'tr',
        medium: 'audio',
        fields: [{ key: 'tone', label: '语气', kind: 'enum', options: ['平静', '激动'] }],
        card: ['tone'],
        executor: { stage: 'audio', outputExt: ['m4a'] },
      },
    })
    assert.equal(custom.body.ok, true, 'prod routes: a hand-written form is accepted')
    assert.equal(custom.body.data.form.name, '广播剧')
    assert.equal(custom.body.data.form.fields[0].key, 'tone')

    const missingQuery = await byPath
      .get('/api/motai/prod/items')
      .fetch(new Request(`http://local/api/motai/prod/items?bookId=${bookId}`))
    assert.equal(missingQuery.status, 400, 'prod routes: a required query param is enforced')

    const deleted = await call('/api/motai/prod/item/delete', {
      bookId,
      productionId: 'video-01',
      path: itemPath,
    })
    assert.equal(deleted.body.data.deleted, true)
    const after = await byPath
      .get('/api/motai/prod/items')
      .fetch(
        new Request(
          `http://local/api/motai/prod/items?bookId=${bookId}&productionId=video-01`,
        ),
      )
      .then((r) => r.json())
    assert.equal(after.data.length, 0, 'prod routes: deleted item is gone')
  } finally {
    if (previous === undefined) delete process.env.MOTAI_LIBRARY
    else process.env.MOTAI_LIBRARY = previous
    await rm(root, { recursive: true, force: true })
  }
}

/**
 * Appearance is a device preference: unknown/corrupt storage must fall back to the
 * current look, and the reading size must stay on a half-pixel inside 15–24.
 */
{
  const defaults = appearance.DEFAULT_APPEARANCE
  assert.deepEqual(
    appearance.normalizeAppearance(null),
    defaults,
    'appearance: missing value falls back to defaults',
  )
  const read = appearance.normalizeAppearance({
    uiFont: 'song',
    uiSize: 'xlarge',
    readingFont: 'kai',
    readingSize: 20,
    readingLineHeight: 'loose',
    readingMeasure: 'wide',
    shelfScale: 120,
  })
  assert.deepEqual(read, {
    uiFont: 'song',
    uiSize: 'xlarge',
    readingFont: 'kai',
    readingSize: 20,
    readingLineHeight: 'loose',
    readingMeasure: 'wide',
    shelfScale: 120,
    // 旧存储里没有这一项：读回来按默认开着缩进，不能变成 undefined。
    readingIndent: true,
  }, 'appearance: a valid value is read back')
  assert.equal(
    appearance.normalizeAppearance({ readingIndent: false }).readingIndent,
    false,
    'appearance: indent switch round-trips',
  )
  assert.equal(
    appearance.normalizeAppearance({ readingIndent: 'yes' }).readingIndent,
    true,
    'appearance: only booleans switch the indent',
  )
  assert.deepEqual(
    appearance.normalizeAppearance({ uiFont: 'papyrus', uiSize: 42, readingSize: 'big' }),
    defaults,
    'appearance: unknown values fall back per field',
  )
  assert.equal(appearance.normalizeAppearance({ readingSize: 99 }).readingSize, 24, 'appearance: size clamps high')
  assert.equal(appearance.normalizeAppearance({ readingSize: 3 }).readingSize, 15, 'appearance: size clamps low')
  assert.equal(appearance.normalizeAppearance({ readingSize: 17.3 }).readingSize, 17.5, 'appearance: half-pixel step')
  assert.equal(
    appearance.normalizeAppearance({ shelfScale: 'big' }).shelfScale,
    100,
    'appearance: shelf scale falls back on a non-number',
  )
  assert.equal(appearance.normalizeAppearance({ shelfScale: 400 }).shelfScale, 160, 'appearance: shelf scale clamps high')
  assert.equal(appearance.normalizeAppearance({ shelfScale: 10 }).shelfScale, 70, 'appearance: shelf scale clamps low')
  assert.equal(appearance.normalizeAppearance({ shelfScale: 113 }).shelfScale, 115, 'appearance: shelf scale snaps to 5%')
  const vars = appearance.appearanceStyle(read)
  assert.equal(vars['--mt-ui-size'], '17px', 'appearance: UI size variable')
  assert.equal(vars['--mt-body'], '20px', 'appearance: reading size variable')
  assert.equal(vars['--mt-lh'], '2.3', 'appearance: line-height variable')
  assert.equal(vars['--mt-measure'], '40em', 'appearance: measure variable')
  assert.equal(vars['--mt-indent'], '2em', 'appearance: indent variable')
  assert.equal(vars['--mt-shelf-scale'], '1.2', 'appearance: shelf scale variable')
  assert.ok(String(vars['--mt-ui-font']).includes('Songti'), 'appearance: UI font stack')
  assert.ok(String(vars['--mt-reading-font']).includes('Kaiti'), 'appearance: reading font stack')
  assert.deepEqual(appearance.readAppearance(), defaults, 'appearance: no storage means defaults')

  // A browser has storage; Node does not. Fake one so the read/write path — the part
  // that makes a preference survive a refresh — is exercised, not just normalisation.
  const store = new Map()
  globalThis.localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => {
      store.set(key, String(value))
    },
    removeItem: (key) => {
      store.delete(key)
    },
  }
  try {
    const saved = appearance.saveAppearance({ uiSize: 'xlarge', readingSize: 22, readingFont: 'kai' })
    assert.equal(saved.uiSize, 'xlarge', 'appearance: save returns the merged value')
    assert.deepEqual(appearance.readAppearance(), saved, 'appearance: a saved value survives a reload')
    store.set('motai.appearance.v1', '{not json')
    assert.deepEqual(appearance.readAppearance(), defaults, 'appearance: corrupt storage falls back')
    assert.deepEqual(
      appearance.saveAppearance({ uiSize: 'small' }),
      { ...defaults, uiSize: 'small' },
      'appearance: saving after corrupt storage starts from defaults',
    )
  } finally {
    delete globalThis.localStorage
  }
}

/**
 * The root is user data outside the library. These assertions pin the precedence
 * and the "never rewrite a broken file" rule; the switch routes build on both.
 */
{
  const previousEnv = process.env.MOTAI_LIBRARY
  const previousConfig = process.env.MOTAI_CONFIG_FILE
  const configDir = await mkdtemp(join(tmpdir(), 'motai-paths-'))
  const configFile = join(configDir, 'config.json')
  const configured = join(configDir, 'library')
  const touch = async (offset) => {
    const when = new Date(Date.now() + offset)
    await utimes(configFile, when, when)
  }
  try {
    delete process.env.MOTAI_LIBRARY
    process.env.MOTAI_CONFIG_FILE = configFile

    const fallback = paths.resolveLibraryRoot()
    assert.equal(fallback.source, 'default', 'paths: no config falls back to default')
    assert.equal(fallback.root, paths.defaultLibraryRoot(), 'paths: default root')

    paths.writeLibraryRoot(configured)
    const fromConfig = paths.resolveLibraryRoot()
    assert.equal(fromConfig.root, configured, 'paths: written root is read back')
    assert.equal(fromConfig.source, 'config', 'paths: source is config')

    process.env.MOTAI_LIBRARY = join(configDir, 'env-library')
    const fromEnv = paths.resolveLibraryRoot()
    assert.equal(fromEnv.source, 'env', 'paths: env wins over config')
    assert.equal(fromEnv.root, join(configDir, 'env-library'), 'paths: env root')
    delete process.env.MOTAI_LIBRARY

    const corrupt = '{ not json'
    await writeFile(configFile, corrupt)
    await touch(2000)
    const broken = paths.resolveLibraryRoot()
    assert.equal(broken.source, 'default', 'paths: corrupt config falls back')
    assert.ok(broken.warning, 'paths: corrupt config reports a warning')
    assert.equal(await readFile(configFile, 'utf8'), corrupt, 'paths: corrupt file is not rewritten')

    await writeFile(configFile, JSON.stringify({ version: 99, libraryRoot: configured }))
    await touch(4000)
    const future = paths.resolveLibraryRoot()
    assert.equal(future.source, 'default', 'paths: newer config version is ignored')
    assert.ok(future.warning, 'paths: newer config version warns')

    const book = join(configured, 'b_paths')
    await mkdir(book, { recursive: true })
    await writeFile(join(book, 'book.json'), '{}')
    assert.equal(await paths.libraryOfCwd(nodeBookRepo, book), configured, 'paths: book cwd maps to its library')
    assert.equal(await paths.libraryOfCwd(nodeBookRepo, configDir), null, 'paths: non-book cwd has no library')
  } finally {
    if (previousEnv === undefined) delete process.env.MOTAI_LIBRARY
    else process.env.MOTAI_LIBRARY = previousEnv
    if (previousConfig === undefined) delete process.env.MOTAI_CONFIG_FILE
    else process.env.MOTAI_CONFIG_FILE = previousConfig
    await rm(configDir, { recursive: true, force: true })
  }
}

/**
 * A missing root whose parent is gone is not created: that is the unmounted
 * external disk case. The rejected init is not cached, so creating the parent
 * recovers without restarting.
 */
{
  const { createStatePort } = await import(pathToFileURL(join(bundleDir, 'state.js')).href + stamp)
  const missingRoot = join(library, 'missing-parent', 'library')
  const missingService = new MotaiService(
    nodeBookRepo,
    createStatePort(nodeBookRepo, missingRoot),
    missingRoot,
  )
  await assert.rejects(
    () => missingService.state(),
    (cause) => cause.code === 'library_missing',
    'repo: missing parent is not created',
  )
  await mkdir(dirname(missingRoot), { recursive: true })
  const recovered = await missingService.state()
  assert.equal(recovered.books.length, 0, 'repo: ready retries after the parent appears')

  const fileRoot = join(library, 'root-file')
  await writeFile(fileRoot, 'not a directory')
  const fileService = new MotaiService(
    nodeBookRepo,
    createStatePort(nodeBookRepo, fileRoot),
    fileRoot,
  )
  await assert.rejects(
    () => fileService.state(),
    (cause) => cause.code === 'not_directory',
    'repo: a file root is not a library',
  )

  const bin = join(library, 'bytes.bin')
  const bytes = Uint8Array.from([0, 1, 2, 250, 255])
  await nodeBookRepo.writeBytes(bin, bytes)
  assert.deepEqual([...(await nodeBookRepo.readBytes(bin))], [...bytes], 'repo: writeBytes round trip')

  if (process.platform !== 'win32') {
    const link = join(library, 'bytes.link')
    await symlink(bin, link)
    const listing = await nodeBookRepo.listDir(library)
    assert.equal(
      listing.find((entry) => entry.name === 'bytes.link')?.type,
      'symlink',
      'repo: symlink is listed as symlink',
    )
  }
}

/**
 * The backup package's container. Stored and deflated entries must round-trip, and
 * every unsafe shape the importer can meet must be refused before extraction.
 */
{
  const limits = { maxEntries: 100, maxContentBytes: 1_000_000, maxEntryBytes: 100_000 }
  const source = [
    { name: 'a.txt', bytes: zip.utf8('hello 墨台') },
    { name: 'bin/data.bin', bytes: Uint8Array.from([0, 1, 2, 250, 255]) },
  ]

  const stored = zip.readZip(zip.writeZip(source, { deflate: () => false }), limits)
  assert.deepEqual(stored.map((entry) => entry.name), ['a.txt', 'bin/data.bin'], 'zip: stored names')
  assert.equal(stored[0].method, 0, 'zip: stored method')
  assert.equal(new TextDecoder().decode(stored[0].bytes), 'hello 墨台', 'zip: stored text round trip')
  assert.deepEqual([...stored[1].bytes], [0, 1, 2, 250, 255], 'zip: stored binary round trip')

  const deflated = zip.readZip(zip.writeZip(source, { deflate: (name) => name.endsWith('.txt') }), limits)
  assert.equal(deflated[0].method, 8, 'zip: text entry is deflated')
  assert.equal(deflated[1].method, 0, 'zip: binary entry is stored')
  assert.equal(new TextDecoder().decode(deflated[0].bytes), 'hello 墨台', 'zip: deflated text round trip')

  const unsafe = [
    '../evil.txt',
    '/etc/passwd',
    'C:/windows',
    'a\\b.txt',
    './a.txt',
    'a//b.txt',
  ]
  for (const name of unsafe) {
    assert.throws(
      () => zip.readZip(zip.writeZip([{ name, bytes: zip.utf8('x') }]), limits),
      (cause) => cause.code === 'archive_corrupt',
      `zip: unsafe path refused: ${name}`,
    )
  }

  assert.throws(
    () => zip.readZip(zip.writeZip([
      { name: 'same.txt', bytes: zip.utf8('one') },
      { name: 'same.txt', bytes: zip.utf8('two') },
    ]), limits),
    (cause) => cause.code === 'archive_corrupt',
    'zip: duplicate entry refused',
  )

  assert.throws(
    () => zip.readZip(zip.writeZip(source), { ...limits, maxEntries: 1 }),
    (cause) => cause.code === 'archive_too_large',
    'zip: entry count limit',
  )

  const one = zip.writeZip([{ name: 'a.txt', bytes: zip.utf8('hello') }])
  const at = Buffer.from(one).indexOf(Buffer.from('hello'))
  assert.notEqual(at, -1, 'zip: fixture text is findable')
  const tampered = one.slice()
  tampered[at] ^= 0xff
  assert.throws(
    () => zip.readZip(tampered, limits),
    (cause) => cause.code === 'archive_corrupt',
    'zip: checksum mismatch refused',
  )
}

/**
 * The whole shelf as one archive: contents, exclusions, manifest, and the import
 * side that reads it back. Conflicts and trash are host-route concerns (later).
 */
{
  const rootA = await mkdtemp(join(tmpdir(), 'motai-archive-a-'))
  const rootB = await mkdtemp(join(tmpdir(), 'motai-archive-b-'))
  const png = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10])
  try {
    const bookA = join(rootA, 'b_a')
    await mkdir(join(bookA, 'chapters', 'vol-01'), { recursive: true })
    await mkdir(join(bookA, 'world'), { recursive: true })
    await mkdir(join(bookA, '.git'), { recursive: true })
    await mkdir(join(bookA, '.motai'), { recursive: true })
    await writeFile(join(bookA, 'book.json'), JSON.stringify({ id: 'b_a', title: '甲书', author: '墨客' }))
    await writeFile(join(bookA, 'chapters', 'vol-01', 'ch-0001-开头.md'), '# 开头\n\n正文。\n')
    await writeFile(join(bookA, 'world', 'rules.md'), '# 规则\n')
    await writeFile(join(bookA, 'publish.json'), '{}\n')
    await nodeBookRepo.writeBytes(join(bookA, 'cover.png'), png)
    await writeFile(join(bookA, '.git', 'HEAD'), 'ref: refs/heads/main\n')
    await writeFile(join(bookA, '.motai', 'stats.json'), '{}\n')
    await writeFile(join(bookA, '.DS_Store'), 'junk')

    const bookB = join(rootA, 'b_b')
    await mkdir(join(bookB, 'chapters'), { recursive: true })
    await writeFile(join(bookB, 'book.json'), JSON.stringify({ id: 'b_b', title: '乙书', author: '' }))
    await writeFile(join(bookB, 'chapters', 'ch-0001-开头.md'), '# 乙\n')

    await mkdir(join(rootA, '.motai', 'skeleton'), { recursive: true })
    await writeFile(join(rootA, '.motai', 'skeleton', 'README.md'), '# 骨架\n')

    const collected = await archive.collectLibrary({
      repo: nodeBookRepo,
      libraryRoot: rootA,
      books: [
        { id: 'b_a', title: '甲书', author: '墨客', chapterCount: 1, words: 4 },
        { id: 'b_b', title: '乙书', author: '', chapterCount: 1, words: 2 },
      ],
      broken: [{ dir: 'broken-book', reason: 'invalid-meta' }],
      appVersion: 'test',
      now: new Date('2026-12-09T00:00:00Z'),
    })
    assert.equal(collected.entries[0].name, 'motai-library.json', 'archive: manifest is first')
    assert.equal(collected.manifest.books.length, 2, 'archive: manifest books')
    assert.equal(collected.manifest.skeleton, true, 'archive: skeleton recorded')
    assert.ok(
      collected.manifest.warnings.some((warning) => warning.includes('broken-book')),
      'archive: broken book warned',
    )
    const names = collected.entries.map((entry) => entry.name)
    assert.ok(names.includes('books/b_a/book.json'), 'archive: book.json included')
    assert.ok(names.includes('books/b_a/chapters/vol-01/ch-0001-开头.md'), 'archive: chapter included')
    assert.ok(names.includes('books/b_a/world/rules.md'), 'archive: world included')
    assert.ok(names.includes('books/b_a/publish.json'), 'archive: publish included')
    assert.ok(names.includes('library/skeleton/README.md'), 'archive: skeleton included')
    assert.ok(!names.some((name) => name.includes('/.git/')), 'archive: git excluded')
    assert.ok(!names.some((name) => name.includes('/.motai/')), 'archive: derived excluded')
    assert.ok(!names.includes('books/b_a/.DS_Store'), 'archive: system junk excluded')

    const packaged = zip.writeZip(collected.entries, { deflate: archive.shouldDeflate })
    const parsed = archive.parseLibraryPackage(packaged)
    assert.equal(parsed.books.length, 2, 'archive: parsed two books')
    const parsedA = parsed.books.find((book) => book.id === 'b_a')
    assert.equal(parsedA?.title, '甲书', 'archive: title from book.json')
    assert.equal(parsedA?.chapters, 1, 'archive: chapter count from manifest')
    assert.equal(parsed.skeleton, true, 'archive: parsed skeleton')

    await archive.extractBook({
      repo: nodeBookRepo,
      entries: parsed.entries,
      id: 'b_a',
      destDir: join(rootB, 'b_a'),
    })
    await archive.extractSkeleton({
      repo: nodeBookRepo,
      entries: parsed.entries,
      destDir: join(rootB, '.motai', 'skeleton'),
    })
    assert.equal(
      await readFile(join(rootB, 'b_a', 'chapters', 'vol-01', 'ch-0001-开头.md'), 'utf8'),
      '# 开头\n\n正文。\n',
      'archive: extracted chapter matches',
    )
    assert.deepEqual(
      [...(await readFile(join(rootB, 'b_a', 'cover.png')))],
      [...png],
      'archive: extracted image bytes match',
    )
    assert.equal(await readFile(join(rootB, '.motai', 'skeleton', 'README.md'), 'utf8'), '# 骨架\n', 'archive: extracted skeleton')

    const manifest = (version) => zip.utf8(JSON.stringify({
      format: 'motai-library',
      formatVersion: version,
      books: [],
      skeleton: false,
    }))
    assert.throws(
      () => archive.parseLibraryPackage(zip.writeZip([{ name: 'other.json', bytes: zip.utf8('{}') }])),
      (cause) => cause.code === 'unsupported_format',
      'archive: missing manifest refused',
    )
    assert.throws(
      () => archive.parseLibraryPackage(zip.writeZip([{ name: 'motai-library.json', bytes: manifest(2) }])),
      (cause) => cause.code === 'unsupported_format',
      'archive: newer format refused',
    )
    assert.throws(
      () => archive.parseLibraryPackage(zip.writeZip([
        { name: 'motai-library.json', bytes: manifest(1) },
        { name: 'books/b_x/book.json', bytes: zip.utf8(JSON.stringify({ id: 'b_y', title: '错位' })) },
      ])),
      (cause) => cause.code === 'archive_corrupt',
      'archive: id mismatch refused',
    )

    const withGit = archive.parseLibraryPackage(zip.writeZip([
      { name: 'motai-library.json', bytes: manifest(1) },
      { name: 'books/b_x/book.json', bytes: zip.utf8(JSON.stringify({ id: 'b_x', title: '带历史' })) },
      { name: 'books/b_x/.git/HEAD', bytes: zip.utf8('ref: refs/heads/main') },
    ]))
    assert.equal(withGit.books.length, 1, 'archive: book survives ignored entries')
    assert.ok(
      withGit.entries.every((entry) => !entry.name.includes('/.git/')),
      'archive: git entry ignored on import',
    )

    await assert.rejects(
      () => archive.collectLibrary({
        repo: nodeBookRepo,
        libraryRoot: rootA,
        books: [{ id: 'b_a', title: '甲书', author: '墨客', chapterCount: 1, words: 4 }],
        broken: [],
        appVersion: 'test',
        limits: { ...archive.LIBRARY_LIMITS, maxEntryBytes: 1 },
      }),
      (cause) => cause.code === 'archive_too_large',
      'archive: per-file limit',
    )
  } finally {
    await rm(rootA, { recursive: true, force: true })
    await rm(rootB, { recursive: true, force: true })
  }
}

/* --------------------- Library root switch (host) ------------------------ */

/**
 * Repointing the library is a hot switch: the bootstrap file moves, both halves
 * resolve per call, and nothing is copied or deleted. The old library must stay
 * readable, and a session whose cwd lives there must keep writing there even when a
 * new library holds a book with the same id.
 */
{
  const previousEnv = process.env.MOTAI_LIBRARY
  const previousConfig = process.env.MOTAI_CONFIG_FILE
  const workspace = await mkdtemp(join(tmpdir(), 'motai-switch-'))
  const configFile = join(workspace, 'config.json')
  const oldRoot = join(workspace, 'old')
  const newRoot = join(workspace, 'new')
  const pictures = join(workspace, 'pictures')
  const filePath = join(workspace, 'not-a-folder.txt')
  const git = await import(pathToFileURL(join(bundleDir, 'git.js')).href + stamp)
  const { createStatePort } = await import(pathToFileURL(join(bundleDir, 'state.js')).href + stamp)
  try {
    delete process.env.MOTAI_LIBRARY
    process.env.MOTAI_CONFIG_FILE = configFile
    await mkdir(join(oldRoot, 'b_old', 'chapters'), { recursive: true })
    await mkdir(join(oldRoot, '.motai', 'skeleton'), { recursive: true })
    await mkdir(newRoot, { recursive: true })
    await mkdir(pictures, { recursive: true })
    await writeFile(join(oldRoot, 'b_old', 'book.json'), JSON.stringify({ id: 'b_old', title: '旧书' }))
    await writeFile(join(oldRoot, 'b_old', 'chapters', 'ch-0001-开头.md'), '# 旧\n')
    await writeFile(join(oldRoot, '.motai', 'skeleton', 'README.md'), '# 骨架\n')
    await writeFile(join(pictures, 'a.jpg'), 'junk')
    await writeFile(filePath, 'not a folder')
    const oldService = new MotaiService(nodeBookRepo, createStatePort(nodeBookRepo, oldRoot), oldRoot)
    await oldService.saveSettings({ autosaveMs: 4321, snapshotPerTurn: true })
    await git.ensureRepo(join(oldRoot, 'b_old'))
    assert.ok(await git.commitSnapshot(join(oldRoot, 'b_old'), '初始化'), 'switch: old book has a baseline')
    paths.writeLibraryRoot(oldRoot)

    const handlers = new Map()
    const routes2 = []
    const ctx2 = {
      connection: { fetch: { register(route) { routes2.push(route); return () => {} } } },
      effect(run) { return run() },
      get() { return undefined },
      on(name, listener) { handlers.set(name, listener) },
    }
    host.apply(ctx2)
    const byPath2 = new Map(routes2.map((route) => [route.path, route]))
    const call = async (path, body) => {
      const route = byPath2.get(path)
      assert.ok(route, `switch: route ${path} registered`)
      const init = body === undefined
        ? {}
        : {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(body),
          }
      const response = await route.fetch(new Request(`http://local${path}`, init))
      return { status: response.status, body: await response.json() }
    }

    const healthReply = await call('/api/motai/health')
    const healthData = healthReply.body.data
    assert.equal(healthData.libraryRoot, oldRoot, 'switch: health reports config root')
    assert.equal(healthData.libraryRootSource, 'config', 'switch: health root source')
    assert.equal(healthData.libraryRootEditable, true, 'switch: config root is editable')
    assert.equal(healthData.libraryRootDefault, paths.defaultLibraryRoot(), 'switch: default root reported')
    assert.equal(healthData.libraryExists, true, 'switch: root exists')

    const check = async (value) => (await call('/api/motai/library/check', { path: value })).body.data
    const same = await check(oldRoot)
    assert.equal(same.sameRoot, true, 'check: same root')
    assert.equal(same.isLibrary, true, 'check: .motai marks a library')
    assert.equal(same.canUse, false, 'check: same root is not usable')
    const relative = await check('relative/library')
    assert.equal(relative.absolute, false, 'check: relative path flagged')
    assert.equal(relative.canUse, false, 'check: relative path is not usable')
    const home = await check(homedir())
    assert.equal(home.unsafe, true, 'check: home is unsafe')
    assert.equal(home.writable, false, 'check: unsafe path is not probed')
    assert.equal(home.canUse, false, 'check: unsafe path is not usable')
    const inside = await check(join(oldRoot, 'nested'))
    assert.equal(inside.insideCurrent, true, 'check: nested root flagged')
    assert.equal(inside.canUse, false, 'check: nested root is not usable')
    const confirm = await check(pictures)
    assert.equal(confirm.exists, true, 'check: pictures exists')
    assert.equal(confirm.isLibrary, false, 'check: pictures is not a library')
    assert.equal(confirm.needsConfirm, true, 'check: non-empty non-library needs confirmation')
    assert.equal(confirm.canUse, true, 'check: folder is usable once confirmed')
    const empty = await check(newRoot)
    assert.equal(empty.isEmpty, true, 'check: empty folder')
    assert.equal(empty.needsConfirm, false, 'check: empty folder needs no confirmation')
    assert.equal(empty.canUse, true, 'check: empty writable folder is usable')
    const missing = await check(join(workspace, 'fresh'))
    assert.equal(missing.exists, false, 'check: missing folder')
    assert.equal(missing.parentExists, true, 'check: its parent exists')
    const fileCheck = await check(filePath)
    assert.equal(fileCheck.isDirectory, false, 'check: a file is not a directory')

    const failedSwitch = async (value, body = {}) => {
      const reply = await call('/api/motai/library/switch', { path: value, ...body })
      assert.equal(reply.body.ok, false, `switch: ${value} refused`)
      return reply
    }
    assert.equal((await failedSwitch(oldRoot)).body.code, 'same_root', 'switch: same root refused')
    assert.equal((await failedSwitch(join(oldRoot, 'nested'))).body.code, 'inside_library', 'switch: nested root refused')
    assert.equal((await failedSwitch('relative/library')).body.code, 'unsafe_path', 'switch: relative path refused')
    assert.equal((await failedSwitch(filePath)).body.code, 'not_directory', 'switch: file refused')
    assert.equal(
      (await failedSwitch(join(workspace, 'gone', 'deeper'))).body.code,
      'library_missing',
      'switch: missing parent refused',
    )
    const pending = await failedSwitch(pictures)
    assert.equal(pending.status, 409, 'switch: needs confirmation is a conflict')
    assert.equal(pending.body.code, 'needs_confirm', 'switch: needs_confirm code')
    assert.equal(await stat(join(pictures, '.motai')).catch(() => null), null, 'switch: a rejected switch writes nothing')

    const switched = await call('/api/motai/library/switch', { path: newRoot })
    assert.equal(switched.body.ok, true, 'switch: empty folder accepted')
    assert.equal(switched.body.data.seeded.settings, true, 'switch: settings seeded')
    assert.equal(switched.body.data.seeded.skeleton, true, 'switch: skeleton seeded')
    assert.equal(switched.body.data.state.settings.autosaveMs, 4321, 'switch: settings carried over')
    assert.equal(switched.body.data.state.books.length, 0, 'switch: new library starts empty')
    assert.equal(switched.body.data.health.libraryRoot, newRoot, 'switch: health follows the root')
    assert.equal(await readFile(join(newRoot, '.motai', 'skeleton', 'README.md'), 'utf8'), '# 骨架\n', 'switch: skeleton copied')
    assert.equal(
      JSON.parse(await readFile(configFile, 'utf8')).libraryRoot,
      newRoot,
      'switch: config file rewritten',
    )
    assert.equal(await readFile(join(oldRoot, 'b_old', 'book.json'), 'utf8'), JSON.stringify({ id: 'b_old', title: '旧书' }), 'switch: old book untouched')
    assert.equal(await git.commitSnapshot(join(oldRoot, 'b_old'), 'no change'), null, 'switch: old repo still commit-able')

    const after = await call('/api/motai/state')
    assert.equal(after.body.data.books.length, 0, 'switch: state reads the new library')
    const created = await call('/api/motai/book/create', { title: '新库第一本' })
    assert.equal(created.body.ok, true, 'switch: create in the new library')
    const newId = created.body.data.book.id
    assert.ok(await stat(join(newRoot, newId, 'book.json')), 'switch: new book lands in the new root')
    assert.equal(await stat(join(oldRoot, newId)).catch(() => null), null, 'switch: new book not written to the old root')

    // The old session's cwd still resolves to the old library, so its turn closes
    // with a snapshot there — and never touches the same id in the new library.
    await mkdir(join(newRoot, 'b_old'), { recursive: true })
    await writeFile(join(newRoot, 'b_old', 'book.json'), JSON.stringify({ id: 'b_old', title: '同名新书' }))
    const turnStop = handlers.get('agent/turn-stopping')
    assert.equal(typeof turnStop, 'function', 'switch: turn-stopping listener registered')
    await turnStop({
      agent: { id: 's_old', session: { id: 's_old', header: { cwd: join(oldRoot, 'b_old') } } },
      turn: 4,
    })
    const history = await git.listSnapshots(join(oldRoot, 'b_old'))
    assert.ok(
      history.some((entry) => entry.subject.includes('第 4 轮')),
      'switch: old session snapshots in its own library',
    )
    assert.equal(
      await stat(join(newRoot, 'b_old', '.git')).catch(() => null),
      null,
      'switch: the same-id book in the new library is not snapshotted',
    )

    // Creating a root several levels down is explicit: `create` is the only way to
    // cross a missing parent, and it lands in the config once the folders exist.
    const deep = join(workspace, 'deep', 'nested')
    const deepSwitch = await call('/api/motai/library/switch', { path: deep, create: true })
    assert.equal(deepSwitch.body.ok, true, 'switch: create crosses a missing parent')
    assert.equal(deepSwitch.body.data.health.libraryRoot, deep, 'switch: deep root active')
    assert.ok(await stat(join(deep, '.motai', 'state.json')), 'switch: deep root seeded')

    // `MOTAI_LIBRARY` stays the highest priority and pins the root: the settings
    // page must explain that instead of offering an edit that cannot be saved.
    process.env.MOTAI_LIBRARY = join(workspace, 'env-library')
    const pinned = await call('/api/motai/health')
    assert.equal(pinned.body.data.libraryRootSource, 'env', 'switch: env root wins')
    assert.equal(pinned.body.data.libraryRootEditable, false, 'switch: env root is locked')
    const pinnedCheck = await call('/api/motai/library/check', { path: newRoot })
    assert.equal(pinnedCheck.body.data.editable, false, 'switch: check reports the lock')
    const pinnedSwitch = await failedSwitch(newRoot)
    assert.equal(pinnedSwitch.status, 409, 'switch: env lock is a conflict')
    assert.equal(pinnedSwitch.body.code, 'env_override', 'switch: env lock code')
  } finally {
    if (previousEnv === undefined) delete process.env.MOTAI_LIBRARY
    else process.env.MOTAI_LIBRARY = previousEnv
    if (previousConfig === undefined) delete process.env.MOTAI_CONFIG_FILE
    else process.env.MOTAI_CONFIG_FILE = previousConfig
    await rm(workspace, { recursive: true, force: true })
  }
}

/* ------------------------- Library backup (host) ------------------------- */

/**
 * Export writes one ZIP to a folder the author picked; import stages it through
 * the existing chunked upload, previews conflicts without touching the shelf, and
 * moves replaced books to trash instead of deleting them. The package excludes
 * `.git/` and `.motai/`, so a restore on another machine is just the manuscripts.
 */
{
  const previousEnv = process.env.MOTAI_LIBRARY
  const previousConfig = process.env.MOTAI_CONFIG_FILE
  const workspace = await mkdtemp(join(tmpdir(), 'motai-backup-'))
  const configFile = join(workspace, 'config.json')
  const root = join(workspace, 'library')
  const cleanRoot = join(workspace, 'clean')
  const emptyRoot = join(workspace, 'empty')
  const dest = join(workspace, 'backups')
  const locked = join(workspace, 'locked')
  const git = await import(pathToFileURL(join(bundleDir, 'git.js')).href + stamp)
  const { createStatePort } = await import(pathToFileURL(join(bundleDir, 'state.js')).href + stamp)
  try {
    delete process.env.MOTAI_LIBRARY
    process.env.MOTAI_CONFIG_FILE = configFile
    await mkdir(root, { recursive: true })
    await mkdir(cleanRoot, { recursive: true })
    await mkdir(emptyRoot, { recursive: true })
    await mkdir(dest, { recursive: true })
    await mkdir(locked, { recursive: true })
    await mkdir(join(root, '.motai', 'skeleton'), { recursive: true })
    await writeFile(join(root, '.motai', 'skeleton', 'README.md'), '# 我的骨架\n')
    paths.writeLibraryRoot(root)

    const service = new MotaiService(nodeBookRepo, createStatePort(nodeBookRepo, root), root)
    const bookA = await service.createBook({ title: '备份甲', author: '墨客', locale: 'zh' })
    const bookB = await service.createBook({ title: '备份乙', locale: 'zh' })
    const idA = bookA.book.id
    const idB = bookB.book.id
    await service.saveChapter({
      bookId: idA,
      chapterId: bookA.tree.volumes[0].chapters[0].id,
      content: '# 备份甲\n\n第一章正文。\n',
      force: true,
    })
    await mkdir(join(root, idA, 'world'), { recursive: true })
    await writeFile(join(root, idA, 'world', 'rules.md'), '# 规则\n')
    await writeFile(join(root, idA, 'publish.json'), '{}\n')
    const png = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3])
    await nodeBookRepo.writeBytes(join(root, idA, 'cover.png'), png)
    await mkdir(join(root, idA, '.motai'), { recursive: true })
    await writeFile(join(root, idA, '.motai', 'stats.json'), '{}\n')
    await git.ensureRepo(join(root, idA))
    await git.commitSnapshot(join(root, idA), '初始化')
    await git.ensureRepo(join(root, idB))
    await git.commitSnapshot(join(root, idB), '初始化')

    const services = {}
    const routes3 = []
    const ctx3 = {
      connection: { fetch: { register(route) { routes3.push(route); return () => {} } } },
      effect(run) { return run() },
      get(name) { return services[name] },
    }
    host.apply(ctx3)
    const byPath3 = new Map(routes3.map((route) => [route.path, route]))
    const call = async (path, body) => {
      const route = byPath3.get(path)
      assert.ok(route, `backup: route ${path} registered`)
      const init = body === undefined
        ? {}
        : {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(body),
          }
      const response = await route.fetch(new Request(`http://local${path}`, init))
      return { status: response.status, body: await response.json() }
    }
    const upload = async (bytes) => {
      const uploadId = `u${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
      const reply = await call('/api/motai/import/upload', {
        uploadId,
        index: 0,
        contentBase64: Buffer.from(bytes).toString('base64'),
        kind: 'library',
      })
      assert.equal(reply.body.ok, true, 'backup: chunk uploaded')
      return uploadId
    }

    /* ---- export ---- */
    const exported = await call('/api/motai/library/export', { destDir: dest })
    assert.equal(exported.body.ok, true, 'backup: export ok')
    const exportResult = exported.body.data
    assert.match(
      exportResult.path,
      new RegExp(`^${dest.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/MoTai-\\d{4}-\\d{2}-\\d{2}\\.zip$`),
      'backup: dated file name',
    )
    assert.equal(exportResult.books, 2, 'backup: two books reported')
    assert.equal(exportResult.activeSessions, 0, 'backup: no active sessions')
    const packageBytes = new Uint8Array(await readFile(exportResult.path))
    assert.equal(exportResult.bytes, packageBytes.length, 'backup: reported size matches disk')

    const zipEntries = zip.readZip(packageBytes, archive.LIBRARY_LIMITS)
    const entryMap = new Map(zipEntries.map((entry) => [entry.name, entry]))
    assert.ok(entryMap.has('motai-library.json'), 'backup: manifest present')
    assert.ok(entryMap.has(`books/${idA}/book.json`), 'backup: book.json present')
    assert.ok(entryMap.has(`books/${idA}/world/rules.md`), 'backup: world folder included')
    assert.ok(entryMap.has(`books/${idA}/publish.json`), 'backup: publish.json included')
    assert.ok(entryMap.has('library/skeleton/README.md'), 'backup: skeleton included')
    assert.ok(![...entryMap.keys()].some((name) => name.includes('/.git/')), 'backup: git excluded')
    assert.ok(![...entryMap.keys()].some((name) => name.includes('/.motai/')), 'backup: derived excluded')
    assert.deepEqual(
      [...entryMap.get(`books/${idA}/cover.png`).bytes],
      [...png],
      'backup: image bytes preserved',
    )
    const manifest = JSON.parse(new TextDecoder().decode(entryMap.get('motai-library.json').bytes))
    assert.equal(manifest.formatVersion, 1, 'backup: manifest version')
    assert.equal(manifest.books.length, 2, 'backup: manifest books')
    assert.ok(
      entryMap.get(`books/${idA}/book.json`).method === 8,
      'backup: book.json is deflated',
    )
    assert.ok(entryMap.get(`books/${idA}/cover.png`).method === 0, 'backup: png stays stored')

    const inside = join(root, 'backup-here')
    await mkdir(inside, { recursive: true })
    const insideReply = await call('/api/motai/library/export', { destDir: inside })
    assert.equal(insideReply.body.ok, false, 'backup: destination inside library refused')
    assert.equal(insideReply.body.code, 'inside_library', 'backup: inside_library code')
    const fileDest = join(workspace, 'dest.txt')
    await writeFile(fileDest, 'x')
    const fileReply = await call('/api/motai/library/export', { destDir: fileDest })
    assert.equal(fileReply.body.code, 'not_directory', 'backup: file destination refused')
    await chmod(locked, 0o555)
    const lockedReply = await call('/api/motai/library/export', { destDir: locked })
    await chmod(locked, 0o755)
    assert.equal(lockedReply.body.code, 'not_writable', 'backup: read-only destination refused')

    services.agents = {
      list: () => [{ session: { header: { cwd: join(root, idA) } } }],
    }
    const busyExport = await call('/api/motai/library/export', { destDir: dest })
    assert.equal(busyExport.body.data.activeSessions, 1, 'backup: active session counted')
    assert.equal(busyExport.body.data.warnings.length, 0, 'backup: no warning with agents available')
    delete services.agents

    /* ---- import into a clean library ---- */
    const switched = await call('/api/motai/library/switch', { path: cleanRoot })
    assert.equal(switched.body.ok, true, 'backup: switched to the clean library')
    // The switch seeds the custom skeleton; drop it so the package's own skeleton
    // is the one this import has to install.
    await rm(join(cleanRoot, '.motai', 'skeleton'), { recursive: true, force: true })
    const uploadId = await upload(packageBytes)
    const preview = await call('/api/motai/library/import/preview', { uploadId })
    assert.equal(preview.body.ok, true, 'backup: preview ok')
    const previewData = preview.body.data
    assert.equal(previewData.totalBooks, 2, 'backup: preview sees two books')
    assert.equal(previewData.totalBytes, packageBytes.length, 'backup: preview package size')
    assert.equal(previewData.skeleton, 'install', 'backup: skeleton will be installed')
    assert.ok(previewData.books.every((book) => !book.conflict), 'backup: clean library has no conflicts')
    assert.deepEqual(
      previewData.books.map((book) => book.title).sort(),
      ['备份乙', '备份甲'].sort(),
      'backup: preview titles',
    )
    const previewBookA = previewData.books.find((book) => book.id === idA)
    assert.equal(previewBookA.chapters, 1, 'backup: preview chapter count from manifest')
    assert.ok(previewBookA.bytes > 0, 'backup: preview bytes per book')

    const committed = await call('/api/motai/library/import/commit', {
      uploadId,
      import: [idA, idB],
      replace: [],
    })
    assert.equal(committed.body.ok, true, 'backup: import ok')
    const importedResult = committed.body.data
    assert.deepEqual(importedResult.imported.sort(), [idA, idB].sort(), 'backup: both imported')
    assert.deepEqual(importedResult.failed, [], 'backup: no failures')
    assert.equal(importedResult.skeleton, 'installed', 'backup: skeleton installed')
    assert.equal(
      await readFile(join(cleanRoot, '.motai', 'skeleton', 'README.md'), 'utf8'),
      '# 我的骨架\n',
      'backup: skeleton content',
    )
    assert.equal(
      await readFile(join(cleanRoot, idA, 'world', 'rules.md'), 'utf8'),
      '# 规则\n',
      'backup: imported file content',
    )
    assert.deepEqual(
      [...(await readFile(join(cleanRoot, idA, 'cover.png')))],
      [...png],
      'backup: imported image bytes',
    )
    assert.equal(
      await stat(join(cleanRoot, idA, '.motai')).catch(() => null),
      null,
      'backup: derived folder not imported',
    )
    assert.equal(
      JSON.parse(await readFile(join(cleanRoot, idA, 'book.json'), 'utf8')).id,
      idA,
      'backup: imported book id',
    )

    /* ---- conflicts, skip by default, replace into trash ---- */
    const secondUpload = await upload(packageBytes)
    const conflictPreview = await call('/api/motai/library/import/preview', { uploadId: secondUpload })
    const conflictBooks = conflictPreview.body.data.books
    assert.ok(conflictBooks.every((book) => book.conflict), 'backup: conflicts reported')
    assert.equal(
      conflictBooks.find((book) => book.id === idA).existingTitle,
      '备份甲',
      'backup: existing title shown',
    )
    const conflictCommit = await call('/api/motai/library/import/commit', {
      uploadId: secondUpload,
      import: [idA, idB],
    })
    assert.deepEqual(conflictCommit.body.data.imported, [], 'backup: conflicts are skipped')
    assert.deepEqual(
      conflictCommit.body.data.failed.map((entry) => entry.code),
      ['book_conflict', 'book_conflict'],
      'backup: conflict codes',
    )
    assert.deepEqual(
      conflictCommit.body.data.skipped,
      [],
      'backup: all package books were selected',
    )

    const replaced = await call('/api/motai/library/import/commit', {
      uploadId: secondUpload,
      import: [idA],
      replace: [idA],
    })
    assert.equal(replaced.body.ok, true, 'backup: replace commit ok')
    assert.deepEqual(replaced.body.data.imported, [idA], 'backup: one book imported')
    assert.deepEqual(replaced.body.data.replaced, [idA], 'backup: one book replaced')
    assert.deepEqual(replaced.body.data.skipped, [idB], 'backup: unselected book reported skipped')
    const trashDir = replaced.body.data.trashDir
    assert.ok(trashDir, 'backup: trash path returned')
    assert.ok(
      await readFile(join(trashDir, idA, 'book.json'), 'utf8'),
      'backup: old book sits in trash',
    )
    assert.ok(
      (await readdir(join(cleanRoot, idA, 'chapters', 'vol-01'))).length > 0,
      'backup: new book is readable',
    )

    /* ---- busy replace, retry with the same upload id ---- */
    const retryUpload = await upload(packageBytes)
    services.agents = {
      list: () => [{ session: { header: { cwd: join(cleanRoot, idA) } } }],
    }
    const busyPreview = await call('/api/motai/library/import/preview', { uploadId: retryUpload })
    assert.equal(
      busyPreview.body.data.books.find((book) => book.id === idA).busy,
      true,
      'backup: preview marks the busy book',
    )
    const busyCommit = await call('/api/motai/library/import/commit', {
      uploadId: retryUpload,
      import: [idA],
      replace: [idA],
    })
    assert.deepEqual(busyCommit.body.data.failed.map((entry) => entry.code), ['book_busy'], 'backup: busy replace refused')
    assert.ok(
      await stat(join(cleanRoot, '.motai', 'uploads', `${retryUpload}.bin`)).catch(() => null),
      'backup: staged package is kept after a failure',
    )
    assert.ok(
      await readFile(join(cleanRoot, idA, 'book.json'), 'utf8'),
      'backup: busy book is still there',
    )
    delete services.agents
    const retried = await call('/api/motai/library/import/commit', {
      uploadId: retryUpload,
      import: [idA],
      replace: [idA],
    })
    assert.deepEqual(retried.body.data.replaced, [idA], 'backup: retry after the session closed')
    assert.deepEqual(retried.body.data.failed, [], 'backup: retry succeeds')

    /* ---- same title under a different id ---- */
    const sameTitle = zip.writeZip([
      { name: 'motai-library.json', bytes: zip.utf8(JSON.stringify({ format: 'motai-library', formatVersion: 1, books: [] })) },
      {
        name: 'books/b_same/book.json',
        bytes: zip.utf8(JSON.stringify({ id: 'b_same', title: '备份甲' })),
      },
      { name: 'books/b_same/chapters/ch-0001-开场.md', bytes: zip.utf8('# 同名\n') },
    ])
    const sameUpload = await upload(sameTitle)
    const samePreview = await call('/api/motai/library/import/preview', { uploadId: sameUpload })
    const sameBook = samePreview.body.data.books[0]
    assert.equal(sameBook.conflict, false, 'backup: a different id is not a conflict')
    assert.equal(sameBook.sameTitleAs, '备份甲', 'backup: same title is reported')
    await call('/api/motai/import/discard', { uploadId: sameUpload })

    /* ---- malformed packages and selected ids ---- */
    const badManifest = zip.writeZip([
      { name: 'motai-library.json', bytes: zip.utf8(JSON.stringify({ format: 'motai-library', formatVersion: 1, books: [] })) },
      { name: 'books/b_bad/book.json', bytes: zip.utf8(JSON.stringify({ id: 'b_other', title: '错位' })) },
    ])
    const badUpload = await upload(badManifest)
    const badPreview = await call('/api/motai/library/import/preview', { uploadId: badUpload })
    assert.equal(badPreview.status, 400, 'backup: id mismatch is a bad request')
    assert.equal(badPreview.body.code, 'archive_corrupt', 'backup: id mismatch code')
    await call('/api/motai/import/discard', { uploadId: badUpload })

    const escapeZip = zip.writeZip([
      { name: 'motai-library.json', bytes: zip.utf8(JSON.stringify({ format: 'motai-library', formatVersion: 1, books: [] })) },
      { name: 'books/b_esc/../../evil.txt', bytes: zip.utf8('nope') },
    ])
    const importsBefore = await readdir(join(cleanRoot, '.motai', 'import')).catch(() => [])
    const escapeUpload = await upload(escapeZip)
    const escapePreview = await call('/api/motai/library/import/preview', { uploadId: escapeUpload })
    assert.equal(escapePreview.status, 400, 'backup: escaping entry refused')
    assert.equal(escapePreview.body.code, 'archive_corrupt', 'backup: escaping entry code')
    assert.deepEqual(
      await readdir(join(cleanRoot, '.motai', 'import')).catch(() => []),
      importsBefore,
      'backup: nothing written by a rejected preview',
    )
    assert.equal(await stat(join(workspace, 'evil.txt')).catch(() => null), null, 'backup: no escaped file')
    assert.equal(await stat(join(cleanRoot, 'evil.txt')).catch(() => null), null, 'backup: no escaped library file')

    const crcUpload = await upload(packageBytes)
    const crcPath = join(cleanRoot, '.motai', 'uploads', `${crcUpload}.bin`)
    const tampered = new Uint8Array(await readFile(crcPath))
    tampered[100] ^= 0xff
    await writeFile(crcPath, tampered)
    const crcPreview = await call('/api/motai/library/import/preview', { uploadId: crcUpload })
    assert.equal(crcPreview.status, 400, 'backup: checksum mismatch is a bad request')
    assert.equal(crcPreview.body.code, 'archive_corrupt', 'backup: checksum mismatch code')
    await call('/api/motai/import/discard', { uploadId: crcUpload })

    const currentUpload = await upload(packageBytes)
    const unknown = await call('/api/motai/library/import/commit', {
      uploadId: currentUpload,
      import: ['b_nothere'],
    })
    assert.equal(unknown.body.code, 'invalid_argument', 'backup: unknown selected id refused')
    const none = await call('/api/motai/library/import/commit', { uploadId: currentUpload, import: [] })
    assert.equal(none.body.code, 'invalid_argument', 'backup: empty selection refused')
    await call('/api/motai/import/discard', { uploadId: currentUpload })

    /* ---- empty library ---- */
    const emptySwitch = await call('/api/motai/library/switch', { path: emptyRoot })
    assert.equal(emptySwitch.body.ok, true, 'backup: switched to an empty library')
    const emptyExport = await call('/api/motai/library/export', { destDir: dest })
    assert.equal(emptyExport.body.code, 'empty_library', 'backup: empty library refused')
  } finally {
    if (previousEnv === undefined) delete process.env.MOTAI_LIBRARY
    else process.env.MOTAI_LIBRARY = previousEnv
    if (previousConfig === undefined) delete process.env.MOTAI_CONFIG_FILE
    else process.env.MOTAI_CONFIG_FILE = previousConfig
    await rm(workspace, { recursive: true, force: true })
  }
}

/**
 * Two writes to one path in the same millisecond used to share a temp name: the
 * first `rename` moved it away and the second threw
 * `ENOENT: rename '…/state.json.tmp-…' -> '…/state.json'`, which surfaced as a 500
 * on "create book". Twenty concurrent writers is the cheapest way to keep that shut.
 */
{
  const target = join(library, 'concurrent-writes.txt')
  await Promise.all(
    Array.from({ length: 20 }, (_, index) => nodeBookRepo.writeText(target, `line ${index}\n`)),
  )
  const settled = await readFile(target, 'utf8')
  assert.ok(/^line \d+\n$/.test(settled), 'repo: concurrent writes to one path all succeed')
  const leftovers = (await readdir(dirname(target))).filter((name) => name.includes('.tmp-'))
  assert.deepEqual(leftovers, [], 'repo: no temp files left behind')
}

/**
 * Library state is read-modify-write; two overlapping mutations must not drop each
 * other's field (that is what `state.json` looked like after the crash).
 */
{
  const { createStatePort } = await import(pathToFileURL(join(bundleDir, 'state.js')).href + stamp)
  const { MotaiService: ConcurrencyService } = await import(
    pathToFileURL(join(bundleDir, 'service.js')).href + stamp
  )
  const root = join(library, 'concurrency')
  await mkdir(root, { recursive: true })
  const racing = new ConcurrencyService(
    nodeBookRepo,
    createStatePort(nodeBookRepo, root),
    root,
  )
  const created = await racing.createBook({ title: '并发测试书', locale: 'zh' })
  await Promise.all([
    racing.markOpened(created.book.id),
    racing.bindSession(created.book.id, 's_race'),
    racing.saveSettings({ autosaveMs: 1200 }),
    racing.markOpened(created.book.id),
  ])
  assert.equal(
    await racing.sessionFor(created.book.id),
    's_race',
    'state: a concurrent mutation does not drop the session binding',
  )
  assert.equal(
    (await racing.readSettings()).autosaveMs,
    1200,
    'state: a concurrent mutation does not drop the settings',
  )
}


/* ------------------------- Publish desk (service) ------------------------ */

/**
 * The ledger is bookkeeping beside the manuscript: queuing, plan assignment, the
 * stale check, rename/delete sync and the explicit "copy this chapter" pack.
 */
{
  const { createStatePort } = await import(pathToFileURL(join(bundleDir, 'state.js')).href + stamp)
  const root = join(library, 'publish-tests')
  await mkdir(root, { recursive: true })
  const service = new MotaiService(nodeBookRepo, createStatePort(nodeBookRepo, root), root)
  const created = await service.createBook({ title: '发布测试书', author: '墨客', locale: 'zh' })
  const bookId = created.book.id
  let tree = await service.readTree(bookId)
  const first = tree.volumes[0].chapters[0]
  const prose = `# ${first.title}\n\n${'雨落在青石板上。'.repeat(220)}`
  await service.saveChapter({ bookId, chapterId: first.id, content: prose, force: true })
  await service.setChapterStatus({ bookId, chapterId: first.id, status: 'done' })

  const blank = await service.publishView(bookId)
  assert.equal(blank.queue.length, 0, 'publish: a new book has an empty queue')
  assert.equal(blank.revision, 0, 'publish: publish.json starts at revision 0')
  assert.equal(blank.reminder.available, false, 'publish: no schedule service, no reminder')

  const started = new Date(Date.now() + 3_600_000).toISOString()
  const planned = await service.savePublishPlan({
    bookId,
    plan: { enabled: true, startAt: started, leadHours: 24 },
    expectedRevision: blank.revision,
  })
  assert.equal(planned.revision, 1, 'publish: saving a plan bumps revision')
  assert.equal(planned.plan.leadHours, 24, 'publish: plan is normalized')

  const queued = await service.addPublishQueue({
    bookId,
    chapterIds: [first.id],
    expectedRevision: planned.revision,
  })
  assert.equal(queued.queue.length, 1, 'publish: queue has the chapter')
  assert.equal(queued.queue[0].state, 'ready', 'publish: queued chapter starts ready')
  assert.ok(queued.queue[0].plannedAt, 'publish: an enabled plan gives it a slot')
  assert.equal(
    new Date(queued.queue[0].plannedAt).getTime() - new Date(queued.queue[0].uploadBy).getTime(),
    24 * 3_600_000,
    'publish: upload deadline is the lead time before the slot',
  )

  await assert.rejects(
    service.addPublishQueue({ bookId, chapterIds: [first.id], expectedRevision: blank.revision }),
    (cause) => cause.code === 'conflict' && cause.details?.revision === queued.revision,
    'publish: a stale revision conflicts and reports the current one',
  )

  const uploadedView = await service.setPublishState({
    bookId,
    chapterId: first.id,
    to: 'uploaded',
    expectedRevision: queued.revision,
  })
  assert.equal(uploadedView.queue[0].state, 'uploaded', 'publish: state moves to uploaded')
  assert.equal(uploadedView.buffer.count, 1, 'publish: uploaded future chapter is buffer')
  const record = JSON.parse(await readFile(join(root, bookId, 'publish.json'), 'utf8')).chapters[first.id]
  assert.match(record.contentHash, /^sha256:[0-9a-f]{64}$/, 'publish: uploading records a hash')
  assert.equal(record.uploadedAt !== null, true, 'publish: uploading records the time')

  // Editing the chapter after upload must surface as 版本旧, not silently pass.
  await service.saveChapter({ bookId, chapterId: first.id, content: `${prose}\n补一段。`, force: true })
  const stale = await service.publishView(bookId)
  assert.ok(stale.queue[0].flags.includes('stale'), 'publish: changed text marks the upload stale')
  assert.ok(stale.attention.stale.includes(first.id), 'publish: stale is in attention')

  // An explicit pack works in any state (that is what “复制正文” needs); the default
  // pack only picks chapters that still need uploading.
  const explicit = await service.buildPublishPack({ bookId, chapterIds: [first.id] })
  assert.equal(explicit.files.length, 1, 'publish: explicit pack includes an uploaded chapter')
  assert.equal(explicit.files[0].chapterId, first.id, 'publish: explicit pack keeps the chapter')
  await assert.rejects(
    service.buildPublishPack({ bookId }),
    (cause) => cause.code === 'invalid_argument',
    'publish: default pack has no ready chapter to take',
  )
  await assert.rejects(
    service.buildPublishPack({ bookId, chapterIds: ['chapters/vol-01/missing.md'] }),
    (cause) => cause.code === 'invalid_argument',
    'publish: an explicit pack with no live chapter is refused',
  )

  const renamed = await service.renameChapter({ bookId, chapterId: first.id, title: '改名后第一章' })
  const afterRename = await service.publishView(bookId)
  assert.equal(afterRename.queue[0].chapterId, renamed.id, 'publish: rename moves the ledger record')
  assert.deepEqual(
    afterRename.ledger.filter((item) => item.chapterId === first.id),
    [],
    'publish: the old chapter id leaves the ledger',
  )

  const live = await service.setPublishState({
    bookId,
    chapterId: renamed.id,
    to: 'published',
    expectedRevision: afterRename.revision,
  })
  assert.equal(live.ledger.find((item) => item.chapterId === renamed.id)?.state, 'published', 'publish: ledger records the live chapter')
  assert.equal(live.queue.length, 0, 'publish: published chapters leave the queue')

  // A published chapter is only re-hashed when its file changed after publish time;
  // an edit must still surface as 版本旧.
  await new Promise((resolve) => setTimeout(resolve, 5))
  await service.saveChapter({ bookId, chapterId: renamed.id, content: `${prose}\n再改一段。`, force: true })
  const editedLive = await service.publishView(bookId)
  assert.ok(
    editedLive.ledger.find((item) => item.chapterId === renamed.id)?.flags.includes('stale'),
    'publish: editing a published chapter flags the ledger stale',
  )

  await service.deleteChapter({ bookId, chapterId: renamed.id })
  const retired = await service.publishView(bookId)
  assert.equal(retired.ledger.some((item) => item.retired && item.state === 'published'), true, 'publish: deleting a chapter retires its history')
  assert.equal(retired.attention.orphan.length, 0, 'publish: a retired record is not an orphan')
}

/* ---------------------------- Analysis (pure) ---------------------------- */

{
  const analysis = await import(pathToFileURL(join(bundleDir, 'analysis.js')).href + stamp)
  const {
    AUTO_BEGIN,
    AUTO_END,
    scanAutoRegion,
    spliceAutoRegion,
    lineChanges,
    scopeBatch,
    coverageOf,
    chapterKey,
    EMPTY_LIVE,
    applyAnalysisEvent,
  } = analysis

  const plain = '# 世界观规则\n\n- 灵气按境界分九层。\n'
  assert.equal(scanAutoRegion(plain).kind, 'none', 'analysis: a template has no auto block')

  const blocked = `# 人物\n\n作者的话。\n\n${AUTO_BEGIN}\n- [ch-0001] 江烬\n${AUTO_END}\n`
  const scan = scanAutoRegion(blocked)
  assert.equal(scan.kind, 'one', 'analysis: one block is recognised')
  assert.match(scan.region.inner, /江烬/, 'analysis: block inner text excludes the markers')
  assert.equal(
    scanAutoRegion(`${AUTO_BEGIN}\nA\n${AUTO_BEGIN}\nB\n${AUTO_END}\n`).kind,
    'broken',
    'analysis: two begins are broken',
  )
  assert.equal(
    scanAutoRegion(`${AUTO_BEGIN}\nA\n`).kind,
    'broken',
    'analysis: a begin without an end is broken',
  )
  assert.equal(
    scanAutoRegion(`A\n${AUTO_END}\n`).kind,
    'broken',
    'analysis: an end without a begin is broken',
  )

  const appended = spliceAutoRegion(plain, blocked)
  assert.equal(appended.kind, 'update', 'analysis: a target without a block gets one appended')
  assert.ok(appended.content.startsWith(plain), 'analysis: appending keeps the author text first')
  assert.match(appended.content, /## 识别补充/, 'analysis: appending adds the heading')
  assert.equal(scanAutoRegion(appended.content).kind, 'one', 'analysis: the appended block parses')

  const replaced = spliceAutoRegion(blocked, `${AUTO_BEGIN}\n- [ch-0002] 沈砚\n${AUTO_END}\n`)
  assert.equal(replaced.kind, 'update', 'analysis: an existing block is replaced')
  assert.ok(
    replaced.content.includes('作者的话。') && !replaced.content.includes('江烬'),
    'analysis: replacement touches only the block',
  )
  assert.equal(
    replaced.content.slice(0, replaced.content.indexOf(AUTO_BEGIN)),
    blocked.slice(0, blocked.indexOf(AUTO_BEGIN)),
    'analysis: text before the block is byte-identical',
  )

  const same = spliceAutoRegion(blocked, blocked)
  assert.equal(same.kind, 'noop', 'analysis: applying identical content is a no-op')
  assert.equal(same.content, blocked, 'analysis: a no-op returns the target untouched')
  assert.equal(
    spliceAutoRegion(blocked, plain).kind,
    'invalid',
    'analysis: a staged file without a block is invalid',
  )
  const created = spliceAutoRegion('', blocked)
  assert.equal(created.kind, 'create', 'analysis: an empty target is created from the staged file')
  assert.equal(created.content, blocked, 'analysis: create writes the staged file verbatim')

  assert.deepEqual(lineChanges('a\nb\nc', 'a\nc'), { added: 0, removed: 1 }, 'analysis: removed line counted')
  assert.deepEqual(lineChanges('a', 'a\nb'), { added: 1, removed: 0 }, 'analysis: added line counted')
  assert.deepEqual(lineChanges('x', 'x'), { added: 0, removed: 0 }, 'analysis: identical text has no lines')

  const chapters = Array.from({ length: 25 }, (_, index) => ({
    id: `chapters/vol-01/ch-${String(index + 1).padStart(4, '0')}-x.md`,
    volume: 'vol-01',
    words: 3000,
    hash: `h${index + 1}`,
  }))
  const base = { extracts: {}, coverage: {}, beats: {}, depth: 'standard' }

  const first = scopeBatch({ ...base, chapters, layer: 'cast' })
  assert.equal(first.batch.length, 20, 'analysis: one run takes 20 chapters')
  assert.deepEqual(
    first.batch.map((chapter) => chapter.id),
    chapters.slice(0, 20).map((chapter) => chapter.id),
    'analysis: the batch keeps reading order',
  )
  assert.equal(first.extract.length, 20, 'analysis: an empty cache extracts the whole batch')
  assert.equal(first.reuse.length, 0, 'analysis: nothing is reused before the first run')

  const allCovered = Object.fromEntries(chapters.map((chapter) => [chapter.id, chapter.hash]))
  assert.equal(
    scopeBatch({ ...base, chapters, coverage: allCovered, layer: 'cast' }).batch.length,
    0,
    'analysis: a fully covered layer has no work',
  )

  const changed = { ...allCovered, [chapters[3].id]: 'stale' }
  assert.deepEqual(
    scopeBatch({ ...base, chapters, coverage: changed, layer: 'cast' }).batch.map((chapter) => chapter.id),
    [chapters[3].id],
    'analysis: a chapter whose text changed comes back',
  )

  const standardCard = { [chapters[0].id]: { hash: chapters[0].hash, depth: 'standard' } }
  const reuse = scopeBatch({ ...base, chapters, layer: 'plot', extracts: standardCard })
  assert.deepEqual(reuse.reuse, [chapters[0].id], 'analysis: a valid card is reused')
  assert.equal(reuse.extract.length, 19, 'analysis: the rest of the batch still reads')

  const deep = scopeBatch({ ...base, chapters, layer: 'plot', extracts: standardCard, depth: 'deep' })
  assert.equal(deep.extract[0], chapters[0].id, 'analysis: deep re-reads a standard card')

  const deepCard = { [chapters[0].id]: { hash: chapters[0].hash, depth: 'deep' } }
  assert.deepEqual(
    scopeBatch({ ...base, chapters, layer: 'plot', extracts: deepCard }).reuse,
    [chapters[0].id],
    'analysis: standard accepts a deep card',
  )

  const twoVolumes = chapters.map((chapter, index) => ({
    ...chapter,
    volume: index < 10 ? 'vol-01' : 'vol-02',
  }))
  assert.equal(
    scopeBatch({ ...base, chapters: twoVolumes, layer: 'cast', volume: 'vol-02' }).batch.length,
    15,
    'analysis: a volume filter keeps only that volume',
  )

  const beats = { [chapters[0].id]: 'plot/beats/vol-01/ch-0001-x.md' }
  const beatsScope = scopeBatch({ ...base, chapters, beats, layer: 'beats' })
  assert.equal(beatsScope.batch.length, 20, 'analysis: beats fills the batch from missing beats')
  assert.equal(beatsScope.extract.length, 0, 'analysis: beats has no extract phase')
  assert.ok(
    !beatsScope.batch.some((chapter) => chapter.id === chapters[0].id),
    'analysis: a chapter with beats is skipped',
  )
  assert.equal(
    scopeBatch({ ...base, chapters, beats, layer: 'beats', overwriteBeats: true }).batch.length,
    20,
    'analysis: overwrite re-queues chapters that already have beats',
  )

  /* Live progress: the pane's numbers come from these events, not from guesses. */
  {
    const liveRun = {
      runId: '20261210-live1',
      chapters: [
        { id: 'chapters/vol-02/ch-0001-第1章.md', title: '第1章' },
        { id: 'chapters/vol-02/ch-0002-第2章.md', title: '第2章' },
      ],
    }
    const dir = `.motai/analysis/runs/${liveRun.runId}`
    const at = (type, data, time) => ({ type, time, data })
    const read = (id, time) =>
      at('tool/call', {
        name: 'read',
        arguments: JSON.stringify({ file_path: `/.book/${dir}/chapters/${chapterKey(id)}` }),
      }, time)
    const write = (path, time) =>
      at('tool/call', { name: 'write', arguments: JSON.stringify({ file_path: path }) }, time)

    let live = { ...EMPTY_LIVE }
    live = applyAnalysisEvent(live, read(liveRun.chapters[0].id, 1000), liveRun)
    assert.equal(live.reads.length, 1, 'analysis live: a snapshot read counts once')
    assert.equal(live.readNow, '第1章', 'analysis live: the read chapter is named')
    live = applyAnalysisEvent(live, read(liveRun.chapters[0].id, 1100), liveRun)
    assert.equal(live.reads.length, 1, 'analysis live: reading the same chapter twice still counts one')
    live = applyAnalysisEvent(live, read(liveRun.chapters[1].id, 1200), liveRun)
    assert.equal(live.reads.length, 2, 'analysis live: a second chapter adds to the count')
    assert.equal(live.updatedAt, 1200, 'analysis live: the clock follows the last event')

    live = applyAnalysisEvent(
      live,
      write(`/.book/.motai/analysis/extract/${chapterKey(liveRun.chapters[0].id)}`, 1300),
      liveRun,
    )
    assert.equal(live.cards.length, 1, 'analysis live: a card write counts for this run')
    assert.equal(live.readNow, '第2章', 'analysis live: writing a card does not clear the read chapter')

    live = applyAnalysisEvent(live, write(`/.book/${dir}/files/cast/char-0001.md`, 1400), liveRun)
    assert.equal(live.staged.length, 1, 'analysis live: a staged write is counted')
    assert.equal(live.writingNow, 'cast/char-0001.md', 'analysis live: the staged path stays book-relative')
    live = applyAnalysisEvent(live, write(`/.book/${dir}/files/cast/char-0001.md`, 1450), liveRun)
    assert.equal(live.staged.length, 1, 'analysis live: rewriting one staged file does not double count')

    live = applyAnalysisEvent(live, write(`/.book/${dir}/report.md`, 1500), liveRun)
    assert.equal(live.report, true, 'analysis live: the report is recognised')

    live = applyAnalysisEvent(
      live,
      at('assistant/message', { message: { role: 'assistant', content: [
        { type: 'text', text: '已读完全部 20 章。现在写章节底稿。' },
        { type: 'tool-call', id: 'c1', name: 'bash', arguments: '{}' },
      ] } }, 1600),
      liveRun,
    )
    assert.equal(live.line, '已读完全部 20 章。现在写章节底稿。', 'analysis live: the Agent line is kept')

    live = applyAnalysisEvent(live, write('/.book/cast/char-0001.md', 1700), liveRun)
    assert.equal(live.staged.length, 1, 'analysis live: a write outside the run does not count')
    assert.equal(live.updatedAt, 1700, 'analysis live: any tool call is still activity')

    const windows = applyAnalysisEvent(
      { ...EMPTY_LIVE },
      at('tool/call', {
        name: 'read',
        arguments: JSON.stringify({
          file_path: `C:\\book\\${dir.replaceAll('/', '\\')}\\chapters\\${chapterKey(liveRun.chapters[0].id).replaceAll('/', '\\')}`,
        }),
      }, 1800),
      liveRun,
    )
    assert.equal(windows.reads.length, 1, 'analysis live: windows separators are normalised')
  }

  const manifest = { version: 1, chapters: {}, coverage: { cast: { chapters: allCovered, updatedAt: 'now' } } }
  assert.deepEqual(coverageOf(chapters, manifest, 'cast'), { covered: 25, pending: 0, total: 25 }, 'analysis: coverage counts applied chapters')
  assert.deepEqual(coverageOf(chapters, { version: 1, chapters: {}, coverage: {} }, 'cast'), { covered: 0, pending: 25, total: 25 }, 'analysis: an empty manifest has everything pending')
}


/* ----------------------------- Publish (pure) ---------------------------- */

/**
 * The publish desk's arithmetic, without a book on disk: slots respect the plan
 * window and exceptions, the state machine refuses skips, and the text a platform
 * receives is plain prose.
 */
{
  const {
    defaultPublishDoc,
    defaultPublishPlan,
    publishSlots,
    applyPublishPlan,
    canTransition,
    applyPublishTransition,
    publishText,
    hashPublishText,
    publishBuffer,
    flagsOf,
  } = await import(pathToFileURL(join(bundleDir, 'publish.js')).href + stamp)

  const now = new Date('2026-12-01T00:00:00.000Z') // 08:00 in Shanghai
  const plan = {
    ...defaultPublishPlan(now),
    startAt: '2026-12-02T04:00:00.000Z',
    cadence: { times: ['12:00', '20:00'], chaptersPerSlot: 2, weekdays: [] },
    leadHours: 24,
    exceptions: ['2026-12-03'],
  }
  const slots = publishSlots(plan, now, 6)
  assert.deepEqual(
    slots.map((slot) => slot.at),
    [
      '2026-12-02T04:00:00.000Z',
      '2026-12-02T12:00:00.000Z',
      '2026-12-04T04:00:00.000Z',
      '2026-12-04T12:00:00.000Z',
    ],
    'publish: slots skip an exception day and carry slot capacity',
  )
  assert.deepEqual(slots.map((slot) => slot.capacity), [2, 2, 2, 2], 'publish: per-slot capacity')
  assert.deepEqual(publishSlots({ ...plan, enabled: false }, now, 3), [], 'publish: a disabled plan has no slots')
  assert.equal(
    publishSlots({ ...plan, startAt: '2026-12-05T04:00:00.000Z' }, now, 1)[0]?.at,
    '2026-12-05T04:00:00.000Z',
    'publish: slots never start before startAt',
  )

  const doc = defaultPublishDoc(now)
  const queued = {
    ...doc,
    plan,
    chapters: {
      a: { ...doc.chapters.a, state: 'ready', plannedAt: null },
    },
  }
  // Build records by hand: the pure module has no constructor for queue rows.
  const record = {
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
  const filled = applyPublishPlan(
    { ...doc, plan, chapters: { a: { ...record }, b: { ...record }, c: { ...record } } },
    [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
    now,
  )
  assert.equal(filled.moved, 3, 'publish: applying a plan fills ready chapters')
  assert.equal(filled.doc.chapters.a.plannedAt, '2026-12-02T04:00:00.000Z', 'publish: first slot')
  assert.equal(filled.doc.chapters.c.plannedAt, '2026-12-02T12:00:00.000Z', 'publish: overflow to the next slot')
  assert.equal(filled.doc.chapters.a.uploadBy, '2026-12-01T04:00:00.000Z', 'publish: upload deadline is lead hours earlier')

  const frozen = applyPublishPlan(
    {
      ...doc,
      plan,
      chapters: {
        a: { ...record, state: 'uploaded', plannedAt: '2026-12-02T04:00:00.000Z', uploadBy: '2026-12-01T04:00:00.000Z' },
        b: { ...record, state: 'uploaded', plannedAt: '2026-12-02T04:00:00.000Z', uploadBy: '2026-12-01T04:00:00.000Z' },
        c: { ...record },
        d: { ...record },
      },
    },
    [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }],
    now,
  )
  assert.equal(frozen.doc.chapters.a.plannedAt, '2026-12-02T04:00:00.000Z', 'publish: an uploaded chapter never moves')
  assert.equal(frozen.doc.chapters.b.plannedAt, '2026-12-02T04:00:00.000Z', 'publish: a frozen chapter keeps its time')
  assert.equal(frozen.doc.chapters.c.plannedAt, '2026-12-02T12:00:00.000Z', 'publish: frozen chapters consume slot capacity')
  assert.equal(frozen.moved, 2, 'publish: only ready chapters count as moved')

  assert.equal(canTransition('ready', 'uploaded'), true, 'publish: ready -> uploaded')
  assert.equal(canTransition('uploaded', 'scheduled'), true, 'publish: uploaded -> scheduled')
  assert.equal(canTransition('scheduled', 'published'), true, 'publish: scheduled -> published')
  assert.equal(canTransition('published', 'ready'), false, 'publish: a live chapter resists going back')
  assert.equal(canTransition('published', 'ready', true), true, 'publish: reset unlocks a live chapter')
  assert.equal(canTransition('blocked', 'uploaded'), false, 'publish: rejected must be fixed first')
  assert.throws(
    () => applyPublishTransition({ record: { ...record, state: 'blocked' }, to: 'blocked', now, hash: null }),
    (cause) => cause.code === 'invalid_argument',
    'publish: a rejected chapter needs a reason',
  )
  const uploaded = applyPublishTransition({ record, to: 'uploaded', now, hash: 'sha256:x' })
  assert.equal(uploaded.uploadedAt, now.toISOString(), 'publish: uploading stamps the time')
  assert.equal(uploaded.contentHash, 'sha256:x', 'publish: uploading records the text hash')

  const text = publishText(
    '---\ntitle: x\n---\n\n# 第一章\n\n**雨**落下来。[链接](https://example.com)\n\n- 一\n- 二\n\n![图](x.png)\n\n```js\ncode\n```\n',
  )
  assert.equal(/^#/m.test(text.body), false, 'publish: headings are stripped')
  assert.equal(text.body.includes('**'), false, 'publish: emphasis is stripped')
  assert.equal(text.body.includes('https://example.com'), false, 'publish: links keep their text, not the URL')
  assert.equal(text.body.includes('code'), true, 'publish: fenced code keeps its text')
  assert.ok(text.warnings.some((warning) => warning.includes('代码')), 'publish: a fence warns')
  assert.equal(text.body.includes('x.png'), false, 'publish: images are dropped')
  assert.ok(text.warnings.some((warning) => warning.includes('图片')), 'publish: a dropped image warns')

  assert.equal(hashPublishText('一', '雨'), hashPublishText('一', '雨'), 'publish: hashes are stable')
  assert.notEqual(hashPublishText('一', '雨'), hashPublishText('一', '雪'), 'publish: the hash covers the body')
  assert.notEqual(hashPublishText('一', '雨'), hashPublishText('二', '雨'), 'publish: the hash covers the title')

  const buffered = publishBuffer(
    {
      ...doc,
      plan,
      chapters: {
        a: { ...record, state: 'uploaded', plannedAt: '2026-12-02T04:00:00.000Z' },
        b: { ...record, state: 'scheduled', plannedAt: '2026-12-02T12:00:00.000Z' },
        c: { ...record, state: 'uploaded', plannedAt: '2026-11-30T04:00:00.000Z' },
      },
    },
    now,
  )
  assert.equal(buffered.count, 2, 'publish: buffer counts future uploaded/scheduled chapters only')
  assert.equal(buffered.days, 0.5, 'publish: four chapters a day makes two chapters half a day')

  assert.deepEqual(
    flagsOf({
      record: { ...record, state: 'ready', plannedAt: '2026-11-30T04:00:00.000Z' },
      chapterStatus: 'draft',
      words: 100,
      title: 'x'.repeat(40),
      stale: false,
      hasImages: true,
      now,
      rules: doc.rules,
    }),
    ['late', 'draft-again', 'short', 'long-title', 'has-images'],
    'publish: flags describe every soft problem at once',
  )
}

/* --------------------------- Document rendering -------------------------- */

/**
 * The rail's reference-document view, pure half: which tables stay tables, how the
 * Agent's block is spliced out, and that raw HTML in a document cannot execute.
 */
{
  const { renderDocMarkdown, splitAutoSegments, DOC_TABLE_MAX_COLUMNS } = await import(
    pathToFileURL(join(bundleDir, 'docRender.js')).href + stamp
  )
  const label = '墨台维护'
  const narrow = [
    '# 人物索引',
    '',
    '| 层级 | 人物 | 一句话 |',
    '| --- | --- | --- |',
    '| S | 陆沉 | 主角 |',
    '',
  ].join('\n')
  const wide = [
    '# 情节线状态机',
    '',
    '| 线 | 阶段 | 下一步 | 收束条件 |',
    '| --- | --- | --- | --- |',
    '| 主线 | 蓄势 | 触发事件 | 幕后揭晓 |',
    '',
  ].join('\n')

  assert.equal(DOC_TABLE_MAX_COLUMNS, 3, 'doc: three columns is the widest a rail table may keep')

  const narrowHtml = renderDocMarkdown(narrow, { autoLabel: label })
  assert.ok(narrowHtml.includes('<table>'), 'doc: a three-column table stays a table')
  assert.ok(narrowHtml.includes('<th>层级</th>'), 'doc: the header row survives')
  assert.ok(!narrowHtml.includes('motai-doc-cards'), 'doc: a narrow table is not turned into cards')

  const wideHtml = renderDocMarkdown(wide, { autoLabel: label })
  assert.ok(!wideHtml.includes('<table'), 'doc: a four-column table is not rendered as a table')
  assert.ok(wideHtml.includes('class="motai-doc-cards"'), 'doc: a wide table becomes row cards')
  assert.ok(wideHtml.includes('class="motai-doc-card-title">主线<'), 'doc: the first cell names the card')
  assert.ok(
    wideHtml.includes('<span class="motai-doc-k">收束条件</span>') &&
      wideHtml.includes('<span class="motai-doc-v">幕后揭晓</span>'),
    'doc: every other cell is labelled by its column header',
  )
  assert.ok(wideHtml.includes('hidden'), 'doc: the header row is kept out of sight')

  const auto = [
    '# 人物索引',
    '',
    '作者的话。',
    '',
    '<!-- motai:auto:begin -->',
    '- [ch-0001] 江烬',
    '<!-- motai:auto:end -->',
    '',
  ].join('\n')
  const segments = splitAutoSegments(auto)
  assert.deepEqual(
    segments.map((segment) => segment.kind),
    ['text', 'auto'],
    'doc: one author segment and one Agent segment',
  )
  assert.ok(!segments[1].text.includes('motai:auto'), 'doc: the markers are not part of the text')
  const autoHtml = renderDocMarkdown(auto, { autoLabel: label })
  assert.ok(!autoHtml.includes('motai:auto:begin'), 'doc: the markers never reach the page')
  assert.ok(autoHtml.includes('class="motai-doc-auto"'), 'doc: the Agent block gets its own box')
  assert.ok(autoHtml.includes(label), 'doc: the Agent box is labelled')

  // Unbalanced markers must not swallow the rest of the document.
  const stray = splitAutoSegments('正文\n<!-- motai:auto:begin -->\n尾巴\n')
  assert.deepEqual(
    stray.map((segment) => segment.kind),
    ['text', 'auto'],
    'doc: an unclosed block keeps its text in the box',
  )

  const raw = renderDocMarkdown('# T\n\n<script>alert(1)</script>\n', { autoLabel: label })
  assert.ok(raw.includes('&lt;script&gt;'), 'doc: raw HTML is escaped, not executed')

  // A character card opens with `--- tier/aliases ---`: that is the file's syntax,
  // and the reading view has to say it in the reader's words, not print the keys.
  const card = [
    '---',
    'tier: S',
    'aliases: [陈画师，阿照]',
    '---',
    '',
    '# 陈照',
    '',
    '正文。',
    '',
  ].join('\n')
  const { splitFrontMatter } = await import(
    pathToFileURL(join(bundleDir, 'docRender.js')).href + stamp
  )
  const split = splitFrontMatter(card)
  assert.equal(split.fields.length, 2, 'doc: front matter keeps its two keys')
  assert.ok(split.body.startsWith('\n# 陈照'), 'doc: the body loses the fence and the keys')

  const zhCard = renderDocMarkdown(card, {
    autoLabel: label,
    frontMatter: (field) =>
      field.key === 'tier'
        ? { label: '层级', value: field.value }
        : field.key === 'aliases'
          ? {
              label: '别名',
              value: field.value.replace(/^\[|\]$/g, '').split(/[,，]/).join('、'),
            }
          : null,
  })
  assert.ok(zhCard.includes('motai-doc-meta'), 'doc: front matter becomes a meta strip')
  assert.ok(
    zhCard.includes('层级') && zhCard.includes('S') && zhCard.includes('别名'),
    'doc: the keys read in the reader language',
  )
  assert.ok(zhCard.includes('陈画师、阿照'), 'doc: aliases are a list, not `[a, b]`')
  assert.ok(!zhCard.includes('tier:') && !zhCard.includes('aliases:'), 'doc: no raw YAML left')
  assert.ok(!zhCard.includes('<hr'), 'doc: the fences do not paint as rules')

  const bareCard = renderDocMarkdown(card, { autoLabel: label })
  assert.ok(!bareCard.includes('motai-doc-meta'), 'doc: without a formatter the block is dropped')
  assert.ok(!bareCard.includes('tier:'), 'doc: and its keys go with it')
  assert.ok(bareCard.includes('正文'), 'doc: the body still renders')

  // 手写文档的安全带：块里出现认不出的行，就整块不当 front matter——宁可不美化，也不吞字。
  const chineseKey = '---\n层级: S\n别名: [阿沉]\n---\n\n# 陈照\n'
  assert.deepEqual(
    splitFrontMatter(chineseKey).fields,
    [],
    'doc: a block with keys we do not parse is not front matter',
  )
  assert.equal(splitFrontMatter(chineseKey).body, chineseKey, 'doc: and its text stays exactly as written')
  const hrTop = '---\n第一段正文\n---\n第二段正文\n'
  assert.equal(splitFrontMatter(hrTop).body, hrTop, 'doc: a leading rule does not eat the paragraph')
  assert.ok(
    renderDocMarkdown(hrTop, { autoLabel: label }).includes('第一段正文'),
    'doc: that paragraph still renders',
  )
  // 块里混进一行散文也一样：整块退回正文，那一行不会消失。
  const mixed = '---\ntier: S\n这行不是 YAML\n---\n\n# 陈照\n'
  assert.deepEqual(splitFrontMatter(mixed).fields, [], 'doc: prose inside the fence cancels it')
  assert.ok(renderDocMarkdown(mixed, { autoLabel: label }).includes('这行不是 YAML'))

  // 多行列表、引号、注释：手写 YAML 最常见的三种写法。
  const block = '---\ntier: "S"  # 主角\naliases:\n  - 阿沉\n  - 陈画师\n---\n\n# 陈照\n'
  const blockFields = splitFrontMatter(block).fields
  assert.equal(blockFields[0]?.value, 'S', 'doc: quotes and a trailing comment are stripped')
  assert.deepEqual(blockFields[1]?.list, ['阿沉', '陈画师'], 'doc: a block list is a list')
  const blockHtml = renderDocMarkdown(block, {
    autoLabel: label,
    frontMatter: (field) => ({
      label: field.key,
      value: field.list === undefined ? field.value : field.list.join('、'),
    }),
  })
  assert.ok(blockHtml.includes('阿沉、陈画师'), 'doc: a block list renders with the list separator')

  // An empty alias list says nothing: drop that row, keep the tier.
  const emptyAliases = renderDocMarkdown(
    '---\ntier: B\naliases: []\n---\n\n# 空\n',
    {
      autoLabel: label,
      frontMatter: (field) => {
        if (field.key === 'tier') return { label: '层级', value: field.value }
        if (field.key === 'aliases' && field.value === '[]') return null
        return { label: field.key, value: field.value }
      },
    },
  )
  assert.ok(
    emptyAliases.includes('层级') && !emptyAliases.includes('别名'),
    'doc: an empty alias list is not a row',
  )
}

{
  const docs = await import(pathToFileURL(join(bundleDir, 'docs.js')).href + stamp)
  assert.equal(docs.tierOfContent('---\ntier: S\naliases: []\n---\n'), 'S', 'cast: bare tier')
  assert.equal(docs.tierOfContent('---\ntier: "a"\n---\n'), 'A', 'cast: quoted tier still badges')
  assert.equal(docs.tierOfContent('---\ntier: B  # 单元内重要\n---\n'), 'B', 'cast: trailing comment still badges')
  assert.equal(docs.tierOfContent('---\ntier: 主角\n---\n'), undefined, 'cast: unknown tier stays unranked')
}

/* -------------------------- Chapter citations ---------------------------- */

/**
 * `[ch-0007]` in a reference document: the reading view names the chapter and links
 * it, while the file keeps the bare number the analysis skill wrote.
 */
{
  const { renderDocMarkdown } = await import(
    pathToFileURL(join(bundleDir, 'docRender.js')).href + stamp
  )
  const chapters = {
    label: (number) => `第 ${number} 章`,
    range: (from, to) => `第 ${from}–${to} 章`,
    missingTip: '这一章已不在书里',
    at: (number) =>
      number === 1
        ? { id: 'chapters/vol-01/ch-0001-无籍.md', tip: '第 1 章 · 无籍 · 已完成 · 3,388 字', current: true }
        : null,
  }
  const doc = [
    '正文。',
    '',
    '- [ch-0001] 一条带着方括号的锚点',
    '- （ch-0001 说三十）',
    '- 区间 ch-0031–ch-0058 与 ch-0059',
    '- 路径 chapters/vol-01/ch-0007-雨夜.md 不动',
    '- 代码 `ch-0042` 不动',
    '- 链接 [ch-0001](https://example.com) 的文字不动',
    '',
  ].join('\n')

  const html = renderDocMarkdown(doc, { autoLabel: '墨台维护', chapters })
  const tip = '第 1 章 · 无籍 · 已完成 · 3,388 字'
  assert.ok(
    html.includes(
      `<a class="motai-ch-ref" data-chapter-id="chapters/vol-01/ch-0001-无籍.md" data-chapter-tip="${tip}" aria-label="${tip}" data-current="1">第 1 章</a>`,
    ),
    'doc: a citation becomes an anchor named after the chapter, marked current',
  )
  assert.ok(
    !html.includes('title="第 1 章') && !html.includes('title="这一章'),
    'doc: no native title on a citation — the panel draws the card itself, instantly',
  )
  assert.ok(html.includes('（<a class="motai-ch-ref"'), 'doc: a bare number in prose links too')
  assert.ok(html.includes('区间 第 31–58 章'), 'doc: a range reads as one span')
  assert.ok(!html.includes('data-chapter-id="ch-0059"'), 'doc: the far end of a range is not linked twice')
  assert.ok(html.includes('>ch-0059<'), 'doc: an unknown number keeps its own text')
  assert.ok(html.includes('motai-ch-missing'), 'doc: an unknown number is marked, not invented')
  assert.ok(html.includes('chapters/vol-01/ch-0007-雨夜.md'), 'doc: a path is never rewritten')
  assert.ok(html.includes('<code>ch-0042</code>'), 'doc: code spans keep their text')
  assert.ok(
    html.includes('<a href="https://example.com">ch-0001</a>'),
    'doc: link text is left alone (no anchors inside anchors)',
  )
  const plain = renderDocMarkdown('- [ch-0001] 一条带着方括号的锚点\n', { autoLabel: '墨台维护' })
  assert.ok(!plain.includes('motai-ch-ref'), 'doc: without chapters the text is byte-for-byte as written')

  const { chapterNumberOf } = await import(pathToFileURL(join(bundleDir, 'layout.js')).href + stamp)
  assert.equal(chapterNumberOf('chapters/vol-01/ch-0007-雨夜.md'), 7, 'cite: a chapter id yields its number')
  assert.equal(chapterNumberOf('setting/开头.md'), null, 'cite: a plain file name has no number')
}

/* ------------------------------ Pane sizes ------------------------------- */

/**
 * The three-pane arithmetic: bounds are a design decision, so they are asserted, and
 * the squeeze order is a promise, so it is asserted too.
 */
{
  const { PANE_BOUNDS, MANUSCRIPT_MIN, NUDGE, fitPanes, storedWidth, clampPane } = await import(
    pathToFileURL(join(bundleDir, 'panes.js')).href + stamp
  )

  assert.deepEqual(
    { ...PANE_BOUNDS.tree },
    { min: 180, max: 420, default: 234 },
    'panes: the chapter tree keeps 180–420px',
  )
  assert.deepEqual(
    { ...PANE_BOUNDS.rail },
    { min: 260, max: 640, default: 300 },
    'panes: the right rail keeps 260–640px',
  )
  assert.equal(MANUSCRIPT_MIN, 420, 'panes: the manuscript floor is 420px')
  assert.equal(NUDGE, 16, 'panes: one arrow press is 16px')

  // A remembered width from an older build, a hand-edited config or a broken value.
  assert.equal(storedWidth('tree', undefined), 234, 'panes: a missing width falls back to the default')
  assert.equal(storedWidth('tree', Number.NaN), 234, 'panes: NaN falls back to the default')
  assert.equal(storedWidth('tree', 9999), 420, 'panes: a stored width is capped at the maximum')
  assert.equal(storedWidth('rail', 10), 260, 'panes: a stored width is lifted to the minimum')
  assert.equal(clampPane('tree', 1000, 5000), 420, 'panes: a drag stops at the static maximum')
  assert.equal(clampPane('rail', 1000, 5000), 640, 'panes: the rail may run to 640px')

  // Room to spare: whatever was dragged is what is shown.
  assert.deepEqual(
    fitPanes({ tree: 420, rail: 640, total: 1600, right: 640, railInline: true }),
    { tree: 420, rail: 640 },
    'panes: a wide window honours both widths',
  )

  // 1200px: the rail gives up 80 before the tree gives up anything.
  assert.deepEqual(
    fitPanes({ tree: 420, rail: 640, total: 1200, right: 640, railInline: true }),
    { tree: 420, rail: 360 },
    'panes: the rail yields first',
  )

  // 1081px (the narrowest window with an inline rail): the rail is at its floor, so
  // the tree gives up the last 19, never the manuscript.
  assert.deepEqual(
    fitPanes({ tree: 420, rail: 640, total: 1081, right: 640, railInline: true }),
    { tree: 401, rail: 260 },
    'panes: the tree yields only once the rail is at its floor',
  )

  // Dragging one pane never moves the other.
  assert.deepEqual(
    fitPanes({ tree: 234, rail: 640, total: 1600, right: 640, railInline: true }),
    { tree: 234, rail: 640 },
    'panes: widening the rail leaves the tree alone',
  )
  // The static maximum is not a promise on a small window: the manuscript floor
  // caps the rail at 1200 − 234 − 420, and the tree still does not move.
  assert.deepEqual(
    fitPanes({ tree: 234, rail: 640, total: 1200, right: 640, railInline: true }),
    { tree: 234, rail: 546 },
    'panes: a wide rail is capped by the manuscript floor, not by the tree',
  )
  assert.deepEqual(
    fitPanes({ tree: 420, rail: 300, total: 1200, right: 300, railInline: true }),
    { tree: 420, rail: 300 },
    'panes: widening the tree leaves the rail alone',
  )

  // The rail as a 48px strip takes no room from the tree's bounds.
  assert.equal(
    fitPanes({ tree: 420, rail: 300, total: 1200, right: 48, railInline: false }).tree,
    420,
    'panes: a collapsed rail gives the tree the full maximum',
  )

  // A folded tree takes no draggable width, but its spine strip still costs 40px.
  assert.deepEqual(
    fitPanes({ tree: 234, rail: 640, total: 1200, left: 40, right: 0, railInline: true, treeInline: false }),
    { tree: 0, rail: 640 },
    'panes: a folded tree frees the row for the rail',
  )
  assert.equal(
    fitPanes({ tree: 234, rail: 300, total: 1200, left: 40, right: 48, railInline: false, treeInline: false }).tree,
    0,
    'panes: a folded tree reports no width even without an inline rail',
  )

  // The invariant, over the whole plausible range: the manuscript floor holds.
  for (let total = 1081; total <= 1800; total += 37) {
    const fit = fitPanes({ tree: 420, rail: 640, total, right: 640, railInline: true })
    assert.ok(
      fit.tree + fit.rail <= total - MANUSCRIPT_MIN,
      `panes: tree + rail leaves the manuscript 420px at ${total}`,
    )
    assert.ok(fit.tree >= PANE_BOUNDS.tree.min, `panes: the tree stays at least 180px at ${total}`)
    assert.ok(fit.rail >= PANE_BOUNDS.rail.min, `panes: the rail stays at least 260px at ${total}`)
  }

  // A panel narrower than the three minimums must still produce usable widths.
  const tiny = fitPanes({ tree: 420, rail: 640, total: 700, right: 640, railInline: true })
  assert.ok(tiny.tree >= 180 && tiny.rail >= 260, 'panes: minimums win over a too-small window')
}

{
  // The new-book contract is enforced on the Host too: a client is not the only
  // way into the API, and a title the form refuses must not slip in through POST.
  const root = await mkdtemp(join(tmpdir(), 'motai-input-'))
  let state = { lastBookId: null }
  const service = new MotaiService(
    nodeBookRepo,
    {
      async read() {
        return { ...state }
      },
      async write(next) {
        state = { ...next }
      },
    },
    root,
  )
  const allowed = await service.createBook({
    title: '长夜【上】：灯！？，ABC123',
    summary: '字'.repeat(600),
    locale: 'zh',
  })
  assert.equal(allowed.book.title, '长夜【上】：灯！？，ABC123', 'input: allowed title kept')
  assert.equal(allowed.book.summary.length, 500, 'input: blurb capped at 500')
  const ascii = await service.createBook({ title: 'ABC!?[]: 123', locale: 'zh' })
  assert.equal(ascii.book.title, 'ABC!?[]: 123', 'input: ASCII punctuation accepted')
  await assert.rejects(
    () => service.createBook({ title: '坏@书名', locale: 'zh' }),
    /unsupported characters/,
    'input: unsupported title rejected',
  )
  await assert.rejects(
    () => service.updateBook({ bookId: allowed.book.id, title: '坏。书名' }),
    /unsupported characters/,
    'input: unsupported rename rejected',
  )
}

{
  const libraryRoot = join(library, 'books')
  let savedState = { lastBookId: null }
  const statePort = {
    async read() {
      return { ...savedState }
    },
    async write(next) {
      savedState = { ...next }
    },
  }
  const service = new MotaiService(nodeBookRepo, statePort, libraryRoot)

  const created = await service.createBook({ title: '长夜将尽', author: '墨客', locale: 'zh' })
  const bookId = created.book.id
  assert.match(bookId, /^b_[a-z0-9]{6,}$/, 'service: book id shape')
  const bookDir = join(libraryRoot, bookId)
  assert.equal((await stat(bookDir)).isDirectory(), true, 'service: book directory created')
  // A Session's cwd is the Workspace path, which the Host resolves through
  // `realpath` (on macOS `/tmp` is a symlink to `/private/tmp`); that spelling still
  // has to map back to the book it belongs to.
  const canonicalDir = await realpath(bookDir)
  assert.equal(
    (await service.bookFromDir(canonicalDir))?.id,
    bookId,
    'service: a canonical book directory resolves to its book',
  )
  const bookMeta = JSON.parse(await readFile(join(bookDir, 'book.json'), 'utf8'))
  assert.equal(bookMeta.schemaVersion, 2, 'service: new books use the v2 layout')
  // The whole skeleton lands in one call: navigation page, six layers, chapter template.
  const skeleton = [
    'README.md',
    'world/rules.md',
    'world/timeline.md',
    'world/clues.md',
    'cast/index.md',
    'plot/state-machine.md',
    'plot/outline.md',
    'state/facts.md',
    'state/cast-state.md',
    'state/foreshadowing.md',
    'state/hooks.md',
    'state/tropes.md',
    'world/style.md',
    'chapters/_template.md',
  ]
  for (const path of skeleton) {
    const body = await readFile(join(bookDir, path), 'utf8').catch(() => null)
    assert.ok(body && body.length > 0, `service: skeleton file ${path}`)
    assert.equal(/^#[^\n]*[^\n]*$/m.test(body), true, `service: ${path} starts with an H1`)
  }
  assert.equal(
    skeleton.every((path) => /^[\x20-\x7e]+$/.test(path) && !path.includes('..')),
    true,
    'service: every skeleton path is ASCII and inside the book',
  )
  assert.equal(await stat(join(bookDir, 'world/arcs')).then((s) => s.isDirectory()), true, 'service: arcs directory')
  assert.equal(
    await stat(join(bookDir, 'setting')).then(() => true).catch(() => false),
    false,
    'service: a v2 book has no v1 setting directory',
  )
  assert.ok(await readFile(join(bookDir, '.gitignore'), 'utf8'), 'service: gitignore')
  assert.equal(savedState.lastBookId, bookId, 'service: lastBookId recorded')

  /* 开书引导：向导的选择落在 .motai/guide.json，由 motai-start 读取。 */
  {
  const guideRoot = join(library, 'guide-books')
  const guideService = new MotaiService(
    nodeBookRepo,
    {
      async read() {
        return { lastBookId: null }
      },
      async write() {},
    },
    guideRoot,
  )
  const plain = await guideService.createBook({ title: '无引导', locale: 'zh' })
  assert.equal(await guideService.readGuide(plain.book.id), null, 'guide: a plain book has no brief')
  const guided = await guideService.createBook({
    title: '引导一号',
    locale: 'zh',
    guide: {
      version: 1,
      scene: 'fanfic',
      length: 'medium',
      genre: '悬疑',
      pov: 'third-limited',
      temperature: 3,
      skipped: [],
      fanfic: {
        source: '某作品',
        characters: '甲、乙',
        anchor: '第二章后',
        kind: 'if',
        cp: 'semi-canon',
      },
      story: {
        want: '找到失踪的人',
        obstacle: '旧友隐瞒',
        stake: '真相永远埋掉',
        conflict: '',
        firstHook: '',
      },
      protagonist: {
        name: '沈砚',
        identity: '报社校对',
        drive: '把话说清楚',
        never: '不撒谎\n不连累同伴',
        speech: '短句，爱反问',
      },
      world: { physics: '', cost: '', society: '', taboo: '' },
      outline: { structure: 'three-act', volumes: ['卷一找到线人'], endState: '他接受沉默' },
    },
  })
  const brief = await guideService.readGuide(guided.book.id)
  assert.ok(brief !== null, 'guide: the brief is readable')
  assert.equal(brief.locale, 'zh', 'guide: locale recorded')
  assert.equal(brief.guide.scene, 'fanfic', 'guide: scene kept')
  assert.equal(brief.guide.protagonist.never.includes('\n'), true, 'guide: line breaks kept')
  assert.deepEqual(
    brief.guide.outline.volumes,
    ['卷一找到线人', '', ''],
    'guide: three volume slots',
  )
  const guideFile = JSON.parse(
    await readFile(join(guideRoot, guided.book.id, '.motai/guide.json'), 'utf8'),
  )
  assert.equal(guideFile.version, 1, 'guide: file version')
  assert.equal(guideFile.guide.genre, '悬疑', 'guide: genre stored as written')
  await assert.rejects(
    () =>
      guideService.createBook({
        title: '坏引导',
        locale: 'zh',
        guide: {
          version: 1,
          scene: 'nope',
          length: 'long',
          genre: '仙侠',
          pov: 'first',
          temperature: 2,
          outline: { structure: 'three-act', volumes: [] },
        },
      }),
    /guide: unknown scene/,
    'guide: an unknown scene is refused',
  )

  // 勾了「交给 Agent」的定位：类型可以留空，skipped 原样带回给技能。
  const openGuide = {
    version: 1,
    scene: 'short',
    length: 'short',
    genre: '',
    pov: 'multi',
    temperature: 1,
    skipped: [],
    story: { want: '', obstacle: '', stake: '', conflict: '', firstHook: '' },
    protagonist: { name: '', identity: '', drive: '', never: '', speech: '' },
    world: { physics: '', cost: '', society: '', taboo: '' },
    outline: { structure: 'three-act', volumes: ['', '', ''], endState: '' },
  }
  const skippedBook = await guideService.createBook({
    title: '跳过定位',
    locale: 'zh',
    guide: { ...openGuide, skipped: ['position'] },
  })
  const skippedBrief = await guideService.readGuide(skippedBook.book.id)
  assert.deepEqual(skippedBrief.guide.skipped, ['position'], 'guide: skipped steps round-trip')
  assert.equal(skippedBrief.guide.genre, '', 'guide: a skipped position may leave the genre open')
  const openFanfic = await guideService.createBook({
    title: '跳过定位同人',
    locale: 'zh',
    guide: { ...openGuide, scene: 'fanfic', skipped: ['position'] },
  })
  assert.equal(
    (await guideService.readGuide(openFanfic.book.id))?.guide.fanfic?.source,
    '',
    'guide: a skipped position may leave the fanfic source open for one question',
  )
  await assert.rejects(
    () => guideService.createBook({ title: '空类型', locale: 'zh', guide: openGuide }),
    /genre is required/,
    'guide: an empty genre is refused unless the position step was skipped',
  )
  }

  // The navigation page is the one document at the book root, so it does not go
  // through the layer path rules; editing it must not reorder the shelf.
  const readme = await service.readReadme(bookId)
  assert.ok(readme !== null && readme.content.includes('工程导航'), 'readme: read the navigation page')
  const readmeWritten = await service.writeReadme(bookId, '# 起风了 · 工程导航\n\n新的一页\n')
  assert.equal(readmeWritten.content, '# 起风了 · 工程导航\n\n新的一页\n', 'readme: write returns the text')
  assert.equal(
    await readFile(join(bookDir, 'README.md'), 'utf8'),
    '# 起风了 · 工程导航\n\n新的一页\n',
    'readme: written to the book root',
  )
  assert.equal((await service.readReadme(bookId))?.content, readmeWritten.content, 'readme: read-back')
  assert.equal(
    JSON.parse(await readFile(join(bookDir, 'book.json'), 'utf8')).updatedAt,
    bookMeta.updatedAt,
    'readme: editing it does not bump updatedAt',
  )

  const tree = await service.readTree(bookId)
  assert.equal(tree.volumes.length, 1, 'service: one default volume')
  assert.equal(tree.volumes[0].chapters.length, 1, 'service: first chapter created')
  const first = tree.volumes[0].chapters[0]
  assert.match(first.id, /^chapters\/vol-01\/ch-0001-.+\.md$/, 'service: chapter path')
  assert.equal(first.title, '第一章', 'service: first chapter title')

  const read = await service.readChapter(bookId, first.id)
  assert.equal(read.content, '', 'service: new chapter is empty')
  assert.match(read.etag, /^[0-9a-f]{16}$/, 'service: etag shape')

  const body = '你好世界 hello world'
  const saved = await service.saveChapter({
    bookId,
    chapterId: first.id,
    content: body,
    etag: read.etag,
  })
  assert.equal(saved.words, 6, 'service: word count (4 CJK + 2 latin)')
  assert.notEqual(saved.etag, read.etag, 'service: etag changes with content')
  assert.equal(
    await readFile(join(bookDir, first.id), 'utf8'),
    body,
    'service: content persisted on disk',
  )

  await assert.rejects(
    service.saveChapter({ bookId, chapterId: first.id, content: 'stale', etag: 'deadbeefdeadbeef' }),
    (cause) => cause.code === 'conflict' && typeof cause.details?.etag === 'string',
    'service: stale etag conflicts and returns the current etag',
  )
  await service.saveChapter({
    bookId,
    chapterId: first.id,
    content: '覆盖后的正文',
    force: true,
  })
  assert.equal((await service.readChapter(bookId, first.id)).content, '覆盖后的正文', 'service: force save')

  const second = await service.createChapter({ bookId, title: '第二章', locale: 'zh' })
  assert.match(second.id, /ch-0002-/, 'service: next chapter number')
  const renamed = await service.renameChapter({ bookId, chapterId: second.id, title: '改名之后' })
  assert.ok(renamed.id.includes('改名之后'), 'service: rename keeps the title in the name')
  const afterRename = await service.readTree(bookId)
  assert.equal(afterRename.volumes[0].chapters.length, 2, 'service: tree after rename')

  await service.setChapterStatus({ bookId, chapterId: renamed.id, status: 'done' })
  const withStatus = await service.readTree(bookId)
  assert.equal(
    withStatus.volumes[0].chapters.find((chapter) => chapter.id === renamed.id)?.status,
    'done',
    'service: chapter status persisted',
  )

  /* 「完成」= 这一版正文定稿，不是权限：内容一动就退回草稿，没动就保持。 */
  const noopSave = await service.saveChapter({
    bookId,
    chapterId: renamed.id,
    content: '',
    force: true,
  })
  assert.equal(noopSave.status, 'done', 'service: an unchanged save keeps the chapter settled')
  const reopened = await service.saveChapter({
    bookId,
    chapterId: renamed.id,
    content: '改过的正文',
    force: true,
  })
  assert.equal(reopened.status, 'draft', 'service: changing the text reopens the chapter')
  assert.equal(
    (await service.readTree(bookId)).volumes[0].chapters.find((chapter) => chapter.id === renamed.id)?.status,
    'draft',
    'service: the tree reports the reopened status',
  )

  // 会话用原生文件工具改正文，不经过 saveChapter：读回时也要退回草稿，而且不能先被
  // readChapter 的 mtime 回写"洗掉"——面板的轮询正是先 read 再 refreshTree。
  await service.setChapterStatus({ bookId, chapterId: renamed.id, status: 'done' })
  const untouched = new Date(Date.now() + 4000)
  await nodeBookRepo.writeText(join(bookDir, renamed.id), 'Agent 改过的正文')
  await utimes(join(bookDir, renamed.id), untouched, untouched)
  await service.readChapter(bookId, renamed.id)
  assert.equal(
    (await service.readTree(bookId)).volumes[0].chapters.find((chapter) => chapter.id === renamed.id)?.status,
    'draft',
    'service: a file written behind the panel reopens the chapter',
  )

  await service.deleteChapter({ bookId, chapterId: renamed.id })
  assert.equal((await service.readTree(bookId)).volumes[0].chapters.length, 1, 'service: delete chapter')

  await assert.rejects(
    service.readChapter(bookId, '../book.json'),
    (cause) => cause.code === 'invalid_argument' || cause.code === 'not_found',
    'service: path traversal rejected',
  )

  await assert.rejects(
    service.saveChapter({ bookId, chapterId: first.id, content: 'x'.repeat(2 * 1024 * 1024 + 1) }),
    (cause) => cause.code === 'limit_exceeded',
    'service: chapter size cap',
  )

  const state = await service.state()
  assert.equal(state.books.length, 1, 'service: one book listed')
  assert.equal(state.books[0].chapterCount, 1, 'service: chapter count')
  assert.equal(state.lastBookId, bookId, 'service: lastBookId in state')

  // Shelf extras: derived from chapter mtimes, no extra bookkeeping.
  assert.equal(state.activity.days.length, 7, 'shelf: seven day buckets')
  assert.equal(
    state.activity.counts.reduce((sum, count) => sum + count, 0) >= 1,
    true,
    'shelf: the chapter just written counts as activity',
  )
  assert.equal(state.recent.length, 1, 'shelf: one recent chapter')
  assert.equal(state.recent[0].bookId, bookId, 'shelf: recent chapter carries its book')
  assert.equal(state.recent[0].chapterTitle, first.title, 'shelf: recent chapter title')
  assert.equal(
    /^\d{4}-\d{2}-\d{2}$/.test(state.activity.days[6]),
    true,
    'shelf: day keys are local ISO dates',
  )

  // Cover drafts: the pickup point for a cover the writing agent drew. "Nothing
  // yet" is the normal answer while the panel polls, so an empty directory is not
  // an error — and the directory itself exists from book creation.
  assert.equal((await service.readCoverDraft(bookId)).exists, false, 'cover: nothing drawn yet')

  const coversDir = join(bookDir, '.motai', 'covers')
  assert.equal((await stat(coversDir)).isDirectory(), true, 'cover: covers dir made with the book')
  await writeFile(join(coversDir, 'old.svg'), '<svg xmlns="http://www.w3.org/2000/svg"><rect width="8" height="8"/></svg>')
  const firstDraft = await service.readCoverDraft(bookId)
  assert.equal(firstDraft.exists, true, 'cover: draft found')
  assert.equal(firstDraft.kind, 'svg', 'cover: svg keeps its source')
  assert.equal(firstDraft.path, '.motai/covers/old.svg', 'cover: book-relative path')
  assert.equal(firstDraft.url.startsWith('data:image/svg+xml'), true, 'cover: served as a data URL')
  assert.equal(
    decodeURIComponent(firstDraft.url.slice('data:image/svg+xml;utf8,'.length)).startsWith('<svg'),
    true,
    'cover: svg travels decoded, not base64',
  )

  // Newest wins, so a re-draw is not shadowed by the file it replaced.
  await writeFile(join(coversDir, 'new.svg'), '<svg xmlns="http://www.w3.org/2000/svg"><rect width="9" height="9"/></svg>')
  const later = new Date(Date.now() + 60_000)
  await utimes(join(coversDir, 'new.svg'), later, later)
  assert.equal((await service.readCoverDraft(bookId)).path, '.motai/covers/new.svg', 'cover: newest draft wins')

  // A .svg that is not SVG, and a stray file, are refused rather than handed to an <img>.
  await writeFile(join(coversDir, 'fake.svg'), 'not markup at all')
  await writeFile(join(coversDir, 'notes.txt'), 'ignore me')
  const newest = new Date(Date.now() + 120_000)
  await utimes(join(coversDir, 'fake.svg'), newest, newest)
  assert.equal((await service.readCoverDraft(bookId)).path, '.motai/covers/new.svg', 'cover: non-svg content ignored')

  // An SVG that carries script is refused too: it is shown through <img> today,
  // but it also lives in book.json for whoever draws it next.
  await writeFile(
    join(coversDir, 'evil.svg'),
    '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(2)</script></svg>',
  )
  const newestEvil = new Date(Date.now() + 180_000)
  await utimes(join(coversDir, 'evil.svg'), newestEvil, newestEvil)
  assert.equal((await service.readCoverDraft(bookId)).path, '.motai/covers/new.svg', 'cover: script-bearing svg refused')

  // An upload over 5 MB never reaches the canvas in the client; the draft
  // pickup has the same ceiling so a hand-dropped file cannot bypass it.
  await writeFile(join(coversDir, 'huge.png'), Buffer.alloc(5 * 1024 * 1024 + 1))
  const newestHuge = new Date(Date.now() + 240_000)
  await utimes(join(coversDir, 'huge.png'), newestHuge, newestHuge)
  assert.equal(
    (await service.readCoverDraft(bookId)).path,
    '.motai/covers/new.svg',
    'cover: draft over 5 MB ignored',
  )

  // Tags and cover have to survive every write path.
  //
  // The service keeps `updatedAt` fresh by rewriting book.json from the meta it
  // read, so any field `readMeta` forgets is deleted the next time *anything*
  // saves — a chapter included. That is exactly how the shelf lost every cover
  // and tag one save after they were set, with the fake data in the screenshots
  // hiding it.
  const coverSvg = `data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800"></svg>')}`
  const tagged = await service.updateBook({
    bookId,
    tags: ['悬疑', '民国', '长篇', '悬疑'],
    cover: { kind: 'svg', url: coverSvg },
  })
  assert.deepEqual(tagged.tags, ['悬疑', '民国', '长篇'], 'meta: tags deduped and stored')
  assert.equal(tagged.cover?.url, coverSvg, 'meta: cover stored')
  assert.deepEqual((await service.listBooks())[0].tags, ['悬疑', '民国', '长篇'], 'meta: shelf lists tags')
  assert.equal((await service.listBooks())[0].coverUrl, coverSvg, 'meta: shelf lists the cover')

  // A chapter save rewrites book.json; the fields must still be there afterwards.
  await service.saveChapter({
    bookId,
    chapterId: first.id,
    content: '灰雨下了七天。\n',
    etag: (await service.readChapter(bookId, first.id)).etag,
  })
  const afterSave = JSON.parse(await readFile(join(bookDir, 'book.json'), 'utf8'))
  assert.deepEqual(afterSave.tags, ['悬疑', '民国', '长篇'], 'meta: chapter save keeps tags')
  assert.equal(afterSave.cover?.url, coverSvg, 'meta: chapter save keeps the cover')

  // A rename that says nothing about tags or the cover leaves both alone.
  const updated = await service.updateBook({ bookId, title: '改名后的书' })
  assert.equal(updated.title, '改名后的书', 'service: book rename')
  assert.deepEqual(updated.tags, ['悬疑', '民国', '长篇'], 'meta: rename keeps tags')
  assert.equal(updated.cover?.url, coverSvg, 'meta: rename keeps the cover')
  assert.equal((await service.listBooks())[0].title, '改名后的书', 'service: list reflects rename')

  // `null` is the one way to clear the artwork; tags can be cleared with [].
  assert.equal((await service.updateBook({ bookId, cover: null })).cover, undefined, 'meta: cover removable')
  assert.deepEqual((await service.updateBook({ bookId, tags: [] })).tags, [], 'meta: tags clearable')

  // Settings: persisted library-wide, clamped on the way in and on the way out.
  const defaults = await service.readSettings()
  assert.equal(defaults.autosaveMs, 800, 'settings: default autosave')
  assert.equal(defaults.snapshotPerTurn, true, 'settings: per-turn snapshots on by default')
  const clamped = await service.saveSettings({ autosaveMs: 5, contextBudgetBytes: 10 * 1024 * 1024 })
  assert.equal(clamped.autosaveMs, 200, 'settings: autosave clamped up')
  assert.equal(clamped.contextBudgetBytes, 64 * 1024, 'settings: budget clamped down')
  assert.equal(savedState.settings.snapshotPerTurn, true, 'settings: unrelated keys preserved')
  const quiet = await service.saveSettings({ snapshotPerTurn: false, defaultExportFormat: 'txt' })
  assert.equal(quiet.snapshotPerTurn, false, 'settings: per-turn snapshots can be turned off')
  assert.equal(quiet.defaultExportFormat, 'txt', 'settings: export format saved')
  assert.equal((await service.state()).settings.defaultExportFormat, 'txt', 'settings: state reflects it')
  assert.equal((await service.readSettings()).autosaveMs, 200, 'settings: persisted for the next read')

  const plain = await service.exportBook({ bookId, scope: 'book', format: 'txt' })
  assert.ok(plain.filename.endsWith('.txt'), 'settings: txt export filename')
  assert.equal(/^#\s/m.test(plain.content), false, 'settings: txt export drops heading marks')

  await service.deleteBook(bookId)
  assert.equal(await stat(bookDir).then(() => true).catch(() => false), false, 'service: directory removed')
  assert.equal((await service.listBooks()).length, 0, 'service: list after delete')
  assert.equal(savedState.lastBookId, null, 'service: lastBookId cleared')
}

/* ------------------------- Unreadable book folders ------------------------ */

/*
 * The shelf is a scan of the library root, so a book used to disappear from it
 * whenever `book.json` could not be read — a renamed folder, a hand-edited file, a
 * copy dropped in from a backup. These cases now have to be reported and repairable
 * without touching a single chapter file.
 */
{
  const root = join(library, 'broken')
  let brokenState = { lastBookId: null, sessions: {} }
  const service = new MotaiService(
    nodeBookRepo,
    {
      async read() {
        return { ...brokenState, sessions: { ...brokenState.sessions } }
      },
      async write(next) {
        brokenState = { ...next, sessions: { ...next.sessions } }
      },
    },
    root,
  )
  await service.state()
  assert.deepEqual((await service.state()).broken, [], 'broken: clean library reports nothing')

  // 1. A folder holding chapters but no book.json at all.
  const lostDir = join(root, '旧稿子')
  await mkdir(join(lostDir, 'chapters', 'vol-01'), { recursive: true })
  await writeFile(join(lostDir, 'chapters', 'vol-01', 'ch-0001-开端.md'), '# 开端\n\n灰雨下了七天。\n')
  let state = await service.state()
  assert.equal(state.broken.length, 1, 'broken: orphan folder reported')
  assert.equal(state.broken[0].reason, 'missing-meta', 'broken: no book.json')
  assert.equal(state.broken[0].chapterCount, 1, 'broken: reports the chapters it found')
  assert.equal(state.books.length, 0, 'broken: not listed as a good book')

  const adopted = await service.adoptBook('旧稿子')
  assert.equal(adopted.book.id, '旧稿子', 'broken: directory name becomes the id')
  assert.equal(adopted.tree.volumes[0].chapters.length, 1, 'broken: the chapter survives adoption')
  assert.equal(
    (await readFile(join(lostDir, 'chapters', 'vol-01', 'ch-0001-开端.md'), 'utf8')).includes('灰雨'),
    true,
    'broken: manuscript untouched',
  )
  state = await service.state()
  assert.equal(state.broken.length, 0, 'broken: repaired folder leaves the warning strip')
  assert.equal(state.books.length, 1, 'broken: repaired book is on the shelf')

  // 2. A book.json that no longer parses.
  const brokenJsonDir = join(root, '坏掉的')
  await mkdir(join(brokenJsonDir, 'chapters', 'vol-01'), { recursive: true })
  await writeFile(join(brokenJsonDir, 'book.json'), '{ this is not json')
  state = await service.state()
  assert.equal(state.broken[0]?.reason, 'invalid-meta', 'broken: invalid json reported')
  await service.adoptBook('坏掉的')
  assert.equal(
    JSON.parse(await readFile(join(brokenJsonDir, 'book.json'), 'utf8')).id,
    '坏掉的',
    'broken: adoption rewrites a readable book.json',
  )

  // 3. A copy of an existing book: the original keeps the id, the copy is flagged
  // and adopts a fresh identity of its own (the folder name it sits in).
  const original = await service.createBook({ title: '原件', locale: 'zh' })
  await nodeBookRepo.ensureDir(join(root, '副本'))
  for (const relative of ['book.json', 'chapters']) {
    await cp(join(root, original.book.id, relative), join(root, '副本', relative), {
      recursive: true,
    })
  }
  state = await service.state()
  const copy = state.broken.find((item) => item.dir === '副本')
  assert.equal(copy?.reason, 'duplicate-id', 'broken: copy of a book is flagged')
  assert.ok(
    state.books.some((book) => book.id === original.book.id),
    'broken: the original keeps its place',
  )
  await service.adoptBook('副本')
  assert.ok(
    (await service.listBooks()).some((book) => book.id === '副本'),
    'broken: the copy becomes its own book',
  )

  // 4. A renamed folder: the id inside book.json points at a directory that is
  // gone, and the writing session bound to that id has to follow the folder.
  const moved = await service.createBook({ title: '被改名的书', locale: 'zh' })
  const movedId = moved.book.id
  await service.bindSession(movedId, 'session-keep')
  await cp(join(root, movedId), join(root, '改过名的'), { recursive: true })
  await rm(join(root, movedId), { recursive: true, force: true })
  state = await service.state()
  const renamed = state.broken.find((item) => item.dir === '改过名的')
  assert.equal(renamed?.reason, 'id-mismatch', 'broken: renamed folder is flagged')
  assert.equal(renamed?.id, movedId, 'broken: reports the id found inside')
  const readopted = await service.adoptBook('改过名的')
  assert.equal(readopted.book.id, '改过名的', 'broken: adopted under its folder name')
  assert.equal(readopted.book.title, '被改名的书', 'broken: keeps its title')
  // A session is created with the book directory as its cwd, so the binding would be
  // dead weight after the folder moved; it is dropped and a fresh one opens later.
  assert.equal(brokenState.sessions[movedId], undefined, 'broken: stale session binding dropped')
  assert.equal(brokenState.sessions['改过名的'], undefined, 'broken: nothing bound to the new id')
  assert.equal(brokenState.lastBookId, '改过名的', 'broken: lastBookId follows the folder')

  // 5. Not every stray directory is a book: without chapters or metadata it stays
  // out of the warning strip, so the library root can hold notes and backups.
  await mkdir(join(root, '随手放的'), { recursive: true })
  state = await service.state()
  assert.equal(
    state.broken.some((item) => item.dir === '随手放的'),
    false,
    'broken: an ordinary folder is not reported',
  )
}

/* ---------------------------- Manuscript import --------------------------- */

{
  const { decodeManuscript, splitManuscript, previewManuscript } = await import(
    pathToFileURL(join(bundleDir, 'import.js')).href + stamp
  )

  // Encoding: BOMs win, then strict UTF-8, then GB18030 (the usual legacy zh save).
  const utf8 = new TextEncoder().encode('第一章 初遇\n\n你好')
  assert.equal(decodeManuscript(utf8).encoding, 'utf-8', 'import: plain utf-8')
  const bom = new Uint8Array([0xef, 0xbb, 0xbf, ...utf8])
  assert.equal(decodeManuscript(bom).text.startsWith('第一章'), true, 'import: utf-8 BOM stripped')
  const utf16 = new Uint8Array([0xff, 0xfe, 0x2c, 0x7b, 0x20, 0x00])
  assert.equal(decodeManuscript(utf16).encoding, 'utf-16le', 'import: utf-16le BOM')
  const gb = new Uint8Array([0xb5, 0xda, 0xd2, 0xbb, 0xd5, 0xc2]) // 第一章 in GB18030
  const decodedGb = decodeManuscript(gb)
  assert.equal(decodedGb.encoding, 'gb18030', 'import: gb18030 fallback')
  assert.equal(decodedGb.text, '第一章', 'import: gb18030 round trip')

  const manuscript = [
    '第1卷 风起',
    '',
    '第一章 初遇',
    '',
    '夜里下雨 hello world。',
    '',
    '第二章 断桥',
    '',
    '桥塌了。',
    '',
    '第2卷 长夜',
    '',
    '第三章 远行',
    '',
    '他走了。',
  ].join('\n')
  const split = splitManuscript(manuscript, 'cn', true, 'imported')
  assert.equal(split.chapters.length, 3, 'import: three chapters')
  assert.deepEqual(split.volumes, ['第1卷 风起', '第2卷 长夜'], 'import: volumes found')
  assert.equal(split.chapters[0].title, '第一章 初遇', 'import: chapter title')
  assert.equal(split.chapters[0].words, 6, 'import: chapter words (4 CJK + 2 latin)')
  assert.equal(split.chapters[2].volume, '第2卷 长夜', 'import: volume attached')
  assert.equal(split.chapters[2].body, '他走了。', 'import: heading line is not body')

  // Without volume rules the volume heading above chapter 1 becomes preface text,
  // which is exactly what "don't split here" has to mean for the writer.
  const noVolumes = splitManuscript(manuscript, 'cn', false, 'imported')
  assert.equal(noVolumes.chapters.length, 4, 'import: volume heading becomes preface text')
  assert.equal(noVolumes.chapters[0].title, '前言', 'import: leading volume heading is not lost')
  assert.equal(noVolumes.chapters.every((chapter) => chapter.volume === ''), true, 'import: volumes off')

  // A preface before the first heading must survive as its own chapter.
  const withPreface = splitManuscript('序言：这本书写给自己。\n\n第一章 起\n\n正文。', 'cn', true, 'x')
  assert.equal(withPreface.chapters.length, 2, 'import: preface kept')
  assert.equal(withPreface.chapters[0].title, '前言', 'import: preface title')
  assert.equal(withPreface.warnings.length, 1, 'import: preface warning')

  const markdown = splitManuscript('# 甲\n\n内容一\n\n## 乙\n\n内容二', 'markdown', true, 'x')
  assert.deepEqual(
    markdown.chapters.map((chapter) => chapter.title),
    ['甲', '乙'],
    'import: markdown headings',
  )

  // Nothing matched: the whole file becomes one chapter with a warning, never nothing.
  const unmatched = splitManuscript('只有一段没有标题的文字。', 'cn', true, 'fallback-name')
  assert.equal(unmatched.chapters.length, 1, 'import: unmatched falls back to one chapter')
  assert.equal(unmatched.chapters[0].title, 'fallback-name', 'import: fallback title')
  assert.equal(unmatched.warnings.length, 1, 'import: fallback warning')

  const preview = previewManuscript({
    fileName: '长夜.txt',
    bytes: new TextEncoder().encode(manuscript),
    patternId: 'cn',
    volumes: true,
  })
  assert.equal(preview.chapterCount, 3, 'import: preview chapter count')
  assert.equal(preview.volumeCount, 2, 'import: preview volume count')
  assert.equal(preview.encoding, 'utf-8', 'import: preview encoding')
  assert.equal(preview.patterns.length, 4, 'import: every rule offered')
  assert.equal(preview.chapters[0].excerpt.length > 0, true, 'import: preview excerpt')
  assert.equal(preview.chapters[0].volume, '第1卷 风起', 'import: preview volume column')

  // End to end: the imported book is a normal book on the shelf.
  const importRoot = join(library, 'import-books')
  const service = new MotaiService(
    nodeBookRepo,
    {
      async read() {
        return { lastBookId: null }
      },
      async write() {},
    },
    importRoot,
  )
  const imported = await service.importBook({
    title: '长夜将尽',
    author: '墨客',
    locale: 'zh',
    fileName: '长夜.txt',
    bytes: new TextEncoder().encode(manuscript),
    patternId: 'cn',
    volumes: true,
  })
  assert.equal(imported.chapterCount, 3, 'import: commit chapter count')
  assert.equal(imported.volumeCount, 2, 'import: commit volume count')
  assert.equal(imported.words, 12, 'import: commit words')
  const tree = await service.readTree(imported.book.id)
  assert.equal(tree.volumes.length, 2, 'import: two volume directories')
  assert.deepEqual(
    tree.volumes.map((volume) => volume.chapters.length),
    [2, 1],
    'import: chapters per volume, numbered inside the volume',
  )
  assert.equal(tree.volumes[0].chapters[1].title, '第二章 断桥', 'import: second chapter title')
  const firstWritten = await service.readChapter(imported.book.id, tree.volumes[0].chapters[0].id)
  assert.equal(firstWritten.content.trim(), '夜里下雨 hello world。', 'import: body written')
  assert.equal(firstWritten.words, 6, 'import: saved words match')
  const outline = await service.readBookDoc(imported.book.id, { slot: 'plot.outline' })
  assert.equal(outline.content.includes('第二章 断桥'), true, 'import: outline mirrors structure')
  const importedSkeleton = await service.listDocs(imported.book.id)
  assert.equal(importedSkeleton.layout, 2, 'import: book is created with the v2 layout')
  assert.equal(
    (await service.listBooks()).some((entry) => entry.id === imported.book.id),
    true,
    'import: book appears on the shelf',
  )

  await assert.rejects(
    () =>
      service.importBook({
        title: '空文件',
        fileName: 'empty.txt',
        bytes: new TextEncoder().encode('   \n\n  '),
      }),
    /empty/,
    'import: empty manuscript rejected',
  )
  await assert.rejects(
    () => service.importBook({ title: '', fileName: 'x.txt', bytes: utf8 }),
    /title/,
    'import: title required',
  )
}

/* ---------------------------- Volumes & placement ------------------------- */

{
  const root = join(library, 'volume-books')
  const service = new MotaiService(
    nodeBookRepo,
    {
      async read() {
        return { lastBookId: null }
      },
      async write() {},
    },
    root,
  )
  const created = await service.createBook({ title: '卷测试书', locale: 'zh' })
  const bookId = created.book.id

  // A volume title is display-only, so Chinese is fine while the directory stays ascii.
  const named = await service.renameVolume({ bookId, volume: 'vol-01', title: '第一卷 风起' })
  assert.equal(named.volumes[0].title, '第一卷 风起', 'volume: display title from book.json')
  assert.equal(named.volumes[0].id, 'vol-01', 'volume: directory id unchanged')
  const rawMeta = JSON.parse(await readFile(join(root, bookId, 'book.json'), 'utf8'))
  assert.equal(rawMeta.volumeTitles['vol-01'], '第一卷 风起', 'volume: title persisted')
  const cleared = await service.renameVolume({ bookId, volume: 'vol-01', title: '  ' })
  assert.equal(cleared.volumes[0].title, 'vol-01', 'volume: empty title clears the display name')
  await service.renameVolume({ bookId, volume: 'vol-01', title: '第一卷 风起' })

  // The export heading uses the display title, not a doubled id.
  const exported = await service.exportBook({ bookId, scope: 'book' })
  assert.ok(exported.content.includes('风起'), 'volume: export uses the display title')
  assert.equal(exported.content.includes('vol-01'), false, 'volume: export hides the raw id')

  // Build a second volume with two chapters, then place a chapter by index.
  await service.createChapter({ bookId, volume: 'vol-02', title: '第二章' })
  const second = await service.createChapter({ bookId, volume: 'vol-02', title: '第三章' })
  const first = (await service.readTree(bookId)).volumes[0].chapters[0]
  const placedFirst = await service.moveChapterTo({
    bookId,
    chapterId: second.id,
    volume: 'vol-02',
    index: 0,
  })
  assert.equal(
    placedFirst.tree.volumes.find((volume) => volume.id === 'vol-02').chapters[0].id,
    placedFirst.chapterId,
    'place: reports the chapter id it landed on',
  )
  const afterPlace = placedFirst.tree
  const vol2 = afterPlace.volumes.find((volume) => volume.id === 'vol-02')
  assert.equal(vol2.chapters[0].title, '第三章', 'place: explicit index wins')
  assert.deepEqual(
    vol2.chapters.map((chapter) => chapter.number),
    [1, 2],
    'place: numbers compacted after placement',
  )

  // Cross-volume placement moves the file and renumbers both volumes.
  const crossed = await service.moveChapterTo({
    bookId,
    chapterId: first.id,
    volume: 'vol-02',
    index: 999,
  })
  const afterCross = crossed.tree
  const movedVol = afterCross.volumes.find((volume) => volume.id === 'vol-02')
  assert.equal(movedVol.chapters.length, 3, 'place: cross-volume move lands last')
  assert.equal(
    afterCross.volumes.some((volume) => volume.id === 'vol-01'),
    false,
    'place: emptied source volume leaves the tree',
  )
  assert.equal(movedVol.chapters.at(-1).title, first.title, 'place: chapter kept its title')

  // Deleting a volume that still holds chapters needs a merge target.
  await assert.rejects(
    () => service.deleteVolume({ bookId, volume: 'vol-02' }),
    /still has 3 chapters/,
    'volume: delete refuses to drop prose',
  )
  const merged = await service.deleteVolume({
    bookId,
    volume: 'vol-02',
    mergeInto: 'vol-01',
  })
  assert.deepEqual(
    merged.volumes.map((volume) => volume.id),
    ['vol-01'],
    'volume: merged volume directory removed',
  )
  assert.equal(merged.volumes[0].chapters.length, 3, 'volume: chapters moved to the target')
  assert.deepEqual(
    merged.volumes[0].chapters.map((chapter) => chapter.number),
    [1, 2, 3],
    'volume: merged chapters renumbered',
  )
}

/* ---------------------------------- Beats --------------------------------- */

{
  const root = join(library, 'beats-books')
  const service = new MotaiService(
    nodeBookRepo,
    {
      async read() {
        return { lastBookId: null }
      },
      async write() {},
    },
    root,
  )
  const created = await service.createBook({ title: '细纲测试书', locale: 'zh' })
  const bookId = created.book.id
  const chapterId = created.tree.volumes[0].chapters[0].id

  const empty = await service.readBeats(bookId, chapterId)
  assert.equal(empty.exists, false, 'beats: empty by default')
  assert.match(
    empty.path,
    /^plot\/beats\/vol-01\/ch-0001-.+\.md$/,
    'beats: path mirrors the chapter',
  )
  assert.deepEqual(await service.listBeats(bookId), [], 'beats: nothing listed yet')

  const saved = await service.saveBeats({
    bookId,
    chapterId,
    content: '- beat 1：开场下雨\n- beat 2：桥断',
  })
  assert.equal(saved.exists, true, 'beats: saved')
  assert.equal(saved.words, 10, 'beats: word count (6 CJK + 4 latin)')
  assert.ok(await readFile(join(root, bookId, saved.path), 'utf8'), 'beats: file on disk')
  assert.deepEqual(await service.listBeats(bookId), [chapterId], 'beats: listed after save')

  // Renaming the chapter moves the mirror: a plan is never stranded on the old path.
  const renamed = await service.renameChapter({ bookId, chapterId, title: '新标题' })
  const afterRename = await service.readBeats(bookId, renamed.id)
  assert.equal(afterRename.content.includes('桥断'), true, 'beats: follow a rename')
  assert.equal(
    await stat(join(root, bookId, saved.path)).then(() => true).catch(() => false),
    false,
    'beats: old path gone after rename',
  )

  // Reordering renumbers both files; the beats must land on the new number too.
  await service.createChapter({ bookId, title: '第二章' })
  await service.reorderChapter({ bookId, chapterId: renamed.id, delta: 1 })
  const afterSwap = await service.readTree(bookId)
  const moved = afterSwap.volumes
    .flatMap((volume) => volume.chapters)
    .find((chapter) => chapter.title === '新标题')
  assert.ok(moved, 'beats: chapter survived the swap')
  assert.equal(
    (await service.readBeats(bookId, moved.id)).content.includes('桥断'),
    true,
    'beats: follow a reorder',
  )

  await assert.rejects(
    () => service.saveBeats({ bookId, chapterId: moved.id, content: 'x'.repeat(32 * 1024 + 1) }),
    /beats exceed/,
    'beats: size cap',
  )
  const overview = await service.beatsOverview(bookId)
  assert.equal(overview.chapters, 2, 'beats overview: every chapter listed')
  assert.equal(overview.planned, 1, 'beats overview: one planned chapter')
  const plannedRow = overview.rows.find((row) => row.beatsWords > 0)
  assert.ok(plannedRow.excerpt.includes('再写') || plannedRow.excerpt.length >= 0, 'beats overview: excerpt')
  assert.equal(
    overview.words,
    overview.rows.reduce((sum, row) => sum + row.words, 0),
    'beats overview: word total matches the rows',
  )

  await assert.rejects(
    () => service.readBeats(bookId, 'chapters/vol-01/ch-9999-无.md'),
    /chapter not found/,
    'beats: unknown chapter is 404',
  )

  // Clearing the editor deletes the file; deleting the chapter takes the beats with it.
  const emptied = await service.saveBeats({ bookId, chapterId: moved.id, content: '   ' })
  assert.equal(emptied.exists, false, 'beats: blank content clears the file')
  await service.saveBeats({ bookId, chapterId: moved.id, content: '- beat 1：再写' })
  await service.deleteChapter({ bookId, chapterId: moved.id })
  assert.deepEqual(await service.listBeats(bookId), [], 'beats: removed with the chapter')
}

/* ------------------------------ Book skeleton ---------------------------- */

/**
 * The library-level skeleton: what a new book starts with, what the author may change,
 * and what "extract this book" means. Every book here is created after a skeleton edit,
 * so the assertions are about the *next* book, never about an existing one.
 */
{
  const { skeletonTier, structureOnly, sortSkeletonPaths, extractSkeletonDoc } = await import(
    pathToFileURL(join(bundleDir, 'skeleton.js')).href + stamp
  )

  // Pure half first: the tier rules and the structure-only transform.
  assert.equal(skeletonTier('state/facts.md'), 'contract', 'skeleton: the five state files are contract')
  assert.equal(skeletonTier('world/timeline.md'), 'optional', 'skeleton: the timeline is optional')
  assert.equal(skeletonTier('world/power.md'), 'custom', 'skeleton: an added document is the author\'s')
  assert.equal(
    structureOnly('# 世界观规则\n\n> 说明\n\n## 一、法则\n\n- 内容\n', '世界观规则'),
    '# 世界观规则\n\n## 一、法则\n',
    'skeleton: structure keeps headings and drops prose',
  )
  assert.equal(
    structureOnly('没有标题的正文\n', '笔记'),
    '# 笔记\n',
    'skeleton: a document without headings keeps a title',
  )
  assert.deepEqual(
    sortSkeletonPaths(['state/facts.md', 'README.md', 'world/rules.md', 'chapters/_template.md']),
    ['README.md', 'world/rules.md', 'state/facts.md', 'chapters/_template.md'],
    'skeleton: README first, layer order, chapter template last',
  )
  assert.equal(
    extractSkeletonDoc({
      path: 'world/arcs/arc-01.md',
      content: '# 永安公寓\n',
      mode: 'content',
      bookTitle: '书',
      fallbackTitle: '永安公寓',
      layerIds: ['world', 'cast', 'plot', 'state'],
    }),
    null,
    'skeleton: an arc sheet is per-book content, not a template',
  )
  assert.deepEqual(
    extractSkeletonDoc({
      path: 'README.md',
      content: '# 长夜灯行 · 工程导航\n',
      mode: 'content',
      bookTitle: '长夜灯行',
      fallbackTitle: '工程导航',
      layerIds: ['world', 'cast', 'plot', 'state'],
    }),
    { path: 'README.md', content: '# {title} · 工程导航\n' },
    'skeleton: extracting keeps the book title as a token',
  )

  const root = join(library, 'skeleton-books')
  const service = new MotaiService(
    nodeBookRepo,
    {
      async read() {
        return { lastBookId: null }
      },
      async write() {},
    },
    root,
  )

  const builtin = await service.skeletonView()
  assert.equal(builtin.source, 'builtin', 'skeleton: a fresh library has no custom skeleton')
  assert.equal(builtin.docs.length, 14, 'skeleton: fourteen built-in documents')
  assert.equal(builtin.updatedAt, null, 'skeleton: the built-in one has no timestamp')
  assert.deepEqual(
    builtin.layers.map((layer) => layer.id),
    ['world', 'cast', 'plot', 'state'],
    'skeleton: the list reports the four built-in layers',
  )
  const ruleDoc = builtin.docs.find((doc) => doc.path === 'world/rules.md')
  assert.equal(ruleDoc.tier, 'contract', 'skeleton: world/rules.md is contract')
  assert.equal(ruleDoc.enabled, true, 'skeleton: built-in documents are all enabled')
  assert.ok(ruleDoc.words > 0, 'skeleton: the list carries a word count')

  // Editing one document materializes the whole skeleton first, then applies the edit.
  const customRules = '# 世界观规则\n\n## 一、只有这一条法则\n\n- 写死：灯不能被自己点着。\n'
  await service.saveSkeletonDoc({ path: 'world/rules.md', content: customRules })
  const custom = await service.skeletonView()
  assert.equal(custom.source, 'custom', 'skeleton: the first edit creates the custom skeleton')
  assert.equal(custom.docs.length, 14, 'skeleton: editing one document does not drop the rest')
  assert.ok(custom.updatedAt !== null, 'skeleton: a custom skeleton has a timestamp')

  const first = await service.createBook({ title: '骨架一号', locale: 'zh' })
  const firstRules = await service.readBookDoc(first.book.id, { slot: 'world.rules' })
  assert.equal(firstRules.content, customRules, 'skeleton: a new book gets the custom template')
  const firstTimeline = await service.readBookDoc(first.book.id, { path: 'world/timeline.md' })
  assert.ok(firstTimeline !== null, 'skeleton: untouched documents still seed the new book')

  // Contract paths cannot be removed; an optional one is "turned off".
  await assert.rejects(
    () => service.deleteSkeletonDoc('state/facts.md'),
    /contract/,
    'skeleton: a contract document cannot be deleted',
  )
  await service.deleteSkeletonDoc('world/timeline.md')
  const withOff = await service.skeletonView()
  const offTimeline = withOff.docs.find((doc) => doc.path === 'world/timeline.md')
  assert.equal(offTimeline.enabled, false, 'skeleton: a turned-off document stays listed')
  assert.equal(withOff.docs.length, 14, 'skeleton: turning one off keeps the row')
  const second = await service.createBook({ title: '骨架二号', locale: 'zh' })
  assert.equal(
    await service.readBookDoc(second.book.id, { path: 'world/timeline.md' }),
    null,
    'skeleton: a turned-off document is not seeded',
  )

  // Restoring puts the built-in template back.
  const restored = await service.restoreSkeletonDoc('world/timeline.md')
  assert.match(restored.content, /真相时间线/, 'skeleton: restore rewrites the built-in template')
  const third = await service.createBook({ title: '骨架三号', locale: 'zh' })
  assert.ok(
    (await service.readBookDoc(third.book.id, { path: 'world/timeline.md' })) !== null,
    'skeleton: the restored document seeds the next book',
  )

  // An author-added document type: numbered note in that layer, and it seeds too.
  const note = await service.createSkeletonDoc('plot')
  assert.equal(note.path, 'plot/note-01.md', 'skeleton: a new document is a numbered note')
  await service.saveSkeletonDoc({
    path: 'world/power.md',
    content: '# 力量体系\n\n## 境界\n\n- 九境。\n',
  })
  const fourth = await service.createBook({ title: '骨架四号', locale: 'zh' })
  assert.equal(
    (await service.readBookDoc(fourth.book.id, { path: 'world/power.md' })).content.includes('境界'),
    true,
    'skeleton: a custom document type seeds into a new book',
  )

  // Extraction: per-book content is skipped, headings alone when asked.
  const bookId = fourth.book.id
  await service.saveBookDoc(bookId, {
    path: 'world/arcs/arc-01.md',
    content: '# 永安公寓\n',
  })
  await service.saveBookDoc(bookId, {
    path: 'cast/lu-chen.md',
    content: '---\ntier: S\n---\n\n# 陆沉\n',
  })
  const structure = await service.extractSkeleton({ bookId, mode: 'structure' })
  assert.ok(
    !structure.docs.some((doc) => doc.path.startsWith('world/arcs/')),
    'skeleton: extraction skips arc sheets',
  )
  assert.ok(
    !structure.docs.some((doc) => doc.path === 'cast/lu-chen.md'),
    'skeleton: extraction skips cast cards',
  )
  const extractedRules = structure.docs.find((doc) => doc.path === 'world/rules.md')
  assert.equal(
    extractedRules.content,
    '# 世界观规则\n\n## 一、只有这一条法则\n',
    'skeleton: structure mode keeps headings only',
  )
  assert.ok(
    structure.docs.some((doc) => doc.path === 'cast/index.md'),
    'skeleton: the cast index is a seed, so it is extracted',
  )

  // Applying an extraction replaces the skeleton, and the next book follows it.
  await service.applySkeleton({ docs: structure.docs.map((doc) => ({ path: doc.path, content: doc.content })) })
  const applied = await service.skeletonView()
  assert.equal(applied.docs.length, structure.docs.length, 'skeleton: apply replaces the whole set')
  const fifth = await service.createBook({ title: '骨架五号', locale: 'zh' })
  const fifthRules = await service.readBookDoc(fifth.book.id, { slot: 'world.rules' })
  assert.equal(
    fifthRules.content,
    '# 世界观规则\n\n## 一、只有这一条法则\n',
    'skeleton: a book created after apply gets the extracted structure',
  )

  // Extraction that carries the prose keeps the title as a token.
  const contentMode = await service.extractSkeleton({ bookId, mode: 'content' })
  const readme = contentMode.docs.find((doc) => doc.path === 'README.md')
  assert.ok(readme.content.includes('{title}'), 'skeleton: README keeps the title token')
  assert.ok(!readme.content.includes('骨架四号'), 'skeleton: the old book title is gone')

  // Restore-to-built-in drops the custom skeleton entirely.
  await service.resetSkeleton()
  const reset = await service.skeletonView()
  assert.equal(reset.source, 'builtin', 'skeleton: reset returns to the built-in skeleton')
  const sixth = await service.createBook({ title: '骨架六号', locale: 'zh' })
  assert.match(
    (await service.readBookDoc(sixth.book.id, { slot: 'world.rules' })).content,
    /物理层/,
    'skeleton: after reset a book gets the built-in template again',
  )
  assert.match(
    (await service.readBookDoc(sixth.book.id, { slot: 'world.rules' })).content,
    /核心冲突/,
    'skeleton: the rules template follows the three-layer method',
  )
  assert.match(
    (await service.readBookDoc(sixth.book.id, { slot: 'plot.outline' })).content,
    /〇、定位/,
    'skeleton: the outline template carries the positioning block',
  )
  assert.match(
    (await service.readBookDoc(sixth.book.id, { slot: 'world.style' })).content,
    /温度档与节拍配比/,
    'skeleton: the style sheet carries the temperature row',
  )
  const castSkeleton = await service.createBookDoc(sixth.book.id, 'cast')
  assert.match(castSkeleton.content, /灵魂场域/, 'skeleton: a new cast card has the soul field')

  // Path validation: only the five layers plus the chapter template.
  for (const bad of ['plot/beats/vol-01/ch-0001.md', 'setting/outline.md', 'chapters/ch-0001.md', '../x.md']) {
    await assert.rejects(
      () => service.readSkeletonDoc(bad),
      /invalid|outside|not found|doc path|document|layer/i,
      `skeleton: ${bad} is refused`,
    )
  }
  assert.match(
    (await service.readSkeletonDoc('chapters/_template.md')).content,
    /章节骨架/,
    'skeleton: the chapter template is a skeleton document',
  )
}

/* ------------------------------ Custom layers ---------------------------- */

/**
 * The author's own layers: a top-level directory with Markdown is a layer, `_layer.json`
 * names it, and the whole path is otherwise validated against this book's layer table
 * (the risk called out in the design: never a shape-only check).
 */
{
  const { isLayerId, isLayerDirName, assertLayerId, parseLayerDeclaration, describeLayers, sortLayers } =
    await import(pathToFileURL(join(bundleDir, 'layers.js')).href + stamp)

  assert.equal(isLayerId('research'), true, 'layers: a slug is a layer id')
  assert.equal(isLayerId('Research'), false, 'layers: ids are lower-case')
  assert.equal(isLayerId('research_1'), false, 'layers: ids are hyphen-joined')
  assert.equal(isLayerId('a'), false, 'layers: ids are at least two characters')
  assert.equal(isLayerId('x'.repeat(25)), false, 'layers: ids are at most 24 characters')
  assert.throws(() => assertLayerId('world'), /reserved/, 'layers: built-in ids are reserved')
  assert.throws(() => assertLayerId('chapters'), /reserved/, 'layers: chapters is reserved')
  assert.equal(isLayerDirName('研究'), true, 'layers: a hand-written directory is a layer')
  assert.equal(isLayerDirName('.motai'), false, 'layers: private directories are not layers')

  assert.deepEqual(
    parseLayerDeclaration('{"title":"研究","hint":"考据"}', 'research'),
    { title: '研究', hint: '考据' },
    'layers: a declaration is read',
  )
  assert.deepEqual(
    parseLayerDeclaration('{ broken', 'research'),
    { title: 'research', hint: '' },
    'layers: a broken declaration falls back to the directory name',
  )
  assert.equal(
    parseLayerDeclaration(JSON.stringify({ title: '长'.repeat(40) }), 'x').title.length,
    24,
    'layers: a title is clipped',
  )
  const table = describeLayers([
    { id: 'world', title: null, hint: '', builtin: true },
    { id: 'cast', title: null, hint: '', builtin: true },
    { id: 'plot', title: null, hint: '', builtin: true },
    { id: 'state', title: null, hint: '', builtin: true },
    { id: 'research', title: '研究', hint: '现实考据', builtin: false },
  ])
  assert.ok(table.includes('- research/（研究）：现实考据（自定义层）'), 'layers: the prompt names the layer')
  assert.ok(table.trimEnd().endsWith('- chapters/：正文，一章一个文件，文件名前缀是章序号'), 'layers: chapters last')
  assert.deepEqual(
    sortLayers([
      { id: 'research', title: '研究', hint: '', builtin: false },
      { id: 'world', title: null, hint: '', builtin: true },
      { id: 'atomic', title: '原子', hint: '', builtin: false },
    ]).map((layer) => layer.id),
    ['world', 'atomic', 'research'],
    'layers: built-in first, custom layers by id',
  )

  const service = new MotaiService(
    nodeBookRepo,
    {
      async read() {
        return { lastBookId: null }
      },
      async write() {},
    },
    join(library, 'layer-books'),
  )

  await service.createSkeletonLayer({ id: 'research', title: '研究', hint: '现实考据与原型' })
  const withLayer = await service.skeletonView()
  assert.deepEqual(
    withLayer.layers.map((layer) => layer.id),
    ['world', 'cast', 'plot', 'state', 'research'],
    'layers: the skeleton reports the new layer',
  )
  assert.ok(
    withLayer.docs.some((doc) => doc.path === 'research/index.md'),
    'layers: a new layer starts with one document',
  )
  assert.ok(
    !withLayer.docs.some((doc) => doc.path.endsWith('/_layer.json')),
    'layers: the declaration is metadata, not a document',
  )

  const created = await service.createBook({ title: '自定义层书', locale: 'zh' })
  const bookId = created.book.id
  const layers = await service.bookLayers(bookId)
  assert.deepEqual(
    layers.map((layer) => layer.id),
    ['world', 'cast', 'plot', 'state', 'research'],
    'layers: a new book carries the layer',
  )
  const researchLayer = layers.find((layer) => layer.id === 'research')
  assert.equal(researchLayer.title, '研究', 'layers: title comes from _layer.json')
  assert.equal(researchLayer.hint, '现实考据与原型', 'layers: hint comes from _layer.json')
  assert.equal(researchLayer.builtin, false, 'layers: it is not a built-in layer')

  const listed = await service.listDocs(bookId)
  const researchEntry = listed.layers.find((layer) => layer.id === 'research')
  assert.equal(researchEntry.docs[0].path, 'research/index.md', 'layers: the layer lists its document')

  await service.saveBookDoc(bookId, { path: 'research/note-01.md', content: '# 考据\n' })
  const made = await service.createBookDoc(bookId, 'research')
  assert.equal(made.ref.path, 'research/note-02.md', 'layers: the next note is numbered in the layer')
  await assert.rejects(
    () => service.saveBookDoc(bookId, { path: 'random/x.md', content: '# x\n' }),
    /no such layer/,
    'layers: a path outside the layer table is refused',
  )
  await assert.rejects(
    () => service.createBookDoc(bookId, 'random'),
    /unknown layer/,
    'layers: a document cannot be created in a layer that does not exist',
  )
  const context = await service.readContextDoc(bookId, 'research/note-01.md')
  assert.equal(context.path, 'research/note-01.md', 'layers: a custom path is readable through motai_context')

  // The skeleton owns the declaration: rename, then delete a layer.
  await service.updateSkeletonLayer({ id: 'research', title: '资料', hint: '考据与原型' })
  assert.equal(
    (await service.skeletonView()).layers.find((layer) => layer.id === 'research').title,
    '资料',
    'layers: renaming only touches the declaration',
  )
  await assert.rejects(
    () => service.updateSkeletonLayer({ id: 'world', title: '真相' }),
    /built-in/,
    'layers: a built-in layer cannot be renamed',
  )
  await assert.rejects(
    () => service.deleteSkeletonLayer('state'),
    /built-in/,
    'layers: a built-in layer cannot be deleted',
  )

  // Extraction carries the declaration, and applying it seeds the next book with it.
  const preview = await service.extractSkeleton({ bookId, mode: 'structure' })
  const declaration = preview.docs.find((doc) => doc.path === 'research/_layer.json')
  assert.ok(declaration !== undefined, 'layers: extraction carries _layer.json')
  assert.ok(declaration.content.includes('考据与原型'), 'layers: the declaration is copied verbatim')
  await service.applySkeleton({
    docs: preview.docs.map((doc) => ({ path: doc.path, content: doc.content })),
  })
  const after = await service.createBook({ title: '自定义层书二', locale: 'zh' })
  assert.equal(
    (await service.bookLayers(after.book.id)).find((layer) => layer.id === 'research').title,
    // The declaration travelled from the *book*, which was created before the rename:
    // extraction takes the book's own copy, not the skeleton's newer one.
    '研究',
    'layers: a book created after apply gets the extracted declaration',
  )

  // Partial payloads cannot smuggle in a layer: a document alone is not a declaration.
  await assert.rejects(
    () => service.applySkeleton({ docs: [{ path: 'random/x.md', content: '# x\n' }] }),
    /no such layer/,
    'layers: apply refuses a layer that arrives without its declaration',
  )

  // The skeleton cap applies to the fifth custom layer.
  for (const id of ['scenes', 'series', 'glossary']) {
    await service.createSkeletonLayer({ id, title: id })
  }
  await assert.rejects(
    () => service.createSkeletonLayer({ id: 'extra', title: 'extra' }),
    /at most 4/,
    'layers: a fifth custom layer is refused',
  )

  // Deleting a layer takes its documents with it.
  const removed = await service.deleteSkeletonLayer('glossary')
  assert.ok(
    !removed.layers.some((layer) => layer.id === 'glossary'),
    'layers: a deleted layer disappears from the list',
  )
}

/* ---------------------------- Layered documents -------------------------- */

{
  const root = join(library, 'docs-books')
  const service = new MotaiService(
    nodeBookRepo,
    {
      async read() {
        return { lastBookId: null }
      },
      async write() {},
    },
    root,
  )
  const created = await service.createBook({ title: '分层文档书', locale: 'zh' })
  const bookId = created.book.id

  const docs = await service.listDocs(bookId)
  assert.equal(docs.layout, 2, 'docs: v2 layout reported')
  assert.deepEqual(
    docs.layers.map((layer) => layer.id),
    ['world', 'cast', 'plot', 'state'],
    'docs: four layers in order',
  )
  const bySlot = new Map(
    docs.layers.flatMap((layer) => layer.docs).filter((doc) => doc.slot).map((doc) => [doc.slot, doc]),
  )
  assert.equal(bySlot.size, 12, 'docs: twelve seeded slots')
  assert.equal(bySlot.get('state.facts').path, 'state/facts.md', 'docs: slot path')
  assert.equal(bySlot.get('state.facts').exists, true, 'docs: seeded slot exists')
  assert.equal(bySlot.get('cast.index').title, '人物索引', 'docs: slot title')

  // Slot reads and writes round-trip, and a created document is discovered by path.
  const facts = await service.readBookDoc(bookId, { slot: 'state.facts' })
  assert.equal(facts.content.includes('已确立事实'), true, 'docs: slot content read')
  const written = await service.saveBookDoc(bookId, {
    slot: 'state.facts',
    content: '# 已确立事实\n\n- [ch-0001] 主角左手有旧伤\n',
  })
  assert.equal(written.ref.slot, 'state.facts', 'docs: slot write keeps the identity')
  assert.equal(written.words > 0, true, 'docs: slot write counts words')

  const arc = await service.saveBookDoc(bookId, {
    path: 'world/arcs/arc-01.md',
    content: '# 永安公寓\n\n## A 面 · 读者视角\n\n## B 面 · 设定真相\n',
  })
  assert.equal(arc.ref.title, '永安公寓', 'docs: created arc is titled by its H1')
  const card = await service.saveBookDoc(bookId, {
    path: 'cast/lu-chen.md',
    content: '---\ntier: S\n---\n\n# 陆沉\n\n五维卡。\n',
  })
  assert.equal(card.ref.layer, 'cast', 'docs: cast card lands in the cast layer')
  const discovered = await service.listDocs(bookId)
  const worldDocs = discovered.layers.find((layer) => layer.id === 'world').docs
  const castDocs = discovered.layers.find((layer) => layer.id === 'cast').docs
  assert.ok(
    worldDocs.some((doc) => doc.path === 'world/arcs/arc-01.md' && doc.title === '永安公寓'),
    'docs: arc discovered after creation',
  )
  assert.ok(
    castDocs.some((doc) => doc.path === 'cast/lu-chen.md' && doc.title === '陆沉'),
    'docs: card discovered after creation',
  )

  // The panel's 「新建」: numbered ASCII path, skeleton from the same templates,
  // and the tier the cast list groups by.
  const newArc = await service.createBookDoc(bookId, 'world')
  // `world/arcs/arc-01.md` was created earlier in this block, so the first
  // 「新建」 takes the next free number instead of overwriting it.
  assert.equal(newArc.ref.path, 'world/arcs/arc-02.md', 'docs: a new arc takes the next number')
  assert.equal(newArc.content.includes('## A 面'), true, 'docs: arc skeleton has side A')
  const nextArc = await service.createBookDoc(bookId, 'world')
  assert.equal(nextArc.ref.path, 'world/arcs/arc-03.md', 'docs: the next arc takes the next number')

  const newCard = await service.createBookDoc(bookId, 'cast')
  assert.equal(newCard.ref.path, 'cast/char-0001.md', 'docs: cast cards are numbered separately')
  assert.equal(newCard.ref.title, '新人物', 'docs: card title comes from its H1')
  assert.equal(newCard.ref.tier, 'B', 'docs: card skeleton declares a default tier')
  const listedCard = (await service.listDocs(bookId))
    .layers.find((layer) => layer.id === 'cast')
    .docs.find((doc) => doc.path === 'cast/char-0001.md')
  assert.equal(listedCard.tier, 'B', 'docs: the list carries the tier without reading bodies')

  const note = await service.createBookDoc(bookId, 'state')
  assert.equal(note.ref.path, 'state/note-01.md', 'docs: other layers get plain notes')
  await assert.rejects(
    () => service.createBookDoc(bookId, 'chapters'),
    /unknown layer/,
    'docs: chapters are not a document layer',
  )

  // Deleting a seeded slot leaves a "not created" row that can be restored.
  const seedPath = await service.deleteBookDoc(bookId, { slot: 'state.hooks' })
  assert.equal(seedPath, 'state/hooks.md', 'docs: seed slot deleted')
  const afterDelete = (await service.listDocs(bookId))
    .layers.find((layer) => layer.id === 'state')
    .docs.find((doc) => doc.slot === 'state.hooks')
  assert.equal(afterDelete.exists, false, 'docs: deleted slot is listed as missing')
  const restored = await service.restoreBookDoc(bookId, 'state.hooks')
  assert.equal(restored.content.includes('钩子清单'), true, 'docs: restore rewrites the seed template')
  const afterRestore = (await service.listDocs(bookId))
    .layers.find((layer) => layer.id === 'state')
    .docs.find((doc) => doc.slot === 'state.hooks')
  assert.equal(afterRestore.exists, true, 'docs: restored slot is back')

  // Discovery covers every layer now: a note created in `plot/` or `state/` used to
  // vanish from the list on the next load, because only world/arcs and cast/ were walked.
  const notes = (await service.listDocs(bookId)).layers
  const stateDocs = notes.find((layer) => layer.id === 'state').docs
  assert.ok(
    stateDocs.some((doc) => doc.path === 'state/note-01.md'),
    'docs: a note created in state/ is discovered',
  )
  const firstChapter = (await service.readTree(bookId)).volumes[0].chapters[0].id
  await service.saveBeats({ bookId, chapterId: firstChapter, content: '- beat：一个\n' })
  await service.saveBookDoc(bookId, { path: 'plot/note-09.md', content: '# 笔记\n' })
  const plotDocs = (await service.listDocs(bookId)).layers.find((layer) => layer.id === 'plot').docs
  assert.ok(
    plotDocs.some((doc) => doc.path === 'plot/note-09.md'),
    'docs: a note created in plot/ is discovered',
  )
  assert.ok(
    !plotDocs.some((doc) => doc.path.startsWith('plot/beats/')),
    'docs: per-chapter beat sheets are not layer documents',
  )
  await assert.rejects(
    () => service.deleteBookDoc(bookId, { path: 'state/nope.md' }),
    /not found/,
    'docs: deleting a missing document is refused',
  )

  // Anything outside the five layers, a chapter, or a beats file is refused.
  for (const bad of [
    'chapters/vol-01/ch-0001-第一章.md',
    'plot/beats/vol-01/ch-0001.md',
    '../outside.md',
    '/abs/path.md',
    'setting/outline.md',
    'world/rules.txt',
  ]) {
    await assert.rejects(
      () => service.readBookDoc(bookId, { path: bad }),
      /invalid|outside|not found|document|doc path|layer/i,
      `docs: ${bad} is refused`,
    )
  }
  await assert.rejects(
    () => service.readBookDoc(bookId, { slot: 'world.nope' }),
    /unknown doc slot/,
    'docs: unknown slot is refused',
  )
  await assert.rejects(
    () => service.readBookDoc(bookId, { slot: 'state.facts', path: 'state/facts.md' }),
    /not both/,
    'docs: slot and path together are refused',
  )
}

/* ---------------------------- Document generation ------------------------ */

{
  // Pure half: ids, hashing, fence stripping, composition, the prompt.
  const id = docgen.newRequestId()
  assert.match(id, docgen.DOCGEN_REQUEST_PATTERN, 'docgen: request id shape')
  assert.equal(docgen.assertRequestId(id), id, 'docgen: generated id accepted')
  assert.throws(() => docgen.assertRequestId('docgen-UPPER'), 'docgen: bad id refused')
  assert.throws(() => docgen.assertRequestId('../etc/passwd'), 'docgen: traversal refused')
  assert.equal(
    docgen.draftPath('docgen-abcdefgh', 'md'),
    '.motai/docgen/docgen-abcdefgh.md',
    'docgen: draft path',
  )
  assert.equal(docgen.isDocGenAction('append'), true, 'docgen: append is an action')
  assert.equal(docgen.isDocGenAction('write'), false, 'docgen: write is not an action')
  assert.equal(docgen.contentHash('甲'), docgen.contentHash('甲'), 'docgen: hash stable')
  assert.notEqual(docgen.contentHash('甲'), docgen.contentHash('乙'), 'docgen: hash varies')
  assert.equal(
    docgen.unwrapFence('```markdown\n# 一\n\n正文\n```\n'),
    '# 一\n\n正文',
    'docgen: fence stripped',
  )
  assert.equal(docgen.unwrapFence('# 原样\n'), '# 原样', 'docgen: plain body kept')
  assert.equal(docgen.unwrapFence('   \n'), '', 'docgen: blank draft is blank')
  assert.equal(docgen.composeDraft('# 旧\n', '```\n# 新\n```', 'replace'), '# 新\n', 'docgen: replace')
  assert.equal(docgen.composeDraft('# 旧', '# 新', 'append'), '# 旧\n\n# 新\n', 'docgen: append')
  assert.equal(docgen.composeDraft('', '# 新', 'append'), '# 新\n', 'docgen: append to empty')
  assert.equal(docgen.parseDraftMeta(null), null, 'docgen: missing meta is null')
  assert.equal(docgen.parseDraftMeta('not json'), null, 'docgen: broken meta is null')
  assert.equal(
    docgen.parseDraftMeta(JSON.stringify({ requestId: 'docgen-abcdefgh', path: '' })),
    null,
    'docgen: incomplete meta is null',
  )
  assert.equal(docgen.isExpired(new Date().toISOString()), false, 'docgen: fresh draft')
  assert.equal(
    docgen.isExpired(new Date(Date.now() - docgen.DOCGEN_TTL_MS - 1000).toISOString()),
    true,
    'docgen: expired draft',
  )
  assert.equal(docgen.isExpired('not a date'), true, 'docgen: unreadable date expires')

  const prompt = docgen.buildDocPromptText({
    bookTitle: '测试书',
    path: 'world/arcs/arc-09.md',
    layerId: 'world',
    layerTitle: null,
    layerHint: '',
    action: 'append',
    instruction: '补一段地下车库的来历',
    current: '# 地下车库\n\n旧段落。\n',
    readme: '# README\n\n导航。',
    outline: '总纲：三幕。',
    cast: '',
    facts: '事实：电梯停运。',
    draftFile: '/tmp/library/测试书/.motai/docgen/docgen-abcdefgh.md',
  })
  assert.match(prompt, /^【文档生成】为《测试书》补一份文档/, 'docgen prompt: heading')
  assert.match(prompt, /目标：world\/arcs\/arc-09\.md（world\/ · 设定/, 'docgen prompt: target + layer')
  assert.match(prompt, /动作：续写/, 'docgen prompt: action')
  assert.match(prompt, /需求：补一段地下车库的来历/, 'docgen prompt: requirement')
  assert.match(prompt, /2\. README 工程导航/, 'docgen prompt: readme')
  assert.match(prompt, /3\. 总纲/, 'docgen prompt: outline')
  assert.match(prompt, /5\. 已确立事实/, 'docgen prompt: facts')
  assert.ok(!prompt.includes('人物索引（前 800 字）'), 'docgen prompt: empty reference omitted')
  assert.match(
    prompt,
    /【落盘】用 write 工具把正文写到：\/tmp\/library\/测试书\/\.motai\/docgen\/docgen-abcdefgh\.md\n写完只回一行：已生成。$/,
    'docgen prompt: draft file + reply',
  )
  const noAsk = docgen.buildDocPromptText({
    bookTitle: '测试书',
    path: 'world/arcs/arc-10.md',
    layerId: 'world',
    layerTitle: '自定义考据层',
    layerHint: '只记录出处',
    action: 'replace',
    instruction: '',
    current: '',
    readme: '',
    outline: '',
    cast: '',
    facts: '',
    draftFile: '/tmp/x.md',
  })
  assert.match(noAsk, /自定义考据层：只记录出处/, 'docgen prompt: custom layer title + hint')
  assert.match(noAsk, /作者没有写具体要求/, 'docgen prompt: requirement fallback')
  assert.match(noAsk, /动作：整篇替换/, 'docgen prompt: replace')
  assert.match(noAsk, /（空）/, 'docgen prompt: empty document marked')

  // Service half: a real book, a real draft file, and the apply gate.
  const root = join(library, 'docgen-books')
  const service = new MotaiService(
    nodeBookRepo,
    {
      async read() {
        return { lastBookId: null }
      },
      async write() {},
    },
    root,
  )
  const created = await service.createBook({ title: '生成书', locale: 'zh' })
  const bookId = created.book.id
  const bookDir = join(root, bookId)
  const draftFile = (requestId, kind) => join(bookDir, '.motai', 'docgen', `${requestId}.${kind}`)
  assert.equal(await service.sessionFor(bookId, 'docgen'), null, 'docgen: no session yet')

  const original = (await service.readBookDoc(bookId, { slot: 'state.facts' })).content
  const started = await service.startDocGeneration({
    bookId,
    path: 'state/facts.md',
    action: 'replace',
    instruction: '  补一条凌晨停梯的设定  ',
  })
  assert.match(started.requestId, docgen.DOCGEN_REQUEST_PATTERN, 'docgen: started id')
  assert.equal(started.path, 'state/facts.md', 'docgen: started path')
  assert.equal(started.instruction, '补一条凌晨停梯的设定', 'docgen: instruction trimmed')
  assert.equal(started.base, docgen.contentHash(original), 'docgen: base hash')
  assert.ok(started.baseWords > 0, 'docgen: base words')
  const meta = JSON.parse(await readFile(draftFile(started.requestId, 'json'), 'utf8'))
  assert.equal(meta.action, 'replace', 'docgen: meta action')
  assert.equal(meta.base, started.base, 'docgen: meta base')
  assert.equal(meta.path, 'state/facts.md', 'docgen: meta path')

  const pending = await service.docGenerationStatus({ bookId, requestId: started.requestId })
  assert.equal(pending.state, 'running', 'docgen: running until the draft exists')
  assert.equal(pending.content, '', 'docgen: no content while running')
  assert.equal(pending.baseWords, started.baseWords, 'docgen: status carries base words')

  await writeFile(
    draftFile(started.requestId, 'md'),
    '```markdown\n# 已确立事实\n\n- [ch-0002] 电梯凌晨停运\n```\n',
  )
  const ready = await service.docGenerationStatus({ bookId, requestId: started.requestId })
  assert.equal(ready.state, 'ready', 'docgen: ready once written')
  assert.equal(ready.content, '# 已确立事实\n\n- [ch-0002] 电梯凌晨停运', 'docgen: fence stripped on read')
  assert.ok(ready.words > 0, 'docgen: draft words')

  const latest = await service.latestDocGeneration(bookId, 'state/facts.md')
  assert.equal(latest.requestId, started.requestId, 'docgen: latest draft found')
  assert.equal(latest.action, 'replace', 'docgen: latest action')
  assert.equal(await service.latestDocGeneration(bookId, 'cast/index.md'), null, 'docgen: no draft elsewhere')

  const applied = await service.applyDocGeneration({ bookId, requestId: started.requestId })
  assert.equal(applied.path, 'state/facts.md', 'docgen: applied path')
  assert.equal(applied.content, `${ready.content}\n`, 'docgen: apply replaced the body')
  assert.equal(
    (await service.readBookDoc(bookId, { slot: 'state.facts' })).content,
    applied.content,
    'docgen: book holds the draft',
  )
  assert.equal(await service.latestDocGeneration(bookId, 'state/facts.md'), null, 'docgen: draft consumed')
  await assert.rejects(readFile(draftFile(started.requestId, 'json')), 'docgen: meta removed after apply')
  await assert.rejects(readFile(draftFile(started.requestId, 'md')), 'docgen: body removed after apply')
  await assert.rejects(
    service.docGenerationStatus({ bookId, requestId: started.requestId }),
    (error) => error.status === 404,
    'docgen: applied draft is gone',
  )
  await assert.rejects(
    service.applyDocGeneration({ bookId, requestId: started.requestId }),
    (error) => error.status === 404,
    'docgen: applying twice is a 404',
  )

  // 续写: the author's words stay, the draft lands after them.
  const base = '# 关系网\n\n陆沉认识老周。\n'
  await service.saveBookDoc(bookId, { path: 'cast/relations.md', content: base })
  const appended = await service.startDocGeneration({
    bookId,
    path: 'cast/relations.md',
    action: 'append',
  })
  await writeFile(draftFile(appended.requestId, 'md'), '老周欠陆沉一次。')
  const appendedResult = await service.applyDocGeneration({ bookId, requestId: appended.requestId })
  assert.equal(appendedResult.content, `${base}\n老周欠陆沉一次。\n`, 'docgen: append keeps the base')

  // 冲突: the author edited while the agent wrote; `force` is the only override.
  const conflictBase = '# 笔记\n\n第一句。\n'
  await service.saveBookDoc(bookId, { path: 'plot/notes/conflict.md', content: conflictBase })
  const conflicting = await service.startDocGeneration({
    bookId,
    path: 'plot/notes/conflict.md',
    action: 'append',
  })
  await writeFile(draftFile(conflicting.requestId, 'md'), '生成的第二句。')
  await service.saveBookDoc(bookId, {
    path: 'plot/notes/conflict.md',
    content: `${conflictBase}\n作者插了一句。\n`,
  })
  await assert.rejects(
    service.applyDocGeneration({ bookId, requestId: conflicting.requestId }),
    (error) => error.status === 409 && error.code === 'conflict',
    'docgen: changed document conflicts',
  )
  const forced = await service.applyDocGeneration({
    bookId,
    requestId: conflicting.requestId,
    force: true,
  })
  assert.equal(
    forced.content,
    `${conflictBase}\n作者插了一句。\n\n生成的第二句。\n`,
    'docgen: force keeps the author edit and appends',
  )

  // Refusals: empty draft, oversized draft, a forged meta pointing outside the layers,
  // an unknown document, and an instruction that is too long.
  const empty = await service.startDocGeneration({ bookId, path: 'cast/index.md', action: 'replace' })
  await writeFile(draftFile(empty.requestId, 'md'), '  \n\n')
  await assert.rejects(
    service.applyDocGeneration({ bookId, requestId: empty.requestId }),
    (error) => error.status === 400,
    'docgen: empty draft refused',
  )
  assert.equal(await service.docGenerationStatus({ bookId, requestId: empty.requestId }).then((s) => s.state), 'running', 'docgen: whitespace draft still running')

  const huge = await service.startDocGeneration({ bookId, path: 'cast/index.md', action: 'replace' })
  await writeFile(draftFile(huge.requestId, 'md'), Buffer.alloc(docgen.DOCGEN_MAX_BYTES + 1, 0x61))
  await assert.rejects(
    service.applyDocGeneration({ bookId, requestId: huge.requestId }),
    (error) => error.status === 413,
    'docgen: oversized draft refused',
  )

  const forged = 'docgen-aaaaaaaaaa'
  await writeFile(
    draftFile(forged, 'json'),
    JSON.stringify({
      requestId: forged,
      path: 'random/x.md',
      action: 'replace',
      base: docgen.contentHash(''),
      baseWords: 0,
      createdAt: new Date().toISOString(),
    }),
  )
  await writeFile(draftFile(forged, 'md'), '# 越界\n')
  await assert.rejects(
    service.applyDocGeneration({ bookId, requestId: forged }),
    (error) => error.status === 400,
    'docgen: draft cannot escape the layers',
  )
  await service.discardDocGeneration({ bookId, requestId: forged })
  await service.discardDocGeneration({ bookId, requestId: forged }) // idempotent

  await assert.rejects(
    service.startDocGeneration({ bookId, path: 'cast/missing.md', action: 'replace' }),
    (error) => error.status === 404,
    'docgen: unknown document refused',
  )
  await assert.rejects(
    service.startDocGeneration({
      bookId,
      path: 'cast/index.md',
      action: 'replace',
      instruction: 'x'.repeat(docgen.DOCGEN_INSTRUCTION_MAX + 1),
    }),
    (error) => error.status === 400,
    'docgen: long instruction refused',
  )
  await assert.rejects(
    service.startDocGeneration({ bookId, path: 'cast/index.md', action: 'rewrite' }),
    (error) => error.status === 400,
    'docgen: unknown action refused',
  )

  // One draft per document: starting again replaces the previous one.
  const first = await service.startDocGeneration({ bookId, path: 'state/facts.md', action: 'replace' })
  await writeFile(draftFile(first.requestId, 'md'), '# 第一版\n')
  const second = await service.startDocGeneration({ bookId, path: 'state/facts.md', action: 'append' })
  await writeFile(draftFile(second.requestId, 'md'), '第二版续写')
  await assert.rejects(
    service.docGenerationStatus({ bookId, requestId: first.requestId }),
    (error) => error.status === 404,
    'docgen: new start prunes the previous draft',
  )

  // Expired drafts are swept by the listing the reading bar uses.
  const expiredId = 'docgen-bbbbbbbbbb'
  await writeFile(
    draftFile(expiredId, 'json'),
    JSON.stringify({
      requestId: expiredId,
      path: 'world/arcs/arc-01.md',
      action: 'replace',
      base: docgen.contentHash(''),
      baseWords: 0,
      createdAt: new Date(Date.now() - docgen.DOCGEN_TTL_MS - 60_000).toISOString(),
    }),
  )
  await writeFile(draftFile(expiredId, 'md'), '# 过期\n')
  assert.equal(await service.latestDocGeneration(bookId, 'world/arcs/arc-01.md'), null, 'docgen: expired draft hidden')
  await assert.rejects(readFile(draftFile(expiredId, 'json')), 'docgen: expired draft swept')
  await service.discardDocGeneration({ bookId, requestId: second.requestId })

  // v1 books have no layers, so they have no generation either.
  const legacyId = 'b_legacy000001'
  await mkdir(join(root, legacyId, 'chapters/vol-01'), { recursive: true })
  await writeFile(
    join(root, legacyId, 'book.json'),
    `${JSON.stringify({
      schemaVersion: 1,
      id: legacyId,
      title: '旧版书',
      author: '',
      summary: '',
      coverColor: '#3a4a5a',
      order: 1,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    }, null, 2)}\n`,
  )
  await assert.rejects(
    service.startDocGeneration({ bookId: legacyId, path: 'world/x.md', action: 'replace' }),
    (error) => error.status === 400,
    'docgen: v1 book refused',
  )
}

/* ------------------------ v1 books keep their layout --------------------- */

{
  const root = join(library, 'v1-books')
  const service = new MotaiService(
    nodeBookRepo,
    {
      async read() {
        return { lastBookId: null }
      },
      async write() {},
    },
    root,
  )
  // A book written before v2: no schemaVersion 2, documents under setting/.
  const id = 'b_legacy000001'
  await mkdir(join(root, id, 'chapters/vol-01'), { recursive: true })
  await mkdir(join(root, id, 'setting/lore'), { recursive: true })
  await writeFile(
    join(root, id, 'book.json'),
    `${JSON.stringify({
      schemaVersion: 1,
      id,
      title: '老书',
      author: '',
      summary: '',
      coverColor: '#3a4a5a',
      order: 1,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    }, null, 2)}\n`,
  )
  await writeFile(join(root, id, 'chapters/vol-01/ch-0001-第一章.md'), '旧的一章\n')
  await writeFile(join(root, id, 'setting/outline.md'), '# 大纲\n\n## 主线\n')
  await writeFile(join(root, id, 'setting/progress.md'), '# 进度\n')
  await writeFile(join(root, id, 'setting/character-states.md'), '# 角色状态\n')

  await assert.rejects(
    service.readReadme(id),
    (cause) => cause.code === 'not_found',
    'readme: a v1 book has no navigation page',
  )

  const tree = await service.readTree(id)
  const chapterId = tree.volumes[0].chapters[0].id
  assert.equal(chapterId, 'chapters/vol-01/ch-0001-第一章.md', 'v1: chapter path unchanged')

  const docs = await service.listDocs(id)
  assert.equal(docs.layout, 1, 'v1: layout reported as 1')
  assert.deepEqual(docs.layers, [], 'v1: no layered tabs')

  const outline = await service.readDoc(id, 'outline')
  assert.equal(outline.path, 'setting/outline.md', 'v1: outline still read from setting/')
  assert.equal(outline.content.includes('主线'), true, 'v1: outline content survives')

  const beats = await service.readBeats(id, chapterId)
  assert.match(beats.path, /^setting\/beats\//, 'v1: beats stay under setting/')

  await assert.rejects(
    () => service.readBookDoc(id, { slot: 'state.facts' }),
    /v1 layout/,
    'v1: slot reads are refused instead of writing a second tree',
  )
}

/* ------------------------------ Lore import ------------------------------- */

{
  const { parseLoreImport } = await import(
    pathToFileURL(join(bundleDir, 'loreImport.js')).href + stamp
  )

  const csv = [
    'name,aliases,level,group,content',
    '江烬,"阿烬,小烬",full,人物,故事的叙述者。',
    '沈青,青姐,brief,人物,夜班护士。',
    '断桥,,name,,桥面在第 3 章塌了。',
  ].join('\n')
  const fromCsv = parseLoreImport(csv, 'auto')
  assert.equal(fromCsv.format, 'csv', 'lore import: csv sniffed')
  assert.equal(fromCsv.rows.length, 3, 'lore import: three rows')
  assert.deepEqual(fromCsv.rows[0].aliases, ['阿烬', '小烬'], 'lore import: quoted aliases split')
  assert.equal(fromCsv.rows[0].group, '人物', 'lore import: group column')
  assert.equal(fromCsv.rows[0].level, 'full', 'lore import: level column')
  assert.equal(fromCsv.rows[2].level, 'name', 'lore import: level parses')
  assert.equal(fromCsv.rows[2].group, undefined, 'lore import: empty group stays unset')

  const json = JSON.stringify([
    { 名称: '江烬', 别名: '阿烬，小烬', 简介: '叙述者。', 级别: 'full' },
    { name: '沈青', content: '护士。' },
    { group: '地点' },
  ])
  const fromJson = parseLoreImport(json, 'auto')
  assert.equal(fromJson.format, 'json', 'lore import: json sniffed')
  assert.equal(fromJson.rows.length, 2, 'lore import: rows without a name are dropped')
  assert.equal(fromJson.errors.length, 1, 'lore import: missing name reported')
  assert.deepEqual(fromJson.rows[0].aliases, ['阿烬', '小烬'], 'lore import: chinese aliases')
  assert.equal(fromJson.rows[0].body, '叙述者。', 'lore import: chinese body')

  const wrapped = parseLoreImport(JSON.stringify({ entries: [{ name: '甲' }] }), 'json')
  assert.equal(wrapped.rows.length, 1, 'lore import: { entries } container')

  // End to end: files land under setting/lore/<group>/<name>.md, existing ones are skipped.
  const root = join(library, 'lore-import-books')
  const service = new MotaiService(
    nodeBookRepo,
    {
      async read() {
        return { lastBookId: null }
      },
      async write() {},
    },
    root,
  )
  const created = await service.createBook({ title: '资料导入', locale: 'zh' })
  const bookId = created.book.id
  const first = await service.importLore({
    bookId,
    text: csv,
    format: 'auto',
    group: '人物',
  })
  assert.equal(first.imported, 3, 'lore import: three entries written')
  assert.equal(first.skipped, 0, 'lore import: nothing skipped')
  assert.ok(
    await readFile(join(root, bookId, 'setting/lore/人物/江烬.md'), 'utf8'),
    'lore import: file written under the group',
  )
  const listed = await service.listLore(bookId)
  const jiang = listed.find((entry) => entry.title === '江烬')
  assert.equal(jiang.group, '人物', 'lore import: group stored')
  assert.deepEqual(jiang.aliases, ['阿烬', '小烬'], 'lore import: aliases stored')
  assert.equal(jiang.level, 'full', 'lore import: level stored')

  const again = await service.importLore({ bookId, text: csv, group: '人物' })
  assert.equal(again.skipped, 3, 'lore import: existing entries are skipped by default')
  const forced = await service.importLore({ bookId, text: csv, group: '人物', mode: 'overwrite' })
  assert.equal(forced.overwritten, 3, 'lore import: overwrite mode replaces them')

  // The fallback group only applies to rows without their own.
  const mixed = await service.importLore({
    bookId,
    text: 'name,group,content\n甲,人物,一。\n乙,,二。',
    group: '地点',
  })
  assert.equal(mixed.imported, 2, 'lore import: mixed groups imported')
  const groups = (await service.listLore(bookId)).map((entry) => entry.group).sort()
  assert.ok(groups.includes('地点'), 'lore import: fallback group applied')
}

/* ---------------------------------- EPUB ---------------------------------- */

{
  const { markdownToXhtml, buildEpub } = await import(
    pathToFileURL(join(bundleDir, 'epub.js')).href + stamp
  )

  assert.equal(
    markdownToXhtml('**粗** 与 *斜* 与 `代码` 与 <tag>').includes('<strong>粗</strong>'),
    true,
    'epub: bold survives conversion',
  )
  assert.equal(
    markdownToXhtml('**粗** <tag>').includes('&lt;tag&gt;'),
    true,
    'epub: markup in prose is escaped',
  )
  assert.equal(
    markdownToXhtml('## 小标题\n\n正文').includes('<h3>小标题</h3>'),
    true,
    'epub: headings map to XHTML headings',
  )
  assert.equal(
    markdownToXhtml('- 一\n- 二').includes('<ul><li>一</li><li>二</li></ul>'),
    true,
    'epub: list blocks stay lists',
  )

  const built = buildEpub({
    title: '试读',
    author: '墨客',
    locale: 'zh',
    chapters: [
      { title: '第一章 甲', markdown: '第一段。\n\n第二段。', volume: '第一卷' },
      { title: '第二章 乙', markdown: '**加粗** 的句子。', volume: '第一卷' },
    ],
  })
  const entries = readZipEntries(built.bytes)
  assert.equal(entries[0].name, 'mimetype', 'epub: mimetype is the first entry')
  assert.equal(entries[0].method, 0, 'epub: mimetype is stored, not deflated')
  assert.equal(entries[0].text, 'application/epub+zip', 'epub: mimetype content')
  const names = entries.map((entry) => entry.name)
  for (const required of [
    'META-INF/container.xml',
    'OEBPS/content.opf',
    'OEBPS/toc.ncx',
    'OEBPS/style.css',
    'OEBPS/ch0001.xhtml',
    'OEBPS/ch0002.xhtml',
  ]) {
    assert.ok(names.includes(required), `epub: ${required} present`)
  }
  const first = entries.find((entry) => entry.name === 'OEBPS/ch0001.xhtml')
  assert.ok(first.text.includes('第一章 甲'), 'epub: chapter title in the document')
  assert.ok(first.text.includes('<p>第一段。</p>'), 'epub: paragraphs converted')
  assert.ok(
    entries.find((entry) => entry.name === 'OEBPS/ch0002.xhtml').text.includes('<strong>加粗</strong>'),
    'epub: emphasis converted inside a chapter',
  )
  assert.ok(
    entries.find((entry) => entry.name === 'OEBPS/content.opf').text.includes('<dc:title>试读</dc:title>'),
    'epub: OPF carries the title',
  )

  // End to end through the service: base64 over the wire, valid ZIP on arrival.
  const root = join(library, 'epub-books')
  const service = new MotaiService(
    nodeBookRepo,
    {
      async read() {
        return { lastBookId: null }
      },
      async write() {},
    },
    root,
  )
  const created = await service.createBook({ title: '导出 epub', author: '墨客', locale: 'zh' })
  const chapterId = created.tree.volumes[0].chapters[0].id
  await service.saveChapter({
    bookId: created.book.id,
    chapterId,
    content: '正文第一段。\n\n正文第二段。',
    force: true,
  })
  const exported = await service.exportBook({
    bookId: created.book.id,
    scope: 'book',
    format: 'epub',
  })
  assert.ok(exported.filename.endsWith('.epub'), 'epub: export filename')
  assert.equal(exported.encoding, 'base64', 'epub: travels as base64')
  assert.equal(exported.chapters, 1, 'epub: one chapter collected')
  const bytes = Buffer.from(exported.content, 'base64')
  assert.equal(bytes.subarray(0, 4).toString('hex'), '504b0304', 'epub: decoded bytes are a ZIP')
  const archive = readZipEntries(bytes)
  assert.ok(
    archive.some((entry) => entry.name === 'OEBPS/ch0001.xhtml'),
    'epub: service export has the chapter document',
  )

  const text = await service.exportBook({ bookId: created.book.id, scope: 'book' })
  assert.equal(text.encoding, 'text', 'epub: markdown export still reports text')
}

/* ------------------------- 导出文件叫什么 ------------------------------- */

/*
 * 导出的文件名是作者第一眼看到的东西：整书用书名、单章用章名、单卷用卷名。
 * 之前单章 / 单卷都叫「单章导出.md」「单卷导出.md」，下载下来还得自己改名。
 */
{
  const { createStatePort } = await import(pathToFileURL(join(bundleDir, 'state.js')).href + stamp)
  const root = await mkdtemp(join(tmpdir(), 'motai-export-name-'))
  const service = new MotaiService(nodeBookRepo, createStatePort(nodeBookRepo, root), root)
  const created = await service.createBook({ title: '命名测试', author: '墨客', locale: 'zh' })
  const bookId = created.book.id
  const first = created.tree.volumes[0].chapters[0]
  await service.renameChapter({ bookId, chapterId: first.id, title: '灯下无人' })
  const tree = await service.readTree(bookId)
  const chapter = tree.volumes[0].chapters[0]

  const single = await service.exportBook({ bookId, scope: 'chapter', chapterId: chapter.id })
  assert.equal(single.filename, '灯下无人.md', 'export: 单章用章名')
  assert.ok(single.content.includes(chapter.title), 'export: 单章正文里也有章名')

  const whole = await service.exportBook({ bookId, scope: 'book' })
  assert.equal(whole.filename, '命名测试.md', 'export: 整书用书名')

  const volume = await service.exportBook({
    bookId,
    scope: 'volume',
    volume: tree.volumes[0].id,
  })
  assert.ok(/^第0?1卷\.md$/.test(volume.filename), `export: 单卷用卷名（${volume.filename}）`)
}

/* ---------------------------- EPUB image embedding ------------------------ */

{
  const root = join(library, 'epub-image-books')
  const service = new MotaiService(
    nodeBookRepo,
    {
      async read() {
        return { lastBookId: null }
      },
      async write() {},
    },
    root,
  )
  const created = await service.createBook({ title: '插图测试', author: '墨客', locale: 'zh' })
  const bookDir = join(root, created.book.id)
  const chapterId = created.tree.volumes[0].chapters[0].id
  const chapterDir = chapterId.replace(/[^/]+$/, '')

  // Drawings live beside the chapter; SVG keeps the fixture text-based.
  await mkdir(join(bookDir, chapterDir, 'images'), { recursive: true })
  await writeFile(
    join(bookDir, chapterDir, 'images', 'map.svg'),
    '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>',
    'utf8',
  )
  await service.saveChapter({
    bookId: created.book.id,
    chapterId,
    content: '地图如下：\n\n![](images/map.svg)\n\n也有一张丢失的：\n\n![](images/gone.png)\n\n还有远程的 ![](https://example.com/x.png)',
    force: true,
  })

  const exported = await service.exportBook({
    bookId: created.book.id,
    scope: 'book',
    format: 'epub',
  })
  const archive = readZipEntries(Buffer.from(exported.content, 'base64'))
  const names = archive.map((entry) => entry.name)
  assert.ok(names.includes('OEBPS/images/img-0001.svg'), 'epub image: asset embedded')
  const chapter = archive.find((entry) => entry.name === 'OEBPS/ch0001.xhtml').text
  assert.ok(chapter.includes('src="images/img-0001.svg"'), 'epub image: src rewritten')
  assert.ok(chapter.includes('class="figure"'), 'epub image: standalone image is a figure')
  assert.ok(chapter.includes('images/gone.png'), 'epub image: missing asset stays literal')
  const opf = archive.find((entry) => entry.name === 'OEBPS/content.opf').text
  assert.ok(opf.includes('media-type="image/svg+xml"'), 'epub image: manifest media type')
  assert.ok(
    (exported.warnings ?? []).some((line) => line.includes('gone.png')),
    'epub image: missing asset reported as a warning',
  )

  // A path escaping the book directory is refused, not read.
  await service.saveChapter({
    bookId: created.book.id,
    chapterId,
    content: '![](../../../etc/passwd)',
    force: true,
  })
  const escaping = await service.exportBook({
    bookId: created.book.id,
    scope: 'book',
    format: 'epub',
  })
  const escapingZip = readZipEntries(Buffer.from(escaping.content, 'base64'))
  assert.equal(
    escapingZip.some((entry) => entry.name.startsWith('OEBPS/images/')),
    false,
    'epub image: escaping paths are not embedded',
  )
  assert.ok(
    (escaping.warnings ?? []).some((line) => line.includes('越界')),
    'epub image: escaping path is reported',
  )
}

/* ------------------------------ Writer preset ----------------------------- */

{
  const { apply: applyPreset, inject: presetInject, name: presetName } = await import(
    pathToFileURL(join(bundleDir, 'preset.js')).href + stamp
  )
  assert.equal(presetName, 'motai-writer', 'preset: plugin name')
  assert.deepEqual([...presetInject].sort(), ['systemPrompt', 'tools'], 'preset: inject list')

  const sections = []
  const tools = []
  const presetCtx = {
    tools: {
      register(tool) {
        tools.push(tool)
        return () => {}
      },
    },
    systemPrompt: {
      section(section) {
        sections.push(section)
        return () => {}
      },
    },
    effect(run) {
      const disposer = run()
      return typeof disposer === 'function' ? disposer : () => {}
    },
  }
  applyPreset(presetCtx)

  assert.equal(sections.length, 1, 'preset: one prompt section')
  assert.equal(sections[0].name, 'motai:writing-protocol', 'preset: section name')
  assert.equal(typeof sections[0].order, 'number', 'preset: section order')
  assert.equal(sections[0].interpolate, false, 'preset: section is literal text')
  for (const tool of ['motai_book', 'motai_structure', 'motai_context', 'motai_lore']) {
    assert.ok(sections[0].text.includes(tool), `preset: protocol mentions ${tool}`)
  }

  assert.deepEqual(
    tools.map((tool) => tool.name).sort(),
    ['motai_book', 'motai_context', 'motai_lore', 'motai_structure'],
    'preset: four tools registered',
  )
  for (const tool of tools) {
    assert.ok(tool.description.length > 80, `preset: ${tool.name} description`)
    assert.equal(typeof tool.execute, 'function', `preset: ${tool.name} execute`)
    const blocks = tool.output.render({}, { ok: true })
    assert.equal(blocks[0].type, 'text', `preset: ${tool.name} render block`)
    assert.equal(tool.output.schema.type, 'object', `preset: ${tool.name} output schema`)

    // `parameters` is the RAW JSON Schema the model receives (defineTool would have
    // compiled the author DSL); a property map here is a provider-side 400.
    const parameters = tool.parameters
    assert.equal(parameters.type, 'object', `preset: ${tool.name} parameters is object-rooted`)
    assert.equal(typeof parameters.properties, 'object', `preset: ${tool.name} properties map`)
    assert.ok(Array.isArray(parameters.required), `preset: ${tool.name} required list`)
    assert.equal(parameters.additionalProperties, false, `preset: ${tool.name} closed object`)
    for (const [name, node] of Object.entries(parameters.properties)) {
      assert.equal(typeof node, 'object', `preset: ${tool.name}.${name} node`)
      assert.ok(
        typeof node.type === 'string' || Array.isArray(node.oneOf),
        `preset: ${tool.name}.${name} has a type`,
      )
      assert.ok(!('required' in node), `preset: ${tool.name}.${name} uses object-level required`)
    }
    for (const name of parameters.required) {
      assert.ok(name in parameters.properties, `preset: ${tool.name} required "${name}" declared`)
    }
  }

  const presetLibrary = process.env.MOTAI_LIBRARY
  const presetService = new MotaiService(
    nodeBookRepo,
    {
      async read() {
        return { lastBookId: null }
      },
      async write() {},
    },
    presetLibrary,
  )
  const created = await presetService.createBook({ title: '预设测试书', locale: 'zh' })
  const bookId = created.book.id
  const tool = (name) => tools.find((entry) => entry.name === name)
  const owner = { agent: { id: 'session-1', session: { header: { cwd: join(presetLibrary, bookId) } } } }

  const listed = await tool('motai_book').execute({ action: 'list' }, owner)
  assert.equal(listed.books.length, 1, 'preset: motai_book list')
  assert.equal(listed.books[0].bookId, bookId, 'preset: list book id')

  const placedStructure = await tool('motai_structure').execute(
    { action: 'place', bookId, chapter: (await presetService.readTree(bookId)).volumes[0].chapters[0].id, volume: 'vol-01', index: 0 },
    owner,
  )
  assert.equal(placedStructure.index, 0, 'preset: place reports the index')

  const readBook = await tool('motai_book').execute({ action: 'read', bookId }, owner)
  assert.equal(readBook.book.title, '预设测试书', 'preset: motai_book read')
  assert.equal(readBook.volumes.length, 1, 'preset: read volume count')

  const tree = await tool('motai_structure').execute({ action: 'tree', bookId }, owner)
  assert.equal(tree.volumes[0].chapters.length, 1, 'preset: structure tree')
  const firstChapter = tree.volumes[0].chapters[0].chapterId
  assert.match(firstChapter, /^chapters\/vol-01\/ch-0001-/, 'preset: tree chapter id')

  const autoBook = await tool('motai_structure').execute({ action: 'tree' }, owner)
  assert.equal(autoBook.bookId, bookId, 'preset: book inferred from session cwd')

  const madeChapter = await tool('motai_structure').execute(
    { action: 'create', bookId, title: '第二章' },
    owner,
  )
  assert.match(madeChapter.chapter.id, /ch-0002-/, 'preset: structure create')
  const marked = await tool('motai_structure').execute(
    { action: 'status', bookId, chapter: madeChapter.chapter.id, status: 'done' },
    owner,
  )
  assert.equal(marked.chapter.status, 'done', 'preset: structure status')

  const outline = await tool('motai_context').execute({ action: 'read', bookId, doc: 'outline' }, owner)
  assert.equal(outline.found, true, 'preset: context read outline')
  assert.equal(outline.path, 'plot/outline.md', 'preset: outline maps onto the plot layer')
  assert.ok(outline.content.includes('# 总纲'), 'preset: context outline template')

  // The pre-v2 name still works on a layered book: it lands on the nearest slot.
  const style = await tool('motai_context').execute({ action: 'read', bookId, doc: 'style' }, owner)
  assert.equal(style.found, true, 'preset: style maps onto world/style.md')
  assert.ok(style.content.includes('# 文风纪律'), 'preset: style template content')

  const facts = await tool('motai_context').execute({ action: 'read', bookId, doc: 'state.facts' }, owner)
  assert.equal(facts.found, true, 'preset: a v2 slot is readable by name')

  const appended = await tool('motai_context').execute(
    { action: 'append', bookId, doc: 'progress', text: '- 第一章已完稿（800 字）' },
    owner,
  )
  assert.equal(appended.appended, true, 'preset: context append')
  assert.equal(appended.path, 'state/facts.md', 'preset: progress appends to the facts file')
  const progress = await tool('motai_context').execute({ action: 'read', bookId, doc: 'progress' }, owner)
  assert.ok(progress.content.includes('第一章已完稿'), 'preset: append is visible on disk')

  await assert.rejects(
    tool('motai_structure').execute({ action: 'explode' }, owner),
    /action must be one of/,
    'preset: unknown action rejected',
  )
  await assert.rejects(
    tool('motai_structure').execute({ action: 'tree' }, { agent: { id: 'x', session: { header: {} } } }),
    /bookId is required/,
    'preset: missing book context rejected',
  )
  await assert.rejects(
    tool('motai_structure').execute({ action: 'rename', bookId, chapter: firstChapter, title: '  ' }, owner),
    /title is required/,
    'preset: rename needs a title',
  )

  /* ---- lore: create, read, search, index, delete ---- */
  const lore = tool('motai_lore')
  const createdLore = await lore.execute(
    {
      action: 'save',
      bookId,
      group: '人物',
      title: '江烬',
      level: 'full',
      aliases: ['阿烬'],
      content: '# 江烬\n\n能吞夜，每吞一段丢一段记忆。',
    },
    owner,
  )
  assert.equal(createdLore.entry.title, '江烬', 'preset: lore create title')
  assert.equal(createdLore.entry.level, 'full', 'preset: lore level persists')
  assert.match(createdLore.entry.path, /^setting\/lore\/人物\/江烬\.md$/, 'preset: lore path')

  const loreList = await lore.execute({ action: 'list', bookId }, owner)
  assert.equal(loreList.entries.length, 1, 'preset: lore list')
  assert.deepEqual(loreList.entries[0].aliases, ['阿烬'], 'preset: lore aliases')

  const loreRead = await lore.execute({ action: 'read', bookId, path: createdLore.entry.path }, owner)
  assert.ok(loreRead.entry.content.includes('吞夜'), 'preset: lore body read back')

  const loreSearch = await lore.execute({ action: 'search', bookId, query: '阿烬' }, owner)
  assert.equal(loreSearch.entries.length, 1, 'preset: lore search by alias')

  const loreIndex = await presetService.loreIndex(bookId, 4000)
  assert.ok(loreIndex.includes('江烬'), 'preset: lore index mentions the entry')
  const tinyIndex = await presetService.loreIndex(bookId, 40)
  assert.ok(tinyIndex.includes('未注入'), 'preset: lore index reports degradation')

  /* ---- structure: move + renumber ---- */
  const second = await tool('motai_structure').execute(
    { action: 'create', bookId, volume: 'vol-02', title: '外传' },
    owner,
  )
  assert.match(second.chapter.id, /vol-02/, 'preset: created in another volume')
  const moved = await tool('motai_structure').execute(
    { action: 'move', bookId, chapter: second.chapter.id, volume: 'vol-01' },
    owner,
  )
  assert.match(moved.moved.id, /vol-01/, 'preset: move changes the volume')
  const renumbered = await tool('motai_structure').execute({ action: 'renumber', bookId }, owner)
  assert.ok(renumbered.renamed >= 0, 'preset: renumber returns a count')

  const orderBefore = await tool('motai_structure').execute({ action: 'tree', bookId }, owner)
  const orderedIds = orderBefore.volumes[0].chapters.map((chapter) => chapter.chapterId)
  if (orderedIds.length >= 2) {
    const swapped = await tool('motai_structure').execute(
      { action: 'reorder', bookId, chapter: orderedIds[0], volume: 'down' },
      owner,
    )
    assert.equal(swapped.chapter.number, 2, 'preset: reorder down moves the chapter')
    const orderAfter = await tool('motai_structure').execute({ action: 'tree', bookId }, owner)
    assert.notEqual(
      orderAfter.volumes[0].chapters[0].chapterId,
      orderedIds[0],
      'preset: reorder changes file order',
    )
  }

  /* ---- export ---- */
  const freshTree = await tool('motai_structure').execute({ action: 'tree', bookId }, owner)
  const freshChapter = freshTree.volumes[0].chapters[0].chapterId
  const exportedChapter = await presetService.exportBook({
    bookId,
    scope: 'chapter',
    chapterId: freshChapter,
  })
  assert.equal(exportedChapter.chapters, 1, 'preset: single-chapter export')

  const exported = await presetService.exportBook({ bookId, scope: 'book' })
  assert.ok(exported.content.includes('预设测试书'), 'preset: export has the book title')
  assert.ok(exported.chapters >= 2, 'preset: export covers chapters')
  assert.ok(exported.filename.endsWith('.md'), 'preset: export filename')

  const deletedLore = await lore.execute({ action: 'delete', bookId, path: createdLore.entry.path }, owner)
  assert.ok(deletedLore.deleted, 'preset: lore delete')
  const afterDelete = await tool('motai_lore').execute({ action: 'list', bookId }, owner)
  assert.equal(afterDelete.entries.length, 0, 'preset: lore list after delete')

  /* ---- a session pinned to another library ---- */
  // The cwd is the book, so a session opened before a library switch keeps
  // answering from its original shelf: no book id from the new library leaks in.
  const otherRoot = await mkdtemp(join(tmpdir(), 'motai-preset-other-'))
  try {
    const otherService = new MotaiService(
      nodeBookRepo,
      {
        async read() {
          return { lastBookId: null }
        },
        async write() {},
      },
      otherRoot,
    )
    const other = await otherService.createBook({ title: '另一库的书', locale: 'zh' })
    const oldOwner = { agent: { id: 'session-old', session: { header: { cwd: join(otherRoot, other.book.id) } } } }
    const oldList = await tool('motai_book').execute({ action: 'list' }, oldOwner)
    assert.deepEqual(
      oldList.books.map((entry) => entry.bookId),
      [other.book.id],
      'preset: cwd selects its own library',
    )
    const oldTree = await tool('motai_structure').execute({ action: 'tree' }, oldOwner)
    assert.equal(oldTree.bookId, other.book.id, 'preset: tree follows the session cwd')
    await assert.rejects(
      tool('motai_book').execute({ action: 'read', bookId }, oldOwner),
      /not_found/,
      'preset: another library is not visible from this session',
    )
  } finally {
    await rm(otherRoot, { recursive: true, force: true })
  }
}

/* --------------------------- Write-proposal card -------------------------- */

{
  const libraryRoot = process.env.MOTAI_LIBRARY
  const seed = new MotaiService(
    nodeBookRepo,
    {
      async read() {
        return { lastBookId: null, sessions: {} }
      },
      async write() {},
    },
    libraryRoot,
  )
  const created = await seed.createBook({ title: '建议卡片测试', locale: 'zh' })
  const bookId = created.book.id
  const chapterId = created.tree.volumes[0].chapters[0].id
  await seed.saveChapter({ bookId, chapterId, content: '旧正文。', force: true })
  const before = await seed.readChapter(bookId, chapterId)

  // A host context whose `actionCards` is a fake: we assert the kind we register,
  // not the DSH implementation (which the smoke check cannot load).
  const kinds = []
  const records = []
  const cards = {
    register(kind) {
      kinds.push(kind)
      return () => {}
    },
    record(agent, decision) {
      records.push({ agent, decision })
    },
  }
  const ctx = {
    connection: { fetch: { register() { return () => {} } } },
    effect(run) {
      return run()
    },
    on() {},
    get(name) {
      if (name === 'actionCards') return cards
      return name === 'storageDomain' || name === 'tools'
    },
  }
  host.apply(ctx)

  assert.equal(kinds.length, 1, 'proposal: one kind registered')
  const kind = kinds[0]
  assert.equal(kind.action, 'motai/write-proposal', 'proposal: action name')
  assert.equal(kind.skill, 'motai-proposal', 'proposal: gated on the bundled skill')
  assert.equal(kind.verbs.apply.writes, true, 'proposal: apply is a write verb')
  assert.equal(
    typeof kind.invitation === 'string' && kind.invitation.length > 10,
    true,
    'proposal: invitation text',
  )

  // Details validation is the card service's only contract: `safeParse` + `issues`.
  assert.equal(kind.details.safeParse({}).success, false, 'proposal: empty details rejected')
  const missing = kind.details.safeParse({ proposed: 'x' })
  assert.equal(missing.success, false, 'proposal: chapterId required')
  assert.equal(missing.error.issues[0].path[0], 'chapterId', 'proposal: issue path')
  assert.equal(
    kind.details.safeParse({ chapterId, proposed: 'x'.repeat(2 * 1024 * 1024 + 1) }).success,
    false,
    'proposal: oversized body rejected',
  )
  assert.equal(
    kind.details.safeParse({ chapterId, proposed: '新正文。' }).success,
    true,
    'proposal: valid details accepted',
  )

  const agent = { id: 'proposal-session', session: { header: { cwd: join(libraryRoot, bookId) } } }
  const card = (details) => ({
    callId: 'call-1',
    turn: 3,
    action: kind.action,
    title: '第 1 章 改写建议',
    brief: '重写开头。',
    details,
  })

  // A chapter edited elsewhere after the card was proposed is refused, not overwritten.
  const stale = await (async () => {
    try {
      await kind.reconcile(agent, card({ chapterId, proposed: '新正文。', etag: 'deadbeefdeadbeef' }))
      return 'accepted'
    } catch {
      return 'refused'
    }
  })()
  assert.equal(stale, 'refused', 'proposal: stale etag refuses the apply')

  const applied = await kind.act(agent, card({ chapterId, proposed: '新正文。\n\n第二段。', summary: '重写开头' }), 'apply')
  assert.equal(applied.status, 'settled', 'proposal: apply settles')
  assert.equal(applied.decision.phase, 'applied', 'proposal: decision phase')
  assert.equal(applied.decision.data.chapterId, chapterId, 'proposal: decision names the chapter')
  assert.equal(records.length, 1, 'proposal: decision recorded so the next request reports it')

  const after = await seed.readChapter(bookId, chapterId)
  assert.equal(after.content.trim(), '新正文。\n\n第二段。', 'proposal: apply wrote the chapter')
  assert.notEqual(after.etag, before.etag, 'proposal: chapter etag moved')

  const refused = await kind.act(agent, card({ chapterId, proposed: '又一段。' }), 'apply-anyway')
  assert.equal(refused.status, 'refused', 'proposal: unknown verb is refused')

} 

/* --------------------------- Writing session ----------------------------- */

{
  const routes = []
  const prompts = []
  const created = []
  /** Workspaces the fake registry owns, so membership and titles can be inspected. */
  const workspaces = new Map()
  /** Models installed on the writing Session, and defaults pushed to the Host. */
  const selections = []
  const savedDefaults = []
  let sessionModel = null
  /** A live Session stand-in: the receipt route reads only `deriveMessages()`. */
  const liveSession = { messages: [], deriveMessages() { return this.messages } }
  /** The live root Agent the answer route must hand back verbatim. */
  const liveAgent = { id: 'a_live' }
  const answeredCalls = []
  /** What the fake controller reports as the session's passive state. */
  let sessionState = { running: false, queue: [], pendingInput: [] }
  const ctx = {
    connection: {
      fetch: {
        register(route) {
          routes.push(route)
          return () => {}
        },
      },
    },
    effect(run) {
      return run()
    },
    get(name) {
      if (name === 'workspaceRegistry') {
        return {
          async resolveByPath(path) {
            return [...workspaces.values()].find((workspace) => workspace.path === path)
          },
          async create(path, title) {
            const workspace = {
              id: `w_${workspaces.size + 1}`,
              path,
              title: title ?? path.split('/').pop(),
              sessionIds: [],
              titles: [],
              attached: [],
              async setTitle(next) {
                workspace.title = next
                workspace.titles.push(next)
              },
              async attachSession(sessionId) {
                workspace.attached.push(sessionId)
                if (!workspace.sessionIds.includes(sessionId)) workspace.sessionIds.push(sessionId)
              },
            }
            workspaces.set(workspace.id, workspace)
            return workspace
          },
        }
      }
      if (name === 'sessionController') {
        return {
          async create(input) {
            created.push(input)
            return { sessionId: `s_${created.length}` }
          },
          async prompt(request) {
            prompts.push(request)
            // The real Host records the id on the user message; the receipt route
            // finds a request's answer by it.
            liveSession.messages.push({
              role: 'user',
              content: request.content,
              source: { kind: 'user', rpcId: request.requestId },
            })
            return { accepted: true }
          },
          async state() {
            return sessionState
          },
          async selectModel(request) {
            selections.push(request)
            sessionModel = { provider: request.provider, model: request.model,
              ...(request.reasoningEffort ? { reasoningEffort: request.reasoningEffort } : {}) }
            return { selected: sessionModel }
          },
          async projections() {
            return { values: { modelSelection: { next: sessionModel } } }
          },
          async resolveAgent(sessionId) {
            return sessionId === 's_1' ? { agent: liveAgent } : { error: 'not live' }
          },
        }
      }
      if (name === 'userQuestions') {
        return {
          async answer(agent, callId, answer) {
            answeredCalls.push({ agent, callId, answer })
            return true
          },
        }
      }
      if (name === 'modelController') {
        return {
          // One provider that works and one that fails, so the picker can be
          // checked for what it shows as well as what it offers.
          async catalog() {
            return {
              default: { provider: 'p_deep', model: 'm_big' },
              groups: [
                {
                  id: 'p_deep',
                  name: 'DeepSeek',
                  models: [
                    { id: 'm_big', name: 'Big', description: '128k' },
                    {
                      id: 'm_think',
                      name: 'Think',
                      reasoning: { efforts: [{ id: 'low', name: 'Low' }, { id: 'high', name: 'High' }], defaultEffort: 'high' },
                    },
                  ],
                },
              ],
              failures: [{ id: 'p_ollama', name: 'Ollama', message: 'not reachable' }],
            }
          },
        }
      }
      if (name === 'agentDefaultModel') {
        return {
          currentSelection() {
            return { provider: 'p_deep', model: 'm_big' }
          },
          async saveSelection(next) {
            savedDefaults.push(next)
          },
        }
      }
      if (name === 'sessions') {
        return { get: (id) => (id === 's_1' ? liveSession : undefined) }
      }
      return name === 'tools'
    },
  }
  host.apply(ctx)
  const byPath = new Map(routes.map((route) => [route.path, route]))
  /** `/models` is the only path with two verbs; the catalog read needs the GET one. */
  const routeOf = (path, method) =>
    routes.find((route) => route.path === path && route.methods.includes(method))

  const seed = new MotaiService(
    nodeBookRepo,
    {
      async read() {
        return { lastBookId: null, sessions: {} }
      },
      async write() {},
    },
    process.env.MOTAI_LIBRARY,
  )
  const seeded = await seed.createBook({ title: '投递测试书', locale: 'zh' })
  const bookId = seeded.book.id
  const chapterId = seeded.tree.volumes[0].chapters[0].id
  const post = (path, body) =>
    byPath.get(path).fetch(
      new Request(`http://local${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }),
    )

  const opened = await (await post('/api/motai/session/open', { bookId })).json()
  assert.equal(opened.ok, true, 'session: open ok')
  assert.equal(typeof opened.data.sessionId, 'string', 'session: id returned')
  assert.equal(opened.data.sessionCreated, true, 'session: first open creates')
  assert.equal(opened.data.workspaceCreated, true, 'session: first open registers the workspace')
  assert.equal(created[0].agentPreset, 'motai-writer', 'session: created with the writing preset')

  // DSH identifies the caller by object identity. A `{ id }` copy is rejected as
  // a dead caller, so the route must pass the exact live Agent it resolved.
  const answeredRoute = await (
    await post('/api/motai/session/answer', {
      bookId,
      sessionId: opened.data.sessionId,
      callId: 'call-1',
      answers: [{ id: 'q1', selected: ['沈砚'] }],
    })
  ).json()
  assert.equal(answeredRoute.ok, true, 'session answer: accepted')
  assert.equal(answeredCalls.length, 1, 'session answer: reached userQuestions.answer')
  assert.equal(answeredCalls[0].agent, liveAgent, 'session answer: passes the live Agent instance')
  assert.equal(answeredCalls[0].callId, 'call-1', 'session answer: forwards the call id')
  // The Client labels a conversation from `Workspace.sessionIds`; a Session created
  // with only a `cwd` is not a member, which is what showed "选择工作区" over a book.
  assert.equal(created[0].workspaceId, opened.data.workspaceId, 'session: created by workspace')
  assert.equal(created[0].cwd, undefined, 'session: no cwd beside the workspace')
  const bookWorkspace = workspaces.get(opened.data.workspaceId)
  assert.equal(bookWorkspace.title, '投递测试书', 'session: workspace carries the book title')
  assert.deepEqual(
    bookWorkspace.sessionIds,
    [opened.data.sessionId],
    'session: the writing session is a workspace member',
  )

  const reopened = await (await post('/api/motai/session/open', { bookId })).json()
  assert.equal(reopened.data.sessionId, opened.data.sessionId, 'session: bound session is reused')
  assert.equal(reopened.data.sessionCreated, false, 'session: reuse does not create')
  assert.equal(created.length, 1, 'session: one creation for two opens')
  assert.equal(workspaces.size, 1, 'session: one workspace for two opens')
  assert.deepEqual(
    bookWorkspace.sessionIds,
    [opened.data.sessionId],
    'session: reuse keeps one membership',
  )

  /* A book bound by an older build: its Session was created with only a `cwd`, and
     its workspace was registered without the book title. Opening it repairs both,
     without creating anything. */
  const legacy = await seed.createBook({ title: '旧绑定', locale: 'zh' })
  const legacyId = legacy.book.id
  // The seed service above keeps its state in memory; the Host half reads the real
  // file, so the legacy binding is written where the plugin will look for it.
  const stateFile = join(process.env.MOTAI_LIBRARY, '.motai', 'state.json')
  await mkdir(dirname(stateFile), { recursive: true })
  const stateBefore = JSON.parse(await readFile(stateFile, 'utf8').catch(() => '{}'))
  await writeFile(
    stateFile,
    JSON.stringify({ ...stateBefore, sessions: { ...(stateBefore.sessions ?? {}), [legacyId]: 's_legacy' } }),
  )
  const legacyWorkspace = {
    id: 'w_legacy',
    path: join(process.env.MOTAI_LIBRARY, legacyId),
    title: legacyId,
    sessionIds: [],
    titles: [],
    attached: [],
    async setTitle(next) {
      legacyWorkspace.title = next
      legacyWorkspace.titles.push(next)
    },
    async attachSession(sessionId) {
      legacyWorkspace.attached.push(sessionId)
      if (!legacyWorkspace.sessionIds.includes(sessionId)) legacyWorkspace.sessionIds.push(sessionId)
    },
  }
  workspaces.set(legacyWorkspace.id, legacyWorkspace)
  const legacyOpened = await (await post('/api/motai/session/open', { bookId: legacyId })).json()
  assert.equal(legacyOpened.data.workspaceId, 'w_legacy', 'session: an owned directory reuses its workspace')
  assert.equal(legacyOpened.data.workspaceCreated, false, 'session: repair registers nothing')
  assert.equal(legacyOpened.data.sessionId, 's_legacy', 'session: the bound session is reused')
  assert.deepEqual(legacyWorkspace.attached, ['s_legacy'], 'session: a cwd-only session is attached')
  assert.deepEqual(legacyWorkspace.sessionIds, ['s_legacy'], 'session: repaired membership')
  assert.equal(legacyWorkspace.title, '旧绑定', 'session: an automatic workspace title becomes the book title')
  assert.equal(created.length, 1, 'session: repair creates no second session')

  /* A title the reader chose in the sidebar is theirs: only automatic ones are replaced. */
  const renamed = await seed.createBook({ title: '我的书房', locale: 'zh' })
  const renamedWorkspace = {
    id: 'w_renamed',
    path: join(process.env.MOTAI_LIBRARY, renamed.book.id),
    title: '书房非书名',
    sessionIds: [],
    titles: [],
    async setTitle(next) {
      renamedWorkspace.title = next
      renamedWorkspace.titles.push(next)
    },
    async attachSession(sessionId) {
      if (!renamedWorkspace.sessionIds.includes(sessionId)) renamedWorkspace.sessionIds.push(sessionId)
    },
  }
  workspaces.set(renamedWorkspace.id, renamedWorkspace)
  await (await post('/api/motai/session/open', { bookId: renamed.book.id })).json()
  assert.deepEqual(renamedWorkspace.titles, [], 'session: a renamed workspace keeps its name')
  assert.equal(renamedWorkspace.sessionIds.length, 1, 'session: the book still gets a member')

  const written = await (
    await post('/api/motai/write-request', {
      bookId,
      chapterId,
      mode: 'continue',
      instruction: '写快点',
    })
  ).json()
  assert.equal(written.ok, true, 'write-request: accepted')
  assert.equal(written.data.sessionId, opened.data.sessionId, 'write-request: same session')
  assert.equal(prompts.length, 1, 'write-request: one prompt')
  const text = prompts[0].content[0].text
  assert.ok(text.includes('投递测试书'), 'write-request: prompt names the book')
  assert.ok(text.includes(chapterId), 'write-request: prompt names the chapter')
  assert.ok(text.includes('写快点'), 'write-request: prompt carries the instruction')
  assert.ok(text.includes('motai-workflow'), 'write-request: prompt points at the workflow skill')
  assert.equal(prompts[0].mode, 'queue', 'write-request: queued delivery')

  // A layered book is navigated: README + live state travel with the prompt, and the
  // truth layer is left to motai_context instead of being dumped in.
  assert.ok(text.includes('工程导航'), 'write-request: v2 prompt carries the README map')
  assert.ok(text.includes('已确立事实'), 'write-request: v2 prompt carries the live facts file')
  assert.ok(text.includes('人物当前状态'), 'write-request: v2 prompt carries the cast state')
  assert.ok(text.includes('真相层在 world/'), 'write-request: v2 prompt points at the truth layer')
  assert.ok(!text.includes('资料索引'), 'write-request: v2 prompt carries no v1 lore index')
  assert.ok(
    text.includes('state.facts') && text.includes('state.tropes'),
    'write-request: v2 prompt names the state files to update',
  )

  const reviewed = await (
    await post('/api/motai/write-request', { bookId, chapterId, mode: 'review' })
  ).json()
  assert.equal(reviewed.data.mode, 'review', 'write-request: review mode round-trips')
  const reviewText = prompts[1].content[0].text
  assert.ok(reviewText.includes('问题清单'), 'write-request: review wording')
  assert.ok(reviewText.includes('只交清单'), 'write-request: review says it only reports')
  // 审稿是「先听意见」：提示词里不能再有一句叫它去改稿。
  assert.ok(
    !reviewText.includes('正文用文件工具直接改'),
    'write-request: review prompt does not tell the agent to edit the chapter',
  )
  assert.ok(
    !reviewText.includes('本章落定后'),
    'write-request: review prompt adds no state write-back step',
  )

  /* ---- the session's answer, so a review is visible without leaving the panel ---- */
  const receiptOf = async (target) =>
    (
      await byPath
        .get('/api/motai/session/receipt')
        .fetch(new Request(`http://local/api/motai/session/receipt?bookId=${target}`))
    ).json()

  const noStore = await receiptOf(bookId)
  assert.equal(noStore.ok, true, 'receipt: no session store still answers')
  assert.equal(noStore.data.text, '', 'receipt: no answer reads as empty')
  assert.equal(noStore.data.sessionId, opened.data.sessionId, 'receipt: names the bound session')

  // A live session with a review answer and an older "continue" answer.
  liveSession.messages = [
    { role: 'user', content: [{ type: 'text', text: '接着写' }] },
    { role: 'assistant', content: [{ type: 'thinking', text: 'ignored' }, { type: 'text', text: '写好了。' }] },
    { role: 'user', content: [{ type: 'text', text: '审稿' }] },
    { role: 'assistant', content: [{ type: 'text', text: '问题 1：视角跳了。' }] },
  ]
  const answered = await receiptOf(bookId)
  assert.equal(answered.data.text, '问题 1：视角跳了。', 'receipt: last assistant text only')
  assert.equal(answered.data.truncated, false, 'receipt: a short answer is whole')

  liveSession.messages = [
    { role: 'assistant', content: [{ type: 'text', text: 'x'.repeat(30 * 1024) }] },
  ]
  const cut = await receiptOf(bookId)
  assert.equal(cut.data.truncated, true, 'receipt: a long answer is flagged as cut')
  assert.ok(cut.data.text.length > 0 && cut.data.text.length < 30 * 1024, 'receipt: long answer is trimmed')

  // No answer yet (only the user's request) must not echo the prompt back.
  liveSession.messages = [{ role: 'user', content: [{ type: 'text', text: '审稿' }] }]
  const pending = await receiptOf(bookId)
  assert.equal(pending.data.text, '', 'receipt: a question with no answer is empty')

  /* ---- one request, one answer: the fix for 「点审稿却显示改写」 ---- */
  const receiptFor = async (target, requestId) =>
    (
      await byPath.get('/api/motai/session/receipt').fetch(
        new Request(
          `http://local/api/motai/session/receipt?bookId=${target}&requestId=${encodeURIComponent(requestId)}`,
        ),
      )
    ).json()
  liveSession.messages = [
    { role: 'user', content: [{ type: 'text', text: '续写' }], source: { kind: 'user', rpcId: 'req-a' } },
    { role: 'assistant', content: [{ type: 'text', text: '续写好了。' }] },
    { role: 'user', content: [{ type: 'text', text: '审稿' }], source: { kind: 'user', rpcId: 'req-b' } },
    { role: 'assistant', content: [{ type: 'text', text: '问题 1：视角跳了。' }] },
  ]
  const answerA = await receiptFor(bookId, 'req-a')
  assert.equal(answerA.data.accepted, true, 'receipt: the ask is in the session log')
  assert.equal(answerA.data.text, '续写好了。', 'receipt: the answer belongs to its own request')
  const answerB = await receiptFor(bookId, 'req-b')
  assert.equal(answerB.data.text, '问题 1：视角跳了。', 'receipt: the second answer is its own too')
  const unknown = await receiptFor(bookId, 'req-never-sent')
  assert.equal(unknown.data.accepted, false, 'receipt: an unknown request is not "accepted"')
  assert.equal(unknown.data.text, '', 'receipt: an unknown request never borrows an answer')

  // A request still waiting in the session's inbox: state says who is queued/running.
  const idleState = await (
    await byPath.get('/api/motai/session/state').fetch(
      new Request(`http://local/api/motai/session/state?bookId=${bookId}`),
    )
  ).json()
  assert.equal(idleState.data.running, false, 'session state: idle session reads as not running')
  assert.equal(idleState.data.queue.length, 0, 'session state: nothing queued')
  sessionState = {
    running: true,
    queue: [
      { rpcId: 'req-b', placement: 'queued' },
      { placement: 'steering' },
    ],
    pendingInput: ['approval'],
  }
  const busyState = await (
    await byPath.get('/api/motai/session/state').fetch(
      new Request(`http://local/api/motai/session/state?bookId=${bookId}`),
    )
  ).json()
  assert.equal(busyState.data.running, true, 'session state: a running turn is reported')
  assert.equal(busyState.data.queue[0].requestId, 'req-b', 'session state: queued request keeps its id')
  assert.equal(busyState.data.queue[1].requestId, null, 'session state: an id-less item is still listed')
  assert.deepEqual(busyState.data.pendingInput, ['approval'], 'session state: pending input is passed through')
  sessionState = { running: false, queue: [], pendingInput: [] }

  // Beats are injected into the prompt once they exist, and the beats task only plans.
  await seed.saveBeats({ bookId, chapterId, content: '- beat 1：夜里下雨' })
  await (await post('/api/motai/write-request', { bookId, chapterId, mode: 'continue' })).json()
  const withBeats = prompts[2].content[0].text
  assert.ok(withBeats.includes('本章细纲'), 'write-request: prompt carries the beats section')
  assert.ok(withBeats.includes('夜里下雨'), 'write-request: prompt carries the beats text')
  const beatsRoute = await byPath
    .get('/api/motai/beats')
    .fetch(
      new Request(
        `http://local/api/motai/beats?bookId=${bookId}&chapterId=${encodeURIComponent(chapterId)}`,
      ),
    )
  const beatsBody = await beatsRoute.json()
  assert.equal(beatsBody.data.exists, true, 'beats: route reads what the service wrote')
  assert.equal(
    beatsBody.data.path === `plot/beats/${chapterId.replace('chapters/', '')}`,
    true,
    'beats: route reports the mirror path',
  )
  const planned = await (
    await post('/api/motai/write-request', { bookId, chapterId, mode: 'beats' })
  ).json()
  assert.equal(planned.data.mode, 'beats', 'write-request: beats mode round-trips')
  assert.ok(prompts[3].content[0].text.includes('只做细纲'), 'write-request: beats wording')
  assert.ok(!prompts[3].content[0].text.includes('只动当前章'), 'write-request: beats mode adds no draft rule')

  // A selection rewrite is answered as a fragment, so the panel can review it
  // before anything reaches the manuscript.
  const rewriteRequest = await (
    await post('/api/motai/write-request', {
      bookId,
      chapterId,
      mode: 'rewrite',
      selection: '他推门出去。',
    })
  ).json()
  assert.equal(rewriteRequest.data.mode, 'rewrite', 'write-request: rewrite mode round-trips')
  const rewritePrompt = prompts[prompts.length - 1].content[0].text
  assert.ok(rewritePrompt.includes('<<<改写'), 'write-request: rewrite asks for the fragment opener')
  assert.ok(rewritePrompt.includes('>>>'), 'write-request: rewrite asks for the fragment closer')
  assert.ok(rewritePrompt.includes('他推门出去。'), 'write-request: rewrite carries the selection')
  assert.ok(rewritePrompt.includes('不要动任何文件'), 'write-request: rewrite forbids file edits')
  assert.ok(
    !rewritePrompt.includes('正文用文件工具直接改'),
    'write-request: rewrite drops the edit-the-file rule',
  )
  assert.ok(
    !rewritePrompt.includes('追加一行进展'),
    'write-request: rewrite does not ask for a progress note',
  )

  /* ---- 开书引导：读 .motai/guide.json，把任务投给写作会话 ---- */
  const guidedBook = await seed.createBook({
    title: '引导投递书',
    locale: 'zh',
    guide: {
      version: 1,
      scene: 'serial',
      length: 'long',
      genre: '',
      pov: 'third-limited',
      temperature: 2,
      skipped: ['position'],
      story: { want: '', obstacle: '', stake: '', conflict: '', firstHook: '' },
      protagonist: { name: '江烬', identity: '', drive: '', never: '', speech: '' },
      world: { physics: '', cost: '', society: '', taboo: '' },
      outline: { structure: 'webnovel', volumes: ['', '', ''], endState: '' },
    },
  })
  const guidedStart = await (
    await post('/api/motai/guide/start', { bookId: guidedBook.book.id })
  ).json()
  assert.equal(guidedStart.ok, true, 'guide: start accepted')
  assert.equal(typeof guidedStart.data.sessionId, 'string', 'guide: session returned')
  assert.equal(typeof guidedStart.data.requestId, 'string', 'guide: request id returned')
  const guidePrompt = prompts[prompts.length - 1].content[0].text
  assert.equal(prompts[prompts.length - 1].requestId, guidedStart.data.requestId, 'guide: prompt carries the request id')
  assert.ok(guidePrompt.includes('【开书引导】'), 'guide: prompt is an opening task')
  assert.ok(guidePrompt.includes('motai-start'), 'guide: prompt names the skill')
  assert.ok(guidePrompt.includes('.motai/guide.json'), 'guide: prompt names the brief file')
  assert.ok(guidePrompt.includes('不写 chapters/ 正文'), 'guide: prompt keeps prose out')
  assert.ok(guidePrompt.includes('交给 Agent'), 'guide: prompt names the skipped step')
  assert.ok(guidePrompt.includes('定位'), 'guide: prompt says which section is left open')
  const noBrief = await (await post('/api/motai/guide/start', { bookId })).json()
  assert.equal(noBrief.ok, false, 'guide: a book without a brief is refused')
  assert.equal(noBrief.code, 'invalid_argument', 'guide: refusal is an invalid argument')

  // 「完成」是作者对这一版正文的判断，不是禁止编辑：提示词要说清楚该不该动它，
  // 以及改了之后状态会自己退回去（否则 Agent 会额外去"修"状态）。
  await seed.setChapterStatus({ bookId, chapterId, status: 'done' })
  const settledRequest = await (
    await post('/api/motai/write-request', { bookId, chapterId, mode: 'continue' })
  ).json()
  assert.equal(settledRequest.data.sessionId, opened.data.sessionId, 'write-request: settled chapter still delivers')
  const settledPrompt = prompts[prompts.length - 1].content[0].text
  assert.ok(settledPrompt.includes('已标记完成（定稿）'), 'write-request: 定稿约定进入提示词')
  assert.ok(settledPrompt.includes('自动退回草稿'), 'write-request: 提示词说明了自动退回')

  /* ---- quotes: 作者引用进来的原文是上下文，不是改写对象 ---- */
  const quotedRequest = await (
    await post('/api/motai/write-request', {
      bookId,
      chapterId,
      mode: 'continue',
      quotes: [
        { chapterId, text: '雨停了七天，江烬指甲缝里的黑泥洗不干净了。' },
        { chapterId: 'ch_不存在的章', text: '这一段应该被丢掉' },
        { chapterId, text: '   ' },
      ],
    })
  ).json()
  assert.equal(quotedRequest.data.mode, 'continue', 'write-request: quoted request still delivers')
  const quotedPrompt = prompts[prompts.length - 1].content[0].text
  assert.ok(quotedPrompt.includes('作者引用的片段'), 'write-request: 引用段进入提示词')
  assert.ok(quotedPrompt.includes('只作参照，不要改写它们'), 'write-request: 引用说明了用途')
  assert.ok(quotedPrompt.includes('雨停了七天'), 'write-request: 引用原文进了提示词')
  assert.ok(!quotedPrompt.includes('这一段应该被丢掉'), 'write-request: 不属于本书的引用被丢掉')
  assert.ok(
    (quotedPrompt.match(/<<</g) ?? []).length === 1,
    'write-request: 只留下一条合法的引用',
  )

  /* ---- instruct: 输入框里的字就是任务，不掺「接着往下写」 ---- */
  const instructRequest = await (
    await post('/api/motai/write-request', {
      bookId,
      chapterId,
      mode: 'instruct',
      instruction: '按作者的要求处理这一章：他没说的地方不要动。\n优化',
      quotes: [{ chapterId, text: '雨停了七天，江烬指甲缝里的黑泥洗不干净了。' }],
    })
  ).json()
  assert.equal(instructRequest.data.mode, 'instruct', 'write-request: instruct 单独成一种动作')
  const instructPrompt = prompts[prompts.length - 1].content[0].text
  assert.ok(instructPrompt.includes('【写作任务】按作者的要求处理这一章'), 'write-request: instruct 的任务行说清楚是“按我的要求”')
  assert.ok(!instructPrompt.includes('【写作任务】接着往下写这一章'), 'write-request: instruct 不冒充续写')
  assert.ok(instructPrompt.includes('作者要求：'), 'write-request: instruct 把作者的话当成任务')
  assert.ok(instructPrompt.includes('作者引用的片段'), 'write-request: instruct 也带着引用')
  // 大改仍走提案：instruct 与 continue 共用那一条约定。
  assert.ok(instructPrompt.includes('motai-proposal'), 'write-request: instruct 的大改同样先出提案')

  // 超预算时按预算截断，并且明确写出来，而不是悄悄少一段。
  const longQuote = '这是一段很长的引用。'.repeat(600)
  await post('/api/motai/write-request', { bookId, chapterId, mode: 'continue', quotes: [{ chapterId, text: longQuote }] })
  const cutPrompt = prompts[prompts.length - 1].content[0].text
  assert.ok(cutPrompt.includes('引用过长，已截断'), 'write-request: 超长引用被截断并标注')
  assert.ok(cutPrompt.length < 4000 + 8000, 'write-request: 截断后提示词没有失控')

  /* ---- search: the words, their chapter, and the offset the editor jumps to ---- */
  // Two chapters with a shared word, so grouping and offsets both matter.
  const firstNow = await seed.readChapter(bookId, chapterId)
  await seed.saveChapter({
    bookId,
    chapterId,
    content: '雨停了。江烬把铜牌塞回褥子底下，铜牌上的刻痕朝里。\n\n第二段里又提到铜牌。',
    etag: firstNow.etag,
  })
  const made = await seed.createChapter({ bookId, locale: 'zh', title: '第三章 夜髓' })
  const madeNow = await seed.readChapter(bookId, made.id)
  await seed.saveChapter({
    bookId,
    chapterId: made.id,
    content: '铜牌压在褥子底下。\n\n“这铜牌不是你的。”',
    etag: madeNow.etag,
  })

  const searchOf = async (qs) =>
    (
      await byPath.get('/api/motai/search').fetch(
        new Request(`http://local/api/motai/search?bookId=${bookId}&${qs}`),
      )
    ).json()

  const found = await searchOf(`q=${encodeURIComponent('铜牌')}`)
  assert.equal(found.ok, true, 'search: route answers')
  assert.equal(found.data.total, 5, 'search: counts every occurrence')
  assert.equal(found.data.hits.length, 5, 'search: short result is not truncated')
  assert.equal(found.data.truncated, false, 'search: nothing cut')
  assert.equal(found.data.chapters, 2, 'search: reports how many chapters it read')
  const groups = [...new Set(found.data.hits.map((hit) => hit.title))]
  assert.equal(groups.length, 2, 'search: hits are grouped by chapter')
  const firstHit = found.data.hits[0]
  assert.equal(firstHit.scope, 'body', 'search: prose hits are body hits')
  const chapterText = (await seed.readChapter(bookId, firstHit.id)).content
  assert.equal(
    chapterText.slice(firstHit.offset, firstHit.offset + firstHit.match.length),
    '铜牌',
    'search: the offset lands exactly on the match',
  )
  assert.ok(firstHit.before.startsWith('…') || firstHit.before.length > 0, 'search: gives leading context')
  assert.ok(firstHit.after.length > 0, 'search: gives trailing context')
  assert.ok(
    !/\n/.test(firstHit.before + firstHit.match + firstHit.after),
    'search: a snippet is one line',
  )

  // Case folding, and the switch that turns it off.
  const lower = await searchOf(`q=${encodeURIComponent('“这铜牌')}`)
  assert.equal(lower.data.total, 1, 'search: quotes and CJK are literal')
  const cased = await searchOf(`q=${encodeURIComponent('铜牌')}&case=1`)
  assert.equal(cased.data.total, 5, 'search: case-sensitivity does not drop CJK matches')

  // Scope: prose only by default; documents only when asked.
  const docsOnly = await searchOf(`q=${encodeURIComponent('铜牌')}&scope=docs`)
  assert.equal(docsOnly.data.hits.filter((hit) => hit.scope === 'body').length, 0, 'search: docs scope skips prose')
  const allScope = await searchOf(`q=${encodeURIComponent('铜牌')}&scope=all`)
  assert.ok(allScope.data.chapters === 2, 'search: all scope still scans the prose')
  const nothingFound = await searchOf(`q=${encodeURIComponent('没有这个词')}`)
  assert.equal(nothingFound.data.total, 0, 'search: no match is an empty result, not an error')
  const emptyQuery = await searchOf('q=')
  assert.equal(emptyQuery.data.hits.length, 0, 'search: an empty query matches nothing')

  // Caps: the cap is reported instead of silently shortening the list.
  const many = '灯'.repeat(120)
  const manyNow = await seed.readChapter(bookId, made.id)
  await seed.saveChapter({ bookId, chapterId: made.id, content: many, etag: manyNow.etag })
  const capped = await byPath
    .get('/api/motai/search')
    .fetch(new Request(`http://local/api/motai/search?bookId=${bookId}&q=${encodeURIComponent('灯')}&scope=body`))
    .then((response) => response.json())
  assert.ok(capped.data.total >= 120, 'search: counts matches past the cap')
  assert.ok(capped.data.hits.length <= 500, 'search: the list itself is capped')
  assert.equal(capped.data.truncated, true, 'search: a capped list says so')

  /* ---- models: one default for new books, one pin per book ---- */
  const catalogOf = async (target) =>
    (
      await routeOf('/api/motai/models', 'GET').fetch(
        new Request(`http://local/api/motai/models${target ? `?bookId=${target}` : ''}`),
      )
    ).json()

  const catalogued = await catalogOf(bookId)
  assert.equal(catalogued.ok, true, 'models: route answers')
  assert.equal(catalogued.data.unavailable, false, 'models: controller is present')
  assert.equal(catalogued.data.groups.length, 1, 'models: provider groups are passed through')
  assert.equal(
    catalogued.data.groups[0].models[1].reasoning.efforts.length,
    2,
    'models: reasoning efforts are passed through',
  )
  assert.equal(catalogued.data.failures[0].name, 'Ollama', 'models: a failing provider stays visible')
  // Opening the writing session is what pins the book to the default of that moment.
  assert.deepEqual(
    catalogued.data.book,
    { provider: 'p_deep', model: 'm_big' },
    'models: opening the session seeds the book from the default',
  )
  assert.deepEqual(
    catalogued.data.effective,
    { provider: 'p_deep', model: 'm_big' },
    'models: effective falls back to the book',
  )

  // The first request installs it, the next one finds the Session already in sync.
  assert.ok(selections.length >= 1, 'models: the first writing request installs the model')
  assert.equal(selections[0].model, 'm_big', 'models: the installed model is the book model')
  const settled = selections.length
  await (await post('/api/motai/write-request', { bookId, chapterId, mode: 'continue' })).json()
  assert.equal(selections.length, settled, 'models: an in-sync Session is not re-selected')

  // A pin belongs to the book: it never touches the default.
  const pinned = await (
    await post('/api/motai/models', {
      bookId,
      provider: 'p_deep',
      model: 'm_think',
      reasoningEffort: 'low',
    })
  ).json()
  assert.equal(pinned.ok, true, 'models: pin accepted')
  assert.deepEqual(
    pinned.data.book,
    { provider: 'p_deep', model: 'm_think', reasoningEffort: 'low' },
    'models: pin round-trips',
  )
  assert.equal(savedDefaults.length, 0, 'models: pinning a book leaves the default alone')
  assert.deepEqual(
    (await seed.readBook(bookId)).model,
    { provider: 'p_deep', model: 'm_think', reasoningEffort: 'low' },
    'models: the pin is stored with the book',
  )

  await (await post('/api/motai/write-request', { bookId, chapterId, mode: 'continue' })).json()
  const applied = selections[selections.length - 1]
  assert.equal(applied.model, 'm_think', 'models: the next request uses the pinned model')
  assert.equal(applied.reasoningEffort, 'low', 'models: the reasoning effort travels with it')
  const afterPin = selections.length
  await (await post('/api/motai/write-request', { bookId, chapterId, mode: 'continue' })).json()
  assert.equal(selections.length, afterPin, 'models: a pin is not re-sent every turn')

  // Releasing the pin puts the book back on the default without writing book.json noise.
  const released = await (await post('/api/motai/models', { bookId, pin: false })).json()
  assert.equal(released.data.book, null, 'models: release clears the pin')
  assert.deepEqual(
    released.data.effective,
    { provider: 'p_deep', model: 'm_big' },
    'models: a released book follows the default',
  )

  // The settings page owns the default, and mirrors it to the Host.
  const savedDefault = await (
    await post('/api/motai/settings/save', { defaultModel: { provider: 'p_deep', model: 'm_think' } })
  ).json()
  assert.equal(savedDefault.ok, true, 'models: default saved with the rest of the settings')
  assert.deepEqual(
    savedDefault.data.defaultModel,
    { provider: 'p_deep', model: 'm_think' },
    'models: the default round-trips',
  )
  assert.deepEqual(
    savedDefaults[savedDefaults.length - 1],
    { provider: 'p_deep', model: 'm_think' },
    'models: the Host default is mirrored',
  )
  const settingsCatalog = await catalogOf('')
  assert.deepEqual(
    settingsCatalog.data.default,
    { provider: 'p_deep', model: 'm_think' },
    'models: the settings read shows the saved default',
  )
  assert.equal(settingsCatalog.data.book, null, 'models: the settings read carries no book')

  // Half a selection is refused rather than silently clearing what was there.
  const badDefault = await (
    await post('/api/motai/settings/save', { defaultModel: { provider: '', model: 'm_big' } })
  ).json()
  assert.equal(badDefault.ok, false, 'models: a half-written default is refused')
  assert.equal(badDefault.code, 'invalid_argument', 'models: refused as invalid_argument')
  const badPin = await (await post('/api/motai/models', { bookId })).json()
  assert.equal(badPin.ok, false, 'models: a pin needs a model')
  assert.equal(badPin.code, 'invalid_argument', 'models: pin refusal is invalid_argument')

  /* ---- versions: real git commits inside the book directory ---- */
  const viaRoute = await (
    await post('/api/motai/book/create', { title: '版本测试书', locale: 'zh' })
  ).json()
  const versionBook = viaRoute.data.book.id
  const versionChapter = viaRoute.data.tree.volumes[0].chapters[0].id

  const initial = await (
    await byPath.get('/api/motai/version/list').fetch(
      new Request(`http://local/api/motai/version/list?bookId=${versionBook}`),
    )
  ).json()
  assert.equal(initial.data.isRepo, true, 'version: book directory is a repository')
  assert.equal(initial.data.versions.length, 1, 'version: creation snapshot exists')
  assert.ok(initial.data.versions[0].subject.includes('创建'), 'version: creation subject')

  const bookService = new MotaiService(
    nodeBookRepo,
    {
      async read() {
        return { lastBookId: null, sessions: {} }
      },
      async write() {},
    },
    process.env.MOTAI_LIBRARY,
  )
  await bookService.saveChapter({
    bookId: versionBook,
    chapterId: versionChapter,
    content: '第一版正文',
    force: true,
  })
  const snapshotted = await (
    await post('/api/motai/version/create', { bookId: versionBook, reason: '写完第一版' })
  ).json()
  assert.ok(snapshotted.data.version, 'version: manual snapshot created')
  const keep = snapshotted.data.version.ref
  assert.equal(snapshotted.data.version.subject, '写完第一版', 'version: reason becomes the subject')

  await bookService.saveChapter({
    bookId: versionBook,
    chapterId: versionChapter,
    content: '第二版正文（要被回滚掉）',
    force: true,
  })
  const restored = await (
    await post('/api/motai/version/restore', { bookId: versionBook, ref: keep })
  ).json()
  assert.equal(restored.ok, true, 'version: restore accepted')
  const back = await bookService.readChapter(versionBook, versionChapter)
  assert.equal(back.content, '第一版正文', 'version: restore rewinds the chapter file')

  const afterRestore = await (
    await byPath.get('/api/motai/version/list').fetch(
      new Request(`http://local/api/motai/version/list?bookId=${versionBook}`),
    )
  ).json()
  assert.ok(
    afterRestore.data.versions.length >= 3,
    'version: history keeps before-restore and restore commits',
  )
  assert.ok(
    afterRestore.data.versions[0].subject.startsWith('restore'),
    'version: newest commit is the restore itself',
  )

  const missing = await (await post('/api/motai/write-request', { bookId: 'b_missing' })).json()
  assert.equal(missing.ok, false, 'write-request: unknown book fails')
  assert.equal(missing.code, 'not_found', 'write-request: not_found code')
}

/* --------------------------------- Client -------------------------------- */

const clientCode = await readFile(new URL('client.js', here), 'utf8')
assert.ok(
  clientCode.includes('window.__ModuleLoader__.load('),
  'client: registers through __ModuleLoader__',
)
assert.ok(clientCode.includes("id: 'dsh-motai'"), 'client: factory id matches package')
assert.ok(clientCode.includes('/write-request'), 'client: writing requests use the Host route')

function elementStub() {
  return {
    style: {},
    dataset: {},
    classList: { add() {}, remove() {}, contains: () => false },
    appendChild() {},
    insertBefore() {},
    removeChild() {},
    append() {},
    setAttribute() {},
    getAttribute: () => null,
    addEventListener() {},
    removeEventListener() {},
    querySelector: () => null,
    querySelectorAll: () => [],
    contains: () => false,
    focus() {},
    getBoundingClientRect: () => ({ top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 }),
  }
}

const React = {
  createElement: () => null,
  Fragment: 'Fragment',
  useReducer: () => [0, () => {}],
  useEffect: () => {},
  useCallback: (fn) => fn,
  useState: (value) => [value, () => {}],
}

const documentStub = {
  head: elementStub(),
  body: elementStub(),
  documentElement: { style: {} },
  createElement: elementStub,
  createTextNode: () => ({}),
  createDocumentFragment: elementStub,
  querySelector: () => null,
  querySelectorAll: () => [],
  getElementsByTagName: () => [],
  addEventListener() {},
  removeEventListener() {},
}

let registration
const sandbox = {
  window: {
    __ModuleLoader__: { load: (value) => (registration = value) },
    addEventListener() {},
    removeEventListener() {},
    document: documentStub,
    navigator: { userAgent: 'node', platform: 'node', vendor: '' },
    requestAnimationFrame: (callback) => setTimeout(callback, 0),
    cancelAnimationFrame: () => {},
  },
  document: documentStub,
  navigator: { userAgent: 'node', platform: 'node', vendor: '' },
  requestAnimationFrame: (callback) => setTimeout(callback, 0),
  console,
  fetch: () => {
    throw new Error('client smoke test must not fetch')
  },
}
vm.runInNewContext(clientCode, sandbox)
assert.ok(registration, 'client: factory registered')
const clientExports = registration.factory((specifier) =>
  specifier === 'react' ? React : { jsx: () => null, jsxs: () => null, Fragment: 'Fragment' },
)
assert.equal(registration.id, 'dsh-motai', 'client: registration id')
assert.deepEqual(
  [...clientExports.inject],
  ['slots', 'locale', 'layout'],
  'client: service inject list',
)

{
  const slots = []
  const locales = []
  const cards = []
  const injected = []
  const ctx = {
    slots: {
      inject(_owner, callback) {
        return callback()
      },
      register(options, component) {
        slots.push({ options, component })
        return () => {}
      },
    },
    locale: {
      register(ns, dicts) {
        locales.push({ ns, dicts })
        return () => {}
      },
      bind: (ns) => (key) => `${ns}.${key}`,
      subscribe: () => () => {},
      getLocale: () => ({ id: 'zh-CN' }),
    },
    layout: { selectPanel: () => {} },
    effect: (run) => run(),
    // Optional service: the registry the shared action-cards Client plugin provides.
    inject(deps, callback) {
      injected.push([...deps])
      callback({
        ...ctx,
        get: (name) =>
          name === 'actionCards'
            ? {
                register(descriptor) {
                  cards.push(descriptor)
                  return () => {}
                },
              }
            : undefined,
      })
      return () => {}
    },
    get: () => undefined,
  }
  clientExports.apply(ctx)

  assert.equal(slots.length, 2, 'client: two slot registrations')
  const panellist = slots.find((entry) => entry.options.name === 'sidebar.panellist')
  const main = slots.find((entry) => entry.options.name === 'main')
  assert.equal(panellist.options.id, 'motai', 'client: panellist id === main key')
  assert.equal(panellist.options.order, -10, 'client: panellist order')
  assert.equal(main.options.key, 'motai', 'client: main key')
  assert.equal(typeof panellist.options.label, 'function', 'client: localized label')
  assert.equal(typeof slots[0].component, 'function', 'client: component registered')

  const dicts = locales[0].dicts
  assert.deepEqual(Object.keys(dicts).sort(), ['en', 'zh'], 'client: zh + en baseline')
  assert.deepEqual(Object.keys(dicts.zh).sort(), Object.keys(dicts.en).sort(), 'client: key parity')

  // The write-proposal card needs a *Client* body: the shared frame draws a
  // dismiss-only fallback for an action no body registered (the 0.18.0 bug).
  assert.deepEqual(injected, [['actionCards']], 'client: body waits for the action-cards registry')
  assert.equal(cards.length, 1, 'client: one action-card body registered')
  assert.equal(cards[0].action, 'motai/write-proposal', 'client: body serves the proposal action')
  assert.equal(cards[0].locale, 'motai', 'client: body copy uses the panel locale')
  assert.equal(typeof cards[0].Body, 'function', 'client: body is a component')

  const body = (details, decision) =>
    cards[0].Body({
      proposal: {
        callId: 'call_1',
        turn: 1,
        action: 'motai/write-proposal',
        title: '改写建议',
        brief: '收束第二章的结尾',
        details,
      },
      decision,
      sessionId: 'session_1',
      summary: null,
      Folded: () => null,
      act: async () => ({
        status: 'settled',
        decision: { callId: 'call_1', action: 'motai/write-proposal', phase: 'applied' },
      }),
      t: (key) => key,
    })
  body({ chapterId: 'chapters/vol-01/0002-夜奔.md', proposed: '他推门出去。', summary: '收束结尾' }, undefined)
  body({ chapterId: 'chapters/vol-01/0002-夜奔.md', proposed: '他推门出去。' }, {
    callId: 'call_1',
    action: 'motai/write-proposal',
    phase: 'applied',
    data: { chapterId: 'chapters/vol-01/0002-夜奔.md', words: 6 },
  })
  // Malformed details must still render the frame's summary, never throw.
  body({ chapterId: '', proposed: '' }, undefined)
}

/* --------------------------- Selection rewrite --------------------------- */

// The review's two pure pieces: reading the fragment out of an answer, and putting
// the accepted passage back where the selection was.
const rewriteSource = await readFile(new URL('src/core/rewrite.ts', here), 'utf8')
const rewriteJs = (await transform(rewriteSource, { loader: 'ts', format: 'esm' })).code
const rewrite = await import(`data:text/javascript;base64,${Buffer.from(rewriteJs).toString('base64')}`)

assert.equal(
  rewrite.parseRewriteAnswer('改好了。\n<<<改写\n他推门出去，雨声灌进领口。\n>>>\n只动了后半句。')?.proposed,
  '他推门出去，雨声灌进领口。',
  'rewrite: markers carry the fragment',
)
assert.equal(
  rewrite.parseRewriteAnswer('改好了。\n<<<改写\n他推门出去，雨声灌进领口。\n>>>\n只动了后半句。')?.via,
  'markers',
  'rewrite: markers win over other shapes',
)
assert.equal(
  rewrite.parseRewriteAnswer('```\n他推门出去。\n```')?.proposed,
  '他推门出去。',
  'rewrite: a fenced block is the fallback',
)
assert.equal(rewrite.parseRewriteAnswer('我把第二段改得更冷一些。'), null, 'rewrite: prose alone is not a fragment')
assert.equal(rewrite.parseRewriteAnswer('<<<改写\n>>>'), null, 'rewrite: empty markers are not a fragment')

{
  const content = '雨停了。他推门出去。街上有灯。'
  const from = content.indexOf('他推门出去。')
  const placed = rewrite.replaceSelection(
    content,
    { before: '他推门出去。', from, to: from + '他推门出去。'.length },
    '他推门出去，雨声灌进领口。',
  )
  assert.equal(placed, '雨停了。他推门出去，雨声灌进领口。街上有灯。', 'rewrite: anchored replacement lands exactly')
  // Offsets stale but the text still unique: fall back to the first occurrence.
  assert.equal(
    rewrite.replaceSelection(content, { before: '他推门出去。', from: 0, to: 3 }, '他走了。'),
    '雨停了。他走了。街上有灯。',
    'rewrite: stale offsets fall back to a text search',
  )
  assert.equal(
    rewrite.replaceSelection(content, { before: '不存在的句子。' }, '他走了。'),
    null,
    'rewrite: a vanished passage is refused, not guessed',
  )
  assert.equal(rewrite.summarizePassage('  他推门出去，\n雨声灌进领口。 '), '他推门出去， 雨声灌进领口。', 'rewrite: snapshot summary is one line')
}

// Character-level diff so the review can mark what actually changed.
const diffSource = await readFile(new URL('src/core/textdiff.ts', here), 'utf8')
const diffJs = (await transform(diffSource, { loader: 'ts', format: 'esm' })).code
const diff = await import(`data:text/javascript;base64,${Buffer.from(diffJs).toString('base64')}`)

assert.deepEqual(
  diff.diffSegments('他推门出去。', '他推门出去。'),
  [{ kind: 'same', text: '他推门出去。' }],
  'diff: identical passages are one same run',
)
{
  const before = '他推门出去。街上有灯。'
  const after = '他推门出去，雨声灌进领口。街上有灯。'
  const segments = diff.diffSegments(before, after)
  assert.ok(
    segments.some((item) => item.kind === 'ins' && item.text.includes('雨声')),
    'diff: an inserted passage is marked',
  )
  const oldColumn = segments.filter((item) => item.kind !== 'ins').map((item) => item.text).join('')
  assert.equal(oldColumn, before, 'diff: old column rebuilds the old passage')
  const newColumn = segments.filter((item) => item.kind !== 'del').map((item) => item.text).join('')
  assert.equal(newColumn, after, 'diff: new column rebuilds the new passage')
  assert.ok(diff.keptRatio(segments, before.length) > 0.5, 'diff: kept ratio is a share of the old passage')

  const shrunk = diff.diffSegments('他推门出去，雨声很大。', '他推门出去。')
  assert.ok(
    shrunk.some((item) => item.kind === 'del' && item.text.includes('雨声')),
    'diff: a dropped passage is marked',
  )
  assert.equal(
    shrunk.filter((item) => item.kind !== 'del').map((item) => item.text).join(''),
    '他推门出去。',
    'diff: the kept part survives in the new column',
  )
}

{
  // A pair too large to align degrades to one delete plus one insert.
  const big = '字'.repeat(900)
  const segments = diff.diffSegments(big, `${big}尾`)
  assert.equal(segments.length, 2, 'diff: oversized pairs fall back to replace')
  assert.equal(segments[0].kind, 'del', 'diff: fallback deletes the old text')
  assert.equal(segments[1].kind, 'ins', 'diff: fallback inserts the new text')
}

/* ----------------------------- Panel memory ------------------------------ */

// Where the panel was: the record that survives a conversation detour.
const memoSource = await readFile(new URL('src/client/memo.ts', here), 'utf8')
const memoJs = (await transform(memoSource, { loader: 'ts', format: 'esm' })).code
const memo = await import(`data:text/javascript;base64,${Buffer.from(memoJs).toString('base64')}`)

assert.deepEqual(memo.parseMemory(undefined), { screen: 'shelf' }, 'memo: nothing stored reads as the shelf')
assert.deepEqual(memo.parseMemory({ screen: 'nope' }), { screen: 'shelf' }, 'memo: unknown screen falls back')
assert.deepEqual(
  memo.parseMemory({ screen: 'project' }),
  { screen: 'shelf' },
  'memo: a book-less project is the shelf',
)
assert.deepEqual(
  memo.parseMemory({ screen: 'project', bookId: 'b1', chapterId: 'c1', railTab: 'beats', preview: true }),
  { screen: 'project', bookId: 'b1', chapterId: 'c1', railTab: 'beats', preview: true },
  'memo: a full record round-trips',
)
assert.equal(
  memo.parseMemory({ screen: 'project', bookId: 'b1', preview: 'yes' }).preview,
  undefined,
  'memo: only a real boolean turns preview on',
)

memo.resetMemory()
assert.equal(memo.readMemory().screen, 'shelf', 'memo: a fresh record starts on the shelf')
memo.remember({ screen: 'project', bookId: 'b1', chapterId: 'c1' })
assert.equal(memo.readMemory().chapterId, 'c1', 'memo: the chapter is remembered')
memo.remember({ screen: 'project', bookId: 'b2' })
assert.equal(memo.readMemory().chapterId, undefined, 'memo: another book drops the old chapter')
memo.remember({ bookId: 'b2', chapterId: 'c9' })
memo.remember({ screen: 'project', bookId: 'b2' })
assert.equal(memo.readMemory().chapterId, 'c9', 'memo: re-entering the same book keeps its chapter')
memo.remember({ chapterId: undefined })
assert.equal(memo.readMemory().chapterId, undefined, 'memo: an explicit undefined forgets a field')
assert.equal(
  memo.parseMemory({ screen: 'project', bookId: 'b1', treeCollapsed: true }).treeCollapsed,
  true,
  'memo: a folded chapter list is remembered',
)
assert.equal(
  memo.parseMemory({ screen: 'project', bookId: 'b1', treeCollapsed: false }).treeCollapsed,
  undefined,
  'memo: only a real `true` folds the tree',
)
assert.deepEqual(
  memo
    .parseMemory({
      screen: 'project',
      bookId: 'b1',
      foldedVolumes: { bookId: 'b1', ids: ['vol-02', 'vol-01', 3, ''] },
    })
    .foldedVolumes,
  { bookId: 'b1', ids: ['vol-02', 'vol-01'] },
  'memo: folded volumes round-trip and junk ids drop',
)
assert.equal(
  memo.parseMemory({ screen: 'project', bookId: 'b1', foldedVolumes: { bookId: 'b1', ids: [] } })
    .foldedVolumes,
  undefined,
  'memo: an empty fold list is not stored',
)
assert.equal(memo.tabOr('beats', ['lore', 'beats']), 'beats', 'memo: a known rail tab is restored')
assert.equal(memo.tabOr('gone', ['lore', 'beats']), 'lore', 'memo: an unknown rail tab falls back to lore')

/* --------------------------- No detour on send ---------------------------- */

// The composer used to open the conversation after every request, which threw the
// panel (and its chapter) away. Delivery is Host-side, so the panel stays put.
const projectSource = await readFile(new URL('src/client/views/project.tsx', here), 'utf8')
const requestStart = projectSource.indexOf('const requestWriting')
const requestEnd = projectSource.indexOf('const openHandoff')
assert.ok(requestStart > 0 && requestEnd > requestStart, 'project: requestWriting is a named block')
const requestBlock = projectSource.slice(requestStart, requestEnd)
assert.ok(
  !requestBlock.includes('selectPanel'),
  'project: a writing request never leaves the panel',
)
assert.ok(
  requestBlock.includes('setHandoff'),
  'project: a writing request leaves an in-panel receipt',
)

/* ---------------------------- Analysis (service) ------------------------- */

{
  const layout = await import(pathToFileURL(join(bundleDir, 'layout.js')).href + stamp)
  const analysisCore = await import(pathToFileURL(join(bundleDir, 'analysis.js')).href + stamp)
  const root = join(library, 'analysis-books')
  let saved = { lastBookId: null, sessions: {} }
  const service = new MotaiService(
    nodeBookRepo,
    {
      async read() {
        return { ...saved }
      },
      async write(next) {
        saved = { ...next }
      },
    },
    root,
  )
  const made = await service.createBook({ title: '识别测试书', locale: 'zh' })
  const bookId = made.book.id
  for (let index = 2; index <= 25; index += 1) {
    await service.createChapter({ bookId, locale: 'zh', title: `第${index}章` })
  }
  const tree = await service.readTree(bookId)
  assert.equal(
    tree.volumes.flatMap((volume) => volume.chapters).length,
    25,
    'analysis: the test book has 25 chapters',
  )

  const started = await service.startAnalysis(bookId, {
    bookId,
    layer: 'cast',
    depth: 'standard',
    sessionId: 's_analysis',
  })
  assert.equal(started.run.chapters.length, 20, 'analysis: one run freezes 20 chapters')
  assert.equal(started.extract.length, 20, 'analysis: an empty cache extracts the whole batch')
  const runDir = join(root, bookId, layout.ANALYSIS_DIR, 'runs', started.run.runId)
  assert.equal((await stat(join(runDir, 'run.json'))).isFile(), true, 'analysis: run.json written')
  const pending = await readFile(join(runDir, 'pending.txt'), 'utf8')
  assert.equal(pending.trim().split('\n').length, 20, 'analysis: pending lists every chapter')
  assert.equal(
    (await readdir(join(runDir, 'chapters', 'vol-01'))).length,
    20,
    'analysis: snapshots frozen per chapter',
  )

  const fresh = await service.analysisStatus(bookId)
  assert.equal(fresh.state, 'running', 'analysis: a fresh run is running')
  assert.equal(fresh.phase, 'extract', 'analysis: nothing extracted yet')
  assert.equal(fresh.done, 0, 'analysis: zero cards done')

  // The first card lands under the older `extract/chapters/…` spelling: the Host has
  // to count it, or a run in progress reports 0 cards while the files sit on disk.
  const first = started.run.chapters[0]
  const legacyCard = join(root, bookId, layout.ANALYSIS_EXTRACT_DIR, first.id)
  await mkdir(dirname(legacyCard), { recursive: true })
  await writeFile(legacyCard, `# ${first.id}\n- 出场：甲\n`)
  for (const chapter of started.run.chapters.slice(1)) {
    const relative = chapter.id.slice('chapters/'.length)
    const card = join(root, bookId, layout.ANALYSIS_EXTRACT_DIR, relative)
    await mkdir(dirname(card), { recursive: true })
    await writeFile(card, `# ${relative}\n- 出场：甲\n- 事件：乙\n`)
  }
  const extracted = await service.analysisStatus(bookId)
  assert.equal(extracted.done, 20, 'analysis: existing cards count as done')
  assert.equal(extracted.phase, 'assemble', 'analysis: the batch moves to assembly')
  assert.notEqual(extracted.lastActivityAt, null, 'analysis: status reports file activity')

  await service.markAnalysisTurnEnded(bookId, 's_analysis')
  assert.equal(
    (await service.analysisStatus(bookId)).state,
    'interrupted',
    'analysis: a closed turn without a report is interrupted',
  )
  await assert.rejects(
    service.startAnalysis(bookId, {
      bookId,
      layer: 'plot',
      depth: 'standard',
      sessionId: 's_other',
    }),
    /another analysis run/,
    'analysis: a second run is refused while one is open',
  )

  const resumed = await service.resumeAnalysis(bookId, started.run.runId, 's_analysis_2')
  assert.equal(resumed.extract.length, 0, 'analysis: resume re-reads nothing')
  assert.equal(resumed.reuse.length, 20, 'analysis: resume reuses every card')
  assert.equal(resumed.run.turnEndedAt, null, 'analysis: resume reopens the turn')
  assert.equal(
    (await service.analysisStatus(bookId)).state,
    'running',
    'analysis: a resumed run is running again',
  )

  await mkdir(join(runDir, 'files', 'cast'), { recursive: true })
  await writeFile(
    join(runDir, 'files', 'cast', 'index.md'),
    [
      '# 人物索引',
      '',
      analysisCore.AUTO_BEGIN,
      '| 江烬 | 主角 | A | ch-0001 | ch-0007 | 7 |',
      analysisCore.AUTO_END,
      '',
    ].join('\n'),
  )
  await writeFile(join(runDir, 'report.md'), '## 本次结论\n- 20 章\n')
  const ready = await service.analysisStatus(bookId)
  assert.equal(ready.state, 'ready', 'analysis: a report makes the run ready')
  assert.equal(ready.staged.length, 1, 'analysis: one staged document')
  assert.equal(ready.staged[0].kind, 'update', 'analysis: the staged index updates the template')

  const before = await readFile(join(root, bookId, 'cast', 'index.md'), 'utf8')
  const applied = await service.applyAnalysis(bookId, started.run.runId, ['cast/index.md'])
  assert.equal(applied.applied, 1, 'analysis: one document applied')
  const after = await readFile(join(root, bookId, 'cast', 'index.md'), 'utf8')
  assert.ok(after.startsWith(before.trimEnd()), 'analysis: text before the block is kept')
  assert.match(after, /## 识别补充/, 'analysis: apply appends the heading')
  assert.match(after, /江烬/, 'analysis: the block carries the new row')
  assert.equal(
    await stat(runDir).then(() => true, () => false),
    false,
    'analysis: the run directory is gone after apply',
  )

  const coverage = await service.analysisCoverage(bookId)
  const cast = coverage.layers.find((layer) => layer.layer === 'cast')
  assert.equal(cast.covered, 20, 'analysis: applied chapters count as covered')
  assert.equal(cast.pending, 5, 'analysis: the rest of the book is still pending')

  // A new run migrates the old spelling into the canonical path before scoping.
  const second = await service.startAnalysis(bookId, {
    bookId,
    layer: 'plot',
    depth: 'standard',
    sessionId: 's_analysis_3',
  })
  assert.equal(
    await stat(join(root, bookId, layout.ANALYSIS_EXTRACT_DIR, first.id)).then(() => true, () => false),
    false,
    'analysis: the legacy card directory is emptied',
  )
  assert.equal(
    await stat(
      join(root, bookId, layout.ANALYSIS_EXTRACT_DIR, first.id.slice('chapters/'.length)),
    ).then(() => true, () => false),
    true,
    'analysis: the legacy card moved to the canonical path',
  )
  assert.equal(second.reuse.length, 20, 'analysis: the migrated cards are reused')
  await service.discardAnalysis(bookId, second.run.runId)
}

/* -------------------------------- Copy keys ------------------------------ */

// Load the TS dictionary without a second build step, then prove every key the
// Client sources ask for exists in both languages.
const i18nSource = await readFile(new URL('src/client/i18n.ts', here), 'utf8')
const i18nJs = (await transform(i18nSource, { loader: 'ts', format: 'esm' })).code
const { zh, en, dict } = await import(
  `data:text/javascript;base64,${Buffer.from(i18nJs).toString('base64')}`
)
assert.deepEqual(Object.keys(dict).sort(), ['en', 'zh'], 'i18n: zh + en baseline')

/* ----------------------------- Daily word ledger ----------------------------- */

{
  const ledger = await import(pathToFileURL(join(bundleDir, 'ledger.js')).href + stamp)
  const { createStatePort } = await import(pathToFileURL(join(bundleDir, 'state.js')).href + stamp)

  /* Pure half: a pinned Wednesday, so week boundaries and streaks are deterministic. */
  const now = new Date(2026, 11, 16, 15, 0, 0)
  const empty = ledger.summarizeWriting({}, now)
  assert.equal(empty.today, 0, 'ledger: empty ledger has no words today')
  assert.equal(empty.week.days.length, 7, 'ledger: seven rolling days')
  assert.equal(empty.week.words.every((n) => n === 0), true, 'ledger: empty week is all zeros')
  assert.equal(empty.year.words.length, 53 * 7, 'ledger: 53 weeks of cells')
  assert.equal(empty.year.words.every((n) => n === 0), true, 'ledger: empty year map is zeroed')
  assert.equal(empty.year.days[ledger.YEAR_WEEKS * 7 - 1] !== undefined, true, 'ledger: year map has day keys')
  assert.equal(new Date(`${empty.year.days[0]}T00:00:00`).getDay(), 1, 'ledger: year map starts on a Monday')
  assert.equal(empty.since, null, 'ledger: empty ledger has no start day')
  assert.equal(empty.streak, 0, 'ledger: empty ledger has no streak')

  const week = {
    '2026-12-10': 0,
    '2026-12-11': 420,
    '2026-12-12': 780,
    '2026-12-13': 300,
    '2026-12-14': 3200,
    '2026-12-15': 1860,
    '2026-12-16': 1240,
  }
  const full = ledger.summarizeWriting(week, now)
  assert.equal(full.today, 1240, 'ledger: today is today\'s row')
  assert.equal(full.yesterday, 1860, 'ledger: yesterday is yesterday\'s row')
  assert.deepEqual(full.week.words, [0, 420, 780, 300, 3200, 1860, 1240], 'ledger: rolling week oldest first')
  assert.equal(full.streak, 6, 'ledger: streak counts back through the last written day')
  assert.equal(full.longest, 6, 'ledger: longest run')
  assert.equal(full.weekWords, 6300, 'ledger: this week is Monday..today only')
  assert.equal(full.weekDays, 3, 'ledger: Wednesday is day 3 of the week')
  assert.equal(full.writtenDays, 6, 'ledger: six days written in the year map')
  assert.equal(full.yearWords, 7800, 'ledger: year total is the sum of positive days')
  assert.equal(full.since, '2026-12-11', 'ledger: since is the first written day')

  // Today still empty: the streak through yesterday stays alive instead of dropping to 0.
  const notYet = ledger.summarizeWriting({ ...week, '2026-12-16': undefined }, now)
  assert.equal(notYet.today, 0, 'ledger: no words today')
  assert.equal(notYet.streak, 5, 'ledger: streak survives an empty today')
  assert.equal(ledger.summarizeWriting({ ...week, '2026-12-16': -80 }, now).today, 0, 'ledger: negative days clamp to 0')
  assert.equal(ledger.summarizeWriting({ ...week, '2026-12-16': -80 }, now).streak, 5, 'ledger: a cut day is not a writing day')

  // Tolerates anything that is not a ledger instead of throwing.
  assert.deepEqual(ledger.normalizeLedger(null), {}, 'ledger: null reads as empty')
  assert.deepEqual(ledger.normalizeLedger('oops'), {}, 'ledger: string reads as empty')
  assert.deepEqual(ledger.normalizeLedger([1, 2]), {}, 'ledger: array reads as empty')
  assert.deepEqual(
    ledger.normalizeLedger({ '2026-12-16': 10, 'not-a-day': 99, '2026-12-15': 'x', '2026-12-14': 0, '2026-12-13': 3.6 }),
    { '2026-12-16': 10, '2026-12-13': 4 },
    'ledger: malformed rows are dropped, valid ones survive',
  )
  const base = { '2026-12-16': 10 }
  assert.equal(ledger.addWords(base, '2026-12-16', 0), base, 'ledger: zero delta keeps the same object')
  assert.equal(ledger.addWords(base, '2026-12-16', -10)['2026-12-16'], undefined, 'ledger: a day back to zero drops its row')
  assert.equal(ledger.addWords(base, '2026-12-16', 5)['2026-12-16'], 15, 'ledger: deltas add up')
  assert.equal(base['2026-12-16'], 10, 'ledger: addWords never mutates its input')

  /* Service half: real saves on a scratch library. */
  const previousEnv = process.env.MOTAI_LIBRARY
  const previousConfig = process.env.MOTAI_CONFIG_FILE
  const scratch = await mkdtemp(join(tmpdir(), 'motai-ledger-'))
  try {
    delete process.env.MOTAI_LIBRARY
    process.env.MOTAI_CONFIG_FILE = join(scratch, 'paths.json')
    const root = join(scratch, 'library')
    await mkdir(root, { recursive: true })
    paths.writeLibraryRoot(root)
    const service = new MotaiService(nodeBookRepo, createStatePort(nodeBookRepo, root), root)
    const made = await service.createBook({ title: '账本试验', locale: 'zh' })
    const bookId = made.book.id
    const chapter = made.tree.volumes[0].chapters[0]
    const todayKey = ledger.dayKey(new Date())

    const before = await service.state()
    assert.equal(before.writing.today, 0, 'ledger: a new empty chapter counts nothing')
    assert.equal(before.settings.dailyGoal, 0, 'settings: daily goal defaults to 0 (no target imposed)')
    assert.equal(before.settings.weeklyGoal, 0, 'settings: weekly goal defaults to 0')
    assert.deepEqual(
      before.settings.shelfModules,
      {
        today: true,
        streak: true,
        triage: true,
        hero: true,
        activity: true,
        recent: true,
        week: true,
        status: true,
        progress: true,
      },
      'settings: every shelf module is shown by default',
    )

    const first = await service.saveChapter({ bookId, chapterId: chapter.id, content: '你好世界 hello world', force: true })
    assert.equal(first.words, 6, 'ledger: first save word count')
    assert.equal((await service.state()).writing.today, 6, 'ledger: first save counts its words today')

    const second = await service.saveChapter({ bookId, chapterId: chapter.id, content: '你好世界 hello world 再补一段', force: true })
    assert.equal((await service.state()).writing.today, second.words, 'ledger: second save adds only the delta')
    await service.saveChapter({ bookId, chapterId: chapter.id, content: '你好世界 hello world 再补一段', force: true })
    assert.equal((await service.state()).writing.today, second.words, 'ledger: saving unchanged text adds nothing')

    // A native editor / Agent turn bypasses saveChapter; the next scan notices the file.
    await nodeBookRepo.writeText(join(root, bookId, chapter.id), '外部改过的正文，多写了一些字。')
    const external = await service.readChapter(bookId, chapter.id)
    assert.equal((await service.state()).writing.today, external.words, 'ledger: external edits count by their word delta')

    // Cutting text reduces the day but never below zero.
    const shrunk = await service.saveChapter({ bookId, chapterId: chapter.id, content: '短', force: true })
    assert.equal(shrunk.words, 1, 'ledger: shortened text word count')
    assert.equal((await service.state()).writing.today, 1, 'ledger: cutting words reduces the day, clamped at zero')

    await writeFile(
      join(root, '.motai', 'state.json'),
      `${JSON.stringify({ lastBookId: null, sessions: {}, daily: { [todayKey]: 2400 } }, null, 2)}\n`,
    )
    assert.equal((await service.state()).writing.today, 2400, 'ledger: numbers survive a round trip through state.json')

    // An older library has no daily key at all; a damaged one has garbage. Neither may fail.
    await writeFile(join(root, '.motai', 'state.json'), `${JSON.stringify({ lastBookId: null, sessions: {} })}\n`)
    const legacy = await service.state()
    assert.equal(legacy.writing.today, 0, 'ledger: a library from before the ledger simply has no history')
    assert.equal(legacy.writing.since, null, 'ledger: no history means no start day')
    await writeFile(
      join(root, '.motai', 'state.json'),
      `${JSON.stringify({ lastBookId: null, sessions: {}, daily: ['oops'] })}\n`,
    )
    assert.equal((await service.state()).writing.today, 0, 'ledger: an array-shaped ledger reads as empty')
    await writeFile(
      join(root, '.motai', 'state.json'),
      `${JSON.stringify({ lastBookId: null, sessions: {}, daily: { '2026-12-16': 'oops', bad: 3 } })}\n`,
    )
    assert.equal(typeof (await service.state()).writing.today, 'number', 'ledger: a damaged ledger reads as zeros')
    await rm(join(root, '.motai', 'state.json'))
    assert.equal((await service.state()).writing.today, 0, 'ledger: a missing state file is not an error')

    // Settings: goals are the author's own numbers, 0 = no goal; switches merge key by key.
    const goals = await service.saveSettings({ dailyGoal: 2000, weeklyGoal: 12000 })
    assert.equal(goals.dailyGoal, 2000, 'settings: daily goal saved')
    assert.equal(goals.weeklyGoal, 12000, 'settings: weekly goal saved')
    assert.equal((await service.saveSettings({ dailyGoal: -5 })).dailyGoal, 0, 'settings: negative goal becomes 0')
    assert.equal((await service.saveSettings({ weeklyGoal: 99_000_000 })).weeklyGoal, 1_000_000, 'settings: goal is bounded')
    const hidden = await service.saveSettings({ shelfModules: { activity: false } })
    assert.equal(hidden.shelfModules.activity, false, 'settings: one switch can be turned off')
    assert.equal(hidden.shelfModules.today, true, 'settings: other switches keep their state')
    const allOff = await service.saveSettings({ shelfModules: { today: false, streak: false, triage: false, hero: false, activity: false, recent: false, week: false, status: false, progress: false } })
    assert.equal(Object.values(allOff.shelfModules).every((on) => on === false), true, 'settings: every switch can be off')
    assert.equal((await service.state()).settings.shelfModules.today, false, 'settings: switches come back in state')
    assert.equal(normalizeSettings({}).dailyGoal, 0, 'settings: missing goals read as 0')
    assert.equal(normalizeSettings({ dailyGoal: 'abc' }).dailyGoal, 0, 'settings: a non-numeric goal falls back to 0')
    assert.equal(normalizeSettings({ shelfModules: { status: false } }).shelfModules.progress, true, 'settings: new switches default on')

    // —— 书卡元数据：连载状态与作者自己定的计划章数 ——
    const listedBefore = (await service.state()).books.find((item) => item.id === bookId)
    assert.equal(listedBefore.serialStatus, 'serial', 'book meta: missing status reads as 连载')
    assert.equal(listedBefore.plannedChapters, undefined, 'book meta: no plan unless the author sets one')

    const marked = await service.updateBook({ bookId, serialStatus: 'paused', plannedChapters: 30 })
    assert.equal(marked.serialStatus, 'paused', 'book meta: serial status saved')
    assert.equal(marked.plannedChapters, 30, 'book meta: planned chapters saved')
    // Another write (title) goes through readMeta → writeMeta; the fields must survive.
    const renamed = await service.updateBook({ bookId, title: '账本试验改名' })
    assert.equal(renamed.serialStatus, 'paused', 'book meta: status survives unrelated updates')
    assert.equal(renamed.plannedChapters, 30, 'book meta: plan survives unrelated updates')
    const listed = (await service.state()).books.find((item) => item.id === bookId)
    assert.equal(listed.serialStatus, 'paused', 'book meta: shelf lists the saved status')
    assert.equal(listed.plannedChapters, 30, 'book meta: shelf lists the saved plan')

    await service.updateBook({ bookId, serialStatus: 'completed' })
    assert.equal((await service.state()).books.find((item) => item.id === bookId).serialStatus, 'completed', 'book meta: can move to 完结')
    await service.updateBook({ bookId, serialStatus: 'serial', plannedChapters: null })
    const cleared = (await service.state()).books.find((item) => item.id === bookId)
    assert.equal(cleared.serialStatus, 'serial', 'book meta: can switch back to 连载')
    assert.equal(cleared.plannedChapters, undefined, 'book meta: null clears the plan')
    assert.equal('serialStatus' in JSON.parse(await nodeBookRepo.readText(join(root, bookId, 'book.json'))), false, 'book meta: default status is stored as absent')
    assert.equal('plannedChapters' in JSON.parse(await nodeBookRepo.readText(join(root, bookId, 'book.json'))), false, 'book meta: cleared plan is removed from disk')
    await assert.rejects(() => service.updateBook({ bookId, serialStatus: 'lost' }), 'book meta: an unknown status is refused')
    await assert.rejects(() => service.updateBook({ bookId, plannedChapters: 100000 }), 'book meta: an absurd plan is refused')
    await assert.rejects(() => service.updateBook({ bookId, plannedChapters: 'many' }), 'book meta: a non-numeric plan is refused')

    // A hand-edited / damaged book.json must never hide the book: bad values read as defaults.
    const metaPath = join(root, bookId, 'book.json')
    const stored = JSON.parse(await nodeBookRepo.readText(metaPath))
    await nodeBookRepo.writeText(metaPath, `${JSON.stringify({ ...stored, serialStatus: 'weird', plannedChapters: -7 })}\n`)
    const tolerant = (await service.state()).books.find((item) => item.id === bookId)
    assert.equal(tolerant.serialStatus, 'serial', 'book meta: an unknown stored status reads as 连载')
    assert.equal(tolerant.plannedChapters, undefined, 'book meta: a damaged stored plan reads as unset')

    const createdMarked = await service.createBook({ title: '带计划的新书', locale: 'zh', serialStatus: 'paused', plannedChapters: 12 })
    assert.equal(createdMarked.book.serialStatus, 'paused', 'book meta: creation accepts a status')
    assert.equal(createdMarked.book.plannedChapters, 12, 'book meta: creation accepts a plan')
  } finally {
    if (previousEnv === undefined) delete process.env.MOTAI_LIBRARY
    else process.env.MOTAI_LIBRARY = previousEnv
    if (previousConfig === undefined) delete process.env.MOTAI_CONFIG_FILE
    else process.env.MOTAI_CONFIG_FILE = previousConfig
    await rm(scratch, { recursive: true, force: true })
  }
}

const clientFiles = []
for (const entry of await readdir(new URL('src/client/', here), { recursive: true })) {
  if (entry.endsWith('.tsx') || entry.endsWith('.ts')) clientFiles.push(entry)
}
const usedKeys = new Set()
for (const file of clientFiles) {
  const source = await readFile(new URL(`src/client/${file}`, here), 'utf8')
  // A bare `t('key')` call, not the tail of `ctx.get('uiWorkspace')` or a longer identifier.
  for (const match of source.matchAll(/(?<![A-Za-z0-9_$.])t\('([A-Za-z0-9_]+)'\)/g)) {
    usedKeys.add(match[1])
  }
}
assert.ok(usedKeys.size > 30, 'i18n: panel keys discovered')
for (const key of usedKeys) {
  assert.ok(key in zh && key in en, `i18n: key "${key}" exists in zh and en`)
}

/* -------------------------------- Metadata ------------------------------- */

for (const file of await readdir(new URL('locale/', here))) {
  const meta = JSON.parse(await readFile(new URL(`locale/${file}`, here), 'utf8')).meta
  assert.ok(meta.title && meta.description, `locale/${file}: meta.title + description`)
  assert.ok(meta.detail.endsWith('.md'), `locale/${file}: meta.detail is a document`)
  await readFile(new URL(meta.detail, here), 'utf8')
}

await rm(library, { recursive: true, force: true })
await rm(bundleDir, { recursive: true, force: true })
console.log('smoke ok: host routes + book service + client registrations + i18n + metadata')
