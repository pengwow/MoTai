/**
 * What the writing desk was doing, kept across unmounts.
 *
 * The Host unmounts the panel whenever the author opens the conversation or another
 * workspace, and the panel is a fresh React tree when they come back. Place was
 * remembered (`memo.ts`), but everything *in flight* was not: a typed instruction,
 * the quotes row, a rewrite's before/after card, a job waiting for its answer — all
 * gone, as if the desk had been tidied up.
 *
 * This module is the missing piece: a module-level shelf keyed by book. It is plain
 * memory, not storage: the file on disk stays the truth for the manuscript, and the
 * snapshot only carries the buffer and the conversation-shaped state that no file
 * holds. A page reload loses it (deliberately — a stale buffer against a changed
 * file would be worse than re-reading the chapter).
 */
import type { WriteMode, WriteQuote } from '../core/types'
import type { Quote } from './quotes'

/** Mirrors the panel's own job shape; kept structural so both files stay independent. */
export interface WorkbenchJob {
  id: string
  mode: WriteMode
  chapterId: string
  instruction: string
  selection?: string
  range?: { from: number; to: number } | null
  quotes: WriteQuote[]
  requestId?: string
  notice?: string
}

export type WorkbenchSaveState = 'idle' | 'saving' | 'saved' | 'error' | 'conflict'

export interface WorkbenchSnapshot {
  /** The chapter this buffer belongs to; a different chapter means "do not restore". */
  chapterId: string
  content: string
  etag: string | null
  saveState: WorkbenchSaveState
  /** Unsaved edits in `content` — the file may be older than the buffer. */
  dirty: boolean
  review: { before: string; after: string; from?: number; to?: number } | null
  reviewError: string | undefined
  rewriteHint: string | null
  notice: string | null
  receipt: { mode: WriteMode; text: string; truncated: boolean } | null
  receiptOpen: boolean
  handoff: { sessionId: string; mode: WriteMode; chapterId: string } | null
  synced: boolean
  syncedReopen: boolean
  quotes: Quote[]
  instruction: string
  editText: string
  selection: string
  selectionRange: { from: number; to: number } | null
  queue: WorkbenchJob[]
  /** Only a job the Host already took in is worth keeping: it has an id to poll. */
  activeJob: WorkbenchJob | null
  preview: boolean
  sourceView: boolean
}

const shelf = new Map<string, WorkbenchSnapshot>()

export function loadWorkbench(bookId: string): WorkbenchSnapshot | null {
  return shelf.get(bookId) ?? null
}

export function saveWorkbench(bookId: string, snapshot: WorkbenchSnapshot): void {
  // `saving` is a state of the previous mount's timers; it would stick forever here.
  shelf.set(bookId, {
    ...snapshot,
    saveState: snapshot.saveState === 'saving' ? 'idle' : snapshot.saveState,
  })
}

/** Used by tests and by 「回到书架」 when a book is closed for good. */
export function forgetWorkbench(bookId: string): void {
  shelf.delete(bookId)
}
