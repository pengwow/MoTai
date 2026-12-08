/**
 * Bulk lore import (v0.3 §7.4): a cast sheet pasted from a spreadsheet, or a JSON
 * export from another writing tool, becomes `setting/lore/<group>/<name>.md`.
 *
 * Parsing is pure and browser-safe so the same function backs the panel dialog, the
 * `/lore/import` route and the `motai_lore` tool. Nothing here writes files: the
 * service validates and saves each row, so one bad row cannot abort the batch.
 */
import type { LoreImportFormat, LoreImportRow, LoreLevel } from './types'
import { splitAliases } from './lore'

const NAME_KEYS = ['name', 'title', '名称', '名字', '标题', '角色', '角色名']
const GROUP_KEYS = ['group', 'category', 'type', '分组', '分类', '类型']
const ALIAS_KEYS = ['aliases', 'alias', '别名', '别称']
const LEVEL_KEYS = ['level', 'detail', '级别', '显示级别']
const BODY_KEYS = ['body', 'content', 'description', 'summary', '简介', '描述', '正文', '内容', '设定']
const LIST_KEYS = ['entries', 'items', 'lore', 'characters', 'list', '角色卡', '资料']

export interface LoreImportParse {
  format: 'json' | 'csv'
  rows: LoreImportRow[]
  /** Row-level complaints (missing name, unknown level…), already human-readable. */
  errors: string[]
}

function pick(record: Record<string, unknown>, keys: string[]): unknown {
  const normalized = new Map<string, unknown>()
  for (const [key, value] of Object.entries(record)) {
    normalized.set(key.trim().toLowerCase(), value)
  }
  for (const key of keys) {
    const value = normalized.get(key)
    if (value !== undefined && value !== null && value !== '') return value
  }
  return undefined
}

function textOf(value: unknown): string {
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  return ''
}

function levelOf(value: unknown): LoreLevel | undefined {
  const raw = textOf(value).trim().toLowerCase()
  if (raw === 'name' || raw === '名字' || raw === '仅名字') return 'name'
  if (raw === 'brief' || raw === '简介' || raw === '简述') return 'brief'
  if (raw === 'full' || raw === '详细' || raw === '完整') return 'full'
  return undefined
}

function rowOf(record: Record<string, unknown>, index: number, errors: string[]): LoreImportRow | null {
  const name = textOf(pick(record, NAME_KEYS)).trim()
  if (name.length === 0) {
    errors.push(`第 ${index + 1} 条缺少名称，已跳过`)
    return null
  }
  const aliasRaw = pick(record, ALIAS_KEYS)
  const aliases = Array.isArray(aliasRaw)
    ? aliasRaw.map((item) => textOf(item).trim()).filter((item) => item.length > 0)
    : splitAliases(textOf(aliasRaw))
  const body = textOf(pick(record, BODY_KEYS)).replace(/\r\n/g, '\n').trim()
  const group = textOf(pick(record, GROUP_KEYS)).trim()
  return {
    name: name.slice(0, 60),
    ...(group.length > 0 ? { group: group.slice(0, 40) } : {}),
    title: name,
    aliases,
    ...(levelOf(pick(record, LEVEL_KEYS)) ? { level: levelOf(pick(record, LEVEL_KEYS))! } : {}),
    body,
  }
}

/** RFC 4180-ish CSV: quotes, doubled quotes, CRLF, and a leading BOM tolerated. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  const source = text.replace(/^\uFEFF/, '')
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index]!
    if (quoted) {
      if (char === '"') {
        if (source[index + 1] === '"') {
          field += '"'
          index += 1
        } else {
          quoted = false
        }
      } else {
        field += char
      }
      continue
    }
    if (char === '"') {
      quoted = true
      continue
    }
    if (char === ',') {
      row.push(field)
      field = ''
      continue
    }
    if (char === '\n') {
      row.push(field)
      rows.push(row)
      row = []
      field = ''
      continue
    }
    if (char !== '\r') field += char
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field)
    rows.push(row)
  }
  return rows.filter((cells) => cells.some((cell) => cell.trim().length > 0))
}

function detectDelimiter(text: string): ',' | '\t' | ';' {
  const firstLine = text.replace(/^\uFEFF/, '').split('\n')[0] ?? ''
  const counts: Array<[',' | '\t' | ';', number]> = [
    [',', (firstLine.match(/,/g) ?? []).length],
    ['\t', (firstLine.match(/\t/g) ?? []).length],
    [';', (firstLine.match(/;/g) ?? []).length],
  ]
  counts.sort((a, b) => b[1] - a[1])
  return counts[0]![1] > 0 ? counts[0]![0] : ','
}

function parseCsvRows(text: string): { rows: LoreImportRow[]; errors: string[] } {
  const errors: string[] = []
  const delimiter = detectDelimiter(text)
  const table = parseCsv(delimiter === ',' ? text : text.replaceAll(delimiter, ','))
  if (table.length === 0) return { rows: [], errors: ['文件是空的'] }
  const header = table[0]!.map((cell) => cell.trim())
  const rows: LoreImportRow[] = []
  for (let index = 1; index < table.length; index += 1) {
    const cells = table[index]!
    const record: Record<string, unknown> = {}
    header.forEach((key, column) => {
      if (key.length > 0) record[key] = cells[column] ?? ''
    })
    const row = rowOf(record, index, errors)
    if (row) rows.push(row)
  }
  return { rows, errors }
}

function parseJsonRows(text: string): { rows: LoreImportRow[]; errors: string[] } {
  const errors: string[] = []
  let parsed: unknown
  try {
    parsed = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch (cause) {
    return { rows: [], errors: [`JSON 解析失败：${cause instanceof Error ? cause.message : '未知错误'}`] }
  }
  let list: unknown = parsed
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    const container = parsed as Record<string, unknown>
    for (const key of LIST_KEYS) {
      const value = container[key]
      if (Array.isArray(value)) {
        list = value
        break
      }
    }
    // A single object literal is also a valid one-entry import.
    if (list === parsed && !LIST_KEYS.some((key) => Array.isArray(container[key]))) list = [parsed]
  }
  if (!Array.isArray(list)) {
    return { rows: [], errors: ['JSON 里既不是数组，也没有 entries/items 列表'] }
  }
  const rows: LoreImportRow[] = []
  list.forEach((item, index) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      errors.push(`第 ${index + 1} 条不是对象，已跳过`)
      return
    }
    const row = rowOf(item as Record<string, unknown>, index, errors)
    if (row) rows.push(row)
  })
  return { rows, errors }
}

/** `auto` sniffs JSON by its first non-space character, otherwise assumes CSV. */
export function parseLoreImport(
  text: string,
  format: LoreImportFormat = 'auto',
): LoreImportParse {
  const trimmed = text.replace(/^\uFEFF/, '').trim()
  if (trimmed.length === 0) return { format: 'csv', rows: [], errors: ['内容是空的'] }
  const kind: 'json' | 'csv' =
    format === 'json' || (format === 'auto' && /^[[{]/.test(trimmed)) ? 'json' : 'csv'
  const parsed = kind === 'json' ? parseJsonRows(trimmed) : parseCsvRows(trimmed)
  return { format: kind, rows: parsed.rows, errors: parsed.errors }
}
