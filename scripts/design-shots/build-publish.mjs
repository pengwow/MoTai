/**
 * Publish desk design shots.
 *
 * Builds `publish-harness.tsx` (real `MotaiPanel` + prototype overlay) against the
 * fake transport, then screenshots it in headless Chrome. The images land in
 * `docs/specs/images/`, next to the publish design doc.
 *
 * Usage: node scripts/design-shots/build-publish.mjs
 * Requires: scripts/design-shots/node_modules/react + react-dom (already used by
 * `build.mjs`; run `npm i --no-save react react-dom` inside scripts/design-shots
 * if missing), and Google Chrome.
 */
import { spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from '../../node_modules/esbuild/lib/main.js'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..', '..')
const work = join(root, '.tmp', 'design-shots')
const out = join(root, 'docs', 'specs', 'images')
mkdirSync(work, { recursive: true })
mkdirSync(out, { recursive: true })

const STUB = join(here, 'api-stub.ts')

await build({
  entryPoints: [join(here, 'publish-harness.tsx')],
  outfile: join(work, 'publish-bundle.js'),
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: ['es2020'],
  jsx: 'automatic',
  nodePaths: [join(here, 'node_modules')],
  logLevel: 'warning',
  define: { 'process.env.NODE_ENV': '"development"' },
  plugins: [
    {
      name: 'stub-api',
      setup(pluginBuild) {
        pluginBuild.onResolve({ filter: /^\.\.?\/api$/ }, (args) => {
          if (args.importer.startsWith(join(root, 'src', 'client'))) return { path: STUB }
          return undefined
        })
      },
    },
  ],
})

const stamp = Date.now()

const variants = [
  { id: '2026-12-09-publish-queue', tab: 'queue' },
  { id: '2026-12-09-publish-plan', tab: 'plan' },
  { id: '2026-12-09-publish-settings', tab: 'settings' },
  { id: '2026-12-09-publish-queue-dark', tab: 'queue', dark: true },
  { id: '2026-12-09-publish-ledger', tab: 'ledger' },
]

for (const variant of variants) {
  const query = `view=project&tab=${variant.tab}${variant.dark ? '&dark=1' : ''}`
  const html = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8" />
<style>html,body{margin:0;height:100%;overflow:hidden;background:#fff}#root{height:100%}</style>
</head><body><div id="root"></div>
<script>window.__HARNESS_QUERY__ = ${JSON.stringify(query)}</script>
<script src="publish-bundle.js?v=${stamp}"></script>
</body></html>`
  writeFileSync(join(work, `${variant.id}.html`), html, 'utf8')
}

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
for (const variant of variants) {
  const r = spawnSync(
    CHROME,
    [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu',
      '--disable-breakpad',
      '--disable-crash-reporter',
      '--hide-scrollbars',
      '--no-first-run',
      '--disable-extensions',
      '--virtual-time-budget=6000',
      '--force-device-scale-factor=2',
      '--window-size=1440,900',
      `--user-data-dir=${join(work, `chrome-publish-${stamp}`)}`,
      `--screenshot=${join(out, `${variant.id}.png`)}`,
      `file://${join(work, `${variant.id}.html`)}`,
    ],
    { encoding: 'utf8' },
  )
  console.log(`${r.status === 0 ? 'ok  ' : 'FAIL'} ${variant.id}`)
  if (r.status !== 0) console.error(r.stderr)
}
