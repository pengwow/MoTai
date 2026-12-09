/**
 * Settings → 书骨架: the document skeleton every NEW v2 book is created from.
 *
 * Two panes on one page. The list is grouped by layer and shows what a new book would
 * get, including the optional documents the author turned off (greyed out, with a
 * 「恢复」), because "off" is a state of the library, not a deletion. The document pane
 * reuses the rail's pair — read first, `编辑` swaps in the source — since the template
 * is Markdown in both places.
 *
 * The tier decides what may happen to a row. Contract paths are named by the writing
 * protocol, the skills and the analysis pass, so their text can change but they cannot
 * be removed (`deleteSkeletonDoc` refuses them too, not just this page). Nothing here
 * touches a book that already exists: the skeleton is read only when one is created.
 */
import * as React from 'react'
import type {
  BookListEntry,
  SkeletonDocContent,
  SkeletonExtractMode,
  SkeletonExtractView,
  SkeletonLayer,
  SkeletonTier,
  SkeletonView,
} from '../../core/types'
import { api, messageOf } from '../api'
import { useLocaleId, useTranslate, type ClientContext } from '../ctx'
import { useFocusTrap } from '../focus'
import {
  button,
  dialogCard,
  dialogOverlay,
  dialogTitle,
  hint,
  label,
  linkButton,
  metaText,
  pageTitle,
  primary,
  row,
  select,
  spacer,
} from '../styles'
import { DocEditor, DocReader, DocStyles } from './doc-view'

export interface SkeletonPageProps {
  ctx: ClientContext
  /** Back to the settings page this is a sub-page of. */
  onBack: () => void
  onError: (message: string) => void
}

/** Layer order in the list; the README leads because it is the book's front page. */
const LAYERS: readonly SkeletonLayer[] = [
  'readme',
  'world',
  'cast',
  'plot',
  'state',
  'craft',
  'chapters',
]

const GROUP_KEY: Record<SkeletonLayer, string> = {
  readme: 'skeletonGroupReadme',
  world: 'skeletonGroupWorld',
  cast: 'skeletonGroupCast',
  plot: 'skeletonGroupPlot',
  state: 'skeletonGroupState',
  craft: 'skeletonGroupCraft',
  chapters: 'skeletonGroupChapters',
}

const TIER_KEY: Record<SkeletonTier, string> = {
  contract: 'skeletonTierContract',
  optional: 'skeletonTierOptional',
  custom: 'skeletonTierCustom',
}

/**
 * A title as it can be shown: README's `{title}` is the new book's title, and showing
 * the raw token everywhere it derived a title from would read as a bug.
 */
function shownTitle(title: string, token: string): string {
  return title.replace('{title}', token)
}

const page: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 14,
  maxWidth: 820,
}
const card: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  padding: '4px 14px 10px',
  borderRadius: 12,
  border: '1px solid var(--mt-line)',
  background: 'var(--mt-surface)',
}
const mono: React.CSSProperties = {
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  fontSize: 11.5,
  color: 'var(--mt-text-3)',
  wordBreak: 'break-all',
}
const groupHead: React.CSSProperties = {
  display: 'flex',
  alignItems: 'baseline',
  gap: 8,
  padding: '10px 0 2px',
  fontSize: 11,
  letterSpacing: '0.14em',
  color: 'var(--mt-text-3)',
}
const docRowStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  borderTop: '1px solid var(--mt-line)',
  padding: '2px 0',
}
const docOpen: React.CSSProperties = {
  display: 'flex',
  alignItems: 'baseline',
  gap: 8,
  flex: '1 1 auto',
  minWidth: 0,
  padding: '7px 0',
  border: 'none',
  background: 'transparent',
  color: 'var(--mt-text)',
  fontSize: 13,
  textAlign: 'left',
  cursor: 'pointer',
}
const badge = (tier: SkeletonTier): React.CSSProperties => ({
  flex: '0 0 auto',
  padding: '1px 6px',
  borderRadius: 999,
  border: `1px solid ${tier === 'contract' ? 'var(--mt-accent)' : 'var(--mt-line)'}`,
  color: tier === 'contract' ? 'var(--mt-accent)' : 'var(--mt-text-3)',
  fontSize: 10.5,
  letterSpacing: '0.04em',
})

export function SkeletonPage({ ctx, onBack, onError }: SkeletonPageProps) {
  const t = useTranslate(ctx)
  const locale = useLocaleId(ctx)
  /** The list is named `listing` so the page can also hold the `SkeletonView` type. */
  const [listing, setListing] = React.useState<SkeletonView | null>(null)
  const [loadError, setLoadError] = React.useState<string | null>(null)
  const [doc, setDoc] = React.useState<SkeletonDocContent | null>(null)
  const [draft, setDraft] = React.useState('')
  const [editing, setEditing] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [notice, setNotice] = React.useState<string | null>(null)
  const [newLayer, setNewLayer] = React.useState<string>('world')
  const [extracting, setExtracting] = React.useState(false)
  const [confirm, setConfirm] = React.useState<'reset' | 'remove' | null>(null)

  const loadList = React.useCallback(async (): Promise<void> => {
    try {
      setListing(await api.skeleton(locale))
      setLoadError(null)
    } catch (cause) {
      setLoadError(messageOf(cause))
    }
  }, [locale])

  React.useEffect(() => {
    void loadList()
  }, [loadList])

  const openDoc = async (path: string): Promise<void> => {
    setBusy(true)
    setNotice(null)
    try {
      const next = await api.readSkeletonDoc(path, locale)
      setDoc(next)
      setDraft(next.content)
      setEditing(false)
    } catch (cause) {
      onError(messageOf(cause))
    } finally {
      setBusy(false)
    }
  }

  const dirty = doc !== null && draft !== doc.content

  const save = async (): Promise<void> => {
    if (doc === null) return
    setBusy(true)
    try {
      const next = await api.saveSkeletonDoc({ path: doc.path, content: draft, locale })
      setDoc(next)
      setDraft(next.content)
      setEditing(false)
      // The first save materializes the whole skeleton from the built-ins, so the
      // badge and every other row change with it: re-read rather than patch in place.
      setNotice(t('saveSaved'))
      await loadList()
    } catch (cause) {
      onError(messageOf(cause))
    } finally {
      setBusy(false)
    }
  }

  const restore = async (path: string): Promise<void> => {
    setBusy(true)
    try {
      const next = await api.restoreSkeletonDoc({ path, locale })
      if (doc !== null && doc.path === next.path) {
        setDoc(next)
        setDraft(next.content)
        setEditing(false)
      }
      setNotice(t('skeletonRestored'))
      await loadList()
    } catch (cause) {
      onError(messageOf(cause))
    } finally {
      setBusy(false)
    }
  }

  const remove = async (): Promise<void> => {
    if (doc === null) return
    setBusy(true)
    try {
      await api.deleteSkeletonDoc(doc.path)
      const optional = doc.tier === 'optional'
      setDoc(null)
      setDraft('')
      setEditing(false)
      setNotice(t(optional ? 'skeletonTurnedOff' : 'skeletonRemoved'))
      await loadList()
    } catch (cause) {
      onError(messageOf(cause))
    } finally {
      setBusy(false)
      setConfirm(null)
    }
  }

  const create = async (): Promise<void> => {
    setBusy(true)
    setNotice(null)
    try {
      const next = await api.createSkeletonDoc({ layer: newLayer, locale })
      setDoc(next)
      setDraft(next.content)
      setEditing(true)
      await loadList()
    } catch (cause) {
      onError(messageOf(cause))
    } finally {
      setBusy(false)
    }
  }

  const reset = async (): Promise<void> => {
    setBusy(true)
    try {
      await api.resetSkeleton()
      setDoc(null)
      setDraft('')
      setEditing(false)
      setNotice(t('skeletonResetDone'))
      await loadList()
    } catch (cause) {
      onError(messageOf(cause))
    } finally {
      setBusy(false)
      setConfirm(null)
    }
  }

  const back = (): void => {
    setDoc(null)
    setDraft('')
    setEditing(false)
    setNotice(null)
  }

  const source =
    listing === null
      ? '—'
      : listing.source === 'custom'
        ? t('skeletonSourceCustom')
        : t('skeletonSourceBuiltin')

  return (
    <div className="motai-page" style={page}>
      <DocStyles />
      <div style={{ ...row, alignItems: 'center' }}>
        <button style={linkButton} onClick={onBack}>
          ‹ {t('settingsTitle')}
        </button>
        <span style={spacer} />
        <span style={hint}>
          {source}
          {listing === null ? '' : ` · ${listing.docs.length} ${t('skeletonDocsUnit')}`}
        </span>
        {listing?.updatedAt ? (
          <span style={metaText}>{listing.updatedAt.slice(0, 10)}</span>
        ) : null}
      </div>
      <h1 className="motai-title" style={pageTitle}>
        {t('settingsSkeleton')}
      </h1>

      {loadError !== null ? (
        <div style={{ ...card, ...row, alignItems: 'center' }}>
          <span style={{ ...hint, color: 'var(--mt-error)' }}>{loadError}</span>
          <span style={spacer} />
          <button style={button} onClick={() => void loadList()}>
            {t('retry')}
          </button>
        </div>
      ) : doc !== null ? (
        <div style={{ ...card, padding: '10px 16px 16px', gap: 10 }}>
          <div style={{ ...row, alignItems: 'center' }}>
            <button
              style={linkButton}
              onClick={() => {
                setEditing(false)
                back()
              }}
            >
              ‹ {t('settingsSkeleton')}
            </button>
            <span style={spacer} />
            {dirty ? <span style={hint}>{t('docUnsaved')}</span> : null}
            {editing ? (
              <>
                <button style={linkButton} disabled={busy} onClick={() => setEditing(false)}>
                  {t('docPreview')}
                </button>
                <button
                  style={busy || !dirty ? { ...primary, opacity: 0.45 } : primary}
                  disabled={busy || !dirty}
                  onClick={() => void save()}
                >
                  {t('save')}
                </button>
              </>
            ) : (
              <button style={button} disabled={busy} onClick={() => setEditing(true)}>
                {t('docEdit')}
              </button>
            )}
          </div>
          <div style={{ ...row, alignItems: 'baseline', gap: 8 }}>
            <span style={{ fontSize: 14, fontWeight: 600 }}>
              {shownTitle(doc.title, t('skeletonTitleToken'))}
            </span>
            <span className={`motai-sk-tier motai-sk-tier-${doc.tier}`} style={badge(doc.tier)}>
              {t(TIER_KEY[doc.tier])}
            </span>
            <span style={mono}>{doc.path}</span>
          </div>
          <span style={hint}>
            {doc.tier === 'contract'
              ? t('skeletonTierHintContract')
              : doc.tier === 'optional'
                ? t('skeletonTierHintOptional')
                : t('skeletonTierHintCustom')}
            {doc.path === 'README.md' ? ` ${t('skeletonTitleTokenHint')}` : ''}
          </span>
          {editing ? (
            <DocEditor
              value={draft}
              onChange={setDraft}
              onSave={() => void save()}
              onEscape={() => setEditing(false)}
            />
          ) : (
            <DocReader content={draft} autoLabel={t('docAutoLabel')} emptyText={t('docBlank')} />
          )}
          <div style={{ ...row, alignItems: 'center', flexWrap: 'wrap' }}>
            {doc.tier === 'custom' ? (
              <button
                style={{ ...linkButton, color: 'var(--mt-error)' }}
                disabled={busy}
                onClick={() => setConfirm('remove')}
              >
                {t('skeletonDelete')}
              </button>
            ) : (
              <button
                style={{ ...linkButton, color: 'var(--mt-error)' }}
                disabled={busy || doc.tier === 'contract'}
                title={doc.tier === 'contract' ? t('skeletonContractLocked') : undefined}
                onClick={() => setConfirm('remove')}
              >
                {t('skeletonTurnOff')}
              </button>
            )}
            {doc.tier !== 'custom' ? (
              <button style={linkButton} disabled={busy} onClick={() => void restore(doc.path)}>
                {t('skeletonRestoreBuiltin')}
              </button>
            ) : null}
            <span style={spacer} />
            {notice !== null ? <span style={hint}>{notice}</span> : null}
          </div>
        </div>
      ) : (
        <>
          <span style={hint}>{t('skeletonHint')}</span>

          {/* Bulk actions sit above the list: with fourteen rows the footer copy was
              below the fold, and 「从书提取」 is the reason to open this page at all. */}
          <div style={{ ...row, alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={label}>{t('skeletonNewDoc')}</span>
            <select
              style={{ ...select, width: 108 }}
              value={newLayer}
              onChange={(event) => setNewLayer(event.currentTarget.value)}
            >
              {LAYERS.filter((layer) => layer !== 'readme' && layer !== 'chapters').map(
                (layer) => (
                  <option key={layer} value={layer}>
                    {t(GROUP_KEY[layer])}
                  </option>
                ),
              )}
            </select>
            <button style={button} disabled={busy} onClick={() => void create()}>
              {t('skeletonCreate')}
            </button>
            <span style={{ flex: '0 0 26px' }} />
            <button
              style={linkButton}
              title={t('skeletonExtractHint')}
              onClick={() => setExtracting(true)}
            >
              {t('skeletonExtract')}
            </button>
            {listing?.source === 'custom' ? (
              <button style={linkButton} disabled={busy} onClick={() => setConfirm('reset')}>
                {t('skeletonReset')}
              </button>
            ) : null}
            <span style={spacer} />
            {notice !== null ? <span style={hint}>{notice}</span> : null}
          </div>

          <div style={card}>
            {listing === null ? (
              <span style={{ ...hint, padding: '10px 0' }}>{t('loading')}</span>
            ) : (
              LAYERS.map((layer) => {
                const docs = listing.docs.filter((entry) => entry.layer === layer)
                if (docs.length === 0) return null
                return (
                  <React.Fragment key={layer}>
                    <div className="motai-sk-group" style={groupHead}>
                      <span>{t(GROUP_KEY[layer])}</span>
                      <span>{docs.length}</span>
                    </div>
                    {docs.map((entry) => (
                      <div
                        key={entry.path}
                        className="motai-sk-row"
                        data-off={entry.enabled ? undefined : '1'}
                        style={
                          entry.enabled ? docRowStyle : { ...docRowStyle, opacity: 0.5 }
                        }
                      >
                        <button style={docOpen} onClick={() => void openDoc(entry.path)}>
                          <span>{shownTitle(entry.title, t('skeletonTitleToken'))}</span>
                          <span style={mono}>{entry.path}</span>
                        </button>
                        <span
                          className={`motai-sk-tier motai-sk-tier-${entry.tier}`}
                          style={badge(entry.tier)}
                        >
                          {t(TIER_KEY[entry.tier])}
                        </span>
                        <span style={metaText}>
                          {entry.words}
                          {t('wordsUnit')}
                        </span>
                        {entry.enabled ? null : (
                          <button
                            style={linkButton}
                            disabled={busy}
                            onClick={() => void restore(entry.path)}
                          >
                            {t('skeletonRestore')}
                          </button>
                        )}
                      </div>
                    ))}
                  </React.Fragment>
                )
              })
            )}
          </div>
        </>
      )}

      {confirm === 'remove' && doc !== null ? (
        <ConfirmDialog
          ctx={ctx}
          title={doc.tier === 'custom' ? t('skeletonDeleteTitle') : t('skeletonTurnOffTitle')}
          body={doc.tier === 'custom' ? t('skeletonDeleteHint') : t('skeletonTurnOffHint')}
          subject={doc.title}
          confirm={doc.tier === 'custom' ? t('skeletonDelete') : t('skeletonTurnOff')}
          busy={busy}
          onCancel={() => setConfirm(null)}
          onConfirm={() => void remove()}
        />
      ) : null}

      {confirm === 'reset' ? (
        <ConfirmDialog
          ctx={ctx}
          title={t('skeletonResetTitle')}
          body={t('skeletonResetHint')}
          subject={t('skeletonResetSubject')}
          confirm={t('skeletonResetConfirm')}
          busy={busy}
          onCancel={() => setConfirm(null)}
          onConfirm={() => void reset()}
        />
      ) : null}

      {extracting ? (
        <ExtractDialog
          ctx={ctx}
          onClose={() => setExtracting(false)}
          onApplied={() => {
            setExtracting(false)
            setNotice(t('skeletonExtractApplied'))
            void loadList()
          }}
          onError={onError}
        />
      ) : null}
    </div>
  )
}

/* -------------------------------- dialogs -------------------------------- */

const dialogBody: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 10,
  width: 'min(520px, 100%)',
}

function ConfirmDialog({
  ctx,
  title,
  body,
  subject,
  confirm,
  busy,
  onCancel,
  onConfirm,
}: {
  ctx: ClientContext
  title: string
  body: string
  subject: string
  confirm: string
  busy: boolean
  onCancel: () => void
  onConfirm: () => void
}) {
  const t = useTranslate(ctx)
  const trapped = useFocusTrap<HTMLDivElement>(true, onCancel)
  return (
    <div
      style={dialogOverlay}
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) onCancel()
      }}
    >
      <div
        ref={trapped}
        style={{ ...dialogCard, ...dialogBody }}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <h2 style={dialogTitle}>{title}</h2>
        <span style={hint}>{body}</span>
        <span style={mono}>{subject}</span>
        <div style={row}>
          <span style={spacer} />
          <button style={button} disabled={busy} onClick={onCancel}>
            {t('cancel')}
          </button>
          <button style={primary} disabled={busy} onClick={onConfirm}>
            {busy ? t('loading') : confirm}
          </button>
        </div>
      </div>
    </div>
  )
}

/**
 * Extract a skeleton from an existing book: pick the book, pick how much of its text to
 * carry, look at the preview, then apply. The preview is the whole point — extraction
 * rewrites the library skeleton, so nothing is written until the list is on screen.
 */
function ExtractDialog({
  ctx,
  onClose,
  onApplied,
  onError,
}: {
  ctx: ClientContext
  onClose: () => void
  onApplied: () => void
  onError: (message: string) => void
}) {
  const t = useTranslate(ctx)
  const locale = useLocaleId(ctx)
  const [books, setBooks] = React.useState<BookListEntry[] | null>(null)
  const [bookId, setBookId] = React.useState('')
  const [mode, setMode] = React.useState<SkeletonExtractMode>('structure')
  const [preview, setPreview] = React.useState<SkeletonExtractView | null>(null)
  const [failure, setFailure] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)
  const trapped = useFocusTrap<HTMLDivElement>(true, onClose)

  React.useEffect(() => {
    let live = true
    void api
      .state()
      .then((state) => {
        if (!live) return
        setBooks(state.books)
        setBookId(state.lastBookId ?? state.books[0]?.id ?? '')
      })
      .catch((cause: unknown) => {
        if (!live) return
        setBooks([])
        setFailure(messageOf(cause))
      })
    return () => {
      live = false
    }
  }, [])

  const run = async (): Promise<void> => {
    if (bookId.length === 0) return
    setBusy(true)
    setFailure(null)
    try {
      setPreview(await api.extractSkeleton({ bookId, mode, locale }))
    } catch (cause) {
      setPreview(null)
      setFailure(messageOf(cause))
    } finally {
      setBusy(false)
    }
  }

  const apply = async (): Promise<void> => {
    if (preview === null) return
    setBusy(true)
    try {
      await api.applySkeleton({
        docs: preview.docs.map((entry) => ({ path: entry.path, content: entry.content })),
        locale,
      })
      onApplied()
    } catch (cause) {
      const message = messageOf(cause)
      setFailure(message)
      onError(message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      style={dialogOverlay}
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) onClose()
      }}
    >
      <div
        ref={trapped}
        style={{ ...dialogCard, width: 'min(620px, 100%)' }}
        role="dialog"
        aria-modal="true"
        aria-label={t('skeletonExtractTitle')}
      >
        <h2 style={dialogTitle}>{t('skeletonExtractTitle')}</h2>
        <span style={hint}>{t('skeletonExtractNote')}</span>
        <div style={{ ...row, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={label}>{t('skeletonExtractBook')}</span>
          <select
            style={{ ...select, maxWidth: 240 }}
            value={bookId}
            onChange={(event) => {
              setBookId(event.currentTarget.value)
              setPreview(null)
            }}
          >
            {books !== null && books.length === 0 ? (
              <option value="">{t('skeletonNoBooks')}</option>
            ) : null}
            {(books ?? []).map((book) => (
              <option key={book.id} value={book.id}>
                {book.title}
              </option>
            ))}
          </select>
          <span style={spacer} />
          <button style={button} disabled={busy || bookId.length === 0} onClick={() => void run()}>
            {busy && preview === null ? t('loading') : t('skeletonExtractRun')}
          </button>
        </div>

        <div style={{ ...row, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={label}>{t('skeletonExtractMode')}</span>
          <label style={{ ...hint, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <input
              type="radio"
              checked={mode === 'structure'}
              onChange={() => {
                setMode('structure')
                setPreview(null)
              }}
            />
            {t('skeletonExtractStructure')}
          </label>
          <label style={{ ...hint, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <input
              type="radio"
              checked={mode === 'content'}
              onChange={() => {
                setMode('content')
                setPreview(null)
              }}
            />
            {t('skeletonExtractContent')}
          </label>
        </div>
        <span style={hint}>
          {mode === 'structure' ? t('skeletonExtractStructureHint') : t('skeletonExtractContentHint')}
        </span>

        {failure !== null ? (
          <span style={{ ...hint, color: 'var(--mt-error)' }}>{failure}</span>
        ) : null}

        {preview !== null ? (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              maxHeight: 250,
              overflowY: 'auto',
              border: '1px solid var(--mt-line)',
              borderRadius: 10,
              padding: '2px 10px',
            }}
          >
            {preview.docs.length === 0 ? (
              <span style={{ ...hint, padding: '8px 0' }}>{t('skeletonExtractEmpty')}</span>
            ) : (
              preview.docs.map((entry) => (
                <div key={entry.path} style={docRowStyle}>
                  <span style={{ ...mono, flex: '1 1 auto', color: 'var(--mt-text-2)' }}>
                    {entry.path}
                  </span>
                  <span style={badge(entry.action === 'create' ? 'custom' : 'optional')}>
                    {t(entry.action === 'create' ? 'skeletonExtractCreate' : 'skeletonExtractUpdate')}
                  </span>
                  <span style={metaText}>
                    {entry.words}
                    {t('wordsUnit')}
                  </span>
                </div>
              ))
            )}
          </div>
        ) : null}

        <div style={row}>
          <span style={spacer} />
          <button style={button} disabled={busy} onClick={onClose}>
            {t('cancel')}
          </button>
          <button style={primary} disabled={busy || preview === null} onClick={() => void apply()}>
            {busy && preview !== null ? t('loading') : t('skeletonExtractApply')}
          </button>
        </div>
      </div>
    </div>
  )
}
