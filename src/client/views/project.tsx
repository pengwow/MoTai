/**
 * Project view (layout proposal v1): chapter tree on the left, the manuscript in
 * the middle with a writing composer pinned under it, and one right rail that
 * carries 资料 / 大纲 / 进度 / 角色 / 版本.
 *
 * Chapter-level actions live on the chapter row's `⋯` (hover) instead of the old
 * top-right toolbar, so the chapter bar stays about the chapter itself.
 */
import * as React from 'react'
import MarkdownIt from 'markdown-it'
import type {
  BookTree,
  ChapterNode,
  ChapterStatus,
  GuideStartResult,
  LayerView,
  PublishView,
  MotaiSettings,
  VolumeNode,
  WriteMode,
  WriteQuote,
} from '../../core/types'
import { parseRewriteAnswer,
  replaceSelectionSpan,
  summarizePassage,
  type SelectionAnchor,
} from '../../core/rewrite'
import { countWords, formatCount } from '../../core/words'
import { chapterNumberOf } from '../../core/chapter-file'
import { locateParagraph } from '../../core/paragraphs'
import { api, messageOf, ApiError } from '../api'
import { useLocaleId, useTranslate, type ClientContext, type UiWorkspaceService } from '../ctx'
import { useDismissOnOutside } from '../dismiss'
import { useHoverTip } from '../hover-tip'
import { ConfirmDialog, PromptDialog } from '../dialog'
import { PendingCard, usePendingQuestions } from '../pending'
import type { ChapterAnchors } from '../doc-render'
import { useFocusTrap } from '../focus'
import { readMemory, remember, tabOr } from '../memo'
import { loadWorkbench, saveWorkbench, type WorkbenchSnapshot } from '../workbench'
import { MANUSCRIPT_MIN, PANE_BOUNDS, fitPanes, storedWidth } from '../panes'
import {
  button,
  dashedButton,
  hint,
  linkButton,
  menuItem,
  menuItemDanger,
  metaText,
  primary,
  spacer,
  uiFont,
} from '../styles'
import { MarkdownEditor, type EditorSelection, type SelectionRect } from '../editor'
import { EDITOR_SETTINGS_CSS, EditorSettingsMenu } from '../editor-settings'
import { DEFAULT_APPEARANCE, type Appearance } from '../appearance'
import { QuoteList, type Quote } from '../quotes'
import { SelectionTools } from '../selection-tools'
import { SearchBar, SearchIcon, SearchPanel } from '../search'
import type { SearchResult, SearchScope } from '../../core/search'
import type { PendingAnswerItem, PendingView } from '../../core/types'
import { RewriteReview } from '../rewrite'
import { ModelCapsule } from '../model'
import { PaneResizer } from './resizer'
import { MotaiRail, railTabsFor, type RailTab } from './rail'
import { PublishDesk } from './publish-desk'
import { ReadmeDialog } from './readme-dialog'
import { GuideStrip } from './guide-strip'

const md = new MarkdownIt({ html: false, linkify: true, breaks: true })

/**
 * The manuscript's view toggle: a page split in two, the pane you would *see* tinted.
 *
 * A word button (`预览` / `正文`) competed with the chapter state beside it and changed
 * width between the two states; the icon keeps its place and says the same thing.
 */
function ViewToggleIcon({ preview }: { preview: boolean }): React.ReactElement {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      {preview ? (
        <path d="M8 2.9h4.1a2.2 2.2 0 0 1 2.2 2.2v5.8a2.2 2.2 0 0 1-2.2 2.2H8z" fill="currentColor" opacity="0.22" />
      ) : null}
      <rect
        x="1.9"
        y="2.9"
        width="12.2"
        height="10.2"
        rx="2.2"
        stroke="currentColor"
        strokeWidth="1.3"
      />
      <path d="M8 2.9v10.2" stroke="currentColor" strokeWidth="1.3" />
    </svg>
  )
}

/** 章头「保存」：一个软盘。正在写盘时中间的横线换成一个点。 */
function SaveIcon({ busy }: { busy: boolean }): React.ReactElement {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M3.1 2.9h7.2l2.6 2.6v7.6H3.1z" stroke="currentColor" strokeWidth="1.3" />
      <path d="M5.7 2.9h4.2v3.3H5.7z" stroke="currentColor" strokeWidth="1.15" />
      {busy ? (
        <circle cx="8" cy="9.9" r="1.15" fill="currentColor" />
      ) : (
        <path d="M5.7 9.9h4.6" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" />
      )}
    </svg>
  )
}

/** 章头「源码」：`</>`，一眼就是看标记的那一档。 */
function SourceIcon(): React.ReactElement {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M5.5 4.3 2.3 8l3.2 3.7M10.5 4.3 13.7 8l-3.2 3.7"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/** 章头「编辑器设置」：一枚齿轮，和图里最后那一个同一个意思。 */
function GearIcon(): React.ReactElement {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="3.1" stroke="currentColor" strokeWidth="1.7" />
      <path
        d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/**
 * The chapter row's menu icons: 13px strokes that inherit the item's colour.
 *
 * A menu of ten text rows reads as a wall of words; one glyph per row is what makes
 * 「上移」 and 「下移」 tell apart at a glance. Kept as paths (no icon font, no sprite)
 * so the tree stays self-contained.
 */
type MenuIconName =
  | 'up'
  | 'down'
  | 'volume'
  | 'chat'
  | 'export'
  | 'copy'
  | 'copyRelative'
  | 'reveal'
  | 'rename'
  | 'trash'

const MENU_ICONS: Record<MenuIconName, React.ReactNode> = {
  up: (
    <>
      <path d="M7 11.6V2.6" />
      <path d="M3.7 5.9 7 2.6l3.3 3.3" />
    </>
  ),
  down: (
    <>
      <path d="M7 2.4v9" />
      <path d="M3.7 8.1 7 11.4l3.3-3.3" />
    </>
  ),
  // 移到另一个卷：一个文件夹，箭头往里落
  volume: (
    <>
      <path d="M2 3.4h3.2l1.1 1.5h5.7v6.5H2z" />
      <path d="M7 6.6v2.7M5.8 8.1 7 9.3l1.2-1.2" />
    </>
  ),
  // 引用到会话：一个对话气泡
  chat: <path d="M2.4 3.2h9.2v5.9H6.5L3.9 11.4V9.1H2.4z" />,
  // 导出：从托盘里往上送出
  export: (
    <>
      <path d="M7 9.2V2.6" />
      <path d="M4.4 5.2 7 2.6l2.6 2.6" />
      <path d="M2.6 9.4v2.1h8.8V9.4" />
    </>
  ),
  // 复制路径：两张叠起来的纸
  copy: (
    <>
      <rect x="2.3" y="2.3" width="6.1" height="6.1" rx="1.3" />
      <rect x="5.6" y="5.6" width="6.1" height="6.1" rx="1.3" />
    </>
  ),
  // 相对路径：外面那张纸是虚线（它是「相对」的那一层）
  copyRelative: (
    <>
      <rect x="2.3" y="2.3" width="5.4" height="5.4" rx="1.2" />
      <path d="M9.9 5.8v5.9H5.6" strokeDasharray="1.8 1.5" />
    </>
  ),
  // 在文件管理器中显示：文件夹，右上角一个往外的小箭头
  reveal: (
    <>
      <path d="M2 3.4h3.2l1.1 1.5h5.7v6.5H2z" />
      <path d="M9.1 9 11.6 6.5M10 6.5h1.6v1.6" />
    </>
  ),
  rename: <path d="M9.4 2.7 11.3 4.6 5.9 10.1l-3 .9.9-3z" />,
  trash: (
    <>
      <path d="M2.9 4.4h8.2" />
      <path d="M5.6 4.4V2.8h2.8v1.6" />
      <path d="M4.1 4.4l.6 7.1h4.6l.6-7.1" />
    </>
  ),
}

function MenuIcon({ name }: { name: MenuIconName }): React.ReactElement {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 14 14"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.15"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {MENU_ICONS[name]}
    </svg>
  )
}

/** Copy text, falling back to a hidden textarea where the async API is unavailable. */
async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text)
    return
  } catch {
    // Fall through: an http host or an old engine still has the old path.
  }
  const area = document.createElement('textarea')
  area.value = text
  area.setAttribute('readonly', '')
  area.style.position = 'fixed'
  area.style.top = '-1000px'
  area.style.opacity = '0'
  document.body.appendChild(area)
  area.select()
  const copied = document.execCommand('copy')
  area.remove()
  if (!copied) throw new Error('clipboard unavailable')
}

/**
 * True while the viewport matches `query`. The panel can be squeezed by the host
 * layout (a split console, a small window), so the project view watches its own
 * width instead of assuming a desktop-sized pane.
 */
function useMedia(query: string): boolean {
  const [matches, setMatches] = React.useState(false)
  React.useEffect(() => {
    const mql = window.matchMedia(query)
    const update = (): void => setMatches(mql.matches)
    update()
    mql.addEventListener('change', update)
    return () => mql.removeEventListener('change', update)
  }, [query])
  return matches
}

const page: React.CSSProperties = {
  display: 'flex',
  height: '100%',
  minHeight: 0,
  position: 'relative',
  background: 'var(--mt-bg)',
  color: 'var(--mt-text)',
}

const backdrop: React.CSSProperties = {
  position: 'absolute',
  inset: 0,
  zIndex: 30,
  background: 'rgba(0,0,0,0.28)',
}
const drawerTree: React.CSSProperties = {
  position: 'absolute',
  left: 0,
  top: 0,
  bottom: 0,
  zIndex: 31,
  width: 260,
  boxShadow: '0 0 24px rgba(0,0,0,0.2)',
}
const drawerRail: React.CSSProperties = {
  position: 'absolute',
  right: 0,
  top: 0,
  bottom: 0,
  zIndex: 31,
  width: 'min(340px, 92vw)',
  boxShadow: '0 0 24px rgba(0,0,0,0.2)',
}
const treePane: React.CSSProperties = {
  // The slot owns the width; `border-box` keeps the 1px divider inside it instead of
  // making the pane one pixel wider than the number the layout maths uses.
  boxSizing: 'border-box',
  width: '100%',
  flex: '1 1 auto',
  display: 'flex',
  flexDirection: 'column',
  gap: 2,
  padding: '10px 8px',
  borderRight: '1px solid var(--mt-line)',
  overflowY: 'auto',
  background: 'var(--mt-tree-bg)',
}

/**
 * A pane plus its divider.
 *
 * The divider is positioned against this slot, not against the scrolling pane
 * inside it: an absolutely positioned child of an `overflow: auto` box scrolls away
 * with the content, and a divider that disappears when a long chapter list scrolls
 * is worse than no divider.
 */
const paneSlot: React.CSSProperties = {
  position: 'relative',
  flex: '0 0 auto',
  display: 'flex',
  minWidth: 0,
  minHeight: 0,
}

const mainPane: React.CSSProperties = {
  flex: '1 1 auto',
  minWidth: 0,
  display: 'flex',
  flexDirection: 'column',
  position: 'relative',
  background: 'var(--mt-doc-raised)',
}

/** 章头图标按钮的统一尺寸：正方形、无文字，靠 aria-label 和悬浮说明说事。 */
const barIcon: React.CSSProperties = {
  ...button,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: '0 8px',
}

const chapterBar: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  rowGap: 6,
  minHeight: 48,
  padding: '6px 20px',
  borderBottom: '1px solid var(--mt-line)',
  flex: '0 0 auto',
  // Narrow panels (rail open, or a squeezed console) wrap onto a second row
  // instead of squeezing button labels into two lines.
  flexWrap: 'wrap',
}

const bookTitle: React.CSSProperties = {
  margin: 0,
  fontFamily: 'var(--mt-serif)',
  fontSize: uiFont(13.5),
  letterSpacing: '0.03em',
  fontWeight: 600,
  maxWidth: 260,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
}

/**
 * A volume reads as a section heading, not as one more row: hairline under it,
 * letter-spaced small caps, and the chapter list hanging from a guide line below.
 */
const volumeTitle: React.CSSProperties = {
  position: 'relative',
  margin: '14px 4px 4px',
  padding: '0 0 5px',
  borderBottom: '1px solid var(--mt-line)',
  fontSize: uiFont(10.5),
  fontWeight: 600,
  letterSpacing: '0.16em',
  color: 'var(--mt-text-3)',
  display: 'flex',
  alignItems: 'center',
  gap: 6,
}
const chapterList: React.CSSProperties = {
  listStyle: 'none',
  margin: '3px 0 0',
  padding: '0 2px 0 16px',
  display: 'flex',
  flexDirection: 'column',
  gap: 1,
  position: 'relative',
}
/**
 * 一章两行：上面是章名，下面是字数与定稿小字。
 *
 * 单行放不下「字数 + 定稿 ✓ + ⋯」这一串——234px 的目录里，长章名会被截成七八个
 * 字。两行之后章名拿到整行宽度；草稿行只留字数，定稿行才多一行小字。
 */
const chapterRow = (active: boolean): React.CSSProperties => ({
  gridColumn: 1,
  gridRow: '1 / span 2',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'stretch',
  justifyContent: 'center',
  gap: 1,
  minWidth: 0,
  padding: '4px 6px 5px 9px',
  borderRadius: 5,
  border: 'none',
  textAlign: 'left',
  fontSize: uiFont(12.5),
  font: 'inherit',
  cursor: 'pointer',
  color: active ? 'var(--mt-text)' : 'var(--mt-text-2)',
  background: 'transparent',
})
/** 行底那一行：字数与定稿小字，都在章名下面。 */
const chapterMeta: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  minWidth: 0,
}
/** A chapter title is prose, so it is set in the reading face. */
const chapterName: React.CSSProperties = {
  minWidth: 0,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  fontFamily: 'var(--mt-serif)',
  fontSize: uiFont(13),
}
const chapterWords: React.CSSProperties = {
  fontSize: uiFont(11),
  color: 'var(--mt-text-3)',
  flex: '0 0 auto',
  whiteSpace: 'nowrap',
}
/**
 * A settled row says so under its title; a draft row says nothing.
 *
 * The control is the seal in the chapter bar. One state, one label, one control:
 * the row is a reading surface, not a second toolbar.
 */
const chapterState: React.CSSProperties = {
  flex: '0 0 auto',
  fontSize: uiFont(10.5),
  lineHeight: '15px',
  letterSpacing: '0.04em',
  color: 'var(--mt-ok)',
  whiteSpace: 'nowrap',
}
/**
 * 章首定稿印：一枚小方印 + 一句动作提示，说状态，也是唯一的入口。
 *
 * Draft is a dashed, quieter stamp that still works: one click settles the
 * chapter, exactly like the old row circle did. The word next to it is the
 * action, not a second status: 「标记完成」 or 「继续编辑」.
 */
const chapterSeal = (done: boolean): React.CSSProperties => ({
  display: 'inline-flex',
  alignItems: 'center',
  gap: 7,
  padding: '2px 7px 2px 2px',
  border: 'none',
  background: 'transparent',
  color: done ? 'var(--mt-accent)' : 'var(--mt-text-2)',
  font: 'inherit',
  cursor: 'pointer',
  flex: '0 0 auto',
})
const chapterSealMark = (done: boolean): React.CSSProperties => ({
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: 30,
  height: 30,
  flex: '0 0 auto',
  borderRadius: 5,
  border: `1px ${done ? 'solid' : 'dashed'} ${done ? 'var(--mt-seal)' : 'var(--mt-line-3)'}`,
  background: done ? 'color-mix(in srgb, var(--mt-accent) 4%, transparent)' : 'transparent',
  color: done ? 'var(--mt-accent)' : 'var(--mt-text-2)',
  fontFamily: 'var(--mt-serif)',
  fontSize: uiFont(14),
  lineHeight: 1,
  transform: 'rotate(-3deg)',
  opacity: done ? 0.9 : 0.72,
})
const chapterSealLabel: React.CSSProperties = {
  fontSize: uiFont(11),
  lineHeight: 1.2,
  letterSpacing: '0.04em',
  whiteSpace: 'nowrap',
  color: 'inherit',
}

/**
 * 卷行 / 章行的菜单：贴着点开它的那一行弹出来。
 *
 * 原来是「按文档流排在后面」的：章行的菜单排在整卷章节之后，点了一下屏里看不到
 * 任何变化（菜单在列表末尾，甚至滚出了视野）。`.motai-menu` 本来就是 absolute，
 * 这里只给偏移——行与卷都是定位祖先，菜单因此落在 `⋯` 的正下方。
 */
const chapterMenuPos: React.CSSProperties = { right: 2, top: 22 }
const volumeMenuPos: React.CSSProperties = { right: 2, top: '100%', marginTop: 2 }
const railPane: React.CSSProperties = {
  boxSizing: 'border-box',
  width: '100%',
  flex: '1 1 auto',
  borderLeft: '1px solid var(--mt-line)',
  minHeight: 0,
  background: 'var(--mt-bg)',
}
/** The collapsed rail: tabs as a bookmark strip. Its width is also a layout input. */
const RAIL_STRIP_W = 48
const railStrip: React.CSSProperties = {
  width: RAIL_STRIP_W,
  flex: '0 0 auto',
  borderLeft: '1px solid var(--mt-line)',
  background: 'var(--mt-tree-bg)',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: 4,
  padding: '12px 0',
  overflowY: 'auto',
}
/**
 * Vertical tab labels. Single characters (资/纲/细/…) read like abbreviations and
 * nobody can tell what 细 is; a rotated two-character label costs the same width
 * and is self-explanatory.
 */
const stripButton: React.CSSProperties = {
  width: 30,
  flex: '0 0 auto',
  padding: '10px 0',
  borderRadius: 8,
  border: 'none',
  // 底色/字色/字重都交给 `.motai-rail-strip-tab` 那套 CSS：折叠态与展开态必须长得一样，
  // 两处各写一份就一定会跑偏（原来展开是深字、折叠才是 accent）。
  font: 'inherit',
  fontSize: uiFont(11.5),
  letterSpacing: '0.24em',
  writingMode: 'vertical-rl',
  textOrientation: 'upright',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  whiteSpace: 'nowrap',
  cursor: 'pointer',
}
/** 折叠态的「展开右栏」：有边框、写了字，和左边目录书脊同一个做法，不是一条看不见的缝。 */
const stripExpand: React.CSSProperties = {
  width: 30,
  flex: '0 0 auto',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: 3,
  padding: '7px 0 9px',
  marginBottom: 2,
  borderRadius: 8,
  border: '1px solid var(--mt-line-2)',
  background: 'var(--mt-surface)',
  color: 'var(--mt-text-2)',
  font: 'inherit',
  fontSize: uiFont(11.5),
  cursor: 'pointer',
}
const stripExpandChevron: React.CSSProperties = { fontSize: uiFont(13), lineHeight: 1 }
const stripExpandLabel: React.CSSProperties = {
  writingMode: 'vertical-rl',
  textOrientation: 'upright',
  whiteSpace: 'nowrap',
  letterSpacing: '0.12em',
  lineHeight: 1.1,
}
const editorWrap: React.CSSProperties = { flex: '1 1 auto', minHeight: 0, overflow: 'hidden' }

/**
 * The folded chapter list: a spine strip instead of the tree.
 *
 * It is a *button*, not a decoration: the only way back must be findable after the
 * list disappears, so the strip keeps a bordered chevron at the top plus the vertical
 * 目录 label. The width is also a layout input, like `RAIL_STRIP_W`.
 */
const TREE_SPINE_W = 40
const treeSpine: React.CSSProperties = {
  boxSizing: 'border-box',
  width: TREE_SPINE_W,
  flex: '0 0 auto',
  borderRight: '1px solid var(--mt-line)',
  background: 'var(--mt-tree-bg)',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  padding: '6px 0',
  minHeight: 0,
}
const treeSpineButton: React.CSSProperties = {
  width: 30,
  flex: '0 0 auto',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: 6,
  padding: '9px 0',
  borderRadius: 7,
  border: '1px solid var(--mt-line-2)',
  background: 'var(--mt-surface)',
  color: 'var(--mt-text-2)',
  font: 'inherit',
  fontSize: uiFont(12),
  cursor: 'pointer',
}
const treeSpineLabel: React.CSSProperties = {
  writingMode: 'vertical-rl',
  textOrientation: 'upright',
  // `nowrap` is what keeps 目录 one column: without it a larger UI font makes the
  // label wrap into two right-to-left columns, which reads as horizontal "录 目"
  // spilling out of the button — exactly how the spine looked at 特大 size.
  whiteSpace: 'nowrap',
  lineHeight: 1.1,
  letterSpacing: '0.12em',
  fontSize: uiFont(11.5),
  color: 'var(--mt-text-3)',
}
/** Which book this list belongs to, written down the spine so the strip says something. */
const treeSpineBook: React.CSSProperties = {
  writingMode: 'vertical-rl',
  textOrientation: 'upright',
  flex: '1 1 auto',
  minHeight: 0,
  overflow: 'hidden',
  marginTop: 10,
  fontSize: uiFont(11),
  letterSpacing: '0.16em',
  color: 'var(--mt-text-3)',
}
/**
 * The way into the folded state: a labelled control in the tree's sticky header.
 * Icon-only would be cheaper, but this is the thing that must not be missed.
 */
const treeFoldButton: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  flex: '0 0 auto',
  padding: '2px 7px',
  borderRadius: 5,
  border: '1px solid var(--mt-line-2)',
  background: 'var(--mt-surface)',
  color: 'var(--mt-text-2)',
  font: 'inherit',
  fontSize: uiFont(11),
  cursor: 'pointer',
}
/**
 * The volume fold control spells itself out — a tiny chevron reads as decoration, and
 * 「收起 / 展开」 needs no guessing. It sits after the volume name, with the row's
 * other actions, so it never looks like part of the title.
 */
const volumeFold: React.CSSProperties = {
  flex: '0 0 auto',
  display: 'inline-flex',
  alignItems: 'center',
  gap: 2,
  padding: '0 4px',
  border: 'none',
  background: 'transparent',
  color: 'var(--mt-text-2)',
  font: 'inherit',
  fontSize: uiFont(10.5),
  letterSpacing: '0.02em',
  whiteSpace: 'nowrap',
  cursor: 'pointer',
}
const volumeClosedCount: React.CSSProperties = {
  flex: '0 0 auto',
  fontSize: uiFont(10),
  color: 'var(--mt-text-3)',
  whiteSpace: 'nowrap',
}
/**
 * How many passages may be quoted at once.
 *
 * Mirrors the Host's own cap: the UI must never accept a quote the prompt will
 * then silently drop. Kept here rather than imported because the panel and the
 * prompt disagree on nothing else about quotes.
 */
const QUOTE_LIMIT = 6
/** 源码视图按下去之后的按钮：一张浅底，和目录里的活动行同一个意思。 */
const barIconOn: React.CSSProperties = {
  background: 'var(--mt-surface-3)',
  // 写整套 border，不单改 border-color：混用简写与 longhand 时，取消按下态会留下浏览器默认的
  // 一圈白边/黑边（简写里的颜色被抹掉，退回 UA 的 ButtonBorder）。
  border: '1px solid var(--mt-accent-line)',
  color: 'var(--mt-accent)',
}

const previewWrap: React.CSSProperties = {
  flex: '1 1 auto',
  minHeight: 0,
  overflowY: 'auto',
  padding: '52px 32px 45vh',
}
const composer: React.CSSProperties = {
  position: 'absolute',
  left: '50%',
  transform: 'translateX(-50%)',
  bottom: 18,
  zIndex: 4,
  width: 'min(604px, calc(100% - 48px))',
  maxHeight: '52%',
  overflowY: 'auto',
  display: 'flex',
  flexDirection: 'column',
  gap: 0,
  padding: '10px 12px',
  borderRadius: 12,
  border: '1px solid var(--mt-line-2)',
  // No backdrop-filter: in Chrome it clips a block widget at the end of the
  // manuscript. A 92% surface keeps the composer legible without the blur.
  background: 'color-mix(in srgb, var(--mt-surface) 92%, transparent)',
  boxShadow: 'var(--mt-shadow)',
  transition: 'box-shadow 160ms ease, border-color 160ms ease',
}
/** The page fades under the composer instead of being cut by a hard border. */
const composerFade: React.CSSProperties = {
  position: 'absolute',
  left: 0,
  right: 0,
  bottom: 0,
  height: 104,
  zIndex: 3,
  pointerEvents: 'none',
  background:
    'linear-gradient(to top, var(--mt-doc-raised) 24%, color-mix(in srgb, var(--mt-doc-raised) 62%, transparent) 64%, transparent)',
}
const composerInput: React.CSSProperties = {
  border: 'none',
  outline: 'none',
  background: 'transparent',
  color: 'var(--mt-text)',
  fontSize: uiFont(12.5),
  font: 'inherit',
  flex: '1 1 auto',
  minWidth: 0,
}
/** The typed line and the action that ships it: one row, the button at its end. */
const composerEntry: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
}
/**
 * 静默态仍留在输入行里的「续写 / 写下一章」。
 *
 * 输入栏收起时如果把这一颗也藏起来，作者会以为功能没了；审稿、拟细纲和模型仍只在
 * 展开态出现，主行动不藏。
 */
const composerQuick: React.CSSProperties = {
  height: 24,
  padding: '0 9px',
  display: 'inline-flex',
  alignItems: 'center',
  gap: 3,
  borderRadius: 999,
  border: '1px solid var(--mt-line)',
  background: 'transparent',
  color: 'var(--mt-text-2)',
  fontSize: uiFont(10.5),
  whiteSpace: 'nowrap',
  flex: '0 0 auto',
  cursor: 'pointer',
  font: 'inherit',
}
/** Send sits at the end of the input, not the pill row: that row already has the
 *  shortcut hint and the model capsule pinned right. Disabled stays visible, so the
 *  button does not appear only once there is something to send. */
const sendButton = (enabled: boolean): React.CSSProperties => ({
  height: 25,
  padding: '0 10px',
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  borderRadius: 6,
  border: `1px solid ${enabled ? 'var(--mt-accent)' : 'var(--mt-line-2)'}`,
  background: enabled ? 'var(--mt-accent)' : 'var(--mt-surface-2)',
  color: enabled ? 'var(--mt-on-accent)' : 'var(--mt-text-3)',
  fontSize: uiFont(11.5),
  whiteSpace: 'nowrap',
  flex: '0 0 auto',
  cursor: enabled ? 'pointer' : 'default',
  font: 'inherit',
})
const composerRow: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }
/** The session's answer, docked at the top of the composer card. */
const receiptBox: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
  paddingBottom: 9,
  borderBottom: '1px solid var(--mt-line)',
}
const receiptHead: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  fontSize: uiFont(11.5),
  color: 'var(--mt-text-2)',
}
/** Composer label key per write mode, so the receipt can name what was sent. */
const MODE_KEYS: Readonly<Record<WriteMode, string>> = {
  continue: 'aiContinue',
  instruct: 'aiInstruct',
  review: 'aiReview',
  beats: 'aiBeats',
  rewrite: 'aiRewrite',
  state: 'aiState',
  // Not offered from the composer; the label exists so the map stays exhaustive.
  cover: 'bookFormAi',
}
/**
 * One writing action the author asked for.
 *
 * Jobs are queued in the panel, not in the session: the session takes prompts in
 * order but a prompt that is queued looks exactly like a prompt that is running,
 * and the answer to the *previous* action then shows up under the newest one. So
 * every job keeps its own inputs, gets its own request id, and holds the front of
 * the queue until *its* answer arrives.
 */
interface WriteJob {
  id: string
  mode: WriteMode
  chapterId: string
  /** The author's words; the task sentence is prepended when the job is posted. */
  instruction: string
  selection?: string
  range?: { from: number; to: number } | null
  quotes: WriteQuote[]
  /** Set once the Host has taken the prompt in. */
  requestId?: string
  /** Notice to show when this job starts, e.g. 「已新建一章，正在写它」. */
  notice?: string
}

/** The sentence that turns a mode into a task; the author's words follow it. */
function taskOf(mode: WriteMode): string {
  switch (mode) {
    case 'instruct':
      // 不掺「往下写」：作者写的是要改什么，不是要接着写。
      return '按作者的要求处理这一章：他没说的地方不要动。'
    case 'review':
      return '按 motai-workflow 第 4 步严格审这一章，只输出问题清单，不要改文件。'
    case 'beats':
      return '先给这一章拟细纲：5–8 个 beat，写进本章的细纲文件，不要动正文。'
    case 'state':
      return '只整理状态，不改正文：按这一章核对 state/ 下的五份文件，缺的补上、错的改掉，拿不准标 TODO。'
    case 'rewrite':
      return '按审稿意见改写选中的片段，只改这一段。'
    default:
      return '接着这一章的结尾往下写，保持人称与视角。'
  }
}

const queueStrip: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  flexWrap: 'wrap',
  fontSize: uiFont(11.5),
  color: 'var(--mt-text-2)',
}
const queueChip = (running: boolean): React.CSSProperties => ({
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  height: 22,
  padding: '0 8px',
  borderRadius: 999,
  border: `1px solid ${running ? 'var(--mt-accent-line)' : 'var(--mt-line-2)'}`,
  background: running ? 'var(--mt-surface-2)' : 'var(--mt-surface)',
  color: running ? 'var(--mt-accent)' : 'var(--mt-text-2)',
  whiteSpace: 'nowrap',
})
const queueDot: React.CSSProperties = {
  width: 5,
  height: 5,
  borderRadius: 999,
  background: 'var(--mt-accent)',
}
const queueX: React.CSSProperties = {
  border: 'none',
  background: 'transparent',
  color: 'var(--mt-text-3)',
  fontSize: uiFont(11),
  lineHeight: 1,
  padding: '0 1px',
  cursor: 'pointer',
  font: 'inherit',
}
const receiptBody: React.CSSProperties = {
  margin: 0,
  maxHeight: '26vh',
  overflowY: 'auto',
  padding: '8px 10px',
  borderRadius: 8,
  background: 'var(--mt-surface-2)',
  color: 'var(--mt-text)',
  fontSize: uiFont(12),
  lineHeight: 1.72,
  whiteSpace: 'pre-wrap',
  wordBreak: 'break-word',
  font: 'inherit',
}
const pill: React.CSSProperties = {
  height: 25,
  padding: '0 9px',
  display: 'inline-flex',
  alignItems: 'center',
  gap: 5,
  borderRadius: 6,
  border: '1px solid var(--mt-line-2)',
  background: 'var(--mt-surface)',
  color: 'var(--mt-text-2)',
  fontSize: uiFont(11.5),
  whiteSpace: 'nowrap',
  flex: '0 0 auto',
  cursor: 'pointer',
  font: 'inherit',
}
const banner = (tone: 'warn' | 'error'): React.CSSProperties => ({
  margin: '8px 16px 0',
  padding: '8px 12px',
  borderRadius: 8,
  fontSize: uiFont(12),
  border: '1px solid var(--mt-line)',
  background: 'var(--mt-surface)',
  color: tone === 'error' ? 'var(--mt-error)' : 'var(--mt-warn)',
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  flexWrap: 'wrap',
})

const PREVIEW_CSS = `
.motai-composer:focus-within { border-color: var(--mt-line-3); box-shadow: var(--mt-shadow-lift); }
.motai-composer input:focus-visible { outline: none; }
.motai-composer input::placeholder { color: var(--mt-text-3); }

/* Typography lives in .motai-prose (theme.ts); this only styles markdown bits. */
.motai-preview h1, .motai-preview h2, .motai-preview h3 { margin: 1.4em 0 .6em; }
.motai-preview > h1:first-child, .motai-preview > h2:first-child { margin-top: 0; }
.motai-preview blockquote { margin: .8em 0; padding-left: 12px; border-left: 3px solid var(--mt-line-2); color: var(--mt-text-2); }
.motai-preview code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: .9em; padding: 1px 4px; border-radius: 4px; background: var(--mt-surface-2); }
.motai-preview pre { padding: 12px; border-radius: 8px; background: var(--mt-surface-2); overflow-x: auto; }
.motai-preview hr { border: none; border-top: 1px solid var(--mt-line); margin: 1.6em 0; }
.motai-row {
  display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; column-gap: 2px;
}
`

/**
 * The chapter tree's own rules: the guide line and its status dots, and the word
 * count that only shows on the row you point at.
 *
 * Kept as CSS because these are pseudo-elements and hover states — neither can be
 * an inline style. Everything that *can* be inline (fonts, paddings, colours) stays
 * next to the component above.
 */
const TREE_CSS = `
.motai-volume:first-of-type .motai-volume-head { margin-top: 2px; }
.motai-chapters::before {
  content: ''; position: absolute; left: 7px; top: 6px; bottom: 6px;
  width: 1px; background: var(--mt-line-2);
}
.motai-row { position: relative; }
.motai-row::before {
  content: ''; position: absolute; left: 5px; top: 13px;
  width: 4px; height: 4px; border-radius: 50%; background: var(--mt-line-3);
}
.motai-row[data-status="done"]::before { background: var(--mt-ok); }
.motai-row[data-active="1"]::before { background: var(--mt-accent); }
.motai-volume-fold:hover, .motai-volume-fold:focus-visible { color: var(--mt-text); }
.motai-row > button:first-child:hover { background: var(--mt-surface-2); }
/* 底色画在整行上：章名、⋯ 与圆环同属一行，悬停/当前章的底不该在中间断掉。 */
.motai-row { border-radius: 5px; }
.motai-row:hover { background: var(--mt-surface-2); }
.motai-row[data-active="1"] { background: color-mix(in srgb, var(--mt-accent) 7%, transparent); }
.motai-row > button:first-child:hover, .motai-row > button:first-child { background: transparent; }
`

/**
 * 右栏页签的选中/悬浮：折叠成书脊、展开成横排，用的是同一套规则。
 *
 * 内联样式写不了 `:hover`，而 `[data-active]` 又要与折叠态共用，所以两边都只留
 * 布局在内联、颜色在这里。以前展开态写的是「深字 + surface-2」、折叠态是
 * 「accent 字 + surface-3」，同一个页签换个形态就换了颜色。
 */
const RAIL_TABS_CSS = `
.motai-rail-tab,
.motai-rail-strip-tab {
  background: transparent;
  color: var(--mt-text-3);
  font-weight: 400;
  transition: background-color .12s ease, color .12s ease;
}
.motai-rail-tab:hover,
.motai-rail-strip-tab:hover {
  background: var(--mt-surface-2);
  color: var(--mt-text-2);
}
.motai-rail-tab[data-active='1'],
.motai-rail-strip-tab[data-active='1'] {
  background: var(--mt-surface-3);
  color: var(--mt-accent);
  font-weight: 600;
}
.motai-rail-tab[data-active='1']:hover,
.motai-rail-strip-tab[data-active='1']:hover {
  background: var(--mt-surface-3);
  color: var(--mt-accent);
}
.motai-rail-collapse:hover {
  border-color: var(--mt-accent-line);
  background: var(--mt-surface-3);
  color: var(--mt-text);
}
.motai-rail-strip-expand:hover {
  border-color: var(--mt-line-3);
  background: var(--mt-surface-2);
  color: var(--mt-text);
}
`

type SaveState = 'idle' | 'saving' | 'saved' | 'error' | 'conflict'

function findChapter(tree: BookTree, id: string): ChapterNode | undefined {
  for (const volume of tree.volumes) {
    const found = volume.chapters.find((chapter) => chapter.id === id)
    if (found) return found
  }
  return undefined
}

/**
 * One chapter's status replaced, everything else shared.
 *
 * 「完成」是对这一版正文的判断，所以保存回来的 `status` 必须立刻落到树上：左侧绿点、
 * 头栏徽章和按钮都读 `tree`，等下一次整树刷新会看到"标了完成却还绿着"。
 */
function withChapterStatus(tree: BookTree, id: string, status: ChapterStatus): BookTree {
  return {
    ...tree,
    volumes: tree.volumes.map((volume) => ({
      ...volume,
      chapters: volume.chapters.map((chapter) =>
        chapter.id === id ? { ...chapter, status } : chapter),
    })),
  }
}

/** The volume a delete should merge into: the named volume right before `volume`. */
function previousVolume(tree: BookTree, volume: string): string | null {
  const named = tree.volumes.filter((item) => item.id !== '')
  const index = named.findIndex((item) => item.id === volume)
  if (index <= 0) return null
  return named[index - 1]?.id ?? null
}

function firstChapter(tree: BookTree): ChapterNode | undefined {
  for (const volume of tree.volumes) {
    if (volume.chapters[0]) return volume.chapters[0]
  }
  return undefined
}

export interface ProjectProps {
  ctx: ClientContext
  bookId: string
  /** Chapter to land on (from the shelf's hero / recent list); first chapter otherwise. */
  initialChapterId?: string
  /** Library-wide preferences (autosave debounce, export format). */
  settings: MotaiSettings | null
  /**
   * Device-local typography. The chapter bar's `Aa` / ⚙ popovers write through
   * `onAppearanceChange`, so this view never keeps a copy of its own.
   */
  appearance: Appearance
  onAppearanceChange: (patch: Partial<Appearance>) => void
  onBack: () => void
  onError: (message: string) => void
  /** Jump to the settings page, where the default model lives. */
  onOpenSettings?: () => void
  /**
   * 制作面跳过来的出处：落在这篇文档上，定位到这一段。
   * `key` 让"再点一次同一段"也能重新定位。
   */
  revealSource?: { path: string; index?: number; excerpt?: string; key: number } | null
  /** 目标用掉了：面板据此清空，避免每次重渲染都重新定位。 */
  onSourceRevealed?: () => void
  /** Started by the opening wizard: show its progress until the author dismisses it. */
  guideRequest?: GuideStartResult | null
  onGuideDone?: () => void
}

export function Project({
  ctx,
  bookId,
  initialChapterId,
  settings,
  appearance,
  onAppearanceChange,
  onBack,
  onError,
  onOpenSettings,
  revealSource,
  onSourceRevealed,
  guideRequest = null,
  onGuideDone,
}: ProjectProps) {
  const t = useTranslate(ctx)
  const locale = useLocaleId(ctx)
  /**
   * Where this book was left. Read once: the panel is unmounted whenever the host
   * shows the conversation, and this is what brings the same chapter back.
   */
  const memory = React.useMemo(() => readMemory(), [])
  const restored = memory.bookId === bookId
  /**
   * The desk this book was left in the middle of.
   *
   * `memo.ts` remembers *where* the author was; this remembers *what was going on*
   * there — typed text, the quotes row, a rewrite card, a job waiting for its answer.
   * The panel is unmounted whenever another workspace or the conversation is shown,
   * so without it every return looked like a freshly opened book.
   */
  const desk = React.useMemo(() => loadWorkbench(bookId), [bookId])
  /** Only the first chapter read of this mount may be skipped in favour of `desk`. */
  const deskUsed = React.useRef(false)
  const [tree, setTree] = React.useState<BookTree | null>(null)
  const [chapterId, setChapterId] = React.useState<string | null>(
    () => (desk?.chapterId ?? (restored ? memory.chapterId ?? null : null)),
  )
  const [content, setContent] = React.useState(desk?.content ?? '')
  const [etag, setEtag] = React.useState<string | null>(desk?.etag ?? null)
  const [saveState, setSaveState] = React.useState<SaveState>(desk?.saveState ?? 'idle')
  const [preview, setPreview] = React.useState(desk?.preview ?? (restored && memory.preview === true))
  /** Mirrors `preview` for the window-level shortcut handler, which is bound once. */
  const previewRef = React.useRef(false)
  React.useEffect(() => {
    previewRef.current = preview
  }, [preview])
  /**
   * Icon buttons have no text, so they need a tooltip more than anyone — and
   * `title` takes a second to show it. See `hover-tip.tsx`.
   */
  const tip = useHoverTip()
  /** The Host's OS: the file manager has a different name on each one. */
  const [platform, setPlatform] = React.useState('')
  React.useEffect(() => {
    let live = true
    void api
      .health()
      .then((report) => {
        if (live) setPlatform(report.platform)
      })
      .catch(() => {
        // A failed probe only costs the precise wording of one menu item.
      })
    return () => {
      live = false
    }
  }, [])
  const [sessionBusy, setSessionBusy] = React.useState(false)
  /** Actions waiting for the panel's turn to post them, in click order. */
  const [queue, setQueue] = React.useState<WriteJob[]>(desk?.queue ?? [])
  /** The one job on the wire; `requestId` arrives when the Host takes it in. */
  const [activeJob, setActiveJob] = React.useState<WriteJob | null>(desk?.activeJob ?? null)
  /** True while the session still holds our prompt in its own inbox (it was busy). */
  const [sessionQueued, setSessionQueued] = React.useState(false)
  /** A request handed to the writing session; the panel stays put and watches it. */
  const [handoff, setHandoff] = React.useState<{ sessionId: string; mode: WriteMode; chapterId: string } | null>(
    desk?.handoff ?? null,
  )
  /** The session rewrote the open chapter while we watched; the buffer was replaced. */
  const [synced, setSynced] = React.useState(desk?.synced ?? false)
  /** That write reopened a settled chapter: the receipt says 退回草稿, not just 已同步. */
  const [syncedReopen, setSyncedReopen] = React.useState(desk?.syncedReopen ?? false)
  /** Last answer of the writing session, shown in place (a review changes no file). */
  const [receipt, setReceipt] = React.useState<
    { mode: WriteMode; text: string; truncated: boolean } | null
  >(desk?.receipt ?? null)
  /** The passage a `rewrite` request was made for; the review puts the result back here. */
  /** A proposed replacement for that passage, decided above the article. */
  const [review, setReview] = React.useState<
    { before: string; after: string; from?: number; to?: number } | null
  >(desk?.review ?? null)
  /** The session answered without a rewritten fragment; the receipt says so. */
  const [rewriteHint, setRewriteHint] = React.useState<string | null>(desk?.rewriteHint ?? null)
  /** Last answer text seen by the poll, to tell "still writing" from "finished". */
  /** Guards the runner: one job on the wire, and the next one waits for its answer. */
  const draining = React.useRef(false)
  const [reviewBusy, setReviewBusy] = React.useState(false)
  const [reviewError, setReviewError] = React.useState<string | undefined>(desk?.reviewError)
  /** One-line confirmation after a decision ("已采纳…"). */
  const [notice, setNotice] = React.useState<string | null>(desk?.notice ?? null)
  const [receiptOpen, setReceiptOpen] = React.useState(desk?.receiptOpen ?? true)
  const [selection, setSelection] = React.useState(desk?.selection ?? '')
  /**
   * Floating tools over the selection.
   *
   * `rect` is where the selection ends on screen (the editor measures it, because
   * only the editor has a CodeMirror view); `mode` is which state the little box
   * is in. Both go away together: no selection, no box.
   */
  const [selectionRect, setSelectionRect] = React.useState<SelectionRect | null>(null)
  const [toolsMode, setToolsMode] = React.useState<'bar' | 'edit' | null>(null)
  /** Instruction typed in the floating card; separate from the composer's box. */
  const [editText, setEditText] = React.useState(desk?.editText ?? '')
  const [editError, setEditError] = React.useState<string | undefined>(undefined)
  const [toolsBounds, setToolsBounds] = React.useState({ width: 0, height: 0 })
  /** Passages quoted into the composer; context for the next action, never a target. */
  const [quotes, setQuotes] = React.useState<Quote[]>(desk?.quotes ?? [])
  const [instruction, setInstruction] = React.useState(desk?.instruction ?? '')
  /** 输入栏的静默/展开：聚焦或有引用/回执/队列时展开；空白失焦后收回一行。 */
  const [composerActive, setComposerActive] = React.useState(false)
  /** Book search: `panel` is the open list, `bar` is where a jump leaves you. */
  const [searchMode, setSearchMode] = React.useState<'panel' | 'bar' | null>(null)
  const [searchQuery, setSearchQuery] = React.useState('')
  const [searchScope, setSearchScope] = React.useState<SearchScope | 'all'>('body')
  const [searchCase, setSearchCase] = React.useState(false)
  const [searchResult, setSearchResult] = React.useState<SearchResult | null>(null)
  const [searchBusy, setSearchBusy] = React.useState(false)
  const [searchIndex, setSearchIndex] = React.useState(0)
  const [searchChapters, setSearchChapters] = React.useState(0)
  /** The range a jump moved to: scrolled into view, caret at its end. */
  const [searchReveal, setSearchReveal] = React.useState<{ from: number; to: number; key: number } | null>(null)
  /**
   * After an accepted rewrite: the replaced passage, marked and scrolled back into view.
   *
   * A ref, not state: it has to be read by the editor in the very commit that adopts
   * the new chapter text, so the caret lands on the new sentence and nothing later
   * puts it back. A state update would need a second render, one commit too late.
   */
  const rewriteReveal = React.useRef<{ from: number; to: number } | null>(null)
  /** 编辑器的“现在就把这一段选中并滚过来”句柄，见 `MarkdownEditor.revealApi`。 */
  const editorReveal = React.useRef<{ revealRange: (from: number, to: number) => void } | null>(null)
  /**
   * A document the rail should open: a 资料 hit from the search list, or the one
   * that was open when the panel was last left (see `memo.ts`). `key` makes a
   * repeat of the same path act again.
   */
  const [pendingDoc, setPendingDoc] = React.useState<{ path: string; key: number } | null>(() =>
    memory.railDoc === undefined ? null : { path: memory.railDoc.path, key: 0 },
  )
  const [railOpen, setRailOpen] = React.useState(() => memory.railOpen === true)
  /** What a session is blocked on, if anything: a question the panel can answer. */
  const { pending: pendingViews, refresh: refreshPending } = usePendingQuestions(bookId)
  const [pendingBusy, setPendingBusy] = React.useState(false)
  const [pendingError, setPendingError] = React.useState<string | null>(null)

  // The rail's place belongs to the desk, like the tab: remember it for the next mount.
  React.useEffect(() => {
    remember({ railOpen })
  }, [railOpen])
  /** The book's navigation page (v2), opened from the title row's `⋯`. */
  const [readmeOpen, setReadmeOpen] = React.useState(false)
  /** 2 = the layered book (six layers); 1 = the pre-v2 `setting/` tree. */
  const layout: 1 | 2 = tree?.book.schemaVersion === 2 ? 2 : 1
  /**
   * The book's layers, as the Host reports them. A v2 book's tabs come from here, so a
   * layer the author added appears without a Client change; a v1 book has none and
   * keeps its fixed set.
   */
  const [railLayers, setRailLayers] = React.useState<LayerView[]>([])
  const [layersReady, setLayersReady] = React.useState(false)
  const [railTab, setRailTab] = React.useState<RailTab>(() => {
    if (!restored) return 'lore'
    const saved = memory.railTab ?? ''
    if (tree?.book.schemaVersion === 1) return tabOr(saved, railTabsFor(1).map((i) => i.id))
    /*
     * A v2 book, or one whose tree has not arrived yet.
     *
     * The tree is always null on a restored mount, so judging by it would drop every
     * v2 tab (`cast`, a custom layer) and land on `lore` → `world` every time. The
     * layer-table effect below is the real check: it falls back once the book's own
     * layers are known, which also covers a layer deleted since the tab was saved.
     */
    if (saved.length > 0) return saved
    return 'lore'
  })
  /**
   * Pane widths, remembered panel-wide rather than per book: a desk keeps its
   * proportions when you switch manuscript. `panes.ts` owns the bounds, so a number
   * saved by an older build cannot leave a pane unusable.
   */
  const [treeWidth, setTreeWidth] = React.useState(() => storedWidth('tree', memory.treeWidth))
  /**
   * The whole chapter list folded to a spine strip, and the volumes folded shut.
   *
   * Both are the author's own state, so they outlive the mount: a 900-chapter book
   * has volumes nobody wants to scroll past, and a writer who folded the tree away
   * to get manuscript width back should not find it reopened on the next click.
   */
  const [treeCollapsed, setTreeCollapsed] = React.useState(() => memory.treeCollapsed === true)
  const [foldedVolumes, setFoldedVolumes] = React.useState<ReadonlySet<string>>(
    () =>
      new Set(
        memory.foldedVolumes !== undefined && memory.foldedVolumes.bookId === bookId
          ? memory.foldedVolumes.ids
          : [],
      ),
  )
  React.useEffect(() => {
    remember({ treeCollapsed })
  }, [treeCollapsed])
  React.useEffect(() => {
    remember({
      foldedVolumes:
        foldedVolumes.size === 0 ? undefined : { bookId, ids: [...foldedVolumes].sort() },
    })
  }, [bookId, foldedVolumes])

  const toggleVolume = React.useCallback((volumeId: string): void => {
    setFoldedVolumes((current) => {
      const next = new Set(current)
      if (next.has(volumeId)) next.delete(volumeId)
      else next.add(volumeId)
      return next
    })
  }, [])
  const [railWidth, setRailWidth] = React.useState(() => storedWidth('rail', memory.railWidth))
  /** Width of the row itself, so the panes can be squeezed against it. 0 until measured. */
  const [rowWidth, setRowWidth] = React.useState(0)
  const pageRef = React.useRef<HTMLDivElement | null>(null)
  React.useEffect(() => {
    const node = pageRef.current
    if (node === null) return
    const observer = new ResizeObserver((entries) => {
      const measured = entries[0]?.contentRect.width
      if (measured !== undefined) setRowWidth(measured)
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  const narrow = useMedia('(max-width: 900px)')
  const narrowRail = useMedia('(max-width: 1080px)')
  // A restored rail on a narrow screen would open as a drawer over the chapter:
  // the memory is for the desk, the drawer is opened on purpose.
  const restoredRail = React.useRef(memory.railOpen === true)
  React.useEffect(() => {
    if (restoredRail.current && narrowRail) setRailOpen(false)
    restoredRail.current = false
  }, [narrowRail])
  const [treeOpen, setTreeOpen] = React.useState(false)
  const treeDrawer = useFocusTrap<HTMLElement>(narrow && treeOpen, () => setTreeOpen(false))
  const railDrawer = useFocusTrap<HTMLElement>(railOpen && narrowRail, () => setRailOpen(false))

  /**
   * The three panes and their arithmetic.
   *
   * `railInline` decides whether the rail is part of the row at all: a strip is 48px
   * of buttons, and a drawer (or nothing) takes no row space. Before the first
   * measurement the row width is unknown, so only the static bounds apply — one
   * frame later the real width arrives and clamps whatever does not fit.
   */
  const railInline = railOpen && !narrowRail
  const rightSpace = railInline ? railWidth : railOpen ? 0 : RAIL_STRIP_W
  const rowRoom = rowWidth > 0 ? rowWidth : Number.POSITIVE_INFINITY
  /**
   * The folded tree still takes a strip, and a narrow window ignores the fold
   * entirely: there the list is a drawer, opened with ☰ when wanted.
   */
  const treeInline = !narrow && !treeCollapsed
  const fit = fitPanes({
    tree: treeWidth,
    rail: railWidth,
    total: rowRoom,
    left: treeInline ? 0 : TREE_SPINE_W,
    right: rightSpace,
    railInline,
    treeInline: narrow || treeInline,
  })
  /**
   * How far each divider may travel *right now*: the neighbour keeps its width, so
   * the only thing a drag may eat is the manuscript, down to its floor.
   */
  const treeMax = Math.max(
    PANE_BOUNDS.tree.min,
    Math.min(PANE_BOUNDS.tree.max, rowRoom - rightSpace - MANUSCRIPT_MIN),
  )
  const railMax = Math.max(
    PANE_BOUNDS.rail.min,
    Math.min(PANE_BOUNDS.rail.max, rowRoom - fit.tree - MANUSCRIPT_MIN),
  )
  /** The tree route failed: show a retry instead of a permanent "loading" line. */
  const [loadFailed, setLoadFailed] = React.useState(false)
  /** `window.prompt` does not exist in the Electron renderer, so ask in-panel. */
  const [menuVolume, setMenuVolume] = React.useState<string | null>(null)
  const [confirmVolume, setConfirmVolume] = React.useState<string | null>(null)
  /** Drag & drop: the chapter being dragged and the row it would land on. */
  const dragging = React.useRef<string | null>(null)
  const [dropHint, setDropHint] = React.useState<{ chapterId?: string; volume: string; after: boolean } | null>(null)
  /**
   * 定稿章的「继续编辑」：先确认，确认后退回草稿再放开编辑。
   *
   * `run` 是确认后接着要做的事（比如「发送」按下的那一条要求）；为空就是单纯的解锁。
   */
  const [unlockAsk, setUnlockAsk] = React.useState<null | { run: (() => void) | null }>(null)
  const [asking, setAsking] = React.useState<null | {
    title: string
    label?: string
    initial: string
    confirm: string
    run: (value: string) => void
  }>(null)
  const [menuChapter, setMenuChapter] = React.useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = React.useState(false)
  const [exportMenu, setExportMenu] = React.useState(false)
  /** 章头的「编辑器设置」浮层：字号、行距、字体、版心都在这一张里。 */
  const [settingsMenu, setSettingsMenu] = React.useState(false)
  /**
   * 源码外观（等宽 + 行号）。只看这一屏，不写进偏好：从读稿切回来还是正文样子。
   */
  const [sourceView, setSourceView] = React.useState(false)
  /** The publish desk is a modal; its state also feeds the 存稿 pill in the header. */
  const [publishOpen, setPublishOpen] = React.useState(false)
  const [publishView, setPublishView] = React.useState<PublishView | null>(null)

  // Menus used to close only on Escape: a mis-click left them covering the tree.
  useDismissOnOutside(
    menuChapter !== null,
    () => {
      setMenuChapter(null)
      setConfirmDelete(false)
    },
    '.motai-menu, .motai-menu-trigger',
  )
  useDismissOnOutside(
    menuVolume !== null,
    () => {
      setMenuVolume(null)
      setConfirmVolume(null)
    },
    '.motai-menu, .motai-menu-trigger',
  )
  useDismissOnOutside(exportMenu, () => setExportMenu(false), '.motai-menu, .motai-menu-trigger')
  useDismissOnOutside(settingsMenu, () => setSettingsMenu(false), '.motai-menu, .motai-menu-trigger')

  const refreshPublish = React.useCallback(async (): Promise<void> => {
    try {
      setPublishView(await api.publish(bookId))
    } catch {
      // The desk owns its own error surface; the pill simply stays absent.
    }
  }, [bookId])

  React.useEffect(() => {
    void refreshPublish()
  }, [refreshPublish])

  const dirty = React.useRef(desk?.dirty === true)
  const composing = React.useRef(false)
  const contentRef = React.useRef(content)
  contentRef.current = content
  const etagRef = React.useRef(etag)
  etagRef.current = etag
  const chapterRef = React.useRef(chapterId)
  chapterRef.current = chapterId
  /** The tree as of this render, so a poll can compare before/after a refresh. */
  const treeRef = React.useRef(tree)
  treeRef.current = tree
  const saveStateRef = React.useRef(saveState)
  saveStateRef.current = saveState
  /** Offsets of the current selection, for putting an accepted rewrite back. */
  const selectionRange = React.useRef<{ from: number; to: number } | null>(desk?.selectionRange ?? null)

  // Everything a *fresh mount* cannot ask the Host for. Written through a ref so
  // the unmount hook sees this render's values without re-subscribing every time.
  const deskSnapshot = React.useRef<WorkbenchSnapshot | null>(null)
  deskSnapshot.current = chapterId === null
    ? null
    : {
        chapterId,
        content,
        etag,
        saveState,
        dirty: dirty.current,
        review,
        reviewError,
        rewriteHint,
        notice,
        receipt,
        receiptOpen,
        handoff,
        synced,
        syncedReopen,
        quotes,
        instruction,
        editText,
        selection,
        selectionRange: selectionRange.current,
        queue,
        activeJob,
        preview,
        sourceView,
      }
  React.useEffect(
    () => () => {
      const snapshot = deskSnapshot.current
      if (snapshot !== null) saveWorkbench(bookId, snapshot)
    },
    [bookId],
  )

  // Keep the place current for the next mount (conversation, reload, restart).
  React.useEffect(() => {
    remember({
      screen: 'project',
      bookId,
      ...(chapterId === null ? {} : { chapterId }),
    })
  }, [bookId, chapterId])
  React.useEffect(() => {
    remember({ preview })
  }, [preview])
  React.useEffect(() => {
    remember({ railTab })
  }, [railTab])

  React.useEffect(() => {
    if (layout !== 2) {
      setRailLayers([])
      setLayersReady(true)
      return
    }
    let alive = true
    setLayersReady(false)
    void api
      .bookLayers(bookId)
      .then((view) => {
        if (!alive) return
        setRailLayers(view.layers)
        setLayersReady(true)
      })
      .catch(() => {
        // Tabs fall back to the built-in four; the panes themselves report errors.
        if (alive) setLayersReady(true)
      })
    return () => {
      alive = false
    }
  }, [bookId, layout])

  // A book remembers one tab across restarts, but a book can also be a different
  // layout than the one the tab was saved in (v1 → v2, or opening the other book):
  // fall back to the layer that exists instead of showing an empty pane. The layer
  // table arrives after the first render, so wait for it before judging a custom id.
  React.useEffect(() => {
    if (tree === null || !layersReady) return
    const known = railTabsFor(layout, railLayers).map((item) => item.id)
    if (!known.includes(railTab)) setRailTab(layout === 2 ? 'world' : 'lore')
  }, [tree, layout, railTab, railLayers, layersReady])

  const refreshTree = React.useCallback(async (): Promise<BookTree | null> => {
    try {
      const next = await api.tree(bookId)
      setTree(next)
      setLoadFailed(false)
      return next
    } catch (cause) {
      setLoadFailed(true)
      onError(messageOf(cause))
      return null
    }
  }, [bookId, onError])

  /** Consumed once: after the first load the tree's own selection wins. */
  const requestedChapter = React.useRef(initialChapterId ?? null)

  const openBook = React.useCallback(async () => {
    try {
      const next = await api.openBook(bookId)
      setTree(next)
      const wanted = requestedChapter.current
      requestedChapter.current = null
      const first =
        (wanted && findChapter(next, wanted)) ||
        firstChapter(next)
      const previous = chapterRef.current
      setChapterId(previous && findChapter(next, previous) ? previous : first?.id ?? null)
    } catch (cause) {
      onError(messageOf(cause))
    }
  }, [bookId, onError])

  React.useEffect(() => {
    void openBook()
  }, [openBook])

  React.useEffect(() => {
    if (!chapterId) {
      setContent('')
      setEtag(null)
      return
    }
    const saved = desk
    if (!deskUsed.current && saved !== null && saved.chapterId === chapterId) {
      // 这一章就是刚才那一章：文件可能比缓冲区旧（有没保存的字），先接着用。
      deskUsed.current = true
      return
    }
    let cancelled = false
    void (async () => {
      try {
        const data = await api.readChapter(bookId, chapterId)
        if (cancelled) return
        dirty.current = false
        setContent(data.content)
        setEtag(data.etag)
        setSaveState('idle')
        setSelection('')
      } catch (cause) {
        if (!cancelled) onError(messageOf(cause))
      }
    })()
    return () => {
      cancelled = true
    }
  }, [bookId, chapterId, onError])

  /**
   * 出处跳转：文档加载完之后定位那一段，卷到中间并高亮。
   *
   * 只高亮，一个字都不改。段号对不上就按引文找；都找不到、或者出处根本不是
   * 章节（剧本、设定文档），就留一句话把目标清掉——留着会在每次重渲染时重算。
   */
  const revealed = React.useRef<number | null>(null)
  React.useEffect(() => {
    if (revealSource === null || revealSource === undefined) return
    if (revealed.current === revealSource.key || tree === null) return
    if (revealSource.path !== chapterId) {
      revealed.current = revealSource.key
      setNotice(t('prodSourceNotChapter'))
      onSourceRevealed?.()
      return
    }
    // 文档还没读完就等下一轮：这里先别记 key，否则正文到了也不会再定位。
    if (content.length === 0) return
    revealed.current = revealSource.key
    const hit = locateParagraph(content, {
      ...(revealSource.index === undefined ? {} : { index: revealSource.index }),
      ...(revealSource.excerpt === undefined ? {} : { excerpt: revealSource.excerpt }),
    })
    searchKey.current += 1
    if (hit === null) {
      setSearchReveal(null)
      setNotice(t('prodSourceGone'))
    } else {
      setSearchReveal({ from: hit.from, to: hit.to, key: searchKey.current })
    }
    onSourceRevealed?.()
  }, [revealSource, tree, chapterId, content, onSourceRevealed, t])

  const save = React.useCallback(
    async (force = false): Promise<void> => {
      const id = chapterRef.current
      if (!id) return
      setSaveState('saving')
      try {
        const result = await api.saveChapter({
          bookId,
          chapterId: id,
          content: contentRef.current,
          etag: etagRef.current,
          force,
        })
        dirty.current = false
        setEtag(result.etag)
        etagRef.current = result.etag
        // The write itself may have reopened a settled chapter; the badge and the
        // rail dot read this tree, so take the Host's answer instead of keeping
        // the stale 'done' until some later refresh.
        if (result.status === 'draft' || result.status === 'done') {
          setTree((prev) => (prev === null || findChapter(prev, id)?.status === result.status
            ? prev
            : withChapterStatus(prev, id, result.status)))
        }
        setSaveState('saved')
      } catch (cause) {
        if (cause instanceof ApiError && cause.isConflict) {
          setSaveState('conflict')
          return
        }
        setSaveState('error')
      }
    },
    [bookId],
  )

  /**
   * A restored buffer may be newer than the file (the author left mid-edit).
   *
   * The debounce that would have flushed it died with the previous mount, so give it
   * one more shortly after coming back — unless the file moved and it is a conflict.
   */
  React.useEffect(() => {
    if (desk?.dirty !== true) return
    const handle = window.setTimeout(() => {
      if (dirty.current && saveStateRef.current !== 'conflict') void save()
    }, 1200)
    return () => window.clearTimeout(handle)
    // Once per mount: `desk` is this mount's snapshot, not a subscription.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const reloadChapter = React.useCallback(async (): Promise<void> => {
    const id = chapterRef.current
    if (!id) return
    try {
      const data = await api.readChapter(bookId, id)
      dirty.current = false
      setContent(data.content)
      setEtag(data.etag)
      setSaveState('idle')
    } catch (cause) {
      onError(messageOf(cause))
    }
  }, [bookId, onError])

  /**
   * Ask for a writing action.
   *
   * Nothing is posted from here: the job goes to the end of the panel's queue and
   * the runner below posts it when the previous answer is in. That is the whole
   * point — the session takes prompts in order, but it cannot say *which* reply
   * belongs to which action, so a second click used to show the first action's
   * answer (a rewrite fragment appearing under 「审稿」).
   */
  const requestWriting = React.useCallback(
    async (
      mode: WriteMode,
      /** Instruction from the floating edit card; the composer's box is the default. */
      fromCard?: string,
      /** Notice to show once this job starts, e.g. 「已新建一章」. */
      notice?: string,
    ): Promise<string | null> => {
      const target = chapterRef.current
      if (!target) return null
      const job: WriteJob = {
        id: `job-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        mode,
        chapterId: target,
        instruction: (fromCard ?? instruction).trim(),
        quotes: quotes.map((quote) => ({ chapterId: quote.chapterId, text: quote.text })),
        ...(mode === 'rewrite' && selection.trim().length > 0 ? { selection } : {}),
        ...(mode === 'rewrite' && selectionRange.current !== null
          ? { range: selectionRange.current }
          : {}),
        ...(notice === undefined ? {} : { notice }),
      }
      setInstruction('')
      // 引用是给“这一次动作”的上下文：排进队列就用掉了，留着会让下一次点击
      // 在作者不知情的情况下再带一遍旧引用。
      setQuotes([])
      setQueue((prev) => [...prev, job])
      return null
    },
    [instruction, quotes, selection],
  )

  /**
   * 定稿章的闸门：会改正文的动作（「按我的要求」发送、选区改写）先确认。
   *
   * 返回 true 表示已经拦下并弹了确认框——确认后退回草稿，再把原动作重跑一遍。
   * 「续写 / 审稿 / 拟细纲」不走这里：前者写完这一章会去下一章，后两者不改这一章的正文。
   */
  const gateSettled = (run: () => void): boolean => {
    const treeNow = treeRef.current
    const open = chapterRef.current
    const chapter = treeNow !== null && open ? findChapter(treeNow, open) : undefined
    if (chapter?.status !== 'done') return false
    setUnlockAsk({ run })
    return true
  }

  /** Post one job and wait for its own answer; the queue holds everyone behind it. */
  const startJob = React.useCallback(
    async (job: WriteJob): Promise<void> => {
      setSynced(false)
      setSyncedReopen(false)
      setNotice(job.notice ?? null)
      // 上一条的答案留着：队列里有下一条时，把刚看到一半的回执抹掉更糟。
      setReceiptOpen(true)
      setSessionQueued(false)
      setActiveJob(job)
      try {
        // Flush the chapter the author was typing in — but only that one: another
        // chapter's buffer belongs to a file this job does not touch.
        if (job.chapterId === chapterRef.current) await save(false)
        const result = await api.writeRequest({
          bookId,
          chapterId: job.chapterId,
          mode: job.mode,
          instruction: job.instruction.length > 0
            ? `${taskOf(job.mode)}\n${job.instruction}`
            : taskOf(job.mode),
          ...(job.selection === undefined ? {} : { selection: job.selection }),
          ...(job.quotes.length > 0 ? { quotes: job.quotes } : {}),
        })
        setActiveJob({ ...job, requestId: result.requestId })
        setHandoff({ sessionId: result.sessionId, mode: job.mode, chapterId: job.chapterId })
      } catch (cause) {
        onError(messageOf(cause))
        setActiveJob(null)
        draining.current = false
      }
    },
    [bookId, onError, save],
  )

  /** Its answer arrived: show it, and let the next job go. */
  const finishJob = React.useCallback(
    (job: WriteJob, text: string, truncated: boolean): void => {
      setReceipt({ mode: job.mode, text, truncated })
      setReceiptOpen(true)
      if (job.mode === 'rewrite' && job.selection !== undefined) {
        const fragment = parseRewriteAnswer(text)
        if (fragment !== null) {
          // A rewrite is decided above the article, never written by the session.
          setReview({
            before: job.selection,
            after: fragment.proposed,
            ...(job.range === undefined || job.range === null
              ? {}
              : { from: job.range.from, to: job.range.to }),
          })
          setRewriteHint(null)
          setReceiptOpen(false)
        } else {
          setRewriteHint(t('rewriteNoFragment'))
        }
        setReviewError(undefined)
      }
      setActiveJob(null)
      setSessionQueued(false)
      draining.current = false
    },
    [t],
  )

  // The runner: one job on the wire, the rest wait for its answer.
  React.useEffect(() => {
    if (draining.current || activeJob !== null) return
    const next = queue[0]
    if (next === undefined) return
    draining.current = true
    setQueue((prev) => prev.slice(1))
    void startJob(next)
  }, [activeJob, queue, startJob])

  /**
   * While a job is on the wire, ask for *its* answer only.
   *
   * The receipt is asked for by request id, so a queued-but-not-started prompt reads
   * as "waiting", never as the previous action's answer. Session state says whether
   * the prompt is still sitting in the session's own inbox because something else
   * (a chat turn) holds it.
   */
  React.useEffect(() => {
    const job = activeJob
    const requestId = job?.requestId
    if (job === null || requestId === undefined) return
    let cancelled = false
    const tick = async (): Promise<void> => {
      try {
        const answer = await api.sessionReceipt(bookId, requestId)
        if (cancelled) return
        if (answer.text.length > 0) {
          finishJob(job, answer.text, answer.truncated)
          return
        }
        const state = await api.sessionState(bookId)
        if (cancelled) return
        setSessionQueued(state.queue.some((item) => item.requestId === requestId))
      } catch {
        // A transient read failure just means the next tick tries again.
      }
    }
    void tick()
    const handle = window.setInterval(() => {
      void tick()
    }, 2500)
    return () => {
      cancelled = true
      window.clearInterval(handle)
    }
  }, [activeJob, bookId, finishJob])

  /** Take a queued job back before it is posted; anything already sent stays sent. */
  const dropJob = React.useCallback((id: string): void => {
    setQueue((prev) => prev.filter((job) => job.id !== id))
  }, [])

  /**
   * Read one chapter's text into the editor without waiting for the next render.
   *
   * Switching chapters normally relies on the `chapterId` effect, but a hand-off
   * needs the buffer *now*: `requestWriting` saves the buffer before it sends, and
   * saving the previous chapter's text under the next chapter's etag would write
   * one chapter into another.
   */
  const loadChapter = React.useCallback(
    async (id: string): Promise<boolean> => {
      try {
        const data = await api.readChapter(bookId, id)
        dirty.current = false
        contentRef.current = data.content
        etagRef.current = data.etag
        setContent(data.content)
        setEtag(data.etag)
        setSaveState('idle')
        setSelection('')
        return true
      } catch (cause) {
        onError(messageOf(cause))
        return false
      }
    },
    [bookId, onError],
  )

  /**
   * 「写下一章」: settled chapters are delivered versions, so continuing means moving on.
   *
   * The target is the first draft chapter after this one — the place where the work
   * is unfinished — or a brand-new chapter at the end of the volume when everything
   * behind it is settled. The settled chapter is never appended to.
   */
  const startNextChapter = React.useCallback(async (): Promise<void> => {
    const treeNow = treeRef.current
    const current = chapterRef.current
    if (treeNow === null || !current) return
    // Flush the chapter on screen first: switching away with unsaved text drops it.
    await save()
    if (saveStateRef.current === 'conflict') return
    const order = treeNow.volumes.flatMap((volume) => volume.chapters.map((chapter) => chapter.id))
    const at = order.indexOf(current)
    const after = at < 0 ? [] : order.slice(at + 1)
    let target = after.find((id) => findChapter(treeNow, id)?.status !== 'done')
    let created = false
    if (target === undefined) {
      const volume = treeNow.volumes.find((item) =>
        item.chapters.some((chapter) => chapter.id === current))?.id
      try {
        const chapter = await api.createChapter({ bookId, volume, locale })
        await refreshTree()
        target = chapter.id
        created = true
      } catch (cause) {
        onError(messageOf(cause))
        return
      }
    }
    dirty.current = false
    // Quotes belong to the chapter they came from; the new chapter starts clean.
    setQuotes([])
    setToolsMode(null)
    setSelectionRect(null)
    setChapterId(target)
    chapterRef.current = target
    if (!(await loadChapter(target))) return
    // 新建的那一章在回执里说一声：作者需要知道多了一个文件。
    await requestWriting('continue', undefined, created ? t('nextCreated') : undefined)
  }, [bookId, loadChapter, locale, onError, refreshTree, requestWriting, save, t])

  /**
   * 「续写」: one button, two meanings, decided by the chapter's own state.
   *
   * A draft gets more text in the same file; a settled chapter hands the writer the
   * next one. Sending an instruction to a settled chapter stays a deliberate act
   * (「发送」 or the floating card), and that one is what reopens it as a draft.
   */
  const continueWriting = React.useCallback(async (): Promise<void> => {
    const treeNow = treeRef.current
    const current = chapterRef.current
    const chapter = treeNow !== null && current ? findChapter(treeNow, current) : undefined
    if (chapter?.status === 'done') {
      await startNextChapter()
      return
    }
    await requestWriting('continue')
  }, [requestWriting, startNextChapter])

  /** 「发送」: the composer's words *are* the task, with whatever was quoted as context. */
  const sendNow = React.useCallback(async (): Promise<void> => {
    if (instruction.trim().length === 0) return
    if (gateSettled(() => void requestWriting('instruct'))) return
    await requestWriting('instruct')
  }, [gateSettled, instruction, requestWriting])

  /**
   * Book search: the query is debounced into one Host call, and a jump either moves
   * the caret inside the open chapter or opens the document in the rail.
   */
  const searchKey = React.useRef(0)
  /* Panel and bar are both "searching": closing the list after a jump must not
   * re-run the query (it would reset the position back to the first hit). */
  const searchOpen = searchMode !== null

  React.useEffect(() => {
    if (!searchOpen) return
    const q = searchQuery.trim()
    if (q.length === 0) {
      setSearchResult(null)
      setSearchBusy(false)
      return
    }
    let cancelled = false
    setSearchBusy(true)
    const handle = window.setTimeout(() => {
      void api
        .search({ bookId, q, scope: searchScope, caseSensitive: searchCase })
        .then((result) => {
          if (cancelled) return
          setSearchResult(result)
          setSearchChapters(result.chapters ?? 0)
          setSearchIndex(0)
          setSearchBusy(false)
        })
        .catch(() => {
          // A failed query keeps the previous list on screen; the next keystroke retries.
          if (!cancelled) setSearchBusy(false)
        })
    }, 250)
    return () => {
      cancelled = true
      window.clearTimeout(handle)
    }
  }, [bookId, searchCase, searchOpen, searchQuery, searchScope])

  const pickHit = React.useCallback(
    async (index: number): Promise<void> => {
      const hit = searchResult?.hits[index]
      if (hit === undefined) return
      setSearchIndex(index)
      if (hit.scope === 'body') {
        if (chapterRef.current !== hit.id) {
          await save()
          if (saveStateRef.current === 'conflict') return
          dirty.current = false
          setChapterId(hit.id)
          chapterRef.current = hit.id
          if (!(await loadChapter(hit.id))) return
        }
        searchKey.current += 1
        setSearchReveal({
          from: hit.offset,
          to: hit.offset + hit.match.length,
          key: searchKey.current,
        })
      } else if (hit.layer !== undefined) {
        // A document: open its layer's tab and ask that pane to show the file.
        setRailOpen(true)
        setRailTab(hit.layer as RailTab)
        searchKey.current += 1
        setPendingDoc({ path: hit.id, key: searchKey.current })
      }
      setSearchMode('bar')
    },
    [loadChapter, save, searchResult],
  )

  const stepHit = React.useCallback(
    (delta: number): void => {
      const hits = searchResult?.hits.length ?? 0
      if (hits === 0) return
      void pickHit((searchIndex + delta + hits) % hits)
    },
    [pickHit, searchIndex, searchResult],
  )

  const openSearch = React.useCallback((): void => {
    setSearchMode('panel')
    setSearchReveal(null)
  }, [])

  const closeSearch = React.useCallback((): void => {
    setSearchMode(null)
    setSearchReveal(null)
  }, [])

  /** The editor shell: the floating tools are clamped to its box. */
  const editorShell = React.useRef<HTMLDivElement | null>(null)
  const composerInputRef = React.useRef<HTMLInputElement | null>(null)

  /**
   * Selection changed: park the tools next to it, or take them away.
   *
   * The rect comes from the editor (it owns the CodeMirror view); everything else
   * here is just "does the box still belong on screen".
   */
  const onEditorSelection = React.useCallback((next: EditorSelection): void => {
    setSelection(next.text)
    selectionRange.current = next.text.length > 0 ? { from: next.from, to: next.to } : null
    const shell = editorShell.current
    if (shell !== null) {
      const box = shell.getBoundingClientRect()
      const width = Math.round(box.width)
      const height = Math.round(box.height)
      setToolsBounds((prev) => (prev.width === width && prev.height === height ? prev : { width, height }))
    }
    setSelectionRect((prev) => {
      const rect = next.rect
      if (prev === null || rect === null) return rect
      return prev.top === rect.top && prev.bottom === rect.bottom
        && prev.left === rect.left && prev.right === rect.right && prev.tail === rect.tail
        ? prev
        : rect
    })
    setToolsMode((prev) => (next.text.length === 0 ? null : prev === 'edit' ? 'edit' : 'bar'))
  }, [])

  /** Put the box away without touching the selection or the manuscript. */
  const closeTools = React.useCallback((): void => {
    setToolsMode(null)
    setEditError(undefined)
  }, [])

  // Clicking anywhere but the toolbar or the editor puts it away. The editor is part
  // of the allowed area because selecting more text happens by clicking in it.
  useDismissOnOutside(toolsMode !== null, closeTools, '.motai-sel-tools, .cm-editor')

  /**
   * Send the floating card's instruction through the ordinary rewrite channel.
   *
   * The card stays open on failure (the message lands inside it) so the author can
   * fix the wording instead of retyping the passage selection.
   */
  const submitEdit = React.useCallback(async (): Promise<void> => {
    if (selection.trim().length === 0) return
    // 定稿章先确认再改写；确认后退回草稿，这一条要求照原样再发一次。
    if (gateSettled(() => void submitEdit())) return
    setEditError(undefined)
    const failure = await requestWriting('rewrite', editText)
    if (failure === null) {
      setToolsMode(null)
      setEditText('')
      return
    }
    setEditError(failure)
  }, [editText, gateSettled, requestWriting, selection])

  /** Quoting: the passage becomes context for the next action, not its target. */
  const addQuote = React.useCallback((): void => {
    const target = chapterRef.current
    const text = selection.trim()
    if (target === null || text.length === 0) return
    const node = tree === null ? undefined : findChapter(tree, target)
    setQuotes((current) => {
      if (current.length >= QUOTE_LIMIT) return current
      if (current.some((quote) => quote.text === text)) return current
      return [
        ...current,
        {
          id: `${target}-${Date.now().toString(36)}-${current.length}`,
          chapterId: target,
          chapterTitle: node?.title ?? '',
          words: countWords(text),
          text,
        },
      ]
    })
    setToolsMode(null)
    composerInputRef.current?.focus()
  }, [selection, tree])

  const removeQuote = React.useCallback((id: string): void => {
    setQuotes((current) => current.filter((quote) => quote.id !== id))
  }, [])

  /** The explicit jump: only a click here leaves the panel for the conversation. */
  const openHandoff = React.useCallback((): void => {
    if (!handoff) return
    const uiWorkspace = ctx.get<UiWorkspaceService>('uiWorkspace')
    if (!uiWorkspace) {
      onError(t('sessionUnavailable'))
      return
    }
    uiWorkspace.openSession(handoff.sessionId)
    ctx.layout.selectPanel(null)
  }, [ctx, handoff, onError, t])

  /** Jump to the session behind the question: same path as 「打开写作会话」. */
  const jumpToSession = React.useCallback(
    (sessionId: string): void => {
      const uiWorkspace = ctx.get<UiWorkspaceService>('uiWorkspace')
      if (!uiWorkspace) {
        onError(t('sessionUnavailable'))
        return
      }
      uiWorkspace.openSession(sessionId)
      ctx.layout.selectPanel(null)
    },
    [ctx, onError, t],
  )

  /** Send one answered question batch back to its session. */
  const answerPending = React.useCallback(
    async (view: PendingView, answers: PendingAnswerItem[]): Promise<void> => {
      if (view.callId === null) return
      setPendingBusy(true)
      setPendingError(null)
      try {
        await api.answerQuestion({
          bookId,
          sessionId: view.sessionId,
          callId: view.callId,
          answers,
        })
        await refreshPending()
      } catch (cause) {
        setPendingError(t('pendingFailed').replace('{message}', messageOf(cause)))
      } finally {
        setPendingBusy(false)
      }
    },
    [bookId, refreshPending, t],
  )

  /**
   * Take the proposed passage.
   *
   * Writes the chapter with the current `etag` (a conflict surfaces as the ordinary
   * conflict bar), then takes a named snapshot so the accepted rewrite is one step
   * back in 版本 like any other change.
   */
  const acceptRewrite = React.useCallback(async (): Promise<void> => {
    const pending = review
    const chapter = chapterRef.current
    if (pending === null || chapter === null) return
    const anchor: SelectionAnchor = {
      before: pending.before,
      ...(pending.from === undefined || pending.to === undefined ? {} : { from: pending.from, to: pending.to }),
    }
    const replaced = replaceSelectionSpan(contentRef.current, anchor, pending.after)
    if (replaced === null) {
      setReviewError(t('rewriteStale'))
      return
    }
    const next = replaced.content
    setReviewBusy(true)
    setReviewError(undefined)
    try {
      const saved = await api.saveChapter({
        bookId,
        chapterId: chapter,
        content: next,
        etag: etagRef.current,
      })
      dirty.current = false
      setContent(next)
      contentRef.current = next
      setEtag(saved.etag)
      etagRef.current = saved.etag
      if (saved.status === 'draft' || saved.status === 'done') {
        setTree((prev) => (prev === null || findChapter(prev, chapter)?.status === saved.status
          ? prev
          : withChapterStatus(prev, chapter, saved.status)))
      }
      setSaveState('saved')
      setReview(null)
      setRewriteHint(null)
      setNotice(t('rewriteAccepted'))
      // 跳到刚换上去的那一段并选中它：替换之后停在哪儿，得看得见。
      rewriteReveal.current = { from: replaced.from, to: replaced.to }
      // 文件轮询可能抢在前面把新正文读进来（那样就没有第二次 value 变化可挂），
      // 所以下一拍再直接要一次选中：两种情况落在同一个位置，重复调用也无害。
      const target = { from: replaced.from, to: replaced.to }
      window.setTimeout(() => editorReveal.current?.revealRange(target.from, target.to), 0)
      void refreshTree()
      try {
        await api.createVersion({ bookId, reason: `采纳改写：${summarizePassage(pending.after)}` })
      } catch {
        // The chapter is saved either way; only the named snapshot is missing.
      }
    } catch (cause) {
      if (cause instanceof ApiError && cause.isConflict) {
        setSaveState('conflict')
        setReviewError(t('rewriteStale'))
      } else {
        onError(messageOf(cause))
      }
    } finally {
      setReviewBusy(false)
    }
  }, [bookId, onError, refreshTree, review, t])

  /** Drop the proposal: nothing was written, so nothing has to be undone. */
  const rejectRewrite = React.useCallback((): void => {
    setReview(null)
    setRewriteHint(null)
    setReviewError(undefined)
    setNotice(t('rewriteRejected'))
  }, [t])

  /**
   * While a handed-off request is being answered, watch the open chapter's file.
   *
   * The answer text arrives through the job poll (one request, one receipt); this
   * one watches what a *file* change means: the agent wrote the chapter, so adopt
   * the new text and say so. A pending decision or an unsaved edit keeps its text.
   */
  React.useEffect(() => {
    if (!handoff) return
    const deadline = Date.now() + 15 * 60 * 1000
    let cancelled = false
    const tick = async (): Promise<void> => {
      if (cancelled || Date.now() > deadline) return
      const watching = handoff.chapterId
      if (dirty.current || composing.current) return
      // A pending decision owns the chapter: adopting a file now would move the
      // text the review is about.
      if (review !== null) return
      try {
        const data = await api.readChapter(bookId, watching)
        if (cancelled || data.etag === etagRef.current) return
        const settledBefore = treeRef.current !== null
          && findChapter(treeRef.current, watching)?.status === 'done'
        const nextTree = await refreshTree()
        // An Agent write reopens a settled chapter (the text is no longer the version
        // the author signed off). Say it in the receipt: a green dot that disappears
        // with no explanation reads as a lost mark.
        if (settledBefore && nextTree !== null && findChapter(nextTree, watching)?.status === 'draft') {
          setSyncedReopen(true)
        }
        // Adopt the file only when it is the chapter on screen; a chapter the user
        // switched to keeps its own read and simply benefits from the refreshed tree.
        if (chapterRef.current !== watching) return
        dirty.current = false
        setContent(data.content)
        setEtag(data.etag)
        etagRef.current = data.etag
        setSaveState('idle')
        setSelection('')
        setSynced(true)
      } catch {
        // A transient read failure just means the next tick tries again.
      }
    }
    const handle = window.setInterval(() => {
      void tick()
    }, 4000)
    return () => {
      cancelled = true
      window.clearInterval(handle)
    }
  }, [bookId, handoff, refreshTree, review])

  // Debounced autosave; quiet during IME composition and while a conflict waits.
  React.useEffect(() => {
    if (!chapterId || !dirty.current || composing.current) return
    if (saveState === 'saving' || saveState === 'conflict') return
    const handle = window.setTimeout(() => {
      void save()
    }, settings?.autosaveMs ?? 800)
    return () => window.clearTimeout(handle)
  }, [content, chapterId, saveState, save, settings?.autosaveMs])

  // A pending rewrite review owns the keyboard: ⌘↩ accepts, Esc rejects.
  React.useEffect(() => {
    if (review === null) return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        rejectRewrite()
        return
      }
      if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
        event.preventDefault()
        void acceptRewrite()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [acceptRewrite, rejectRewrite, review])

  // The "已采纳 / 已不采纳" line is a receipt, not a状态: it fades on its own.
  React.useEffect(() => {
    if (notice === null) return
    const handle = window.setTimeout(() => setNotice(null), 6000)
    return () => window.clearTimeout(handle)
  }, [notice])

  // Escape is the panic key for every popover in this view (row menu, export menu,
  // and the armed "delete chapter" state), so a stray menu never traps the caret.
  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      setMenuChapter(null)
      setExportMenu(false)
      setConfirmDelete(false)
      setSettingsMenu(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault()
        void save()
      }
      if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key.toLowerCase() === 'f') {
        event.preventDefault()
        openSearch()
        return
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'j') {
        const target = event.target as HTMLElement | null
        const typing =
          target != null &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.isContentEditable)
        // ⌘J inside the rail's lore/beats boxes would post a request, wipe the
        // composer and close the panel — never do that while the caret is there.
        if (typing || previewRef.current) return
        event.preventDefault()
        void continueWriting()
      }
    }
    const onBeforeUnload = (event: BeforeUnloadEvent): void => {
      if (!dirty.current) return
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('beforeunload', onBeforeUnload)
    }
  }, [continueWriting, openSearch, save])

  const handleChange = (next: string): void => {
    // The editor echoes a `value` we pushed ourselves (accepting a rewrite, adopting
    // a chapter the session wrote). Equal text is that echo, not a keystroke: it must
    // not mark the buffer dirty and trigger a save of what is already on disk.
    if (next === contentRef.current) return
    dirty.current = true
    setContent(next)
    if (saveStateRef.current === 'saved') setSaveState('idle')
  }

  const switchChapter = async (next: string): Promise<void> => {
    // Picking a chapter closes the narrow-screen drawer even when it is the same one.
    setTreeOpen(false)
    if (next === chapterRef.current) return
    if (dirty.current && saveStateRef.current !== 'conflict') await save()
    dirty.current = false
    setChapterId(next)
    setMenuChapter(null)
    setConfirmDelete(false)
    // Quotes point into one chapter, so they cannot survive a switch: a quote that
    // silently belonged to the previous chapter would be a lie in the prompt.
    setQuotes([])
    setToolsMode(null)
    setSelectionRect(null)
  }

  /**
   * A chapter picked inside the rail: read it, and get out of the drawer's way.
   *
   * The rail is a drawer on a narrow screen, so jumping without closing it would put
   * the reference page on top of the chapter the author just asked for.
   */
  const openChapterFromRail = (id: string): void => {
    void switchChapter(id)
    if (narrowRail) setRailOpen(false)
  }

  /**
   * `ch-0007` → the chapter that number names today.
   *
   * Reference documents cite numbers, not titles: the analysis skill writes
   * `[ch-0007]`, so resolving against the current tree is the only way the reading
   * view can show a real name without the name going stale in the file.
   */
  const chapterAnchors = React.useMemo<ChapterAnchors | undefined>(() => {
    if (tree === null) return undefined
    const byNumber = new Map<number, ChapterNode>()
    for (const volume of tree.volumes) {
      for (const chapter of volume.chapters) {
        const number = chapterNumberOf(chapter.id)
        if (number !== null && !byNumber.has(number)) byNumber.set(number, chapter)
      }
    }
    if (byNumber.size === 0) return undefined
    const labelOf = (number: number): string => t('chapterRef').replace('{n}', String(number))
    return {
      label: labelOf,
      range: (from, to) =>
        t('chapterRangeRef').replace('{from}', String(from)).replace('{to}', String(to)),
      missingTip: t('chapterRefMissing'),
      at: (number) => {
        const chapter = byNumber.get(number)
        if (chapter === undefined) return null
        const tip = [labelOf(number), chapter.title]
        if (chapter.status === 'done') tip.push(t('chapterDone'))
        if (chapter.words > 0) tip.push(`${formatCount(chapter.words)} ${t('wordsUnit')}`)
        const current = chapter.id === chapterId
        if (current) tip.push(t('chapterRefCurrent'))
        return { id: chapter.id, tip: tip.join(' · '), current }
      },
    }
  }, [tree, chapterId, t])

  const addChapter = async (volumeId?: string): Promise<void> => {
    if (!tree) return
    const volumes = tree.volumes.filter((volume) => volume.id !== '')
    const volume = volumeId ?? volumes.at(-1)?.id
    try {
      const chapter = await api.createChapter({ bookId, volume, locale })
      await refreshTree()
      dirty.current = false
      setChapterId(chapter.id)
    } catch (cause) {
      onError(messageOf(cause))
    }
  }

  const applyRename = async (id: string, title: string, previous: string): Promise<void> => {
    if (title === previous) return
    try {
      const renamed = await api.renameChapter({ bookId, chapterId: id, title })
      await refreshTree()
      dirty.current = false
      // The file was renamed with the title, so the old id no longer exists.
      setChapterId(renamed.id)
    } catch (cause) {
      onError(messageOf(cause))
    }
  }

  const renameChapter = (id: string): void => {
    if (!tree) return
    const target = findChapter(tree, id)
    if (!target) return
    setMenuChapter(null)
    setAsking({
      title: t('renamePrompt'),
      label: t('renameChapterHint'),
      initial: target.title,
      confirm: t('save'),
      run: (value) => void applyRename(id, value, target.title),
    })
  }

  const deleteChapter = async (id: string): Promise<void> => {
    try {
      await api.deleteChapter({ bookId, chapterId: id })
      setConfirmDelete(false)
      setMenuChapter(null)
      dirty.current = false
      const next = await refreshTree()
      setChapterId(next ? firstChapter(next)?.id ?? null : null)
    } catch (cause) {
      onError(messageOf(cause))
    }
  }

  const toggleStatus = async (id: string): Promise<void> => {
    if (!tree) return
    const target = findChapter(tree, id)
    if (!target) return
    const next: ChapterStatus = target.status === 'done' ? 'draft' : 'done'
    try {
      await api.setChapterStatus({ bookId, chapterId: id, status: next })
      // 标完成要顺手说清楚它是什么：不是锁定，正文一改就会退回草稿，否则下一次改动
      // 看起来像是标记自己丢了。
      if (next === 'done') setNotice(t('chapterSettled'))
      else setSyncedReopen(false)
      await refreshTree()
    } catch (cause) {
      onError(messageOf(cause))
    }
  }

  /**
   * 确认「继续编辑」：把这一章退回草稿，然后接着做作者本来想做的事。
   *
   * 退回草稿是显式的（不是等正文变了才自动退），所以进度条、目录点的颜色在
   * 确认的那一刻就跟着变，作者不会在「以为还定着稿」的状态里改了半天。
   */
  const confirmUnlock = async (): Promise<void> => {
    const pending = unlockAsk
    setUnlockAsk(null)
    const id = chapterRef.current
    if (id === null) return
    try {
      await api.setChapterStatus({ bookId, chapterId: id, status: 'draft' })
      await refreshTree()
      setNotice(t('chapterUnlocked'))
      pending?.run?.()
    } catch (cause) {
      onError(messageOf(cause))
    }
  }

  const applyMove = async (id: string, volume: string): Promise<void> => {
    try {
      await api.moveChapter({ bookId, chapterId: id, volume })
      await refreshTree()
    } catch (cause) {
      onError(messageOf(cause))
    }
  }

  const moveChapter = (id: string): void => {
    if (!tree) return
    setMenuChapter(null)
    const current = findChapter(tree, id)
    const volumes = tree.volumes.filter((volume) => volume.id !== '')
    const initial =
      volumes.find((volume) => volume.id !== current?.id.split('/')[1])?.id ??
      volumes[0]?.id ??
      'vol-01'
    setAsking({
      title: t('movePrompt'),
      label: `${t('movePromptHint')} ${volumes.map((volume) => volume.id).join(' / ')}`,
      initial,
      confirm: t('save'),
      run: (value) => void applyMove(id, value),
    })
  }

  const reorderChapter = async (id: string, delta: -1 | 1): Promise<void> => {
    try {
      await api.reorderChapter({ bookId, chapterId: id, delta })
      await refreshTree()
      setMenuChapter(null)
    } catch (cause) {
      onError(messageOf(cause))
    }
  }

  const applyVolume = async (volume: string): Promise<void> => {
    try {
      const chapter = await api.createChapter({ bookId, volume, locale })
      await refreshTree()
      setChapterId(chapter.id)
    } catch (cause) {
      onError(messageOf(cause))
    }
  }

  const addVolume = (): void => {
    if (!tree) return
    const used = new Set(tree.volumes.map((volume) => volume.id))
    let index = tree.volumes.length + 1
    while (used.has(`vol-${String(index).padStart(2, '0')}`)) index += 1
    setAsking({
      title: t('newVolume'),
      label: t('newVolumeHint'),
      initial: `vol-${String(index).padStart(2, '0')}`,
      confirm: t('createBook'),
      run: (value) => void applyVolume(value),
    })
  }

  const applyVolumeRename = async (volume: string, title: string): Promise<void> => {
    try {
      await api.renameVolume({ bookId, volume, title })
      await refreshTree()
    } catch (cause) {
      onError(messageOf(cause))
    }
  }

  const renameVolume = (volume: VolumeNode): void => {
    setMenuVolume(null)
    setAsking({
      title: t('renameVolume'),
      label: `${t('volumeNamePrompt')} · ${volume.id}`,
      initial: volume.title === volume.id ? '' : volume.title,
      confirm: t('save'),
      run: (value) => void applyVolumeRename(volume.id, value),
    })
  }

  const removeVolume = async (volume: string, mergeInto?: string): Promise<void> => {
    setConfirmVolume(null)
    setMenuVolume(null)
    try {
      await api.deleteVolume({ bookId, volume, ...(mergeInto ? { mergeInto } : {}) })
      const next = await refreshTree()
      if (next && !findChapter(next, chapterRef.current ?? '')) {
        setChapterId(firstChapter(next)?.id ?? null)
      }
    } catch (cause) {
      onError(messageOf(cause))
    }
  }

  /** Drop a chapter at `index` inside `volume` (the drag & drop write path). */
  const placeChapter = async (chapterId: string, volume: string, index: number): Promise<void> => {
    try {
      // Dragging renames files; flush the editor first so unsaved prose is not stranded.
      if (dirty.current && saveStateRef.current !== 'conflict') await save()
      const placed = await api.moveChapterTo({ bookId, chapterId, volume, index })
      setTree(placed.tree)
      // Renumbering renamed the file: follow the chapter instead of snapping to chapter 1.
      if (chapterRef.current === chapterId) setChapterId(placed.chapterId)
    } catch (cause) {
      onError(messageOf(cause))
    }
  }

  const dropOnChapter = async (volume: VolumeNode, targetId: string, after: boolean): Promise<void> => {
    const moved = dragging.current
    setDropHint(null)
    dragging.current = null
    if (!moved) return
    const visible = volume.chapters
    let index = visible.findIndex((chapter) => chapter.id === targetId) + (after ? 1 : 0)
    const from = visible.findIndex((chapter) => chapter.id === moved)
    if (from >= 0 && from < index) index -= 1
    if (from >= 0 && from === index) return
    await placeChapter(moved, volume.id, index)
  }

  const dropOnVolume = async (volume: VolumeNode): Promise<void> => {
    const moved = dragging.current
    setDropHint(null)
    dragging.current = null
    if (!moved) return
    const from = volume.chapters.findIndex((chapter) => chapter.id === moved)
    const index = from >= 0 ? volume.chapters.length - 1 : volume.chapters.length
    await placeChapter(moved, volume.id, index)
  }

  const exportBook = async (
    scope: 'book' | 'volume' | 'chapter' = 'book',
    format?: 'md' | 'txt' | 'epub',
    /** Chapter menu: export *that* row's chapter, not the one on screen. */
    chapterId?: string,
  ): Promise<void> => {
    setExportMenu(false)
    setMenuChapter(null)
    try {
      await save(false)
      const target = chapterId ?? chapterRef.current
      const volume = tree?.volumes.find((item) =>
        item.chapters.some((chapter) => chapter.id === target),
      )?.id
      const result = await api.exportBook({
        bookId,
        scope,
        format: format ?? settings?.defaultExportFormat ?? 'md',
        ...(scope === 'volume' && volume ? { volume } : {}),
        ...(scope === 'chapter' && target ? { chapterId: target } : {}),
      })
      // EPUB is binary: the Host hands it back base64 so the whole export stays JSON.
      const payload =
        result.encoding === 'base64'
          ? Uint8Array.from(atob(result.content), (char) => char.charCodeAt(0))
          : result.content
      const type =
        result.encoding === 'base64'
          ? 'application/epub+zip'
          : 'text/markdown;charset=utf-8'
      const blob = new Blob([payload], { type })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = result.filename
      anchor.click()
      URL.revokeObjectURL(url)
    } catch (cause) {
      onError(messageOf(cause))
    }
  }

  /**
   * 章行的三个「外面」动作：复制路径、复制相对路径、在文件管理器里显示。
   *
   * 路径由宿主算（绝对路径跟着书库走），相对路径就是章在书里的位置——也正是
   * Agent 工作区里看到的那一串。复制走 `navigator.clipboard`，失败时退到隐藏的
   * textarea（非 https 的宿主里 clipboard API 可能不存在）。
   */
  const copyChapterPath = async (chapter: ChapterNode, absolute: boolean): Promise<void> => {
    setMenuChapter(null)
    try {
      const paths = await api.bookPath({ bookId, path: chapter.id })
      await copyText(absolute ? paths.absolute : paths.relative)
      setNotice(absolute ? t('copiedPath') : t('copiedRelativePath'))
    } catch (cause) {
      onError(messageOf(cause))
    }
  }

  /** 「在 Finder 中显示」：面板开不了系统的文件管理器，交给宿主按平台去开。 */
  const revealChapter = async (chapter: ChapterNode): Promise<void> => {
    setMenuChapter(null)
    try {
      await api.reveal({ bookId, path: chapter.id })
    } catch (cause) {
      onError(messageOf(cause))
    }
  }

  /**
   * 「引用到会话」：把这章放进输入栏的引用条，**不发送**。
   *
   * 引用是「下一次动作」的上下文：作者还要写要求、再点发送。点一下就投递，等于替
   * 他把「还没说完的半句话」当成一条指令发出去，也白白跑一轮 Agent。所以这里只做
   * 和划选引用同样的事——读回这章正文、进引用条、把焦点交给输入框——然后等作者
   * 自己按发送。正文太长时，宿主会在拼提示词时截断并标注。
   */
  const quoteChapterToChat = async (chapter: ChapterNode): Promise<void> => {
    setMenuChapter(null)
    try {
      // 正在写的这一章用缓冲区里的字：它可能比磁盘上多刚敲的几句（自动保存还没跑）。
      const text = (
        chapter.id === chapterRef.current ? content : (await api.readChapter(bookId, chapter.id)).content
      ).trim()
      if (text.length === 0) {
        setNotice(t('chapterEmpty'))
        return
      }
      setQuotes((current) => {
        if (current.length >= QUOTE_LIMIT) return current
        if (current.some((quote) => quote.chapterId === chapter.id)) return current
        return [
          ...current,
          {
            id: `${chapter.id}-${Date.now().toString(36)}-${current.length}`,
            chapterId: chapter.id,
            chapterTitle: chapter.title,
            words: countWords(text),
            text,
          },
        ]
      })
      setNotice(t('quotedToChat'))
      composerInputRef.current?.focus()
    } catch (cause) {
      onError(messageOf(cause))
    }
  }

  const openWritingSession = (): Promise<void> =>
    openSessionById(bookId, ctx, onError, t, setSessionBusy)

  const openRail = (tab: RailTab): void => {
    setRailTab(tab)
    setRailOpen(true)
    // Two drawers cannot own the focus trap at once, so opening one closes the other.
    setTreeOpen(false)
  }

  const volumeLabel = (volume: VolumeNode): string => {
    if (volume.id === '') return t('ungrouped')
    const number = /^vol-(\S+)$/.exec(volume.id)?.[1] ?? volume.id
    if (locale === 'en') return `${t('volumeWord')} ${number}`
    return `${t('volumePrefix')}${number}${t('volumeSuffix')}`
  }

  const current = tree && chapterId ? findChapter(tree, chapterId) : undefined
  const words = countWords(content)
  const statusText: Record<SaveState, string> = {
    idle: t('saveIdle'),
    saving: t('saveSaving'),
    saved: t('saveSaved'),
    error: t('saveError'),
    conflict: t('conflictTitle'),
  }

  const chapterMenu = (id: string): React.ReactElement => {
    const chapter = tree === null ? undefined : findChapter(tree, id)
    const revealLabel =
      platform === 'darwin'
        ? t('revealInFinder')
        : platform === 'win32'
          ? t('revealInExplorer')
          : t('revealInFileManager')
    return (
      <div className="motai-menu" style={chapterMenuPos}>
        {/* 改名排第一：菜单里只有它每次都要找，其余都是偶尔用的结构操作；
            十项一列排下来，末尾那两项以前要先扫一眼才敢点。 */}
        <button style={menuItem} onClick={() => void renameChapter(id)}>
          <MenuIcon name="rename" />
          {t('renameChapter')}
        </button>
        <button style={menuItem} onClick={() => void reorderChapter(id, -1)}>
          <MenuIcon name="up" />
          {t('moveUp')}
        </button>
        <button style={menuItem} onClick={() => void reorderChapter(id, 1)}>
          <MenuIcon name="down" />
          {t('moveDown')}
        </button>
        <button style={menuItem} onClick={() => void moveChapter(id)}>
          <MenuIcon name="volume" />
          {t('moveChapter')}
        </button>
        {chapter === undefined ? null : (
          <>
            <button style={menuItem} onClick={() => void quoteChapterToChat(chapter)}>
              <MenuIcon name="chat" />
              {t('menuQuoteChat')}
            </button>
            <button style={menuItem} onClick={() => void exportBook('chapter', undefined, id)}>
              <MenuIcon name="export" />
              {t('menuExport')}
            </button>
            <button style={menuItem} onClick={() => void copyChapterPath(chapter, true)}>
              <MenuIcon name="copy" />
              {t('menuCopyPath')}
            </button>
            <button style={menuItem} onClick={() => void copyChapterPath(chapter, false)}>
              <MenuIcon name="copyRelative" />
              {t('menuCopyRelativePath')}
            </button>
            <button style={menuItem} onClick={() => void revealChapter(chapter)}>
              <MenuIcon name="reveal" />
              {revealLabel}
            </button>
          </>
        )}
        {confirmDelete && menuChapter === id ? (
          <button style={menuItemDanger} onClick={() => void deleteChapter(id)}>
            <MenuIcon name="trash" />
            {t('deleteChapterConfirm')}
          </button>
        ) : (
          <button style={menuItemDanger} onClick={() => setConfirmDelete(true)}>
            <MenuIcon name="trash" />
            {t('deleteChapter')}
          </button>
        )}
      </div>
    )
  }

  const treeBody = (
    <>
      {/* 书头常驻在一个“粘性”区块里：一本书动辄上千章，目录能滚出几万个像素
          （2663 章实测 scrollHeight ≈ 79000px）。导出只在这里，滚下去就等于消失，
          所以把书名行连同 ⋯ 钉在栏顶，章节列表从它下面滑过去。 */}
      <div
        data-motai-rail-head=""
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 3,
          display: 'flex',
          flexDirection: 'column',
          gap: 2,
          background: 'var(--mt-tree-bg)',
          // 压在章节列表上时，用一条发丝线把书头和目录分开，不然滚上去的行会
          // 直接贴着字数那一行被切断。
          boxShadow: '0 1px 0 var(--mt-line)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button style={linkButton} onClick={onBack}>
            ← {t('backToShelf')}
          </button>
          <span style={{ flex: '1 1 auto' }} />
          {/* Narrow screens use the ☰ drawer instead: there is no pane to fold, and a
              button that visibly did nothing would be worse than no button. */}
          {narrow ? null : (
            <button
              style={treeFoldButton}
              {...tip.tip({ label: t('treeFold') })}
              aria-label={t('treeFold')}
              aria-expanded
              onClick={() => setTreeCollapsed(true)}
            >
              {t('treeFold')}
            </button>
          )}
        </div>
        {tree ? (
          <div style={{ padding: '2px 0 8px' }}>
            {/* 书名占左边，导出的 ⋯ 占右边——和卷行、章行同一列，一行里
                「左边是它是什么、右边是它能做什么」。导出整书 / 本卷 / 本章
                都收在这一个菜单里，不再单独占一整行按钮。 */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              {/* 书名一行就够：书头常驻之后，两行标题会一直占着目录的宽度。 */}
              <div
                {...(tree.book.title.length > 0
                  ? tip.tip({ label: tree.book.title, multiline: true })
                  : {})}
                style={{
                  fontSize: uiFont(13.5),
                  fontWeight: 600,
                  flex: '1 1 auto',
                  minWidth: 0,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {tree.book.title}
              </div>
              {publishView && Array.isArray(publishView.queue) && publishView.queue.length > 0 ? (
                <button
                  style={{ ...linkButton, padding: '0 5px', flex: '0 0 auto', fontSize: uiFont(11) }}
                  {...tip.tip({ label: t('publishDesk') })}
                  onClick={() => setPublishOpen(true)}
                >
                  {t('publishBuffer')} {publishView.buffer.count}/{publishView.buffer.target}
                </button>
              ) : null}
              <span style={{ position: 'relative', flex: '0 0 auto' }}>
                <button
                  className="motai-menu-trigger"
                  style={{ ...linkButton, padding: '0 5px' }}
                  aria-label={t('exportBook')}
                  aria-haspopup="menu"
                  aria-expanded={exportMenu}
                  onClick={() => setExportMenu((open) => !open)}
                >
                  ⋯
                </button>
                {exportMenu ? (
                  <div className="motai-menu" style={{ right: 0, top: 22 }}>
                    {/* 分层书有一页工程导航（README）：五层各放什么、每章要更
                        新哪些。它不属于任何一层，所以收在这个菜单里，而不是
                        再占一格页签。 */}
                    {tree?.book.schemaVersion === 2 ? (
                      <button
                        style={menuItem}
                        onClick={() => {
                          setExportMenu(false)
                          setReadmeOpen(true)
                        }}
                      >
                        {t('bookReadmeOpen')}
                      </button>
                    ) : null}
                    <button
                      style={menuItem}
                      onClick={() => {
                        setExportMenu(false)
                        setPublishOpen(true)
                      }}
                    >
                      {t('publishDesk')}
                    </button>
                    <button style={menuItem} onClick={() => void exportBook('book')}>
                      {t('exportWhole')}
                    </button>
                    <button style={menuItem} onClick={() => void exportBook('volume')}>
                      {t('exportVolume')}
                    </button>
                    <button style={menuItem} onClick={() => void exportBook('chapter')}>
                      {t('exportChapter')}
                    </button>
                    <button style={menuItem} onClick={() => void exportBook('book', 'epub')}>
                      {t('exportEpub')}
                    </button>
                  </div>
                ) : null}
              </span>
            </div>
            <div style={{ ...hint, marginTop: 2 }}>
                {tree.volumes.reduce((sum, volume) => sum + volume.chapters.length, 0)}{' '}
                {t('chaptersUnit')} · {tree.words} {t('wordsUnit')}
              </div>
            </div>
        ) : null}
      </div>
      {tree ? (
        <>
            {tree.volumes.map((volume) => (
              <section
                key={volume.id || 'ungrouped'}
                className="motai-volume"
                style={{ position: 'relative' }}
              >
                <h3
                  className="motai-volume-head"
                  style={volumeTitle}
                  onDragOver={(event) => {
                    if (!dragging.current) return
                    event.preventDefault()
                    setDropHint({ volume: volume.id, after: true })
                  }}
                  onDrop={() => void dropOnVolume(volume)}
                >
                  <span
                    className="motai-volume-title"
                    style={{
                      flex: '1 1 auto',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {volume.title === volume.id ? volumeLabel(volume) : volume.title}
                  </span>
                  {foldedVolumes.has(volume.id) ? (
                    <span className="motai-volume-count" style={volumeClosedCount}>
                      {volume.chapters.some((chapter) => chapter.id === chapterId) ? (
                        <span
                          {...tip.tip({ label: t('chapterRefCurrent') })}
                          style={{ color: 'var(--mt-accent)', marginRight: 4 }}
                        >
                          ●
                        </span>
                      ) : null}
                      {volume.chapters.length} {t('chaptersUnit')}
                    </span>
                  ) : null}
                  <button
                    className="motai-volume-fold"
                    style={volumeFold}
                    aria-expanded={!foldedVolumes.has(volume.id)}
                    aria-label={foldedVolumes.has(volume.id) ? t('volumeUnfold') : t('volumeFold')}
                    {...tip.tip({
                      label: foldedVolumes.has(volume.id) ? t('volumeUnfold') : t('volumeFold'),
                    })}
                    onClick={() => toggleVolume(volume.id)}
                  >
                    <span aria-hidden>{foldedVolumes.has(volume.id) ? '▸' : '▾'}</span>
                    {foldedVolumes.has(volume.id) ? t('volumeUnfoldShort') : t('volumeFoldShort')}
                  </button>
                  <button
                    style={{ ...linkButton, padding: '0 4px' }}
                    {...tip.tip({ label: t('newChapter'), hint: t('newChapterHint') })}
                    onClick={() => void addChapter(volume.id)}
                  >
                    ＋
                  </button>
                  {volume.id !== '' ? (
                    <button
                      className="motai-menu-trigger"
                      style={{ ...linkButton, padding: '0 4px' }}
                      aria-label={t('more')}
                      aria-expanded={menuVolume === volume.id}
                      onClick={() => {
                        setMenuVolume(menuVolume === volume.id ? null : volume.id)
                        setConfirmVolume(null)
                      }}
                    >
                      ⋯
                    </button>
                  ) : null}
                  {menuVolume === volume.id ? (
                    <div className="motai-menu" style={volumeMenuPos}>
                      <button style={menuItem} onClick={() => renameVolume(volume)}>
                        <MenuIcon name="rename" />
                        {t('renameVolume')}
                      </button>
                      {previousVolume(tree, volume.id) ? (
                        <button
                          style={menuItem}
                          onClick={() =>
                            void removeVolume(
                              volume.id,
                              previousVolume(tree, volume.id) as string,
                            )
                          }
                        >
                          {t('mergeVolume')}
                        </button>
                      ) : null}
                      {confirmVolume === volume.id ? (
                        <button
                          style={menuItemDanger}
                          onClick={() => void removeVolume(volume.id)}
                        >
                          <MenuIcon name="trash" />
                          {t('deleteVolumeConfirm')}
                        </button>
                      ) : (
                        <button
                          style={menuItemDanger}
                          {...(volume.chapters.length > 0
                            ? tip.tip({ label: t('volumeNotEmpty'), multiline: true })
                            : {})}
                          onClick={() => setConfirmVolume(volume.id)}
                        >
                          <MenuIcon name="trash" />
                          {t('deleteVolume')}
                        </button>
                      )}
                    </div>
                  ) : null}
                </h3>
                {foldedVolumes.has(volume.id) ? null : (
                <>
                    <ul
                      className="motai-chapters"
                      style={chapterList}
                      {...tip.tip({ label: t('dragHint'), multiline: true })}
                    >
                      {volume.chapters.map((chapter) => (
                        <li
                          key={chapter.id}
                          className="motai-row"
                          data-active={chapter.id === chapterId ? '1' : '0'}
                          data-status={chapter.status}
                          draggable
                          onDragStart={(event) => {
                            dragging.current = chapter.id
                            setDropHint(null)
                            event.dataTransfer.effectAllowed = 'move'
                            event.dataTransfer.setData('text/plain', chapter.id)
                          }}
                          onDragEnd={() => {
                            dragging.current = null
                            setDropHint(null)
                          }}
                          onDragOver={(event) => {
                            if (!dragging.current) return
                            event.preventDefault()
                            const rect = event.currentTarget.getBoundingClientRect()
                            const after = event.clientY > rect.top + rect.height / 2
                            setDropHint({ chapterId: chapter.id, volume: volume.id, after })
                          }}
                          onDrop={(event) => {
                            event.preventDefault()
                            event.stopPropagation()
                            const rect = event.currentTarget.getBoundingClientRect()
                            const after = event.clientY > rect.top + rect.height / 2
                            void dropOnChapter(volume, chapter.id, after)
                          }}
                          style={
                            dropHint && dropHint.chapterId === chapter.id
                              ? {
                                  borderTop: dropHint.after ? 'none' : '2px solid var(--mt-line-3)',
                                  borderBottom: dropHint.after ? '2px solid var(--mt-line-3)' : 'none',
                                  borderRadius: 4,
                                }
                              : undefined
                          }
                        >
                          <button
                            style={chapterRow(chapter.id === chapterId)}
                            onClick={() => void switchChapter(chapter.id)}
                            {...tip.tip({ label: chapter.title, multiline: true })}
                            onMouseEnter={(event) => {
                              // 列表本身有拖动说明：停在章节名上只该看到章节名。
                              event.stopPropagation()
                              tip.tip({ label: chapter.title, multiline: true }).onMouseEnter(event)
                            }}
                          >
                            <span className="motai-chapter-title" style={chapterName}>
                              {chapter.title}
                            </span>
                            <span className="motai-chapter-meta" style={chapterMeta}>
                              <span className="motai-chapter-words" style={chapterWords}>
                                {chapter.words ? `${formatCount(chapter.words)} ${t('wordsUnit')}` : ''}
                              </span>
                              {chapter.status === 'done' ? (
                                <span className="motai-chapter-state" style={chapterState}>
                                  {t('chapterDone')} ✓
                                </span>
                              ) : null}
                            </span>
                          </button>
                          <button
                            className="motai-row-more motai-menu-trigger"
                            style={{
                              ...linkButton,
                              padding: '2px 4px',
                              gridColumn: 2,
                              gridRow: '1 / span 2',
                              alignSelf: 'center',
                            }}
                            aria-label={t('more')}
                            aria-expanded={menuChapter === chapter.id}
                            onClick={() => {
                              setMenuChapter(menuChapter === chapter.id ? null : chapter.id)
                              // A fresh menu must not inherit the previous "delete armed" state.
                              setConfirmDelete(false)
                            }}
                          >
                            ⋯
                          </button>
                          {menuChapter === chapter.id ? chapterMenu(chapter.id) : null}
                        </li>
                      ))}
                    </ul>
                </>
                )}
              </section>
            ))}
            <div style={{ display: 'flex', gap: 4, marginTop: 8 }}>
              <button
                style={{ ...dashedButton, flex: '1 1 0' }}
                onClick={() => void addChapter()}
              >
                + {t('newChapter')}
              </button>
              <button
                style={dashedButton}
                {...tip.tip({ label: t('newVolume') })}
                onClick={() => void addVolume()}
              >
                ＋{t('volumeWord')}
              </button>
            </div>
          </>
        ) : loadFailed ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={metaText}>{t('loadFailed')}</span>
            <button style={linkButton} onClick={() => void refreshTree()}>
              {t('retry')}
            </button>
          </div>
        ) : (
          <p style={metaText}>{t('loading')}</p>
        )}
        <span style={spacer} />
    </>
  )

  const railBody = (
            <MotaiRail
              ctx={ctx}
              t={t}
              locale={locale}
              bookId={bookId}
              chapterId={chapterId}
              tab={railTab}
              onTab={setRailTab}
              onError={onError}
              onChanged={() => void reloadChapter()}
              onClose={() => setRailOpen(false)}
              pendingDoc={pendingDoc}
              onOpenDoc={(doc) => remember({ railDoc: doc === null ? undefined : { path: doc.path } })}
              pendingAnalysis={pendingViews.analysis}
              onAnswerPending={(view, answers) => void answerPending(view, answers)}
              pendingAnswerBusy={pendingBusy}
              pendingAnswerError={pendingError}
              onJumpSession={jumpToSession}
              onOpenChapter={openChapterFromRail}
              {...(chapterAnchors === undefined ? {} : { chapters: chapterAnchors })}
              layout={layout}
              layers={railLayers}
              onRefreshState={() => void requestWriting('state')}
            />
  )

  /** 这一章已经定稿：续写要落到下一章去，按钮自己也这么说。 */
  const settled = tree !== null && chapterId !== null
    && findChapter(tree, chapterId)?.status === 'done'

  /** The open chapter's hits, as editor decorations: the list and the page agree. */
  const chapterMatches = React.useMemo(() => {
    if (searchMode === null || searchResult === null || chapterId === null) return null
    const ranges = searchResult.hits
      .filter((hit) => hit.scope === 'body' && hit.id === chapterId)
      .map((hit) => ({ from: hit.offset, to: hit.offset + hit.match.length }))
    return ranges.length === 0 ? null : ranges
  }, [chapterId, searchMode, searchResult])

  /** The hit the bar is standing on, so the article washes that one in darker. */
  const currentHit = React.useMemo(() => {
    if (searchMode === null || searchResult === null) return null
    const hit = searchResult.hits[searchIndex]
    if (hit === undefined || hit.scope !== 'body' || hit.id !== chapterId) return null
    return { from: hit.offset, to: hit.offset + hit.match.length }
  }, [chapterId, searchIndex, searchMode, searchResult])
  const canSend = instruction.trim().length > 0
  /** 有回执、队列、引用或会话提问时，输入栏必须让出空间，不能只是「静默一行」。 */
  const composerNeedsRoom =
    handoff !== null
    || receipt !== null
    || synced
    || notice !== null
    || rewriteHint !== null
    || activeJob !== null
    || queue.length > 0
    || pendingViews.writing !== null
    || quotes.length > 0
  const composerOpen = composerActive || composerNeedsRoom
  /** A job is on the wire right now; the queue strip can say what it is. */
  const running = activeJob !== null

  return (
    <div ref={pageRef} style={page}>
      <style>{PREVIEW_CSS}</style>
      <style>{TREE_CSS}</style>
      <style>{RAIL_TABS_CSS}</style>
      <style>{EDITOR_SETTINGS_CSS}</style>
      {narrow ? null : treeCollapsed ? (
        <div className="motai-pane-tree motai-tree-spine" style={treeSpine}>
          {/* The list is gone, so the way back has to be a labelled target, not a
              thin divider: 展开目录 written vertically, the book name down the spine. */}
          <button
            style={treeSpineButton}
            {...tip.tip({ label: t('treeUnfold') })}
            aria-label={t('treeUnfold')}
            aria-expanded={false}
            onClick={() => setTreeCollapsed(false)}
          >
            <span data-tree-spine-label="" style={treeSpineLabel}>
              {t('treeUnfold')}
            </span>
          </button>
          {tree === null ? null : (
            <span
              style={treeSpineBook}
              {...(tree.book.title.length > 0
                ? tip.tip({ label: tree.book.title, multiline: true })
                : {})}
            >
              {tree.book.title}
            </span>
          )}
        </div>
      ) : (
        <div className="motai-pane-tree" style={{ ...paneSlot, width: fit.tree }}>
          <aside style={treePane}>{treeBody}</aside>
          <PaneResizer
            side="left"
            width={fit.tree}
            min={PANE_BOUNDS.tree.min}
            max={treeMax}
            label={t('paneTreeWidth')}
            onChange={setTreeWidth}
            onCommit={(value) => {
              setTreeWidth(value)
              remember({ treeWidth: value })
            }}
            onReset={() => {
              setTreeWidth(PANE_BOUNDS.tree.default)
              remember({ treeWidth: PANE_BOUNDS.tree.default })
            }}
          />
        </div>
      )}
      {narrow && treeOpen ? (
        <>
          <div style={backdrop} onClick={() => setTreeOpen(false)} />
          <aside ref={treeDrawer} style={{ ...treePane, ...drawerTree }}>
            {treeBody}
          </aside>
        </>
      ) : null}

      <div style={mainPane}>
        <div style={chapterBar}>
          {narrow ? (
            <button
              style={linkButton}
              {...tip.tip({ label: t('treeToggle'), hint: t('treeToggleHint') })}
              onClick={() => {
                setRailOpen(false)
                setTreeOpen(true)
              }}
            >
              ☰
            </button>
          ) : null}
          <h2
            style={bookTitle}
            {...(current != null && current.title.length > 0
              ? tip.tip({ label: current.title, multiline: true })
              : {})}
          >
            {current ? current.title : t('untitledChapter')}
          </h2>
          <span style={metaText}>
            <span>{statusText[saveState]}</span>
            <span>
              {words} {t('wordsUnit')}
            </span>
            {!current ? null : (
              <button
                className={`motai-chapter-seal${current.status === 'done' ? '' : ' draft'}`}
                style={chapterSeal(current.status === 'done')}
                {...tip.tip({
                  label: current.status === 'done' ? t('settledLock') : t('settleHint'),
                  multiline: true,
                })}
                aria-label={current.status === 'done' ? t('editSettled') : t('markDone')}
                aria-pressed={current.status === 'done'}
                onClick={() => {
                  if (current.status === 'done') setUnlockAsk({ run: null })
                  else void toggleStatus(current.id)
                }}
              >
                <span
                  className="motai-chapter-seal-mark"
                  style={chapterSealMark(current.status === 'done')}
                  aria-hidden="true"
                >
                  {current.status === 'done' ? '定' : '草'}
                </span>
                <span className="motai-chapter-seal-label" style={chapterSealLabel}>
                  {current.status === 'done' ? t('editSettled') : t('markDone')}
                </span>
              </button>
            )}
          </span>
          <span style={spacer} />
          <button
            style={barIcon}
            {...tip.tip({ label: t('searchAction'), hint: t('searchHint') })}
            aria-label={t('searchAction')}
            onClick={openSearch}
          >
            <SearchIcon size={14} />
          </button>
          <button
            style={barIcon}
            {...tip.tip(
              preview
                ? { label: t('previewBack'), hint: t('previewBackHint') }
                : { label: t('previewLabel'), hint: t('previewHint') },
            )}
            aria-label={preview ? t('previewBack') : t('previewLabel')}
            aria-pressed={preview}
            onClick={() => {
              setSourceView(false)
              setPreview((value) => !value)
            }}
          >
            <ViewToggleIcon preview={preview} />
          </button>
          <button
            style={barIcon}
            {...tip.tip({ label: t('saveNow'), hint: t('saveNowHint') })}
            aria-label={t('saveNow')}
            disabled={saveState === 'saving'}
            onClick={() => void save()}
          >
            <SaveIcon busy={saveState === 'saving'} />
          </button>
          <button
            style={sourceView ? { ...barIcon, ...barIconOn } : barIcon}
            {...tip.tip({ label: t('sourceView'), hint: t('sourceViewHint') })}
            aria-label={t('sourceView')}
            aria-pressed={sourceView}
            onClick={() => {
              setPreview(false)
              setSourceView((value) => !value)
            }}
          >
            <SourceIcon />
          </button>
          <span style={{ position: 'relative', display: 'inline-flex' }}>
            <button
              className="motai-menu-trigger"
              style={barIcon}
              {...tip.tip({ label: t('editorSettings'), hint: t('editorSettingsHint') })}
              aria-label={t('editorSettings')}
              aria-haspopup="dialog"
              aria-expanded={settingsMenu}
              onClick={() => setSettingsMenu((open) => !open)}
            >
              <GearIcon />
            </button>
            {settingsMenu ? (
              <EditorSettingsMenu
                t={t}
                value={appearance}
                onChange={onAppearanceChange}
                onReset={() => onAppearanceChange(DEFAULT_APPEARANCE)}
                onClose={() => setSettingsMenu(false)}
              />
            ) : null}
          </span>
          {/* 章首只留这一章是什么：标题、字数、定稿印、读的视图；状态不再复述成文字。
              导出发的是整本书，也在树里。 */}
          <button
            style={button}
            disabled={sessionBusy}
            onClick={() => void openWritingSession()}
          >
            {sessionBusy ? t('sessionOpening') : t('openSession')}
          </button>
        </div>

        {saveState === 'conflict' ? (
          <div style={banner('warn')}>
            <span>{t('conflictTitle')}</span>
            <button style={button} onClick={() => void reloadChapter()}>
              {t('conflictReload')}
            </button>
            <button style={button} onClick={() => void save(true)}>
              {t('conflictOverwrite')}
            </button>
          </div>
        ) : null}

        {saveState === 'error' ? (
          <div style={banner('error')}>
            <span>{t('saveError')}</span>
            <button style={button} onClick={() => void save()}>
              {t('retrySave')}
            </button>
          </div>
        ) : null}

        {guideRequest === null ? null : (
          <GuideStrip
            bookId={bookId}
            requestId={guideRequest.requestId}
            t={t}
            onOpenSession={() => jumpToSession(guideRequest.sessionId)}
            {...(onGuideDone === undefined ? {} : { onDone: onGuideDone })}
          />
        )}

        {review === null ? null : (
          <RewriteReview
            before={review.before}
            after={review.after}
            busy={reviewBusy}
            {...(reviewError === undefined ? {} : { error: reviewError })}
            onAccept={() => {
              void acceptRewrite()
            }}
            onReject={rejectRewrite}
            t={t}
          />
        )}

        {preview ? (
          <div style={previewWrap}>
            <div
              className="motai-preview motai-prose"
              dangerouslySetInnerHTML={{ __html: md.render(content) }}
            />
            {current?.status === 'done' ? (
              <div
                style={{
                  // `--mt-measure` is in em: resolve it at the prose size, not the UI size.
                  fontSize: 'var(--mt-body)',
                  maxWidth: 'var(--mt-measure)',
                  margin: '0 auto',
                }}
              >
                <div className="motai-colophon">
                  <span className="motai-colophon-rule" />
                  <span className="motai-colophon-label">{t('chapterDone')}</span>
                  <button
                    className="motai-colophon-action"
                    onClick={() => setUnlockAsk({ run: null })}
                  >
                    {t('editSettled')}
                  </button>
                  <span className="motai-colophon-rule" />
                </div>
              </div>
            ) : null}
          </div>
        ) : (
          <div ref={editorShell} style={{ ...editorWrap, paddingBottom: 140, position: 'relative' }}>
            {chapterId ? (
              <MarkdownEditor
                value={content}
                readOnly={current?.status === 'done'}
                sourceView={sourceView}
                colophon={
                  current?.status === 'done'
                    ? {
                        label: t('chapterDone'),
                        action: t('editSettled'),
                        onAction: () => setUnlockAsk({ run: null }),
                      }
                    : null
                }
                minimap={sourceView}
                placeholderText={t('untitledChapter')}
                onChange={handleChange}
                onSelectionChange={onEditorSelection}
                onCompositionChange={(composingNow) => {
                  composing.current = composingNow
                }}
                // 浮条一拿到焦点，原生选区就没了；这个装饰让选中的那一段继续亮着，
                // 作者才看得见自己正在改的是哪句。搜索时，当前那一处也用它标着。
                hold={
                  // 选中的那段要一直亮着：浮条/指令框开着时、请求在跑时、前后对比卡片
                  // 摆着时，都是作者正在决定的那一句——等结果出来才收。
                  toolsMode !== null || running || review !== null
                    ? selectionRange.current
                    : currentHit
                }
                matches={chapterMatches}
                reveal={searchReveal}
                revealAfterReplace={rewriteReveal}
                revealApi={editorReveal}
              />
            ) : (
              <div
                style={{
                  ...previewWrap,
                  color: 'var(--mt-text-3)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <span>{t('noChapter')}</span>
                <button style={primary} onClick={() => void addChapter()}>
                  ＋ {t('newChapter')}
                </button>
              </div>
            )}
            {/* 浮条只在编辑态存在：预览是只读的，没有"选中"这回事。 */}
            {!preview && selectionRect !== null && toolsMode !== null && chapterId !== null ? (
              <SelectionTools
                rect={selectionRect}
                bounds={toolsBounds}
                mode={toolsMode}
                chars={countWords(selection)}
                chapterTitle={tree === null ? '' : findChapter(tree, chapterId)?.title ?? ''}
                instruction={editText}
                busy={running}
                {...(editError === undefined ? {} : { error: editError })}
                onInstruction={setEditText}
                onEdit={() => {
                  setEditError(undefined)
                  setToolsMode('edit')
                }}
                onQuote={addQuote}
                onSend={() => void submitEdit()}
                onClose={closeTools}
                t={t}
              />
            ) : null}
          </div>
        )}

        {/* 书内搜索：面板浮在章节标题栏下方，跳过去之后收成一条细条。 */}
        {searchMode === 'panel' ? (
          <SearchPanel
            query={searchQuery}
            scope={searchScope}
            caseSensitive={searchCase}
            busy={searchBusy}
            result={searchResult}
            index={searchIndex}
            chapters={searchChapters}
            t={t}
            onQuery={setSearchQuery}
            onScope={setSearchScope}
            onCase={setSearchCase}
            onPick={(index) => void pickHit(index)}
            onClose={closeSearch}
          />
        ) : searchMode === 'bar' ? (
          <SearchBar
            query={searchQuery}
            result={searchResult}
            index={searchIndex}
            t={t}
            onStep={(delta) => stepHit(delta)}
            onExpand={openSearch}
            onClose={closeSearch}
          />
        ) : null}

        {chapterId && !preview ? (
          <>
            <div className="motai-composer-fade" style={composerFade} />
            <div
              className="motai-composer"
              data-open={composerOpen ? 'true' : 'false'}
              style={{
                ...composer,
                padding: composerOpen ? '11px 13px' : '10px 12px',
                gap: composerOpen ? 9 : 0,
                boxShadow: composerOpen ? 'var(--mt-shadow-lift)' : 'var(--mt-shadow)',
              }}
              onFocus={() => setComposerActive(true)}
              onClick={() => {
                if (!composerOpen) setComposerActive(true)
              }}
              onBlur={(event) => {
                if (event.currentTarget.contains(event.relatedTarget as Node | null)) return
                // The model menu is portalled out of the composer. Clicking one of
                // its items would otherwise collapse the composer on mousedown and
                // unmount the button before its click ran.
                const next = event.relatedTarget
                if (next instanceof Element && next.closest('.motai-model-menu') !== null) return
                if (instruction.trim() === '' && quotes.length === 0) setComposerActive(false)
              }}
            >
              {composerOpen ? (
                <>
            {review !== null ||
            (handoff === null && receipt === null && !synced && notice === null && rewriteHint === null) ? null : (
              <div style={receiptBox}>
                <div style={receiptHead}>
                  <span style={notice === null ? undefined : { color: 'var(--mt-ok)' }}>
                    {notice ??
                      (syncedReopen
                        ? t('chapterReopened')
                        : receipt !== null
                          // 回执属于哪一次动作写在标题里：同一个会话里排着好几条时，
                          // “会话回执”四个字不说明任何事。
                          ? `${t('receiptTitle')} · ${t(MODE_KEYS[receipt.mode])}`
                          : handoff !== null
                            ? `${t('handoffSent')} · ${t(MODE_KEYS[handoff.mode])}`
                            : t('handoffSynced'))}
                  </span>
                  {handoff === null ? null : (
                    <button style={linkButton} onClick={openHandoff}>
                      {t('handoffOpen')}
                    </button>
                  )}
                  {receipt === null ? null : (
                    <button style={linkButton} onClick={() => setReceiptOpen((open) => !open)}>
                      {receiptOpen ? t('receiptHide') : t('receiptShow')}
                    </button>
                  )}
                  <span style={{ ...hint, marginLeft: 'auto' }}>
                    {receipt === null
                      ? activeJob === null
                        ? null
                        : t('receiptWaiting')
                      : receipt.truncated
                        ? t('receiptTruncated')
                        : null}
                  </span>
                  <button
                    style={linkButton}
                    onClick={() => {
                      setHandoff(null)
                      setReceipt(null)
                      setSynced(false)
                      setNotice(null)
                      setRewriteHint(null)
                    }}
                  >
                    {t('handoffClose')}
                  </button>
                </div>
                {rewriteHint === null ? null : (
                  <span style={{ ...hint, color: 'var(--mt-error)' }}>{rewriteHint}</span>
                )}
                {receipt !== null && receiptOpen ? <pre style={receiptBody}>{receipt.text}</pre> : null}
              </div>
            )}
            {/* 队列条：排着几条、都是谁、哪条在跑。没有它，一个会话串行跑完四条动作
                这件事在界面上完全看不出来——点了没动静，最后弹出来的还是别人的回答。 */}
            {activeJob === null && queue.length === 0 ? null : (
              <div className="motai-queue" style={queueStrip}>
                {activeJob === null ? null : (
                  <span style={queueChip(true)}>
                    <span style={queueDot} />
                    {/* 会话被别的事情占着时，这条还没轮到跑：别叫它「在跑」。 */}
                    {sessionQueued ? t('queueWaiting') : t('queueRunning')} ·{' '}
                    {t(MODE_KEYS[activeJob.mode])}
                    {sessionQueued ? `（${t('queueHeld')}）` : null}
                  </span>
                )}
                {queue.map((job) => (
                  <span key={job.id} style={queueChip(false)}>
                    {t('queueWaiting')} · {t(MODE_KEYS[job.mode])}
                    <button
                      className="motai-queue-x"
                      style={queueX}
                      {...tip.tip({ label: t('queueCancel') })}
                      aria-label={t('queueCancel')}
                      onClick={() => dropJob(job.id)}
                    >
                      ✕
                    </button>
                  </span>
                ))}
                {queue.length === 0 ? null : (
                  <span style={{ ...hint, marginLeft: 'auto' }}>{t('queueHint')}</span>
                )}
              </div>
            )}
            {/* 引用的位置在输入栏之上：它是给"下一次动作"的上下文，不是动作本身。 */}
            {pendingViews.writing === null ? null : (
              <PendingCard
                view={pendingViews.writing}
                t={t}
                busy={pendingBusy}
                error={pendingError}
                onSubmit={(answers) => {
                  const view = pendingViews.writing
                  if (view !== null) void answerPending(view, answers)
                }}
                onJump={jumpToSession}
              />
            )}

                  <QuoteList quotes={quotes} onRemove={removeQuote} t={t} />
                </>
              ) : null}
            {/* 输入行：文字在这一行，送出去的动作也在这一行。胶囊行右端已经有快捷键
                提示和模型胶囊，再塞一个主按钮会三个右对齐控件挤在一起。 */}
            <div style={composerEntry}>
              <input
                ref={composerInputRef}
                style={composerInput}
                value={instruction}
                placeholder={t('composerPlaceholder')}
                onChange={(event) => setInstruction(event.target.value)}
                onKeyDown={(event) => {
                  // 输入法组合中的回车是“确认候选词”，不是发送。
                  if (event.nativeEvent.isComposing) return
                  if (event.key === 'Enter' && !event.metaKey && !event.ctrlKey) {
                    event.preventDefault()
                    void sendNow()
                    return
                  }
                  if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                    void continueWriting()
                  }
                  // 空输入框里退格 = 删掉最后一条引用（不用去瞄准那个 ✕）。
                  if (event.key === 'Backspace' && instruction.length === 0 && quotes.length > 0) {
                    event.preventDefault()
                    removeQuote(quotes[quotes.length - 1].id)
                  }
                }}
              />
              {composerOpen ? null : (
                <button
                  type="button"
                  style={composerQuick}
                  {...tip.tip({ label: settled ? t('aiNext') : t('aiContinue') })}
                  onClick={() => void continueWriting()}
                >
                  {settled ? '→' : '⏎'} {settled ? t('aiNext') : t('aiContinue')}
                </button>
              )}
              <span
                style={{ display: 'inline-flex', flex: '0 0 auto' }}
                {...tip.tip({ label: t('aiSend') })}
              >
                <button
                  type="button"
                  style={{ ...sendButton(canSend), ...(canSend ? {} : { pointerEvents: 'none' }) }}
                  disabled={!canSend}
                  aria-label={t('aiSend')}
                  onClick={() => void sendNow()}
                >
                  {t('aiSend')}
                </button>
              </span>
            </div>
            {composerOpen ? (
              <div style={composerRow}>
              {/* 点了就进队列：忙的时候也收，免得作者以为按钮坏了。 */}
              <button style={pill} onClick={() => void continueWriting()}>
                {settled ? '→' : '⏎'} {settled ? t('aiNext') : t('aiContinue')}
              </button>
              <button style={pill} onClick={() => void requestWriting('review')}>
                {t('aiReview')}
              </button>
              <button style={pill} onClick={() => void requestWriting('beats')}>
                {t('aiBeats')}
              </button>
              <span style={{ ...hint, marginLeft: 'auto' }}>
                ⌘J {settled ? t('aiNext') : t('aiContinue')} · ⌘S {t('save')}
              </span>
              {/* The model belongs to this book, not to the panel: switching it
                  here never moves the default (v0.3 §12.7). */}
              <ModelCapsule
                bookId={bookId}
                // 正在跑的那一轮已经带着模型发出去了，换模型等下一轮。
                disabled={running}
                t={t}
                onNotice={(message) => {
                  setNotice(message)
                  window.setTimeout(() => setNotice(null), 6000)
                }}
                onError={onError}
                {...(onOpenSettings ? { onOpenSettings } : {})}
              />
              </div>
            ) : null}
          </div>
          </>
        ) : null}
      </div>

      {railOpen && !narrowRail ? (
        <div className="motai-pane-rail" style={{ ...paneSlot, width: fit.rail }}>
          <aside style={railPane}>
{railBody}
          </aside>
          <PaneResizer
            side="right"
            width={fit.rail}
            min={PANE_BOUNDS.rail.min}
            max={railMax}
            label={t('paneRailWidth')}
            onChange={setRailWidth}
            onCommit={(value) => {
              setRailWidth(value)
              remember({ railWidth: value })
            }}
            onReset={() => {
              setRailWidth(PANE_BOUNDS.rail.default)
              remember({ railWidth: PANE_BOUNDS.rail.default })
            }}
          />
        </div>
      ) : railOpen ? null : (
        <aside className="motai-rail-strip" style={railStrip}>
          {/* 展开放在最上面：书脊里的页签都能点开右栏，但陌生人第一眼要有一个写着字的目标。 */}
          <button
            className="motai-rail-strip-expand"
            data-rail-expand=""
            style={stripExpand}
            aria-label={t('railExpand')}
            aria-expanded={false}
            {...tip.tip({ label: t('railExpand'), hint: t('railExpandHint') })}
            onClick={() => setRailOpen(true)}
          >
            <span aria-hidden="true" style={stripExpandChevron}>‹</span>
            <span style={stripExpandLabel}>{t('railExpandShort')}</span>
          </button>
          {railTabsFor(layout, railLayers).map((item) => {
            const custom = railLayers.find((layer) => !layer.builtin && layer.id === item.id)
            const label = custom ? (custom.title ?? item.id) : t(`rail_${item.id}`)
            return (
              <button
                key={item.id}
                className="motai-rail-strip-tab"
                data-active={railTab === item.id ? '1' : '0'}
                style={stripButton}
                {...tip.tip({ label, hint: t('railStripHint') })}
                onClick={() => openRail(item.id)}
              >
                {label}
              </button>
            )
          })}
        </aside>
      )}

      {railOpen && narrowRail ? (
        <>
          <div style={backdrop} onClick={() => setRailOpen(false)} />
          <aside ref={railDrawer} style={{ ...railPane, ...drawerRail }}>
            {railBody}
          </aside>
        </>
      ) : null}

      {readmeOpen && layout === 2 ? (
        <ReadmeDialog
          bookId={bookId}
          t={t}
          onClose={() => setReadmeOpen(false)}
          onError={onError}
        />
      ) : null}

      {publishOpen && tree ? (
        <PublishDesk
          ctx={ctx}
          bookId={bookId}
          tree={tree}
          onClose={() => setPublishOpen(false)}
          onChanged={() => void refreshPublish()}
        />
      ) : null}

      {unlockAsk !== null ? (
        <ConfirmDialog
          title={t('unlockTitle')}
          body={t('unlockBody')}
          confirmLabel={t('editSettled')}
          cancelLabel={t('cancel')}
          onConfirm={() => void confirmUnlock()}
          onCancel={() => setUnlockAsk(null)}
        />
      ) : null}

      {asking ? (
        <PromptDialog
          title={asking.title}
          label={asking.label}
          initial={asking.initial}
          confirmLabel={asking.confirm}
          cancelLabel={t('cancel')}
          onConfirm={(value) => {
            const run = asking.run
            setAsking(null)
            run(value)
          }}
          onCancel={() => setAsking(null)}
        />
      ) : null}

      {tip.node}
    </div>
  )
}

/** Open (or reuse) the book's writing session and return to the conversation. */
async function openSessionById(
  bookId: string,
  ctx: ClientContext,
  onError: (message: string) => void,
  t: (key: string) => string,
  setBusy: (busy: boolean) => void,
): Promise<void> {
  setBusy(true)
  try {
    const result = await api.openSession(bookId)
    const uiWorkspace = ctx.get<UiWorkspaceService>('uiWorkspace')
    if (!uiWorkspace) {
      onError(t('sessionUnavailable'))
      return
    }
    uiWorkspace.openSession(result.sessionId)
    ctx.layout.selectPanel(null)
  } catch (cause) {
    onError(messageOf(cause))
  } finally {
    setBusy(false)
  }
}
