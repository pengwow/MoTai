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
  gap: 14,
  padding: '22px 26px 36px',
  maxWidth: 1060,
}

const header: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  flexWrap: 'wrap',
}
const h1: React.CSSProperties = { margin: 0, fontSize: 20, fontWeight: 600, letterSpacing: 0.2 }
const chip: React.CSSProperties = {
  fontSize: 11.5,
  color: 'var(--dsw-alias-label-tertiary)',
  border: '1px solid var(--dsw-alias-border-l1)',
  borderRadius: 999,
  padding: '2px 9px',
}
const spacer: React.CSSProperties = { flex: '1 1 auto' }
const input: React.CSSProperties = {
  height: 30,
  padding: '0 10px',
  fontSize: 12.5,
  borderRadius: 9,
  border: '1px solid var(--dsw-alias-border-l2)',
  background: 'var(--dsw-alias-bg-base)',
  color: 'var(--dsw-alias-label-primary)',
  font: 'inherit',
}
const grid: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
  gap: 14,
}
const card: React.CSSProperties = {
  position: 'relative',
  display: 'flex',
  flexDirection: 'column',
  gap: 9,
  padding: 14,
  borderRadius: 12,
  border: '1px solid var(--dsw-alias-border-l1)',
  background: 'var(--dsw-alias-bg-layer-1)',
  cursor: 'pointer',
  textAlign: 'left',
}
const cover = (color: string): React.CSSProperties => ({
  height: 72,
  borderRadius: 9,
  background: `linear-gradient(135deg, ${color}, ${color}bb 60%, ${color}77)`,
  display: 'flex',
  alignItems: 'flex-end',
  padding: 9,
  color: '#fff',
  fontSize: 11.5,
  letterSpacing: 0.6,
  opacity: 0.94,
  overflow: 'hidden',
})
const cardTitle: React.CSSProperties = {
  margin: 0,
  fontSize: 14.5,
  fontWeight: 600,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
}
const meta: React.CSSProperties = {
  fontSize: 11.5,
  color: 'var(--dsw-alias-label-tertiary)',
  display: 'flex',
  gap: 10,
}
const row: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, marginTop: 2 }
const button: React.CSSProperties = {
  height: 28,
  padding: '0 11px',
  fontSize: 12.5,
  borderRadius: 8,
  border: '1px solid var(--dsw-alias-border-l2)',
  background: 'transparent',
  color: 'var(--dsw-alias-label-primary)',
  font: 'inherit',
  cursor: 'pointer',
}
const primary: React.CSSProperties = {
  ...button,
  background: 'var(--dsw-alias-button-primary-fill)',
  color: 'var(--dsw-alias-label-on-color)',
  borderColor: 'transparent',
}
const menu: React.CSSProperties = {
  position: 'absolute',
  top: 10,
  right: 10,
  zIndex: 3,
  display: 'flex',
  flexDirection: 'column',
  gap: 2,
  padding: 4,
  borderRadius: 9,
  border: '1px solid var(--dsw-alias-border-l2)',
  background: 'var(--dsw-alias-bg-base)',
  boxShadow: '0 8px 20px rgba(0,0,0,0.12)',
}
const createCard: React.CSSProperties = {
  ...card,
  cursor: 'default',
  borderStyle: 'dashed',
  gap: 8,
}
const hint: React.CSSProperties = {
  fontSize: 12,
  color: 'var(--dsw-alias-label-tertiary)',
  lineHeight: 1.7,
}

const SHELF_CSS = `
.motai-book .motai-more { opacity: 0; transition: opacity .12s ease; }
.motai-book:hover .motai-more, .motai-book .motai-more:focus-visible { opacity: 1; }
.motai-book:hover { border-color: var(--dsw-alias-border-l2); }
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
    <div style={page}>
      <style>{SHELF_CSS}</style>
      <div style={header}>
        <h1 style={h1}>{t('shelfTitle')}</h1>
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
            <div style={cover(book.coverColor)}>{book.title}</div>
            <h3 style={cardTitle}>{book.title}</h3>
            <div style={meta}>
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
                style={primary}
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
              style={{ ...button, position: 'absolute', top: 8, right: 8 }}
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
