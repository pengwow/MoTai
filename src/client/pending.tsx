/**
 * What a Session is blocked on: one question, asked in the panel.
 *
 * DSH renders `ask_user_question` inside the conversation. The panel is a different
 * surface, so a writing session that stops to ask "which way should this go?" used to
 * look like a run that never finishes — the author had no idea a choice was waiting
 * for them. This module polls the Host for that state and renders the same question
 * as a card above the composer (and inside the analysis pane), so the answer can be
 * given without leaving the page.
 *
 * The card is a *view*: it holds only what the author picked, and the caller sends
 * the batch. Nothing here writes to the manuscript.
 */
import * as React from 'react'
import type { PendingAnswerItem, PendingQuestion, PendingView, PendingViewSet } from '../core/types'
import { api } from './api'
import type { Translate } from './ctx'
import { useHoverTip } from './hover-tip'
import { button, hint, linkButton, primary, row, spacer, uiFont } from './styles'

/** How often the panel asks whether a session is waiting. Matches the composer poll. */
const POLL_MS = 3000

/** Both of the book's sessions, refreshed on a slow loop and after an answer. */
export function usePendingQuestions(bookId: string): {
  pending: PendingViewSet
  refresh: () => Promise<void>
} {
  const [pending, setPending] = React.useState<PendingViewSet>({ writing: null, analysis: null })
  const refresh = React.useCallback(async (): Promise<void> => {
    try {
      const next = await api.pendingOf(bookId)
      setPending(next)
    } catch {
      // A transient read failure keeps the last answer on screen; the next tick retries.
    }
  }, [bookId])
  React.useEffect(() => {
    void refresh()
    const handle = window.setInterval(() => {
      // A background tab does not need to ask; coming back refreshes immediately anyway.
      if (typeof document !== 'undefined' && document.hidden) return
      void refresh()
    }, POLL_MS)
    return () => window.clearInterval(handle)
  }, [refresh])
  return { pending, refresh }
}

/* --------------------------------- styles --------------------------------- */

const card: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 7,
  padding: '9px 11px',
  borderRadius: 10,
  border: '1px solid var(--mt-accent-line)',
  background: 'var(--mt-surface)',
}

const head: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  fontSize: uiFont(11),
  color: 'var(--mt-text-2)',
}

const badge: React.CSSProperties = {
  fontSize: uiFont(10),
  padding: '1px 6px',
  borderRadius: 999,
  border: '1px solid var(--mt-accent-line)',
  color: 'var(--mt-accent)',
  whiteSpace: 'nowrap',
}

const questionText: React.CSSProperties = {
  fontSize: uiFont(12.5),
  lineHeight: 1.5,
  color: 'var(--mt-text)',
}

const detailText: React.CSSProperties = {
  fontSize: uiFont(11),
  color: 'var(--mt-text-3)',
  lineHeight: 1.5,
}

const options: React.CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  gap: 5,
}

const option: React.CSSProperties = {
  height: 25,
  padding: '0 9px',
  borderRadius: 6,
  border: '1px solid var(--mt-line-2)',
  background: 'var(--mt-surface)',
  color: 'var(--mt-text-2)',
  font: 'inherit',
  fontSize: uiFont(11.5),
  cursor: 'pointer',
  whiteSpace: 'nowrap',
}

const optionOn: React.CSSProperties = {
  ...option,
  border: '1px solid var(--mt-accent)',
  color: 'var(--mt-text)',
  background: 'color-mix(in srgb, var(--mt-accent) 10%, transparent)',
}

const customInput: React.CSSProperties = {
  height: 26,
  padding: '0 8px',
  borderRadius: 6,
  border: '1px solid var(--mt-line-2)',
  background: 'var(--mt-surface-2)',
  color: 'var(--mt-text)',
  font: 'inherit',
  fontSize: uiFont(11.5),
  width: '100%',
  boxSizing: 'border-box',
}

const scroll: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
  maxHeight: '34vh',
  overflowY: 'auto',
}

const failure: React.CSSProperties = {
  fontSize: uiFont(11),
  color: 'var(--mt-error)',
}

/* ---------------------------------- card ---------------------------------- */

export interface PendingCardProps {
  view: PendingView
  t: Translate
  busy: boolean
  error: string | null
  onSubmit: (answers: PendingAnswerItem[]) => void
  onJump: (sessionId: string) => void
  /** `false` when the lightbox around the card already offers the jump (the rail). */
  jump?: boolean
}

/**
 * The question, its options, and a way out of the panel.
 *
 * One submit covers every question of the call, because the tool expects one answer
 * item per question; a question counts as answered with a selection or a sentence.
 */
export function PendingCard({
  view,
  t,
  busy,
  error,
  onSubmit,
  onJump,
  jump = true,
}: PendingCardProps): React.ReactElement {
  const [picked, setPicked] = React.useState<Record<string, string[]>>({})
  const [custom, setCustom] = React.useState<Record<string, string>>({})
  const tip = useHoverTip()
  const questions = view.questions

  const toggle = (question: PendingQuestion, label: string): void => {
    setPicked((current) => {
      const before = current[question.id] ?? []
      const next =
        question.multiSelect === true
          ? before.includes(label)
            ? before.filter((item) => item !== label)
            : [...before, label]
          : [label]
      return { ...current, [question.id]: next }
    })
  }

  const answers = (): PendingAnswerItem[] =>
    questions.map((question) => {
      const customText = (custom[question.id] ?? '').trim()
      return {
        id: question.id,
        selected: picked[question.id] ?? [],
        ...(customText.length > 0 ? { custom: customText } : {}),
      }
    })

  const ready = questions.every(
    (question) =>
      (picked[question.id]?.length ?? 0) > 0 || (custom[question.id] ?? '').trim().length > 0,
  )

  return (
    <div className="motai-pending" style={card}>
      <div style={head}>
        <span style={badge}>{t('pendingTitle')}</span>
        {questions.length > 0 && questions[0]?.header !== undefined ? (
          <span>{questions[0].header}</span>
        ) : null}
        <span style={spacer} />
        {jump ? (
          <button style={linkButton} onClick={() => onJump(view.sessionId)}>
            {t('pendingJump')}
          </button>
        ) : null}
      </div>

      {questions.length === 0 ? (
        <span style={questionText}>
          {view.kind === 'approval' ? t('pendingApproval') : t('pendingQuestionFallback')}
        </span>
      ) : (
        <div style={scroll}>
          {questions.map((question) => (
            <div key={question.id} style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <span style={questionText}>{question.question}</span>
              {question.detail === undefined ? null : <span style={detailText}>{question.detail}</span>}
              {question.options === undefined || question.options.length === 0 ? null : (
                <div style={options}>
                  {question.options.map((choice) => {
                    const on = (picked[question.id] ?? []).includes(choice.label)
                    return (
                      <button
                        key={choice.label}
                        type="button"
                        style={on ? optionOn : option}
                        {...(choice.description
                          ? tip.tip({ label: choice.description, multiline: true })
                          : {})}
                        onClick={() => toggle(question, choice.label)}
                      >
                        {choice.label}
                      </button>
                    )
                  })}
                </div>
              )}
              <input
                style={customInput}
                value={custom[question.id] ?? ''}
                placeholder={t('pendingCustomPlaceholder')}
                onChange={(event) =>
                  setCustom((current) => ({ ...current, [question.id]: event.target.value }))
                }
              />
            </div>
          ))}
        </div>
      )}

      {error === null ? null : <span style={failure}>{error}</span>}

      <div style={{ ...row, alignItems: 'center' }}>
        <span style={hint}>{t('pendingHint')}</span>
        <span style={spacer} />
        {questions.length === 0 ? null : (
          <button
            style={primary}
            disabled={busy || !ready}
            onClick={() => onSubmit(answers())}
          >
            {busy ? t('loading') : t('pendingSubmit')}
          </button>
        )}
        {questions.length === 0 && jump ? (
          <button style={button} onClick={() => onJump(view.sessionId)}>
            {t('pendingJump')}
          </button>
        ) : null}
      </div>
      {tip.node}
    </div>
  )
}
