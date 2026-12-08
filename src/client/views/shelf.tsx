/**
 * Bookshelf: a grid of book cards (layout proposal v1).
 *
 * A card is the whole click target — opening a book should not require finding a
 * button — and its only visible action is the primary one. Renaming and deleting
 * live behind the card's hover `⋯`, so the grid stays calm.
 */
import * as React from 'react'
import type { BookListEntry, MotaiState } from '../../core/types'
import { formatCount } from '../../core/words'
import { api, messageOf } from '../api'
import { useLocaleId, useTranslate, type ClientContext } from '../ctx'
import { PromptDialog } from '../dialog'
import { button, hint, input, metaText, pageTitle, primary, spacer } from '../styles'
import { ImportDialog } from './import'

export interface ShelfProps {
  ctx: ClientContext
  state: MotaiState | null
  onOpen: (bookId: string) => void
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
  fontSize: 11.5,
  color: 'var(--mt-text-3)',
}
const grid: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))',
  gap: 16,
}
const card: React.CSSProperties = {
  position: 'relative',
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
  overflow: 'hidden',
}
/** Full-bleed cloth cover: the card's own padding is cancelled at the top. */
const cover = (color: string): React.CSSProperties => ({
  height: 100,
  margin: '-12px -12px 0',
  background: `linear-gradient(140deg, ${color}, ${color}cc 70%, ${color}88)`,
  display: 'flex',
  flexDirection: 'column',
  justifyContent: 'flex-end',
  padding: '0 13px 12px',
  color: '#fff',
  overflow: 'hidden',
  boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.16)',
})
const cardTitle: React.CSSProperties = {
  margin: 0,
  fontFamily: 'var(--mt-serif)',
  fontSize: 14.5,
  fontWeight: 600,
  letterSpacing: '0.03em',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
}
const row: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, marginTop: 2 }
const menu: React.CSSProperties = {
  position: 'absolute',
  top: 10,
  right: 10,
  zIndex: 3,
  display: 'flex',
  flexDirection: 'column',
  gap: 2,
  padding: 4,
  borderRadius: 10,
  border: '1px solid var(--mt-line-2)',
  background: 'var(--mt-surface)',
  boxShadow: 'var(--mt-shadow-lift)',
}
const createCard: React.CSSProperties = {
  ...card,
  cursor: 'default',
  borderStyle: 'dashed',
  boxShadow: 'none',
  background: 'transparent',
  gap: 8,
}
/** Trailing dashed tile: gives the grid a visible "add" slot instead of a hole. */
const newTile: React.CSSProperties = {
  ...card,
  alignItems: 'center',
  justifyContent: 'center',
  minHeight: 140,
  borderStyle: 'dashed',
  borderColor: 'var(--mt-line-2)',
  background: 'transparent',
  boxShadow: 'none',
  color: 'var(--mt-text-3)',
  fontSize: 13,
  letterSpacing: '0.06em',
  fontFamily: 'var(--mt-sans)',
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

export function Shelf({ ctx, state, onOpen, onRefresh, onError }: ShelfProps) {
  const t = useTranslate(ctx)
  const locale = useLocaleId(ctx)
  const [query, setQuery] = React.useState('')
  const [creating, setCreating] = React.useState(false)
  const [title, setTitle] = React.useState('')
  const [author, setAuthor] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [menuFor, setMenuFor] = React.useState<string | null>(null)
  const [confirmFor, setConfirmFor] = React.useState<string | null>(null)
  const [importOpen, setImportOpen] = React.useState(false)
  const [renaming, setRenaming] = React.useState<BookListEntry | null>(null)

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      setMenuFor(null)
      setConfirmFor(null)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const books: BookListEntry[] = state?.books ?? []
  const visible = books.filter((book) => {
    const needle = query.trim().toLowerCase()
    if (needle.length === 0) return true
    return `${book.title} ${book.author}`.toLowerCase().includes(needle)
  })
  const totalWords = books.reduce((sum, book) => sum + book.words, 0)

  const create = async (): Promise<void> => {
    if (title.trim().length === 0) return
    setBusy(true)
    try {
      const created = await api.createBook({
        title: title.trim(),
        author: author.trim() || undefined,
        locale,
      })
      setCreating(false)
      setTitle('')
      setAuthor('')
      await onRefresh()
      onOpen(created.book.id)
    } catch (cause) {
      onError(messageOf(cause))
    } finally {
      setBusy(false)
    }
  }

  const rename = async (book: BookListEntry, title: string): Promise<void> => {
    if (title === book.title) return
    try {
      await api.updateBook({ bookId: book.id, title })
      await onRefresh()
    } catch (cause) {
      onError(messageOf(cause))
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
    <div className="motai-page" style={page}>
      <style>{SHELF_CSS}</style>
      <div style={header}>
        <h1 className="motai-title" style={pageTitle}>
          {t('shelfTitle')}
        </h1>
        <span style={chip}>
          {books.length} {t('bookCount')} · {formatCount(totalWords)} {t('wordsUnit')}
        </span>
        <span style={spacer} />
        <input
          style={{ ...input, width: 200 }}
          value={query}
          placeholder={t('shelfSearch')}
          onChange={(event) => setQuery(event.target.value)}
        />
        <button style={button} onClick={() => setImportOpen(true)}>
          ↥ {t('importBook')}
        </button>
        <button style={primary} onClick={() => setCreating(true)}>
          ＋ {t('newBook')}
        </button>
      </div>

      <div style={grid}>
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
              <span
                style={{
                  fontFamily: 'var(--mt-serif)',
                  fontSize: 15.5,
                  fontWeight: 600,
                  letterSpacing: '0.2em',
                }}
              >
                {book.title}
              </span>
            </div>
            <h3 style={cardTitle}>{book.title}</h3>
            <div style={metaText}>
              {book.author.trim().length > 0 ? <span>{book.author}</span> : null}
              <span>
                {book.chapterCount} {t('chaptersUnit')}
              </span>
              <span>
                {formatCount(book.words)} {t('wordsUnit')}
              </span>
              <span>{updatedLabel(book.updatedAt, locale)}</span>
            </div>
            <div style={row}>
              <span style={spacer} />
              <button
                style={{ ...primary, height: 25, padding: '0 9px', fontSize: 12 }}
                onClick={(event) => {
                  event.stopPropagation()
                  onOpen(book.id)
                }}
              >
                {book.chapterCount > 0 ? t('continueWriting') : t('openBook')}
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
                setMenuFor(menuFor === book.id ? null : book.id)
              }}
              aria-label={t('more')}
              aria-expanded={menuFor === book.id}
            >
              ⋯
            </button>
            {menuFor === book.id ? (
              <div style={menu} onClick={(event) => event.stopPropagation()}>
                <button
                  style={button}
                  onClick={() => {
                    setMenuFor(null)
                    setRenaming(book)
                  }}
                >
                  {t('renameBook')}
                </button>
                {confirmFor === book.id ? (
                  <button style={button} disabled={busy} onClick={() => void remove(book)}>
                    {t('deleteBookConfirm')}
                  </button>
                ) : (
                  <button style={button} onClick={() => setConfirmFor(book.id)}>
                    {t('deleteBook')}
                  </button>
                )}
              </div>
            ) : null}
          </div>
        ))}

        {!creating ? (
          <button style={newTile} onClick={() => setCreating(true)}>
            ＋ {t('newBook')}
          </button>
        ) : null}

        {creating ? (
          <div style={createCard} onClick={(event) => event.stopPropagation()}>
            <div style={{ fontSize: 13, fontWeight: 600 }}>{t('newBook')}</div>
            <input
              style={input}
              autoFocus
              value={title}
              placeholder={t('bookTitlePlaceholder')}
              onChange={(event) => setTitle(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void create()
                if (event.key === 'Escape') setCreating(false)
              }}
            />
            <input
              style={input}
              value={author}
              placeholder={t('authorPlaceholder')}
              onChange={(event) => setAuthor(event.target.value)}
            />
            <div style={row}>
              <button
                style={primary}
                disabled={busy || title.trim().length === 0}
                onClick={() => void create()}
              >
                {t('createBook')}
              </button>
              <button style={button} onClick={() => setCreating(false)}>
                {t('cancel')}
              </button>
            </div>
          </div>
        ) : null}
      </div>

      {books.length === 0 && !creating ? (
        <div style={hint}>{t('emptyShelfHint')}</div>
      ) : null}

      {renaming ? (
        <PromptDialog
          title={t('renameBook')}
          label={t('bookTitleLabel')}
          initial={renaming.title}
          confirmLabel={t('save')}
          cancelLabel={t('cancel')}
          onConfirm={(value) => {
            const book = renaming
            setRenaming(null)
            void rename(book, value)
          }}
          onCancel={() => setRenaming(null)}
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
