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
  BrokenBook,
  GuideStartResult,
  MotaiState,
  RecentChapter,
} from '../../core/types'
import { formatCount } from '../../core/words'
import { api, messageOf } from '../api'
import { useLocaleId, useTranslate, type ClientContext } from '../ctx'
import { defaultCover } from '../cover'
import { useDismissOnOutside } from '../dismiss'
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
`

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
  const days = state?.activity.days ?? []
  const counts = state?.activity.counts ?? []
  const weekTotal = counts.reduce((sum, count) => sum + count, 0)
  const peak = Math.max(1, ...counts)
  const weekday = (day: string): string => {
    const names = locale === 'en' ? ['S', 'M', 'T', 'W', 'T', 'F', 'S'] : ['日', '一', '二', '三', '四', '五', '六']
    return names[new Date(`${day}T00:00:00`).getDay()] ?? ''
  }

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
      ) : latest ? (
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
              <div style={heroQuote} title={latestBook.summary}>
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
        {visible.map((book) => (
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

            <button
              className="motai-more"
              style={{
                ...button,
                position: 'absolute',
                top: 8,
                right: 8,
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
        ))}

        {books.length > 0 ? (
          <button style={newTile} onClick={() => setEditor('new')}>
            ＋ {t('newBook')}
          </button>
        ) : null}
      </div>

      {books.length > 0 ? (
        <div style={lower}>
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
                  title={`${item.bookTitle} · ${item.chapterTitle}`}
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
            </div>
            <div style={weekBig}>
              {weekTotal}
              <span style={weekBigUnit}>{t('shelfWeekUnit')}</span>
            </div>
            <div>
              <div style={bars}>
                {counts.map((count, index) => (
                  <span
                    key={days[index] ?? index}
                    style={{
                      flex: '1 1 auto',
                      height: `${Math.max(6, Math.round((count / peak) * 100))}%`,
                      borderRadius: '3px 3px 1px 1px',
                      background:
                        index === counts.length - 1
                          ? 'var(--mt-accent)'
                          : count > 0
                            ? 'var(--mt-line-2)'
                            : 'var(--mt-line)',
                    }}
                  />
                ))}
              </div>
              <div style={{ ...barLabelRow, marginTop: 6 }}>
                {days.map((day) => (
                  <span key={day} style={barLabel}>
                    {weekday(day)}
                  </span>
                ))}
              </div>
            </div>
            <div style={weekFoot}>{t('shelfWeekHint')}</div>
          </div>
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
    </div>
  )
}
