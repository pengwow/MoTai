/**
 * The book-cover palettes, shared by the two things that draw covers.
 *
 * The shelf composes an SVG cover in the browser, and the writing agent is asked
 * to design one in the same colours — so the palette lives here rather than being
 * copied into both. Six cloth-and-ink pairs; a title always lands on the same one.
 */
export interface BookPalette {
  /** Top-left of the gradient. */
  from: string
  /** Bottom-right of the gradient. */
  to: string
  /** Type colour on top of the gradient. */
  ink: string
  /** One accent: the seal, a rule, the last bar in a chart. */
  accent: string
}

export const BOOK_PALETTES: BookPalette[] = [
  { from: '#2b3350', to: '#171a2b', ink: '#e8e2d4', accent: '#c75b41' },
  { from: '#3c4a3f', to: '#1e2823', ink: '#e6e6d8', accent: '#c9a24e' },
  { from: '#573b36', to: '#2a1c1a', ink: '#f0e2d6', accent: '#d08a5e' },
  { from: '#43395c', to: '#221d33', ink: '#e9e2f0', accent: '#b98ad1' },
  { from: '#4a4636', to: '#26251b', ink: '#eee7cf', accent: '#c8b071' },
  { from: '#2f4a52', to: '#17272c', ink: '#dfeaea', accent: '#6fb3b8' },
]

/** FNV-1a, 32 bit: tiny, stable, and enough to pick a palette. */
export function hashText(text: string): number {
  let value = 0x811c9dc5
  for (let index = 0; index < text.length; index += 1) {
    value ^= text.charCodeAt(index)
    value = Math.imul(value, 0x01000193) >>> 0
  }
  return value
}

export function paletteFor(seed: string, variant = 0): BookPalette {
  return BOOK_PALETTES[(hashText(seed) + variant) % BOOK_PALETTES.length] ?? BOOK_PALETTES[0]!
}

/** One line per palette, for the prompt that asks the agent to design a cover. */
export function paletteHints(): string {
  return BOOK_PALETTES.map(
    (palette) => `- 底色渐变 ${palette.from} → ${palette.to}，文字 ${palette.ink}，强调 ${palette.accent}`,
  ).join('\n')
}
