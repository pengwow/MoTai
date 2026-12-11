/**
 * Central `main#motai` panel: a small shell that switches between the bookshelf
 * and one open project, and reports whether the host routes answered.
 */
import * as React from 'react'
import type { HealthReport, MotaiState } from '../core/types'
import { api, messageOf } from './api'
import { appearanceStyle, readAppearance, saveAppearance, type Appearance } from './appearance'
import { useTranslate, type ClientContext } from './ctx'
import { readMemory, remember, type PanelMemory } from './memo'
import { button, spacer, uiFont } from './styles'
import { MT_ROOT_CLASS, MT_THEME_CSS } from './theme'
import { MakeDesk } from './views/make-desk'
import { Project } from './views/project'
import { SettingsView } from './views/settings'
import { Shelf } from './views/shelf'

type View =
  | { kind: 'shelf' }
  | { kind: 'project'; bookId: string; chapterId?: string; mode?: 'write' | 'make' }
  | { kind: 'settings' }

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

export interface MotaiPanelProps {
  ctx: ClientContext
}

export function MotaiPanel({ ctx }: MotaiPanelProps) {
  const t = useTranslate(ctx)
  const [state, setState] = React.useState<MotaiState | null>(null)
  const [view, setView] = React.useState<View>(() => viewOf(readMemory()))
  const [error, setError] = React.useState<string | null>(null)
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

  return (
    <div className={MT_ROOT_CLASS} style={{ ...page, ...appearanceStyle(appearance) }}>
      <style>{MT_THEME_CSS}</style>
      <div className="motai-bar">
        <span className="motai-mark" />
        <h1 style={title}>{t('title')}</h1>
        <span className="motai-sep" />
        <span style={subtitle}>{t('subtitle')}</span>
        <span style={spacer} />
        {view.kind === 'project' ? (
          <span style={{ display: 'flex', gap: 2, marginRight: 8 }}>
            {(['write', 'make'] as const).map((mode) => {
              const on = (view.mode ?? 'write') === mode
              return (
                <button
                  key={mode}
                  style={{
                    ...ghost,
                    ...(on
                      ? { color: 'var(--mt-text)', borderBottom: '2px solid var(--mt-accent)' }
                      : {}),
                  }}
                  onClick={() => {
                    if (on) return
                    show({
                      kind: 'project',
                      bookId: view.bookId,
                      ...(view.chapterId === undefined ? {} : { chapterId: view.chapterId }),
                      ...(mode === 'make' ? { mode: 'make' as const } : {}),
                    })
                  }}
                >
                  {t(mode === 'write' ? 'prodModeWrite' : 'prodModeMake')}
                </button>
              )
            })}
          </span>
        ) : null}
        <span style={status}>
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
          {health ? `v${health.version}` : t('hostOffline')}
        </span>
        <button
          style={ghost}
          title={t('settingsTitle')}
          onClick={() => show({ kind: 'settings' })}
        >
          ⚙ {t('settingsOpen')}
        </button>
        <button style={ghost} onClick={() => ctx.layout.selectPanel(null)}>
          {t('backToConsole')}
        </button>
      </div>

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
            <MakeDesk ctx={ctx} bookId={view.bookId} onError={(message) => setError(message)} />
          ) : (
            <Project
              ctx={ctx}
              bookId={view.bookId}
              initialChapterId={view.chapterId}
              settings={state?.settings ?? null}
              onBack={backToShelf}
              onError={(message) => setError(message)}
              onOpenSettings={() => show({ kind: 'settings' })}
            />
          )
        ) : (
          <Shelf
            ctx={ctx}
            state={state}
            onOpen={openBook}
            onOpenChapter={openChapter}
            onRefresh={refresh}
            onError={(message) => setError(message)}
          />
        )}
      </div>
    </div>
  )
}
