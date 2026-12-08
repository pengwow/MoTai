/**
 * 墨台前端「展现样式」demo 生成器 —— 浅色 / 深色两套色板，一套设计语言。
 *
 * 结构上只有两层：
 *   baseTokens  排版、度量、圆角（两种模式完全相同）
 *   modes[].vars 颜色（唯一的差异来源）
 *
 * 也就是说：换主题 = 换一个 :root 变量块，组件 CSS 一行都不用改。
 *
 * 用法：node docs/styles-demo/build.mjs
 * 产物：docs/styles-demo/html/*.html、docs/styles-demo/png/*.png
 */
import { spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const outHtml = join(here, 'html')
const outPng = join(here, 'png')
mkdirSync(outHtml, { recursive: true })
mkdirSync(outPng, { recursive: true })

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const W = 1440
const H = 900

/* ------------------------------------------------------------------ 文案 */

const PROSE = [
  '雨停的时候，江烬正蹲在灯柱底下数铜板。他数到第七个，指腹摸到一枚豁了口子的，便把它翻过来对着天看——缺口里没有光，只有一层薄灰。',
  '“又是豁的。”老瞎子在他背后开口，声音像砂纸擦过木头，“你爹当年也这么数，数到第七个就停，说剩下的留着买灯油。”',
  '江烬没接话。他把铜板一枚枚码回掌心，指节抵着掌纹，像在按住什么东西不让它跳出来。',
  '巷口那盏天灯忽地一暗，又亮起来。亮得比方才更白，白得把青石板照出骨头的颜色。江烬抬头去看，眼里映着那一豆火，忽然觉得后颈发凉。',
  '老瞎子伸手按住他的肩：“别看了。灯会数到第七盏就有人来。”',
]

const BOOKS = [
  { title: '长夜灯行', meta: '无籍客 · 2 章 · 7,400 字', when: '今天 15:57', action: '继续写', on: true },
  { title: '望春台', meta: '无籍客 · 18 章 · 9.2 万字', when: '3 天前', action: '打开' },
  { title: '旧港的灯', meta: '无籍客 · 未开篇', when: '昨天', action: '打开', empty: true },
]

const RECENT = [
  ['长夜灯行', '第一盏灯', '4,012', '12 分钟前', 2],
  ['望春台', '春宴散', '6,880', '昨天 22:41', 18],
  ['长夜灯行', '无籍', '3,388', '昨天 01:07', 1],
  ['望春台', '柳浪', '5,204', '前天 23:12', 17],
  ['望春台', '灯影', '4,915', '12 月 5 日', 16],
  ['望春台', '春宴', '3,102', '12 月 3 日', 15],
  ['长夜灯行', '夜瘾', '草稿', '12 月 4 日', 3],
]

/* ------------------------------------------------- 排版 / 度量（两种模式共用） */

const baseTokens = `
  --sans: "Hiragino Sans GB", "Heiti SC", "STHeiti", -apple-system, sans-serif;
  --serif: "Songti SC", "STSong", "Times New Roman", serif;
  --mono: "SF Mono", Menlo, monospace;

  --fs: 13px; --bar-h: 48px; --pad-page: 52px; --shelf-pad-top: 32px;
  --h2: 23px; --brand-ls: .1em;
  --r-lg: 14px; --r: 12px; --r-sm: 8px; --r-xs: 6px;

  --tree-w: 234px; --measure: 604px; --paper-pad: 58px;
  --h1: 25px; --h1-gap: 14px; --h1-sub: 12px;
  --body: 17.5px; --body-lh: 2.05; --p-gap: .58em; --indent: 2em; --body-ls: .015em;
`

/* ------------------------------------------------------------------ 色板 */

const modes = [
  {
    id: 'light',
    label: '浅色',
    hint: '米白纸底 · 朱砂只用于动作与选中',
    covers: [
      'linear-gradient(140deg, #82708a 0%, #5f5069 100%)',
      'linear-gradient(140deg, #7d9483 0%, #5b7363 100%)',
      '',
    ],
    vars: {
      '--bg': '#fcfaf5',
      '--bg-sunken': '#f6f2e8',
      '--bar-bg': '#fcfaf5',
      '--tree-bg': '#f8f4ea',
      '--doc-bg': '#fffdf9',
      '--rail-bg': '#f8f4ea',
      '--card-bg': '#fffdf8',
      '--drop-bg': 'rgba(255,255,255,.55)',
      '--kbd-bg': '#f4efe2',
      '--btn-bg': '#fffdf9',
      '--pill-bg': '#fffdf9',
      '--comp-bg': '#fffdf9',
      '--comp-line': '#dcd3bf',
      '--tab-on-bg': '#fffdf9',
      '--text': '#262119',
      '--text-2': '#6b6355',
      '--text-3': '#9a9182',
      '--body-color': '#2a241c',
      '--line': '#eae3d4',
      '--line-2': '#dcd3bf',
      '--accent': '#a8452f',
      '--on-accent': '#fff8f3',
      '--accent-line': '#d9b3a7',
      '--sel-bg': 'rgba(168,69,47,.16)',
      '--ok': '#4b7a5e',
      '--warn': '#96681d',
      '--warn-bg': '#fbf1dc',
      '--warn-line': '#ebd9b4',
      '--tag-bg': '#f2ecdd',
      '--ch-on-bg': '#f1ebdf',
      '--card-shadow': 'none',
      '--shadow-lift': '0 16px 40px rgba(70,52,26,.14)',
      '--mark': 'linear-gradient(135deg, #a8452f, #7a2e22)',
      '--mark-ring': 'none',
      '--cover-text': '#fdfbf5',
      '--cover-ring': 'inset 0 0 0 1px rgba(255,255,255,.28)',
      '--bar-fill': '#e9e2d3',
    },
    extra: `
.app::after {
  content: ''; position: absolute; inset: 0; pointer-events: none; z-index: 1;
  background: radial-gradient(900px 520px at 50% -10%, rgba(196,150,96,.10), transparent 70%);
}`,
  },
  {
    id: 'dark',
    label: '深色',
    hint: '暖墨底 · 同上排版，只是把纸换成夜里',
    covers: [
      'linear-gradient(140deg, #34304a 0%, #201f31 100%)',
      'linear-gradient(140deg, #23403a 0%, #16261f 100%)',
      '',
    ],
    vars: {
      '--bg': '#14110e',
      '--bg-sunken': '#100e0c',
      '--bar-bg': '#14110e',
      '--tree-bg': '#17130f',
      '--doc-bg': '#1a1612',
      '--rail-bg': '#16120f',
      '--card-bg': '#1b1713',
      '--drop-bg': 'rgba(255,255,255,.015)',
      '--kbd-bg': 'rgba(255,255,255,.05)',
      '--btn-bg': 'rgba(255,255,255,.03)',
      '--pill-bg': 'rgba(255,255,255,.03)',
      '--comp-bg': 'rgba(27,23,19,.97)',
      '--comp-line': 'rgba(240,228,205,.17)',
      '--tab-on-bg': 'rgba(255,255,255,.05)',
      '--text': '#ede4d4',
      '--text-2': '#a99d8b',
      '--text-3': '#70675b',
      '--body-color': '#dfd5c4',
      '--line': 'rgba(238,226,202,.085)',
      '--line-2': 'rgba(238,226,202,.155)',
      '--accent': '#c75b41',
      '--on-accent': '#fff3ed',
      '--accent-line': 'rgba(199,91,65,.42)',
      '--sel-bg': 'rgba(199,91,65,.22)',
      '--ok': '#6f9d78',
      '--warn': '#c99a4e',
      '--warn-bg': 'rgba(201,154,78,.1)',
      '--warn-line': 'rgba(201,154,78,.26)',
      '--tag-bg': 'rgba(255,255,255,.05)',
      '--ch-on-bg': 'rgba(255,255,255,.05)',
      '--card-shadow': 'none',
      '--shadow-lift': '0 18px 46px rgba(0,0,0,.55)',
      '--mark': 'linear-gradient(135deg, #c75b41, #7d3a2c)',
      '--mark-ring': 'inset 0 0 0 1px rgba(255,255,255,.16)',
      '--cover-text': '#f0e7d7',
      '--cover-ring': 'inset 0 0 0 1px rgba(255,255,255,.07)',
      '--bar-fill': 'rgba(232,215,183,.15)',
    },
    extra: `
.app::after {
  content: ''; position: absolute; inset: 0; pointer-events: none; z-index: 1;
  background:
    radial-gradient(760px 420px at 20% -6%, rgba(199,91,65,.11), transparent 70%),
    radial-gradient(560px 380px at 92% 108%, rgba(90,74,140,.08), transparent 72%);
}`,
  },
]

/* ------------------------------------------------------------ 组件样式（无颜色） */

const designCss = `
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; height: 100%; }
body {
  background: var(--bg); color: var(--text);
  font-family: var(--sans); font-size: var(--fs);
  -webkit-font-smoothing: antialiased;
}
.app {
  position: relative; width: ${W}px; height: ${H}px; overflow: hidden;
  display: flex; flex-direction: column; background: var(--bg);
}
.grow { flex: 1 1 auto; }
kbd {
  font-family: var(--mono); font-size: 10.5px; letter-spacing: 0;
  color: var(--text-3); border: 1px solid var(--line-2); border-radius: 4px;
  padding: 1px 4px; background: var(--kbd-bg);
}

/* 顶栏 ---------------------------------------------------------------- */
.bar {
  position: relative; z-index: 4; flex: 0 0 auto;
  height: var(--bar-h); display: flex; align-items: center; gap: 10px;
  padding: 0 var(--pad-page); border-bottom: 1px solid var(--line);
  background: var(--bar-bg);
}
.brand { display: flex; align-items: center; gap: 8px; font-weight: 650; font-size: 13.5px; letter-spacing: var(--brand-ls); }
.mark { width: 18px; height: 18px; border-radius: 5px; background: var(--mark); box-shadow: var(--mark-ring); }
.sep { width: 1px; height: 15px; background: var(--line-2); margin: 0 3px; }
.crumb { font-size: 12.5px; color: var(--text-2); }
.crumb b { color: var(--text); font-weight: 600; }
.crumb .slash { color: var(--text-3); margin: 0 7px; }
.state { display: inline-flex; align-items: center; gap: 6px; font-size: 11.5px; color: var(--text-3); }
.state i { width: 6px; height: 6px; border-radius: 50%; background: var(--ok); display: inline-block; }

/* 按钮 ---------------------------------------------------------------- */
.btn {
  font: inherit; font-size: 12.5px; height: 28px; padding: 0 11px;
  display: inline-flex; align-items: center; gap: 6px; cursor: default;
  border: 1px solid var(--line-2); border-radius: var(--r-sm);
  background: var(--btn-bg); color: var(--text-2);
}
.btn.primary { background: var(--accent); border-color: transparent; color: var(--on-accent); font-weight: 550; }
.btn.ghost { border-color: transparent; background: transparent; }
.btn.sm { height: 25px; padding: 0 9px; font-size: 12px; }

/* 书架 ---------------------------------------------------------------- */
.shelf { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; background: var(--bg-sunken); padding: 0 var(--pad-page); }
.shelfhead { display: flex; align-items: flex-end; gap: 12px; padding: var(--shelf-pad-top) 0 18px; }
.shelfhead h2 { margin: 0; font-family: var(--serif); font-size: var(--h2); font-weight: 600; letter-spacing: .08em; }
.shelfhead h2::after { content: ''; display: block; width: 26px; height: 2px; background: var(--accent); margin-top: 9px; opacity: .6; }
.shelfhead .meta { font-size: 11.5px; color: var(--text-3); padding-bottom: 4px; }
.search {
  height: 30px; min-width: 208px; display: flex; align-items: center; gap: 8px;
  padding: 0 9px 0 10px; border: 1px solid var(--line-2); border-radius: var(--r-sm);
  background: var(--bg); color: var(--text-3); font-size: 12px;
}
.grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; }
.card {
  display: flex; flex-direction: column; gap: 11px; padding: 12px;
  background: var(--card-bg); border: 1px solid var(--line);
  border-radius: var(--r); box-shadow: var(--card-shadow);
  overflow: hidden;
}
.card.on { border-color: var(--accent-line); }
.cover {
  position: relative; height: 100px; margin: -12px -12px 0;
  display: flex; flex-direction: column; justify-content: flex-end;
  padding: 0 13px 12px; color: var(--cover-text); box-shadow: var(--cover-ring);
}
.cover .t { font-family: var(--serif); font-size: 15.5px; letter-spacing: .2em; font-weight: 600; position: relative; }
.cover .n { position: absolute; top: 10px; right: 12px; font-family: var(--mono); font-size: 10px; letter-spacing: .1em; opacity: .55; }
.cover .st { position: relative; font-size: 10.5px; letter-spacing: .04em; opacity: .72; margin-top: 4px; }
.cover.empty {
  align-items: center; justify-content: center;
  color: var(--text-3); box-shadow: none;
  border-bottom: 1px dashed var(--line-2); background: transparent;
}
.cover.empty .t { font-size: 12px; letter-spacing: .18em; font-weight: 500; color: var(--text-3); }
.card h3 { margin: 0; font-family: var(--serif); font-size: 14.5px; font-weight: 600; letter-spacing: .03em; }
.card .meta { font-size: 11.5px; color: var(--text-3); }
.card .foot { display: flex; align-items: center; gap: 6px; }
.card .when { font-size: 11px; color: var(--text-3); }

.drop {
  margin-top: 18px; padding: 13px 16px; display: flex; align-items: center; gap: 10px;
  border: 1px dashed var(--line-2); border-radius: var(--r);
  color: var(--text-3); font-size: 12px; background: var(--drop-bg);
}
.drop b { color: var(--text-2); font-weight: 550; }

.lower { display: grid; grid-template-columns: minmax(0, 1fr) 300px; gap: 16px; margin-top: 18px; }
.panel { border: 1px solid var(--line); border-radius: var(--r); background: var(--card-bg); box-shadow: var(--card-shadow); }
.phead {
  display: flex; align-items: center; gap: 8px; padding: 12px 14px 10px;
  border-bottom: 1px solid var(--line); font-size: 12.5px; color: var(--text-2);
  font-weight: 550; letter-spacing: .02em;
}
.phead .more { font-size: 11px; color: var(--text-3); font-weight: 400; }
.rrow { display: flex; align-items: center; gap: 10px; padding: 0 14px; height: 44px; font-size: 12px; color: var(--text-2); }
.rrow + .rrow { border-top: 1px solid var(--line); }
.rrow .rb { font-family: var(--serif); color: var(--text-3); width: 84px; flex: 0 0 auto; }
.rrow .rc { color: var(--text-2); overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.rrow .rc em { font-style: normal; color: var(--text-3); font-family: var(--mono); font-size: 10.5px; margin-right: 7px; }
.rrow .rw { font-family: var(--mono); font-size: 10.5px; color: var(--text-3); }
.rrow .rt2 { font-size: 11px; color: var(--text-3); width: 62px; text-align: right; flex: 0 0 auto; }

.week { padding: 14px; display: flex; flex-direction: column; justify-content: space-between; gap: 12px; }
.week .big { font-family: var(--serif); font-size: 26px; font-weight: 600; line-height: 1.1; }
.week .big span { font-family: var(--sans); font-size: 11.5px; color: var(--text-3); font-weight: 400; margin-left: 5px; }
.bars { display: flex; align-items: flex-end; gap: 7px; height: 86px; }
.bars .b { flex: 1 1 auto; border-radius: 3px 3px 1px 1px; background: var(--bar-fill); }
.bars .b.on { background: var(--accent); }
.barlabels { display: flex; gap: 7px; }
.barlabels span { flex: 1 1 auto; text-align: center; font-size: 10px; color: var(--text-3); }
.streak { display: flex; align-items: center; gap: 6px; font-size: 11.5px; color: var(--text-3); border-top: 1px solid var(--line); padding-top: 11px; }

.shelffoot { margin-top: auto; padding: 18px 0 16px; font-size: 11px; color: var(--text-3); }

/* 写作页 -------------------------------------------------------------- */
.project { flex: 1 1 auto; min-height: 0; display: flex; background: var(--bg); }

.tree {
  width: var(--tree-w); flex: 0 0 auto; display: flex; flex-direction: column;
  border-right: 1px solid var(--line); background: var(--tree-bg);
}
.bookpick { padding: 14px 14px 13px; border-bottom: 1px solid var(--line); }
.bookpick .name { font-family: var(--serif); font-size: 13.5px; font-weight: 600; letter-spacing: .05em; }
.bookpick .sub { font-size: 11px; color: var(--text-3); margin-top: 3px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.treelist { flex: 1 1 auto; min-height: 0; overflow: hidden; padding: 10px 8px; }
.volhead {
  display: flex; align-items: center; gap: 6px; padding: 5px 8px 4px;
  font-size: 10.5px; color: var(--text-3); letter-spacing: .16em;
}
.vol + .vol { margin-top: 12px; }
.ch {
  display: flex; align-items: center; gap: 8px; padding: 0 9px; height: 29px;
  border-radius: var(--r-xs); font-size: 12.5px; color: var(--text-2);
  position: relative; margin-bottom: 1px;
}
.ch .num { font-family: var(--mono); font-size: 10px; color: var(--text-3); width: 11px; text-align: right; }
.ch .ttl { flex: 1 1 auto; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.ch .wc { font-family: var(--mono); font-size: 10px; color: var(--text-3); }
.ch .tag { font-size: 10px; padding: 1px 5px; border-radius: 4px; background: var(--tag-bg); color: var(--text-3); }
.ch.on { background: var(--ch-on-bg); color: var(--text); font-weight: 550; }
.ch.on::before { content: ''; position: absolute; left: 0; top: 7px; bottom: 7px; width: 2px; border-radius: 2px; background: var(--accent); }
.ch.add { color: var(--text-3); border: 1px dashed var(--line-2); height: 28px; }
.ch.add .ttl { flex: 0 0 auto; }
.ch.add svg { opacity: .5; }
.treepick { display: flex; gap: 6px; padding: 10px; border-top: 1px solid var(--line); }
.tab {
  font: inherit; font-size: 11.5px; height: 26px; flex: 1 1 auto; border-radius: var(--r-xs);
  border: 1px solid transparent; background: transparent; color: var(--text-3); cursor: default;
}
.tab.on { background: var(--tab-on-bg); color: var(--text-2); border-color: var(--line-2); }

.doc { flex: 1 1 auto; min-width: 0; position: relative; display: flex; flex-direction: column; background: var(--doc-bg); }
.dochead {
  flex: 0 0 auto; height: 48px; display: flex; align-items: center; gap: 10px;
  padding: 0 20px; border-bottom: 1px solid var(--line);
}
.dochead .t { font-family: var(--serif); font-size: 13.5px; font-weight: 600; letter-spacing: .03em; }
.badge {
  font-size: 10px; letter-spacing: .06em; padding: 2px 6px; border-radius: 4px;
  color: var(--warn); background: var(--warn-bg); border: 1px solid var(--warn-line);
}
.wc { font-family: var(--mono); font-size: 11px; color: var(--text-3); }
.paper { flex: 1 1 auto; min-height: 0; overflow: hidden; padding: var(--paper-pad) 0; }
.prose { max-width: var(--measure); margin: 0 auto; padding: 0 8px; }
.prose h1 {
  margin: 0; padding-bottom: 15px; position: relative;
  font-family: var(--serif); font-size: var(--h1); font-weight: 600; letter-spacing: .1em; line-height: 1.4;
}
.prose h1 .sub { font-size: var(--h1-sub); color: var(--text-3); font-weight: 500; letter-spacing: .12em; margin-left: 10px; }
.prose h1::before { content: ''; position: absolute; left: 0; right: 0; bottom: 0; height: 1px; background: var(--line-2); }
.prose h1::after { content: ''; position: absolute; left: 0; right: 0; bottom: -3px; height: 1px; background: var(--line); }
.prose .lead { height: var(--h1-gap); }
.prose p {
  margin: 0 0 var(--p-gap); font-family: var(--serif); font-size: var(--body);
  line-height: var(--body-lh); text-indent: var(--indent); text-align: justify;
  color: var(--body-color); letter-spacing: var(--body-ls);
}
.sel { background: var(--sel-bg); box-shadow: 0 0 0 2.5px var(--sel-bg); border-radius: 2px; }

.composer {
  position: absolute; left: 50%; bottom: 18px; transform: translateX(-50%);
  width: min(636px, calc(100% - 56px));
  display: flex; flex-direction: column; gap: 9px;
  padding: 11px 13px; border: 1px solid var(--comp-line);
  border-radius: var(--r-lg); background: var(--comp-bg); box-shadow: var(--shadow-lift);
}
.composer .ph { font-size: 12.5px; color: var(--text-3); }
.composer .crow { display: flex; align-items: center; gap: 6px; }
.pill {
  font: inherit; font-size: 11.5px; height: 25px; padding: 0 9px; cursor: default;
  display: inline-flex; align-items: center; gap: 5px;
  border: 1px solid var(--line-2); border-radius: var(--r-xs);
  background: var(--pill-bg); color: var(--text-2);
}
.pill .k { font-family: var(--mono); font-size: 9.5px; color: var(--text-3); }
.keys { font-size: 10.5px; color: var(--text-3); letter-spacing: .02em; }

.rail {
  width: 46px; flex: 0 0 auto; border-left: 1px solid var(--line);
  background: var(--rail-bg); display: flex; flex-direction: column;
  align-items: center; gap: 20px; padding: 16px 0;
}
.rail .rt { writing-mode: vertical-rl; font-size: 11px; letter-spacing: .34em; color: var(--text-3); }
.rail .rt.on { color: var(--accent); font-weight: 600; }
`

/* ------------------------------------------------------------------ 片段 */

const icon = (d, size = 13) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" style="flex:0 0 auto;opacity:.75">${d}</svg>`

const ICON_SEARCH = icon('<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.6-3.6"/>')
const ICON_PLUS = icon('<path d="M12 5v14M5 12h14"/>')
const ICON_IMPORT = icon('<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 17v2a1 1 0 001 1h14a1 1 0 001-1v-2"/>')
const ICON_MORE = icon('<circle cx="5" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.4" fill="currentColor" stroke="none"/>', 14)
const ICON_DOC = icon('<path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4"/>', 13)

function chrome(mode, crumb) {
  return `<header class="bar">
    <div class="brand"><span class="mark"></span>墨台</div>
    <span class="sep"></span>
    <div class="crumb">${crumb}</div>
    <span class="grow"></span>
    <span class="state"><i></i>v0.16 · 本机</span>
    <button class="btn ghost">设置</button>
    <button class="btn ghost">回到会话</button>
  </header>`
}

function shelfScreen(mode) {
  const cards = BOOKS.map((b, i) => {
    const cover = b.empty
      ? `<div class="cover empty"><span class="t">未开篇</span></div>`
      : `<div class="cover" style="background:${mode.covers[i]}">
           <span class="n">VOL.01</span>
           <span class="t">${b.title}</span>
           <span class="st">${i === 0 ? '第 2 章 · 第一盏灯' : '第 18 章 · 春宴散'}</span>
         </div>`
    return `<article class="card${b.on ? ' on' : ''}">
      ${cover}
      <h3>${b.title}</h3>
      <div class="meta">${b.meta}</div>
      <div class="foot">
        <span class="when">${b.when}</span>
        <span class="grow"></span>
        <button class="btn${b.on ? ' primary' : ''} sm">${b.action}</button>
      </div>
    </article>`
  }).join('\n')

  const recent = RECENT.map(
    ([b, c, w, when, n]) => `<div class="rrow">
        <span class="rb">${b}</span>
        <span class="rc"><em>${String(n).padStart(3, '0')}</em>${c}</span>
        <span class="grow"></span>
        <span class="rw">${w}</span>
        <span class="rt2">${when}</span>
      </div>`,
  ).join('\n')

  const bars = [22, 46, 12, 58, 34, 68, 41]
    .map((h, i) => `<span class="b${i === 5 ? ' on' : ''}" style="height:${h}%"></span>`)
    .join('')

  return `${chrome(mode, '<b>书架</b>')}
  <section class="shelf">
    <div class="shelfhead">
      <h2>书架</h2>
      <span class="meta">3 本 · 12.4 万字 · 最近写入 今天 15:57</span>
      <span class="grow"></span>
      <div class="search">${ICON_SEARCH}搜索书名或章节<kbd>⌘K</kbd></div>
      <button class="btn">${ICON_IMPORT}导入</button>
      <button class="btn primary">${ICON_PLUS}新建书</button>
    </div>
    <div class="grid">
${cards}
    </div>
    <div class="drop">
      ${ICON_DOC}
      <span>把已有书稿拖进来（<b>.txt / .md</b>，最大 64 MB），先看分章预览再落盘 —— 每本书就是一个目录，能直接 <b>git</b> 备份。</span>
    </div>

    <div class="lower">
      <div class="panel">
        <div class="phead">最近改动<span class="grow"></span><span class="more">全部记录 →</span></div>
${recent}
      </div>
      <div class="panel week">
        <div class="phead" style="padding:0 0 11px;border-bottom:none">本周</div>
        <div class="big">3,880<span>字</span></div>
        <div class="bars">${bars}</div>
        <div class="barlabels"><span>一</span><span>二</span><span>三</span><span>四</span><span>五</span><span>六</span><span>日</span></div>
        <div class="streak"><i style="width:6px;height:6px;border-radius:50%;background:var(--ok);display:inline-block"></i>连续写作 5 天 · 平均 1,240 字/天</div>
      </div>
    </div>

    <div class="shelffoot">书库 ~/Documents/MoTai · 3 本书 · 7,400 + 92,000 字 · 上次快照 今天 15:58</div>
  </section>`
}

function projectScreen(mode) {
  const chapters = [
    { n: 1, t: '无籍', wc: '3,388' },
    { n: 2, t: '第一盏灯', wc: '4,012', on: true },
    { n: 3, t: '夜瘾', tag: '草稿' },
  ]
    .map(
      (c) => `<div class="ch${c.on ? ' on' : ''}">
        <span class="num">${c.n}</span><span class="ttl">${c.t}</span>
        ${c.tag ? `<span class="tag">${c.tag}</span>` : `<span class="wc">${c.wc}</span>`}
      </div>`,
    )
    .join('\n')

  const paras = PROSE.map((p, i) => (i === 2 ? `<p><span class="sel">${p}</span></p>` : `<p>${p}</p>`)).join('\n')

  return `${chrome(
    mode,
    '<b>长夜灯行</b><span class="slash">/</span>第一卷 灯芯<span class="slash">/</span><b>第 2 章 第一盏灯</b>',
  )}
  <div class="project">
    <aside class="tree">
      <div class="bookpick">
        <div class="name">长夜灯行</div>
        <div class="sub">2 卷 · 7 章 · 7,400 字 · 3 个版本</div>
      </div>
      <div class="treelist">
        <div class="vol">
          <div class="volhead"><span>第一卷 灯芯</span><span class="grow"></span>${ICON_PLUS}</div>
${chapters}
        </div>
        <div class="vol">
          <div class="volhead"><span>第二卷 上城</span><span class="grow"></span>${ICON_PLUS}</div>
          <div class="ch add">${ICON_PLUS}<span class="ttl">新建章节</span></div>
        </div>
      </div>
      <div class="treepick">
        <button class="tab on">大纲</button>
        <button class="tab">进度</button>
        <button class="tab">角色</button>
      </div>
    </aside>

    <section class="doc">
      <div class="dochead">
        <span class="t">第 2 章 第一盏灯</span>
        <span class="badge">草稿</span>
        <span class="wc">4,012 字</span>
        <span class="grow"></span>
        <span class="state"><i></i>已保存</span>
        <button class="btn sm">预览</button>
        <button class="btn sm ghost">${ICON_MORE}</button>
      </div>

      <div class="paper">
        <div class="prose">
          <h1>第二章　第一盏灯<span class="sub">卷 一 · 灯 芯</span></h1>
          <div class="lead"></div>
${paras}
        </div>
      </div>

      <div class="composer">
        <div class="ph">告诉墨台要改什么…（已选中 61 字，可直接「改写选区」）</div>
        <div class="crow">
          <button class="pill">↻ 续写 <span class="k">⌘J</span></button>
          <button class="pill">审稿</button>
          <button class="pill">改写选区</button>
          <button class="pill">拟细纲</button>
          <span class="grow"></span>
          <span class="keys">⌘S 保存 · ⌘↩ 投递</span>
          <button class="btn primary sm">投递给墨台 ↑</button>
        </div>
      </div>
    </section>

    <aside class="rail">
      <span class="rt on">资料</span>
      <span class="rt">大纲</span>
      <span class="rt">进度</span>
      <span class="rt">版本</span>
    </aside>
  </div>`
}

/* ------------------------------------------------------------------ 渲染 */

function themeCss(mode) {
  const vars = `:root {\n${baseTokens}\n${Object.entries(mode.vars)
    .map(([k, v]) => `  ${k}: ${v};`)
    .join('\n')}\n}`
  return `${vars}${mode.extra}\n.bar, .shelf, .project { position: relative; z-index: 2; }`
}

function html(mode, body) {
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<title>墨台 · ${mode.label}</title>
<style>${designCss}${themeCss(mode)}</style>
</head>
<body><div class="app">${body}</div></body>
</html>`
}

const jobs = []
for (const mode of modes) {
  for (const [kind, build] of [
    ['shelf', shelfScreen],
    ['writing', projectScreen],
  ]) {
    const file = `${mode.id}-${kind}`
    const htmlPath = join(outHtml, `${file}.html`)
    writeFileSync(htmlPath, html(mode, build(mode)), 'utf8')
    jobs.push({ file, htmlPath, png: join(outPng, `${file}.png`) })
  }
}

const results = jobs.map((job) => {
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
      '--virtual-time-budget=2500',
      '--force-device-scale-factor=2',
      `--window-size=${W},${H}`,
      `--user-data-dir=${join(here, '..', '..', '.tmp', 'chrome-styles')}`,
      `--screenshot=${job.png}`,
      `file://${job.htmlPath}`,
    ],
    { encoding: 'utf8' },
  )
  return { file: job.file, status: r.status }
})

for (const r of results) console.log(`${r.status === 0 ? 'ok  ' : 'FAIL'} ${r.file}`)
