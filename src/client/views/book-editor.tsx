/**
 * Book editor: one dialog for both "新建书" and "编辑书籍".
 *
 * The old flow could only rename a book, and creating one was a three-input card
 * crammed into the shelf grid — no cover, no blurb, no tags, so the shelf had
 * nothing to render and the books looked alike. This is the same form for both
 * modes: cover, title, author, tags, blurb.
 *
 * Cover: uploaded (downscaled in the browser), generated as an SVG from the
 * title, or drawn by the writing agent. All three end up as a data URL in
 * `book.json`, so nothing else has to move.
 *
 * The agent route is the odd one: the client cannot receive bytes from a chat
 * answer, so it asks the agent to *write a file* under `<book>/.motai/covers/`
 * and then polls `/book/cover-draft` for it. That is why the button turns into a
 * wait — and why it needs a book that already exists: the brief is built on the
 * Host from the saved title, author and blurb.
 */
import * as React from 'react'
import { BOOK_SUMMARY_MAX, invalidBookTitleChars } from '../../core/book-input'
import type { BookCover, BookListEntry, CoverDraft } from '../../core/types'
import { ApiError, api, messageOf } from '../api'
import {
  CoverUploadError,
  coverFromDraft,
  generatedCover,
  paletteOf,
  uploadedCover,
} from '../cover'
import { useLocaleId, useTranslate, type ClientContext } from '../ctx'
import { useFocusTrap } from '../focus'
import {
  button,
  column,
  dialogCard,
  dialogOverlay,
  dialogTitle,
  errorText,
  hint,
  input,
  label,
  linkButton,
  primary,
  row,
  spacer,
  textarea,
  uiFont,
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
  fontSize: uiFont(13),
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
  fontSize: uiFont(11.5),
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
  fontSize: uiFont(12),
  lineHeight: 1,
}
const field: React.CSSProperties = { ...column, gap: 6 }
const counter = (near: boolean): React.CSSProperties => ({
  fontSize: uiFont(10.5),
  color: near ? 'var(--mt-warn)' : 'var(--mt-text-3)',
  fontVariantNumeric: 'tabular-nums',
})
/** Under the cover buttons: where the AI wait reports itself. */
const noteLine: React.CSSProperties = {
  fontSize: uiFont(10.5),
  lineHeight: 1.65,
  color: 'var(--mt-text-2)',
  marginTop: 2,
}
const noteLineBad: React.CSSProperties = { ...noteLine, color: 'var(--mt-warn)' }
/** "不再等待" / "取回 AI 封面": a link on its own line under the sentence it acts on. */
const stopLink: React.CSSProperties = {
  ...linkButton,
  display: 'block',
  height: 'auto',
  padding: 0,
  marginTop: 3,
  fontSize: uiFont(10.5),
  color: 'var(--mt-accent)',
  textDecoration: 'underline',
  textUnderlineOffset: 2,
}

/** How often the editor asks whether the agent has saved a cover yet. */
const POLL_MS = 1500
/** Long enough for a session that has to think; short enough not to hang forever. */
const WAIT_MS = 120_000

type AiPhase = 'idle' | 'waiting' | 'done' | 'timeout' | 'error'
/** Whether the current artwork follows the title, or is something we must not overwrite. */
type CoverSource = 'none' | 'auto' | 'fixed'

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
  const [source, setSource] = React.useState<CoverSource>(book?.coverUrl ? 'fixed' : 'none')
  const [variant, setVariant] = React.useState(0)
  const [busy, setBusy] = React.useState(false)
  const [coverBusy, setCoverBusy] = React.useState(false)
  const [ai, setAi] = React.useState<AiPhase>('idle')
  const [aiNote, setAiNote] = React.useState('')
  const [note, setNote] = React.useState('')
  /** The title's own inline error, so a blocked 创建 says which character is wrong. */
  const [titleError, setTitleError] = React.useState('')
  const fileInput = React.useRef<HTMLInputElement | null>(null)
  const aiTimer = React.useRef<number | null>(null)
  const trapped = useFocusTrap<HTMLDivElement>(true, onClose)

  const stopWaiting = React.useCallback((): void => {
    if (aiTimer.current !== null) {
      window.clearTimeout(aiTimer.current)
      aiTimer.current = null
    }
  }, [])
  // Closing the dialog mid-wait must not leave a timer poking a dead component.
  React.useEffect(() => stopWaiting, [stopWaiting])

  /** Take a draft out of `.motai/covers/` and make it the preview. */
  const adoptDraft = React.useCallback(async (draft: CoverDraft): Promise<void> => {
    setCover(await coverFromDraft(draft))
    setSource('fixed')
    setAi('done')
    setAiNote('')
  }, [])

  /**
   * Watch the covers directory until the agent writes something newer than `since`.
   *
   * Deliberately not tied to the write request: that resolves as soon as the
   * prompt is queued, minutes before the agent has drawn anything. A failed poll
   * is ignored — the Host may be mid-restart — and the deadline ends the wait.
   */
  const waitForCover = React.useCallback(
    (bookId: string, since: number, deadline: number): void => {
      const tick = async (): Promise<void> => {
        aiTimer.current = null
        try {
          const draft = await api.coverDraft(bookId)
          const stamped = draft.exists && draft.updatedAt ? Date.parse(draft.updatedAt) : Number.NaN
          if (draft.exists && stamped >= since) {
            await adoptDraft(draft)
            return
          }
        } catch (cause) {
          // A missing route means this Host predates the feature (the client bundle
          // is newer than the process serving it); waiting two minutes for that
          // would blame the agent for something it was never asked to do.
          if (cause instanceof ApiError && cause.status === 404) {
            setAi('error')
            setAiNote(t('bookFormAiNoRoute'))
            return
          }
          // Anything else is transient; the deadline is what gives up.
        }
        if (Date.now() > deadline) {
          setAi('timeout')
          return
        }
        aiTimer.current = window.setTimeout(() => void tick(), POLL_MS)
      }
      void tick()
    },
    [adoptDraft],
  )

  /**
   * Release switch for 「让 AI 画封面」.
   *
   * Off at the author's request. The feature itself works — the reason it was held
   * back (covers not surviving a save) is fixed and covered by the smoke check — so
   * flipping this to `true` is the whole release, no other code reads it.
   */
  const AI_COVER_READY = false

  /** Ask the writing agent to design a cover, then wait for the file it writes. */
  const runAi = async (): Promise<void> => {
    if (!book || ai === 'waiting') return
    const since = Date.now()
    setAi('waiting')
    setAiNote('')
    try {
      await api.writeRequest({
        bookId: book.id,
        mode: 'cover',
        instruction: note.trim() || undefined,
      })
    } catch (cause) {
      setAi('error')
      setAiNote(`${t('bookFormAiFailed')}${messageOf(cause)}`)
      return
    }
    waitForCover(book.id, since, since + WAIT_MS)
  }

  /** After a timeout: look once more, without asking again. */
  const pickupDraft = async (): Promise<void> => {
    if (!book) return
    try {
      const draft = await api.coverDraft(book.id)
      if (!draft.exists) {
        setAi('timeout')
        setAiNote(t('bookFormAiTimeout'))
        return
      }
      await adoptDraft(draft)
    } catch (cause) {
      setAi('error')
      setAiNote(`${t('bookFormAiFailed')}${messageOf(cause)}`)
    }
  }

  /** A generated cover follows the title, unless the writer uploaded or the AI drew one. */
  const regenerate = (nextTitle: string, nextVariant: number): void => {
    setCover(generatedCover(nextTitle || t('bookFormUntitled'), author, nextVariant))
    setSource('auto')
    setAi('idle')
    setAiNote('')
  }

  const changeTitle = (next: string): void => {
    setTitle(next)
    setTitleError('')
    if (source === 'auto') setCover(generatedCover(next || t('bookFormUntitled'), author, variant))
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
      setSource('fixed')
      setAi('idle')
      setAiNote('')
    } catch (cause) {
      const message =
        cause instanceof CoverUploadError
          ? cause.reason === 'too-large'
            ? t('bookFormCoverTooLarge')
            : t('bookFormCoverTooSmall')
          : messageOf(cause)
      onError(message)
    } finally {
      setCoverBusy(false)
    }
  }

  /** Why the current title cannot be saved, or `''` when it is fine. */
  const titleProblem = (): string => {
    const value = title.trim()
    if (value.length === 0) return t('bookFormTitleRequired')
    const bad = invalidBookTitleChars(value)
    if (bad.length === 0) return ''
    return t('bookFormTitleInvalid').replace('{chars}', bad.slice(0, 6).join(' '))
  }

  const save = async (): Promise<void> => {
    if (busy) return
    const titleChanged = creating || title.trim() !== (book?.title ?? '')
    const problem = titleChanged ? titleProblem() : ''
    if (problem.length > 0) {
      setTitleError(problem)
      return
    }
    setTitleError('')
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
                <button
                  style={{ ...linkButton, justifyContent: 'center' }}
                  onClick={() => {
                    setCover(null)
                    setSource('none')
                    setAi('idle')
                    setAiNote('')
                  }}
                >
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
              {titleError.length > 0 ? (
                <span style={errorText} role="alert">
                  {titleError}
                </span>
              ) : null}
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
                  if (source === 'auto') {
                    setCover(generatedCover(title || t('bookFormUntitled'), next, variant))
                  }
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
                <span style={counter(summary.length > BOOK_SUMMARY_MAX - 50)}>
                  {summary.length} / {BOOK_SUMMARY_MAX}
                </span>
              </div>
              <textarea
                style={{ ...textarea, minHeight: 96 }}
                maxLength={BOOK_SUMMARY_MAX}
                value={summary}
                placeholder={t('bookFormSummaryPlaceholder')}
                onChange={(event) => setSummary(event.target.value.slice(0, BOOK_SUMMARY_MAX))}
              />
              <span style={hint}>{t('bookFormSummaryHint')}</span>
            </div>

            {/*
              The AI cover sits here rather than under the thumbnail: the wait and
              its failure reasons are sentences, and 168 px of column turns them
              into a wall of wrapped text.
            */}
            <div style={field}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                <span style={label}>{t('bookFormAiField')}</span>
              </div>
              <div style={{ ...row, gap: 8, flexWrap: 'nowrap' }}>
                <input
                  style={{ ...input, flex: '1 1 auto' }}
                  value={note}
                  maxLength={80}
                  disabled={!AI_COVER_READY || creating || ai === 'waiting'}
                  aria-label={t('bookFormAiNote')}
                  placeholder={t('bookFormAiNote')}
                  onChange={(event) => setNote(event.target.value)}
                />
                <button
                  style={primary}
                  disabled={!AI_COVER_READY || creating || ai === 'waiting' || coverBusy}
                  title={AI_COVER_READY ? undefined : t('bookFormAiHold')}
                  onClick={() => void runAi()}
                >
                  {ai === 'waiting' ? t('bookFormAiBusy') : t('bookFormAi')}
                </button>
              </div>
              {!AI_COVER_READY ? (
                <span style={hint}>{t('bookFormAiHold')}</span>
              ) : creating ? (
                <span style={hint}>{t('bookFormAiCreateFirst')}</span>
              ) : ai === 'waiting' ? (
                <div style={noteLine}>
                  <span>{t('bookFormAiWaiting')}</span>
                  <button
                    style={stopLink}
                    onClick={() => {
                      stopWaiting()
                      setAi('timeout')
                      setAiNote(t('bookFormAiTimeout'))
                    }}
                  >
                    {t('bookFormAiStop')}
                  </button>
                </div>
              ) : ai === 'done' ? (
                <span style={noteLine}>{t('bookFormAiDone')}</span>
              ) : ai === 'timeout' ? (
                <div style={noteLineBad}>
                  <span>{aiNote || t('bookFormAiTimeout')}</span>
                  <button style={stopLink} onClick={() => void pickupDraft()}>
                    {t('bookFormAiPickup')}
                  </button>
                </div>
              ) : ai === 'error' ? (
                <span style={noteLineBad}>{aiNote}</span>
              ) : !AI_COVER_READY ? (
                <span style={hint}>{t('bookFormAiHold')}</span>
              ) : (
                <span style={hint}>{t('bookFormAiHint')}</span>
              )}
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
