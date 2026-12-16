/**
 * Passages the author pulled into the composer.
 *
 * A quote is context, not a target: it rides along with whatever action is
 * pressed next, and the prompt tells the agent not to rewrite it. Hence the look —
 * quieter than the manuscript, one line each, removable one by one — and hence
 * the hard cap: this is a pointer at a sentence, not a second draft of the book.
 */

import { useHoverTip } from './hover-tip'
import { uiFontCss } from './styles'
import * as React from 'react'

/** One quoted passage, with the display bits the composer needs. */
export interface Quote {
  /** Front-end only: stable key for the list and for removal. */
  id: string
  chapterId: string
  chapterTitle: string
  /** Distinct words, same counting as the chapter list. */
  words: number
  text: string
}

export interface QuoteListProps {
  quotes: Quote[]
  onRemove: (id: string) => void
  t: (key: string) => string
}

/** Rows shown before folding; the rest hide behind `+N`. */
const VISIBLE = 3

const QUOTE_CSS = `
.motai-quotes { display: flex; flex-direction: column; gap: 5px; }
.motai-quotes-head { font-size: ${uiFontCss(10.5)}; color: var(--mt-text-3); letter-spacing: .06em; }
.motai-quotes-row {
  display: flex; align-items: center; gap: 8px;
  padding: 4px 6px 4px 8px;
  border-radius: 8px;
  border-left: 2px solid var(--mt-accent-line);
  background: var(--mt-surface-2);
}
.motai-quotes-text {
  flex: 1 1 auto; min-width: 0;
  font-family: var(--mt-serif); font-size: ${uiFontCss(12.5)}; line-height: 1.5;
  color: var(--mt-text-2);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.motai-quotes-words { flex: 0 0 auto; font-size: ${uiFontCss(10.5)}; color: var(--mt-text-3); letter-spacing: .02em; }
.motai-quotes-x {
  flex: 0 0 auto; width: 18px; height: 18px; border: 0; border-radius: 5px;
  background: transparent; color: var(--mt-text-3); font-size: ${uiFontCss(13)}; line-height: 1;
  cursor: pointer;
}
.motai-quotes-x:hover { background: var(--mt-surface-3); color: var(--mt-text); }
.motai-quotes-more {
  align-self: flex-start; border: 0; background: transparent; color: var(--mt-text-3);
  font: inherit; font-size: ${uiFontCss(10.5)}; padding: 0 2px; cursor: pointer;
}
.motai-quotes-more:hover { color: var(--mt-text); }
`

export function QuoteList({ quotes, onRemove, t }: QuoteListProps): React.ReactElement | null {
  const [expanded, setExpanded] = React.useState(false)
  const tip = useHoverTip()
  if (quotes.length === 0) return null
  const folded = expanded ? [] : quotes.slice(VISIBLE)
  const shown = expanded ? quotes : quotes.slice(0, VISIBLE)

  return (
    <div className="motai-quotes" data-motai-quotes="">
      <style>{QUOTE_CSS}</style>
      <span className="motai-quotes-head">
        {t('quotesLabel')} {quotes.length} {t('quotesUnit')}
      </span>
      {shown.map((quote) => (
        <div key={quote.id} className="motai-quotes-row">
          <span className="motai-quotes-text" {...tip.tip({ label: quote.text, multiline: true })}>
            {quote.text}
          </span>
          <span className="motai-quotes-words">
            {quote.words} {t('wordsUnit')}
          </span>
          <button
            type="button"
            className="motai-quotes-x"
            aria-label={t('quoteRemove')}
            {...tip.tip({ label: t('quoteRemove') })}
            onClick={() => onRemove(quote.id)}
          >
            ✕
          </button>
        </div>
      ))}
      {folded.length === 0 ? null : (
        <button type="button" className="motai-quotes-more" onClick={() => setExpanded(true)}>
          {t('quoteMore')} +{folded.length}
        </button>
      )}
      {expanded && quotes.length > VISIBLE ? (
        <button type="button" className="motai-quotes-more" onClick={() => setExpanded(false)}>
          {t('quoteLess')}
        </button>
      ) : null}
      {tip.node}
    </div>
  )
}
