/**
 * Bulk lore import dialog: paste a cast sheet (CSV) or a JSON export, pick a group,
 * and see how many entries landed. Parsing happens on the Host so the same code
 * backs the `motai_lore` tool.
 */
import * as React from 'react'
import type { LoreImportResult } from '../../core/types'
import { api, messageOf } from '../api'
import type { Translate } from '../ctx'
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
  primary,
  row,
  spacer,
  textarea,
} from '../styles'

export interface LoreImportDialogProps {
  bookId: string
  t: Translate
  defaultGroup: string
  onClose: () => void
  onImported: () => void
  onError: (message: string) => void
}

export function LoreImportDialog({
  bookId,
  t,
  defaultGroup,
  onClose,
  onImported,
  onError,
}: LoreImportDialogProps) {
  const [text, setText] = React.useState('')
  const [group, setGroup] = React.useState(defaultGroup)
  const [overwrite, setOverwrite] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [result, setResult] = React.useState<LoreImportResult | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const trapped = useFocusTrap<HTMLDivElement>(true, () => {
    if (!busy) onClose()
  })

  const pick = async (file: File | undefined): Promise<void> => {
    if (!file) return
    try {
      setText(await file.text())
      setError(null)
    } catch (cause) {
      setError(messageOf(cause))
    }
  }

  const run = async (): Promise<void> => {
    if (text.trim().length === 0) return
    setBusy(true)
    setError(null)
    try {
      const imported = await api.importLore({
        bookId,
        content: text,
        format: 'auto',
        ...(group.trim().length > 0 ? { group: group.trim() } : {}),
        mode: overwrite ? 'overwrite' : 'skip',
      })
      setResult(imported)
      onImported()
    } catch (cause) {
      const message = messageOf(cause)
      setError(message)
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
        aria-label={t('loreImportTitle')}
      >
        <h2 style={dialogTitle}>{t('loreImportTitle')}</h2>
        <span style={hint}>{t('loreImportHint')}</span>
        <textarea
          style={{ ...textarea, minHeight: 180, fontFamily: 'ui-monospace, monospace' }}
          value={text}
          placeholder={'name,aliases,level,group,content\n江烬,"阿烬,小烬",full,人物,故事的叙述者。'}
          onChange={(event) => {
            setText(event.currentTarget.value)
            setResult(null)
          }}
        />
        <div style={{ ...row, flexWrap: 'wrap' }}>
          <label style={{ ...button, display: 'inline-flex', alignItems: 'center', cursor: 'pointer' }}>
            {t('loreImportPick')}
            <input
              type="file"
              accept=".csv,.json,text/csv,application/json"
              style={{ display: 'none' }}
              onChange={(event) => {
                const file = event.currentTarget.files?.[0]
                event.currentTarget.value = ''
                void pick(file)
              }}
            />
          </label>
          <span style={label}>{t('loreImportGroup')}</span>
          <input
            style={{ ...input, width: 130 }}
            value={group}
            onChange={(event) => setGroup(event.currentTarget.value)}
          />
          <label style={{ ...label, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <input
              type="checkbox"
              checked={overwrite}
              onChange={(event) => setOverwrite(event.currentTarget.checked)}
            />
            {t('loreImportOverwrite')}
          </label>
        </div>

        {result ? (
          <div style={{ ...hint, display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span>
              {t('loreImportDone')} {result.imported + result.overwritten} ·{' '}
              {t('loreImportSkipped')} {result.skipped}
              {result.failed.length > 0
                ? ` · ${t('loreImportFailed')} ${result.failed.length}`
                : ''}
            </span>
            {result.errors.length > 0 ? (
              <span>
                {t('loreImportErrors')}: {result.errors.slice(0, 5).join('；')}
              </span>
            ) : null}
            {result.failed.length > 0 ? (
              <span>
                {result.failed
                  .slice(0, 5)
                  .map((item) => `${item.name}: ${item.reason}`)
                  .join('；')}
              </span>
            ) : null}
          </div>
        ) : text.trim().length === 0 ? (
          <span style={hint}>{t('loreImportEmpty')}</span>
        ) : null}

        {error ? <span style={errorText}>{error}</span> : null}

        <div style={row}>
          <span style={spacer} />
          <button style={button} onClick={onClose} disabled={busy}>
            {t('cancel')}
          </button>
          <button
            style={primary}
            disabled={busy || text.trim().length === 0}
            onClick={() => void run()}
          >
            {busy ? t('loading') : t('loreImportRun')}
          </button>
        </div>
      </div>
    </div>
  )
}
