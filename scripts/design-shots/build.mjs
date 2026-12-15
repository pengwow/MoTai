/**
 * Design shots: screenshots the REAL panel components (not a mock-up).
 *
 * Builds `harness.tsx` with the client sources attached, swaps the HTTP transport
 * for `api-stub.ts`, and renders six states in headless Chrome:
 * light/dark × shelf / editor / preview.
 *
 * Requirements: `npm i --no-save react react-dom` once (the plugin itself takes
 * React from the host's module table, so it is not a runtime dependency).
 *
 * Usage: node scripts/design-shots/build.mjs
 * Output: docs/assets/*.png（文档里引用的图都落在这里）
 */
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from '../../node_modules/esbuild/lib/main.js'

const here = dirname(fileURLToPath(import.meta.url))
const out = join(here, '..', '..', 'docs', 'assets')
/** 截图里的版本号取自 package.json，和发版 workflow 递增的是同一个数。 */
const VERSION = JSON.parse(readFileSync(join(here, '..', '..', 'package.json'), 'utf8')).version
/**
 * Demos and work-in-progress shots go to an ignored directory: they are large, only
 * a human looks at them, and they must not land in `docs/assets` (which the docs
 * reference and git keeps). `demo: true` or an explicit `width` marks one.
 */
const demo = join(here, '..', '..', 'docs', 'assets_demo')
const work = join(here, '..', '..', '.tmp', 'design-shots')
mkdirSync(work, { recursive: true })
mkdirSync(out, { recursive: true })
mkdirSync(demo, { recursive: true })

const STUB = join(here, 'api-stub.ts')
const here_ = here
/* A fresh profile per run: reusing one lets a lingering helper from the previous
 * shot hold the profile lock, and Chrome then exits non-zero with no screenshot. */
const profile = mkdtempSync(join(tmpdir(), 'motai-shots-'))

await build({
  entryPoints: [join(here, 'harness.tsx')],
  outfile: join(here, '..', '..', '.tmp', 'design-shots', 'bundle.js'),
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: ['es2020'],
  jsx: 'automatic',
  nodePaths: [join(here, 'node_modules')],
  logLevel: 'warning',
  define: { 'process.env.NODE_ENV': '"development"', __MOTAI_VERSION__: JSON.stringify(VERSION) },
  plugins: [
    {
      name: 'stub-api',
      setup(pluginBuild) {
        pluginBuild.onResolve({ filter: /^\.\.?\/api$/ }, (args) => {
          // Only the client half imports the transport; core/ has its own modules.
          if (args.importer.startsWith(join(here_, '..', '..', 'src', 'client'))) {
            return { path: STUB }
          }
          return undefined
        })
      },
    },
    {
      // `core/docs.ts`（stub 用它取标题）经 `core/layout.ts` 引了 `node:path`。
      // 截图只需要纯函数，不碰文件系统，所以给一个 POSIX 版 shim 让图能编出来。
      name: 'node-path-shim',
      setup(pluginBuild) {
        pluginBuild.onResolve({ filter: /^node:path$/ }, () => ({ path: 'node:path', namespace: 'shim' }))
        pluginBuild.onLoad({ filter: /.*/, namespace: 'shim' }, () => ({
          loader: 'js',
          contents: [
            "export const sep = '/'",
            "const parts = (p) => p.split('/')",
            "export const join = (...list) => list.filter((item) => item && item !== '.').join('/')",
            "export const basename = (p) => parts(p).pop() ?? ''",
            "export const dirname = (p) => parts(p).slice(0, -1).join('/')",
            "export const extname = (p) => { const b = basename(p); const i = b.lastIndexOf('.'); return i > 0 ? b.slice(i) : '' }",
          ].join('\n'),
        }))
      },
    },
  ],
})

const variants = [
  // Documented shots (docs/assets).
  { id: 'light-shelf', query: 'view=shelf' },
  // v2 layered layout: the same book rendered as a six-layer one, one shot per
  // tab that changed (设置 / 人物 / 情节 / 状态).
  { id: 'light-layer-world', query: 'view=project&layout=2&rail=world', demo: true },
  { id: 'light-layer-cast', query: 'view=project&layout=2&rail=cast', demo: true },
  { id: 'demo-cast-card', query: 'view=project&layout=2&rail=cast&doc=castcard', demo: true },
  { id: 'light-layer-state', query: 'view=project&layout=2&rail=state', demo: true },
  { id: 'light-layer-doc', query: 'view=project&layout=2&rail=world&doc=1&dark=1', demo: true },
  // 章号锚点：资料里写 ch-0002，读出来是「第 2 章」，悬浮带标题，点了切章。
  { id: 'light-layer-citations', query: 'view=project&layout=2&rail=plot&doc=plot', demo: true },
  { id: 'light-layer-citations-hover', query: 'view=project&layout=2&rail=plot&doc=plot&hover=1', demo: true },
  // The document pane's two modes, and the table rule (3 columns keep, 4 become cards).
  { id: 'light-doc-cards', query: 'view=project&layout=2&rail=plot&doc=plot', width: 1180, height: 860 },
  { id: 'light-doc-edit', query: 'view=project&layout=2&rail=world&doc=1&edit=1', width: 1180, height: 860 },
  // Pane proportions dragged out to the maximums (inspection shot, not a doc image).
  { id: 'light-pane-wide', query: 'view=project&layout=2&rail=plot&doc=plot&tree=300&railWidth=640', width: 1180, height: 900 },
  // First run: nothing written yet.
  { id: 'light-shelf-empty', query: 'view=shelf&empty=1', width: 1180, height: 720 },
  { id: 'dark-shelf-empty', query: 'view=shelf&empty=1&dark=1', width: 1180, height: 720 },
  // The repair strip: directories that hold a manuscript but cannot be listed.
  { id: 'light-shelf-broken', query: 'view=shelf&broken=1', width: 1180, height: 820 },
  { id: 'light-project', query: 'view=project' },
  { id: 'dark-shelf', query: 'view=shelf&dark=1', demo: true },
  { id: 'dark-project', query: 'view=project&dark=1' },
  { id: 'light-preview', query: 'view=project&preview=1', demo: true },
  { id: 'demo-icon-tip', query: 'view=project&iconTip=1', demo: true },
  { id: 'demo-chapter-menu', query: 'view=project&chapterMenu=1', demo: true },
  { id: 'demo-make-hint', query: 'view=project&makeHint=1', demo: true },
  { id: 'demo-editor-settings', query: 'view=project&editorMenu=1', demo: true },
  { id: 'demo-source-tip', query: 'view=project&iconTip=source', demo: true },
  { id: 'demo-source-view', query: 'view=project&source=1', demo: true },
  { id: 'demo-chapter-quote', query: 'view=project&chapterQuote=1', demo: true },
  { id: 'demo-settled-unlock', query: 'view=project&unlock=1', demo: true },
  { id: 'dark-preview', query: 'view=project&preview=1&dark=1', demo: true },
  { id: 'light-book', query: 'view=shelf&dialog=edit', demo: true },
  { id: 'dark-book', query: 'view=shelf&dialog=edit&dark=1', demo: true },
  // Layout regression shots: menus open, rail expanded, squeezed panel.
  { id: 'light-shelf-menu', query: 'view=shelf&menu=1', width: 1180, height: 720 },
  { id: 'light-rail-open', query: 'view=project&rail=1', width: 1180, height: 720 },
  // 左侧目录的三个 demo（只给人看，落 docs/assets_demo，不入库）。
  { id: 'demo-tree-current', query: 'view=project&dense=1', demo: true },
  // 目录折叠：整列收成书脊，和收起一卷的样子（入口都要一眼看到）。
  { id: 'light-tree-spine', query: 'view=project&treeCollapsed=1', demo: true },
  // 特大档：书脊的竖排标签不能断成两列（曾经在大字号下看起来像横排）。
  { id: 'light-tree-spine-xlarge', query: 'view=project&treeCollapsed=1&ui=xlarge', demo: true },
  { id: 'light-volume-folded', query: 'view=project&foldVolume=1', demo: true },
  { id: 'light-export-menu', query: 'view=project&export=1', width: 1180, height: 720 },
  { id: 'light-shelf-dismissed', query: 'view=shelf&menu=1&dismiss=1', width: 1180, height: 720 },
  { id: 'light-settings', query: 'view=settings', width: 1180, height: 720 },
  // 设置 → 通用：标准档与特大档（检查用，落 .tmp）。
  { id: 'light-appearance', query: 'view=settings', width: 1180, height: 1000 },
  { id: 'light-appearance-xlarge', query: 'view=settings&ui=xlarge', width: 1180, height: 1100 },
  { id: 'light-continue-jump', query: 'view=shelf&continue=1', width: 1180, height: 720 },
  { id: 'light-book-new', query: 'view=shelf&dialog=new', width: 1180, height: 800 },
  { id: 'light-book-edit', query: 'view=shelf&dialog=edit', width: 1180, height: 800 },
  // 选区浮条：划线之后手边的「编辑 / 引用」，以及两步之后的样子。
  { id: 'light-select-edit', query: 'view=project&select=1&edit=1', demo: true },
  { id: 'demo-select-edit-dark', query: 'view=project&select=1&edit=1&dark=1', demo: true },
  { id: 'light-select-quote', query: 'view=project&select=1&quote=1', demo: true },
  { id: 'light-search-panel', query: 'view=project&search=1' },
  { id: 'light-search-bar', query: 'view=project&search=1&jump=1' },
  { id: 'light-search-docs', query: 'view=project&search=1&scope=docs', demo: true },
  // 识别运行态：四步 + 当前动作；再过 90 秒没有动静会变琥珀。
  { id: 'light-analysis-running', query: 'view=project&layout=2&rail=cast&analysis=1', demo: true },
  { id: 'light-analysis-stale', query: 'view=project&layout=2&rail=cast&analysis=1&analysisStale=1', demo: true },
  // 会话在等你：`ask_user_question` 的同一道题，摆在输入栏上（左）与识别面板里（右）。
  { id: 'light-pending-question', query: 'view=project&pending=writing', demo: true },
  { id: 'light-analysis-pending', query: 'view=project&layout=2&rail=cast&analysis=1&pending=analysis', demo: true },
  // 输入栏：引了一条原文、打了要求，发送按钮亮起来（定稿章先改回草稿，看到的是续写）。
  { id: 'light-composer-send', query: 'view=project&draft=1&select=1&quote=1&compose=把这段的冷写实一点', demo: true },
  // 输入栏本身：窄而矮的窗口只留下这一条卡片（进 .tmp，裁好再放进文档）。
  { id: 'light-composer-send-card', query: 'view=project&draft=1&select=1&quote=1&compose=把这段的冷写实一点', width: 760, height: 300 },
  { id: 'light-composer-next-card', query: 'view=project', width: 760, height: 300 },
  { id: 'light-composer-queue-card', query: 'view=project&draft=1&hold=1&queue=1', width: 760, height: 300 },
  // Selected text, both palettes: the dark one has to stay readable.
  { id: 'light-select', query: 'view=project&select=1', width: 1180, height: 720 },
  { id: 'dark-select', query: 'view=project&select=1&dark=1', width: 1180, height: 720 },
  // 图片模型：设置页那一节（已配置 / 未配置），以及编辑器里出图前后的表单。
  { id: 'demo-settings-image', query: 'view=settings&image=ready', width: 1180, height: 1500, demo: true },
  { id: 'demo-settings-image-none', query: 'view=settings&image=none', width: 1180, height: 1500, demo: true },
  { id: 'demo-book-ai-done', query: 'view=shelf&dialog=edit&image=ready&ai=done', width: 1180, height: 900, demo: true },
  { id: 'demo-book-ai-none', query: 'view=shelf&dialog=edit&image=none', width: 1180, height: 900, demo: true },
]

for (const v of variants) {
  const html = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8" />
<style>html,body{margin:0;height:100%;background:#fff}#root{height:100%}</style>
</head><body><div id="root"></div>
<script>window.__HARNESS_QUERY__ = ${JSON.stringify(v.query)}</script>
<script src="bundle.js"></script>
</body></html>`
  writeFileSync(join(here, '..', '..', '.tmp', 'design-shots', `${v.id}.html`), html, 'utf8')
}

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
/** Headless Chrome is flaky right after another instance exits; one retry is enough. */
function shoot(v) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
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
        '--virtual-time-budget=4000',
        '--force-device-scale-factor=2',
        `--window-size=${v.width ?? 1440},${v.height ?? 900}`,
        `--user-data-dir=${profile}`,
        `--screenshot=${join(v.demo === true || v.width ? demo : out, `${v.id}.png`)}`,
        `file://${join(here_, '..', '..', '.tmp', 'design-shots', `${v.id}.html`)}`,
      ],
      { encoding: 'utf8' },
    )
    if (r.status === 0) return true
  }
  return false
}

/** `ONLY=light-shelf,dark-project` re-shoots a subset while iterating on one design. */
const only = (process.env.ONLY ?? '')
  .split(',')
  .map((id) => id.trim())
  .filter((id) => id.length > 0)
const picked = only.length === 0 ? variants : variants.filter((v) => only.includes(v.id))
if (picked.length === 0) {
  console.error(`design-shots: ONLY 没有匹配的变体：${process.env.ONLY}`)
  process.exit(1)
}
for (const v of picked) {
  console.log(`${shoot(v) ? 'ok  ' : 'FAIL'} ${v.id}`)
}
rmSync(profile, { recursive: true, force: true })
