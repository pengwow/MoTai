/**
 * The central `main#motai` panel (skeleton).
 *
 * It renders the bookshelf placeholder, reports what M0 has verified so far, and
 * lets the user re-run the host self-check. Every string goes through the locale
 * service; every surface colour is a `--dsw-alias-*` token so light/dark themes
 * follow the host.
 */
import * as React from 'react'
import type { ApiResult, HealthReport, SpikeId, SpikeStatus } from '../core/types'
import { useTranslate, type ClientContext } from './ctx'

const SPIKE_ORDER: { id: SpikeId; labelKey: string }[] = [
  { id: 'S1', labelKey: 's1' },
  { id: 'S2', labelKey: 's2' },
  { id: 'S3', labelKey: 's3' },
  { id: 'S4', labelKey: 's4' },
  { id: 'S5', labelKey: 's5' },
  { id: 'S6', labelKey: 's6' },
]

const STATUS_KEY: Record<SpikeStatus, string> = {
  ok: 'statusOk',
  pending: 'statusPending',
  unverified: 'statusUnverified',
}

const STATUS_COLOR: Record<SpikeStatus, string> = {
  ok: 'var(--dsw-alias-state-success)',
  pending: 'var(--dsw-alias-state-warn)',
  unverified: 'var(--dsw-alias-label-tertiary)',
}

const page: React.CSSProperties = {
  height: '100%',
  overflowY: 'auto',
  boxSizing: 'border-box',
  padding: '28px 32px 40px',
  background: 'var(--dsw-alias-bg-base)',
  color: 'var(--dsw-alias-label-primary)',
  display: 'flex',
  flexDirection: 'column',
  gap: 18,
  font: 'inherit',
}

const header: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 4 }
const titleRow: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 10 }
const h1: React.CSSProperties = { margin: 0, fontSize: 22, fontWeight: 600, letterSpacing: 0.2 }
const h2: React.CSSProperties = { margin: 0, fontSize: 15, fontWeight: 600 }
const badge: React.CSSProperties = {
  padding: '2px 8px',
  borderRadius: 999,
  fontSize: 12,
  color: 'var(--dsw-alias-label-secondary)',
  background: 'var(--dsw-alias-bg-layer-2)',
  border: '1px solid var(--dsw-alias-border-l1)',
}
const subtitle: React.CSSProperties = {
  margin: 0,
  fontSize: 13,
  color: 'var(--dsw-alias-label-secondary)',
}
const intro: React.CSSProperties = {
  margin: 0,
  maxWidth: 720,
  fontSize: 13,
  lineHeight: 1.7,
  color: 'var(--dsw-alias-label-secondary)',
}
const card: React.CSSProperties = {
  border: '1px solid var(--dsw-alias-border-l1)',
  borderRadius: 12,
  background: 'var(--dsw-alias-bg-layer-1)',
  padding: '16px 18px',
  display: 'flex',
  flexDirection: 'column',
  gap: 10,
  maxWidth: 860,
}
const cardHead: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 12,
}
const hint: React.CSSProperties = {
  margin: 0,
  fontSize: 12,
  lineHeight: 1.6,
  color: 'var(--dsw-alias-label-tertiary)',
}
const list: React.CSSProperties = {
  listStyle: 'none',
  margin: 0,
  padding: 0,
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
  gap: 8,
}
const row: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  fontSize: 13,
}
const dot = (color: string): React.CSSProperties => ({
  width: 8,
  height: 8,
  borderRadius: 999,
  background: color,
  flex: '0 0 auto',
})
const chips: React.CSSProperties = {
  listStyle: 'none',
  margin: 0,
  padding: 0,
  display: 'flex',
  flexWrap: 'wrap',
  gap: 6,
}
const chip = (present: boolean): React.CSSProperties => ({
  padding: '2px 8px',
  borderRadius: 999,
  fontSize: 12,
  border: '1px solid var(--dsw-alias-border-l1)',
  color: present
    ? 'var(--dsw-alias-label-primary)'
    : 'var(--dsw-alias-label-tertiary)',
  background: present ? 'var(--dsw-alias-bg-layer-2)' : 'transparent',
  textDecoration: present ? 'none' : 'line-through',
})
const button: React.CSSProperties = {
  padding: '5px 12px',
  borderRadius: 8,
  border: '1px solid var(--dsw-alias-border-l2)',
  background: 'var(--dsw-alias-button-primary-fill)',
  color: 'var(--dsw-alias-label-on-color)',
  fontSize: 13,
  cursor: 'pointer',
}
const buttonQuiet: React.CSSProperties = {
  ...button,
  background: 'transparent',
  color: 'var(--dsw-alias-label-primary)',
}
const buttonDisabled: React.CSSProperties = {
  ...buttonQuiet,
  cursor: 'not-allowed',
  color: 'var(--dsw-alias-label-tertiary)',
  borderColor: 'var(--dsw-alias-border-l1)',
}
const errorText: React.CSSProperties = {
  margin: 0,
  fontSize: 12,
  color: 'var(--dsw-alias-state-error)',
}
const footer: React.CSSProperties = { display: 'flex', gap: 8, maxWidth: 860 }

export interface MotaiPanelProps {
  ctx: ClientContext
}

export function MotaiPanel({ ctx }: MotaiPanelProps) {
  const t = useTranslate(ctx)
  const [health, setHealth] = React.useState<HealthReport | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)

  const check = React.useCallback(async () => {
    setBusy(true)
    setError(null)
    try {
      const response = await fetch('/api/motai/health', {
        headers: { accept: 'application/json' },
      })
      const body = (await response.json()) as ApiResult<HealthReport>
      if (!body.ok) throw new Error(`${body.code}: ${body.message}`)
      setHealth(body.data)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setBusy(false)
    }
  }, [])

  React.useEffect(() => {
    void check()
  }, [check])

  // Rendering this panel is itself the S1/S2 evidence; the host reports the rest.
  const statusOf = (id: SpikeId): SpikeStatus => {
    if (id === 'S1' || id === 'S2') return 'ok'
    return health?.spikes[id] ?? 'pending'
  }

  return (
    <div style={page}>
      <header style={header}>
        <div style={titleRow}>
          <h1 style={h1}>{t('title')}</h1>
          <span style={badge}>{t('skeletonBadge')}</span>
        </div>
        <p style={subtitle}>{t('subtitle')}</p>
      </header>

      <p style={intro}>{t('intro')}</p>

      <section style={card}>
        <div style={cardHead}>
          <h2 style={h2}>{t('spikesTitle')}</h2>
          <button style={button} onClick={() => void check()} disabled={busy}>
            {busy ? t('checking') : t('recheck')}
          </button>
        </div>
        <p style={hint}>{t('spikesHint')}</p>
        <ul style={list}>
          {SPIKE_ORDER.map(({ id, labelKey }) => {
            const status = statusOf(id)
            return (
              <li key={id} style={row}>
                <span style={dot(STATUS_COLOR[status])} />
                <span>{t(labelKey)}</span>
                <span style={{ color: 'var(--dsw-alias-label-tertiary)', fontSize: 12 }}>
                  {t(STATUS_KEY[status])}
                </span>
              </li>
            )
          })}
        </ul>
        {health ? (
          <p style={hint}>
            {t('versionLabel')}: {health.version} · {t('apiLabel')}: {health.api.prefix}
          </p>
        ) : null}
        {error ? (
          <p style={errorText}>
            {t('healthFailed')}: {error}
          </p>
        ) : null}
      </section>

      <section style={card}>
        <h2 style={h2}>{t('capsTitle')}</h2>
        <p style={hint}>{t('capsHint')}</p>
        {health ? (
          <ul style={chips}>
            {Object.entries(health.capabilities).map(([name, present]) => (
              <li key={name} style={chip(present)}>
                {name}
              </li>
            ))}
          </ul>
        ) : (
          <p style={hint}>{t('capsLoading')}</p>
        )}
      </section>

      <section style={card}>
        <div style={cardHead}>
          <h2 style={h2}>{t('bookshelfTitle')}</h2>
          <button style={buttonDisabled} disabled>
            {t('newBook')}
          </button>
        </div>
        <p style={hint}>{t('bookshelfEmpty')}</p>
      </section>

      <footer style={footer}>
        <button style={buttonQuiet} onClick={() => ctx.layout.selectPanel(null)}>
          {t('backToConsole')}
        </button>
      </footer>
    </div>
  )
}
