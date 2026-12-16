/**
 * How each skeleton document reaches the writing prompt.
 *
 * The writing prompt (`buildWritePrompt` in `src/host/index.ts`) carries a fixed set of
 * documents on every turn, some only its head and some only its tail, and leaves the
 * rest to `motai_context read`. That was only ever visible by reading the host code, so
 * the skeleton page explains it — and this table is the one place the explanation
 * reads from.
 *
 * The character budgets mirror the host's `trimHead` / `trimTail` calls. If a budget
 * changes there, change it here too (the smoke test in the host covers the prompt
 * itself; this table only drives the 说明 dialog and the document page).
 *
 * Unknown paths — anything the author added, in a built-in layer or a custom one — are
 * read on demand: they are never injected.
 */
export type ContextMode = 'head' | 'tail' | 'on-demand' | 'none'

export interface ContextDoc {
  /** `head` / `tail`: carried every turn from that end. `on-demand`: only when read. */
  mode: ContextMode
  /** Characters carried when `mode` is `head` or `tail`. */
  chars?: number
}

export const CONTEXT_DOCS: Readonly<Record<string, ContextDoc>> = {
  'README.md': { mode: 'head', chars: 1600 },
  'world/rules.md': { mode: 'head', chars: 2000 },
  'world/style.md': { mode: 'head', chars: 1200 },
  'cast/index.md': { mode: 'head', chars: 1200 },
  'plot/outline.md': { mode: 'head', chars: 4000 },
  'state/facts.md': { mode: 'tail', chars: 1500 },
  'state/cast-state.md': { mode: 'tail', chars: 1200 },
  'state/foreshadowing.md': { mode: 'tail', chars: 900 },
  'state/hooks.md': { mode: 'tail', chars: 700 },
  'state/tropes.md': { mode: 'tail', chars: 700 },
  'world/timeline.md': { mode: 'on-demand' },
  'world/clues.md': { mode: 'on-demand' },
  'plot/state-machine.md': { mode: 'on-demand' },
  'chapters/_template.md': { mode: 'none' },
}

/** The rule for one path; anything the table does not name is read on demand. */
export function contextOf(path: string): ContextDoc {
  return CONTEXT_DOCS[path] ?? { mode: 'on-demand' }
}
