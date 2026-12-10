/**
 * The library section of Settings: where the books live, and the two whole-library
 * operations. A package is written to (or read from) a folder on disk — never a
 * browser download — so the Web page only ever carries ids and paths.
 */
import * as React from 'react'
import type {
  HealthReport,
  LibraryCheck,
  LibraryExportResult,
  LibraryImportPreview,
  LibraryImportResult,
  MotaiState,
} from '../../core/types'
import { LIBRARY_PACKAGE_MAX_BYTES } from '../../core/types'
import { formatCount } from '../../core/words'
import { api, messageOf } from '../api'
import { useTranslate, type ClientContext, type UiWorkspaceService } from '../ctx'
import { useFocusTrap } from '../focus'
import {
  button,
  dialogCard,
  dialogOverlay,
  dialogTitle,
  errorText,
  hint,
  input,
  label,
  metaText,
  primary,
  row,
  spacer,
  uiFont,
} from '../styles'
import { formatBytes, uploadBlob } from '../upload'

const section: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 12,
  padding: 16,
  borderRadius: 12,
  border: '1px solid var(--mt-line)',
  background: 'var(--mt-surface)',
}
const mono: React.CSSProperties = {
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  fontSize: uiFont(12),
  color: 'var(--mt-text-2)',
  wordBreak: 'break-all',
}
const closeStyle: React.CSSProperties = {
  border: 'none',
  background: 'transparent',
  color: 'var(--mt-text-3)',
  fontSize: uiFont(16),
  lineHeight: 1,
  cursor: 'pointer',
  padding: 4,
}
const cardWide: React.CSSProperties = { ...dialogCard, width: 'min(760px, 100%)' }
const cardNarrow: React.CSSProperties = { ...dialogCard, width: 'min(560px, 100%)' }
const table: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  borderRadius: 10,
  border: '1px solid var(--mt-line)',
  overflow: 'hidden',
}
const grid = (index: number): React.CSSProperties => ({
  display: 'grid',
  gridTemplateColumns: '26px minmax(120px, 1fr) 92px 64px 96px',
  gap: 10,
  alignItems: 'center',
  padding: '7px 10px',
  fontSize: uiFont(12),
  background: index % 2 === 1 ? 'var(--mt-surface-2)' : 'transparent',
})
const wrapRow: React.CSSProperties = { ...row, flexWrap: 'wrap' }
const warn: React.CSSProperties = {
  fontSize: uiFont(11.5),
  lineHeight: 1.6,
  color: 'var(--mt-text-2)',
  borderLeft: '2px solid var(--mt-line-2)',
  paddingLeft: 8,
}

function head(title: string, close: () => void, label: string, disabled: boolean): React.ReactElement {
  return (
    <div style={wrapRow}>
      <h2 style={dialogTitle}>{title}</h2>
      <span style={spacer} />
      <button style={closeStyle} onClick={close} aria-label={label} disabled={disabled}>
        ×
      </button>
    </div>
  )
}

function sourceLabel(t: ReturnType<typeof useTranslate>, health: HealthReport | null): string {
  if (!health) return '—'
  if (health.libraryRootSource === 'env') return t('settingsLibrarySourceEnv')
  if (health.libraryRootSource === 'config') return t('settingsLibrarySourceConfig')
  return t('settingsLibrarySourceDefault')
}

export interface LibrarySectionProps {
  ctx: ClientContext
  health: HealthReport | null
  state: MotaiState | null
  dirty: boolean
  onSave: () => Promise<void>
  onChanged: (health: HealthReport, state: MotaiState) => void
  onError: (message: string) => void
}

type LibraryDialog = 'change' | 'export' | 'import' | null

export function LibrarySection({
  ctx,
  health,
  state,
  dirty,
  onSave,
  onChanged,
  onError,
}: LibrarySectionProps) {
  const t = useTranslate(ctx)
  const [dialog, setDialog] = React.useState<LibraryDialog>(null)
  // A Client-only hot reload can leave the previous Host half running: then the
  // new health fields are missing. Say so instead of claiming the library is gone.
  const hostReady = health !== null && typeof health.libraryExists === 'boolean'
  const rootMissing = hostReady && !health.libraryExists
  const unavailable = !hostReady || rootMissing
  const bookCount = state?.books.length ?? 0

  const refresh = async (): Promise<void> => {
    try {
      const [nextHealth, nextState] = await Promise.all([api.health(), api.state()])
      onChanged(nextHealth, nextState)
    } catch (cause) {
      onError(messageOf(cause))
    }
  }

  return (
    <div style={section}>
      <div className="motai-set-field">
        <span style={label}>{t('settingsLibraryRoot')}</span>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          <span style={mono}>{health?.libraryRoot ?? '—'}</span>
          <span style={{ ...hint, color: rootMissing ? 'var(--mt-error)' : undefined }}>
            {!hostReady
              ? t('settingsLibraryRestart')
              : `${sourceLabel(t, health)} · ${bookCount} ${t('settingsLibraryBooks')}${
                  rootMissing ? ` · ${t('settingsLibraryMissing')}` : ''
                }`}
          </span>
          {health?.libraryRootWarning ? <span style={warn}>{health.libraryRootWarning}</span> : null}
          {rootMissing ? <span style={{ ...hint, color: 'var(--mt-error)' }}>{t('settingsLibraryRootMissingHint')}</span> : null}
        </div>
      </div>

      <style>{`.motai-lib-actions button:disabled { opacity: 0.45; cursor: not-allowed; }`}</style>
      <div className="motai-set-field">
        <span style={label}>{t('settingsLibraryActions')}</span>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div className="motai-lib-actions" style={wrapRow}>
            <button
              style={button}
              disabled={!hostReady || dialog !== null || health?.libraryRootSource === 'env'}
              onClick={() => setDialog('change')}
              title={health?.libraryRootSource === 'env' ? t('settingsLibraryEnvLocked') : undefined}
            >
              {t('settingsLibraryChange')}
            </button>
            {rootMissing ? (
              <button style={button} disabled={dialog !== null} onClick={() => setDialog('change')}>
                {t('settingsLibraryCreate')}
              </button>
            ) : null}
            <button
              style={button}
              disabled={unavailable || dialog !== null}
              onClick={() => setDialog('export')}
            >
              {t('settingsLibraryExport')}
            </button>
            <button
              style={button}
              disabled={unavailable || dialog !== null}
              onClick={() => setDialog('import')}
            >
              {t('settingsLibraryImport')}
            </button>
            {dialog !== null ? <span style={metaText}>{t('settingsLibraryBusy')}</span> : null}
          </div>
          <span style={hint}>{t('settingsLibraryExportHint')}</span>
          <span style={hint}>{t('settingsLibraryImportHint')}</span>
        </div>
      </div>

      {dialog === 'change' && health ? (
        <ChangeDialog
          ctx={ctx}
          health={health}
          dirty={dirty}
          onSave={onSave}
          onClose={() => setDialog(null)}
          onChanged={onChanged}
          onError={onError}
        />
      ) : null}
      {dialog === 'export' && health ? (
        <ExportDialog ctx={ctx} health={health} bookCount={bookCount} onClose={() => setDialog(null)} onError={onError} />
      ) : null}
      {dialog === 'import' ? (
        <ImportDialog ctx={ctx} onClose={() => setDialog(null)} onRefresh={refresh} />
      ) : null}
    </div>
  )
}

/* ------------------------------- change root ------------------------------ */

function ChangeDialog({
  ctx,
  health,
  dirty,
  onSave,
  onClose,
  onChanged,
  onError,
}: {
  ctx: ClientContext
  health: HealthReport
  dirty: boolean
  onSave: () => Promise<void>
  onClose: () => void
  onChanged: (health: HealthReport, state: MotaiState) => void
  onError: (message: string) => void
}) {
  const t = useTranslate(ctx)
  // An unavailable root must not be re-selected by default: the configured path may
  // be an unmounted disk, and "create" should start from an explicit choice.
  const [path, setPath] = React.useState(health.libraryExists ? health.libraryRoot : '')
  const [check, setCheck] = React.useState<LibraryCheck | null>(null)
  const [checking, setChecking] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const seq = React.useRef(0)
  const trapped = useFocusTrap<HTMLDivElement>(true, () => {
    if (!busy) onClose()
  })

  React.useEffect(() => {
    const value = path.trim()
    if (value.length === 0) {
      setCheck(null)
      setChecking(false)
      return
    }
    const current = ++seq.current
    setChecking(true)
    const timer = window.setTimeout(() => {
      api
        .libraryCheck(value)
        .then((result) => {
          if (current !== seq.current) return
          setCheck(result)
          setError(null)
        })
        .catch((cause: unknown) => {
          if (current !== seq.current) return
          setCheck(null)
          setError(messageOf(cause))
        })
        .finally(() => {
          if (current === seq.current) setChecking(false)
        })
    }, 300)
    return () => window.clearTimeout(timer)
  }, [path])

  const browse = async (): Promise<void> => {
    const picker = ctx.get<UiWorkspaceService>('uiWorkspace')
    if (!picker?.pickDirectory) return
    try {
      const chosen = await picker.pickDirectory()
      if (chosen) setPath(chosen)
    } catch (cause) {
      onError(messageOf(cause))
    }
  }

  const usable =
    check !== null &&
    check.editable &&
    check.absolute &&
    !check.unsafe &&
    !check.sameRoot &&
    !check.insideCurrent &&
    !(check.exists && !check.isDirectory) &&
    !(check.exists && !check.writable)
  const willCreate = usable && !check.exists
  const needsDeep = willCreate && !check.parentExists
  const actionLabel = !usable
    ? t('libraryChangeSwitch')
    : check.needsConfirm
      ? t('libraryChangeConfirm')
      : willCreate
        ? t('libraryChangeCreateAction')
        : t('libraryChangeSwitch')

  const note = ((): string => {
    if (checking) return t('libraryChangeChecking')
    if (!check) return t('libraryChangeNoCheck')
    if (!check.editable) return t('libraryChangeLocked')
    if (!check.absolute) return t('libraryChangeRelative')
    if (check.unsafe) return t('libraryChangeUnsafe')
    if (check.sameRoot) return t('libraryChangeSame')
    if (check.insideCurrent) return t('libraryChangeInside')
    if (check.exists && !check.isDirectory) return t('libraryChangeFile')
    if (check.exists && !check.writable) return t('libraryChangeNotWritable')
    if (check.needsConfirm) return `${check.entryCount} · ${t('libraryChangeNotLibrary')}`
    if (check.exists) {
      return check.isLibrary
        ? `${check.bookCount} ${t('libraryChangeBooks')}`
        : t('libraryChangeEmpty')
    }
    if (!check.parentExists) return t('libraryChangeParentMissing')
    return t('libraryChangeCreate')
  })()

  const submit = async (): Promise<void> => {
    if (!check || !usable || dirty || busy) return
    setBusy(true)
    setError(null)
    try {
      const result = await api.switchLibrary({
        path: check.path,
        confirm: check.needsConfirm,
        create: needsDeep,
      })
      onChanged(result.health, result.state)
      onClose()
    } catch (cause) {
      setError(messageOf(cause))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      style={dialogOverlay}
      onClick={() => {
        if (!busy) onClose()
      }}
    >
      <div
        ref={trapped}
        style={dialogCard}
        role="dialog"
        aria-modal="true"
        aria-label={t('libraryChangeTitle')}
        onClick={(event) => event.stopPropagation()}
      >
        {head(t('libraryChangeTitle'), onClose, t('libraryChangeCancel'), busy)}
        <span style={hint}>{t('settingsLibraryHint')}</span>
        <div style={wrapRow}>
          <input
            style={{ ...input, flex: '1 1 320px' }}
            value={path}
            onChange={(event) => setPath(event.currentTarget.value)}
            placeholder={health.libraryRootDefault}
            aria-label={t('libraryChangePath')}
          />
          <button style={button} onClick={() => void browse()} disabled={busy}>
            {t('libraryChangeBrowse')}
          </button>
        </div>
        <span style={check?.containsCurrent ? warn : hint}>{note}</span>
        {check?.containsCurrent ? <span style={warn}>{t('libraryChangeContainsCurrent')}</span> : null}
        {dirty ? (
          <div style={warn}>
            <div>{t('settingsLibrarySaveFirst')}</div>
            <button
              style={{ ...button, marginTop: 6 }}
              disabled={busy}
              onClick={() => {
                void onSave().catch((cause: unknown) => setError(messageOf(cause)))
              }}
            >
              {t('settingsLibrarySaveNow')}
            </button>
          </div>
        ) : null}
        {error ? <div style={errorText}>{error}</div> : null}
        <div style={wrapRow}>
          <span style={spacer} />
          <button style={button} onClick={onClose} disabled={busy}>
            {t('libraryChangeCancel')}
          </button>
          <button
            style={primary}
            disabled={!usable || dirty || busy || checking}
            onClick={() => void submit()}
          >
            {busy ? t('loading') : actionLabel}
          </button>
        </div>
      </div>
    </div>
  )
}

/* --------------------------------- export -------------------------------- */

function ExportDialog({
  ctx,
  health,
  bookCount,
  onClose,
  onError,
}: {
  ctx: ClientContext
  health: HealthReport
  bookCount: number
  onClose: () => void
  onError: (message: string) => void
}) {
  const t = useTranslate(ctx)
  const [dest, setDest] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [result, setResult] = React.useState<LibraryExportResult | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const trapped = useFocusTrap<HTMLDivElement>(true, () => {
    if (!busy) onClose()
  })
  const date = new Date()
  const name = `MoTai-${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate(),
  ).padStart(2, '0')}.zip`

  const browse = async (): Promise<void> => {
    const picker = ctx.get<UiWorkspaceService>('uiWorkspace')
    if (!picker?.pickDirectory) return
    try {
      const chosen = await picker.pickDirectory()
      if (chosen) setDest(chosen)
    } catch (cause) {
      onError(messageOf(cause))
    }
  }

  const run = async (): Promise<void> => {
    if (dest.trim().length === 0) {
      setError(t('libraryExportNoDest'))
      return
    }
    setBusy(true)
    setError(null)
    try {
      setResult(await api.exportLibrary(dest.trim()))
    } catch (cause) {
      setError(messageOf(cause))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      style={dialogOverlay}
      onClick={() => {
        if (!busy) onClose()
      }}
    >
      <div
        ref={trapped}
        style={cardNarrow}
        role="dialog"
        aria-modal="true"
        aria-label={t('libraryExportTitle')}
        onClick={(event) => event.stopPropagation()}
      >
        {head(t('libraryExportTitle'), onClose, t('libraryExportClose'), busy)}
        <span style={hint}>{t('settingsLibraryExportHint')}</span>
        <span style={hint}>
          {t('libraryExportEstimated')}: <span style={mono}>{name}</span> · {bookCount}{' '}
          {t('settingsLibraryBooks')} · {health.libraryRoot}
        </span>
        <div style={wrapRow}>
          <input
            style={{ ...input, flex: '1 1 280px' }}
            value={dest}
            onChange={(event) => setDest(event.currentTarget.value)}
            placeholder={t('libraryExportDest')}
            aria-label={t('libraryExportDest')}
          />
          <button style={button} onClick={() => void browse()} disabled={busy}>
            {t('libraryExportBrowse')}
          </button>
        </div>
        {result ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span style={{ fontSize: uiFont(12.5), fontWeight: 600 }}>{t('libraryExportDone')}</span>
            <span style={mono}>{result.path}</span>
            <span style={hint}>
              {t('libraryExportSize')}: {formatBytes(result.bytes)} · {result.books}{' '}
              {t('settingsLibraryBooks')}
            </span>
            {result.activeSessions > 0 ? <span style={warn}>{t('libraryExportActive')}</span> : null}
            {result.warnings.length > 0 ? (
              <div style={warn}>
                {result.warnings.map((line) => (
                  <div key={line}>· {line}</div>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
        {error ? <div style={errorText}>{error}</div> : null}
        <div style={wrapRow}>
          <span style={spacer} />
          <button style={button} onClick={onClose} disabled={busy}>
            {t('libraryExportClose')}
          </button>
          <button style={primary} disabled={busy} onClick={() => void run()}>
            {busy ? t('libraryExportRunning') : result ? t('libraryExportReRun') : t('libraryExportRun')}
          </button>
        </div>
      </div>
    </div>
  )
}

/* --------------------------------- import -------------------------------- */

function ImportDialog({
  ctx,
  onClose,
  onRefresh,
}: {
  ctx: ClientContext
  onClose: () => void
  onRefresh: () => Promise<void>
}) {
  const t = useTranslate(ctx)
  const [file, setFile] = React.useState<{ name: string; size: number } | null>(null)
  const [uploadId, setUploadId] = React.useState<string | null>(null)
  const [progress, setProgress] = React.useState<{ done: number; total: number } | null>(null)
  const [preview, setPreview] = React.useState<LibraryImportPreview | null>(null)
  const [selected, setSelected] = React.useState<Set<string>>(new Set())
  const [replace, setReplace] = React.useState<Set<string>>(new Set())
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [result, setResult] = React.useState<LibraryImportResult | null>(null)
  const committed = React.useRef(false)
  const trapped = useFocusTrap<HTMLDivElement>(true, () => {
    if (!busy) close()
  })

  const close = (): void => {
    if (uploadId && !committed.current) void api.discardUpload(uploadId).catch(() => undefined)
    onClose()
  }

  const take = async (picked: File | undefined): Promise<void> => {
    if (!picked) return
    if (picked.size > LIBRARY_PACKAGE_MAX_BYTES) {
      setError(t('libraryImportTooBig'))
      return
    }
    if (uploadId) void api.discardUpload(uploadId).catch(() => undefined)
    committed.current = false
    setFile({ name: picked.name, size: picked.size })
    setUploadId(null)
    setPreview(null)
    setResult(null)
    setSelected(new Set())
    setReplace(new Set())
    setError(null)
    setProgress({ done: 0, total: Math.ceil(picked.size / (2 * 1024 * 1024)) })
    let id: string | null = null
    try {
      id = await uploadBlob(picked, {
        kind: 'library',
        onProgress: (next) => setProgress(next),
      })
      setUploadId(id)
      const next = await api.libraryImportPreview(id)
      setPreview(next)
      setSelected(new Set(next.books.filter((book) => !book.conflict && !book.busy).map((book) => book.id)))
    } catch (cause) {
      setProgress(null)
      setError(messageOf(cause))
      if (id) void api.discardUpload(id).catch(() => undefined)
      setUploadId(null)
    }
  }

  const eligible = (preview?.books ?? []).filter((book) => !book.busy && !book.conflict)
  const pendingReplace = (preview?.books ?? []).some(
    (book) => selected.has(book.id) && book.conflict && !replace.has(book.id),
  )
  const toggle = (id: string): void => {
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(id)) {
        next.delete(id)
        setReplace((old) => {
          const without = new Set(old)
          without.delete(id)
          return without
        })
      } else {
        next.add(id)
      }
      return next
    })
  }

  const toggleReplace = (id: string): void => {
    setReplace((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const commit = async (only?: string[]): Promise<void> => {
    if (!uploadId || !preview) return
    const ids = only ?? [...selected]
    if (ids.length === 0) {
      setError(t('libraryImportNoSelection'))
      return
    }
    setBusy(true)
    setError(null)
    try {
      const next = await api.libraryImportCommit({
        uploadId,
        import: ids,
        replace: [...replace].filter((id) => ids.includes(id)),
      })
      setResult(next)
      committed.current = next.failed.length === 0
      await onRefresh()
    } catch (cause) {
      setError(messageOf(cause))
    } finally {
      setBusy(false)
    }
  }

  const retry = (): void => {
    if (!result) return
    const ids = result.failed.map((entry) => entry.id).filter((id) => id !== 'library/skeleton')
    if (ids.length === 0) {
      setError(t('libraryImportRetryEmpty'))
      return
    }
    void commit(ids)
  }

  const titleOf = (id: string): string =>
    preview?.books.find((book) => book.id === id)?.title ?? id

  return (
    <div
      style={dialogOverlay}
      onClick={() => {
        if (!busy) close()
      }}
    >
      <div
        ref={trapped}
        style={cardWide}
        role="dialog"
        aria-modal="true"
        aria-label={t('libraryImportTitle')}
        onClick={(event) => event.stopPropagation()}
      >
        {head(t('libraryImportTitle'), close, t('libraryImportClose'), busy)}
        <span style={hint}>{t('libraryImportHint')}</span>

        {file === null ? (
          <label
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
              padding: '26px 20px',
              borderRadius: 12,
              border: '1px dashed var(--mt-line-2)',
              background: 'var(--mt-bg)',
              cursor: 'pointer',
              textAlign: 'center',
            }}
          >
            <div style={{ fontSize: uiFont(13.5), fontWeight: 600 }}>＋ {t('libraryImportPick')}</div>
            <div style={hint}>{t('libraryImportHint')}</div>
            <input
              type="file"
              accept=".zip,application/zip"
              style={{ display: 'none' }}
              onChange={(event) => {
                const picked = event.currentTarget.files?.[0]
                event.currentTarget.value = ''
                void take(picked)
              }}
            />
          </label>
        ) : (
          <div style={wrapRow}>
            <span style={{ fontSize: uiFont(12.5) }}>{file.name}</span>
            <span style={metaText}>{formatBytes(file.size)}</span>
            {progress ? (
              <span style={metaText}>
                {t('libraryImportUploading')} {progress.done}/{progress.total}
              </span>
            ) : null}
            <span style={spacer} />
            <label style={{ ...button, display: 'inline-flex', alignItems: 'center' }}>
              {t('libraryImportRepick')}
              <input
                type="file"
                accept=".zip,application/zip"
                style={{ display: 'none' }}
                onChange={(event) => {
                  const picked = event.currentTarget.files?.[0]
                  event.currentTarget.value = ''
                  void take(picked)
                }}
              />
            </label>
          </div>
        )}

        {preview ? (
          <>
            <div style={metaText}>
              <span>
                {t('libraryImportFormat')}: v{preview.formatVersion}
              </span>
              <span>
                {t('libraryImportTotal')} {preview.totalBooks} {t('libraryImportBooksUnit')}
              </span>
              <span>{formatBytes(preview.totalBytes)}</span>
              {preview.createdAt ? (
                <span>
                  {t('libraryImportCreatedAt')} {preview.createdAt.slice(0, 10)}
                </span>
              ) : null}
            </div>
            <span style={hint}>
              {preview.skeleton === 'install' ? t('librarySkeletonInstall') : t('librarySkeletonKeep')}
            </span>
            <div style={wrapRow}>
              <button
                style={button}
                onClick={() => setSelected(new Set(eligible.map((book) => book.id)))}
              >
                {t('libraryImportAll')}
              </button>
              <button style={button} onClick={() => setSelected(new Set())}>
                {t('libraryImportNone')}
              </button>
              <span style={metaText}>
                {selected.size} {t('libraryImportSelected')}
              </span>
            </div>
            {preview.books.length === 0 ? <span style={hint}>{t('libraryImportEmpty')}</span> : null}
            {pendingReplace ? <span style={warn}>{t('libraryImportReplace')}</span> : null}
            <div style={table}>
              {preview.books.map((book, index) => {
                const checked = selected.has(book.id)
                const status = book.busy
                  ? t('libraryImportBusy')
                  : book.conflict
                    ? `${t('libraryImportConflict')}${book.existingTitle ? `: ${book.existingTitle}` : ''}`
                    : book.sameTitleAs
                      ? `${t('libraryImportConflict')}: ${book.sameTitleAs}`
                      : '—'
                return (
                  <div key={book.id} className="motai-lib-import-row" data-book-id={book.id} style={grid(index)}>
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={busy || book.busy}
                      onChange={() => toggle(book.id)}
                      aria-label={book.title}
                    />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {book.title}
                      </div>
                      <div style={metaText}>
                        {book.author || '—'} · {book.chapters === null ? '—' : `${book.chapters} ${t('chaptersUnit')}`}
                        {book.words === null ? '' : ` · ${formatCount(book.words)} ${t('wordsUnit')}`}
                      </div>
                    </div>
                    <span style={metaText}>{formatBytes(book.bytes)}</span>
                    <span style={metaText}>{book.id}</span>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                      <span style={{ ...metaText, whiteSpace: 'normal' }}>{status}</span>
                      {book.conflict && checked ? (
                        <label style={{ ...hint, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <input
                            type="checkbox"
                            checked={replace.has(book.id)}
                            disabled={busy || book.busy}
                            onChange={() => toggleReplace(book.id)}
                          />
                          {t('libraryImportReplace')}
                        </label>
                      ) : null}
                    </div>
                  </div>
                )
              })}
            </div>
            {preview.warnings.length > 0 ? (
              <div style={warn}>
                {preview.warnings.map((line) => (
                  <div key={line}>· {line}</div>
                ))}
              </div>
            ) : null}
          </>
        ) : file && progress ? (
          <span style={hint}>{t('loading')}</span>
        ) : null}

        {result ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span style={{ fontSize: uiFont(12.5), fontWeight: 600 }}>{t('libraryImportResult')}</span>
            <span style={metaText}>
              {t('libraryImportImported')}: {result.imported.length} · {t('libraryImportReplaced')}:{' '}
              {result.replaced.length} · {t('libraryImportSkipped')}: {result.skipped.length}
            </span>
            {result.imported.length > 0 ? (
              <span style={hint}>{result.imported.map(titleOf).join(' · ')}</span>
            ) : null}
            {result.trashDir ? (
              <span style={warn}>
                {t('libraryTrashAt')}: <span style={mono}>{result.trashDir}</span>
              </span>
            ) : null}
            {result.failed.length > 0 ? (
              <div style={warn}>
                {result.failed.map((entry) => (
                  <div key={entry.id}>
                    · {entry.id}: [{entry.code}] {entry.message}
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}

        {error ? <div style={errorText}>{error}</div> : null}
        <div style={wrapRow}>
          <span style={spacer} />
          {result && result.failed.length > 0 ? (
            <button style={button} onClick={retry} disabled={busy}>
              {t('libraryImportRetry')}
            </button>
          ) : null}
          {result && result.failed.length === 0 ? (
            <button
              style={button}
              onClick={() => {
                void onRefresh()
                onClose()
              }}
            >
              {t('libraryImportRefresh')}
            </button>
          ) : null}
          <button style={button} onClick={close} disabled={busy}>
            {t('libraryImportClose')}
          </button>
          <button
            style={primary}
            disabled={busy || !preview || selected.size === 0 || pendingReplace}
            onClick={() => void commit()}
          >
            {busy ? t('libraryImportRunning') : t('libraryImportRun')}
          </button>
        </div>
      </div>
    </div>
  )
}

