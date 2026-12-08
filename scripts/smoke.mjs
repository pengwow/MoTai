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
import { mkdtemp, readFile, readdir, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import vm from 'node:vm'
import { build, transform } from 'esbuild'

const here = new URL('..', import.meta.url)
const repoRoot = new URL('.', here).pathname.replace(/\/$/, '')

const library = await mkdtemp(join(tmpdir(), 'motai-smoke-'))
process.env.MOTAI_LIBRARY = join(library, 'library')

/* ---------------------------------- Host --------------------------------- */

const host = await import(new URL('index.js', here))
assert.equal(typeof host.apply, 'function', 'host: apply export')
assert.deepEqual([...host.inject], ['connection'], 'host: inject export')

const expectedRoutes = [
  '/api/motai/book/create',
  '/api/motai/book/delete',
  '/api/motai/book/open',
  '/api/motai/book/tree',
  '/api/motai/book/update',
  '/api/motai/chapter',
  '/api/motai/chapter/create',
  '/api/motai/chapter/delete',
  '/api/motai/chapter/rename',
  '/api/motai/chapter/save',
  '/api/motai/chapter/status',
  '/api/motai/health',
  '/api/motai/session/open',
  '/api/motai/state',
]

{
  const registered = []
  const disposed = []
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
    get: (name) => name === 'storageDomain' || name === 'tools',
  }
  host.apply(ctx)

  const byPath = new Map(registered.map((route) => [route.path, route]))
  assert.deepEqual([...byPath.keys()].sort(), expectedRoutes, 'host: route set')
  for (const route of registered) {
    assert.ok(route.path.startsWith('/api/'), `host: ${route.path} below /api`)
    assert.deepEqual([...route.methods], [route.path.endsWith('/tree') ||
      route.path.endsWith('/chapter') ||
      route.path.endsWith('/health') ||
      route.path.endsWith('/state')
      ? 'GET'
      : 'POST'], `host: ${route.path} verb`)
    assert.equal(route.requestBody, 'buffered', 'host: requestBody')
  }

  const health = await byPath
    .get('/api/motai/health')
    .fetch(new Request('http://local/api/motai/health'))
  const healthBody = await health.json()
  assert.equal(healthBody.ok, true, 'host: health ok')
  assert.equal(healthBody.data.capabilities.storageDomain, true, 'host: capability probe')
  assert.equal(healthBody.data.libraryRoot, process.env.MOTAI_LIBRARY, 'host: library root')
  assert.equal(healthBody.data.spikes.S3, 'ok', 'host: S3 reported ok')

  const stateRoute = await byPath
    .get('/api/motai/state')
    .fetch(new Request('http://local/api/motai/state'))
  const stateBody = await stateRoute.json()
  assert.equal(stateBody.ok, true, 'host: state ok')
  assert.deepEqual(stateBody.data.books, [], 'host: empty library')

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

  assert.equal(disposed.length, 0, 'host: registration held until cleanup')
}

/* ------------------------------ Book service ----------------------------- */

const bundleDir = join(repoRoot, '.tmp', 'smoke')
await build({
  entryPoints: {
    service: join(repoRoot, 'src/core/service.ts'),
    layout: join(repoRoot, 'src/core/layout.ts'),
    repo: join(repoRoot, 'src/host/repo.ts'),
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
const { MotaiService } = await import(pathToFileURL(join(bundleDir, 'service.js')).href + stamp)
const { nodeBookRepo } = await import(pathToFileURL(join(bundleDir, 'repo.js')).href + stamp)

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
  assert.ok(await readFile(join(bookDir, 'book.json'), 'utf8'), 'service: book.json written')
  assert.ok(await readFile(join(bookDir, 'setting/outline.md'), 'utf8'), 'service: outline template')
  assert.ok(await readFile(join(bookDir, '.gitignore'), 'utf8'), 'service: gitignore')
  assert.equal(savedState.lastBookId, bookId, 'service: lastBookId recorded')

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

  const updated = await service.updateBook({ bookId, title: '改名后的书' })
  assert.equal(updated.title, '改名后的书', 'service: book rename')
  assert.equal((await service.listBooks())[0].title, '改名后的书', 'service: list reflects rename')

  await service.deleteBook(bookId)
  assert.equal(await stat(bookDir).then(() => true).catch(() => false), false, 'service: directory removed')
  assert.equal((await service.listBooks()).length, 0, 'service: list after delete')
  assert.equal(savedState.lastBookId, null, 'service: lastBookId cleared')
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
  for (const tool of ['motai_book', 'motai_structure', 'motai_context']) {
    assert.ok(sections[0].text.includes(tool), `preset: protocol mentions ${tool}`)
  }

  assert.deepEqual(
    tools.map((tool) => tool.name).sort(),
    ['motai_book', 'motai_context', 'motai_structure'],
    'preset: three tools registered',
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
  assert.ok(outline.content.includes('# 大纲'), 'preset: context outline template')

  const style = await tool('motai_context').execute({ action: 'read', bookId, doc: 'style' }, owner)
  assert.equal(style.found, false, 'preset: missing style doc reads as absent')

  const appended = await tool('motai_context').execute(
    { action: 'append', bookId, doc: 'progress', text: '- 第一章已完稿（800 字）' },
    owner,
  )
  assert.equal(appended.appended, true, 'preset: context append')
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
}

/* --------------------------------- Client -------------------------------- */

const clientCode = await readFile(new URL('client.js', here), 'utf8')
assert.ok(
  clientCode.includes('window.__ModuleLoader__.load('),
  'client: registers through __ModuleLoader__',
)
assert.ok(clientCode.includes("id: '@local/motai'"), 'client: factory id matches package')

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
assert.equal(registration.id, '@local/motai', 'client: registration id')
assert.deepEqual(
  [...clientExports.inject],
  ['slots', 'locale', 'layout'],
  'client: service inject list',
)

{
  const slots = []
  const locales = []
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
