/**
 * Chapter file names, and the number they carry.
 *
 * Split out from `layout.ts` because the Client needs one piece of it: reference
 * documents cite chapters as `[ch-0007]`, and the rail resolves that against the
 * tree. `layout.ts` also owns `node:path`, which a browser bundle cannot take — so
 * the naming rules live here, free of Node imports.
 */
import { invalid } from './errors'

export const CHAPTER_EXT = '.md'

/** Characters no title or directory name may hold (Windows and POSIX both). */
export const ILLEGAL_FILENAME = /[\\/:*?"<>|\u0000-\u001f]/g
const CHAPTER_PATTERN = /^ch-(\d{3,})-(.*)\.md$/i
const PLAIN_CHAPTER = /^(.+)\.md$/i

/** Illegal characters removed, whitespace collapsed, bounded length. */
export function sanitizeTitle(title: string): string {
  const cleaned = title
    .replace(ILLEGAL_FILENAME, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  const bounded = cleaned.slice(0, 60).trim()
  return bounded.length > 0 ? bounded : 'untitled'
}

export function chapterFileName(number: number, title: string): string {
  return `ch-${String(number).padStart(4, '0')}-${sanitizeTitle(title)}${CHAPTER_EXT}`
}

export interface ParsedChapterName {
  number: number
  title: string
}

export function parseChapterFileName(name: string): ParsedChapterName | null {
  const numbered = CHAPTER_PATTERN.exec(name)
  if (numbered) {
    const number = Number(numbered[1])
    const title = numbered[2].trim() || `ch-${number}`
    return Number.isFinite(number) ? { number, title } : null
  }
  const plain = PLAIN_CHAPTER.exec(name)
  if (plain) return { number: 0, title: plain[1].trim() || name }
  return null
}

export function chapterNumberOrThrow(id: string): number {
  const parsed = parseChapterFileName(id.split('/').pop() ?? '')
  if (!parsed) throw invalid(`chapter file name is not a chapter: ${id}`)
  return parsed.number
}

/**
 * The `ch-0007` number a chapter id carries, or null when it has none.
 *
 * Reference documents cite chapters by this number, so the rail resolves them with
 * the same rule the file name follows. A plain file name (`开头.md`) has no number
 * and therefore no anchor.
 */
export function chapterNumberOf(id: string): number | null {
  const parsed = parseChapterFileName(id.split('/').pop() ?? '')
  return parsed === null || parsed.number <= 0 ? null : parsed.number
}
