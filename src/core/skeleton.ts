/**
 * The book skeleton, pure half: which documents a new v2 book starts with, how much
 * of that an author may change, and what "extract this book's structure" means.
 *
 * The skeleton is a **library-level** default (`<libraryRoot>/.motai/skeleton/`), and
 * it is only ever read when a book is created — so an edit here changes future books
 * and touches nothing that already exists.
 *
 * Three tiers, and the reason for them is the writing protocol rather than taste:
 * the agent's prompt, the three skills and the analysis pass all name specific paths
 * (`state/facts.md`, `plot/outline.md`, …). Those paths are the contract, so they can
 * be rewritten but not removed; a document the author added is theirs to delete.
 * Nothing here touches the disk.
 */
import {
  CHAPTER_TEMPLATE_FILE,
  DOC_LAYERS,
  README_FILE,
  type DocLayer,
} from './layout'
import { assertLayerDocPath, isLayerDeclarationPath } from './layers'
import { invalid } from './errors'

/** A skeleton document's place in the rules above. */
export type SkeletonTier = 'contract' | 'optional' | 'custom'

/**
 * Layer a skeleton document belongs to.
 *
 * `readme` is the navigation page at the book root, `chapters` holds the chapter
 * template; the rest are the five document layers.
 */
export type SkeletonLayer = string

/** Largest single skeleton document; the same ceiling a book's documents have. */
export const SKELETON_MAX_BYTES = 256 * 1024

/**
 * Documents the writing protocol depends on.
 *
 * Every path here is named in `preset/index.ts`, one of the skills, or the analysis
 * pass. Adding one means changing those in the same commit — which is exactly why the
 * list lives in one constant and cannot be extended from the UI.
 */
export const SKELETON_CONTRACT_PATHS: readonly string[] = [
  'README.md',
  'world/rules.md',
  'cast/index.md',
  'plot/outline.md',
  'state/facts.md',
  'state/cast-state.md',
  'state/foreshadowing.md',
  'state/hooks.md',
  'state/tropes.md',
  CHAPTER_TEMPLATE_FILE,
]

/**
 * Seeds that are useful but not load-bearing: nothing breaks if a book starts
 * without them, which is why they can be turned off.
 */
export const SKELETON_OPTIONAL_PATHS: readonly string[] = [
  'world/timeline.md',
  'world/clues.md',
  'plot/state-machine.md',
  'world/style.md',
]

/** Which rules apply to a skeleton path. Anything unrecognised is the author's own. */
export function skeletonTier(path: string): SkeletonTier {
  if (SKELETON_CONTRACT_PATHS.includes(path)) return 'contract'
  if (SKELETON_OPTIONAL_PATHS.includes(path)) return 'optional'
  return 'custom'
}

/**
 * Validate a skeleton path against the skeleton's layer list.
 *
 * Same rules as a book document (inside a layer, `.md`, no traversal) plus the two
 * files that live outside the layers — the navigation page and the chapter template —
 * and the declaration file of a custom layer.
 */
export function assertSkeletonPath(path: string, layerIds: readonly string[]): string {
  if (path === CHAPTER_TEMPLATE_FILE || path === README_FILE) return path
  if (isLayerDeclarationPath(path)) {
    const id = path.split('/')[0] ?? ''
    if (!layerIds.includes(id)) throw invalid(`no such layer: ${id}`)
    return path
  }
  return assertLayerDocPath(path, layerIds)
}

/** Layer a skeleton path belongs to, for grouping the list. */
export function skeletonLayerOf(path: string, layerIds: readonly string[]): SkeletonLayer {
  const clean = assertSkeletonPath(path, layerIds)
  if (clean === README_FILE) return 'readme'
  if (clean === CHAPTER_TEMPLATE_FILE) return 'chapters'
  return clean.split('/')[0] as string
}

/** True when a path is one of the seeds (contract or optional) rather than a custom one. */
export function isSeededSkeletonPath(path: string): boolean {
  return skeletonTier(path) !== 'custom'
}

/**
 * Write order: the navigation page first, the five layers in layout order, the chapter
 * template last, and everything else alphabetically inside its layer.
 */
export function sortSkeletonPaths(paths: readonly string[]): string[] {
  const rank = (path: string): number => {
    if (path === 'README.md') return -1
    if (path === CHAPTER_TEMPLATE_FILE) return DOC_LAYERS.length + 1
    const layer = path.split('/')[0] as DocLayer
    const index = DOC_LAYERS.indexOf(layer)
    return index === -1 ? DOC_LAYERS.length : index
  }
  return [...paths].sort((left, right) => rank(left) - rank(right) || left.localeCompare(right))
}

/**
 * Keep the headings, drop everything else.
 *
 * "Extract the structure of this book" means the author wants the document set and its
 * section skeleton, not the plot they happen to have written into it. A document with
 * no headings at all keeps just its H1 so the result is still a valid document.
 */
export function structureOnly(content: string, fallbackTitle: string): string {
  const headings = content
    .split('\n')
    .map((line) => line.trimEnd())
    .filter((line) => /^#{1,6}[ \t]+\S/.test(line))
  const kept = headings.length > 0 ? headings : [`# ${fallbackTitle}`]
  return `${kept.join('\n\n')}\n`
}

/**
 * Replace the book's title with the `{title}` token, so a skeleton extracted from one
 * book does not hand its own name to the next.
 *
 * README is the only document that carries the title (it is the project map); a title
 * that happens to appear inside a rules document stays as written.
 */
export function tokenizeSkeletonTitle(path: string, content: string, title: string): string {
  if (path !== 'README.md') return content
  const needle = title.trim()
  return needle.length === 0 ? content : content.replaceAll(needle, '{title}')
}

/** Substitute the new book's title into a skeleton template. */
export function fillSkeletonTitle(content: string, title: string): string {
  return content.includes('{title}') ? content.replaceAll('{title}', title) : content
}

/**
 * Whether a book's document belongs in an extracted skeleton.
 *
 * Per-book content is excluded on purpose: `world/arcs/*` is one arc of *that* book,
 * a cast card is one character of *that* book, and a beat sheet belongs to one
 * chapter. Copying them would give every new book a dead character and a strange arc.
 * The cast index is a seeded slot, so it stays.
 */
export function extractableFromBook(path: string, layerIds: readonly string[]): boolean {
  const clean = assertSkeletonPath(path, layerIds)
  if (clean === CHAPTER_TEMPLATE_FILE) return true
  if (clean.startsWith('world/arcs/')) return false
  if (clean.startsWith('plot/beats/')) return false
  if (clean.startsWith('cast/')) return clean === 'cast/index.md'
  return true
}

/**
 * Path for a document the author adds to the skeleton.
 *
 * Plain `note-NN.md` in the layer, unlike a book's 「新建」 which uses the layer's own
 * unit (`world/arcs/arc-01.md`): an arc sheet is one arc of one book, while a custom
 * skeleton document is a document *type* every new book should have.
 */
export function nextSkeletonPath(layer: string, taken: readonly string[]): string {
  const pattern = new RegExp(`^${layer}/note-(\\d+)\\.md$`, 'i')
  let highest = 0
  for (const path of taken) {
    const match = pattern.exec(path)
    if (match?.[1] !== undefined) highest = Math.max(highest, Number(match[1]))
  }
  return `${layer}/note-${String(highest + 1).padStart(2, '0')}.md`
}

/** One document produced by an extraction, before anything is written. */
export interface ExtractedDoc {
  path: string
  content: string
}

/**
 * Turn one book document into skeleton content.
 *
 * `structure` keeps headings and blanks the prose; `content` copies verbatim and
 * tokenizes README's title. Unknown paths are refused by the validator above.
 */
export function extractSkeletonDoc(input: {
  path: string
  content: string
  mode: 'structure' | 'content'
  bookTitle: string
  fallbackTitle: string
  layerIds: readonly string[]
}): ExtractedDoc | null {
  const path = assertSkeletonPath(input.path, input.layerIds)
  if (!extractableFromBook(path, input.layerIds)) return null
  const body =
    input.mode === 'structure'
      ? structureOnly(input.content, input.fallbackTitle)
      : tokenizeSkeletonTitle(path, input.content, input.bookTitle)
  return { path, content: body }
}
