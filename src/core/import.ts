/**
 * Importing an existing manuscript (v0.3 §7.5).
 *
 * Two pure steps, both testable without a disk: guess the encoding, then cut the
 * text into chapters. Nothing here writes files — `MotaiService.importBook` owns
 * that — so a bad split rule costs a preview round trip, never a half-written book.
 *
 * The rule set is deliberately small and explicit: "导入不猜结构" means the preview
 * shows what each rule does with *this* file and the client picks one, instead of a
 * heuristic silently deciding where the chapters are.
 */
import { countWords } from './words'
import type {
  ImportChapterPreview,
  ImportPatternId,
  ImportPatternInfo,
  ImportPreview,
} from './types'
import { IMPORT_PREVIEW_CHAPTERS } from './types'

export type ImportEncoding = 'utf-8' | 'utf-16le' | 'utf-16be' | 'gb18030'

export interface DecodedManuscript {
  text: string
  encoding: ImportEncoding
  warnings: string[]
}

/** Chapter title used for text before the first heading. */
export const PREAMBLE_TITLE = '前言'
const PREAMBLE_TITLE_EN = 'Preface'

const CN_NUM = '0-9０-９一二三四五六七八九十百千零两〇'
const SEP = '\\s　:：.、·—\\-'

interface PatternSpec extends ImportPatternInfo {
  heading: RegExp
  /** Optional rule for volume headings; absent means the rule has no volumes. */
  volume?: RegExp
  /** Turns a matched heading line into a chapter title (markdown strips `#`). */
  clean?: (line: string) => string
}

export const IMPORT_PATTERNS: PatternSpec[] = [
  {
    id: 'cn',
    label: { zh: '中文章节（第X章 / 第X节 + 第X卷）', en: 'Chinese headings (第X章, with 第X卷)' },
    sample: '第一章 初遇',
    heading: new RegExp(`^第\\s*[${CN_NUM}]+\\s*[章回节篇](?:[${SEP}]+.*)?$`),
    volume: new RegExp(`^第\\s*[${CN_NUM}]+\\s*卷(?:[${SEP}]+.*)?$`),
  },
  {
    id: 'cn-chapter',
    label: { zh: '中文章节（只认「第X章 / 第X回」）', en: 'Chinese headings (第X章 / 第X回 only)' },
    sample: '第十二回 夜行',
    heading: new RegExp(`^第\\s*[${CN_NUM}]+\\s*[章回](?:[${SEP}]+.*)?$`),
  },
  {
    id: 'markdown',
    label: { zh: 'Markdown 标题（# / ## / ###）', en: 'Markdown headings (# / ## / ###)' },
    sample: '## 第一章',
    heading: /^#{1,3}[ \t]+\S/,
    clean: (line) => line.replace(/^#{1,3}[ \t]+/, '').trim(),
  },
  {
    id: 'chapter-en',
    label: { zh: '英文章节（Chapter N）', en: 'English headings (Chapter N)' },
    sample: 'Chapter 7 The Gate',
    heading: /^chapter\s+([0-9]+|[ivxlcdm]+)\b/i,
    volume: /^(?:part|book|volume)\s+([0-9]+|[ivxlcdm]+)\b/i,
  },
]

export const DEFAULT_IMPORT_PATTERN: ImportPatternId = 'cn'

export function importPattern(id: string | undefined): ImportPatternId {
  const found = IMPORT_PATTERNS.find((pattern) => pattern.id === id)
  return found ? found.id : DEFAULT_IMPORT_PATTERN
}

export function importPatternList(): ImportPatternInfo[] {
  return IMPORT_PATTERNS.map(({ id, label, sample }) => ({ id, label, sample }))
}

/* ------------------------------- decoding -------------------------------- */

function tryDecode(bytes: Uint8Array, encoding: string): string | null {
  try {
    return new TextDecoder(encoding, { fatal: true }).decode(bytes)
  } catch {
    return null
  }
}

/**
 * BOMs first, then a strict UTF-8 attempt, then GB18030 (the usual encoding of
 * Chinese manuscripts saved by older Windows editors). The last fallback is
 * lossy UTF-8 so an import never dies on one bad byte.
 */
export function decodeManuscript(bytes: Uint8Array): DecodedManuscript {
  const warnings: string[] = []
  const at = (index: number): number => bytes[index] ?? 0

  if (at(0) === 0xef && at(1) === 0xbb && at(2) === 0xbf) {
    return { text: new TextDecoder('utf-8').decode(bytes.subarray(3)), encoding: 'utf-8', warnings }
  }
  if (at(0) === 0xff && at(1) === 0xfe) {
    const text = tryDecode(bytes.subarray(2), 'utf-16le')
    if (text != null) return { text, encoding: 'utf-16le', warnings }
    warnings.push('utf-16le BOM could not be decoded; fell back to utf-8')
  }
  if (at(0) === 0xfe && at(1) === 0xff) {
    const text = tryDecode(bytes.subarray(2), 'utf-16be')
    if (text != null) return { text, encoding: 'utf-16be', warnings }
    warnings.push('utf-16be BOM could not be decoded; fell back to utf-8')
  }
  // UTF-16LE without a BOM: CJK text in UTF-16 has a NUL in most odd positions.
  if (bytes.length >= 4 && at(1) === 0 && at(3) === 0) {
    const text = tryDecode(bytes, 'utf-16le')
    if (text != null) return { text, encoding: 'utf-16le', warnings }
  }

  const utf8 = tryDecode(bytes, 'utf-8')
  if (utf8 != null) return { text: utf8, encoding: 'utf-8', warnings }

  const gb = tryDecode(bytes, 'gb18030')
  if (gb != null) return { text: gb, encoding: 'gb18030', warnings }

  warnings.push('no strict decoder matched; some characters may be wrong')
  return { text: new TextDecoder('utf-8').decode(bytes), encoding: 'utf-8', warnings }
}

/* -------------------------------- splitting ------------------------------- */

export interface ManuscriptChapter {
  title: string
  /** Volume heading this chapter sits under; empty when the manuscript has none. */
  volume: string
  body: string
  words: number
}

export interface SplitResult {
  chapters: ManuscriptChapter[]
  /** Chapters per volume heading, in first-seen order. */
  volumes: string[]
  words: number
  warnings: string[]
}

function bodyOf(lines: string[]): string {
  return lines.join('\n').replace(/^\n+/, '').replace(/\s+$/, '')
}

function excerptOf(body: string): string {
  const flat = body.replace(/\s+/g, ' ').trim()
  return flat.length > 80 ? `${flat.slice(0, 80)}…` : flat
}

/**
 * Cut `text` into chapters with one named rule. Text before the first heading is
 * kept as a `前言` chapter (dropping a preface silently loses content); when the
 * rule matches nothing, the whole file becomes one chapter so the preview still
 * shows the words that would be imported.
 */
export function splitManuscript(
  text: string,
  patternId: ImportPatternId,
  volumes: boolean,
  fallbackTitle: string,
): SplitResult {
  const spec = IMPORT_PATTERNS.find((pattern) => pattern.id === patternId) ?? IMPORT_PATTERNS[0]!
  const warnings: string[] = []
  const normalized = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const chapters: ManuscriptChapter[] = []
  const volumesSeen: string[] = []
  let currentVolume = ''
  let current: { title: string; body: string[] } | null = null
  const preamble: string[] = []

  const flush = (): void => {
    if (!current) return
    const body = bodyOf(current.body)
    chapters.push({ title: current.title, volume: currentVolume, body, words: countWords(body) })
    current = null
  }

  for (const line of normalized.split('\n')) {
    const trimmed = line.trim()
    if (volumes && spec.volume && spec.volume.test(trimmed)) {
      flush()
      currentVolume = trimmed.slice(0, 80)
      if (!volumesSeen.includes(currentVolume)) volumesSeen.push(currentVolume)
      continue
    }
    if (trimmed.length > 0 && spec.heading.test(trimmed)) {
      flush()
      const title = (spec.clean ? spec.clean(trimmed) : trimmed).slice(0, 80)
      current = { title: title.length > 0 ? title : fallbackTitle, body: [] }
      continue
    }
    if (current) current.body.push(line)
    else preamble.push(line)
  }
  flush()

  const preambleBody = bodyOf(preamble)
  // A preface only exists relative to a first heading: with zero chapters the whole
  // file is one chapter below, and a `前言` holding all of it would be two copies.
  const hasPreamble = chapters.length > 0 && countWords(preambleBody) > 0
  if (hasPreamble) {
    const title = /[\u4e00-\u9fff]/.test(normalized) ? PREAMBLE_TITLE : PREAMBLE_TITLE_EN
    chapters.unshift({ title, volume: '', body: preambleBody, words: countWords(preambleBody) })
    warnings.push(`text before the first heading was kept as “${title}”`)
  }

  if (chapters.length === 0) {
    const body = bodyOf(normalized.split('\n'))
    if (countWords(body) === 0) {
      warnings.push('the file is empty')
      return { chapters: [], volumes: [], words: 0, warnings }
    }
    chapters.push({ title: fallbackTitle, volume: '', body, words: countWords(body) })
    warnings.push('no chapter headings matched this rule; the whole file became one chapter')
  }

  if (!volumes || !spec.volume) {
    for (const chapter of chapters) chapter.volume = ''
  }

  const words = chapters.reduce((sum, chapter) => sum + chapter.words, 0)
  const volumeList = chapters.reduce<string[]>((list, chapter) => {
    if (chapter.volume.length > 0 && !list.includes(chapter.volume)) list.push(chapter.volume)
    return list
  }, [])
  return { chapters, volumes: volumeList, words, warnings }
}

/** File name without its extension, used as the fallback chapter/book title. */
export function titleFromFileName(fileName: string): string {
  const base = fileName.split(/[\\/]/).pop() ?? fileName
  const stripped = base.replace(/\.(txt|md|markdown|text)$/i, '').trim()
  return stripped.length > 0 ? stripped.slice(0, 60) : 'imported'
}

export interface PreviewInput {
  fileName: string
  bytes: Uint8Array
  patternId?: string
  volumes?: boolean
}

export function previewManuscript(input: PreviewInput): ImportPreview {
  const patternId = importPattern(input.patternId)
  const volumes = input.volumes !== false
  const decoded = decodeManuscript(input.bytes)
  const fallback = titleFromFileName(input.fileName)
  const split = splitManuscript(decoded.text, patternId, volumes, fallback)
  const rows: ImportChapterPreview[] = split.chapters
    .slice(0, IMPORT_PREVIEW_CHAPTERS)
    .map((chapter, index) => ({
      index: index + 1,
      title: chapter.title,
      volume: chapter.volume,
      words: chapter.words,
      excerpt: excerptOf(chapter.body),
    }))
  return {
    fileName: input.fileName,
    encoding: decoded.encoding,
    patternId,
    patterns: importPatternList(),
    volumes,
    chapterCount: split.chapters.length,
    volumeCount: split.volumes.length,
    words: split.words,
    chapters: rows,
    truncated: split.chapters.length > rows.length,
    warnings: [...decoded.warnings, ...split.warnings],
  }
}
