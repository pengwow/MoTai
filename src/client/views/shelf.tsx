/** Bookshelf: list, create, open and delete books. */
import * as React from 'react'
import type { MotaiState } from '../../core/types'
import { api, messageOf } from '../api'
import { useLocaleId, useTranslate, type ClientContext } from '../ctx'

const page: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 18,
  padding: '28px 32px 40px',
  maxWidth: 1000,
}

const header: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 12,
}

const h1: React.CSSProperties = { margin: 0, fontSize: 20, fontWeight: 600 }
const hint: React.CSSProperties = {
  margin: 0,
  fontSize: 12,
  lineHeight: 1.7,
  color: 'var(--dsw-alias-label-tertiary)',
}

const grid: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
  gap: 14,
}

const card: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
  padding: 14,
  borderRadius: 12,
  border: '1px solid var(--dsw-alias-border-l1)',
  background: 'var(--dsw-alias-bg-layer-1)',
}

const cover = (color: string): React.CSSProperties => ({
  height: 6,
  borderRadius: 999,
  background: color,
  marginBottom: 4,
})

const cardTitle: React.CSSProperties = {
  margin: 0,
  fontSize: 15,
  fontWeight: 600,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
}
const cardMeta: React.CSSProperties = {
  fontSize: 12,
  color: 'var(--dsw-alias-label-tertiary)',
  display: 'flex',
  gap: 10,
}
const actions: React.CSSProperties = { display: 'flex', gap: 8, marginTop: 4 }

const button: React.CSSProperties = {
  padding: '5px 12px',
  borderRadius: 8,
  border: '1px solid var(--dsw-alias-border-l2)',
  background: 'var(--dsw-alias-button-primary-fill)',
  color: 'var(--dsw-alias-label-on-color)',
  fontSize: 13,
  cursor: 'pointer',
}
const quiet: React.CSSProperties = {
  ...button,
  background: 'transparent',
  color: 'var(--dsw-alias-label-primary)',
}
const danger: React.CSSProperties = {
  ...quiet,
  color: 'var(--dsw-alias-state-error)',
  borderColor: 'var(--dsw-alias-state-error)',
}
const disabled = (base: React.CSSProperties): React.CSSProperties => ({
  ...base,
  cursor: 'not-allowed',
  opacity: 0.6,
})

const input: React.CSSProperties = {
  padding: '6px 10px',
  borderRadius: 8,
  border: '1px solid var(--dsw-alias-border-l2)',
  background: 'var(--dsw-alias-bg-base)',
  color: 'var(--dsw-alias-label-primary)',
  fontSize: 13,
  font: 'inherit',
  minWidth: 180,
}
const form: React.CSSProperties = {
  ...card,
  gap: 10,
  maxWidth: 520,
}
const formRow: React.CSSProperties = { display: 'flex', gap: 10, alignItems: 'center' }
const label: React.CSSProperties = {
  fontSize: 12,
  color: 'var(--dsw-alias-label-secondary)',
  width: 44,
  flex: '0 0 auto',
}

export interface ShelfProps {
  ctx: ClientContext
  state: MotaiState | null
  onOpen: (bookId: string) => void
  onRefresh: () => Promise<void>
  onError: (message: string) => void
}

export function Shelf({ ctx, state, onOpen, onRefresh, onError }: ShelfProps) {
  const t = useTranslate(ctx)
  const locale = useLocaleId(ctx)
  const [creating, setCreating] = React.useState(false)
  const [title, setTitle] = React.useState('')
  const [author, setAuthor] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [confirmId, setConfirmId] = React.useState<string | null>(null)
  const titleRef = React.useRef<HTMLInputElement | null>(null)

  React.useEffect(() => {
    if (creating) titleRef.current?.focus()
  }, [creating])

  const submit = async (): Promise<void> => {
    const trimmed = title.trim()
    if (!trimmed || busy) return
    setBusy(true)
    try {
      const created = await api.createBook({
        title: trimmed,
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

  const remove = async (bookId: string): Promise<void> => {
    setBusy(true)
    try {
      await api.deleteBook(bookId)
      setConfirmId(null)
      await onRefresh()
    } catch (cause) {
      onError(messageOf(cause))
    } finally {
      setBusy(false)
    }
  }

  const books = state?.books ?? []

  return (
    <div style={page}>
      <header style={header}>
        <div>
          <h1 style={h1}>{t('shelfTitle')}</h1>
        </div>
        <button
          style={creating ? disabled(quiet) : button}
          disabled={creating}
          onClick={() => setCreating(true)}
        >
          {t('newBook')}
        </button>
      </header>

      {creating ? (
        <div style={form}>
          <div style={formRow}>
            <span style={label}>{t('bookTitleLabel')}</span>
            <input
              ref={titleRef}
              style={input}
              value={title}
              placeholder={t('bookTitlePlaceholder')}
              onChange={(event) => setTitle(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void submit()
                if (event.key === 'Escape') setCreating(false)
              }}
            />
          </div>
          <div style={formRow}>
            <span style={label}>{t('authorLabel')}</span>
            <input
              style={input}
              value={author}
              placeholder={t('authorPlaceholder')}
              onChange={(event) => setAuthor(event.target.value)}
            />
          </div>
          <div style={actions}>
            <button
              style={busy || !title.trim() ? disabled(button) : button}
              disabled={busy || !title.trim()}
              onClick={() => void submit()}
            >
              {t('createBook')}
            </button>
            <button style={quiet} onClick={() => setCreating(false)}>
              {t('cancel')}
            </button>
          </div>
        </div>
      ) : null}

      {books.length === 0 ? (
        <div style={form}>
          <p style={{ ...hint, fontSize: 13, color: 'var(--dsw-alias-label-secondary)' }}>
            {t('emptyShelf')}
          </p>
          <p style={hint}>{t('emptyShelfHint')}</p>
        </div>
      ) : (
        <div style={grid}>
          {books.map((book) => (
            <article key={book.id} style={card}>
              <div style={cover(book.coverColor)} />
              <h2 style={cardTitle} title={book.title}>
                {book.title}
              </h2>
              {book.author ? <span style={cardMeta}>{book.author}</span> : null}
              <span style={cardMeta}>
                <span>
                  {book.chapterCount} {t('chaptersUnit')}
                </span>
                <span>
                  {book.words} {t('wordsUnit')}
                </span>
              </span>
              <div style={actions}>
                <button style={button} onClick={() => onOpen(book.id)}>
                  {t('openBook')}
                </button>
                {confirmId === book.id ? (
                  <button
                    style={busy ? disabled(danger) : danger}
                    disabled={busy}
                    onClick={() => void remove(book.id)}
                    title={t('deleteBookConfirm')}
                  >
                    {t('deleteBookConfirm')}
                  </button>
                ) : (
                  <button style={quiet} onClick={() => setConfirmId(book.id)}>
                    {t('deleteBook')}
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  )
}
