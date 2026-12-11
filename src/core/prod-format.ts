/**
 * 制作内容的 frontmatter：条目、提示词、资产卡三处共用（设计稿 D3）。
 *
 * 格式刻意和 `lore.ts` 一样小：没有 YAML 依赖，一行 `key: value`，
 * 允许重复键与点号分组（`param.duration`），认不出的行原样写回。
 * 用户在磁盘上直接改这些文件是墨台的前提，所以解析器必须容忍手误：
 * 宁可少认一个字段，也不能让整张表打不开。
 */

export interface Frontmatter {
  /** 出现过的键，按首次出现顺序。 */
  order: string[]
  /** 每个键的全部出现（单次出现的键也有一个元素的数组）。 */
  lists: Record<string, string[]>
  /** 每个键的最后一次出现，方便取标量。 */
  values: Record<string, string>
  /** 认不出格式的行，按原顺序保存，序列化时写回。 */
  loose: string[]
  /** 闭合 `---` 之后的全部内容，含首空行。 */
  body: string
  /** 文件是否带 frontmatter 头。 */
  hasHeader: boolean
}

const HEADER = '---'

export function emptyFrontmatter(body = ''): Frontmatter {
  return { order: [], lists: {}, values: {}, loose: [], body, hasHeader: false }
}

function normalize(raw: string): string {
  return raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
}

/** 解析一份文件。头部缺失或不闭合时，整个文件当正文。 */
export function parseFrontmatter(raw: string): Frontmatter {
  const text = normalize(raw)
  if (!text.startsWith(`${HEADER}\n`)) return emptyFrontmatter(text)

  const end = text.indexOf(`\n${HEADER}`, 4)
  if (end === -1) return emptyFrontmatter(text)

  const header = text.slice(4, end)
  const body = text.slice(end + 4).replace(/^\n/, '')
  const fm: Frontmatter = { order: [], lists: {}, values: {}, loose: [], body, hasHeader: true }

  for (const line of header.split('\n')) {
    const trimmed = line.trim()
    if (trimmed.length === 0) continue
    const separator = line.indexOf(':')
    // 没有冒号、或者冒号在行首（`key` 为空）都算认不出的行。
    if (separator <= 0) {
      fm.loose.push(line)
      continue
    }
    const key = line.slice(0, separator).trim()
    if (key.length === 0) {
      fm.loose.push(line)
      continue
    }
    addValue(fm, key, line.slice(separator + 1).trim())
  }

  return fm
}

function addValue(fm: Frontmatter, key: string, value: string): void {
  const existing = findKey(fm, key)
  if (existing === null) {
    fm.order.push(key)
    fm.lists[key] = [value]
    fm.values[key] = value
    return
  }
  fm.lists[existing].push(value)
  fm.values[existing] = value
}

/** 大小写不敏感地找已存在的键，返回它在 `lists` 里的实际键名。 */
function findKey(fm: Frontmatter, key: string): string | null {
  const lower = key.toLowerCase()
  for (const candidate of fm.order) {
    if (candidate.toLowerCase() === lower) return candidate
  }
  return null
}

/** 序列化回文件文本。键按首次出现顺序，认不出的行放在键之后。 */
export function serializeFrontmatter(fm: Frontmatter): string {
  if (!fm.hasHeader && fm.order.length === 0 && fm.loose.length === 0) return fm.body

  const lines: string[] = [HEADER]
  for (const key of fm.order) {
    for (const value of fm.lists[key] ?? []) lines.push(`${key}: ${value}`)
  }
  for (const line of fm.loose) lines.push(line)
  lines.push(HEADER, '')
  return `${lines.join('\n')}${fm.body.replace(/^\n+/, '')}`
}

export function fmString(fm: Frontmatter, key: string): string | undefined {
  const actual = findKey(fm, key)
  return actual === null ? undefined : fm.values[actual]
}

export function fmNumber(fm: Frontmatter, key: string): number | undefined {
  const raw = fmString(fm, key)
  if (raw === undefined || raw.length === 0) return undefined
  const value = Number(raw)
  return Number.isFinite(value) ? value : undefined
}

/** 全部出现拼起来再按中英文逗号切分——`assets: a, b` 与多行 `ref:` 都能取到。 */
export function fmList(fm: Frontmatter, key: string): string[] {
  const actual = findKey(fm, key)
  if (actual === null) return []
  const out: string[] = []
  for (const value of fm.lists[actual]) {
    for (const part of value.split(/[,，]/)) {
      const item = part.trim()
      if (item.length > 0) out.push(item)
    }
  }
  return out
}

/** 只取最后一次出现的原始值，用于 `id | 用途 | 路径` 这类整行内容。 */
export function fmLines(fm: Frontmatter, key: string): string[] {
  const actual = findKey(fm, key)
  return actual === null ? [] : [...fm.lists[actual]]
}

export function fmSet(fm: Frontmatter, key: string, value: string): void {
  const actual = findKey(fm, key)
  if (actual === null) {
    fm.order.push(key)
    fm.lists[key] = [value]
  } else {
    fm.lists[actual] = [value]
  }
  fm.values[key] = value
}

export function fmAppend(fm: Frontmatter, key: string, value: string): void {
  const actual = findKey(fm, key)
  if (actual === null) {
    fm.order.push(key)
    fm.lists[key] = [value]
  } else {
    fm.lists[actual].push(value)
  }
  fm.values[key] = value
}

export function fmDelete(fm: Frontmatter, key: string): void {
  const actual = findKey(fm, key)
  if (actual === null) return
  delete fm.lists[actual]
  delete fm.values[actual]
  fm.order = fm.order.filter((candidate) => candidate !== actual)
}
