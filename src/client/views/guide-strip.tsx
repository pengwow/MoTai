/**
 * The one visible trace of the opening-guide task in the writing desk.
 *
 * The wizard closes before the agent has written anything, so without this the
 * author lands on an empty chapter and has no idea whether the task started. It
 * asks the Host for *this request's* answer, so a queued prompt reads as "sent",
 * never as the previous action's answer. The strip is a view: dismissing it only
 * hides the card, the task and its files are untouched.
 */
import * as React from 'react'
import { api } from '../api'
import type { Translate } from '../ctx'
import { linkButton, uiFont } from '../styles'

/** Matches the composer's own receipt poll; a guide turn is slow by nature. */
const POLL_MS = 2500

const box: React.CSSProperties = {
  margin: '8px 16px 0',
  padding: '9px 12px',
  borderRadius: 8,
  border: '1px solid var(--mt-accent-line)',
  background: 'var(--mt-surface)',
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
}
const head: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  fontSize: uiFont(11.5),
  color: 'var(--mt-text-2)',
  flexWrap: 'wrap',
}
const title: React.CSSProperties = {
  color: 'var(--mt-accent)',
  fontWeight: 600,
}
const answer: React.CSSProperties = {
  margin: 0,
  maxHeight: 180,
  overflowY: 'auto',
  whiteSpace: 'pre-wrap',
  wordBreak: 'break-word',
  font: 'inherit',
  fontSize: uiFont(12),
  lineHeight: 1.7,
  color: 'var(--mt-text)',
}

export interface GuideStripProps {
  bookId: string
  requestId: string
  t: Translate
  onOpenSession: () => void
  onDone?: () => void
}

export function GuideStrip(props: GuideStripProps): React.ReactElement | null {
  const { bookId, requestId, t } = props
  const [text, setText] = React.useState('')
  const [truncated, setTruncated] = React.useState(false)
  const [hidden, setHidden] = React.useState(false)
  /** A turn streams several assistant messages; only the end of the turn is "done". */
  const [finished, setFinished] = React.useState(false)

  React.useEffect(() => {
    if (hidden) return
    let stopped = false
    let timer: number | null = null
    const tick = async (): Promise<void> => {
      let answer: { text: string; truncated: boolean }
      try {
        answer = await api.sessionReceipt(bookId, requestId)
      } catch {
        // A Host restart or a transient read error: the next tick retries, and the
        // strip keeps saying "sent" instead of inventing a failure.
        timer = window.setTimeout(() => void tick(), POLL_MS)
        return
      }
      if (stopped) return
      if (answer.text.length > 0) {
        setText(answer.text)
        setTruncated(answer.truncated)
      }
      let busy = true
      try {
        const state = await api.sessionState(bookId)
        if (stopped) return
        busy = state.running || state.queue.length > 0 || state.pendingInput.length > 0
      } catch {
        // Unknown state: keep polling rather than calling a paused turn "done".
      }
      try {
        const pending = await api.pendingOf(bookId)
        if (stopped) return
        // A question/approval pauses the turn: the guide is not finished yet.
        if (pending.writing !== null) busy = true
      } catch {
        // A pending read is an optimization; the state above is enough.
      }
      if (!busy && answer.text.length > 0) {
        setFinished(true)
        return
      }
      timer = window.setTimeout(() => void tick(), POLL_MS)
    }
    void tick()
    return () => {
      stopped = true
      if (timer !== null) window.clearTimeout(timer)
    }
  }, [bookId, requestId, hidden])

  if (hidden) return null
  const done = finished && text.length > 0
  return (
    <div style={box} role="status">
      <div style={head}>
        <span style={title}>{done ? t('guideStripDone') : t('guideStripRunning')}</span>
        <button style={linkButton} onClick={props.onOpenSession}>
          {t('guideStripOpen')}
        </button>
        <span style={{ flex: '1 1 auto' }} />
        <button
          style={linkButton}
          onClick={() => {
            setHidden(true)
            props.onDone?.()
          }}
        >
          {t('guideStripDismiss')}
        </button>
      </div>
      {done ? (
        <>
          <pre style={answer}>{text}</pre>
          {truncated ? <span style={head}>{t('receiptTruncated')}</span> : null}
        </>
      ) : (
        <span style={{ ...head, color: 'var(--mt-text-3)' }}>{t('guideStripIdle')}</span>
      )}
    </div>
  )
}
