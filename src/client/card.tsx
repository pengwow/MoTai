/**
 * Browser half of the `motai/write-proposal` action card.
 *
 * The Host half (`src/host/proposal.ts`) only registers the *kind*: it validates
 * `details`, decides the verbs and performs the write. It cannot draw anything.
 * The shared card frame renders a **dismiss-only fallback** for an action no
 * Client half registered a body for — which is exactly why the card first
 * appeared with 「放弃」 but no 「应用」 (v0.18.0).
 *
 * So this module registers the body with the shared registry the action-cards
 * Client plugin provides as the `actionCards` service. Two constraints come from
 * that side and are the reason nothing here imports Harness packages:
 *
 * - the body receives the frame's own `summary`/`Folded`/`act`/`t`, so it never
 *   touches the proposal projection or the Remote itself;
 * - `actionCards` is declared through `ctx.inject` rather than the bundle's hard
 *   `inject` list: a profile without the action-cards plugin must still get the
 *   whole Motai panel, not nothing.
 *
 * Visuals reuse the panel's own token layer (`.motai-root` + `MT_THEME_CSS`) so
 * the card looks like the rest of Motai inside the conversation.
 */
import * as React from 'react'
import { countWords, formatCount } from '../core/words'
import type { ClientContext } from './ctx'
import { button, errorText, hint, metaText, primary, row, spacer, uiFont } from './styles'
import { MT_ROOT_CLASS, MT_THEME_CSS } from './theme'

/** Value of the card's `action`; must equal `PROPOSAL_ACTION` in the Host half. */
export const PROPOSAL_ACTION = 'motai/write-proposal'

/** Locale namespace the body's copy comes from: the panel's own dictionary. */
const PROPOSAL_LOCALE = 'motai'

/** Fields `propose_action` was called with (Host-validated, re-read leniently here). */
export interface ProposalDetails {
  chapterId: string
  proposed: string
  summary?: string
  etag?: string
}

/** One card as the frame hands it to a body. */
export interface ActionCardProposalLike {
  readonly callId: string
  readonly turn: number
  readonly action: string
  readonly title: string
  readonly brief: string
  readonly details: Readonly<Record<string, unknown>>
}

/** Recorded card state; undefined while the card is unstarted. */
export interface ActionCardDecisionLike {
  readonly callId: string
  readonly action: string
  readonly phase: string
  readonly data?: Readonly<Record<string, unknown>> | undefined
}

/** Result of one user action, as the shared service reports it. */
export type ActionCardResultLike =
  | { readonly status: 'accepted' }
  | { readonly status: 'settled'; readonly decision: ActionCardDecisionLike }
  | { readonly status: 'refused'; readonly reason: string }
  | { readonly status: 'unconfirmed'; readonly reason: string }

/** The frame's folded-text component, reused for the proposed chapter. */
export interface FoldedProps {
  readonly text: string
  readonly expandLabel: string
  readonly collapseLabel: string
}

/** Everything the frame passes to a kind's body. */
export interface ActionCardBodyProps {
  readonly proposal: ActionCardProposalLike
  readonly decision: ActionCardDecisionLike | undefined
  readonly sessionId: string
  /** Title and folded brief, laid out by the body. */
  readonly summary: React.ReactNode
  readonly Folded: React.ComponentType<FoldedProps>
  /**
   * Send one user action.
   * @param verb - `dismiss` or one of the kind's verbs.
   * @returns the Host result, or undefined when the reply was lost.
   */
  readonly act: (verb: string) => Promise<ActionCardResultLike | undefined>
  /** Translator bound to this body's locale namespace. */
  readonly t: (key: string) => string
}

/** The shared body registry, provided by the action-cards Client plugin. */
export interface ActionCardsService {
  register(descriptor: {
    action: string
    locale: string
    Body: React.ComponentType<ActionCardBodyProps>
  }): () => void
}

const cardWrap: React.CSSProperties = {
  /* Token holder only: the frame already paints the card surface. */
  background: 'transparent',
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
  padding: 0,
  fontSize: uiFont(13),
  lineHeight: 1.7,
}

const previewBox: React.CSSProperties = {
  border: '1px solid var(--mt-line)',
  borderRadius: 8,
  background: 'var(--mt-surface-2)',
  padding: '8px 10px',
  maxHeight: 220,
  overflow: 'auto',
  fontSize: uiFont(12.5),
  lineHeight: 1.75,
  color: 'var(--mt-text-2)',
  whiteSpace: 'pre-wrap',
  wordBreak: 'break-word',
}

const statusText: React.CSSProperties = { ...hint, margin: 0 }

/** Card-specific rules; the token layer and typography come from `MT_THEME_CSS`. */
const CARD_CSS = `
.${MT_ROOT_CLASS}.motai-card {
  background: transparent;
  color: var(--mt-text);
  font-family: var(--mt-ui-font, var(--mt-sans));
}
.${MT_ROOT_CLASS}.motai-card p { margin: 0; }
`

/** The card can render before the panel has ever mounted its own token sheet. */
let stylesInjected = false

/**
 * Put the token layer and the card rules into the document once.
 *
 * Idempotent and global: the card lives in the conversation's turn tail, not
 * inside the panel's `.motai-root`, so it cannot inherit the panel's `<style>`.
 */
function ensureCardStyles(): void {
  if (stylesInjected || typeof document === 'undefined') return
  stylesInjected = true
  const style = document.createElement('style')
  style.textContent = `${MT_THEME_CSS}\n${CARD_CSS}`
  document.head.appendChild(style)
}

/** Read `details` without trusting their shape; null means "render the summary only". */
export function readDetails(value: Readonly<Record<string, unknown>>): ProposalDetails | null {
  const chapterId = typeof value.chapterId === 'string' ? value.chapterId.trim() : ''
  const proposed = typeof value.proposed === 'string' ? value.proposed : ''
  if (chapterId.length === 0 || proposed.trim().length === 0) return null
  const summary = typeof value.summary === 'string' ? value.summary.trim() : ''
  const etag = typeof value.etag === 'string' ? value.etag.trim() : ''
  return {
    chapterId,
    proposed,
    ...(summary.length > 0 ? { summary } : {}),
    ...(etag.length > 0 ? { etag } : {}),
  }
}

/** Copy for each recorded phase; any other phase leaves only the summary. */
function phaseText(
  decision: ActionCardDecisionLike | undefined,
  t: (key: string) => string,
): string | undefined {
  if (decision === undefined) return undefined
  const words = decision.data?.words
  if (decision.phase === 'applied') {
    return typeof words === 'number'
      ? `${t('cardApplied')} · ${formatCount(words)} ${t('wordsUnit')}`
      : t('cardApplied')
  }
  if (decision.phase === 'dismissed') return t('cardDismissed')
  if (decision.phase === 'replaced') return t('cardReplaced')
  return undefined
}

/** Why a refused action was refused, in the user's language where the kind has copy. */
function refusalText(result: ActionCardResultLike, t: (key: string) => string): string {
  if (result.status === 'refused') {
    return result.reason.length > 0 ? `${t('cardRefused')} · ${result.reason}` : t('cardRefused')
  }
  return t('cardUnconfirmed')
}

/**
 * Show the proposed chapter, its size, and the apply / discard pair.
 *
 * The buttons exist only while no decision is recorded: once the Host settled the
 * card (`applied` / `dismissed`) or a newer proposal replaced it, the frame's
 * projection carries the phase and the pair would be a dead control.
 */
export function WriteProposalCard({
  proposal,
  decision,
  summary,
  Folded,
  act,
  t,
}: ActionCardBodyProps): React.ReactElement {
  const [pending, setPending] = React.useState<'apply' | 'dismiss' | undefined>(undefined)
  const [error, setError] = React.useState<string | undefined>(undefined)
  ensureCardStyles()
  const details = readDetails(proposal.details)

  const run = async (verb: 'apply' | 'dismiss'): Promise<void> => {
    setPending(verb)
    setError(undefined)
    try {
      const result = await act(verb)
      if (result === undefined) setError(t('cardTransport'))
      else if (result.status === 'refused' || result.status === 'unconfirmed') setError(refusalText(result, t))
    } catch {
      // A lost reply does not prove failure: the durable decision arrives on replay.
      setError(t('cardTransport'))
    } finally {
      setPending(undefined)
    }
  }

  const busy = pending !== undefined
  return (
    <div className={`${MT_ROOT_CLASS} motai-card`} style={cardWrap}>
      {summary}
      {details === null ? null : (
        <>
          <div style={metaText}>
            {t('cardChapter')} · {details.chapterId} · {formatCount(countWords(details.proposed))}{' '}
            {t('wordsUnit')}
          </div>
          <div style={previewBox}>
            <span style={hint}>{t('cardPreviewLabel')}</span>
            <div>
              <Folded
                text={details.proposed}
                expandLabel={t('cardExpand')}
                collapseLabel={t('cardCollapse')}
              />
            </div>
          </div>
        </>
      )}
      {(() => {
        const phase = phaseText(decision, t)
        return phase === undefined ? null : (
          <p role="status" style={statusText}>
            {phase}
          </p>
        )
      })()}
      {error === undefined ? null : (
        <p role="alert" style={errorText}>
          {error}
        </p>
      )}
      {decision === undefined ? (
        <div style={row}>
          <span style={spacer} />
          <button
            type="button"
            style={button}
            disabled={busy}
            onClick={() => {
              void run('dismiss')
            }}
          >
            {pending === 'dismiss' ? t('cardDismissing') : t('cardDismiss')}
          </button>
          <button
            type="button"
            style={primary}
            disabled={busy}
            onClick={() => {
              void run('apply')
            }}
          >
            {pending === 'apply' ? t('cardApplying') : t('cardApply')}
          </button>
        </div>
      ) : null}
    </div>
  )
}

/**
 * Register the body for the plugin's lifetime, but only once the shared
 * registry exists — a profile without action cards keeps the rest of the panel.
 * @param ctx - Client plugin context.
 */
export function registerProposalCard(ctx: ClientContext): void {
  ctx.inject(['actionCards'], (inner) => {
    inner.effect(() => {
      const cards = inner.get<ActionCardsService>('actionCards')
      if (!cards || typeof cards.register !== 'function') return
      try {
        return cards.register({
          action: PROPOSAL_ACTION,
          locale: PROPOSAL_LOCALE,
          Body: WriteProposalCard,
        })
      } catch (cause) {
        // Another body already serves the action; keep the Host-only card.
        console.warn('[motai] proposal card body skipped:', cause)
        return
      }
    })
  })
}
