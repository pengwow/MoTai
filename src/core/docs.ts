/**
 * The v2 layered layout's document table.
 *
 * A slot is the stable identity the panel and the agent use ("人物状态", "总纲");
 * the path behind it is an implementation detail of the layout version, which is
 * why it lives here instead of in the Client.
 */
import { ARCS_DIR, CAST_DIR, DOC_LAYER_DIR, assertDocPath, type DocLayer } from './layout'
import type { BookDocRef, BookDocSlot } from './types'

export interface DocSlotDefinition {
  layer: DocLayer
  /** Path relative to the book directory. */
  path: string
  title: Record<'zh' | 'en', string>
}

export const DOC_SLOTS: Record<BookDocSlot, DocSlotDefinition> = {
  'world.rules': {
    layer: 'world',
    path: 'world/rules.md',
    title: { zh: '世界观规则', en: 'World rules' },
  },
  'world.timeline': {
    layer: 'world',
    path: 'world/timeline.md',
    title: { zh: '真相时间线', en: 'True timeline' },
  },
  'world.clues': {
    layer: 'world',
    path: 'world/clues.md',
    title: { zh: '线索账本', en: 'Clue ledger' },
  },
  'cast.index': {
    layer: 'cast',
    path: 'cast/index.md',
    title: { zh: '人物索引', en: 'Cast index' },
  },
  'plot.machine': {
    layer: 'plot',
    path: 'plot/state-machine.md',
    title: { zh: '情节线状态机', en: 'Plot state machine' },
  },
  'plot.outline': {
    layer: 'plot',
    path: 'plot/outline.md',
    title: { zh: '总纲', en: 'Master outline' },
  },
  'state.facts': {
    layer: 'state',
    path: 'state/facts.md',
    title: { zh: '已确立事实', en: 'Established facts' },
  },
  'state.cast': {
    layer: 'state',
    path: 'state/cast-state.md',
    title: { zh: '人物状态', en: 'Cast state' },
  },
  'state.foreshadowing': {
    layer: 'state',
    path: 'state/foreshadowing.md',
    title: { zh: '伏笔清单', en: 'Foreshadowing' },
  },
  'state.hooks': {
    layer: 'state',
    path: 'state/hooks.md',
    title: { zh: '钩子清单', en: 'Hooks' },
  },
  'state.tropes': {
    layer: 'state',
    path: 'state/tropes.md',
    title: { zh: '桥段记录', en: 'Trope log' },
  },
  'world.style': {
    layer: 'world',
    path: 'world/style.md',
    title: { zh: '文风纪律', en: 'Style discipline' },
  },
}

/** Slot ids in the order the seed skeleton writes them and the panel lists them. */
export const DOC_SLOT_ORDER: BookDocSlot[] = [
  'world.rules',
  'world.timeline',
  'world.clues',
  'cast.index',
  'plot.machine',
  'plot.outline',
  'state.facts',
  'state.cast',
  'state.foreshadowing',
  'state.hooks',
  'state.tropes',
  'world.style',
]

/** Layer order the panel and the seed skeleton use. */
export const DOC_LAYER_ORDER: BookDocRef['layer'][] = ['world', 'cast', 'plot', 'state']

export function isDocSlot(value: unknown): value is BookDocSlot {
  return typeof value === 'string' && value in DOC_SLOTS
}

/** Slot whose on-disk path is exactly this path, if any. */
export function slotOfPath(path: string): BookDocSlot | undefined {
  const hit = DOC_SLOT_ORDER.find((slot) => DOC_SLOTS[slot].path === path)
  return hit
}

export function docRefForSlot(slot: BookDocSlot, exists: boolean): BookDocRef {
  const definition = DOC_SLOTS[slot]
  return { layer: definition.layer, path: definition.path, slot, title: definition.title.zh, exists }
}

/** Title for a document the writer created (arcs, cast cards): its first H1. */
export function titleFromContent(path: string, content: string): string {
  const heading = /^#\s+(.+)$/m.exec(content)
  if (heading?.[1]) return heading[1].trim().slice(0, 80)
  const file = path.split('/').pop() ?? path
  return file.replace(/\.md$/i, '')
}

/** Whether a path is a discoverable document rather than a seeded slot. */
export function isDiscoveredDocPath(path: string): boolean {
  const clean = assertDocPath(path)
  if (slotOfPath(clean)) return false
  if (clean.startsWith(`${ARCS_DIR}/`)) return true
  if (clean.startsWith(`${CAST_DIR}/`)) return true
  return false
}

/** Layer of a path, without re-validating one that was already checked. */
export function layerOfDocPath(path: string): DocLayer {
  return assertDocPath(path).split('/')[0] as DocLayer
}

/** Every directory the seed skeleton needs, in creation order. */
export const SKELETON_DIRS: string[] = [
  'world',
  ARCS_DIR,
  CAST_DIR,
  'plot',
  'plot/beats',
  'state',
]

export { DOC_LAYER_DIR }

/** Cast tier a card declares in its frontmatter; unranked cards return undefined. */
export type DocTier = 'S' | 'A' | 'B' | 'C'

export function tierOfContent(content: string): DocTier | undefined {
  // Quotes and a trailing comment are the two spellings a hand-written card tends to
  // use; both mean the same tier, so the badge should not disappear because of them.
  const match = /^tier:\s*["']?([SABC])["']?\s*(?:#.*)?$/im.exec(content)
  return match?.[1] === undefined ? undefined : (match[1].toUpperCase() as DocTier)
}

/**
 * Path for a document the writer creates by hand.
 *
 * Numbered, not named: the label a writer cares about is the first heading, so the
 * file name stays ASCII and predictable while the title can be any language.
 * `world` files are arc sheets (the layer's unit); everything else is a plain note.
 */
export function nextDocPath(layer: string, taken: readonly string[]): string {
  const builtin = layer in DOC_LAYER_DIR ? (DOC_LAYER_DIR as Record<string, string>)[layer] : undefined
  // A custom layer's documents live directly in its directory, as plain notes.
  const folder = layer === 'world' ? ARCS_DIR : builtin ?? layer
  const prefix = layer === 'world' ? 'arc' : layer === 'cast' ? 'char' : 'note'
  const pattern = new RegExp(`^${folder}/${prefix}-(\\d+)\\.md$`, 'i')
  let highest = 0
  for (const path of taken) {
    const match = pattern.exec(path)
    if (match?.[1] !== undefined) highest = Math.max(highest, Number(match[1]))
  }
  const width = layer === 'cast' ? 4 : 2
  return `${folder}/${prefix}-${String(highest + 1).padStart(width, '0')}.md`
}
