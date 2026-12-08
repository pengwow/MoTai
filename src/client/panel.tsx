/**
 * Central `main#motai` panel: a small shell that switches between the bookshelf
 * and one open project, and reports whether the host routes answered.
 */
import * as React from 'react'
import type { HealthReport, MotaiState } from '../core/types'
import { api, messageOf } from './api'
import { useTranslate, type ClientContext } from './ctx'
import { Project } from './views/project'
import { SettingsView } from './views/settings'
import { Shelf } from './views/shelf'

type View = { kind: 'shelf' } | { kind: 'project'; bookId: string } | { kind: 'settings' }

const page: React.CSSProperties = {
  height: '100%',
  display: 'flex',
  flexDirection: 'column',
  overflow: 'hidden',
  background: 'var(--dsw-alias-bg-base)',
  color: 'var(--dsw-alias-label-primary)',
}

const topbar: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  flexWrap: 'wrap',
  padding: '10px 16px',
  flex: '0 0 auto',
  borderBottom: '1px solid var(--dsw-alias-border-l1)',
  background: 'var(--dsw-alias-bg-base)',
}

const title: React.CSSProperties = { margin: 0, fontSize: 14, fontWeight: 600 }
const subtitle: React.CSSProperties = {
  fontSize: 12,
  color: 'var(--dsw-alias-label-tertiary)',
}
const status: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  fontSize: 12,
  color: 'var(--dsw-alias-label-tertiary)',
}
const spacer: React.CSSProperties = { flex: '1 1 auto' }
const button: React.CSSProperties = {
  padding: '4px 10px',
  borderRadius: 8,
  border: '1px solid var(--dsw-alias-border-l2)',
  background: 'transparent',
  color: 'var(--dsw-alias-label-primary)',
  fontSize: 12,
  cursor: 'pointer',
  font: 'inherit',
}
const banner: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  margin: '10px 16px 0',
  padding: '8px 12px',
  borderRadius: 8,
  border: '1px solid var(--dsw-alias-border-l1)',
  background: 'var(--dsw-alias-bg-layer-1)',
  color: 'var(--dsw-alias-state-error)',
  fontSize: 12,
}
const body: React.CSSProperties = { flex: '1 1 auto', minHeight: 0, overflow: 'auto' }

export interface MotaiPanelProps {
  ctx: ClientContext
}

export function MotaiPanel({ ctx }: MotaiPanelProps) {
  const t = useTranslate(ctx)
  const [state, setState] = React.useState<MotaiState | null>(null)
  const [view, setView] = React.useState<View>({ kind: 'shelf' })
  const [error, setError] = React.useState<string | null>(null)
  const [health, setHealth] = React.useState<HealthReport | null>(null)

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

  const openBook = (bookId: string): void => {
    setError(null)
    setView({ kind: 'project', bookId })
    void refresh()
  }

  const backToShelf = (): void => {
    setView({ kind: 'shelf' })
    void refresh()
  }

  return (
    <div style={page}>
      <div style={topbar}>
        <h1 style={title}>{t('title')}</h1>
        <span style={subtitle}>{t('subtitle')}</span>
        <span style={spacer} />
        <span style={status}>
          <span
            style={{
              width: 6,
              height: 6,
              borderRadius: 999,
              background: health
                ? 'var(--dsw-alias-state-success)'
                : 'var(--dsw-alias-state-warn)',
            }}
          />
          {health ? `v${health.version}` : t('hostOffline')}
        </span>
        <button
          style={button}
          title={t('settingsTitle')}
          onClick={() => setView({ kind: 'settings' })}
        >
          ⚙ {t('settingsOpen')}
        </button>
        <button style={button} onClick={() => ctx.layout.selectPanel(null)}>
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
            onSaved={(next) => {
              setState((current) => (current ? { ...current, settings: next } : current))
            }}
            onError={(message) => setError(message)}
          />
        ) : view.kind === 'project' ? (
          <Project
            ctx={ctx}
            bookId={view.bookId}
            settings={state?.settings ?? null}
            onBack={backToShelf}
            onError={(message) => setError(message)}
          />
        ) : (
          <Shelf
            ctx={ctx}
            state={state}
            onOpen={openBook}
            onRefresh={refresh}
            onError={(message) => setError(message)}
          />
        )}
      </div>
    </div>
  )
}
