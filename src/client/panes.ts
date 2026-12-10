/**
 * Panel proportions: how wide the chapter tree and the right rail may get.
 *
 * The three panes share one row — tree | manuscript | rail — and the widths are the
 * writer's business. The *limits* are not: a tree too narrow for a chapter title or
 * a manuscript too narrow to read in is a broken layout, not a preference. So every
 * draggable width is clamped here, once, by pure functions the smoke check holds to,
 * and nothing else in the view has to remember a number.
 *
 * Two kinds of limit apply:
 *
 * - static (`min` / `max`), which are design decisions, argued next to each number;
 * - dynamic, which is arithmetic: whatever the other pane and the manuscript floor
 *   leave on the row.
 *
 * The static limits win when even they do not fit — a 180px tree is better than a
 * 0px one. That case needs a panel narrower than 860px with the rail inline, which
 * the 1080px drawer breakpoint already rules out; the guard is here so a future
 * breakpoint change cannot produce a negative width.
 */

export type PaneId = 'tree' | 'rail'

export interface PaneBounds {
  /** Narrowest width that still shows the pane's own content. */
  min: number
  /** Widest width the pane is ever allowed to take. */
  max: number
  /** What it starts at, and what a double-click resets to. */
  default: number
}

/**
 * The two draggable panes.
 *
 * - `tree` 180: after the pane's 16px padding and the row's trailing `⋯` (≈20px),
 *   two levels of indent leave room for about nine Chinese characters — enough to
 *   tell `ch-0007 灯市` from `ch-0008 灯灭`. 234 is what the rail always used; 420
 *   is where a chapter title stops needing more width and the manuscript starts
 *   wanting it back.
 * - `rail` 260: the document pane's cards and its button row still breathe (300 was
 *   already tight). 640 is where a reference document gets as wide as the manuscript
 *   measure (604px): the rail can afford it because it collapses to a 48px strip, and
 *   the markdown it now renders — cards, tables, quotes — reads better wide. Past 640
 *   the manuscript is the thing being written, so it gets the room back.
 */
export const PANE_BOUNDS: Readonly<Record<PaneId, PaneBounds>> = {
  tree: { min: 180, max: 420, default: 234 },
  rail: { min: 260, max: 640, default: 300 },
}

/**
 * The manuscript never goes below this.
 *
 * 420px of a 17.5px serif line is roughly 22 characters: the width at which reading
 * a paragraph is still reading and not squinting. Below it the manuscript is a
 * preview, not a place to write.
 */
export const MANUSCRIPT_MIN = 420

/** Keyboard step, and its `Shift` variant. */
export const NUDGE = 16
export const NUDGE_LARGE = 64

/**
 * Clamp one width into a pane's static bounds, never exceeding `room`.
 *
 * `room` is what the rest of the row tolerates (window arithmetic); the static
 * bounds still win when the two disagree, because a pane at its minimum is more
 * useful than a pane at zero.
 */
export function clampPane(id: PaneId, width: number, room: number): number {
  const bounds = PANE_BOUNDS[id]
  const ceiling = Math.min(bounds.max, room)
  const value = Number.isFinite(width) ? width : bounds.default
  return Math.round(Math.max(bounds.min, Math.min(value, Math.max(bounds.min, ceiling))))
}

/** A width read from storage, made safe: unknown, broken or out-of-range falls back. */
export function storedWidth(id: PaneId, value: number | undefined): number {
  const bounds = PANE_BOUNDS[id]
  if (value === undefined || !Number.isFinite(value)) return bounds.default
  return Math.round(Math.max(bounds.min, Math.min(bounds.max, value)))
}

export interface PaneFitInput {
  /** Width the tree was dragged to. */
  tree: number
  /** Width the rail was dragged to. */
  rail: number
  /** Width of the row that holds all three panes. */
  total: number
  /** Pixels the left-hand edge already takes (the folded tree's spine strip, else 0). */
  left?: number
  /** Pixels the right-hand edge already takes (strip 48 / drawer 0 / rail width). */
  right: number
  /** `false` when the rail is a strip or an overlay drawer — then it is not squeezed. */
  railInline: boolean
  /** `false` when the whole chapter list is folded away — then the tree is not laid out. */
  treeInline?: boolean
}

export interface PaneFit {
  tree: number
  rail: number
}

/**
 * Resolve both widths for the current window.
 *
 * The order is the whole policy, and it is deliberate: the rail yields first (it is
 * clamped against the tree's *requested* width), the tree yields second, then the
 * rail is re-checked against the tree that survived. So shrinking a window walks the
 * rail down to 260 before the tree moves at all, and the manuscript floor holds.
 *
 * Both values are deterministic in the inputs: no dependence on the previous frame,
 * so dragging and window resizing cannot make a pane jitter.
 */
export function fitPanes(input: PaneFitInput): PaneFit {
  const available = input.total - MANUSCRIPT_MIN - (input.left ?? 0)
  const treeInline = input.treeInline !== false
  if (!input.railInline) {
    return {
      tree: treeInline ? clampPane('tree', input.tree, available - input.right) : 0,
      rail: storedWidth('rail', input.rail),
    }
  }
  // 1. The rail gives way first, measured against the tree's request.
  const railFirst = clampPane('rail', input.rail, available - (treeInline ? input.tree : 0))
  // 2. Then the tree, if the rail at its own floor (or already small) is not enough.
  const tree = treeInline ? clampPane('tree', input.tree, available - railFirst) : 0
  // 3. Re-check the rail: the tree may have given up a few pixels in step 2.
  const rail = clampPane('rail', input.rail, available - tree)
  return { tree, rail }
}
