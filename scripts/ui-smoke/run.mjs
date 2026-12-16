/**
 * UI smoke runner: builds the scenario against the fake transport, then drives it
 * in headless Chrome once per flow and reads the assertions back out of the DOM.
 *
 * Why headless Chrome and not jsdom: the panel is CodeMirror + layout + CSS; the
 * bugs this guards (selection colour, stuck menus, disabled controls, receipt
 * placement) only exist once a browser has committed the DOM.
 *
 * Requirements: Chrome, and `npm i --no-save react react-dom` under
 * `scripts/design-shots` (the plugin itself takes React from the host).
 *
 * Usage: node scripts/ui-smoke/run.mjs
 *        CHROME=/path/to/chrome node scripts/ui-smoke/run.mjs
 */
import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from '../../node_modules/esbuild/lib/main.js'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..', '..')
const work = join(root, '.tmp', 'ui-smoke')
mkdirSync(work, { recursive: true })

const VERSION = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version
const CHROME =
  process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const STUB = join(here, '..', 'design-shots', 'api-stub.ts')

await build({
  entryPoints: [join(here, 'scenario.tsx')],
  outfile: join(work, 'bundle.js'),
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: ['es2020'],
  jsx: 'automatic',
  nodePaths: [join(here, '..', 'design-shots', 'node_modules')],
  logLevel: 'warning',
  define: { 'process.env.NODE_ENV': '"development"', __MOTAI_VERSION__: JSON.stringify(VERSION) },
  plugins: [
    {
      name: 'stub-api',
      setup(pluginBuild) {
        // Only the client half imports the transport; core/ has its own modules.
        pluginBuild.onResolve({ filter: /^\.\.?\/api$/ }, (args) => {
          if (args.importer.startsWith(join(root, 'src', 'client'))) return { path: STUB }
          return undefined
        })
        // `core/layout.ts` builds document paths with `node:path`, which the browser
        // half never reaches. The skeleton constants the stub reads are plain arrays,
        // so a `join` that only concatenates is enough here.
        pluginBuild.onResolve({ filter: /^node:path$/ }, () => ({
          path: 'node-path',
          namespace: 'shim',
        }))
        pluginBuild.onLoad({ filter: /.*/, namespace: 'shim' }, () => ({
          contents:
            "export const join = (...parts) => parts.filter((part) => part.length > 0).join('/');\nexport default { join };\n",
          loader: 'js',
        }))
      },
    },
  ],
})

/** One page per flow: module state and stub counters start clean every time. */
const cases = [
  { id: 'shelf', query: '' },
  { id: 'guide', query: '' },
  { id: 'guideSkip', query: '' },
  { id: 'guideHandOff', query: '' },
  { id: 'createFail', query: 'createfail=1' },
  { id: 'write', query: '' },
  { id: 'chapterMenu', query: '' },
  { id: 'settle', query: '' },
  { id: 'sync', query: 'sync=1' },
  { id: 'rewrite', query: '' },
  // 暗色主题：就地指令框不能在暗底上留一块白。
  { id: 'editDark', query: 'dark=1' },
  { id: 'quote', query: '' },
  { id: 'send', query: '' },
  { id: 'next', query: '' },
  // hold=1: the fake session keeps answers back until the case releases them.
  { id: 'search', query: '' },
  { id: 'queue', query: 'hold=1' },
  { id: 'held', query: 'hold=1&busy=1' },
  // 卸载再挂载（切界面）：桌面上的请求、草稿、选区都要原样回来。
  { id: 'deskRestore', query: 'hold=1' },
  { id: 'publish', query: '' },
  { id: 'make', query: '' },
  { id: 'makeDesk', query: '' },
  { id: 'makeText', query: '' },
  { id: 'makeJump', query: '' },
  { id: 'makeJumpStale', query: '' },
  // 面板 < 1080px 时检查器变抽屉、左索引收成按钮。
  { id: 'makeDrawer', query: '', width: 1024, height: 800 },
  { id: 'makeNew', query: '' },
  { id: 'settings', query: '' },
  // Narrow panel: the settings cards must go back to one column.
  { id: 'settingsNarrow', query: '', width: 900, height: 1000 },
  // 写作目标收在今日字数旁的齿轮弹窗里：校验、保存、取消、Esc 与书架回显。
  { id: 'goalsDialog', query: '' },
  // 书卡连载状态 / 章节进度：角标、进度文案与条宽、两个设置开关、编辑表单校验。
  { id: 'bookStatusProgress', query: '' },
  // 没有每日字数账本：活跃度地图显示整年的初始空格与零统计。
  { id: 'activityEmpty', query: 'ledger=none' },
  // 活跃度热力图的自绘悬停卡（深色、两行、即时出现、随格子更新、移开收起）。
  { id: 'heatTooltip', query: '' },
  // 连续写作七个圆点：同一张自绘深色提示卡，日期 + 星期 · 字数 / 没写 / 还没有记录。
  { id: 'streakTooltip', query: '' },
  // 书架第二拨自绘提示：目标说明、进度算式、继续写摘要、书卡进度、最近改动、近七日柱与周目标。
  { id: 'shelfTooltips', query: 'goals=1' },
  // Toolbar focus ring: theme accent for keyboard, nothing for pointer clicks.
  { id: 'focusRing', query: '' },
  // Settings → 通用: device-local type controls, editor hand-off, and reset.
  { id: 'appearance', query: '' },
  // 章头浮层：Aa（字号+行距）与 ⚙（整张编辑器设置），都写同一份本机偏好。
  { id: 'editorSettings', query: '' },
  // 通用 → 真的 reload 一次，验证偏好是从 localStorage 读回来的。
  { id: 'appearanceReload', query: '' },
  // 特大档: no clipped labels and no sideways scroll on the main pages.
  { id: 'xlarge', query: '' },
  { id: 'xlargeLayers', query: 'layout=2&analysisReady=1' },
  { id: 'library', query: '' },
  // Settings → 书骨架: the list, one edited template, and the bulk actions.
  { id: 'skeleton', query: 'layout=2' },
  { id: 'cover', query: '' },
  { id: 'modelEmpty', query: 'nomodels=1' },
  { id: 'empty', query: 'empty=1' },
  { id: 'broken', query: 'broken=1' },
  // A layered (v2) book: the rail tabs and the docs pane are new code paths.
  { id: 'layers', query: 'layout=2' },
  { id: 'resize', query: 'layout=2' },
  { id: 'analysis', query: 'layout=2' },
  { id: 'railStrip', query: '' },
  { id: 'analysisResult', query: 'layout=2&analysisReady=1' },
  // 会话的选择题：面板里答完，人还留在本章。
  { id: 'pending', query: 'pending=writing' },
  // 右栏现场：记忆里右栏开着、读着某篇资料，挂载后就该是这个样子。
  { id: 'restore', query: 'layout=2' },
  // 目录折叠：整列收成书脊、每卷单独收起，入口与回来的路都在。
  { id: 'treeFold', query: '' },
  // 特大档的书脊：竖排「目录」只能是一列，不能被大字号挤成横排。
  { id: 'xlargeTreeFold', query: '' },
  // AI 生成: dialog, running pane, preview/compare, apply, and the survived-draft bar.
  { id: 'docgen', query: 'layout=2' },
  { id: 'docgenConflict', query: 'layout=2&docgen=conflict' },
]

/** `CASE=search,appearance` runs a subset while iterating; CI runs everything. */
const only = (process.env.CASE ?? '')
  .split(',')
  .map((id) => id.trim())
  .filter((id) => id.length > 0)
const selected = only.length === 0 ? cases : cases.filter((item) => only.includes(item.id))
if (selected.length === 0) {
  console.error(`ui-smoke: CASE 没有匹配的流程：${process.env.CASE}`)
  process.exit(1)
}

for (const item of selected) {
  const html = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8" />
<title>ui-smoke ${item.id}</title>
<style>html,body{margin:0;height:100%;background:#fff}#root{height:100%}</style>
</head><body><div id="root"></div>
<pre id="ui-result" data-done="0" hidden></pre>
<script>window.__HARNESS_QUERY__ = ${JSON.stringify(item.query)}; window.__UI_CASE__ = ${JSON.stringify(item.id)}</script>
<script src="bundle.js"></script>
</body></html>`
  writeFileSync(join(work, `${item.id}.html`), html, 'utf8')
}

function extract(dom) {
  const match = /<pre id="ui-result"[^>]*>([A-Za-z0-9+/=]*)<\/pre>/.exec(dom)
  if (match === null || match[1].length === 0) return null
  try {
    return JSON.parse(Buffer.from(match[1], 'base64').toString('utf8'))
  } catch {
    return null
  }
}

let failures = 0
for (const item of selected) {
  const page = join(work, `${item.id}.html`)
  const run = spawnSync(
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
      // Long enough for the panel's 4s receipt poll to fire a few times.
      '--virtual-time-budget=40000',
      // Desktop width: the project view collapses its tree into a drawer below
      // 1000px, which would hide the controls this smoke clicks.
      `--window-size=${item.width ?? 1440},${item.height ?? 900}`,
      `--user-data-dir=${join(work, 'chrome')}`,
      '--dump-dom',
      `file://${page}`,
    ],
    { encoding: 'utf8', timeout: 180000, maxBuffer: 64 * 1024 * 1024 },
  )

  const result = run.stdout ? extract(run.stdout) : null
  if (result === null) {
    failures += 1
    console.log(`FAIL ${item.id} — 没有拿到断言结果`)
    if (run.error) console.log(`     ${run.error.message}`)
    if (run.stdout) console.log(`     dom ${run.stdout.length} bytes`)
    continue
  }
  if (!result.done) {
    failures += 1
    console.log(`FAIL ${item.id} — 页面没跑完（虚拟时间用尽）`)
    for (const check of result.results ?? []) {
      console.log(`     ${check.ok ? 'ok  ' : 'FAIL'} ${check.name}${check.detail ? ` — ${check.detail}` : ''}`)
    }
    continue
  }

  const bad = (result.results ?? []).filter((check) => !check.ok)
  if (bad.length > 0) failures += 1
  console.log(`${bad.length === 0 ? 'ok  ' : 'FAIL'} ${item.id} (${result.results.length} 项断言)`)
  for (const check of bad) {
    console.log(`     FAIL ${check.name}${check.detail ? ` — ${check.detail}` : ''}`)
  }
}

if (failures > 0) {
  console.error(`\nui-smoke: ${failures}/${selected.length} 个流程失败`)
  process.exit(1)
}
console.log(`\nui-smoke: ${selected.length} 个流程全部通过`)
