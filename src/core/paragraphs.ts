/**
 * 段落：把一篇 Markdown 切成"第几段"，并把它在原文里的字符区间找回来。
 *
 * 这里只做**纯文本**这件事，所以客户端与宿主都能引它——不碰 `node:path`，
 * 也不碰 `node:crypto`（指纹在 `source.ts` 里算，那边只有宿主用）。
 * 切段规则必须只有一份：制作面的"第 7 段"和写作面的跳转高亮，靠同一条正则对齐。
 *
 * 约定：
 *   - 正文取 `parseFrontmatter(raw).body`，所以自定义层 / 剧本这类带头文档也适用；
 *   - 一个段落 = 一个空行分隔块；块内换行（软换行）不算分段；
 *   - 段落序号从 1 开始，只给人看，**不参与任何判定**。
 */
import { parseFrontmatter } from './prod-format'

export interface Paragraph {
  /** 从 1 开始；空块不占号。 */
  index: number
  /** 原样的块（未规范化，可能带软换行），写盘或调试时想看真身用。 */
  raw: string
  /** 规范化后的文本：比较、取引文、算指纹都用它。 */
  text: string
}

/** 段落的字符区间，相对调用方传进来的整篇内容（含 frontmatter 头部长度）。 */
export interface ParagraphRange {
  index: number
  from: number
  to: number
}

/**
 * 规范化一段文字：不换行、不缩进、不留全角空格。
 *
 * 只压空白，不动任何实际字符——"改一个标点"必须被认出来，这是过期的本意。
 */
export function normalizeParagraph(text: string): string {
  return text
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function normalizeNewlines(raw: string): string {
  return raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
}

/**
 * 正文以及它在规范化后的全文里的起点。
 *
 * 用"正文是全文的后缀"来定位：`parseFrontmatter` 会把 CRLF 统一成 LF，
 * 所以这里也先统一，偏移才和编辑器里的 doc 一致。
 */
export function bodyOf(raw: string): { text: string; start: number } {
  const text = normalizeNewlines(raw)
  const fm = parseFrontmatter(text)
  if (!fm.hasHeader) return { text, start: 0 }
  return { text: fm.body, start: text.length - fm.body.length }
}

interface Block {
  start: number
  end: number
}

/** 按空行切块；偏移相对传入的正文。 */
function blocksOf(text: string): Block[] {
  const out: Block[] = []
  const blank = /\n[ \t]*\n/g
  let cursor = 0
  let hit = blank.exec(text)
  while (hit !== null) {
    out.push({ start: cursor, end: hit.index })
    cursor = hit.index + hit[0].length
    hit = blank.exec(text)
  }
  out.push({ start: cursor, end: text.length })
  return out
}

/** 去掉块两侧的空白，返回相对正文的区间。 */
function trimmed(text: string, block: Block): Block {
  let start = block.start
  let end = block.end
  while (start < end && /\s/.test(text[start]!)) start += 1
  while (end > start && /\s/.test(text[end - 1]!)) end -= 1
  return { start, end }
}

/** 一篇文档的全部段落（空块丢弃，序号连续）。 */
export function paragraphsOf(raw: string): Paragraph[] {
  const { text } = bodyOf(raw)
  const out: Paragraph[] = []
  for (const block of blocksOf(text)) {
    const span = trimmed(text, block)
    if (span.start >= span.end) continue
    out.push({
      index: out.length + 1,
      raw: text.slice(block.start, block.end),
      text: normalizeParagraph(text.slice(block.start, block.end)),
    })
  }
  return out
}

/**
 * 某个字符位置落在第几段：选区转成"第 N 段"用。
 *
 * 段内与段尾那个换行算这一段；再往后（空行后半）算下一段——选区是从哪一段
 * 开始划的，落在分隔空行上时按"即将写的下一段"算更贴近作者的意图。
 */
export function paragraphAt(content: string, offset: number): ParagraphRange | null {
  const { text, start } = bodyOf(content)
  const at = Math.max(0, Math.min(offset, content.length)) - start
  let last: ParagraphRange | null = null
  let index = 0
  for (const block of blocksOf(text)) {
    const span = trimmed(text, block)
    if (span.start >= span.end) continue
    index += 1
    if (at <= span.end) {
      return { index, from: start + span.start, to: start + span.end }
    }
    last = { index, from: start + span.start, to: start + span.end }
  }
  return last
}

/**
 * 找到一段在原文里的区间，用于"在写作面打开"的跳转高亮。
 *
 * 先按记下的段号核对（规范化文本要包含引文前 12 字），不对再按引文全文搜——
 * 上面插了一段、或者那一段被人挪了位置，都还能找回来；都对不上就返回 `null`，
 * 让调用方只打开章节、不要瞎跳。
 */
export function locateParagraph(
  content: string,
  ref: { index?: number; excerpt?: string },
): ParagraphRange | null {
  const { text, start } = bodyOf(content)
  const excerpt = ref.excerpt === undefined ? '' : normalizeParagraph(ref.excerpt).slice(0, 12)

  const hits: Array<{ index: number; span: Block; text: string }> = []
  for (const block of blocksOf(text)) {
    const span = trimmed(text, block)
    if (span.start >= span.end) continue
    hits.push({
      index: hits.length + 1,
      span,
      text: normalizeParagraph(text.slice(block.start, block.end)),
    })
  }

  let found: (typeof hits)[number] | null = null
  if (ref.index !== undefined) {
    const same = hits.find((hit) => hit.index === ref.index)
    if (same && (excerpt.length === 0 || same.text.includes(excerpt))) found = same
  }
  if (found === null && excerpt.length > 0) {
    found = hits.find((hit) => hit.text.includes(excerpt)) ?? null
  }
  if (found === null) return null
  return { index: found.index, from: start + found.span.start, to: start + found.span.end }
}
