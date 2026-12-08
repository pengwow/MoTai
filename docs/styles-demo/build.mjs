/**
 * 墨台前端「展现样式」选型 demo 生成器。
 *
 * 六张图 = 3 套风格 × 2 屏（书架 / 写作页）。布局骨架完全一致（沿用
 * docs/layout-demo.html 定下的三栏 + 右下 composer），差别只在 token：
 * 背景温度、正文字体、行距与首行缩进、圆角与阴影、强调色。
 *
 * 用法：node docs/styles-demo/build.mjs
 * 产物：docs/styles-demo/html/*.html、docs/styles-demo/png/*.png
 */
import { spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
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

/* ------------------------------------------------------------------ 骨架 */

const baseCss = `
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
.crumb { font-size: 12.5px; color: var(--text-2); letter-spacing: .01em; }
.crumb b { color: var(--text); font-weight: 600; }
.crumb .slash { color: var(--text-3); margin: 0 7px; }
.state { display: inline-flex; align-items: center; gap: 6px; font-size: 11.5px; color: var(--text-3); }
.state i { width: 6px; height: 6px; border-radius: 50%; background: var(--ok); display: inline-block; }

/* 按钮 ---------------------------------------------------------------- */
.btn {
  font: inherit; font-size: 12.5px; height: 28px; padding: 0 11px;
  display: inline-flex; align-items: center; gap: 6px; cursor: default;
  border: 1px solid var(--line-2); border-radius: var(--r-sm);
  background: var(--btn-bg); color: var(--text-2); letter-spacing: .01em;
}
.btn.primary { background: var(--accent); border-color: transparent; color: var(--on-accent); font-weight: 550; }
.btn.ghost { border-color: transparent; background: transparent; }
.btn.sm { height: 25px; padding: 0 9px; font-size: 12px; }

/* 书架 ---------------------------------------------------------------- */
.shelf { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; background: var(--bg-sunken); padding: 0 var(--pad-page); }
.shelfhead { display: flex; align-items: flex-end; gap: 12px; padding: var(--shelf-pad-top) 0 18px; }
.shelfhead h2 { margin: 0; font-family: var(--serif-h); font-size: var(--h2); font-weight: 600; letter-spacing: var(--h2-ls); }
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
}
.card.on { border-color: var(--accent-line); box-shadow: var(--card-shadow-on); }
.cardtop { display: flex; align-items: center; gap: 8px; }
.cover {
  position: relative; height: 92px; border-radius: var(--cover-r); overflow: hidden;
  display: flex; flex-direction: column; justify-content: flex-end;
  padding: 0 13px 11px; color: var(--cover-text);
}
.cover .t { font-family: var(--serif-h); font-size: 15.5px; letter-spacing: .2em; font-weight: 600; position: relative; }
.cover .n { position: absolute; top: 10px; right: 12px; font-family: var(--mono); font-size: 10px; letter-spacing: .1em; opacity: .55; }
.cover .st { position: relative; font-size: 10.5px; letter-spacing: .04em; opacity: .68; margin-top: 3px; }
.cover.empty { align-items: center; justify-content: center; color: var(--text-3); border: 1px dashed var(--line-2); background: transparent; }
.cover.empty .t { font-size: 12px; letter-spacing: .18em; font-weight: 500; color: var(--text-3); }
.card h3 { margin: 0; font-family: var(--serif-h); font-size: 14.5px; font-weight: 600; letter-spacing: .02em; }
.card .meta { font-size: 11.5px; color: var(--text-3); }
.card .foot { display: flex; align-items: center; gap: 6px; }
.card .when { font-size: 11px; color: var(--text-3); }
.drop {
  margin-top: 18px; padding: 13px 16px; display: flex; align-items: center; gap: 10px;
  border: 1px dashed var(--line-2); border-radius: var(--r);
  color: var(--text-3); font-size: 12px; background: var(--drop-bg);
}
.drop b { color: var(--text-2); font-weight: 550; }

/* 写作页 -------------------------------------------------------------- */
.project { flex: 1 1 auto; min-height: 0; display: flex; background: var(--bg); }

.tree {
  width: var(--tree-w); flex: 0 0 auto; display: flex; flex-direction: column;
  border-right: 1px solid var(--line); background: var(--tree-bg);
}
.bookpick { padding: 13px 14px 12px; border-bottom: 1px solid var(--line); }
.bookpick .name { font-family: var(--serif-h); font-size: 13.5px; font-weight: 600; letter-spacing: .04em; }
.bookpick .sub { font-size: 11px; color: var(--text-3); margin-top: 3px; }
.treelist { flex: 1 1 auto; min-height: 0; overflow: hidden; padding: 10px 8px; }
.volhead {
  display: flex; align-items: center; gap: 6px; padding: 5px 8px 4px;
  font-size: 10.5px; color: var(--text-3); letter-spacing: var(--vol-ls);
  text-transform: var(--vol-tt);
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
.ch.on { background: var(--ch-on-bg); color: var(--text); font-weight: 550; box-shadow: var(--ch-on-ring); }
.ch.on::before { content: ''; position: absolute; left: 0; top: 7px; bottom: 7px; width: 2px; border-radius: 2px; background: var(--accent); }
.treepick { display: flex; gap: 6px; padding: 10px; border-top: 1px solid var(--line); }
.tab {
  font: inherit; font-size: 11.5px; height: 26px; flex: 1 1 auto; border-radius: var(--r-xs);
  border: 1px solid transparent; background: transparent; color: var(--text-3); cursor: default;
}
.tab.on { background: var(--tab-on-bg); color: var(--text-2); border-color: var(--line-2); }

.doc { flex: 1 1 auto; min-width: 0; position: relative; display: flex; flex-direction: column; background: var(--doc-bg); }
.dochead {
  flex: 0 0 auto; height: 46px; display: flex; align-items: center; gap: 10px;
  padding: 0 20px; border-bottom: 1px solid var(--line);
}
.dochead .t { font-family: var(--serif-h); font-size: 13.5px; font-weight: 600; letter-spacing: .02em; }
.badge {
  font-size: 10px; letter-spacing: .06em; padding: 2px 6px; border-radius: 4px;
  color: var(--warn); background: var(--warn-bg); border: 1px solid var(--warn-line);
}
.wc { font-family: var(--mono); font-size: 11px; color: var(--text-3); }
.paper { flex: 1 1 auto; min-height: 0; overflow: hidden; padding: var(--paper-pad) 0; }
.prose { max-width: var(--measure); margin: 0 auto; padding: 0 8px; }
.prose h1 {
  margin: 0 0 var(--h1-gap); font-family: var(--serif-h); font-size: var(--h1);
  font-weight: 600; letter-spacing: var(--h1-ls); line-height: 1.4;
}
.prose h1 .sub { font-size: var(--h1-sub); color: var(--text-3); font-weight: 500; letter-spacing: .1em; margin-left: 10px; }
.prose h1::after { content: var(--h1-rule); display: block; }
.prose p {
  margin: 0 0 var(--p-gap); font-family: var(--serif-body); font-size: var(--body);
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
.composer .ph { font-size: 12.5px; color: var(--text-3); letter-spacing: .01em; }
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
.rail .rt { writing-mode: vertical-rl; font-size: 11px; letter-spacing: .3em; color: var(--text-3); }
.rail .rt.on { color: var(--accent); font-weight: 600; }
`

/* ------------------------------------------------------------------ 风格 */

const themes = [
  {
    id: 'ink',
    label: '墨夜',
    blurb: '深夜书斋：暖黑底、宋体正文、一点朱砂。写作时界面退到暗处，只有字是亮的。',
    covers: [
      'linear-gradient(150deg, #2b2740 0%, #1b1a2b 60%, #241a1e 100%)',
      'linear-gradient(150deg, #1f3330 0%, #15211f 100%)',
      '',
    ],
    css: `
:root {
  --bg: #131110; --bg-sunken: #100e0d; --bar-bg: #131110;
  --tree-bg: #16130f; --doc-bg: #191612; --rail-bg: #15120f;
  --card-bg: #1a1714; --drop-bg: rgba(255,255,255,.015); --kbd-bg: rgba(255,255,255,.04);
  --btn-bg: rgba(255,255,255,.03); --pill-bg: rgba(255,255,255,.03);
  --comp-bg: rgba(26,23,19,.97); --comp-line: rgba(240,228,205,.16); --tab-on-bg: rgba(255,255,255,.045);
  --text: #ece4d5; --text-2: #a99e8c; --text-3: #6f665a; --body-color: #ded4c3;
  --line: rgba(238,226,202,.075); --line-2: rgba(238,226,202,.14);
  --accent: #c2553c; --on-accent: #fff3ee; --accent-line: rgba(194,85,60,.42);
  --sel-bg: rgba(194,85,60,.22);
  --ok: #6f9d78; --warn: #c99a4e; --warn-bg: rgba(201,154,78,.1); --warn-line: rgba(201,154,78,.26);
  --tag-bg: rgba(255,255,255,.05); --ch-on-bg: rgba(255,255,255,.045); --ch-on-ring: none;
  --card-shadow: none; --card-shadow-on: 0 0 0 1px var(--accent-line);
  --shadow-lift: 0 18px 46px rgba(0,0,0,.55);
  --mark: linear-gradient(135deg, #c2553c, #7d3a2c); --mark-ring: inset 0 0 0 1px rgba(255,255,255,.16);
  --cover-text: #f0e7d7;

  --sans: "Hiragino Sans GB", "Heiti SC", "STHeiti", -apple-system, sans-serif;
  --serif-h: "Songti SC", "STSong", "Times New Roman", serif;
  --serif-body: "Songti SC", "STSong", "Times New Roman", serif;
  --mono: "SF Mono", Menlo, monospace;

  --fs: 13px; --bar-h: 46px; --pad-page: 44px; --shelf-pad-top: 30px;
  --h2: 21px; --h2-ls: .04em; --brand-ls: .06em;
  --r-xl: 16px; --r-lg: 14px; --r: 12px; --r-sm: 8px; --r-xs: 6px; --cover-r: 9px;
  --tree-w: 238px; --measure: 620px; --paper-pad: 54px;
  --h1: 22px; --h1-ls: .06em; --h1-sub: 12px; --h1-gap: 26px; --h1-rule: "";
  --body: 17px; --body-lh: 2.02; --p-gap: 1.02em; --indent: 2em; --body-ls: .012em;
  --vol-ls: .14em; --vol-tt: none;
}
.app::after {
  content: ''; position: absolute; inset: 0; pointer-events: none; z-index: 1;
  background:
    radial-gradient(760px 420px at 20% -6%, rgba(194,85,60,.11), transparent 70%),
    radial-gradient(560px 380px at 92% 108%, rgba(90,74,140,.08), transparent 72%);
}
.bar, .shelf, .project { position: relative; z-index: 2; }
.cover { box-shadow: inset 0 0 0 1px rgba(255,255,255,.07); }
.card .cover { margin: -12px -12px 0; border-radius: 11px 11px 0 0; }
.card { border-color: rgba(238,226,202,.06); }
.prose h1 { text-shadow: 0 1px 0 rgba(0,0,0,.4); }
.dochead { background: var(--bar-bg); }
`,
  },
  {
    id: 'paper',
    label: '素笺',
    blurb: '纸感书页：米白纸底、宋体首行缩进、无阴影只用细线。像在读一本已经印好的书。',
    covers: [
      'linear-gradient(140deg, #b7a8bb 0%, #a294a8 100%)',
      'linear-gradient(140deg, #9fb2a4 0%, #8fa495 100%)',
      '',
    ],
    css: `
:root {
  --bg: #fcfaf4; --bg-sunken: #f7f3e9; --bar-bg: #fcfaf4;
  --tree-bg: #f9f5ec; --doc-bg: #fcfaf4; --rail-bg: #f9f5ec;
  --card-bg: #fffdf8; --drop-bg: rgba(255,255,255,.6); --kbd-bg: #f4efe3;
  --btn-bg: #fffdf8; --pill-bg: #fffdf8;
  --comp-bg: #fffdf8; --comp-line: #ddd4c1; --tab-on-bg: #fffdf8;
  --text: #26221c; --text-2: #6b6458; --text-3: #9b9284; --body-color: #2b2620;
  --line: #eae3d3; --line-2: #ddd4c1;
  --accent: #33506c; --on-accent: #fdfcf8; --accent-line: #b9c7d6;
  --sel-bg: rgba(51,80,108,.14);
  --ok: #4b7a5e; --warn: #9a6b1f; --warn-bg: #fbf1dc; --warn-line: #ebd9b4;
  --tag-bg: #f2ecdd; --ch-on-bg: #f1ece0; --ch-on-ring: none;
  --card-shadow: none; --card-shadow-on: 0 0 0 3px rgba(51,80,108,.1);
  --shadow-lift: 0 16px 40px rgba(60,45,20,.13);
  --mark: linear-gradient(135deg, #33506c, #4a6a86); --mark-ring: none;
  --cover-text: #fdfbf5;

  --sans: "Hiragino Sans GB", "Heiti SC", "STHeiti", -apple-system, sans-serif;
  --serif-h: "Songti SC", "STSong", "Times New Roman", serif;
  --serif-body: "Songti SC", "STSong", "Times New Roman", serif;
  --mono: "SF Mono", Menlo, monospace;

  --fs: 13px; --bar-h: 48px; --pad-page: 52px; --shelf-pad-top: 34px;
  --h2: 23px; --h2-ls: .08em; --brand-ls: .1em;
  --r-xl: 14px; --r-lg: 12px; --r: 10px; --r-sm: 7px; --r-xs: 5px; --cover-r: 4px;
  --tree-w: 232px; --measure: 596px; --paper-pad: 62px;
  --h1: 25px; --h1-ls: .1em; --h1-sub: 12px; --h1-gap: 12px;
  --h1-rule: "";
  --body: 17.5px; --body-lh: 2.06; --p-gap: .55em; --indent: 2em; --body-ls: .015em;
  --vol-ls: .16em; --vol-tt: none;
}
.cover { box-shadow: inset 0 0 0 1px rgba(255,255,255,.3); }
.card .cover { margin: -12px -12px 0; border-radius: 9px 9px 0 0; }
.card h3 { font-weight: 600; }
.shelfhead h2::after { content: ''; display: block; width: 26px; height: 2px; background: var(--accent); margin-top: 9px; opacity: .55; }
.prose h1 { padding-bottom: 16px; border-bottom: 1px solid var(--line-2); position: relative; }
.prose h1::after {
  content: ''; position: absolute; left: 0; bottom: -4px; width: 100%; height: 1px; background: var(--line);
}
.composer { border-radius: 10px; }
.rail .rt { letter-spacing: .34em; }
`,
  },
  {
    id: 'screen',
    label: '清屏',
    blurb: '冷调效率：纯白、黑体、紧凑行高。信息密度高，像一把顺手的工具。',
    covers: [
      'linear-gradient(135deg, #4a5bd8 0%, #6f7cf0 55%, #8f79f2 100%)',
      'linear-gradient(135deg, #12867a 0%, #3aa596 100%)',
      '',
    ],
    css: `
:root {
  --bg: #ffffff; --bg-sunken: #f6f7fa; --bar-bg: #ffffff;
  --tree-bg: #fafbfd; --doc-bg: #ffffff; --rail-bg: #fafbfd;
  --card-bg: #ffffff; --drop-bg: #fafbfd; --kbd-bg: #f2f4f8;
  --btn-bg: #ffffff; --pill-bg: #ffffff;
  --comp-bg: #ffffff; --comp-line: #dfe2e8; --tab-on-bg: #ffffff;
  --text: #1b1e23; --text-2: #5a606a; --text-3: #949aa5; --body-color: #23272e;
  --line: #eef0f4; --line-2: #dfe2e8;
  --accent: #3b5bf6; --on-accent: #ffffff; --accent-line: #c3ccfd;
  --sel-bg: rgba(59,91,246,.14);
  --ok: #17a673; --warn: #b7791f; --warn-bg: #fdf6e7; --warn-line: #f0e0bd;
  --tag-bg: #f1f3f7; --ch-on-bg: #eef1fe; --ch-on-ring: none;
  --card-shadow: 0 1px 2px rgba(16,24,40,.05); --card-shadow-on: 0 0 0 2px var(--accent-line), 0 8px 20px rgba(59,91,246,.1);
  --shadow-lift: 0 14px 36px rgba(16,24,40,.14), 0 2px 6px rgba(16,24,40,.06);
  --mark: linear-gradient(135deg, #3b5bf6, #7a5af8); --mark-ring: none;
  --cover-text: #ffffff;

  --sans: "Hiragino Sans GB", "Heiti SC", "STHeiti", -apple-system, sans-serif;
  --serif-h: "Hiragino Sans GB", "Heiti SC", -apple-system, sans-serif;
  --serif-body: "Hiragino Sans GB", "Heiti SC", -apple-system, sans-serif;
  --mono: "SF Mono", Menlo, monospace;

  --fs: 13px; --bar-h: 44px; --pad-page: 24px; --shelf-pad-top: 24px;
  --h2: 19px; --h2-ls: -.01em; --brand-ls: 0;
  --r-xl: 14px; --r-lg: 12px; --r: 10px; --r-sm: 7px; --r-xs: 5px; --cover-r: 7px;
  --tree-w: 214px; --measure: 640px; --paper-pad: 40px;
  --h1: 21px; --h1-ls: -.005em; --h1-sub: 12px; --h1-gap: 20px; --h1-rule: "";
  --body: 15px; --body-lh: 1.92; --p-gap: .95em; --indent: 0; --body-ls: 0;
  --vol-ls: .08em; --vol-tt: uppercase;
}
.card .cover { margin: -12px -12px 0; border-radius: 9px 9px 0 0; }
.card.on { border-color: var(--accent-line); }
.ch { height: 28px; font-size: 12px; }
.volhead { padding: 6px 8px 4px; font-weight: 600; color: var(--text-2); }
.prose p { color: var(--body-color); }
.dochead { height: 44px; }
.composer { bottom: 16px; }
`,
  },
]

/* ------------------------------------------------------------------ 片段 */

const icon = (d, size = 13) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" style="flex:0 0 auto;opacity:.75">${d}</svg>`

const ICON_SEARCH = icon('<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.6-3.6"/>')
const ICON_PLUS = icon('<path d="M12 5v14M5 12h14"/>')
const ICON_IMPORT = icon('<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 17v2a1 1 0 001 1h14a1 1 0 001-1v-2"/>')
const ICON_MORE = icon('<circle cx="5" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.4" fill="currentColor" stroke="none"/>', 14)
const ICON_DOC = icon('<path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4"/>', 13)

function chrome(t, crumb) {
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

function shelfScreen(t) {
  const cards = BOOKS.map((b, i) => {
    const cover = b.empty
      ? `<div class="cover empty"><span class="t">未开篇</span></div>`
      : `<div class="cover" style="background:${t.covers[i]}">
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

  return `${chrome(t, '<b>书架</b>')}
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
  </section>`
}

function projectScreen(t) {
  const chapters = [
    { n: 1, t: '无籍', wc: '3,388' },
    { n: 2, t: '第一盏灯', wc: '4,012', on: true },
    { n: 3, t: '夜瘾', tag: '草稿' },
  ]
  const rows = chapters
    .map(
      (c) => `<div class="ch${c.on ? ' on' : ''}">
        <span class="num">${c.n}</span><span class="ttl">${c.t}</span>
        ${c.tag ? `<span class="tag">${c.tag}</span>` : `<span class="wc">${c.wc}</span>`}
      </div>`,
    )
    .join('\n')

  const paras = PROSE.map((p, i) =>
    i === 2
      ? `<p><span class="sel">${p}</span></p>`
      : `<p>${p}</p>`,
  ).join('\n')

  return `${chrome(
    t,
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
${rows}
        </div>
        <div class="vol">
          <div class="volhead"><span>第二卷 上城</span><span class="grow"></span>${ICON_PLUS}</div>
          <div class="ch"><span class="num">4</span><span class="ttl" style="opacity:.5">新建章节</span></div>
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

function html(t, body) {
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<title>墨台 · ${t.label}</title>
<style>${baseCss}${t.css}</style>
</head>
<body><div class="app">${body}</div></body>
</html>`
}

const jobs = []
for (const t of themes) {
  for (const [kind, build] of [
    ['shelf', shelfScreen],
    ['writing', projectScreen],
  ]) {
    const file = `${t.id}-${kind}`
    const htmlPath = join(outHtml, `${file}.html`)
    writeFileSync(htmlPath, html(t, build(t)), 'utf8')
    jobs.push({ file, htmlPath, png: join(outPng, `${file}.png`) })
  }
}

const results = jobs.map((job) => {
  const r = spawnSync(
    CHROME,
    [
      '--headless=new',
      '--disable-gpu',
      '--hide-scrollbars',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--virtual-time-budget=2500',
      '--force-device-scale-factor=2',
      `--window-size=${W},${H}`,
      `--user-data-dir=${join(here, '.chrome-profile')}`,
      `--screenshot=${job.png}`,
      `file://${job.htmlPath}`,
    ],
    { encoding: 'utf8' },
  )
  return { file: job.file, status: r.status, err: (r.stderr || '').split('\n').find((l) => /error/i.test(l)) || '' }
})

for (const r of results) console.log(`${r.status === 0 ? 'ok  ' : 'FAIL'} ${r.file} ${r.err}`)
