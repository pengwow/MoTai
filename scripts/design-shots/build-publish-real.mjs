/**
 * Screenshot the implemented publish desk through the real panel.
 *
 * Output goes to `.tmp/publish-real/` so the design-doc images stay untouched
 * until a shot is reviewed.
 */
import { spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from '../../node_modules/esbuild/lib/main.js'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..', '..')
const work = join(root, '.tmp', 'publish-real')
const out = work
mkdirSync(work, { recursive: true })

await build({
  entryPoints: [join(here, 'publish-real.tsx')],
  outfile: join(work, 'bundle.js'),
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
          if (args.importer.startsWith(join(root, 'src', 'client'))) return { path: join(here, 'api-stub.ts') }
          return undefined
        })
      },
    },
  ],
})

const stamp = Date.now()
const variants = [
  { id: 'queue', tab: 'queue' },
  { id: 'plan', tab: 'plan' },
  { id: 'ledger', tab: 'ledger' },
  { id: 'settings', tab: 'settings' },
  { id: 'queue-dark', tab: 'queue', dark: true },
]

for (const variant of variants) {
  const query = `view=project&tab=${variant.tab}${variant.dark ? '&dark=1' : ''}`
  const html = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8" />
<style>html,body{margin:0;height:100%;overflow:hidden;background:#fff}#root{height:100%}</style>
</head><body><div id="root"></div>
<script>window.__HARNESS_QUERY__ = ${JSON.stringify(query)}</script>
<script src="bundle.js?v=${stamp}"></script>
</body></html>`
  writeFileSync(join(work, `${variant.id}.html`), html, 'utf8')
}

const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
for (const variant of variants) {
  const result = spawnSync(
    chrome,
    [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu',
      '--disable-breakpad',
      '--disable-crash-reporter',
      '--hide-scrollbars',
      '--no-first-run',
      '--disable-extensions',
      '--virtual-time-budget=7000',
      '--force-device-scale-factor=2',
      '--window-size=1440,900',
      `--user-data-dir=${join(work, `chrome-${stamp}`)}`,
      `--screenshot=${join(out, `${variant.id}.png`)}`,
      `file://${join(work, `${variant.id}.html`)}`,
    ],
    { encoding: 'utf8' },
  )
  console.log(`${result.status === 0 ? 'ok  ' : 'FAIL'} ${variant.id}`)
  if (result.status !== 0) console.error(result.stderr)
}
