/**
 * Install-free smoke check for both halves.
 *
 * The DSH Web page supplies `window.__ModuleLoader__` and the React module table;
 * here we stub exactly those two seams, then assert the registration options that
 * the design depends on. This catches a broken build before installing a bundle
 * that would otherwise fail silently in a slot.
 */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { readdir } from 'node:fs/promises'
import vm from 'node:vm'
import { transform } from 'esbuild'

const here = new URL('..', import.meta.url)

/* ---------------------------------- Host --------------------------------- */

const host = await import(new URL('index.js', here))
assert.equal(typeof host.apply, 'function', 'host: apply export')
assert.deepEqual(host.inject, ['connection'], 'host: inject export')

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
  assert.deepEqual(
    [...byPath.keys()].sort(),
    ['/api/motai/health', '/api/motai/ping', '/api/motai/state'],
    'host: route paths',
  )
  for (const route of registered) {
    assert.ok(route.path.startsWith('/api/'), `host: ${route.path} below /api`)
    assert.ok(Array.isArray(route.methods) && route.methods.length > 0, 'host: methods')
    assert.ok(['buffered', 'streaming'].includes(route.requestBody), 'host: requestBody')
    assert.equal(typeof route.fetch, 'function', 'host: fetch handler')
  }
  assert.deepEqual(byPath.get('/api/motai/ping').methods, ['POST'], 'host: ping verb')

  const health = await byPath.get('/api/motai/health').fetch(new Request('http://local/api/motai/health'))
  const healthBody = await health.json()
  assert.equal(healthBody.ok, true, 'host: health ok')
  assert.equal(healthBody.data.capabilities.storageDomain, true, 'host: capability probe')

  const ping = await byPath
    .get('/api/motai/ping')
    .fetch(new Request('http://local/api/motai/ping', { method: 'POST', body: 'hello' }))
  assert.deepEqual(await ping.json(), { ok: true, data: { method: 'POST', bytes: 5 } })

  assert.equal(disposed.length, 0, 'host: registration held until cleanup')
}

/* --------------------------------- Client -------------------------------- */

const clientCode = await readFile(new URL('client.js', here), 'utf8')
assert.ok(
  clientCode.includes('window.__ModuleLoader__.load('),
  'client: registers through __ModuleLoader__',
)
assert.ok(clientCode.includes("id: '@local/motai'"), 'client: factory id matches package')

const React = {
  createElement: () => null,
  Fragment: 'Fragment',
  useReducer: () => [0, () => {}],
  useEffect: () => {},
  useCallback: (fn) => fn,
  useState: () => [null, () => {}],
}

let registration
const sandbox = {
  window: { __ModuleLoader__: { load: (value) => (registration = value) } },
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
  for (const [id, dict] of Object.entries(dicts)) {
    assert.ok(dict.title && dict.subtitle, `client: ${id} dictionary keys`)
  }
}

/* -------------------------------- Copy keys ------------------------------ */

// Load the TS dictionary without a second build step, then prove the panel never
// asks for a key the dictionaries lack (a silent `undefined` in the UI otherwise).
const i18nSource = await readFile(new URL('src/client/i18n.ts', here), 'utf8')
const i18nJs = (await transform(i18nSource, { loader: 'ts', format: 'esm' })).code
const { zh, en, dict } = await import(
  `data:text/javascript;base64,${Buffer.from(i18nJs).toString('base64')}`
)
assert.deepEqual(Object.keys(dict).sort(), ['en', 'zh'], 'i18n: zh + en baseline')
assert.deepEqual(Object.keys(zh).sort(), Object.keys(en).sort(), 'i18n: key parity')

const panelSource = await readFile(new URL('src/client/panel.tsx', here), 'utf8')
const usedKeys = new Set(
  [...panelSource.matchAll(/t\('([A-Za-z0-9_]+)'\)/g)].map((match) => match[1]),
)
assert.ok(usedKeys.size > 10, 'i18n: panel keys discovered')
// Keys reached through SPIKE_ORDER / STATUS_KEY rather than a literal `t('…')`.
const dynamicKeys = [
  's1',
  's2',
  's3',
  's4',
  's5',
  's6',
  'statusOk',
  'statusPending',
  'statusUnverified',
]
for (const key of [...usedKeys, ...dynamicKeys]) {
  assert.ok(key in zh && key in en, `i18n: panel key "${key}" exists in zh and en`)
}

/* -------------------------------- Metadata ------------------------------- */

for (const file of await readdir(new URL('locale/', here))) {
  const meta = JSON.parse(await readFile(new URL(`locale/${file}`, here), 'utf8')).meta
  assert.ok(meta.title && meta.description, `locale/${file}: meta.title + description`)
  assert.ok(meta.detail.endsWith('.md'), `locale/${file}: meta.detail is a document`)
  await readFile(new URL(meta.detail, here), 'utf8')
}

console.log('smoke ok: host routes + client registrations + locale metadata')
