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
  ImageModelView,
  ImageProviderId,
  ModelCatalogView,
  MotaiModelSelection,
  MotaiSettings,
  MotaiState,
  ShelfModuleId,
} from '../../core/types'
import { api, messageOf } from '../api'
import { seedForProvider } from '../../core/image-model'
import { useTranslate, type ClientContext } from '../ctx'
import { useFocusTrap } from '../focus'
import { useHoverTip } from '../hover-tip'
import { ModelField } from '../model'
import {
  button,
  dialogCard,
  dialogOverlay,
  dialogTitle,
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
import { AppearanceSample, AppearanceSection } from './appearance'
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
/* 书架显示：两列勾选清单，窄了自动回一列。 */
.motai-settings-shelf .motai-set-field { grid-template-columns: 190px minmax(0, 1fr); }
.motai-shelf-mods { display: flex; flex-wrap: wrap; gap: 0 28px; }
.motai-shelf-mod { display: flex; align-items: flex-start; gap: 10px; flex: 1 1 260px; max-width: 360px; padding: 9px 0; border-top: 1px dashed var(--mt-line); }
.motai-shelf-mod input { margin: 2px 0 0; flex: 0 0 auto; accent-color: var(--mt-accent); }
.motai-shelf-mod .motai-shelf-mod-text { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.motai-shelf-mod-name { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; }
.motai-shelf-mod-name label, .motai-shelf-mod-hint { cursor: pointer; }
.motai-shelf-mod b { font-size: uiFont(12.5); font-weight: 500; color: var(--mt-text); }
.motai-shelf-mod small { font-size: uiFont(11); line-height: 1.5; color: var(--mt-text-3); }
.motai-shelf-mod-off b { color: var(--mt-text-3); }
/* 今日字数后面的齿轮：目标配置收进弹窗，设置页不再常驻一张「写作目标」卡。 */
.motai-shelf-mod-gear { display: inline-flex; align-items: center; justify-content: center; width: 22px; height: 22px; margin: -4px 0; padding: 0; border: 0; border-radius: 6px; background: transparent; color: var(--mt-text-3); cursor: pointer; }
.motai-shelf-mod-gear:hover, .motai-shelf-mod-gear:focus-visible { color: var(--mt-accent); background: var(--mt-surface-2); outline: none; box-shadow: 0 0 0 1px var(--mt-accent-line); }
.motai-goal-input { width: 150px; text-align: right; font-variant-numeric: tabular-nums; }
.motai-goal-row { display: flex; align-items: center; gap: 10px; }
.motai-goal-row label { flex: 0 0 88px; font-size: uiFont(12.5); color: var(--mt-text-2); }
.motai-goal-row .motai-goal-input { flex: 1 1 150px; width: auto; min-width: 0; max-width: 170px; }
.motai-goal-error { font-size: uiFont(11.5); line-height: 1.6; color: var(--mt-error); }
.motai-goal-preview { font-size: uiFont(11.5); line-height: 1.7; color: var(--mt-text-2); }
.motai-goal-preview b { color: var(--mt-text); font-weight: 600; }
.motai-settings-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; align-items: start; }
.motai-settings-card { min-width: 0; }
.motai-pkg-link:hover { color: var(--mt-accent); border-color: var(--mt-accent-line); background: var(--mt-surface-2); }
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
      'preview preview'
      'shelf shelf'
      'image image'
      'skeleton library'
      'version library';
  }
  .motai-settings-shelf { grid-area: shelf; }
  .motai-settings-general { grid-area: general; }
  /* 示例跨两列：一张按真实字号排的纸要 700px 宽，半栏塞不下，字就只能跟着缩小。 */
  .motai-settings-preview { grid-area: preview; }
  /* 图片模型也要整行：地址一列、密钥一列，半栏会把地址截成两段。 */
  .motai-settings-image { grid-area: image; }
  .motai-settings-model { grid-area: model; }
  .motai-settings-skeleton { grid-area: skeleton; }
  .motai-settings-library { grid-area: library; }
  .motai-settings-version { grid-area: version; }
}
`
/** Where the source and the published package live. Icons, not URLs: the address is noise. */
const REPO_URL = 'https://github.com/pengwow/MoTai'
const NPM_URL = 'https://www.npmjs.com/package/dsh-motai'

/** GitHub mark: the repo lives there, so the mark is the clearest "source" affordance. */
function RepoIcon(): React.ReactElement {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
    </svg>
  )
}

/** npm wordmark: the registry has no standalone mark, and three letters read at this size. */
function NpmIcon(): React.ReactElement {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true">
      <text
        x="8"
        y="10.5"
        textAnchor="middle"
        fontFamily="ui-sans-serif, system-ui, sans-serif"
        fontSize="7"
        fontWeight="700"
        letterSpacing="0.1"
        fill="currentColor"
      >
        npm
      </text>
    </svg>
  )
}

/** Small gear: opens the writing-goals dialog from the 今日字数 module row. */
function GearIcon(): React.ReactElement {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="3.2" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
    </svg>
  )
}

const goalDialogCard: React.CSSProperties = {
  ...dialogCard,
  width: 'min(440px, 100%)',
  gap: 10,
  padding: 18,
}

const pkgLink: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: 22,
  height: 22,
  borderRadius: 6,
  border: '1px solid var(--mt-line-2)',
  color: 'var(--mt-text-3)',
  textDecoration: 'none',
  flex: '0 0 auto',
}

const control: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 5 }
const sectionTitle: React.CSSProperties = {
  fontSize: uiFont(13.5),
  fontWeight: 650,
  color: 'var(--mt-text)',
  letterSpacing: '.02em',
}
const badge = (ok: boolean): React.CSSProperties => ({
  padding: '1px 8px',
  borderRadius: 999,
  border: `1px solid ${ok ? 'var(--mt-ok)' : 'var(--mt-line-2)'}`,
  color: ok ? 'var(--mt-ok)' : 'var(--mt-text-3)',
  fontSize: uiFont(11),
  whiteSpace: 'nowrap',
})
/** 与宿主夹取的范围一致（core/service.ts 的 AUTOSAVE_RANGE / BUDGET_RANGE）。 */
const AUTOSAVE_MIN = 200
const AUTOSAVE_MAX = 5000
const BUDGET_MIN_KB = 4
const BUDGET_MAX_KB = 64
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
  const tip = useHoverTip()
  const [autosave, setAutosave] = React.useState('')
  const [budgetKb, setBudgetKb] = React.useState('')
  const [format, setFormat] = React.useState<'md' | 'txt'>('md')
  const [perTurn, setPerTurn] = React.useState(true)
  const [catalog, setCatalog] = React.useState<ModelCatalogView | null>(null)
  const [defaultModel, setDefaultModel] = React.useState<MotaiModelSelection | null>(null)
  const [busy, setBusy] = React.useState(false)
  /** 两处数字输入：自动保存要避开正在敲的那一格，别把半截数字改回去。 */
  const autosaveRef = React.useRef<HTMLInputElement | null>(null)
  const budgetRef = React.useRef<HTMLInputElement | null>(null)
  /**
   * 图片模型与写作模型分开存：它有自己的一张价、自己的密钥，改动还要显式保存
   * （密钥输入框不能自动存，否则敲到一半就写进去了）。
   */
  const [imageModel, setImageModel] = React.useState<ImageModelView | null>(null)
  const [imageKey, setImageKey] = React.useState('')
  const [imageBusy, setImageBusy] = React.useState<'save' | 'test' | null>(null)
  const [imageStatus, setImageStatus] = React.useState<{ ok: boolean; text: string } | null>(null)
  /** The page swaps to its sub-pages in place; the panel's own view stays `settings`. */
  const [sub, setSub] = React.useState<'main' | 'skeleton'>('main')
  /** 书架显示：每个勾选立即保存；写作目标：两格数字一起保存。 */
  const [shelfBusy, setShelfBusy] = React.useState(false)
  const [goalDaily, setGoalDaily] = React.useState('')
  const [goalWeekly, setGoalWeekly] = React.useState('')
  const [goalBusy, setGoalBusy] = React.useState(false)
  /** 写作目标默认收在齿轮弹窗里；只有点了今日字数旁的齿轮才出现。 */
  const [goalsOpen, setGoalsOpen] = React.useState(false)
  const [goalError, setGoalError] = React.useState<string | null>(null)
  const goalsRef = useFocusTrap<HTMLDivElement>(goalsOpen, () => {
    if (goalBusy) return
    setGoalsOpen(false)
    setGoalError(null)
    setGoalDaily(settings && settings.dailyGoal > 0 ? String(settings.dailyGoal) : '')
    setGoalWeekly(settings && settings.weeklyGoal > 0 ? String(settings.weeklyGoal) : '')
  })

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
    let live = true
    void api
      .imageModel()
      .then((next) => {
        if (live) setImageModel(next)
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
    // 自动保存会把自己的结果写回来；正在输入的那一格不跟着变，否则敲到一半会被
    // 上一次保存的数字盖掉（比如 3000 敲到 300 时刚存过一次）。
    if (document.activeElement !== autosaveRef.current) setAutosave(String(settings.autosaveMs))
    if (document.activeElement !== budgetRef.current) {
      setBudgetKb(String(Math.round(settings.contextBudgetBytes / 1024)))
    }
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

  const changeImage = (patch: Partial<ImageModelView['settings']>): void => {
    setImageModel((current) =>
      current === null ? current : { ...current, settings: { ...current.settings, ...patch } },
    )
    setImageStatus(null)
  }

  /** 换服务商只带回它的默认地址与建议模型；`custom` 不覆盖已经填好的内容。 */
  const chooseProvider = (id: ImageProviderId): void => {
    setImageModel((current) =>
      current === null ? current : { ...current, settings: seedForProvider(id, current.settings) },
    )
    setImageStatus(null)
  }

  const saveImage = async (): Promise<void> => {
    if (imageModel === null) return
    setImageBusy('save')
    try {
      const next = await api.saveImageModel({
        ...imageModel.settings,
        ...(imageKey.trim().length > 0 ? { apiKey: imageKey.trim() } : {}),
      })
      setImageModel(next)
      setImageKey('')
      setImageStatus({ ok: true, text: t('saveSaved') })
    } catch (cause) {
      setImageStatus({ ok: false, text: messageOf(cause) })
    } finally {
      setImageBusy(null)
    }
  }

  /** 测的是屏幕上这一份，可能就是还没保存的；Host 会把它当作临时配置用。 */
  const testImage = async (): Promise<void> => {
    if (imageModel === null) return
    setImageBusy('test')
    setImageStatus(null)
    try {
      const result = await api.testImageModel({
        ...imageModel.settings,
        ...(imageKey.trim().length > 0 ? { apiKey: imageKey.trim() } : {}),
      })
      setImageStatus({
        ok: result.ok,
        text: result.ok
          ? `${t('settingsImageCheckOk')} · ${(result.ms / 1000).toFixed(1)}s · ${result.message}`
          : `${t('settingsImageCheckFail')}：${result.message}`,
      })
    } catch (cause) {
      setImageStatus({ ok: false, text: messageOf(cause) })
    } finally {
      setImageBusy(null)
    }
  }

  // —— 书架显示 & 写作目标 ——
  React.useEffect(() => {
    if (!settings) return
    setGoalDaily(settings.dailyGoal > 0 ? String(settings.dailyGoal) : '')
    setGoalWeekly(settings.weeklyGoal > 0 ? String(settings.weeklyGoal) : '')
  }, [settings?.dailyGoal, settings?.weeklyGoal])

  const openGoals = (): void => {
    setGoalDaily(settings && settings.dailyGoal > 0 ? String(settings.dailyGoal) : '')
    setGoalWeekly(settings && settings.weeklyGoal > 0 ? String(settings.weeklyGoal) : '')
    setGoalError(null)
    setGoalsOpen(true)
  }

  const closeGoals = (): void => {
    if (goalBusy) return
    setGoalsOpen(false)
    setGoalError(null)
    setGoalDaily(settings && settings.dailyGoal > 0 ? String(settings.dailyGoal) : '')
    setGoalWeekly(settings && settings.weeklyGoal > 0 ? String(settings.weeklyGoal) : '')
  }

  const shelfModuleOptions: Array<{ id: ShelfModuleId; name: string; hint: string }> = [
    { id: 'today', name: t('settingsShelfToday'), hint: t('settingsShelfTodayHint') },
    { id: 'streak', name: t('settingsShelfStreak'), hint: t('settingsShelfStreakHint') },
    { id: 'triage', name: t('settingsShelfTriage'), hint: t('settingsShelfTriageHint') },
    { id: 'hero', name: t('settingsShelfHero'), hint: t('settingsShelfHeroHint') },
    { id: 'activity', name: t('settingsShelfActivity'), hint: t('settingsShelfActivityHint') },
    { id: 'recent', name: t('settingsShelfRecent'), hint: t('settingsShelfRecentHint') },
    { id: 'week', name: t('settingsShelfWeek'), hint: t('settingsShelfWeekHint') },
    { id: 'status', name: t('settingsShelfStatus'), hint: t('settingsShelfStatusHint') },
    { id: 'progress', name: t('settingsShelfProgress'), hint: t('settingsShelfProgressHint') },
  ]

  const toggleShelfModule = (id: ShelfModuleId): void => {
    if (!settings || shelfBusy) return
    setShelfBusy(true)
    void api
      .saveSettings({ shelfModules: { ...settings.shelfModules, [id]: !settings.shelfModules[id] } })
      .then((saved) => onSaved(saved))
      .catch((cause: unknown) => onError(messageOf(cause)))
      .finally(() => setShelfBusy(false))
  }

  const parseGoal = (text: string): number | null => {
    const trimmed = text.trim()
    if (trimmed.length === 0) return 0
    const value = Number(trimmed)
    if (!Number.isFinite(value) || value < 0) return null
    return Math.min(1_000_000, Math.round(value))
  }
  const goalDraftDaily = parseGoal(goalDaily)
  const goalDraftWeekly = parseGoal(goalWeekly)
  const goalDirty =
    settings !== null && (goalDraftDaily !== settings.dailyGoal || goalDraftWeekly !== settings.weeklyGoal)

  const saveGoals = (): void => {
    if (!settings || goalBusy) return
    if (goalDraftDaily === null || goalDraftWeekly === null) {
      setGoalError(t('settingsGoalInvalid'))
      return
    }
    setGoalError(null)
    setGoalBusy(true)
    void api
      .saveSettings({ dailyGoal: goalDraftDaily, weeklyGoal: goalDraftWeekly })
      .then((saved) => {
        onSaved(saved)
        setGoalDaily(saved.dailyGoal > 0 ? String(saved.dailyGoal) : '')
        setGoalWeekly(saved.weeklyGoal > 0 ? String(saved.weeklyGoal) : '')
        setGoalError(null)
        setGoalsOpen(false)
      })
      .catch((cause: unknown) => {
        setGoalError(messageOf(cause))
      })
      .finally(() => setGoalBusy(false))
  }

  const writing = state?.writing
  const digits = (value: number): string => Math.round(value).toLocaleString('en-US')
  const goalPreview: React.ReactNode = writing ? (
    <span className="motai-goal-preview">
      {t('settingsGoalPreviewPrefix')}
      {goalDraftDaily !== null && goalDraftDaily > 0 ? (
        <>
          {`${t('shelfTodayWords')} ${digits(writing.today)} ÷ ${t('settingsDailyGoal')} ${digits(goalDraftDaily)} = `}
          <b>{`${Math.round((writing.today / goalDraftDaily) * 100)}%`}</b>
          {writing.today < goalDraftDaily
            ? `；${t('shelfGoalLeft').replace('{n}', digits(goalDraftDaily - writing.today))}`
            : `；${t('shelfGoalMet')}`}
        </>
      ) : (
        t('settingsGoalPreviewDailyOff')
      )}
      {' · '}
      {goalDraftWeekly !== null && goalDraftWeekly > 0 ? (
        <>
          {`${t('settingsWeekToDate')} ${digits(writing.weekWords)} ÷ ${t('settingsWeeklyGoal')} ${digits(goalDraftWeekly)} = `}
          <b>{`${Math.round((writing.weekWords / goalDraftWeekly) * 100)}%`}</b>
        </>
      ) : (
        t('settingsGoalPreviewWeeklyOff')
      )}
    </span>
  ) : null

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

  /**
   * 自动保存：下拉框、勾选框一改就存；数字输入停顿一下再存，离开输入框时立刻存。
   * 数字只在范围内才自动存——「3000」敲到「3」时不该先按 3 存一版；越界值等
   * 离开输入框再交给宿主夹回（保存结果会回填到框里）。
   */
  const autosaveValue = Number(autosave)
  const budgetValue = Number(budgetKb)
  const typedInRange =
    Number.isFinite(autosaveValue) &&
    autosaveValue >= AUTOSAVE_MIN &&
    autosaveValue <= AUTOSAVE_MAX &&
    Number.isFinite(budgetValue) &&
    budgetValue >= BUDGET_MIN_KB &&
    budgetValue <= BUDGET_MAX_KB
  React.useEffect(() => {
    if (!settings || !dirty || !typedInRange || busy) return
    const id = window.setTimeout(() => {
      void save()
    }, 600)
    return () => window.clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings, dirty, typedInRange, busy, autosave, budgetKb, format, perTurn, defaultModel])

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

          <div className="motai-settings-card motai-settings-preview" style={section}>
            <AppearanceSample ctx={ctx} value={appearance} />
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
                  ref={autosaveRef}
                  style={input}
                  inputMode="numeric"
                  value={autosave}
                  onChange={(event) => {
                    setAutosave(event.target.value)
                  }}
                  onBlur={() => {
                    if (dirty) void save()
                  }}
                />
                <span style={hint}>{t('settingsAutosaveHint')}</span>
              </div>
            </div>

            <div className="motai-set-field">
              <span style={label}>{t('settingsBudget')}</span>
              <div style={control}>
                <input
                  ref={budgetRef}
                  style={input}
                  inputMode="numeric"
                  value={budgetKb}
                  onChange={(event) => {
                    setBudgetKb(event.target.value)
                  }}
                  onBlur={() => {
                    if (dirty) void save()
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
                    }}
                  />
                  <span style={hint}>{t('settingsSnapshotPerTurnHint')}</span>
                </label>
              </div>
            </div>
          </div>

          <div className="motai-settings-card motai-settings-shelf" style={section}>
            <div className="motai-set-field">
              <span style={label}>{t('settingsShelfTitle')}</span>
              <div style={control}>
                <span style={hint}>{t('settingsShelfSubtitle')}</span>
                <div className="motai-shelf-mods">
                  {shelfModuleOptions.map((option) => {
                    const checked = settings.shelfModules[option.id]
                    const inputId = `motai-shelf-mod-${option.id}`
                    return (
                      <div
                        key={option.id}
                        className={`motai-shelf-mod${checked ? '' : ' motai-shelf-mod-off'}`}
                      >
                        <input
                          id={inputId}
                          type="checkbox"
                          checked={checked}
                          disabled={shelfBusy}
                          onChange={() => {
                            toggleShelfModule(option.id)
                          }}
                        />
                        <span className="motai-shelf-mod-text">
                          <span className="motai-shelf-mod-name">
                            <label htmlFor={inputId}>
                              <b>{option.name}</b>
                            </label>
                            {option.id === 'today' ? (
                              <button
                                type="button"
                                className="motai-shelf-mod-gear"
                                aria-label={t('settingsGoalsTitle')}
                                aria-haspopup="dialog"
                                aria-expanded={goalsOpen}
                                {...tip.tip({ label: t('settingsGoalGearHint') })}
                                onClick={openGoals}
                              >
                                <GearIcon />
                              </button>
                            ) : null}
                          </span>
                          <label className="motai-shelf-mod-hint" htmlFor={inputId}>
                            <small>{option.hint}</small>
                          </label>
                        </span>
                      </div>
                    )
                  })}
                </div>
                <span style={hint}>{t('settingsShelfNote')}</span>
              </div>
            </div>
          </div>

          <div className="motai-settings-card motai-settings-image" style={section}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
              <span style={sectionTitle}>{t('settingsImageTitle')}</span>
              <span style={hint}>{t('settingsImageSubtitle')}</span>
              <span style={spacer} />
              <span style={badge(imageModel?.hasKey === true)}>
                {imageModel?.hasKey ? t('settingsImageConfigured') : t('settingsImageUnconfigured')}
              </span>
            </div>
            <span style={hint}>{t('settingsImageShared')}</span>
            {imageModel === null ? (
              <span style={hint}>{t('loading')}</span>
            ) : (
              <>
                <div className="motai-set-field">
                  <span style={label}>{t('settingsImageProvider')}</span>
                  <div style={control}>
                    <select
                      style={select}
                      value={imageModel.settings.provider}
                      onChange={(event) =>
                        chooseProvider(event.currentTarget.value as ImageProviderId)
                      }
                    >
                      {imageModel.presets.map((preset) => (
                        <option key={preset.id} value={preset.id}>
                          {preset.name}
                        </option>
                      ))}
                    </select>
                    <span style={hint}>{t('settingsImageProviderHint')}</span>
                    {imageModel.presets.find((item) => item.id === imageModel.settings.provider)
                      ?.async ? (
                      <span style={{ ...hint, color: 'var(--mt-warn)' }}>
                        {t('settingsImageAsync')}
                      </span>
                    ) : null}
                  </div>
                </div>

                <div className="motai-set-field">
                  <span style={label}>{t('settingsImageBaseUrl')}</span>
                  <div style={control}>
                    <input
                      style={{ ...input, fontFamily: 'var(--mt-mono)', fontSize: uiFont(11.5) }}
                      value={imageModel.settings.baseUrl}
                      {...(imageModel.settings.baseUrl.length > 0
                        ? tip.tip({ label: imageModel.settings.baseUrl, multiline: true })
                        : {})}
                      spellCheck={false}
                      placeholder="https://api.openai.com/v1"
                      onChange={(event) => changeImage({ baseUrl: event.target.value })}
                    />
                  </div>
                </div>

                <div className="motai-set-field">
                  <span style={label}>{t('settingsImageModel')}</span>
                  <div style={control}>
                    <input
                      style={{ ...input, fontFamily: 'var(--mt-mono)', fontSize: uiFont(11.5) }}
                      value={imageModel.settings.model}
                      spellCheck={false}
                      placeholder="gpt-image-1"
                      onChange={(event) => changeImage({ model: event.target.value })}
                    />
                    <span style={hint}>{t('settingsImageModelHint')}</span>
                  </div>
                </div>

                <div className="motai-set-field">
                  <span style={label}>{t('settingsImageKey')}</span>
                  <div style={control}>
                    <input
                      style={{ ...input, fontFamily: 'var(--mt-mono)', fontSize: uiFont(11.5) }}
                      type="password"
                      value={imageKey}
                      autoComplete="off"
                      spellCheck={false}
                      placeholder={
                        imageModel.hasKey ? t('settingsImageKeySaved') : t('settingsImageKeyEmpty')
                      }
                      onChange={(event) => {
                        setImageKey(event.target.value)
                        setImageStatus(null)
                      }}
                    />
                    <span style={hint}>{t('settingsImageKeyHint')}</span>
                  </div>
                </div>

                <div style={row}>
                  <button
                    style={button}
                    disabled={imageBusy !== null}
                    onClick={() => void testImage()}
                  >
                    {imageBusy === 'test' ? t('settingsImageTesting') : t('settingsImageTest')}
                  </button>
                  <span style={hint}>{t('settingsImageTestCost')}</span>
                  <span style={spacer} />
                  {imageStatus !== null ? (
                    <span
                      style={{
                        ...hint,
                        color: imageStatus.ok ? 'var(--mt-ok)' : 'var(--mt-error)',
                      }}
                    >
                      {imageStatus.text}
                    </span>
                  ) : imageModel.settings.lastCheck !== null ? (
                    <span
                      style={{
                        ...hint,
                        color: imageModel.settings.lastCheck.ok ? 'var(--mt-ok)' : 'var(--mt-error)',
                      }}
                    >
                      {imageModel.settings.lastCheck.ok
                        ? t('settingsImageCheckOk')
                        : t('settingsImageCheckFail')}
                      {' · '}
                      {imageModel.settings.lastCheck.message}
                    </span>
                  ) : (
                    <span style={hint}>{t('settingsImageNever')}</span>
                  )}
                  <button
                    style={primary}
                    disabled={imageBusy !== null}
                    onClick={() => void saveImage()}
                  >
                    {imageBusy === 'save' ? t('loading') : t('settingsImageSave')}
                  </button>
                </div>
                <span style={hint}>{t('settingsImagePrompt')}</span>
              </>
            )}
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
              onChanged={onLibraryChanged}
              onError={onError}
            />
          </div>

          <div className="motai-settings-card motai-settings-version" style={section}>
            <div className="motai-set-field">
              <span style={label}>{t('settingsVersion')}</span>
              <div style={control}>
                <div style={{ ...row, alignItems: 'center' }}>
                  <span style={mono}>{health ? `v${health.version}` : '—'}</span>
                  <a
                    className="motai-pkg-link"
                    style={pkgLink}
                    href={REPO_URL}
                    target="_blank"
                    rel="noreferrer noopener"
                    aria-label={t('settingsRepo')}
                    {...tip.tip({ label: t('settingsRepo'), hint: t('settingsRepoHint') })}
                  >
                    <RepoIcon />
                  </a>
                  <a
                    className="motai-pkg-link"
                    style={pkgLink}
                    href={NPM_URL}
                    target="_blank"
                    rel="noreferrer noopener"
                    aria-label={t('settingsNpm')}
                    {...tip.tip({ label: t('settingsNpm'), hint: t('settingsNpmHint') })}
                  >
                    <NpmIcon />
                  </a>
                </div>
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
      {goalsOpen ? (
        <div
          style={dialogOverlay}
          onClick={(event) => {
            if (event.target === event.currentTarget) closeGoals()
          }}
        >
          <div ref={goalsRef} style={goalDialogCard} role="dialog" aria-modal="true" aria-label={t('settingsGoalsTitle')}>
            <h2 style={dialogTitle}>{t('settingsGoalsTitle')}</h2>
            <span style={hint}>{t('settingsGoalsSubtitle')}</span>
            <div className="motai-goal-row">
              <label htmlFor="motai-goal-daily">{t('settingsDailyGoal')}</label>
              <input
                id="motai-goal-daily"
                data-autofocus
                className="motai-goal-input"
                style={input}
                inputMode="numeric"
                placeholder={t('settingsGoalUnset')}
                value={goalDaily}
                onChange={(event) => {
                  setGoalDaily(event.currentTarget.value)
                  setGoalError(null)
                }}
              />
              <span style={hint}>{t('settingsGoalUnit')}</span>
            </div>
            <div className="motai-goal-row">
              <label htmlFor="motai-goal-weekly">{t('settingsWeeklyGoal')}</label>
              <input
                id="motai-goal-weekly"
                className="motai-goal-input"
                style={input}
                inputMode="numeric"
                placeholder={t('settingsGoalUnset')}
                value={goalWeekly}
                onChange={(event) => {
                  setGoalWeekly(event.currentTarget.value)
                  setGoalError(null)
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    saveGoals()
                  }
                }}
              />
              <span style={hint}>{t('settingsGoalUnit')}</span>
            </div>
            <span style={hint}>{t('settingsGoalHint')}</span>
            {goalPreview}
            {goalError ? (
              <span className="motai-goal-error" role="alert">
                {goalError}
              </span>
            ) : null}
            <div style={row}>
              <span style={spacer} />
              <button style={button} disabled={goalBusy} onClick={closeGoals}>
                {t('cancel')}
              </button>
              <button style={primary} disabled={!goalDirty || goalBusy} onClick={() => saveGoals()}>
                {goalBusy ? t('saveSaving') : t('save')}
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {tip.node}
    </div>
  )
}
