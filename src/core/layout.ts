/**
 * Book layout on disk (v0.3 §7.1). The directory tree is the source of truth; the
 * only derived files live under `.motai/` and are safe to delete.
 */
import { join } from 'node:path'
import { invalid, notFound } from './errors'

export const BOOK_META_FILE = 'book.json'
export const CHAPTERS_DIR = 'chapters'
export const SETTING_DIR = 'setting'
export const PRIVATE_DIR = '.motai'
export const STATS_FILE = `${PRIVATE_DIR}/stats.json`
export const PLUGIN_STATE_FILE = `${PRIVATE_DIR}/state.json`
export const DEFAULT_VOLUME = 'vol-01'
export const CHAPTER_EXT = '.md'

const ILLEGAL_FILENAME = /[\\/:*?"<>|\u0000-\u001f]/g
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

export function sanitizeVolume(volume: string): string {
  const cleaned = volume.replace(ILLEGAL_FILENAME, '-').replace(/^\.+/, '').trim()
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(cleaned)) {
    throw invalid(`invalid volume id: ${volume}`)
  }
  return cleaned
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

/** Reject `..`, absolute paths, backslashes, and anything escaping the book dir. */
export function assertChapterPath(chapterId: string): string {
  if (!chapterId || chapterId.trim() !== chapterId) {
    throw invalid('chapter id is empty or padded')
  }
  if (chapterId.includes('\0') || chapterId.includes('\\')) {
    throw invalid(`invalid chapter id: ${chapterId}`)
  }
  if (chapterId.startsWith('/') || chapterId.includes('..')) {
    throw invalid(`invalid chapter id: ${chapterId}`)
  }
  if (!chapterId.toLowerCase().endsWith(CHAPTER_EXT)) {
    throw invalid(`chapter id must end with ${CHAPTER_EXT}: ${chapterId}`)
  }
  const segments = chapterId.split('/').filter((part) => part.length > 0)
  if (segments.length === 0 || segments.some((part) => part === '.' || part === '..')) {
    throw invalid(`invalid chapter id: ${chapterId}`)
  }
  if (segments[0] !== CHAPTERS_DIR) {
    throw notFound(`chapter outside ${CHAPTERS_DIR}/: ${chapterId}`)
  }
  return segments.join('/')
}

export function joinUnder(root: string, relativePath: string): string {
  return join(root, relativePath)
}

export function chapterNumberOrThrow(id: string): number {
  const parsed = parseChapterFileName(id.split('/').pop() ?? '')
  if (!parsed) throw invalid(`chapter file name is not a chapter: ${id}`)
  return parsed.number
}

export function bookIdPattern(value: string): boolean {
  return /^b_[a-z0-9]{6,}$/.test(value)
}

export function newBookId(now: number = Date.now()): string {
  const rand = Math.random().toString(36).slice(2, 8)
  return `b_${now.toString(36)}${rand}`
}

/** Client-facing title for a volume directory: `vol-01` → `01`, else the raw id. */
export function volumeDisplayNumber(volumeId: string): string {
  const match = /^vol-(\S+)$/.exec(volumeId)
  return match ? match[1] : volumeId
}
