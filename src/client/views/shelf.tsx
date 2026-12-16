/**
 * Bookshelf: a grid of book cards (layout proposal v1).
 *
 * A card is the whole click target — opening a book should not require finding a
 * button — and its only visible action is the primary one. Renaming and deleting
 * live behind the card's hover `⋯`, so the grid stays calm.
 */
import * as React from 'react'
import type {
  BookListEntry,
  BookSerialStatus,
  BrokenBook,
  GuideStartResult,
  MotaiState,
  RecentChapter,
  ShelfModuleId,
  ShelfWriting,
} from '../../core/types'
import { formatCount } from '../../core/words'
import { api, messageOf } from '../api'
import { useLocaleId, useTranslate, type ClientContext, type Translate } from '../ctx'
import { defaultCover } from '../cover'
import { useDismissOnOutside } from '../dismiss'
import { useDayHoverTip, useHoverTip } from '../hover-tip'
import {
  button,
  hint,
  input,
  menuItem,
  menuItemDanger,
  pageTitle,
  primary,
  spacer,
  uiFont,
} from '../styles'
import { BookEditor } from './book-editor'
import { ImportDialog } from './import'

/** First run: one card that says what a book is and offers the two way in. */
const onboard: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 10,
  padding: '24px 26px',
  borderRadius: 12,
  border: '1px solid var(--mt-line)',
  background: 'var(--mt-surface)',
  maxWidth: 720,
}

/** The repair strip: warm warning colours, one row per unreadable directory. */
const brokenBox: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
  padding: '12px 14px',
  borderRadius: 10,
  border: '1px solid var(--mt-warn-line)',
  background: 'var(--mt-warn-bg)',
}
const brokenRow: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  paddingTop: 8,
  borderTop: '1px solid var(--mt-warn-line)',
}

export interface ShelfProps {
  ctx: ClientContext
  state: MotaiState | null
  onOpen: (bookId: string) => void
  /** Open a book directly on one chapter (used by the hero and the recent list). */
  onOpenChapter: (bookId: string, chapterId: string) => void
  /** Created by the wizard and the agent already started: open it with its progress. */
  onGuide?: (bookId: string, started: GuideStartResult) => void
  /** Created by the wizard, but sending the task failed: open it and keep the reason. */
  onGuideError?: (bookId: string, message: string) => void
  onRefresh: () => Promise<void>
  onError: (message: string) => void
}

const page: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 16,
}

const header: React.CSSProperties = {
  display: 'flex',
  alignItems: 'flex-end',
  gap: 12,
  flexWrap: 'wrap',
}

/** Sits next to the heading, baseline-aligned, no pill (proposal v1). */
const chip: React.CSSProperties = {
  paddingBottom: 4,
  fontSize: uiFont(11.5),
  color: 'var(--mt-text-3)',
}
const grid: React.CSSProperties = {
  display: 'grid',
  // 300px against a ~950px pane leaves two 415px cards and 550px-tall covers:
  // a gallery, not a shelf. 220px gives three across at that width, and still
  // grows to a comfortable 250–280px when the pane is wide.
  //
  // The floor is scaled by 通用 →「书架卡片」 (`--mt-shelf-scale`, 0.7–1.6), and the
  // tracks still take `1fr`: a book's width is therefore a function of the pane
  // width. That is fine once the layout is settled and wrong for the first frames
  // — see `Shelf`'s `settled` guard.
  gridTemplateColumns: 'repeat(auto-fill, minmax(calc(220px * var(--mt-shelf-scale, 1)), 1fr))',
  gap: 16,
}
const card: React.CSSProperties = {
  position: 'relative',
  // A pane narrower than one comfortable card (a side panel, the first frame
  // before the page widens) would otherwise hand a single book the whole width:
  // a 400px cover that then shrinks. The cap keeps a book looking like a book.
  maxWidth: 'calc(300px * var(--mt-shelf-scale, 1))',
  display: 'flex',
  flexDirection: 'column',
  gap: 11,
  padding: 12,
  borderRadius: 12,
  border: '1px solid var(--mt-line)',
  background: 'var(--mt-surface)',
  boxShadow: 'var(--mt-shadow)',
  cursor: 'pointer',
  textAlign: 'left',
}
/** Full-bleed cloth cover: the card's own padding is cancelled at the top. */
const cover = (color: string): React.CSSProperties => ({
  // Must be the containing block for the artwork: without `relative` the image
  // resolves `inset: 0` against the card and swallows the title and buttons.
  position: 'relative',
  // Cover artwork is stored at 600×800. The card must keep that 3:4 window,
  // otherwise a portrait cover becomes a horizontal slice of its middle.
  aspectRatio: '3 / 4',
  margin: '-12px -12px 0',
  borderRadius: '11px 11px 0 0',
  background: `linear-gradient(140deg, ${color}, ${color}cc 70%, ${color}88)`,
  color: '#fff',
  overflow: 'hidden',
  boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.16)',
})
/** Artwork fills the cover; the gradient underneath is only the fallback. */
const coverArt: React.CSSProperties = {
  position: 'absolute',
  inset: 0,
  width: '100%',
  height: '100%',
  objectFit: 'cover',
  // The card window is 3:4, like the stored 600×800 covers, so the composition
  // (including its own lettering) stays whole instead of being sliced.
  objectPosition: 'center',
  display: 'block',
}
const tagRow: React.CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 5 }
const cardTag: React.CSSProperties = {
  fontSize: uiFont(10.5),
  lineHeight: 1.6,
  padding: '0 7px',
  borderRadius: 999,
  border: '1px solid var(--mt-line)',
  background: 'var(--mt-surface-2)',
  color: 'var(--mt-text-3)',
  whiteSpace: 'nowrap',
}

const cardTitle: React.CSSProperties = {
  margin: 0,
  fontFamily: 'var(--mt-serif)',
  fontSize: uiFont(14.5),
  fontWeight: 600,
  letterSpacing: '0.03em',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
}
const cardFoot: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  marginTop: 2,
}
const cardMeta: React.CSSProperties = {
  flex: '1 1 auto',
  minWidth: 0,
  fontSize: uiFont(11),
  color: 'var(--mt-text-3)',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
}
/** 待处理卡底部的动作：和 demo 一样用强调色的文字入口。 */
const triageGoStyle: React.CSSProperties = {
  alignSelf: 'flex-start',
  marginTop: 'auto',
  padding: 0,
  border: 'none',
  background: 'transparent',
  color: 'var(--mt-accent)',
  font: 'inherit',
  fontSize: uiFont(11),
  lineHeight: 1.5,
  cursor: 'pointer',
  whiteSpace: 'nowrap',
}
/** The card's secondary action: a quiet text link, not a second primary button. */
const openLink: React.CSSProperties = {
  flex: '0 0 auto',
  padding: '2px 0',
  border: 'none',
  background: 'transparent',
  color: 'var(--mt-text-2)',
  font: 'inherit',
  fontSize: uiFont(11),
  whiteSpace: 'nowrap',
  cursor: 'pointer',
}
const row: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, marginTop: 2 }
const menuPos: React.CSSProperties = { top: 42, right: 8 }
/** Trailing dashed tile: gives the grid a visible "add" slot instead of a hole. */
const hero: React.CSSProperties = {
  position: 'relative',
  display: 'flex',
  alignItems: 'center',
  gap: 18,
  padding: '13px 18px 13px 22px',
  borderRadius: 12,
  border: '1px solid var(--mt-line)',
  background: 'var(--mt-surface)',
  boxShadow: 'var(--mt-shadow)',
  overflow: 'hidden',
}
/** The book's own cloth colour, used as a spine down the left edge. */
const heroSpine = (color: string): React.CSSProperties => ({
  position: 'absolute',
  left: 0,
  top: 0,
  bottom: 0,
  width: 4,
  background: color,
  opacity: 0.85,
})
const heroTag: React.CSSProperties = {
  fontSize: uiFont(11),
  letterSpacing: '0.12em',
  color: 'var(--mt-accent)',
  fontWeight: 600,
}
const heroBook: React.CSSProperties = {
  fontFamily: 'var(--mt-serif)',
  fontSize: uiFont(18),
  fontWeight: 600,
  letterSpacing: '0.04em',
  marginTop: 2,
}
const heroChapter: React.CSSProperties = { fontSize: uiFont(12.5), color: 'var(--mt-text-2)', marginTop: 3 }
const heroMeta: React.CSSProperties = { fontSize: uiFont(11), color: 'var(--mt-text-3)', marginTop: 4 }
const heroQuote: React.CSSProperties = {
  marginTop: 5,
  maxWidth: 760,
  fontFamily: 'var(--mt-serif)',
  fontSize: uiFont(12.5),
  color: 'var(--mt-text-2)',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
}

const lower: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr) 300px',
  gap: 16,
}
const panel: React.CSSProperties = {
  border: '1px solid var(--mt-line)',
  borderRadius: 12,
  background: 'var(--mt-surface)',
  boxShadow: 'var(--mt-shadow)',
  overflow: 'hidden',
}
const panelHead: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  padding: '11px 14px 10px',
  borderBottom: '1px solid var(--mt-line)',
  fontFamily: 'var(--mt-serif)',
  fontSize: uiFont(13),
  fontWeight: 600,
  color: 'var(--mt-text)',
}
const panelHint: React.CSSProperties = { fontSize: uiFont(11), color: 'var(--mt-text-3)', fontWeight: 400 }
const recentRow: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  width: '100%',
  padding: '0 14px',
  height: 42,
  border: 'none',
  borderTop: '1px solid var(--mt-line)',
  background: 'transparent',
  color: 'var(--mt-text-2)',
  font: 'inherit',
  fontSize: uiFont(12),
  textAlign: 'left',
  cursor: 'pointer',
  whiteSpace: 'nowrap',
}
const dot = (color: string): React.CSSProperties => ({
  width: 7,
  height: 7,
  borderRadius: 99,
  flex: '0 0 auto',
  background: color,
})
const week: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  justifyContent: 'space-between',
  gap: 12,
  padding: 14,
}
const weekBig: React.CSSProperties = {
  fontFamily: 'var(--mt-serif)',
  fontSize: uiFont(26),
  fontWeight: 600,
  lineHeight: 1.1,
}
const weekBigUnit: React.CSSProperties = {
  fontFamily: 'var(--mt-ui-font, var(--mt-sans))',
  fontSize: uiFont(11.5),
  color: 'var(--mt-text-3)',
  fontWeight: 400,
  marginLeft: 5,
}
const bars: React.CSSProperties = { display: 'flex', alignItems: 'flex-end', gap: 7, height: 78 }
const barLabelRow: React.CSSProperties = { display: 'flex', gap: 7 }
const barLabel: React.CSSProperties = {
  flex: '1 1 auto',
  textAlign: 'center',
  fontSize: uiFont(10),
  color: 'var(--mt-text-3)',
}
const weekFoot: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  paddingTop: 11,
  borderTop: '1px solid var(--mt-line)',
  fontSize: uiFont(11.5),
  color: 'var(--mt-text-3)',
}

const newTile: React.CSSProperties = {
  ...card,
  // Match the book covers instead of stretching to the full card height: an
  // empty book slot, not a blank panel.
  aspectRatio: '3 / 4',
  alignSelf: 'start',
  minHeight: 0,
  alignItems: 'center',
  justifyContent: 'center',
  borderStyle: 'dashed',
  borderColor: 'var(--mt-line-2)',
  background: 'transparent',
  boxShadow: 'none',
  color: 'var(--mt-text-3)',
  fontSize: uiFont(13),
  letterSpacing: '0.06em',
  fontFamily: 'var(--mt-ui-font, var(--mt-sans))',
}

const SHELF_CSS = `
.motai-book .motai-more { opacity: 0; transition: opacity .12s ease; }
.motai-book:hover .motai-more, .motai-book .motai-more:focus-visible { opacity: 1; }
.motai-book:hover { border-color: var(--mt-line-2); }
/* 书卡封面上的连载状态角标，以及底部的章节进度。 */
.motai-book-badge { position: absolute; top: 10px; left: 10px; z-index: 2; padding: 2px 8px; border-radius: 999px; background: rgba(20, 18, 15, .35); border: 1px solid rgba(255, 255, 255, .24); color: #fff; font-size: calc(var(--mt-ui-size, 14px) * .66); line-height: 1.7; letter-spacing: .06em; backdrop-filter: blur(3px); pointer-events: none; }
/* 右上角的 ⋯（悬停才出现）在左、待定稿角标在最右，两者并排不互相遮挡；角标是封面上的固定暖色，和 demo 一样不随主题漂移。 */
.motai-book-actions { position: absolute; top: 10px; right: 10px; z-index: 3; display: flex; align-items: flex-start; gap: 6px; }
.motai-book-drafts { padding: 2px 6px; border-radius: 4px; background: #fbf1dc; border: 1px solid #ebd9b4; color: #96681d; font-size: calc(var(--mt-ui-size, 14px) * .66); font-weight: 600; line-height: 1.5; white-space: nowrap; }
.motai-book-progress { display: flex; align-items: center; gap: 7px; margin-top: 1px; }
.motai-book-progress .track { flex: 1 1 auto; height: 3px; border-radius: 99px; background: var(--mt-surface-3); overflow: hidden; }
.motai-book-progress .track i { display: block; height: 100%; border-radius: 99px; background: var(--mt-accent); opacity: .8; }
.motai-book-progress .label { font-size: calc(var(--mt-ui-size, 14px) * .66); color: var(--mt-text-3); white-space: nowrap; }

/* 今日写作三卡：今日字数 / 连续写作 / 待处理 */
.motai-stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 12px; }
.motai-stat { display: flex; flex-direction: column; gap: 8px; min-height: 104px; padding: 13px 15px 12px; border: 1px solid var(--mt-line); border-radius: 11px; background: var(--mt-surface); box-shadow: var(--mt-shadow); }
.motai-stat-eyebrow { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; color: var(--mt-text-3); font-size: calc(var(--mt-ui-size, 14px) * .75); letter-spacing: .06em; line-height: 1.4; }
.motai-stat-big { font-family: var(--mt-serif); font-size: calc(var(--mt-ui-size, 14px) * 1.8); font-weight: 600; line-height: 1.1; color: var(--mt-text); font-variant-numeric: tabular-nums; }
.motai-stat-big small { font-family: var(--mt-ui-font, var(--mt-sans)); font-size: calc(var(--mt-ui-size, 14px) * .8); font-weight: 400; color: var(--mt-text-3); margin-left: 5px; }
.motai-stat-sub, .motai-stat-foot { font-size: calc(var(--mt-ui-size, 14px) * .76); line-height: 1.5; color: var(--mt-text-3); }
.motai-stat-sub b, .motai-stat-foot b { font-weight: 500; color: var(--mt-text-2); }
.motai-stat-foot { margin-top: auto; padding-top: 6px; }
/* 没设目标时今日卡只留纯事实：今天 n 字 · 昨天 n 字，不给数字加目标口吻。 */
.motai-stat-fact { justify-content: center; }
.motai-today-fact { margin: 0; font-size: calc(var(--mt-ui-size, 14px) * .88); line-height: 1.7; color: var(--mt-text-2); font-variant-numeric: tabular-nums; }
.motai-stat-bar { height: 4px; border-radius: 99px; background: var(--mt-surface-3); overflow: hidden; }
.motai-stat-bar i { display: block; height: 100%; border-radius: 99px; background: var(--mt-accent); }
.motai-streak { display: grid; grid-template-columns: repeat(7, 1fr); gap: 4px; position: relative; margin-top: 2px; }
.motai-streak::before { content: ""; position: absolute; left: 7%; right: 7%; top: 6px; height: 1px; background: var(--mt-line); }
.motai-streak-day { position: relative; display: flex; flex-direction: column; align-items: center; gap: 3px; font-size: calc(var(--mt-ui-size, 14px) * .6); line-height: 1; color: var(--mt-text-3); font-variant-numeric: tabular-nums; }
.motai-streak-day b { font-weight: 400; }
.motai-streak-day em { font-style: normal; font-size: calc(var(--mt-ui-size, 14px) * .58); }
.motai-streak-day i { display: block; width: 12px; height: 12px; box-sizing: border-box; border-radius: 50%; border: 1px solid var(--mt-line-2); background: var(--mt-surface); }
.motai-streak-day.on i { background: var(--mt-accent); border-color: var(--mt-accent); }
.motai-streak-day.now { color: var(--mt-accent); font-weight: 600; }
.motai-streak-day.now em { font-weight: 600; }

/* 写作活跃度：书卡下方整行的一年热力图 */
.motai-activity { padding: 13px 16px 14px; border: 1px solid var(--mt-line); border-radius: 12px; background: var(--mt-surface); box-shadow: var(--mt-shadow); }
.motai-act-head { display: flex; align-items: baseline; gap: 9px; flex-wrap: wrap; }
.motai-act-head h2 { margin: 0; font-family: var(--mt-serif); font-size: calc(var(--mt-ui-size, 14px) * .95); font-weight: 600; letter-spacing: .05em; color: var(--mt-text); }
.motai-act-hint { font-size: calc(var(--mt-ui-size, 14px) * .72); color: var(--mt-text-3); }
.motai-act-key { margin-left: auto; display: inline-flex; align-items: center; gap: 3px; font-size: calc(var(--mt-ui-size, 14px) * .65); color: var(--mt-text-3); }
.motai-act-key i { display: block; width: 9px; height: 9px; border-radius: 2px; }
.motai-act-body { display: flex; align-items: flex-start; gap: 22px; margin-top: 12px; }
.motai-act-map { position: relative; flex: 1 1 420px; min-width: 0; padding-top: 13px; }
.motai-act-months { position: absolute; left: 0; top: 0; height: 12px; font-size: calc(var(--mt-ui-size, 14px) * .61); color: var(--mt-text-3); white-space: nowrap; }
.motai-act-months span { position: absolute; top: 0; line-height: 12px; }
.motai-act-grid { display: flex; gap: 6px; align-items: flex-start; }
.motai-act-wd { display: grid; gap: 3px; width: 11px; flex: 0 0 auto; font-size: calc(var(--mt-ui-size, 14px) * .56); color: var(--mt-text-3); text-align: right; }
.motai-act-wd span { display: flex; align-items: center; justify-content: flex-end; line-height: 1; }
.motai-act-cells { display: grid; grid-auto-flow: column; gap: 3px; }
.motai-act-cells i { display: block; border-radius: 2px; }
.motai-act-cells i:hover { box-shadow: 0 0 0 1.5px var(--mt-accent); }
.motai-act-stats { flex: 0 0 auto; margin-left: auto; display: grid; grid-template-columns: auto; gap: 9px; padding-top: 3px; }
.motai-act-stats div { display: flex; align-items: baseline; gap: 6px; white-space: nowrap; }
.motai-act-stats b { font-family: var(--mt-serif); font-size: calc(var(--mt-ui-size, 14px) * 1.14); font-weight: 600; line-height: 1; color: var(--mt-text); font-variant-numeric: tabular-nums; }
.motai-act-stats span { font-size: calc(var(--mt-ui-size, 14px) * .72); color: var(--mt-text-3); }
.motai-act-empty { margin: 12px 0 0; font-size: calc(var(--mt-ui-size, 14px) * .78); line-height: 1.7; color: var(--mt-text-3); }
.motai-week-goal { display: flex; flex-direction: column; gap: 5px; padding-top: 10px; border-top: 1px solid var(--mt-line); font-size: calc(var(--mt-ui-size, 14px) * .72); color: var(--mt-text-3); }
.motai-week-goal .line { display: flex; justify-content: space-between; gap: 8px; }
.motai-week-goal .track { height: 3px; border-radius: 99px; background: var(--mt-surface-3); overflow: hidden; }
.motai-week-goal .track i { display: block; height: 100%; border-radius: 99px; background: var(--mt-line-3); }
@media (max-width: 760px) {
  .motai-act-body { flex-direction: column; gap: 14px; }
  .motai-act-map { flex: 0 0 auto; width: 100%; }
  .motai-act-stats { grid-template-columns: repeat(3, auto); margin-left: 0; gap: 8px 22px; }
}
`

/** Heat-map tones: zero stays neutral, the rest are the accent mixed into the surface. */
const HEAT_TONES = [
  'var(--mt-surface-3)',
  'color-mix(in srgb, var(--mt-accent) 18%, var(--mt-surface))',
  'color-mix(in srgb, var(--mt-accent) 38%, var(--mt-surface))',
  'color-mix(in srgb, var(--mt-accent) 62%, var(--mt-surface))',
  'var(--mt-accent)',
]
const MONTH_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** 1,240 — thousands separators for anything the author reads as a word count. */
function groupDigits(value: number): string {
  if (!Number.isFinite(value)) return '0'
  return Math.round(value).toLocaleString('en-US')
}

/** 30.2 万 / 30.2w — compact totals only, day counts stay exact. */
function compactWords(value: number, locale: 'zh' | 'en'): string {
  if (value >= 10000) return locale === 'en' ? formatCount(value) : `${(value / 10000).toFixed(1)} 万`
  return groupDigits(value)
}

/** Which of the five tones a day's net words fall into. */
function heatLevel(words: number): number {
  if (words <= 0) return 0
  if (words < 600) return 1
  if (words < 1500) return 2
  if (words < 2500) return 3
  return 4
}

function localIsoDay(date: Date): string {
  const month = `${date.getMonth() + 1}`.padStart(2, '0')
  const day = `${date.getDate()}`.padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

/** Badge text for a book's serial state. */
function serialLabel(status: BookSerialStatus, t: Translate): string {
  if (status === 'completed') return t('bookStatusCompleted')
  if (status === 'paused') return t('bookStatusPaused')
  return t('bookStatusSerial')
}

/**
 * Chapter progress at the bottom of a card.
 *
 * The denominator is the author's own plan, never a default. Without one (and
 * while the book is not completed) only the count written so far is shown, with
 * no bar: there is nothing to measure against.
 */
function chapterProgress(
  book: BookListEntry,
  t: Translate,
): { label: string; pct: number | null } {
  const chapters = Math.max(0, book.chapterCount)
  const planned = book.plannedChapters ?? 0
  if (book.serialStatus === 'completed') {
    return { label: t('shelfProgressDone').replace('{n}', groupDigits(chapters)), pct: 100 }
  }
  if (planned > 0) {
    return {
      label: t('shelfProgressChapters')
        .replace('{n}', groupDigits(chapters))
        .replace('{total}', groupDigits(planned)),
      pct: Math.min(100, Math.round((chapters / planned) * 100)),
    }
  }
  return { label: t('shelfProgressWritten').replace('{n}', groupDigits(chapters)), pct: null }
}

/**
 * The year map below the books.
 *
 * Built entirely from `state.writing` (which the Host derives from the daily word
 * ledger) — this component never invents a number. Width is measured from the pane:
 * cells stay between 7 and 15 px, and when a full year would squeeze them under
 * 7 px the map falls back to the last nine months, half year, or one quarter (the
 * right-hand numbers then describe that shorter range).
 */
function ActivityMap({ ctx, writing }: { ctx: ClientContext; writing: ShelfWriting }): React.ReactElement {
  const t = useTranslate(ctx)
  const locale = useLocaleId(ctx)
  const mapRef = React.useRef<HTMLDivElement | null>(null)
  const [cell, setCell] = React.useState(12)
  const [weeks, setWeeks] = React.useState(53)
  /** Immediate dark hover card shared with the streak dots. */
  const dayTip = useDayHoverTip(t, locale)

  React.useLayoutEffect(() => {
    const element = mapRef.current
    if (element === null) return
    const measure = (): void => {
      const width = element.clientWidth
      if (width <= 0) return
      const gap = 3
      const available = Math.max(120, width - 17)
      let nextWeeks = 53
      let size = (available - gap * 52) / 53
      if (size < 7) {
        for (const candidate of [39, 26, 13]) {
          const next = (available - gap * (candidate - 1)) / candidate
          nextWeeks = candidate
          size = next
          if (next >= 7) break
        }
      }
      // Half-pixel steps keep the columns even; 3 px is the floor on a very narrow pane.
      setCell(Math.max(3, Math.min(15, Math.floor(size * 2) / 2)))
      setWeeks(nextWeeks)
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const total = writing.year.days.length
  const count = Math.min(total, weeks * 7)
  const start = total - count
  const days = writing.year.days.slice(start)
  const words = writing.year.words.slice(start)
  const todayIso = localIsoDay(new Date())
  const pitch = cell + 3
  // Rows are Monday-first, so the marked rows are Mon / Wed / Fri / Sun.
  const wd = cell >= 9 ? (locale === 'en' ? ['M', '', 'W', '', 'F', '', 'S'] : ['一', '', '三', '', '五', '', '日']) : null

  // Month labels above the columns: first column of each month, thinned so they never collide.
  const groups: Array<{ month: number; start: number; end: number }> = []
  for (let col = 0; col < count / 7; col += 1) {
    const iso = days[col * 7]
    if (iso === undefined) continue
    const month = new Date(`${iso}T00:00:00`).getMonth()
    if (Number.isNaN(month)) continue
    const last = groups[groups.length - 1]
    if (last && last.month === month) last.end = col
    else groups.push({ month, start: col, end: col })
  }
  const minSpan = pitch < 8 ? 4 : 3
  const labels: Array<{ month: number; left: number; col: number }> = []
  for (let i = 0; i < groups.length; i += 1) {
    const group = groups[i]
    const isLast = i === groups.length - 1
    if (group.end - group.start < 2 && !isLast) continue
    if (labels.length === 0 && group.end - group.start < 4) continue
    if (labels.length > 0 && group.start - labels[labels.length - 1].col < minSpan) continue
    const left = Math.round(pitch * group.start)
    if (left > (count / 7) * pitch - 24) continue
    labels.push({ month: group.month, left, col: group.start })
  }
  const avgPerWritingDay = writing.writtenDays > 0 ? Math.round(writing.yearWords / writing.writtenDays) : 0
  const empty = writing.since === null

  return (
    <section className="motai-activity" aria-label={t('shelfActivityTitle')}>
      <div className="motai-act-head">
        <h2>{t('shelfActivityTitle')}</h2>
        <span className="motai-act-hint">{t('shelfActivityHint')}</span>
        <span className="motai-act-key" aria-hidden="true">
          {t('shelfHeatLess')}
          {HEAT_TONES.map((tone, index) => (
            <i key={index} style={{ background: tone }} />
          ))}
          {t('shelfHeatMore')}
        </span>
      </div>
      <div className="motai-act-body">
        <div className="motai-act-map" ref={mapRef}>
          <div className="motai-act-months" aria-hidden="true" style={{ marginLeft: wd ? 17 : 0 }}>
            {labels.map((label) => (
              <span key={`${label.month}-${label.col}`} style={{ left: label.left }}>
                {locale === 'en' ? MONTH_ABBR[label.month] : `${label.month + 1} 月`}
              </span>
            ))}
          </div>
          <div className="motai-act-grid">
            {wd === null ? null : (
              <div
                className="motai-act-wd"
                aria-hidden="true"
                style={{ gridTemplateRows: `repeat(7, ${cell}px)` }}
              >
                {wd.map((name, index) => (
                  <span key={index}>{name}</span>
                ))}
              </div>
            )}
            <div
              className="motai-act-cells"
              role="img"
              aria-label={`${t('shelfActivityTitle')} · ${writing.writtenDays} ${t('shelfActDays')}`}
              style={{ gridTemplateRows: `repeat(7, ${cell}px)`, gridAutoColumns: `${cell}px` }}
              {...dayTip.handlers}
            >
              {days.map((iso, index) => {
                const n = words[index] ?? 0
                const future = iso > todayIso
                // A day before the ledger starts did not record zero — it has no
                // record at all. Say that, instead of reporting "didn't write".
                const known = writing.since !== null && iso >= writing.since
                return (
                  <i
                    key={iso}
                    data-day={future ? undefined : iso}
                    data-words={future ? undefined : String(n)}
                    data-known={known ? '1' : '0'}
                    style={{ background: future ? 'transparent' : HEAT_TONES[heatLevel(n)] }}
                  />
                )
              })}
            </div>
          </div>
        </div>
        <div className="motai-act-stats">
          <div>
            <b>{groupDigits(writing.writtenDays)}</b>
            <span>{t('shelfActDays')}</span>
          </div>
          <div>
            <b>{compactWords(writing.yearWords, locale)}</b>
            <span>{t('shelfActTotal')}</span>
          </div>
          <div>
            <b>{groupDigits(avgPerWritingDay)}</b>
            <span>{t('shelfActAvg')}</span>
          </div>
        </div>
      </div>
      {empty ? <p className="motai-act-empty">{t('shelfActivityEmpty')}</p> : null}
      {dayTip.node}
    </section>
  )
}

function updatedLabel(iso: string, locale: 'zh' | 'en'): string {
  const time = new Date(iso).getTime()
  if (!Number.isFinite(time)) return ''
  const minutes = Math.round((Date.now() - time) / 60000)
  if (minutes < 1) return locale === 'en' ? 'just now' : '刚刚'
  if (minutes < 60) return locale === 'en' ? `${minutes}m ago` : `${minutes} 分钟前`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return locale === 'en' ? `${hours}h ago` : `${hours} 小时前`
  const days = Math.round(hours / 24)
  return locale === 'en' ? `${days}d ago` : `${days} 天前`
}

export function Shelf({
  ctx,
  state,
  onOpen,
  onOpenChapter,
  onGuide,
  onGuideError,
  onRefresh,
  onError,
}: ShelfProps) {
  const t = useTranslate(ctx)
  const locale = useLocaleId(ctx)
  const [query, setQuery] = React.useState('')
  /** `'new'` opens an empty form; a book opens it filled in. */
  const [editor, setEditor] = React.useState<BookListEntry | 'new' | null>(null)
  const [busy, setBusy] = React.useState(false)
  const [menuFor, setMenuFor] = React.useState<string | null>(null)
  const [confirmFor, setConfirmFor] = React.useState<string | null>(null)
  const [importOpen, setImportOpen] = React.useState(false)

  /**
   * The grid is laid out from the pane width, so it must not be painted until that
   * width stops moving.
   *
   * Entering 墨台 mounts the panel before the host has finished sizing it: the first
   * frames can be a narrow column, and `1fr` then gives the one book it fits the
   * whole width — the writer sees the shelf grow and then shrink back. Waiting two
   * frames of unchanged width costs nothing when the pane is already stable, and
   * when it is not, the grid simply appears at its final size. Height is kept
   * (`visibility`, not `display`), so nothing jumps when it does appear.
   */
  const shell = React.useRef<HTMLDivElement | null>(null)
  const [settled, setSettled] = React.useState(false)
  React.useLayoutEffect(() => {
    if (settled) return
    const element = shell.current
    if (element === null) return
    let frame = 0
    let previous = -1
    let stable = 0
    const tick = (): void => {
      const width = element.clientWidth
      stable = width > 0 && width === previous ? stable + 1 : 0
      previous = width
      if (stable >= 2) {
        setSettled(true)
        return
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    // 一口气收窄又放开（宿主把面板从侧栏展开到整页）会连着变很多帧：那就别再等了，
    // 让书跟着面板一起动——一直空着比一起变宽变窄更像坏了。
    const limit = window.setTimeout(() => setSettled(true), 140)
    return () => {
      cancelAnimationFrame(frame)
      window.clearTimeout(limit)
    }
  }, [settled])

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      setMenuFor(null)
      setConfirmFor(null)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  // A mis-click used to leave this menu stuck open until Escape. Click-away now
  // closes it, and so does clicking the card underneath.
  useDismissOnOutside(
    menuFor !== null,
    () => {
      setMenuFor(null)
      setConfirmFor(null)
    },
    '.motai-menu, .motai-more',
  )

  const books: BookListEntry[] = state?.books ?? []
  const broken: BrokenBook[] = state?.broken ?? []
  const [repairing, setRepairing] = React.useState<string | null>(null)
  const visible = books.filter((book) => {
    const needle = query.trim().toLowerCase()
    if (needle.length === 0) return true
    return `${book.title} ${book.author}`.toLowerCase().includes(needle)
  })
  const totalWords = books.reduce((sum, book) => sum + book.words, 0)
  const recent: RecentChapter[] = state?.recent ?? []
  const latest = recent[0]
  const latestBook = latest ? books.find((book) => book.id === latest.bookId) : undefined
  const weekday = (day: string): string => {
    const names = locale === 'en' ? ['S', 'M', 'T', 'W', 'T', 'F', 'S'] : ['日', '一', '二', '三', '四', '五', '六']
    return names[new Date(`${day}T00:00:00`).getDay()] ?? ''
  }
  /** Shared cards: day facts on calendar cells, light label+hint elsewhere. */
  const streakTip = useDayHoverTip(t, locale)
  const tip = useHoverTip()

  // —— 写作卡片的数据：全部来自 Host 从每日字数账本推导的 state.writing ——
  const writing = state?.writing
  const triage = state?.triage
  const settings = state?.settings
  const show = (id: ShelfModuleId): boolean => settings?.shelfModules[id] !== false
  const dailyGoal = settings?.dailyGoal ?? 0
  const weeklyGoal = settings?.weeklyGoal ?? 0
  const showToday = show('today')
  const showStreak = show('streak')
  const showTriage = show('triage')
  const showHero = show('hero')
  const showActivity = show('activity')
  const showRecent = show('recent')
  const showWeek = show('week')
  const showStatus = show('status')
  const showProgress = show('progress')
  /** 「去处理」跳到待定稿最多的那本书；其余有草稿的书在各自书卡角标上标出。 */
  const triageGoBook = triage && triage.drafts > 0 ? triage.books[0] : undefined
  const openTriage = (): void => {
    if (triageGoBook !== undefined) onOpen(triageGoBook.bookId)
  }
  const weekWordCounts = writing?.week.words ?? []
  const weekDayKeys = writing?.week.days ?? []
  const weekWordSum = weekWordCounts.reduce((sum, count) => sum + count, 0)
  const weekWordPeak = Math.max(1, ...weekWordCounts)
  const weekGoalPct = weeklyGoal > 0 && writing ? Math.min(100, Math.round((writing.weekWords / weeklyGoal) * 100)) : 0
  const weekSince = writing?.since ?? null

  const reasonLabel = (reason: BrokenBook['reason']): string =>
    reason === 'missing-meta'
      ? t('shelfBrokenMissing')
      : reason === 'invalid-meta'
        ? t('shelfBrokenInvalid')
        : reason === 'duplicate-id'
          ? t('shelfBrokenDuplicate')
          : t('shelfBrokenMismatch')

  /**
   * Adopt a directory back onto the shelf.
   *
   * The server rewrites `book.json` to match the folder name and keeps every chapter
   * where it is; the shelf only has to refresh and the row disappears.
   */
  const repair = async (item: BrokenBook): Promise<void> => {
    setRepairing(item.dir)
    try {
      await api.adoptBook(item.dir)
      await onRefresh()
    } catch (cause) {
      onError(messageOf(cause))
    } finally {
      setRepairing(null)
    }
  }

  const remove = async (book: BookListEntry): Promise<void> => {
    setMenuFor(null)
    setBusy(true)
    try {
      await api.deleteBook(book.id)
      setConfirmFor(null)
      await onRefresh()
    } catch (cause) {
      onError(messageOf(cause))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="motai-page" ref={shell} style={page}>
      <style>{SHELF_CSS}</style>
      <div style={header}>
        <h1 className="motai-title" style={pageTitle}>
          {t('shelfTitle')}
        </h1>
        <span style={chip}>
          {books.length} {t('bookCount')} · {formatCount(totalWords)} {t('wordsUnit')}
        </span>
        <span style={spacer} />
        {books.length > 0 ? (
          <input
            style={{ ...input, width: 200 }}
            value={query}
            placeholder={t('shelfSearch')}
            onChange={(event) => setQuery(event.target.value)}
          />
        ) : null}
        {/* On an empty shelf the first-run card owns these two actions; showing
            the same pair twice in one screen just invites a double take. */}
        {books.length > 0 ? (
          <>
            <button style={button} onClick={() => setImportOpen(true)}>
              ↥ {t('importBook')}
            </button>
            <button style={primary} onClick={() => setEditor('new')}>
              ＋ {t('newBook')}
            </button>
          </>
        ) : null}
      </div>

      {broken.length > 0 ? (
        <section style={brokenBox} aria-label={t('shelfBrokenTitle')}>
          <div style={{ ...hint, color: 'var(--mt-warn)' }}>
            {t('shelfBrokenTitle')} · {broken.length}
          </div>
          <div style={hint}>{t('shelfBrokenHint')}</div>
          {broken.map((item) => (
            <div key={item.dir} className="motai-broken-row" style={brokenRow}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0, flex: '1 1 auto' }}>
                <span style={{ color: 'var(--mt-text)', fontSize: uiFont(13.5), overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {item.title?.trim() || item.dir}
                </span>
                <span style={hint}>
                  {item.dir} · {reasonLabel(item.reason)} · {item.chapterCount} {t('chaptersUnit')}
                </span>
              </div>
              <button
                style={button}
                disabled={repairing !== null}
                onClick={() => void repair(item)}
              >
                {repairing === item.dir ? t('shelfBrokenBusy') : t('shelfBrokenRepair')}
              </button>
            </div>
          ))}
        </section>
      ) : null}

      {/* New: today's writing pulse, derived from the daily word ledger. */}
      {books.length > 0 && writing && (showToday || showStreak || showTriage) ? (
        <div className="motai-stats">
          {showToday ? (
            dailyGoal > 0 ? (
              <div className="motai-stat">
                <span className="motai-stat-eyebrow">
                  {t('shelfTodayWords')}
                  <span
                    {...tip.tip({
                      label: `${t('shelfDailyGoal')} ${groupDigits(dailyGoal)} ${t('wordsUnit')}`,
                      hint: t('shelfGoalHint'),
                    })}
                  >{`· ${t('shelfDailyGoal')} ${groupDigits(dailyGoal)} ${t('wordsUnit')}`}</span>
                </span>
                <div className="motai-stat-big">
                  {groupDigits(writing.today)}
                  <small>{t('wordsUnit')}</small>
                </div>
                <div
                  className="motai-stat-bar"
                  {...tip.tip({
                    label: `${groupDigits(writing.today)} ÷ ${groupDigits(dailyGoal)} = ${Math.round((writing.today / dailyGoal) * 100)}%`,
                  })}
                >
                  <i style={{ width: `${Math.min(100, Math.round((writing.today / dailyGoal) * 100))}%` }} />
                </div>
                <div className="motai-stat-sub">
                  {writing.today < dailyGoal
                    ? t('shelfGoalLeft').replace('{n}', groupDigits(dailyGoal - writing.today))
                    : t('shelfGoalMet')}
                  {' · '}
                  {t('shelfYesterday').replace('{n}', groupDigits(writing.yesterday))}
                </div>
                <div className="motai-stat-foot">
                  {t('shelfThisWeek').replace('{n}', groupDigits(writing.weekWords))}
                  {' · '}
                  {t('shelfDailyAvg').replace(
                    '{n}',
                    groupDigits(Math.round(writing.weekWords / Math.max(1, writing.weekDays))),
                  )}
                </div>
              </div>
            ) : (
              /* No goal: no target, bar, "to go" or weekly roll-up — just what happened. */
              <div className="motai-stat motai-stat-fact">
                <p className="motai-today-fact">
                  {t('shelfTodayFact').replace('{n}', groupDigits(writing.today))}
                  {' · '}
                  {t('shelfYesterday').replace('{n}', groupDigits(writing.yesterday))}
                </p>
              </div>
            )
          ) : null}
          {showStreak ? (
            <div className="motai-stat">
              <span className="motai-stat-eyebrow">{t('shelfStreakTitle')}</span>
              <div className="motai-stat-big">
                {groupDigits(writing.streak)}
                <small>{t('shelfStreakUnit')}</small>
              </div>
              <div className="motai-streak" {...streakTip.handlers}>
                {writing.week.days.map((day, index) => {
                  const count = writing.week.words[index] ?? 0
                  const isToday = index === writing.week.days.length - 1
                  const date = new Date(`${day}T00:00:00`)
                  const known = writing.since !== null && day >= writing.since
                  return (
                    <span
                      key={day}
                      className={`motai-streak-day${count > 0 ? ' on' : ''}${isToday ? ' now' : ''}`}
                      data-day={day}
                      data-words={String(count)}
                      data-known={known ? '1' : '0'}
                    >
                      <i />
                      <b>{date.getDate()}</b>
                      <em>{isToday ? t('shelfTodayMark') : weekday(day)}</em>
                    </span>
                  )
                })}
              </div>
              <div className="motai-stat-foot">
                {t('shelfStreakLongest').replace('{n}', groupDigits(writing.longest))}
                {' · '}
                {t('shelfStreakWeek').replace('{n}', groupDigits(writing.week.words.filter((n) => n > 0).length))}
              </div>
            </div>
          ) : null}
          {showTriage ? (
            <div className="motai-stat">
              <span className="motai-stat-eyebrow">{t('shelfTriageTitle')}</span>
              <div className="motai-stat-big">
                {groupDigits(triage?.drafts ?? 0)}
                <small>{t('shelfTriageUnit')}</small>
              </div>
              <div className="motai-stat-sub">
                {!triage || triage.drafts === 0
                  ? t('shelfTriageNone')
                  : `${t('shelfTriageBook')
                      .replace('{title}', triage.books[0]?.title ?? '')
                      .replace('{n}', groupDigits(triage.books[0]?.drafts ?? 0))}${
                      triage.books.length > 1
                        ? ` ${t('shelfTriageMore').replace('{n}', groupDigits(triage.books.length - 1))}`
                        : ''
                    }`}
              </div>
              {triageGoBook !== undefined ? (
                <button
                  type="button"
                  className="motai-triage-go"
                  style={triageGoStyle}
                  onClick={openTriage}
                >
                  {t('shelfTriageGo')} →
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {books.length === 0 ? (
        <div className="motai-onboard" style={onboard}>
          <span style={{ ...heroTag, padding: 0 }}>{t('shelfEmptyTag')}</span>
          <div style={{ fontFamily: 'var(--mt-serif)', fontSize: uiFont(20), lineHeight: 1.5, color: 'var(--mt-text)' }}>
            {t('shelfEmptyTitle')}
          </div>
          <div style={{ ...hint, fontSize: uiFont(13), lineHeight: 1.85 }}>{t('shelfEmptyBody')}</div>
          <div style={{ ...row, gap: 8, marginTop: 2 }}>
            <button style={primary} onClick={() => setEditor('new')}>
              ＋ {t('newBook')}
            </button>
            <button style={button} onClick={() => setImportOpen(true)}>
              ↥ {t('importBook')}
            </button>
          </div>
          <div style={hint}>{t('shelfEmptySteps')}</div>
        </div>
      ) : latest && showHero ? (
        <div style={hero}>
          <span style={heroSpine(latest.coverColor)} />
          <div style={{ flex: '1 1 auto', minWidth: 0 }}>
            <div style={heroTag}>{t('shelfContinueTag')}</div>
            <div style={heroBook}>{latest.bookTitle}</div>
            <div style={heroChapter}>
              {latest.volumeTitle ? `${latest.volumeTitle} · ` : ''}
              {latest.chapterNumber > 0
                ? `${locale === 'en' ? 'Chapter' : '第'} ${latest.chapterNumber}${
                    locale === 'en' ? '' : ' 章'
                  } · `
                : ''}
              {latest.chapterTitle}
            </div>
            {latestBook && latestBook.summary.trim().length > 0 ? (
              <div
                className="motai-hero-quote"
                style={heroQuote}
                {...tip.tip({ label: latestBook.title, hint: latestBook.summary.trim() })}
              >
                “{latestBook.summary.trim()}”
              </div>
            ) : null}
            <div style={heroMeta}>
              {formatCount(latest.words)} {t('wordsUnit')} · {updatedLabel(latest.at, locale)} ·{' '}
              {t('shelfContinueHint')}
            </div>
          </div>
          <button
            style={primary}
            onClick={() => onOpenChapter(latest.bookId, latest.chapterId)}
          >
            {t('shelfOpenChapter')} →
          </button>
        </div>
      ) : null}

      <div
        style={{ ...grid, visibility: settled ? undefined : 'hidden' }}
        hidden={books.length === 0}
      >
        {visible.map((book) => {
          const progress = chapterProgress(book, t)
          const drafts = triage?.books.find((item) => item.bookId === book.id)?.drafts ?? 0
          const draftsLabel = t('shelfDraftsBadge').replace('{n}', groupDigits(drafts))
          return (
          <div
            key={book.id}
            className="motai-book"
            style={card}
            role="button"
            tabIndex={0}
            onClick={() => onOpen(book.id)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') onOpen(book.id)
            }}
          >
            <div style={cover(book.coverColor)}>
              <img
                src={book.coverUrl ?? defaultCover(book.title, book.author).url}
                alt=""
                style={coverArt}
              />
              {showStatus ? (
                <span className="motai-book-badge">{serialLabel(book.serialStatus, t)}</span>
              ) : null}
            </div>
            <h3 style={cardTitle}>{book.title}</h3>
            {book.tags.length > 0 ? (
              <div style={tagRow}>
                {book.tags.slice(0, 3).map((tag) => (
                  <span key={tag} style={cardTag}>
                    {tag}
                  </span>
                ))}
                {book.tags.length > 3 ? <span style={cardTag}>+{book.tags.length - 3}</span> : null}
              </div>
            ) : null}
            <div style={cardFoot}>
              <span style={cardMeta}>
                {[
                  book.author.trim(),
                  `${book.chapterCount} ${t('chaptersUnit')}`,
                  `${formatCount(book.words)} ${t('wordsUnit')}`,
                  updatedLabel(book.updatedAt, locale),
                ]
                  .filter((part) => part.length > 0)
                  .join(' · ')}
              </span>
              <button
                className="motai-openlink"
                style={openLink}
                onClick={(event) => {
                  event.stopPropagation()
                  onOpen(book.id)
                }}
              >
                {t('openBook')} →
              </button>
            </div>

            {showProgress ? (
              <div
                className="motai-book-progress"
                {...(progress.pct === null
                  ? tip.tip({ label: progress.label, hint: t('shelfProgressNoPlanHint') })
                  : {})}
              >
                {progress.pct !== null ? (
                  <div className="track">
                    <i style={{ width: `${progress.pct}%` }} />
                  </div>
                ) : null}
                <span className="label">{progress.label}</span>
              </div>
            ) : null}

            <div className="motai-book-actions">
              <button
                className="motai-more"
                style={{
                  ...button,
                  background: 'rgba(255,255,255,0.16)',
                  borderColor: 'transparent',
                  color: '#fff',
                }}
                onClick={(event) => {
                  event.stopPropagation()
                  const next = menuFor === book.id ? null : book.id
                  setMenuFor(next)
                  if (next === null) setConfirmFor(null)
                }}
                aria-label={t('more')}
                aria-expanded={menuFor === book.id}
              >
                ⋯
              </button>
              {showTriage && drafts > 0 ? (
                <span
                  className="motai-book-drafts"
                  {...tip.tip({ label: draftsLabel, hint: t('shelfDraftsBadgeHint') })}
                >
                  {draftsLabel}
                </span>
              ) : null}
            </div>
            {menuFor === book.id ? (
              <div
                className="motai-menu"
                style={menuPos}
                onClick={(event) => event.stopPropagation()}
              >
                <button
                  style={menuItem}
                  onClick={() => {
                    setMenuFor(null)
                    setEditor(book)
                  }}
                >
                  {t('editBook')}
                </button>
                {confirmFor === book.id ? (
                  <button
                    style={menuItemDanger}
                    disabled={busy}
                    onClick={() => void remove(book)}
                  >
                    {t('deleteBookConfirm')}
                  </button>
                ) : (
                  <button
                    style={menuItemDanger}
                    onClick={() => setConfirmFor(book.id)}
                  >
                    {t('deleteBook')}
                  </button>
                )}
              </div>
            ) : null}
          </div>
          )
        })}

        {books.length > 0 ? (
          <button style={newTile} onClick={() => setEditor('new')}>
            ＋ {t('newBook')}
          </button>
        ) : null}
      </div>

      {books.length > 0 && writing && showActivity ? <ActivityMap ctx={ctx} writing={writing} /> : null}

      {books.length > 0 && (showRecent || showWeek) ? (
        <div style={{ ...lower, ...(showRecent && showWeek ? {} : { gridTemplateColumns: 'minmax(0, 1fr)' }) }}>
          {showRecent ? (
          <div style={panel}>
            <div style={panelHead}>
              {t('shelfRecent')}
              <span style={spacer} />
              <span style={panelHint}>{t('shelfRecentAll')}</span>
            </div>
            {recent.length === 0 ? (
              <div style={{ ...hint, padding: '14px' }}>{t('shelfRecentEmpty')}</div>
            ) : (
              recent.slice(0, 7).map((item) => (
                <button
                  key={`${item.bookId}/${item.chapterId}`}
                  className="motai-recent-row"
                  style={recentRow}
                  onClick={() => onOpenChapter(item.bookId, item.chapterId)}
                  {...tip.tip({ label: `${item.bookTitle} · ${item.chapterTitle}` })}
                >
                  <span style={dot(item.coverColor)} />
                  <span
                    style={{
                      width: 92,
                      flex: '0 0 auto',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      color: 'var(--mt-text-3)',
                      fontFamily: 'var(--mt-serif)',
                    }}
                  >
                    {item.bookTitle}
                  </span>
                  <span
                    style={{
                      flex: '1 1 auto',
                      minWidth: 0,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    <em
                      style={{
                        fontStyle: 'normal',
                        fontFamily: 'var(--mt-mono)',
                        fontSize: uiFont(10.5),
                        color: 'var(--mt-text-3)',
                        marginRight: 7,
                      }}
                    >
                      {String(item.chapterNumber).padStart(3, '0')}
                    </em>
                    {item.chapterTitle}
                  </span>
                  <span style={{ fontFamily: 'var(--mt-mono)', fontSize: uiFont(10.5), color: 'var(--mt-text-3)' }}>
                    {formatCount(item.words)}
                  </span>
                  <span
                    style={{
                      width: 62,
                      flex: '0 0 auto',
                      textAlign: 'right',
                      fontSize: uiFont(11),
                      color: 'var(--mt-text-3)',
                    }}
                  >
                    {updatedLabel(item.at, locale)}
                  </span>
                </button>
              ))
            )}
          </div>
          ) : null}

          {showWeek ? (
          <div style={{ ...panel, ...week }}>
            <div
              style={{
                fontFamily: 'var(--mt-serif)',
                fontSize: uiFont(13),
                fontWeight: 600,
                color: 'var(--mt-text)',
              }}
            >
              {t('shelfWeek')}
              <span style={{ ...panelHint, marginLeft: 7 }}>{t('shelfWeekByWords')}</span>
            </div>
            <div style={weekBig}>
              {groupDigits(weekWordSum)}
              <span style={weekBigUnit}>{t('wordsUnit')}</span>
            </div>
            {weekWordSum === 0 ? (
              <div style={{ ...hint, padding: '4px 0 10px' }}>{t('shelfWeekEmptyWords')}</div>
            ) : (
              <div>
                <div className="motai-week-bars" style={bars} {...streakTip.handlers}>
                  {weekWordCounts.map((count, index) => (
                    <span
                      key={weekDayKeys[index] ?? index}
                      data-day={weekDayKeys[index]}
                      data-words={String(count)}
                      data-known={
                        weekSince !== null && (weekDayKeys[index] ?? '') >= weekSince ? '1' : '0'
                      }
                      style={{
                        flex: '1 1 auto',
                        height: `${Math.max(6, Math.round((count / weekWordPeak) * 100))}%`,
                        borderRadius: '3px 3px 1px 1px',
                        background:
                          index === weekWordCounts.length - 1
                            ? 'var(--mt-accent)'
                            : count > 0
                              ? 'var(--mt-line-2)'
                              : 'var(--mt-line)',
                      }}
                    />
                  ))}
                </div>
                <div style={{ ...barLabelRow, marginTop: 6 }}>
                  {weekDayKeys.map((day) => (
                    <span key={day} style={barLabel}>
                      {weekday(day)}
                    </span>
                  ))}
                </div>
              </div>
            )}
            {weeklyGoal > 0 && writing ? (
              <div
                className="motai-week-goal"
                {...tip.tip({
                  label: `${groupDigits(writing.weekWords)} ÷ ${groupDigits(weeklyGoal)} = ${weekGoalPct}%`,
                })}
              >
                <div className="line">
                  <span>
                    {t('shelfWeekGoal')
                      .replace('{n}', groupDigits(writing.weekWords))
                      .replace('{total}', groupDigits(weeklyGoal))}
                  </span>
                  <span>{t('shelfWeekGoalPct').replace('{n}', String(weekGoalPct))}</span>
                </div>
                <div className="track">
                  <i style={{ width: `${weekGoalPct}%` }} />
                </div>
              </div>
            ) : (
              <div style={weekFoot}>{t('shelfWeekHintWords')}</div>
            )}
          </div>
          ) : null}
        </div>
      ) : null}

      {editor ? (
        <BookEditor
          key={editor === 'new' ? 'new' : editor.id}
          ctx={ctx}
          book={editor === 'new' ? null : editor}
          onClose={() => setEditor(null)}
          onSaved={(bookId, created, guide, failure) => {
            setEditor(null)
            void onRefresh().then(() => {
              if (!created) return
              if (failure !== undefined) {
                if (onGuideError !== undefined) onGuideError(bookId, failure)
                else {
                  onOpen(bookId)
                  onError(failure)
                }
                return
              }
              if (guide !== undefined && onGuide !== undefined) onGuide(bookId, guide)
              else onOpen(bookId)
            })
          }}
          onError={onError}
        />
      ) : null}

      {importOpen ? (
        <ImportDialog
          ctx={ctx}
          onClose={() => setImportOpen(false)}
          onError={onError}
          onDone={(bookId) => {
            setImportOpen(false)
            void onRefresh().then(() => onOpen(bookId))
          }}
        />
      ) : null}
      {streakTip.node}
      {tip.node}
    </div>
  )
}
