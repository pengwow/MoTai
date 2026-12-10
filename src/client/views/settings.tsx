/**
 * Settings view (v0.3 §11.4): the handful of knobs that actually change behaviour,
 * stored in `<libraryRoot>/.motai/state.json` (this bundle has no `Config` export, so
 * there is no profile-level schema to render).
 *
 * Every number here is clamped by the Host on read and on save; the inputs show the
 * value that came back, so a rejected value visibly snaps to the legal range.
 */
import * as React from 'react'
import type { Appearance } from '../appearance'
import type {
  HealthReport,
  ModelCatalogView,
  MotaiModelSelection,
  MotaiSettings,
  MotaiState,
} from '../../core/types'
import { api, messageOf } from '../api'
import { useTranslate, type ClientContext } from '../ctx'
import { ModelField } from '../model'
import {
  button,
  hint,
  input,
  label,
  linkButton,
  pageTitle,
  primary,
  row,
  select,
  spacer,
  uiFont,
} from '../styles'
import { AppearanceSection } from './appearance'
import { LibrarySection } from './library'
import { SkeletonPage } from './skeleton'

export interface SettingsViewProps {
  ctx: ClientContext
  settings: MotaiSettings | null
  health: HealthReport | null
  state: MotaiState | null
  appearance: Appearance
  onAppearanceChange: (patch: Partial<Appearance>) => void
  onSaved: (settings: MotaiSettings) => void
  onLibraryChanged: (health: HealthReport, state: MotaiState) => void
  onError: (message: string) => void
  /** Back to the shelf. Settings used to be a dead end (no way out but the top bar). */
  onBack: () => void
}

const page: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 16,
  maxWidth: 1280,
  margin: '0 auto',
}
const section: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 12,
  padding: 16,
  borderRadius: 12,
  border: '1px solid var(--mt-line)',
  background: 'var(--mt-surface)',
}
const SETTINGS_CSS = `
.motai-set-field { display: grid; grid-template-columns: 190px minmax(0, 380px); gap: 12px; align-items: start; }
@media (max-width: 640px) { .motai-set-field { grid-template-columns: 1fr; gap: 6px; } }

/*
 * The cards fill the panel instead of sitting in a fixed-width strip: one column when the
 * panel is narrow, two when there is room. The shell is the container, because a
 * container cannot query itself — \`@container\` only reaches descendants.
 */
.motai-settings-shell { container-type: inline-size; }
.motai-settings-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; align-items: start; }
.motai-settings-card { min-width: 0; }
/*
 * Between the phone breakpoint and the two-column one the card spans the page, so
 * the field row stretches too — capped, or a two-digit input would be half a metre
 * wide. Below 641px the stacked single-column layout wins.
 */
@container (min-width: 641px) and (max-width: 999px) {
  .motai-settings-grid .motai-set-field { grid-template-columns: 190px minmax(0, 1fr); }
  .motai-settings-grid .motai-set-field > :last-child { max-width: 520px; }
}
@container (min-width: 1000px) {
  .motai-settings-grid {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    grid-template-areas:
      'general model'
      'skeleton library'
      'version library';
  }
  .motai-settings-general { grid-area: general; }
  .motai-settings-model { grid-area: model; }
  .motai-settings-skeleton { grid-area: skeleton; }
  .motai-settings-library { grid-area: library; }
  .motai-settings-version { grid-area: version; }
}
`
const control: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 5 }
const mono: React.CSSProperties = {
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  fontSize: uiFont(12),
  color: 'var(--mt-text-2)',
  wordBreak: 'break-all',
}

export function SettingsView({
  ctx,
  settings,
  health,
  state,
  appearance,
  onAppearanceChange,
  onSaved,
  onLibraryChanged,
  onError,
  onBack,
}: SettingsViewProps) {
  const t = useTranslate(ctx)
  const [autosave, setAutosave] = React.useState('')
  const [budgetKb, setBudgetKb] = React.useState('')
  const [format, setFormat] = React.useState<'md' | 'txt'>('md')
  const [perTurn, setPerTurn] = React.useState(true)
  const [catalog, setCatalog] = React.useState<ModelCatalogView | null>(null)
  const [defaultModel, setDefaultModel] = React.useState<MotaiModelSelection | null>(null)
  const [busy, setBusy] = React.useState(false)
  const [saved, setSaved] = React.useState(false)
  /** The page swaps to its sub-pages in place; the panel's own view stays `settings`. */
  const [sub, setSub] = React.useState<'main' | 'skeleton'>('main')

  /**
   * The catalog is read once: it describes the profile's providers, and the only
   * thing that changes it during a visit is a credential or provider edit, which
   * is a different page in the Host's own settings.
   */
  React.useEffect(() => {
    let live = true
    void api
      .models()
      .then((next) => {
        if (!live) return
        setCatalog(next)
        setDefaultModel(next.default)
      })
      .catch((cause: unknown) => {
        if (live) onError(messageOf(cause))
      })
    return () => {
      live = false
    }
  }, [onError])

  React.useEffect(() => {
    if (!settings) return
    setAutosave(String(settings.autosaveMs))
    setBudgetKb(String(Math.round(settings.contextBudgetBytes / 1024)))
    setFormat(settings.defaultExportFormat)
    setPerTurn(settings.snapshotPerTurn)
    // Do not clear `saved` here: `onSaved` feeds the freshly written settings back
    // in, and resetting on that prop change erased the confirmation the instant it
    // appeared. Every editable field clears it on change instead.
  }, [settings])

  /** Throws on failure so the library dialog can show it beside its own action. */
  const persist = async (): Promise<void> => {
    setBusy(true)
    try {
      const next = await api.saveSettings({
        autosaveMs: Number(autosave),
        contextBudgetBytes: Math.round(Number(budgetKb) * 1024),
        defaultExportFormat: format,
        snapshotPerTurn: perTurn,
        // Only once the catalog answered: sending `null` while it is still loading
        // would read as "clear the default" and quietly wipe the saved one.
        ...(catalog ? { defaultModel } : {}),
      })
      onSaved(next)
      setSaved(true)
    } finally {
      setBusy(false)
    }
  }

  const save = async (): Promise<void> => {
    try {
      await persist()
    } catch (cause) {
      onError(messageOf(cause))
    }
  }

  const savedModel = settings?.defaultModel ?? null
  const dirty =
    settings !== null &&
    (Number(autosave) !== settings.autosaveMs ||
      Math.round(Number(budgetKb) * 1024) !== settings.contextBudgetBytes ||
      format !== settings.defaultExportFormat ||
      perTurn !== settings.snapshotPerTurn ||
      (catalog !== null &&
        (defaultModel?.provider !== savedModel?.provider ||
          defaultModel?.model !== savedModel?.model ||
          (defaultModel?.reasoningEffort ?? null) !== (savedModel?.reasoningEffort ?? null))))

  if (!settings) return <div className="motai-page" style={hint}>{t('loading')}</div>

  if (sub === 'skeleton') {
    return <SkeletonPage ctx={ctx} onBack={() => setSub('main')} onError={onError} />
  }

  return (
    <div className="motai-page" style={page}>
      <style>{SETTINGS_CSS}</style>
      <button style={{ ...linkButton, alignSelf: 'flex-start' }} onClick={onBack}>
        ← {t('backToShelf')}
      </button>
      <h1 className="motai-title" style={pageTitle}>
        {t('settingsTitle')}
      </h1>

      <div className="motai-settings-shell">
        <div className="motai-settings-grid">
          <div className="motai-settings-card motai-settings-general" style={section}>
            <AppearanceSection ctx={ctx} value={appearance} onChange={onAppearanceChange} />
          </div>

          <div className="motai-settings-card motai-settings-model" style={section}>
            <div className="motai-set-field">
              <span style={label}>{t('settingsModel')}</span>
              <div style={control}>
                <ModelField
                  catalog={catalog}
                  value={defaultModel}
                  t={t}
                  onChange={(selection) => {
                    setDefaultModel(selection)
                    setSaved(false)
                  }}
                />
                <span style={hint}>{t('settingsModelHint')}</span>
                {catalog && catalog.failures.length > 0 ? (
                  <span style={{ ...hint, color: 'var(--mt-error)' }}>
                    {catalog.failures.map((failure) => `${failure.name}: ${failure.message}`).join(' · ')}
                  </span>
                ) : null}
              </div>
            </div>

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

          <div className="motai-settings-card motai-settings-skeleton" style={section}>
            <div className="motai-set-field">
              <span style={label}>{t('settingsSkeleton')}</span>
              <div style={control}>
                <div style={row}>
                  <button style={button} onClick={() => setSub('skeleton')}>
                    {t('settingsSkeletonOpen')}
                  </button>
                </div>
                <span style={hint}>{t('settingsSkeletonHint')}</span>
              </div>
            </div>
          </div>

          <div className="motai-settings-card motai-settings-library">
            <LibrarySection
              ctx={ctx}
              health={health}
              state={state}
              dirty={dirty}
              onSave={persist}
              onChanged={onLibraryChanged}
              onError={onError}
            />
          </div>

          <div className="motai-settings-card motai-settings-version" style={section}>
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
      </div>
    </div>
  )
}
