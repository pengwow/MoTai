/**
 * Full-text search inside one book.
 *
 * The manuscript is a folder of Markdown files, so "search the book" is "read the
 * files and look for the words" — no index to keep in sync, no database that can
 * drift from what is on disk. What the search must get right is the *context* (a
 * snippet that starts and stops at a sentence, not mid-word) and the *position*
 * (a character offset the editor can jump to, so the third 「铜牌」 in a paragraph
 * is not the first one).
 *
 * Pure on purpose: the Host reads the files and hands them here, the Client never
 * sees them. That keeps the matching rules testable without a book on disk.
 */

/** What a hit belongs to: a chapter's prose, or a document (setting/lore/beats). */
export type SearchScope = 'body' | 'docs'

/** One document the search looks into. */
export interface SearchDoc {
  scope: SearchScope
  /** Chapter path for prose, document path for docs. */
  id: string
  /** Chapter title, or the document's title. */
  title: string
  /** Volume title for prose, layer title for docs — the group header in the list. */
  group: string
  /** Documents only: the layer id, so the panel can open that rail tab. */
  layer?: string
  text: string
}

export interface SearchQuery {
  query: string
  /** Off by default: a novelist typing a name should not have to match case. */
  caseSensitive?: boolean
  /** Most hits to return; the rest are counted but not sent. */
  limit?: number
  /** Most hits per document, so one chapter cannot fill the whole list. */
  perDoc?: number
}

/** One place the query appears, ready to render and to jump to. */
export interface SearchHit {
  scope: SearchScope
  id: string
  title: string
  group: string
  /** Character offset of the match in the document; the editor jumps here. */
  offset: number
  /** Documents only: the layer the document lives in. */
  layer?: string
  /** Context before the match, cut at a paragraph break. */
  before: string
  match: string
  after: string
}

export interface SearchResult {
  hits: SearchHit[]
  /** Matches found, including the ones past `limit`. */
  total: number
  /** Documents that contain at least one match. */
  docs: number
  /** True when `hits` is shorter than `total`. */
  truncated: boolean
  /** Chapters read for this query (present when the Host scanned the prose). */
  chapters?: number
  /** Documents read for this query (present when the Host scanned them). */
  scannedDocs?: number
}

/** How much text rides on each side of the match, before cutting at a break. */
const CONTEXT_CHARS = 26

const EMPTY: SearchResult = { hits: [], total: 0, docs: 0, truncated: false }

/** Characters that end a snippet: a newline is where the author ended a paragraph. */
function cutBefore(text: string): { text: string; cut: boolean } {
  const at = text.lastIndexOf('\n')
  return at < 0 ? { text, cut: false } : { text: text.slice(at + 1), cut: true }
}

function cutAfter(text: string): { text: string; cut: boolean } {
  const at = text.indexOf('\n')
  return at < 0 ? { text, cut: false } : { text: text.slice(0, at), cut: true }
}

/** One-line display text: a snippet must never render as two lines in the list. */
function flat(text: string): string {
  return text.replace(/\s+/g, ' ')
}

function hitOf(doc: SearchDoc, text: string, offset: number, length: number): SearchHit {
  const start = Math.max(0, offset - CONTEXT_CHARS)
  const end = Math.min(text.length, offset + length + CONTEXT_CHARS)
  const left = cutBefore(text.slice(start, offset))
  const right = cutAfter(text.slice(offset + length, end))
  const clippedLeft = left.cut || start > 0
  const clippedRight = right.cut || end < text.length
  return {
    scope: doc.scope,
    id: doc.id,
    title: doc.title,
    group: doc.group,
    ...(doc.layer === undefined ? {} : { layer: doc.layer }),
    offset,
    before: (clippedLeft ? '…' : '') + flat(left.text.trimStart()),
    match: flat(text.slice(offset, offset + length)),
    after: flat(right.text.trimEnd()) + (clippedRight ? '…' : ''),
  }
}

/**
 * Find every occurrence of the query, in document order.
 *
 * Case folding is done on a copy of the text, and offsets are taken from that copy:
 * for the languages this panel is written in (CJK, Latin) folding never changes the
 * length, so an offset into the folded text is an offset into the real one. A query
 * that folds to a different length is not a case this app has.
 */
export function searchDocs(docs: readonly SearchDoc[], input: SearchQuery): SearchResult {
  const needle = input.query.trim()
  if (needle.length === 0) return { ...EMPTY }
  const limit = Math.max(1, input.limit ?? 500)
  const perDoc = Math.max(1, input.perDoc ?? 100)
  const folded = input.caseSensitive === true ? needle : needle.toLowerCase()

  const hits: SearchHit[] = []
  let total = 0
  let matchedDocs = 0
  for (const doc of docs) {
    const haystack = input.caseSensitive === true ? doc.text : doc.text.toLowerCase()
    let from = 0
    let taken = 0
    let any = false
    for (;;) {
      const at = haystack.indexOf(folded, from)
      if (at < 0) break
      any = true
      total += 1
      if (taken < perDoc && hits.length < limit) {
        hits.push(hitOf(doc, doc.text, at, needle.length))
        taken += 1
      }
      // A query longer than one character must not re-match inside itself.
      from = at + Math.max(1, folded.length)
    }
    if (any) matchedDocs += 1
  }
  return { hits, total, docs: matchedDocs, truncated: hits.length < total }
}
