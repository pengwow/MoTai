/**
 * Lore documents (v0.3 §7.4): one Markdown file per entry under
 * `setting/lore/<group>/<name>.md`, with a tiny frontmatter block the plugin owns.
 *
 * The format is deliberately minimal: no YAML dependency (a linked bundle cannot
 * resolve one), and everything an author might hand-edit still round-trips.
 */
import type { LoreLevel } from './types'

export interface LoreDocument {
  title: string
  aliases: string[]
  level: LoreLevel
  /** Body after the closing `---` line, verbatim. */
  body: string
}

const LEVELS: readonly LoreLevel[] = ['name', 'brief', 'full']

export const DEFAULT_LORE_LEVEL: LoreLevel = 'brief'

export function isLoreLevel(value: unknown): value is LoreLevel {
  return typeof value === 'string' && (LEVELS as readonly string[]).includes(value)
}

/** Split `a, b，c` into trimmed aliases. Accepts both comma styles. */
export function splitAliases(raw: string): string[] {
  return raw
    .split(/[,，]/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
}

/** Parse a lore file. Anything unparsable degrades to "the whole file is the body". */
export function parseLoreDocument(raw: string, fallbackTitle: string): LoreDocument {
  const normalized = raw.replace(/\r\n/g, '\n')
  if (!normalized.startsWith('---\n')) {
    return { title: fallbackTitle, aliases: [], level: DEFAULT_LORE_LEVEL, body: normalized }
  }
  const end = normalized.indexOf('\n---', 4)
  if (end === -1) {
    return { title: fallbackTitle, aliases: [], level: DEFAULT_LORE_LEVEL, body: normalized }
  }
  const header = normalized.slice(4, end)
  const body = normalized.slice(end + 4).replace(/^\n/, '')
  let title = fallbackTitle
  let aliases: string[] = []
  let level: LoreLevel = DEFAULT_LORE_LEVEL
  for (const line of header.split('\n')) {
    const separator = line.indexOf(':')
    if (separator === -1) continue
    const key = line.slice(0, separator).trim().toLowerCase()
    const value = line.slice(separator + 1).trim()
    if (key === 'title' && value.length > 0) title = value
    else if (key === 'aliases') aliases = splitAliases(value.replace(/^\[|\]$/g, ''))
    else if (key === 'level' && isLoreLevel(value)) level = value
  }
  return { title, aliases, level, body }
}

/** Frontmatter values are single-line; commas in aliases are the only structure. */
export function serializeLoreDocument(document: LoreDocument): string {
  const lines = ['---', `title: ${document.title.replace(/\n/g, ' ').trim()}`]
  if (document.aliases.length > 0) lines.push(`aliases: ${document.aliases.join(', ')}`)
  lines.push(`level: ${document.level}`, '---', '')
  return `${lines.join('\n')}${document.body.replace(/^\n+/, '')}`
}

/** First meaningful line of the body, for list previews. */
export function summarizeLoreBody(body: string, maxChars = 90): string {
  const plain = body
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_`>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  return plain.length > maxChars ? `${plain.slice(0, maxChars)}…` : plain
}
