/**
 * Settings view (v0.3 §11.4): the handful of knobs that actually change behaviour,
 * stored in `<libraryRoot>/.motai/state.json` (this bundle has no `Config` export, so
 * there is no profile-level schema to render).
 *
 * Every number here is clamped by the Host on read and on save; the inputs show the
 * value that came back, so a rejected value visibly snaps to the legal range.
 */
import * as React from 'react'
import type { HealthReport, MotaiSettings } from '../../core/types'
import { api, messageOf } from '../api'
import { useTranslate, type ClientContext } from '../ctx'

export interface SettingsViewProps {
  ctx: ClientContext
  settings: MotaiSettings | null
  health: HealthReport | null
  onSaved: (settings: MotaiSettings) => void
  onError: (message: string) => void
}

const page: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 16,
  padding: '22px 26px 36px',
  maxWidth: 720,
}
const h1: React.CSSProperties = { margin: 0, fontSize: 20, fontWeight: 600, letterSpacing: 0.2 }
const section: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 12,
  padding: 16,
  borderRadius: 12,
  border: '1px solid var(--dsw-alias-border-l1)',
  background: 'var(--dsw-alias-bg-layer-1)',
}
const SETTINGS_CSS = `
.motai-set-field { display: grid; grid-template-columns: 190px 1fr; gap: 12px; align-items: start; }
@media (max-width: 640px) { .motai-set-field { grid-template-columns: 1fr; gap: 6px; } }
`
const label: React.CSSProperties = { fontSize: 12.5, fontWeight: 600, paddingTop: 6 }
const hint: React.CSSProperties = {
  fontSize: 11.5,
  color: 'var(--dsw-alias-label-tertiary)',
  lineHeight: 1.7,
}
const control: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 5 }
const input: React.CSSProperties = {
  width: 110,
  height: 30,
  padding: '0 10px',
  fontSize: 12.5,
  borderRadius: 9,
  border: '1px solid var(--dsw-alias-border-l2)',
  background: 'var(--dsw-alias-bg-base)',
  color: 'var(--dsw-alias-label-primary)',
  font: 'inherit',
}
const select: React.CSSProperties = { ...input, width: 190, paddingRight: 6 }
const row: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 8 }
const spacer: React.CSSProperties = { flex: '1 1 auto' }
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
const mono: React.CSSProperties = {
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  fontSize: 12,
  color: 'var(--dsw-alias-label-secondary)',
  wordBreak: 'break-all',
}

export function SettingsView({ ctx, settings, health, onSaved, onError }: SettingsViewProps) {
  const t = useTranslate(ctx)
  const [autosave, setAutosave] = React.useState('')
  const [budgetKb, setBudgetKb] = React.useState('')
  const [format, setFormat] = React.useState<'md' | 'txt'>('md')
  const [perTurn, setPerTurn] = React.useState(true)
  const [busy, setBusy] = React.useState(false)
  const [saved, setSaved] = React.useState(false)

  React.useEffect(() => {
    if (!settings) return
    setAutosave(String(settings.autosaveMs))
    setBudgetKb(String(Math.round(settings.contextBudgetBytes / 1024)))
    setFormat(settings.defaultExportFormat)
    setPerTurn(settings.snapshotPerTurn)
    setSaved(false)
  }, [settings])

  const save = async (): Promise<void> => {
    setBusy(true)
    try {
      const next = await api.saveSettings({
        autosaveMs: Number(autosave),
        contextBudgetBytes: Math.round(Number(budgetKb) * 1024),
        defaultExportFormat: format,
        snapshotPerTurn: perTurn,
      })
      onSaved(next)
      setSaved(true)
    } catch (cause) {
      onError(messageOf(cause))
    } finally {
      setBusy(false)
    }
  }

  if (!settings) return <div style={{ ...hint, padding: '22px 26px' }}>{t('loading')}</div>

  return (
    <div style={page}>
      <style>{SETTINGS_CSS}</style>
      <h1 style={h1}>{t('settingsTitle')}</h1>

      <div style={section}>
        <div className="motai-set-field">
          <span style={label}>{t('settingsAutosave')}</span>
          <div style={control}>
            <input
              style={input}
              inputMode="numeric"
              value={autosave}
              onChange={(event) => {
                setAutosave(event.target.value)
                setSaved(false)
              }}
            />
            <span style={hint}>{t('settingsAutosaveHint')}</span>
          </div>
        </div>

        <div className="motai-set-field">
          <span style={label}>{t('settingsBudget')}</span>
          <div style={control}>
            <input
              style={input}
              inputMode="numeric"
              value={budgetKb}
              onChange={(event) => {
                setBudgetKb(event.target.value)
                setSaved(false)
              }}
            />
            <span style={hint}>{t('settingsBudgetHint')}</span>
          </div>
        </div>

        <div className="motai-set-field">
          <span style={label}>{t('settingsExportFormat')}</span>
          <div style={control}>
            <select
              style={select}
              value={format}
              onChange={(event) => {
                setFormat(event.currentTarget.value === 'txt' ? 'txt' : 'md')
                setSaved(false)
              }}
            >
              <option value="md">{t('settingsFormatMd')}</option>
              <option value="txt">{t('settingsFormatTxt')}</option>
            </select>
            <span style={hint}>{t('settingsFormatHint')}</span>
          </div>
        </div>

        <div className="motai-set-field">
          <span style={label}>{t('settingsSnapshotPerTurn')}</span>
          <div style={control}>
            <label style={row}>
              <input
                type="checkbox"
                checked={perTurn}
                onChange={(event) => {
                  setPerTurn(event.currentTarget.checked)
                  setSaved(false)
                }}
              />
              <span style={hint}>{t('settingsSnapshotPerTurnHint')}</span>
            </label>
          </div>
        </div>

        <div style={row}>
          <span style={spacer} />
          {saved ? <span style={hint}>{t('settingsSaved')}</span> : null}
          <button style={primary} disabled={busy} onClick={() => void save()}>
            {busy ? t('loading') : t('settingsSave')}
          </button>
        </div>
      </div>

      <div style={section}>
        <div className="motai-set-field">
          <span style={label}>{t('settingsLibraryRoot')}</span>
          <div style={control}>
            <span style={mono}>{health?.libraryRoot ?? '—'}</span>
            <span style={hint}>{t('settingsLibraryHint')}</span>
          </div>
        </div>
        <div className="motai-set-field">
          <span style={label}>{t('settingsVersion')}</span>
          <div style={control}>
            <span style={mono}>{health ? `v${health.version}` : '—'}</span>
            <span style={hint}>
              {t('settingsCapabilities')}:{' '}
              {health
                ? Object.entries(health.capabilities)
                    .filter(([, ok]) => ok)
                    .map(([name]) => name)
                    .join(' · ') || '—'
                : '—'}
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}
