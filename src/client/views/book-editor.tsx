/**
 * Book editor: one dialog for both "新建书" and "编辑书籍".
 *
 * The old flow could only rename a book, and creating one was a three-input card
 * crammed into the shelf grid — no cover, no blurb, no tags, so the shelf had
 * nothing to render and the books looked alike. This is the same form for both
 * modes: cover, title, author, tags, blurb.
 *
 * Cover: uploaded (downscaled in the browser) or generated as an SVG from the
 * title. Both end up as a data URL in `book.json`, so nothing else has to move.
 */
import * as React from 'react'
import type { BookCover, BookListEntry } from '../../core/types'
import { api, messageOf } from '../api'
import { generatedCover, paletteOf, uploadedCover } from '../cover'
import { useLocaleId, useTranslate, type ClientContext } from '../ctx'
import { useFocusTrap } from '../focus'
import {
  button,
  column,
  dialogCard,
  dialogOverlay,
  dialogTitle,
  hint,
  input,
  label,
  linkButton,
  primary,
  row,
  spacer,
  textarea,
} from '../styles'

export interface BookEditorProps {
  ctx: ClientContext
  /** `null` opens the dialog in create mode. */
  book: BookListEntry | null
  onClose: () => void
  onSaved: (bookId: string, created: boolean) => void
  onError: (message: string) => void
}

const wideCard: React.CSSProperties = {
  ...dialogCard,
  width: 'min(760px, 100%)',
  gap: 16,
}
const body: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: '168px minmax(0, 1fr)',
  gap: 20,
  alignItems: 'start',
}
const coverBox: React.CSSProperties = {
  position: 'relative',
  width: 168,
  height: 224,
  borderRadius: 8,
  overflow: 'hidden',
  border: '1px solid var(--mt-line-2)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  background: 'var(--mt-surface-2)',
}
const coverArt: React.CSSProperties = {
  width: '100%',
  height: '100%',
  objectFit: 'cover',
  display: 'block',
}
const coverEmpty: React.CSSProperties = {
  fontFamily: 'var(--mt-serif)',
  fontSize: 13,
  letterSpacing: '0.16em',
  color: 'var(--mt-text-3)',
  textAlign: 'center',
  padding: '0 12px',
  lineHeight: 1.7,
}
const coverActions: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'stretch',
  gap: 6,
  marginTop: 10,
}
const chip: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 5,
  height: 24,
  padding: '0 4px 0 9px',
  borderRadius: 999,
  border: '1px solid var(--mt-line-2)',
  background: 'var(--mt-surface-2)',
  color: 'var(--mt-text-2)',
  fontSize: 11.5,
  whiteSpace: 'nowrap',
}
const chipRemove: React.CSSProperties = {
  ...button,
  height: 18,
  width: 18,
  minWidth: 18,
  padding: 0,
  borderRadius: 999,
  border: 'none',
  background: 'transparent',
  color: 'var(--mt-text-3)',
  fontSize: 12,
  lineHeight: 1,
}
const field: React.CSSProperties = { ...column, gap: 6 }
const counter = (near: boolean): React.CSSProperties => ({
  fontSize: 10.5,
  color: near ? 'var(--mt-warn)' : 'var(--mt-text-3)',
  fontVariantNumeric: 'tabular-nums',
})

export function BookEditor({ ctx, book, onClose, onSaved, onError }: BookEditorProps) {
  const t = useTranslate(ctx)
  const locale = useLocaleId(ctx)
  const creating = book === null
  const [title, setTitle] = React.useState(book?.title ?? '')
  const [author, setAuthor] = React.useState(book?.author ?? '')
  const [summary, setSummary] = React.useState(book?.summary ?? '')
  const [tags, setTags] = React.useState<string[]>(book?.tags ?? [])
  const [tagDraft, setTagDraft] = React.useState('')
  const [cover, setCover] = React.useState<BookCover | null>(
    book?.coverUrl ? { kind: book.coverUrl.startsWith('data:image/svg') ? 'svg' : 'image', url: book.coverUrl } : null,
  )
  const [variant, setVariant] = React.useState(0)
  const [busy, setBusy] = React.useState(false)
  const [coverBusy, setCoverBusy] = React.useState(false)
  const fileInput = React.useRef<HTMLInputElement | null>(null)
  const trapped = useFocusTrap<HTMLDivElement>(true, onClose)

  /** A generated cover follows the title, unless the writer uploaded their own. */
  const regenerate = (nextTitle: string, nextVariant: number): void => {
    setCover(generatedCover(nextTitle || t('bookFormUntitled'), author, nextVariant))
  }

  const changeTitle = (next: string): void => {
    setTitle(next)
    if (cover?.kind === 'svg') setCover(generatedCover(next || t('bookFormUntitled'), author, variant))
  }

  const addTag = (raw: string): void => {
    const value = raw.trim().replace(/\s+/g, ' ').slice(0, 24)
    if (value.length === 0) return
    setTagDraft('')
    setTags((current) =>
      current.some((item) => item.toLowerCase() === value.toLowerCase()) || current.length >= 8
        ? current
        : [...current, value],
    )
  }

  const pickCover = async (file: File): Promise<void> => {
    setCoverBusy(true)
    try {
      setCover(await uploadedCover(file))
    } catch (cause) {
      onError(messageOf(cause))
    } finally {
      setCoverBusy(false)
    }
  }

  const save = async (): Promise<void> => {
    if (title.trim().length === 0 || busy) return
    setBusy(true)
    try {
      if (creating) {
        const created = await api.createBook({
          title: title.trim(),
          author: author.trim(),
          summary,
          tags,
          cover,
          locale,
        })
        onSaved(created.book.id, true)
      } else {
        await api.updateBook({
          bookId: book.id,
          title: title.trim(),
          author: author.trim(),
          summary,
          tags,
          // `null` removes the artwork; the Host keeps it when the key is absent.
          cover,
        })
        onSaved(book.id, false)
      }
    } catch (cause) {
      onError(messageOf(cause))
    } finally {
      setBusy(false)
    }
  }

  const preview = cover?.url ?? null
  const palette = paletteOf(title || t('bookFormUntitled'))

  return (
    <div
      style={dialogOverlay}
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) onClose()
      }}
    >
      <div ref={trapped} style={wideCard} role="dialog" aria-modal="true">
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
          <h2 style={dialogTitle}>{creating ? t('bookFormCreate') : t('bookFormEdit')}</h2>
          {!creating ? <span style={hint}>{book.title}</span> : null}
        </div>

        <div style={body}>
          <div>
            <div
              style={{
                ...coverBox,
                background: preview ? 'var(--mt-surface-2)' : `linear-gradient(140deg, ${palette.from}, ${palette.to})`,
              }}
            >
              {preview ? (
                <img src={preview} alt="" style={coverArt} />
              ) : (
                <span style={{ ...coverEmpty, color: palette.ink }}>
                  {title.trim() || t('bookFormUntitled')}
                </span>
              )}
            </div>
            <div style={coverActions}>
              <button
                style={button}
                disabled={coverBusy}
                onClick={() => fileInput.current?.click()}
              >
                {coverBusy ? t('bookFormCoverBusy') : t('bookFormUpload')}
              </button>
              <button
                style={button}
                onClick={() => {
                  const next = variant + 1
                  setVariant(next)
                  regenerate(title, next)
                }}
              >
                {preview ? t('bookFormRegenerate') : t('bookFormGenerate')}
              </button>
              {preview ? (
                <button style={{ ...linkButton, justifyContent: 'center' }} onClick={() => setCover(null)}>
                  {t('bookFormRemoveCover')}
                </button>
              ) : null}
            </div>
            <input
              ref={fileInput}
              type="file"
              accept="image/*"
              style={{ display: 'none' }}
              onChange={(event) => {
                const file = event.target.files?.[0]
                event.target.value = ''
                if (file) void pickCover(file)
              }}
            />
            <div style={{ ...hint, marginTop: 10 }}>{t('bookFormCoverHint')}</div>
          </div>

          <div style={{ ...column, gap: 14 }}>
            <div style={field}>
              <span style={label}>{t('bookTitleLabel')}</span>
              <input
                style={input}
                data-autofocus
                value={title}
                placeholder={t('bookTitlePlaceholder')}
                onChange={(event) => changeTitle(event.target.value)}
              />
            </div>

            <div style={field}>
              <span style={label}>{t('authorLabel')}</span>
              <input
                style={input}
                value={author}
                placeholder={t('authorPlaceholder')}
                onChange={(event) => {
                  const next = event.target.value
                  setAuthor(next)
                  if (cover?.kind === 'svg') setCover(generatedCover(title || t('bookFormUntitled'), next, variant))
                }}
              />
            </div>

            <div style={field}>
              <span style={label}>{t('bookFormTags')}</span>
              <div style={{ ...row, gap: 6 }}>
                {tags.map((tag) => (
                  <span key={tag} style={chip}>
                    {tag}
                    <button
                      style={chipRemove}
                      aria-label={`${t('bookFormRemoveCover')} ${tag}`}
                      onClick={() => setTags((current) => current.filter((item) => item !== tag))}
                    >
                      ×
                    </button>
                  </span>
                ))}
                <input
                  style={{ ...input, flex: '1 1 120px', minWidth: 120 }}
                  value={tagDraft}
                  placeholder={tags.length === 0 ? t('bookFormTagsPlaceholder') : ''}
                  onChange={(event) => setTagDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ',' || event.key === '，') {
                      event.preventDefault()
                      addTag(tagDraft)
                    } else if (event.key === 'Backspace' && tagDraft.length === 0 && tags.length > 0) {
                      setTags((current) => current.slice(0, -1))
                    }
                  }}
                  onBlur={() => addTag(tagDraft)}
                />
              </div>
              <span style={hint}>{t('bookFormTagsHint')}</span>
            </div>

            <div style={field}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                <span style={label}>{t('bookFormSummary')}</span>
                <span style={spacer} />
                <span style={counter(summary.length > 180)}>
                  {summary.length} / 200
                </span>
              </div>
              <textarea
                style={{ ...textarea, minHeight: 96 }}
                maxLength={200}
                value={summary}
                placeholder={t('bookFormSummaryPlaceholder')}
                onChange={(event) => setSummary(event.target.value.slice(0, 200))}
              />
              <span style={hint}>{t('bookFormSummaryHint')}</span>
            </div>
          </div>
        </div>

        <div style={{ ...row, gap: 8 }}>
          <span style={spacer} />
          <button style={button} disabled={busy} onClick={onClose}>
            {t('cancel')}
          </button>
          <button
            style={primary}
            disabled={busy || title.trim().length === 0}
            onClick={() => void save()}
          >
            {creating ? t('createBook') : t('save')}
          </button>
        </div>
      </div>
    </div>
  )
}
