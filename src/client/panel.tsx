/**
 * Central `main#motai` panel: a small shell that switches between the bookshelf
 * and one open project, and reports whether the host routes answered.
 */
import * as React from 'react'
import type { GuideStartResult, HealthReport, MotaiState } from '../core/types'
import { api, messageOf } from './api'
import { appearanceStyle, readAppearance, saveAppearance, type Appearance } from './appearance'
import { useTranslate, type ClientContext } from './ctx'
import { useHoverTip } from './hover-tip'
import { readMemory, remember, type PanelMemory } from './memo'
import { button, spacer, uiFont } from './styles'
import { MT_ROOT_CLASS, MT_THEME_CSS } from './theme'
import { MakeDesk } from './views/make-desk'
import type { SourceTarget } from './views/make-inspector'
import { ModeTabs, type WorkMode } from './views/mode-tabs'
import { Project } from './views/project'
import { SettingsView } from './views/settings'
import { Shelf } from './views/shelf'

type View =
  | { kind: 'shelf' }
  | { kind: 'project'; bookId: string; chapterId?: string; mode?: 'write' | 'make' }
  | { kind: 'settings' }

/**
 * 从制作面跳过来的"打开这一段"：只活到写作面用掉它为止。
 *
 * 放在面板这一层，是因为切面会卸载 `MakeDesk`——跳转目标不能记在要卸载的组件里。
 */
interface RevealTarget extends SourceTarget {
  bookId: string
  key: number
}

/**
 * Screen to mount first, from the record kept outside React.
 *
 * The panel unmounts whenever the host shows the conversation, so without this
 * the user came back to the bookshelf after every writing request.
 * @param memory - remembered place.
 * @returns the view to render first.
 */
function viewOf(memory: PanelMemory): View {
  if (memory.screen === 'settings') return { kind: 'settings' }
  if (memory.screen === 'project' && memory.bookId !== undefined) {
    return {
      kind: 'project',
      bookId: memory.bookId,
      ...(memory.chapterId === undefined ? {} : { chapterId: memory.chapterId }),
      ...(memory.mode === 'make' ? { mode: 'make' as const } : {}),
    }
  }
  return { kind: 'shelf' }
}

const page: React.CSSProperties = {
  height: '100%',
  display: 'flex',
  flexDirection: 'column',
  overflow: 'hidden',
  background: 'var(--mt-bg)',
  color: 'var(--mt-text)',
}

const title: React.CSSProperties = {
  margin: 0,
  fontSize: uiFont(13.5),
  fontWeight: 650,
  letterSpacing: '0.1em',
}
const subtitle: React.CSSProperties = {
  fontSize: uiFont(12),
  color: 'var(--mt-text-3)',
}
const ghost: React.CSSProperties = {
  ...button,
  background: 'transparent',
  borderColor: 'transparent',
  color: 'var(--mt-text-2)',
}
const status: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  fontSize: uiFont(12),
  color: 'var(--mt-text-3)',
}
const banner: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  margin: '10px 16px 0',
  padding: '8px 12px',
  borderRadius: 8,
  border: '1px solid var(--mt-line)',
  background: 'var(--mt-surface)',
  color: 'var(--mt-error)',
  fontSize: uiFont(12),
}
const body: React.CSSProperties = { flex: '1 1 auto', minHeight: 0, overflow: 'auto' }
/**
 * 写作面：页签一行 + 下面整个写作台，两者一起填满面板高度。
 *
 * `height: 100%` 是必须的，不只是 `flex`：外面的 `body` 是个可滚动的块级容器，
 * 高度由面板定死（不是 flex 容器），所以写作面只会按内容长高。正文一长，它比面板
 * 还高，绝对定位在正文栏底部的输入栏就跟着掉到屏幕外——「底部没有输入框了」。
 */
const projectShell: React.CSSProperties = {
  flex: '1 1 auto',
  minHeight: 0,
  height: '100%',
  display: 'flex',
  flexDirection: 'column',
}
const projectFill: React.CSSProperties = { flex: '1 1 auto', minHeight: 0, overflow: 'hidden' }

export interface MotaiPanelProps {
  ctx: ClientContext
}

export function MotaiPanel({ ctx }: MotaiPanelProps) {
  const t = useTranslate(ctx)
  const tip = useHoverTip()
  const [state, setState] = React.useState<MotaiState | null>(null)
  const [view, setView] = React.useState<View>(() => viewOf(readMemory()))
  const [error, setError] = React.useState<string | null>(null)
  /** The opening task a wizard just started; lives until its strip is dismissed. */
  const [guide, setGuide] = React.useState<({ bookId: string } & GuideStartResult) | null>(null)
  /** The book was created but its opening task was not sent; shown until dismissed. */
  const [guideFailure, setGuideFailure] = React.useState<{ bookId: string; message: string } | null>(
    null,
  )
  /** 制作面 → 写作面的跳转目标；`key` 让同一段被点第二次也生效。 */
  const [reveal, setReveal] = React.useState<RevealTarget | null>(null)
  const [health, setHealth] = React.useState<HealthReport | null>(null)
  const [appearance, setAppearance] = React.useState<Appearance>(() => readAppearance())

  /** Appearance is local-only and applies immediately; no Host setting round trip. */
  const updateAppearance = React.useCallback((patch: Partial<Appearance>): void => {
    setAppearance(saveAppearance(patch))
  }, [])

  const refresh = React.useCallback(async (): Promise<void> => {
    try {
      setState(await api.state())
      setError(null)
    } catch (cause) {
      setError(messageOf(cause))
    }
  }, [])

  React.useEffect(() => {
    void refresh()
    void api
      .health()
      .then((report) => setHealth(report))
      .catch(() => setHealth(null))
  }, [refresh])

  /** Switch screens *and* remember the place, so the next mount restores it. */
  const show = React.useCallback((next: View): void => {
    setView(next)
    if (next.kind !== 'project') {
      remember({ screen: next.kind })
      return
    }
    remember({
      screen: 'project',
      bookId: next.bookId,
      ...(next.chapterId === undefined ? {} : { chapterId: next.chapterId }),
      ...(next.mode === 'make' ? { mode: 'make' as const } : { mode: undefined }),
    })
  }, [])

  const openBook = (bookId: string): void => {
    setError(null)
    show({ kind: 'project', bookId })
    void refresh()
  }

  /** The wizard already sent the task: open the book *and* put its progress on screen. */
  const openGuidedBook = (bookId: string, started: GuideStartResult): void => {
    setGuideFailure(null)
    setGuide({ bookId, ...started })
    openBook(bookId)
  }

  /** The book exists; opening it must not swallow why the opening task failed. */
  const openGuidedFailure = (bookId: string, message: string): void => {
    setGuideFailure({ bookId, message })
    openBook(bookId)
  }

  /** Jump straight into one chapter (the shelf's hero and recent list). */
  const openChapter = (bookId: string, chapterId: string): void => {
    setError(null)
    show({ kind: 'project', bookId, chapterId })
    void refresh()
  }

  const backToShelf = (): void => {
    show({ kind: 'shelf' })
    void refresh()
  }

  /** 写作 / 制作 两个面之间切换；章节与制作工程各自记住。 */
  const setProjectMode = (mode: WorkMode): void => {
    if (view.kind !== 'project' || (view.mode ?? 'write') === mode) return
    show({
      kind: 'project',
      bookId: view.bookId,
      ...(view.chapterId === undefined ? {} : { chapterId: view.chapterId }),
      ...(mode === 'make' ? { mode: 'make' as const } : {}),
    })
  }

  /**
   * 制作面说"打开这一段"：切到写作面，落在那篇文档上，把目标交给 `Project`。
   * 找不到那一段时由 `Project` 自己给一句话，这里不拦。
   */
  const openSource = (bookId: string, target: SourceTarget): void => {
    setError(null)
    setReveal({ bookId, ...target, key: Date.now() })
    show({ kind: 'project', bookId, chapterId: target.path })
  }

  return (
    <div className={MT_ROOT_CLASS} style={{ ...page, ...appearanceStyle(appearance) }}>
      <style>{MT_THEME_CSS}</style>
      <div className="motai-bar">
        <span className="motai-mark" />
        <h1 style={title}>{t('title')}</h1>
        <span className="motai-sep" />
        <span style={subtitle}>{t('subtitle')}</span>
        {view.kind === 'project' && view.mode !== 'make' ? (
          <ModeTabs bare mode="write" onMode={setProjectMode} t={t} />
        ) : null}
        <span style={spacer} />
        <span style={status} data-motai-version={health?.version || undefined}>
          <span
            style={{
              width: 6,
              height: 6,
              borderRadius: 999,
              background: health
                ? 'var(--mt-ok)'
                : 'var(--mt-warn)',
            }}
          />
          {/* 版本号来自「正在跑的这份代码」旁边的 package.json；读不到就只留一个在线点，
              不显示猜的版本。发版由 workflow 递增 package.json，这里不必再同步字面量。 */}
          {health ? (health.version ? `v${health.version}` : null) : t('hostOffline')}
        </span>
        <button
          style={ghost}
          {...tip.tip({ label: t('settingsTitle') })}
          onClick={() => show({ kind: 'settings' })}
        >
          ⚙ {t('settingsOpen')}
        </button>
        <button style={ghost} onClick={() => ctx.layout.selectPanel(null)}>
          {t('backToConsole')}
        </button>
      </div>

      {guideFailure !== null && view.kind === 'project' && view.bookId === guideFailure.bookId ? (
        <div style={banner}>
          <span>{guideFailure.message}</span>
          <button style={button} onClick={() => setGuideFailure(null)}>
            {t('guideStripDismiss')}
          </button>
        </div>
      ) : null}

      {error ? (
        <div style={banner}>
          <span>
            {t('errorPrefix')}: {error}
          </span>
          <button style={button} onClick={() => void refresh()}>
            {t('retry')}
          </button>
          <button style={button} onClick={() => setError(null)}>
            {t('cancel')}
          </button>
        </div>
      ) : null}

      <div style={body}>
        {view.kind === 'settings' ? (
          <SettingsView
            ctx={ctx}
            settings={state?.settings ?? null}
            health={health}
            state={state}
            onBack={backToShelf}
            appearance={appearance}
            onAppearanceChange={updateAppearance}
            onLibraryChanged={(nextHealth, nextState) => {
              setHealth(nextHealth)
              setState(nextState)
            }}
            onSaved={(next) => {
              setState((current) => (current ? { ...current, settings: next } : current))
            }}
            onError={(message) => setError(message)}
          />
        ) : view.kind === 'project' ? (
          view.mode === 'make' ? (
            <MakeDesk
              ctx={ctx}
              bookId={view.bookId}
              onMode={setProjectMode}
              onError={(message) => setError(message)}
              onOpenSource={(target) => openSource(view.bookId, target)}
            />
          ) : (
            <div style={projectShell}>
              <div style={projectFill}>
                <Project
                  ctx={ctx}
                  bookId={view.bookId}
                  initialChapterId={view.chapterId}
                  settings={state?.settings ?? null}
                  appearance={appearance}
                  onAppearanceChange={updateAppearance}
                  onBack={backToShelf}
                  onError={(message) => setError(message)}
                  onOpenSettings={() => show({ kind: 'settings' })}
                  revealSource={reveal !== null && reveal.bookId === view.bookId ? reveal : null}
                  onSourceRevealed={() => setReveal(null)}
                  guideRequest={
                    guide !== null && guide.bookId === view.bookId
                      ? { sessionId: guide.sessionId, requestId: guide.requestId }
                      : null
                  }
                  onGuideDone={() => setGuide(null)}
                />
              </div>
            </div>
          )
        ) : (
          <Shelf
            ctx={ctx}
            state={state}
            onOpen={(bookId) => {
              setGuide(null)
              setGuideFailure(null)
              openBook(bookId)
            }}
            onOpenChapter={(bookId, chapterId) => {
              setGuide(null)
              setGuideFailure(null)
              openChapter(bookId, chapterId)
            }}
            onGuide={openGuidedBook}
            onGuideError={openGuidedFailure}
            onRefresh={refresh}
            onError={(message) => setError(message)}
          />
        )}
      </div>
      {tip.node}
    </div>
  )
}
