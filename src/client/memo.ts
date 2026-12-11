/**
 * Panel memory: which screen, book, chapter, rail tab and editor mode the user was
 * last on.
 *
 * The panel is one `main` slot of the host layout. Switching to the conversation
 * unmounts it, and coming back used to start over at the bookshelf — after every
 * writing request the user had to re-open the book and find the chapter again.
 * React state dies with the mount, so this record lives outside React and is
 * mirrored to `localStorage`: the same place comes back after a remount, a page
 * reload and an app restart.
 *
 * Nothing here is authoritative. The project view still checks a remembered
 * chapter against the real tree and falls back to the first chapter, so a
 * renamed, moved or deleted chapter cannot lock the panel into a broken state.
 */
import type { RailTab } from './views/rail'

export type PanelScreen = 'shelf' | 'project' | 'settings'

/**
 * 项目视图的两个面：写作台与制作台。
 *
 * 制作台不是一个新页面——`screen` 只有三个值，新增页面要改路由、首屏恢复与三处
 * 窄屏分支。这里只记住"这本书上次在哪个面"，其余状态由各自的视图自己管。
 */
export type ProjectMode = 'write' | 'make'

export interface PanelMemory {
  screen: PanelScreen
  /** Last opened book; kept while on the shelf so re-entry lands in the same place. */
  bookId?: string
  /** 写作面 / 制作面。缺省即写作面（老记录不需要迁移）。 */
  mode?: ProjectMode
  /** 制作面里选中的制作工程 id。 */
  productionId?: string
  /** Last chapter of `bookId`. */
  chapterId?: string
  /** Right rail tab id (`lore`, `outline`, …). */
  railTab?: string
  /** Width of the chapter tree, in px (`panes.ts` clamps it on read). */
  treeWidth?: number
  /** Width of the right rail, in px (`panes.ts` clamps it on read). */
  railWidth?: number
  /** `true` when the manuscript was in preview mode. */
  preview?: boolean
  /** `true` when the right rail was expanded (not just the bookmark strip). */
  railOpen?: boolean
  /** `true` when the whole chapter list was folded to its spine strip. */
  treeCollapsed?: boolean
  /** Volumes folded shut, per book: a volume id means the same thing in every book. */
  foldedVolumes?: { bookId: string; ids: string[] }
  /** The document open in the right rail, so coming back lands on it again. */
  railDoc?: { path: string }
}

const STORAGE_KEY = 'motai.memory.v1'
const SCREENS: readonly PanelScreen[] = ['shelf', 'project', 'settings']

/** Read one non-empty string field, or undefined. */
function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

/** Read one positive pixel count, or undefined. Out-of-range values are clamped later. */
function pixels(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.round(value) : undefined
}

/**
 * Normalize anything read from storage or handed in as a patch.
 * @param raw - parsed storage value or patch body.
 * @returns a memory that always names a screen; a book-less `project` becomes the shelf.
 */
export function parseMemory(raw: unknown): PanelMemory {
  const source = (raw !== null && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const screen = SCREENS.find((item) => item === source.screen) ?? 'shelf'
  const bookId = text(source.bookId)
  if (screen === 'project' && bookId === undefined) return { screen: 'shelf' }
  const chapterId = text(source.chapterId)
  const railTab = text(source.railTab)
  const treeWidth = pixels(source.treeWidth)
  const railWidth = pixels(source.railWidth)
  const railDocPath =
    source.railDoc !== null && typeof source.railDoc === 'object'
      ? text((source.railDoc as { path?: unknown }).path)
      : undefined
  const folded =
    source.foldedVolumes !== null && typeof source.foldedVolumes === 'object'
      ? (source.foldedVolumes as { bookId?: unknown; ids?: unknown })
      : null
  const foldedBookId = folded === null ? undefined : text(folded.bookId)
  const foldedIds =
    folded === null || !Array.isArray(folded.ids)
      ? []
      : folded.ids.filter((id): id is string => typeof id === 'string' && id.length > 0)
  return {
    screen,
    ...(bookId === undefined ? {} : { bookId }),
    ...(source.mode === 'make' ? { mode: 'make' as const } : {}),
    ...(text(source.productionId) === undefined ? {} : { productionId: text(source.productionId)! }),
    ...(chapterId === undefined ? {} : { chapterId }),
    ...(railTab === undefined ? {} : { railTab }),
    ...(treeWidth === undefined ? {} : { treeWidth }),
    ...(railWidth === undefined ? {} : { railWidth }),
    ...(source.preview === true ? { preview: true } : {}),
    ...(source.railOpen === true ? { railOpen: true } : {}),
    ...(source.treeCollapsed === true ? { treeCollapsed: true } : {}),
    ...(foldedBookId === undefined || foldedIds.length === 0
      ? {}
      : { foldedVolumes: { bookId: foldedBookId, ids: foldedIds } }),
    ...(railDocPath === undefined ? {} : { railDoc: { path: railDocPath } }),
  }
}

/** `localStorage` where the renderer provides it; a private-mode throw reads as absent. */
function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

/** Cached record: the panel reads it on every mount, so storage is parsed once. */
let current: PanelMemory | null = null

/**
 * The remembered place.
 * @returns the record, defaulting to the shelf when nothing was ever stored.
 */
export function readMemory(): PanelMemory {
  if (current !== null) return current
  let raw: unknown
  try {
    const stored = storage()?.getItem(STORAGE_KEY)
    raw = stored === null || stored === undefined ? undefined : JSON.parse(stored)
  } catch {
    raw = undefined
  }
  current = parseMemory(raw)
  return current
}

/**
 * Merge a patch into the record and persist it.
 *
 * An `undefined` value deletes that field. Opening a *different* book drops the
 * remembered chapter of the previous one, while re-entering the same book keeps it.
 * @param patch - fields to change.
 * @returns the record after the merge.
 */
export function remember(patch: Partial<PanelMemory>): PanelMemory {
  const before = readMemory()
  const next: Record<string, unknown> = { ...before }
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) delete next[key]
    else next[key] = value
  }
  const bookChanged = patch.bookId !== undefined && patch.bookId !== before.bookId
  if (bookChanged && patch.chapterId === undefined) delete next.chapterId
  current = parseMemory(next)
  try {
    storage()?.setItem(STORAGE_KEY, JSON.stringify(current))
  } catch {
    // Private mode or a full quota: the in-memory record still survives this mount cycle.
  }
  return current
}

/**
 * Remember a right rail tab id when it is one this build knows.
 * @param tab - candidate id from storage.
 * @param known - the build's tab ids.
 * @returns the tab, or 'lore' when the id is unknown.
 */
export function tabOr(tab: string | undefined, known: readonly RailTab[]): RailTab {
  return known.find((item) => item === tab) ?? 'lore'
}

/** Test seam: drop the cached record so the next read comes from storage. */
export function resetMemory(): void {
  current = null
}
