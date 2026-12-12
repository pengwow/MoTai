/**
 * Selection rewrite: the before/after review the panel decides on.
 *
 * A rewrite of the selected passage must be *decided* before it reaches the
 * manuscript. So the writing prompt asks the session for the fragment only —
 * between two markers, without touching files — and the panel turns that answer
 * into a review card above the article. Nothing is written until 采纳, which is
 * what makes 不采纳 an honest "正文一字未动": no revert, no snapshot dance, no
 * half-applied turn in the book's git history.
 *
 * This module holds the two pure pieces: reading the answer, and putting the
 * accepted fragment back into the chapter.
 */

/** Opener the prompt asks for, on its own line. */
export const REWRITE_OPEN = '<<<改写'
/** Closer the prompt asks for, on its own line. */
export const REWRITE_CLOSE = '>>>'

export interface RewriteFragment {
  /** The rewritten passage, verbatim. */
  proposed: string
  /** How it was found: the asked-for markers, or a single fenced block as a fallback. */
  via: 'markers' | 'fence'
}

/**
 * Where the selected passage sits in the chapter.
 *
 * Captured from the editor at send time; the panel prefers it over searching the
 * text again, because the same sentence may occur more than once in a chapter.
 */
export interface SelectionAnchor {
  before: string
  /** Character offset of the selection start, when the editor reported one. */
  from?: number
  /** Character offset of the selection end. */
  to?: number
}

/** Marker body extraction: everything between the opener and the next closer. */
function betweenMarkers(answer: string): string | null {
  const open = answer.indexOf(REWRITE_OPEN)
  if (open < 0) return null
  const start = open + REWRITE_OPEN.length
  const close = answer.indexOf(REWRITE_CLOSE, start)
  if (close < 0) return null
  // Tolerate the `>>>` sitting on the marker line itself (`<<<改写……>>>`).
  const proposed = answer.slice(start, close).trim()
  return proposed.length === 0 ? null : proposed
}

/** Fallback: the first fenced code block, which models emit when they ignore the markers. */
function fenced(answer: string): string | null {
  const match = /```[^\n]*\n([\s\S]*?)\n```/.exec(answer)
  if (match === null) return null
  const proposed = (match[1] ?? '').trim()
  return proposed.length === 0 ? null : proposed
}

/**
 * Read the rewritten passage out of a session answer.
 * @param answer - the assistant text.
 * @returns the passage and how it was found, or null when the answer carries none.
 */
export function parseRewriteAnswer(answer: string): RewriteFragment | null {
  const marked = betweenMarkers(answer)
  if (marked !== null) return { proposed: marked, via: 'markers' }
  const block = fenced(answer)
  if (block !== null) return { proposed: block, via: 'fence' }
  return null
}

/**
 * Put the accepted passage back where the selection was.
 *
 * Prefers the captured offsets; a chapter that moved under us falls back to the
 * first exact occurrence of the old passage, and a vanished passage returns null
 * instead of guessing (the panel then says so rather than corrupting the prose).
 * @param content - the chapter as it is now.
 * @param anchor - the old passage and, when known, its offsets.
 * @param proposed - the accepted new passage.
 * @returns the new chapter text, or null when the old passage is gone.
 */
export function replaceSelection(
  content: string,
  anchor: SelectionAnchor,
  proposed: string,
): string | null {
  return replaceSelectionSpan(content, anchor, proposed)?.content ?? null
}

/**
 * The same replacement, plus where the new passage landed.
 *
 * The panel needs the offsets after accepting: the editor has to put its caret — or
 * the selection — back on the rewritten sentence instead of wherever the buffer
 * replacement happened to leave it.
 * @param content - the chapter as it is now.
 * @param anchor - the old passage and, when known, its offsets.
 * @param proposed - the accepted new passage.
 * @returns the new text and the `[from, to)` the new passage occupies, or null.
 */
export function replaceSelectionSpan(
  content: string,
  anchor: SelectionAnchor,
  proposed: string,
): { content: string; from: number; to: number } | null {
  const { before, from, to } = anchor
  if (before.length === 0) return null
  const at =
    from !== undefined && to !== undefined && to > from && content.slice(from, to) === before
      ? from
      : content.indexOf(before)
  if (at < 0) return null
  return {
    content: `${content.slice(0, at)}${proposed}${content.slice(at + before.length)}`,
    from: at,
    to: at + proposed.length,
  }
}

/**
 * One-line summary of a passage, for a snapshot message.
 * @param text - the passage.
 * @param limit - characters to keep.
 * @returns the first line, clipped.
 */
export function summarizePassage(text: string, limit = 24): string {
  const line = text.replace(/\s+/g, ' ').trim()
  return line.length <= limit ? line : `${line.slice(0, limit)}…`
}
