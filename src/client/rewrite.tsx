/**
 * Before/after review card for a selection rewrite.
 *
 * It sits **above the article** (between the chapter bar and the editor) because it
 * is a pending decision about the page you are reading, not a notification: the
 * manuscript stays visible underneath, and nothing has been written yet.
 *
 * Layout: two columns — old on the left in quieter ink, new on the right with the
 * added words washed in cinnabar and the dropped ones struck through, so the eye
 * lands on what changed instead of re-reading both passages. The columns stack on a
 * narrow panel. 采纳 writes and snapshots; 不采纳 writes nothing at all.
 */
import * as React from 'react'
import { diffSegments, keptRatio, type DiffSegment } from '../core/textdiff'
import { countWords, formatCount } from '../core/words'
import { linkButton, primary, spacer, uiFontCss } from './styles'

export interface RewriteReviewProps {
  /** The passage that was selected when the request went out. */
  before: string
  /** The passage the session proposed. */
  after: string
  /** A write is in flight (accept saves, then snapshots). */
  busy: boolean
  /** Inline failure copy, e.g. the old passage is gone. */
  error?: string
  onAccept: () => void
  onReject: () => void
  t: (key: string) => string
}

/** Component-scoped rules: token-driven, no host classes. */
const REVIEW_CSS = `
.motai-review {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 14px 11px;
  border-bottom: 1px solid var(--mt-line);
  background: var(--mt-surface);
  flex: 0 0 auto;
  max-height: 46%;
  overflow-y: auto;
}
.motai-review-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: ${uiFontCss(12)}; }
.motai-review-title { font-size: ${uiFontCss(12.5)}; font-weight: 650; letter-spacing: .04em; color: var(--mt-text); }
.motai-review-meta { color: var(--mt-text-3); }
.motai-review-cols { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; min-height: 0; }
@media (max-width: 1000px) { .motai-review-cols { grid-template-columns: 1fr; } }
.motai-review-col { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.motai-review-label {
  font-size: ${uiFontCss(11)};
  letter-spacing: .16em;
  color: var(--mt-text-3);
}
.motai-review-col.after .motai-review-label { color: var(--mt-accent); }
.motai-review-text {
  margin: 0;
  padding: 8px 10px;
  border-radius: 8px;
  border: 1px solid var(--mt-line);
  background: var(--mt-surface-2);
  max-height: 26vh;
  overflow: auto;
  white-space: pre-wrap;
  word-break: break-word;
  font-family: var(--mt-serif);
  font-size: ${uiFontCss(14)};
  line-height: 1.95;
  letter-spacing: .012em;
  color: var(--mt-text-2);
}
.motai-review-col.after .motai-review-text {
  background: var(--mt-doc-bg);
  border-color: var(--mt-accent-line);
  color: var(--mt-text);
}
.motai-review-text ins {
  text-decoration: none;
  background: var(--mt-sel);
  border-bottom: 1px solid var(--mt-accent-line);
  color: var(--mt-text);
  padding: 0 1px;
}
.motai-review-text del {
  text-decoration: line-through;
  text-decoration-thickness: 1px;
  background: rgba(176, 52, 42, .07);
  color: var(--mt-text-3);
}
.motai-review-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.motai-review-hint { font-size: ${uiFontCss(11.5)}; color: var(--mt-text-3); }
.motai-review-error { font-size: ${uiFontCss(12)}; color: var(--mt-error); }
`

/** Old column: unchanged runs plus the struck-through removals. */
function oldParts(segments: readonly DiffSegment[]): React.ReactNode[] {
  const nodes: React.ReactNode[] = []
  segments.forEach((segment, index) => {
    if (segment.kind === 'ins') return
    nodes.push(
      segment.kind === 'del'
        ? <del key={index}>{segment.text}</del>
        : <React.Fragment key={index}>{segment.text}</React.Fragment>,
    )
  })
  return nodes
}

/** New column: unchanged runs plus the highlighted additions. */
function newParts(segments: readonly DiffSegment[]): React.ReactNode[] {
  const nodes: React.ReactNode[] = []
  segments.forEach((segment, index) => {
    if (segment.kind === 'del') return
    nodes.push(
      segment.kind === 'ins'
        ? <ins key={index}>{segment.text}</ins>
        : <React.Fragment key={index}>{segment.text}</React.Fragment>,
    )
  })
  return nodes
}

export function RewriteReview({
  before,
  after,
  busy,
  error,
  onAccept,
  onReject,
  t,
}: RewriteReviewProps): React.ReactElement {
  const segments = React.useMemo(() => diffSegments(before, after), [before, after])
  const kept = Math.round(keptRatio(segments, before.length) * 100)
  return (
    <section className="motai-review" aria-label={t('rewriteTitle')} data-rewrite-review="">
      <style>{REVIEW_CSS}</style>
      <header className="motai-review-head">
        <span className="motai-review-title">{t('rewriteTitle')}</span>
        <span className="motai-review-meta">
          {formatCount(countWords(before))} {t('wordsUnit')} → {formatCount(countWords(after))} {t('wordsUnit')}
          {' · '}
          {t('rewriteKept')} {kept}%
        </span>
        <span style={spacer} />
        <span className="motai-review-hint">{t('rewriteKeys')}</span>
      </header>
      <div className="motai-review-cols">
        <div className="motai-review-col before">
          <span className="motai-review-label">{t('rewriteBefore')}</span>
          <div className="motai-review-text">{oldParts(segments)}</div>
        </div>
        <div className="motai-review-col after">
          <span className="motai-review-label">{t('rewriteAfter')}</span>
          <div className="motai-review-text">{newParts(segments)}</div>
        </div>
      </div>
      {error === undefined ? null : <span className="motai-review-error">{error}</span>}
      <footer className="motai-review-actions">
        <button type="button" style={linkButton} disabled={busy} onClick={onReject}>
          {t('rewriteReject')}
        </button>
        <span style={spacer} />
        <button type="button" style={primary} disabled={busy} onClick={onAccept}>
          {busy ? t('saveSaving') : t('rewriteAccept')}
        </button>
      </footer>
    </section>
  )
}
