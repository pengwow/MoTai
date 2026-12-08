/**
 * Import dialog (v0.3 §7.5): pick a manuscript, preview how a split rule cuts it,
 * then commit. The server re-splits on commit with the rule the preview used, so
 * what the table shows is what lands on disk.
 */
import * as React from 'react'
import type { ImportPatternId, ImportPreview } from '../../core/types'
import { IMPORT_CHUNK_BYTES, IMPORT_MAX_BYTES } from '../../core/types'
import { formatCount } from '../../core/words'
import { api, messageOf } from '../api'
import { useLocaleId, useTranslate, type ClientContext } from '../ctx'

export interface ImportDialogProps {
  ctx: ClientContext
  onClose: () => void
  onDone: (bookId: string) => void
  onError: (message: string) => void
}

const overlay: React.CSSProperties = {
  position: 'fixed',
  inset: 0,
  zIndex: 40,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: 24,
  background: 'rgba(0,0,0,0.32)',
}
const card: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 12,
  width: 'min(760px, 100%)',
  maxHeight: '86vh',
  overflow: 'auto',
  padding: 20,
  borderRadius: 14,
  border: '1px solid var(--dsw-alias-border-l2)',
  background: 'var(--dsw-alias-bg-layer-1)',
  boxShadow: '0 24px 60px rgba(0,0,0,0.28)',
}
const head: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 10 }
const title: React.CSSProperties = { margin: 0, fontSize: 15.5, fontWeight: 600 }
const spacer: React.CSSProperties = { flex: '1 1 auto' }
const closeStyle: React.CSSProperties = {
  border: 'none',
  background: 'transparent',
  color: 'var(--dsw-alias-label-tertiary)',
  fontSize: 16,
  lineHeight: 1,
  cursor: 'pointer',
  padding: 4,
}
const drop: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 6,
  padding: '30px 20px',
  borderRadius: 12,
  border: '1px dashed var(--dsw-alias-border-l2)',
  background: 'var(--dsw-alias-bg-base)',
  cursor: 'pointer',
  textAlign: 'center',
}
const hint: React.CSSProperties = {
  fontSize: 11.5,
  color: 'var(--dsw-alias-label-tertiary)',
  lineHeight: 1.7,
}
const row: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }
const label: React.CSSProperties = { fontSize: 12, color: 'var(--dsw-alias-label-secondary)' }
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
const select: React.CSSProperties = { ...input, height: 30, paddingRight: 6 }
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
const metaLine: React.CSSProperties = {
  fontSize: 11.5,
  color: 'var(--dsw-alias-label-tertiary)',
  display: 'flex',
  gap: 10,
  flexWrap: 'wrap',
}
const warn: React.CSSProperties = {
  fontSize: 11.5,
  lineHeight: 1.6,
  color: 'var(--dsw-alias-label-secondary)',
  borderLeft: '2px solid var(--dsw-alias-border-l2)',
  paddingLeft: 8,
}
const table: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  borderRadius: 10,
  border: '1px solid var(--dsw-alias-border-l1)',
  overflow: 'hidden',
}
const tr = (index: number): React.CSSProperties => ({
  display: 'grid',
  gridTemplateColumns: '46px minmax(120px, 1fr) 64px 2fr',
  gap: 10,
  alignItems: 'baseline',
  padding: '7px 10px',
  fontSize: 12,
  background: index % 2 === 1 ? 'var(--dsw-alias-bg-layer-2)' : 'transparent',
})
const cellMuted: React.CSSProperties = {
  color: 'var(--dsw-alias-label-tertiary)',
  fontSize: 11.5,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
}
const errorLine: React.CSSProperties = { fontSize: 12, color: 'var(--dsw-alias-state-error)' }

function titleFromFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? name
  const stripped = base.replace(/\.(txt|md|markdown|text)$/i, '').trim()
  return stripped.length > 0 ? stripped.slice(0, 60) : ''
}

function readBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('read failed'))
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : ''
      const comma = result.indexOf(',')
      resolve(comma >= 0 ? result.slice(comma + 1) : result)
    }
    reader.readAsDataURL(blob)
  })
}

/** Lower-case alphanumeric, 8–40 chars: the id the Host validates. */
function newUploadId(): string {
  const rand = (): string => Math.random().toString(36).slice(2, 10)
  return `${Date.now().toString(36)}${rand()}${rand()}`.replace(/[^a-z0-9]/g, '').slice(0, 40)
}

function sizeLabel(bytes: number, locale: 'zh' | 'en'): string {
  const mb = bytes / (1024 * 1024)
  if (mb >= 1) return `${mb.toFixed(mb >= 10 ? 0 : 1)} MB`
  const kb = Math.max(1, Math.round(bytes / 1024))
  return locale === 'en' ? `${kb} KB` : `${kb} KB`
}

export function ImportDialog({ ctx, onClose, onDone, onError }: ImportDialogProps) {
  const t = useTranslate(ctx)
  const locale = useLocaleId(ctx)
  const [file, setFile] = React.useState<{ name: string; size: number } | null>(null)
  const [uploadId, setUploadId] = React.useState<string | null>(null)
  const [progress, setProgress] = React.useState<{ done: number; total: number } | null>(null)
  const committed = React.useRef(false)
  const [preview, setPreview] = React.useState<ImportPreview | null>(null)
  const [patternId, setPatternId] = React.useState<ImportPatternId>('cn')
  const [volumes, setVolumes] = React.useState(true)
  const [bookTitle, setBookTitle] = React.useState('')
  const [author, setAuthor] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [reading, setReading] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  // Re-run the preview whenever the file or the split rule changes: that is the
  // whole point of "导入不猜结构".
  React.useEffect(() => {
    if (!file || !uploadId) return
    let cancelled = false
    setReading(true)
    setError(null)
    api
      .previewImport({
        fileName: file.name,
        uploadId,
        patternId,
        volumes,
      })
      .then((result) => {
        if (cancelled) return
        setPreview(result)
      })
      .catch((cause: unknown) => {
        if (cancelled) return
        setPreview(null)
        setError(messageOf(cause))
      })
      .finally(() => {
        if (!cancelled) setReading(false)
      })
    return () => {
      cancelled = true
    }
  }, [file, uploadId, patternId, volumes])

  /**
   * Stage the file in `IMPORT_CHUNK_BYTES` slices. A 20 MB manuscript becomes ten
   * requests and the page only ever holds one slice; the Host then hands the whole
   * thing to the splitter as bytes.
   */
  const take = async (picked: File | undefined): Promise<void> => {
    if (!picked) return
    if (picked.size === 0) {
      setError(t('importNoChapters'))
      return
    }
    if (picked.size > IMPORT_MAX_BYTES) {
      setError(t('importTooBig'))
      return
    }
    setError(null)
    // Re-picking strands the previous staged bytes; drop them rather than wait for the sweep.
    if (uploadId) void api.discardUpload(uploadId).catch(() => undefined)
    const id = newUploadId()
    const total = Math.ceil(picked.size / IMPORT_CHUNK_BYTES)
    setFile({ name: picked.name, size: picked.size })
    setUploadId(null)
    setPreview(null)
    setBookTitle(titleFromFileName(picked.name))
    setPatternId('cn')
    setVolumes(true)
    setProgress({ done: 0, total })
    try {
      for (let index = 0; index < total; index += 1) {
        const slice = picked.slice(index * IMPORT_CHUNK_BYTES, (index + 1) * IMPORT_CHUNK_BYTES)
        const base64 = await readBase64(slice)
        await api.uploadChunk({ uploadId: id, index, contentBase64: base64 })
        setProgress({ done: index + 1, total })
      }
      setUploadId(id)
    } catch (cause) {
      setProgress(null)
      setFile(null)
      void api.discardUpload(id).catch(() => undefined)
      setError(messageOf(cause))
    }
  }

  const close = (): void => {
    if (uploadId && !committed.current) {
      void api.discardUpload(uploadId).catch(() => undefined)
    }
    onClose()
  }

  const commit = async (): Promise<void> => {
    if (!file || !uploadId || !preview || preview.chapterCount === 0) return
    setBusy(true)
    try {
      const result = await api.importBook({
        title:
          bookTitle.trim().length > 0
            ? bookTitle.trim()
            : t('importTitleFallback'),
        author: author.trim() || undefined,
        fileName: file.name,
        uploadId,
        patternId: preview.patternId,
        volumes,
        locale,
      })
      committed.current = true
      onDone(result.book.id)
    } catch (cause) {
      setError(messageOf(cause))
      onError(messageOf(cause))
    } finally {
      setBusy(false)
    }
  }

  // Escape closes when nothing is in flight; the dialog takes focus on mount so Tab
  // does not walk into the shelf behind the overlay.
  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      if (busy) return
      event.preventDefault()
      close()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })

  const pid = `motai-import-file`

  return (
    <div
      style={overlay}
      onClick={() => {
        if (!busy) close()
      }}
    >
      <div
        style={card}
        role="dialog"
        aria-modal="true"
        aria-labelledby="motai-import-title"
        tabIndex={-1}
        ref={(element) => element?.focus()}
        onClick={(event) => event.stopPropagation()}
      >
        <div style={head}>
          <h2 id="motai-import-title" style={title}>
            {t('importTitle')}
          </h2>
          <span style={spacer} />
          <button style={closeStyle} onClick={close} aria-label={t('cancel')} disabled={busy}>
            ×
          </button>
        </div>

        {file === null ? (
          <label
            style={drop}
            htmlFor={pid}
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault()
              void take(event.dataTransfer.files?.[0])
            }}
          >
            <div style={{ fontSize: 13.5, fontWeight: 600 }}>＋ {t('importPick')}</div>
            <div style={hint}>{t('importHint')}</div>
            <input
              id={pid}
              type="file"
              accept=".txt,.md,.markdown,.text,text/plain,text/markdown"
              style={{ display: 'none' }}
              onChange={(event) => {
                const picked = event.currentTarget.files?.[0]
                event.currentTarget.value = ''
                void take(picked)
              }}
            />
          </label>
        ) : (
          <div style={row}>
            <span style={{ fontSize: 12.5 }}>{file.name}</span>
            <span style={metaLine}>{sizeLabel(file.size, locale)}</span>
            {progress ? (
              <span style={metaLine}>
                {t('importUploading')} {progress.done}/{progress.total}
              </span>
            ) : null}
            <label style={{ ...button, display: 'inline-flex', alignItems: 'center' }}>
              {t('importRepick')}
              <input
                type="file"
                accept=".txt,.md,.markdown,.text,text/plain,text/markdown"
                style={{ display: 'none' }}
                onChange={(event) => {
                  const picked = event.currentTarget.files?.[0]
                  event.currentTarget.value = ''
                  void take(picked)
                }}
              />
            </label>
            <span style={spacer} />
            {reading ? <span style={metaLine}>{t('loading')}</span> : null}
          </div>
        )}

        {preview ? (
          <>
            <div style={metaLine}>
              <span>
                {t('importEncoding')} {preview.encoding}
              </span>
              <span>
                {preview.chapterCount} {t('chaptersUnit')}
              </span>
              {preview.volumeCount > 0 ? (
                <span>
                  {preview.volumeCount} {t('importVolumesUnit')}
                </span>
              ) : null}
              <span>
                {formatCount(preview.words)} {t('wordsUnit')}
              </span>
              {preview.truncated ? <span>{t('importPreviewTruncated')}</span> : null}
            </div>

            <div style={row}>
              <span style={label}>{t('importPattern')}</span>
              <select
                style={select}
                value={patternId}
                onChange={(event) => setPatternId(event.currentTarget.value as ImportPatternId)}
              >
                {preview.patterns.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label[locale]}（{option.sample}）
                  </option>
                ))}
              </select>
              <label style={{ ...label, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <input
                  type="checkbox"
                  checked={volumes}
                  onChange={(event) => setVolumes(event.currentTarget.checked)}
                />
                {t('importVolumes')}
              </label>
            </div>

            <div style={row}>
              <span style={label}>{t('bookTitleLabel')}</span>
              <input
                style={{ ...input, width: 220 }}
                value={bookTitle}
                placeholder={t('bookTitlePlaceholder')}
                onChange={(event) => setBookTitle(event.currentTarget.value)}
              />
              <span style={label}>{t('authorLabel')}</span>
              <input
                style={{ ...input, width: 140 }}
                value={author}
                placeholder={t('authorPlaceholder')}
                onChange={(event) => setAuthor(event.currentTarget.value)}
              />
            </div>

            {preview.warnings.length > 0 ? (
              <div style={warn}>
                {preview.warnings.map((line) => (
                  <div key={line}>· {line}</div>
                ))}
              </div>
            ) : null}

            {preview.chapters.length > 0 ? (
              <div style={table}>
                {preview.chapters.map((chapter) => (
                  <div key={chapter.index} style={tr(chapter.index)}>
                    <span style={cellMuted}>{chapter.index}</span>
                    <span
                      style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                      title={chapter.title}
                    >
                      {chapter.title}
                    </span>
                    <span style={cellMuted}>
                      {chapter.volume.length > 0 ? chapter.volume : '—'}
                    </span>
                    <span style={cellMuted} title={chapter.excerpt}>
                      {chapter.excerpt}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div style={hint}>{t('importNoChapters')}</div>
            )}
          </>
        ) : file ? null : (
          <div style={hint}>{t('importEmpty')}</div>
        )}

        {error ? <div style={errorLine}>{error}</div> : null}

        <div style={row}>
          <span style={spacer} />
          <button style={button} onClick={close} disabled={busy}>
            {t('cancel')}
          </button>
          <button
            style={primary}
            disabled={busy || !uploadId || !preview || preview.chapterCount === 0}
            onClick={() => void commit()}
          >
            {busy ? t('importing') : t('importSubmit')}
          </button>
        </div>
      </div>
    </div>
  )
}
