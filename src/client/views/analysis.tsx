/**
 * The analysis pass, Client half: the dialog that starts one, and the pane that
 * watches it and shows what it would change.
 *
 * Every view here is driven by `AnalysisStatus`, which the Host derives from the
 * run directory — so refreshing the page or closing the rail never loses a run.
 * The pane is the only place in the panel where a document is written without the
 * editor: it applies staged files, and only their auto block, on an explicit click.
 */
import * as React from 'react'
import type {
  AnalysisLayer,
  AnalysisStagedContent,
  AnalysisStagedKind,
  AnalysisStatus,
  BookTree,
  PendingAnswerItem,
  PendingView,
} from '../../core/types'
import { scanAutoRegion } from '../../core/analysis'
import { api, messageOf } from '../api'
import { PendingCard } from '../pending'
import type { Translate } from '../ctx'
import { useFocusTrap } from '../focus'
import { useHoverTip } from '../hover-tip'
import { LineDiff } from './doc-view'
import {
  button,
  dialogCard,
  dialogOverlay,
  dialogTitle,
  errorText,
  hint,
  label,
  linkButton,
  primary,
  row,
  select,
  spacer,
  uiFont,
} from '../styles'

/** How often a running pass is polled; the writing receipt uses the same rhythm. */
const POLL_MS = 4000

const kindStyle: React.CSSProperties = {
  fontSize: uiFont(10),
  padding: '1px 5px',
  borderRadius: 4,
  border: '1px solid var(--mt-line)',
  color: 'var(--mt-text-2)',
  whiteSpace: 'nowrap',
}

const mono: React.CSSProperties = {
  fontFamily: 'ui-monospace, SFMono-Regular, monospace',
  fontSize: uiFont(11),
  lineHeight: 1.55,
  whiteSpace: 'pre-wrap',
  wordBreak: 'break-word',
  margin: 0,
}

/** `mm:ss`, for the "running 2:13" line. */
function clock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

/** `8s` / `3m`, short enough to sit in a hint line in both languages. */
function since(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m`
}

/* The active step pulses: a step that takes a minute must not look frozen. */
const LIVE_CSS = `
@keyframes motai-analysis-pulse { 50% { opacity: 0.3; } }
.motai-analysis-live { animation: motai-analysis-pulse 1.8s ease-in-out infinite; }
`

const stepRow: React.CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  gap: 4,
}

const stepChip: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 3,
  fontSize: uiFont(10.5),
  padding: '2px 6px',
  borderRadius: 5,
  border: '1px solid var(--mt-line)',
  color: 'var(--mt-text-3)',
  whiteSpace: 'nowrap',
  fontVariantNumeric: 'tabular-nums',
}

const stepTone: Record<'done' | 'active' | 'pending', React.CSSProperties> = {
  done: { color: 'var(--mt-text-2)', border: '1px solid var(--mt-line-2)' },
  active: {
    color: 'var(--mt-text)',
    border: '1px solid var(--mt-accent-line)',
    background: 'var(--mt-surface-2)',
  },
  pending: {},
}

const stepTrack: React.CSSProperties = { display: 'flex', gap: 2 }

const nowText: React.CSSProperties = {
  fontSize: uiFont(12.5),
  color: 'var(--mt-text)',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
}

/* ---------------------------------- hook ---------------------------------- */

/**
 * The open run for one layer, if any.
 *
 * Mount once per tab: on mount it asks the Host whether a run exists (so a page
 * refresh lands back in the result view), then polls while it is running.
 */
export function useAnalysisRun(
  bookId: string,
  layer: AnalysisLayer,
  onError: (message: string) => void,
): {
  /** The run opened for this layer, if any. */
  status: AnalysisStatus | null
  /** Any open run, even one belonging to another layer — starting is one-at-a-time. */
  any: AnalysisStatus | null
  refresh: () => Promise<void>
  clear: () => void
} {
  const [status, setStatus] = React.useState<AnalysisStatus | null>(null)
  const [any, setAny] = React.useState<AnalysisStatus | null>(null)
  const errorRef = React.useRef(onError)
  errorRef.current = onError
  const alive = React.useRef(true)

  const refresh = React.useCallback(async (): Promise<void> => {
    try {
      const next = await api.analysisStatus(bookId)
      if (!alive.current) return
      setAny(next.runId !== null ? next : null)
      setStatus(next.runId !== null && next.layer === layer ? next : null)
    } catch (cause) {
      errorRef.current(messageOf(cause))
    }
  }, [bookId, layer])

  React.useEffect(() => {
    alive.current = true
    void refresh()
    return () => {
      alive.current = false
    }
  }, [refresh])

  React.useEffect(() => {
    if (status?.state !== 'running') return
    const handle = window.setInterval(() => void refresh(), POLL_MS)
    return () => window.clearInterval(handle)
  }, [status?.state, refresh])

  return {
    status,
    any,
    refresh,
    clear: () => setStatus(null),
  }
}

/* --------------------------------- dialog --------------------------------- */

export interface AnalysisDialogProps {
  bookId: string
  layer: AnalysisLayer
  t: Translate
  /** Chapters this layer still has work for; the batch is capped at 20. */
  pending: number
  onClose: () => void
  onStarted: () => void
  onError: (message: string) => void
}

export function AnalysisDialog({
  bookId,
  layer,
  t,
  pending,
  onClose,
  onStarted,
  onError,
}: AnalysisDialogProps) {
  const [tree, setTree] = React.useState<BookTree | null>(null)
  const [volume, setVolume] = React.useState('')
  const [depth, setDepth] = React.useState<'standard' | 'deep'>('standard')
  const [overwrite, setOverwrite] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const trapped = useFocusTrap<HTMLDivElement>(true, () => {
    if (!busy) onClose()
  })

  React.useEffect(() => {
    let live = true
    void api
      .tree(bookId)
      .then((next) => {
        if (live) setTree(next)
      })
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [bookId])

  const volumes = tree?.volumes.filter((entry) => entry.id.length > 0) ?? []
  const batch = Math.min(20, pending)
  const allChapters = tree?.volumes.flatMap((entry) => entry.chapters) ?? []
  const averageWords =
    allChapters.length === 0 ? 0 : Math.round((tree?.words ?? 0) / allChapters.length)
  const batchWords = averageWords * batch
  // Rough on purpose: reading + one card per chapter + one assembly, with the deep
  // pass costing more than double. The exact number belongs to the session's usage.
  const low = Math.round((batchWords * (depth === 'deep' ? 3.5 : 2.2)) / 10000)
  const high = Math.round((batchWords * (depth === 'deep' ? 6 : 3.5)) / 10000)

  const start = async (): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      await api.startAnalysis({
        bookId,
        layer,
        ...(volume.length > 0 ? { volume } : {}),
        depth,
        ...(layer === 'beats' ? { overwriteBeats: overwrite } : {}),
      })
      onStarted()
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
        style={{ ...dialogCard, width: 'min(560px, 100%)' }}
        role="dialog"
        aria-modal="true"
        aria-label={t('analysisTitle')}
      >
        <h2 style={dialogTitle}>{t('analysisTitle')}</h2>
        <span style={hint}>{t('analysisRunHint')}</span>

        <div style={{ ...row, flexWrap: 'wrap' }}>
          <span style={label}>{t('analysisRange')}</span>
          <select
            style={{ ...select, width: 170 }}
            value={volume}
            onChange={(event) => setVolume(event.currentTarget.value)}
          >
            <option value="">{t('analysisRangeAll')}</option>
            {volumes.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {t('analysisRangeVolume')} · {entry.title}
              </option>
            ))}
          </select>
        </div>

        {layer === 'beats' ? null : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span style={label}>{t('analysisDepth')}</span>
            <label style={{ ...hint, display: 'flex', gap: 6, alignItems: 'center' }}>
              <input
                type="radio"
                name="motai-analysis-depth"
                checked={depth === 'standard'}
                onChange={() => setDepth('standard')}
              />
              {t('analysisDepthStandard')} · {t('analysisDepthStandardHint')}
            </label>
            <label style={{ ...hint, display: 'flex', gap: 6, alignItems: 'center' }}>
              <input
                type="radio"
                name="motai-analysis-depth"
                checked={depth === 'deep'}
                onChange={() => setDepth('deep')}
              />
              {t('analysisDepthDeep')} · {t('analysisDepthDeepHint')}
            </label>
          </div>
        )}

        {layer === 'beats' ? (
          <label style={{ ...hint, display: 'flex', gap: 6, alignItems: 'center' }}>
            <input
              type="checkbox"
              checked={overwrite}
              onChange={(event) => setOverwrite(event.currentTarget.checked)}
            />
            {t('analysisOverwriteBeats')}
          </label>
        ) : null}

        <span style={hint}>{t('analysisBatch').replace('{n}', String(batch))}</span>
        {batchWords > 0 && low > 0 ? (
          <span style={hint}>
            {t('analysisTokenEstimate')
              .replace('{words}', String(batchWords))
              .replace('{low}', String(low))
              .replace('{high}', String(high))}
          </span>
        ) : null}
        <span style={{ ...hint, color: 'var(--mt-text-2)' }}>{t('analysisTokenNotice')}</span>
        {error !== null ? <span style={errorText}>{error}</span> : null}

        <div style={row}>
          <span style={spacer} />
          <button style={button} disabled={busy} onClick={onClose}>
            {t('cancel')}
          </button>
          <button style={primary} disabled={busy} onClick={() => void start()}>
            {busy ? t('loading') : t('analysisStart')}
          </button>
        </div>
      </div>
    </div>
  )
}

/* ---------------------------------- pane ---------------------------------- */

export interface AnalysisPaneProps {
  bookId: string
  layer: AnalysisLayer
  t: Translate
  status: AnalysisStatus
  /** The analysis session's pending question, when it is blocked on one. */
  pending?: PendingView | null
  onAnswerPending?: (view: PendingView, answers: PendingAnswerItem[]) => void
  answerBusy?: boolean
  answerError?: string | null
  onJumpSession?: (sessionId: string) => void
  /** Leave the pane; the run stays on disk and comes back when the tab reopens. */
  onExit: () => void
  /** Applied or discarded: refresh the list and coverage, then leave. */
  onDone: (applied: number) => void
  onError: (message: string) => void
  /** Ask the hook for fresh status (after stop / resume). */
  onRefresh: () => void
}

const selectable = (kind: AnalysisStagedKind): boolean => kind === 'create' || kind === 'update'

export function AnalysisPane({
  bookId,
  layer,
  t,
  status,
  pending,
  onAnswerPending,
  answerBusy,
  answerError,
  onJumpSession,
  onExit,
  onDone,
  onError,
  onRefresh,
}: AnalysisPaneProps) {
  const [busy, setBusy] = React.useState(false)
  const [openPath, setOpenPath] = React.useState<string | null>(null)
  const [staged, setStaged] = React.useState<AnalysisStagedContent | null>(null)
  const [showReport, setShowReport] = React.useState(false)
  const [confirmDiscard, setConfirmDiscard] = React.useState(false)
  const [chosen, setChosen] = React.useState<Set<string>>(new Set())
  const [, tick] = React.useState(0)
  const tip = useHoverTip()

  // A pass can sit on one long chapter for a minute: the clock keeps moving so the
  // pane never looks frozen just because the card count has not changed.
  React.useEffect(() => {
    if (status.state !== 'running') return
    const handle = window.setInterval(() => tick((value) => value + 1), 1000)
    return () => window.clearInterval(handle)
  }, [status.state])

  const signature = status.staged.map((file) => `${file.path}:${file.kind}`).join('|')
  React.useEffect(() => {
    setChosen(new Set(status.staged.filter((file) => selectable(file.kind)).map((file) => file.path)))
    // Re-seed only when the staged set itself changed, not on every poll.
  }, [status.runId, signature])

  const errorRef = React.useRef(onError)
  errorRef.current = onError

  React.useEffect(() => {
    if (openPath === null) {
      setStaged(null)
      return
    }
    let live = true
    void api
      .readStaged({ bookId, runId: status.runId ?? '', path: openPath })
      .then((next) => {
        if (live) setStaged(next)
      })
      .catch((cause) => errorRef.current(messageOf(cause)))
    return () => {
      live = false
    }
  }, [bookId, openPath, status.runId])

  const toggle = (path: string): void => {
    setChosen((current) => {
      const next = new Set(current)
      if (next.has(path)) next.delete(path)
      else next.add(path)
      return next
    })
  }

  const apply = async (): Promise<void> => {
    if (!status.runId) return
    setBusy(true)
    try {
      const result = await api.applyAnalysis({
        bookId,
        runId: status.runId,
        paths: [...chosen],
      })
      onDone(result.applied)
    } catch (cause) {
      onError(messageOf(cause))
    } finally {
      setBusy(false)
    }
  }

  const discard = async (): Promise<void> => {
    if (!status.runId) return
    setBusy(true)
    try {
      await api.discardAnalysis({ bookId, runId: status.runId })
      setConfirmDiscard(false)
      onDone(0)
    } catch (cause) {
      onError(messageOf(cause))
    } finally {
      setBusy(false)
    }
  }

  const stop = async (): Promise<void> => {
    if (!status.runId) return
    setBusy(true)
    try {
      await api.cancelAnalysis({ bookId, runId: status.runId })
      onRefresh()
    } catch (cause) {
      onError(messageOf(cause))
    } finally {
      setBusy(false)
    }
  }

  const resume = async (): Promise<void> => {
    if (!status.runId) return
    setBusy(true)
    try {
      await api.continueAnalysis({ bookId, runId: status.runId })
      onRefresh()
    } catch (cause) {
      onError(messageOf(cause))
    } finally {
      setBusy(false)
    }
  }

  /**
   * Leaving is allowed only while the pass is running: a finished run is a decision
   * (apply or discard), and wandering off would hide an unreviewed result.
   */
  const back = (
    <div style={{ ...row, alignItems: 'center' }}>
      {status.state === 'running' ? (
        <button style={linkButton} onClick={onExit}>
          ‹ {t(`rail_${layer}`)}
        </button>
      ) : null}
      <span style={{ ...hint, flex: '1 1 auto', minWidth: 0 }}>
        {status.state === 'ready' ? t('analysisResult') : t('analysisTitle')}
      </span>
    </div>
  )

  if (status.state === 'running') {
    const live = status.live ?? null
    const total = status.scope.chapters
    const staged = live !== null ? live.staged : status.staged.length
    const elapsed = clock(Date.now() - Date.parse(status.createdAt ?? new Date().toISOString()))

    /*
     * The phase is the last step with evidence — never a counter carried over from
     * an earlier run. `live.report` only exists when this run wrote the report, so
     * a finished run from last week cannot look like the current one.
     */
    const phase: 'read' | 'extract' | 'assemble' | 'report' =
      live?.report === true
        ? 'report'
        : staged > 0
          ? 'assemble'
          : live !== null && live.reads < total
            ? 'read'
            : 'extract'
    const order = ['read', 'extract', 'assemble', 'report'] as const
    const current = order.indexOf(phase)
    const toneOf = (index: number): 'done' | 'active' | 'pending' =>
      index < current ? 'done' : index === current ? 'active' : 'pending'
    // A batch assembled from cards already in the library never reads: show "—"
    // rather than a 0/20 that looks like the run did nothing.
    const readCount =
      live === null ? '' : live.reads === 0 && phase !== 'read' ? '—' : `${live.reads}/${total}`
    const steps: Array<{ key: string; label: string; count: string; tone: 'done' | 'active' | 'pending' }> = [
      { key: 'read', label: t('analysisStepRead'), count: readCount, tone: toneOf(0) },
      {
        key: 'cards',
        label: t('analysisStepCards'),
        count: total === 0 ? '' : `${status.done}/${total}`,
        tone: toneOf(1),
      },
      {
        key: 'assemble',
        label: t('analysisStepAssemble'),
        count: staged > 0 ? String(staged) : '',
        tone: toneOf(2),
      },
      { key: 'report', label: t('analysisStepReport'), count: '', tone: toneOf(3) },
    ]

    /*
     * Activity is "the newer of a committed event and a model-stream frame".
     * Reading a file is quick but generating twenty cards takes a minute: without
     * the stream, that minute looks exactly like a dead run.
     */
    const seen = [live?.updatedAt, live?.streamingAt]
      .filter((value): value is string => typeof value === 'string')
      .map((value) => Date.parse(value))
    const lastMs = seen.length === 0 ? 0 : Math.max(...seen)
    const idleMs = lastMs === 0 ? 0 : Date.now() - lastMs
    const streaming =
      typeof live?.streamingAt === 'string' && Date.now() - Date.parse(live.streamingAt) < 5000
    const stale = live !== null && idleMs > 90_000
    const waiting = pending ?? null
    const now =
      waiting !== null
        ? waiting.kind === 'approval'
          ? t('analysisWaitingApproval')
          : t('analysisWaiting')
        : live === null
        ? t('analysisNoLive')
        : phase === 'assemble' && live.writingNow !== null
          ? t('analysisNowWrite').replace('{path}', live.writingNow)
          : phase === 'assemble'
            ? t('analysisAssembling').replace('{layer}', t(`rail_${layer}`))
            : phase === 'report'
              ? t('analysisNowReport')
              : phase === 'read'
                ? live.readNow === null
                  ? t('analysisNowReading')
                  : t('analysisNowRead').replace('{title}', live.readNow)
                : streaming
                  ? t('analysisNowExtract')
                  : t('analysisNowExtractIdle')
    const activity =
      idleMs === 0
        ? null
        : stale
          ? t('analysisActivityStale').replace('{time}', since(idleMs))
          : t('analysisActivityAgo').replace('{time}', since(idleMs))

    const sessionId = status.sessionId
    return (
      <>
        <style>{LIVE_CSS}</style>
        {back}
        <div style={{ ...row, alignItems: 'center' }}>
          <span style={hint}>{`${t(`rail_${layer}`)} · ${t('analysisRunning')} · ${elapsed}`}</span>
          <span style={spacer} />
          {sessionId === null || onJumpSession === undefined ? null : (
            <button style={linkButton} onClick={() => onJumpSession(sessionId)}>
              {t('pendingJump')}
            </button>
          )}
          <button style={button} disabled={busy} onClick={() => void stop()}>
            {busy ? t('analysisStopping') : t('analysisStop')}
          </button>
        </div>
        <div style={stepRow}>
          {steps.map((entry) => (
            <span key={entry.key} style={{ ...stepChip, ...stepTone[entry.tone] }}>
              {entry.tone === 'done' ? '✓ ' : ''}
              {entry.label}
              {entry.count.length > 0 ? ` ${entry.count}` : ''}
            </span>
          ))}
        </div>
        <div style={stepTrack}>
          {steps.map((entry) => (
            <span
              key={entry.key}
              className={entry.tone === 'active' ? 'motai-analysis-live' : undefined}
              style={{
                flex: '1 1 0',
                height: 2,
                borderRadius: 1,
                background: entry.tone === 'pending' ? 'var(--mt-line)' : 'var(--mt-accent)',
                opacity: entry.tone === 'done' ? 0.5 : 1,
              }}
            />
          ))}
        </div>
        <span style={nowText} {...tip.tip({ label: now, multiline: true })}>
          {now}
        </span>
        {live?.line ? (
          <span
            style={{ ...hint, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
            {...tip.tip({ label: live.line, multiline: true })}
          >
            {t('analysisSaid').replace('{line}', live.line)}
          </span>
        ) : null}
        {activity !== null && waiting === null ? (
          <span style={{ ...hint, color: stale ? 'var(--mt-warn)' : undefined }}>
            {activity}
            {streaming && !stale ? ` · ${t('analysisStreaming')}` : ''}
          </span>
        ) : null}
        {waiting === null || onAnswerPending === undefined || onJumpSession === undefined ? null : (
          <PendingCard
            view={waiting}
            t={t}
            busy={answerBusy === true}
            error={answerError ?? null}
            onSubmit={(answers) => onAnswerPending(waiting, answers)}
            onJump={onJumpSession}
            jump={false}
          />
        )}
        {tip.node}
      </>
    )
  }

  if (status.state === 'cancelled') {
    return (
      <>
        {back}
        <span style={hint}>{t('analysisStopped')}</span>
        {confirmDiscard ? (
          <DiscardAsk t={t} busy={busy} onCancel={() => setConfirmDiscard(false)} onConfirm={() => void discard()} />
        ) : (
          <div style={row}>
            <span style={spacer} />
            <button style={button} disabled={busy} onClick={() => setConfirmDiscard(true)}>
              {t('analysisDiscard')}
            </button>
          </div>
        )}
      </>
    )
  }

  if (status.state === 'interrupted') {
    return (
      <>
        {back}
        <span style={hint}>{t('analysisInterrupted')}</span>
        <div style={{ ...row, alignItems: 'center' }}>
          <span style={spacer} />
          <button style={primary} disabled={busy} onClick={() => void resume()}>
            {t('analysisContinue')}
          </button>
          <button style={button} disabled={busy} onClick={() => setConfirmDiscard(true)}>
            {t('analysisDiscard')}
          </button>
        </div>
        {confirmDiscard ? (
          <DiscardAsk t={t} busy={busy} onCancel={() => setConfirmDiscard(false)} onConfirm={() => void discard()} />
        ) : null}
      </>
    )
  }

  const regionOf = (text: string): string => {
    const scan = scanAutoRegion(text)
    return scan.kind === 'one' ? scan.region.inner : ''
  }

  return (
    <>
      {back}
      <div style={{ ...row, alignItems: 'center' }}>
        <span style={hint}>
          {t('analysisSummary')
            .replace('{chapters}', String(status.scope.chapters))
            .replace('{files}', String(status.staged.length))}
        </span>
        <span style={spacer} />
        {status.report !== null ? (
          <button style={linkButton} onClick={() => setShowReport((value) => !value)}>
            {showReport ? t('analysisClose') : t('analysisReport')}
          </button>
        ) : null}
      </div>

      {showReport && status.report !== null ? (
        <pre style={{ ...mono, maxHeight: 160, overflowY: 'auto', padding: 8, border: '1px solid var(--mt-line)', borderRadius: 6 }}>
          {status.report.trim().length > 0 ? status.report : t('analysisReportEmpty')}
          {status.reportTruncated ? '\n…' : ''}
        </pre>
      ) : null}

      {status.staged.length === 0 ? (
        <span style={hint}>{t('analysisNoStaged')}</span>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, overflowY: 'auto' }}>
          {status.staged.map((file) => {
            const canPick = selectable(file.kind)
            const open = openPath === file.path
            return (
              <div key={file.path} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div style={{ ...row, alignItems: 'center' }}>
                  <input
                    type="checkbox"
                    checked={chosen.has(file.path)}
                    disabled={!canPick}
                    onChange={() => toggle(file.path)}
                  />
                  <span
                    style={{
                      flex: '1 1 auto',
                      minWidth: 0,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      fontSize: uiFont(12),
                    }}
                    {...tip.tip({ label: file.path, multiline: true })}
                  >
                    {file.path}
                  </span>
                  <span style={kindStyle}>{t(`analysisKind${file.kind[0]!.toUpperCase()}${file.kind.slice(1)}`)}</span>
                  {file.added + file.removed > 0 ? (
                    <span style={{ ...hint, whiteSpace: 'nowrap' }}>
                      +{file.added} −{file.removed}
                    </span>
                  ) : null}
                  <button
                    style={linkButton}
                    onClick={() => setOpenPath((current) => (current === file.path ? null : file.path))}
                  >
                    {open ? t('analysisClose') : t('analysisOpen')}
                  </button>
                </div>
                {open ? (
                  staged === null || staged.path !== file.path ? (
                    <pre style={{ ...mono, maxHeight: 220, overflow: 'auto', padding: 8, border: '1px solid var(--mt-line)', borderRadius: 6 }}>
                      {t('loading')}
                    </pre>
                  ) : (
                    <LineDiff
                      before={regionOf(staged.target)}
                      after={regionOf(staged.staged)}
                      maxHeight={220}
                    />
                  )
                ) : null}
              </div>
            )
          })}
        </div>
      )}

      <span style={hint}>{t('analysisDiffHint')}</span>

      {confirmDiscard ? (
        <DiscardAsk t={t} busy={busy} onCancel={() => setConfirmDiscard(false)} onConfirm={() => void discard()} />
      ) : (
        <div style={row}>
          <button style={button} disabled={busy} onClick={() => setConfirmDiscard(true)}>
            {t('analysisDiscard')}
          </button>
          <span style={spacer} />
          <button
            style={primary}
            disabled={busy || chosen.size === 0}
            onClick={() => void apply()}
          >
            {chosen.size === 0 ? t('analysisApplyNone') : t('analysisApply').replace('{n}', String(chosen.size))}
          </button>
        </div>
      )}
      {tip.node}
    </>
  )
}

function DiscardAsk({
  t,
  busy,
  onCancel,
  onConfirm,
}: {
  t: Translate
  busy: boolean
  onCancel: () => void
  onConfirm: () => void
}): React.ReactElement {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: 8, border: '1px solid var(--mt-line)', borderRadius: 6 }}>
      <span style={{ fontSize: uiFont(12) }}>{t('analysisDiscardAsk')}</span>
      <div style={{ ...row, gap: 6 }}>
        <button style={primary} disabled={busy} onClick={onConfirm}>
          {t('analysisDiscard')}
        </button>
        <button style={button} disabled={busy} onClick={onCancel}>
          {t('cancel')}
        </button>
      </div>
    </div>
  )
}
