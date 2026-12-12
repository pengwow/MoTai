/**
 * Markdown → the rail's reference-document HTML.
 *
 * A reference document is not a chapter, and reading one in a 300px rail asks for
 * two things a chapter preview does not:
 *
 * 1. **Wide tables.** The documents that matter most (人物索引, 各线现状) are indexes,
 *    not tables you read across, and four columns of Chinese in 300px is a
 *    sideways scroll with no anchor. Three columns still read as a table; four or
 *    more become one card per row, each cell labelled by the column header it came
 *    from. The rule is automatic and only affects rendering — the file on disk
 *    keeps its Markdown table, so `编辑` still shows real table syntax.
 * 2. **The `motai:auto` block.** Its markers are HTML comments, which `html: false`
 *    would print verbatim. They are spliced out here and the inner text is wrapped
 *    in a box the author can recognise as the Agent's own, with the markers gone.
 *
 * Everything in this file is pure: it takes a string and returns HTML, so the smoke
 * check can assert the wide/narrow decision without a browser.
 */
import MarkdownIt from 'markdown-it'
import { AUTO_BEGIN, AUTO_END } from '../core/analysis'

/**
 * Columns a rail table may keep.
 *
 * Three fits: 线 / 阶段 / 下一步 reads left to right without scrolling. Four does
 * not, and the extra column is usually a note that belongs under the row anyway.
 */
export const DOC_TABLE_MAX_COLUMNS = 3

/**
 * Where one `ch-0007` anchor points, and what hovering it says.
 *
 * Filled in by the caller because only the caller has both the chapter tree and the
 * UI language: the renderer stays a pure string → string function.
 */
export interface ChapterAnchor {
  id: string
  /** Hover text, already localized: `第 7 章 · 雨夜 · 已定稿 · 4,120 字`. */
  tip: string
  /** The chapter the editor is on. */
  current: boolean
}

/** Resolve the chapter numbers a reference document cites. */
export interface ChapterAnchors {
  /** `第 7 章`, already localized. */
  label: (number: number) => string
  /** `第 31–58 章`: a range reads as one span, it cannot link to one chapter. */
  range: (from: number, to: number) => string
  /** The chapter now at that number, or null when it is gone. */
  at: (number: number) => ChapterAnchor | null
  /** Hover text for a number that no longer resolves. */
  missingTip: string
}

/** One `key: value` line of a card's front matter. */
export interface FrontMatterField {
  key: string
  value: string
  /** Set for a YAML list — inline `[a, b]` or a block of `- a` lines. */
  list?: string[]
}

/** What the reader shows above an Agent-maintained block. */
export interface DocRenderOptions {
  autoLabel: string
  /**
   * How a front-matter field reads, or `null` to drop it.
   *
   * The renderer stays language-free on purpose: `tier`/`aliases` are the file's
   * syntax, while 「层级 / 别名」 belong to whoever is reading, so the caller
   * supplies the words. Without this option the block is dropped: raw YAML is
   * data, never prose.
   */
  frontMatter?: (field: FrontMatterField) => { label: string; value: string } | null
  /**
   * Resolve `ch-0007` citations into links. Omitted (README, the skeleton editor)
   * leaves the text exactly as written.
   */
  chapters?: ChapterAnchors
}

/** One run of the source: the author's text, or a block the Agent may rewrite. */
export interface DocSegment {
  kind: 'text' | 'auto'
  text: string
}

/**
 * Split a document at its auto-region markers.
 *
 * Tolerant on purpose: an unbalanced file (a marker pair the Author deleted half
 * of) must still render, so a stray end is dropped and a stray begin is dropped,
 * rather than swallowing the rest of the document into a box.
 */
export function splitAutoSegments(src: string): DocSegment[] {
  const segments: DocSegment[] = []
  let kind: 'text' | 'auto' = 'text'
  let buffer: string[] = []
  const flush = (): void => {
    const text = buffer.join('\n')
    buffer = []
    if (text.trim().length > 0) segments.push({ kind, text })
  }
  for (const line of src.split('\n')) {
    const trimmed = line.trim()
    if (trimmed === AUTO_BEGIN) {
      if (kind === 'auto') continue
      flush()
      kind = 'auto'
      continue
    }
    if (trimmed === AUTO_END) {
      if (kind === 'text') continue
      flush()
      kind = 'text'
      continue
    }
    buffer.push(line)
  }
  flush()
  return segments
}

/**
 * Strip one pair of matching quotes; `S` and `"S"` are the same value.
 *
 * Deliberately shallow: a real YAML parser is not worth it here, and an unknown
 * quote style is better left visible than silently guessed at.
 */
function unquote(raw: string): string {
  const value = raw.trim()
  if (value.length >= 2) {
    const first = value[0]
    const last = value[value.length - 1]
    if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
      return value.slice(1, -1).trim()
    }
  }
  return value
}

/** Inline YAML list (`[a, b]`, `[]`) as values; `null` when the value is not a list. */
function inlineList(raw: string): string[] | null {
  const value = raw.trim()
  if (!value.startsWith('[') || !value.endsWith(']')) return null
  return value
    .slice(1, -1)
    .split(/[,，]/)
    .map((part) => unquote(part))
    .filter((part) => part.length > 0)
}

/**
 * Split a leading `--- … ---` block off a document.
 *
 * Two rules keep hand-maintained documents safe:
 *
 * 1. **Only the first block counts**, and only when the opening fence is the very
 *    first line: a horizontal rule further down must keep rendering as a rule.
 * 2. **Everything or nothing.** If any line inside the block is neither `key: value`,
 *    a `- item` under a key, nor a comment, the block is not front matter at all and
 *    is returned untouched. The earlier tolerant version dropped unknown lines,
 *    which meant a card with a Chinese key (or a document that merely started with
 *    a `---` rule) silently lost that text.
 */
export function splitFrontMatter(src: string): { fields: FrontMatterField[]; body: string } {
  const lines = src.split('\n')
  const untouched = { fields: [] as FrontMatterField[], body: src }
  if (lines.length < 3 || lines[0]?.trim() !== '---') return untouched
  const end = lines.findIndex((line, index) => index > 0 && line.trim() === '---')
  if (end < 0) return untouched

  const fields: FrontMatterField[] = []
  let current: FrontMatterField | null = null
  for (const line of lines.slice(1, end)) {
    if (line.trim().length === 0) continue
    if (/^\s*#/.test(line)) continue
    const item = /^\s+-\s+(.*)$/.exec(line)
    if (item !== null) {
      // A `- 阿沉` line belongs to the key above it; without one it is not YAML we know.
      if (current === null) return untouched
      const value = unquote((item[1] ?? '').replace(/\s+#.*$/, ''))
      if (value.length > 0) current.list = [...(current.list ?? []), value]
      continue
    }
    const match = /^([A-Za-z_][\w-]*)\s*:\s*(.*)$/.exec(line)
    if (match === null) return untouched
    const raw = (match[2] ?? '').trim()
    const list = inlineList(raw)
    const value = list === null ? unquote(raw.replace(/\s+#.*$/, '')) : raw
    current = { key: match[1] ?? '', value, ...(list === null ? {} : { list }) }
    fields.push(current)
  }
  return { fields, body: lines.slice(end + 1).join('\n') }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/**
 * Per-render state for the table rules: which mode, and which cell is being opened.
 *
 * The index signature is markdown-it's: the renderer hands each rule its `Env`, and
 * an object without one is not assignable to it.
 */
interface TableState {
  [key: string | symbol]: unknown
  cards: { labels: string[] } | null
  cell: number
  chapters?: ChapterAnchors
}

const md = new MarkdownIt({ html: false, linkify: true, breaks: true })

/**
 * The citations the analysis skill writes: `[ch-0007]`, a bare `ch-0007`, and the
 * `ch-0031–ch-0058` range it uses in prose.
 *
 * The guards matter more than the match: a path (`chapters/vol-01/ch-0007-雨夜.md`)
 * must stay a path, and an id glued to another word must not be cut in half.
 */
const CHAPTER_REF = /(?<![\w/])\[?(?:ch-(\d{3,})\s*[–—-]\s*ch-(\d{3,})|ch-(\d{3,}))\]?(?![\w-])/gi

/**
 * Rewrite one text token into plain text plus anchors.
 *
 * Every branch falls back to plain text for what it did not understand, so an
 * unknown citation survives word for word instead of being dropped.
 */
function chapterRefTokens(
  make: (type: 'text' | 'html_inline', content: string) => DocToken,
  source: string,
  chapters: ChapterAnchors,
): DocToken[] {
  const out: DocToken[] = []
  let last = 0
  for (const match of source.matchAll(CHAPTER_REF)) {
    const start = match.index ?? 0
    if (start > last) out.push(make('text', source.slice(last, start)))
    const from = match[1] === undefined ? null : Number(match[1])
    const to = match[2] === undefined ? null : Number(match[2])
    const single = match[3] === undefined ? null : Number(match[3])
    if (from !== null && to !== null) {
      // A range names a stretch of chapters; one link can only go to one of them.
      out.push(make('text', chapters.range(from, to)))
    } else if (single !== null) {
      const hit = chapters.at(single)
      if (hit === null) {
        out.push(
          make(
            'html_inline',
            `<span class="motai-ch-ref motai-ch-missing" data-chapter-tip="${escapeHtml(
              chapters.missingTip,
            )}" aria-label="${escapeHtml(chapters.missingTip)}">`,
          ),
        )
        out.push(make('text', match[0]))
        out.push(make('html_inline', '</span>'))
      } else {
        const current = hit.current ? ' data-current="1"' : ''
        out.push(
          make(
            'html_inline',
            `<a class="motai-ch-ref" data-chapter-id="${escapeHtml(hit.id)}" data-chapter-tip="${escapeHtml(
              hit.tip,
            )}" aria-label="${escapeHtml(hit.tip)}"${current}>`,
          ),
        )
        out.push(make('text', chapters.label(single)))
        out.push(make('html_inline', '</a>'))
      }
    }
    last = start + match[0].length
  }
  if (last < source.length) out.push(make('text', source.slice(last)))
  return out
}

/**
 * Turn `[ch-0007]` citations into anchors, once per render.
 *
 * A core rule (not an inline rule) so it can skip whole tokens: link text must not
 * grow an `<a>` inside an `<a>`, and code spans are never text tokens to begin with.
 */
function installChapterRules(): void {
  md.core.ruler.push('motai-chapter-refs', (state) => {
    const anchors = (state.env as { chapters?: ChapterAnchors } | null)?.chapters
    if (anchors === undefined) return
    const make = (type: 'text' | 'html_inline', content: string): DocToken => {
      const token = new state.Token(type, '', 0)
      token.content = content
      return token as DocToken
    }
    for (const token of state.tokens) {
      if (token.type !== 'inline' || token.children === null) continue
      const children: DocToken[] = []
      let linkDepth = 0
      for (const child of token.children) {
        if (child.type === 'link_open') {
          linkDepth += 1
          children.push(child)
          continue
        }
        if (child.type === 'link_close') {
          linkDepth = Math.max(0, linkDepth - 1)
          children.push(child)
          continue
        }
        if (child.type !== 'text' || linkDepth > 0) {
          children.push(child)
          continue
        }
        // A global regex carries `lastIndex` between calls; both writers reset it.
        CHAPTER_REF.lastIndex = 0
        if (!CHAPTER_REF.test(child.content)) {
          children.push(child)
          continue
        }
        CHAPTER_REF.lastIndex = 0
        children.push(...chapterRefTokens(make, child.content, anchors))
      }
      token.children = children
    }
  })
}

installChapterRules()

/** One token, and the token list, as the renderer hands them to a rule. */
type DocRule = (typeof md.renderer.rules)[string]
type DocToken = Parameters<DocRule>[0][number]

/** The render state, from markdown-it's untyped `env`. */
function tableState(env: unknown): TableState {
  return env as TableState
}

/** The header labels of the table opening at `open`, in column order. */
function headerLabels(tokens: DocToken[], open: number): string[] {
  const labels: string[] = []
  let inHead = false
  for (let index = open + 1; index < tokens.length; index += 1) {
    const type = tokens[index].type
    if (type === 'table_close') break
    if (type === 'thead_open') inHead = true
    else if (type === 'thead_close') inHead = false
    else if (inHead && type === 'inline') labels.push(tokens[index].content)
  }
  return labels
}

/**
 * Two renderings of a table, chosen per table.
 *
 * Narrow: the normal table, wrapped so it can still scroll sideways if a cell runs
 * long. Wide: a block per row — the first cell is the row's name, the rest become
 * labelled lines. Both are emitted as HTML here because the decision depends on the
 * header row, which the renderer only knows when `table_open` fires.
 */
function installTableRules(): void {
  const rules = md.renderer.rules

  rules.table_open = (tokens, index, _options, env) => {
    const state = tableState(env)
    const labels = headerLabels(tokens, index)
    state.cards = labels.length > DOC_TABLE_MAX_COLUMNS ? { labels } : null
    return state.cards === null ? '<div class="motai-doc-scroll">\n<table>\n' : '<div class="motai-doc-cards">\n'
  }
  rules.table_close = (_tokens, _index, _options, env) => {
    const state = tableState(env)
    const cards = state.cards !== null
    state.cards = null
    return cards ? '</div>\n' : '</table>\n</div>\n'
  }

  rules.thead_open = (_tokens, _index, _options, env) =>
    tableState(env).cards === null ? '<thead>\n' : '<div class="motai-doc-head" hidden>\n'
  rules.thead_close = (_tokens, _index, _options, env) =>
    tableState(env).cards === null ? '</thead>\n' : '</div>\n'
  rules.tbody_open = (_tokens, _index, _options, env) =>
    tableState(env).cards === null ? '<tbody>\n' : '<div class="motai-doc-body">\n'
  rules.tbody_close = (_tokens, _index, _options, env) =>
    tableState(env).cards === null ? '</tbody>\n' : '</div>\n'

  rules.tr_open = (_tokens, _index, _options, env) => {
    const state = tableState(env)
    state.cell = -1
    return state.cards === null ? '<tr>\n' : '<div class="motai-doc-card">\n'
  }
  rules.tr_close = (_tokens, _index, _options, env) =>
    tableState(env).cards === null ? '</tr>\n' : '</div>\n'

  rules.th_open = (tokens, index, options, env, self) =>
    tableState(env).cards === null
      ? self.renderToken(tokens, index, options)
      : '<div class="motai-doc-th">'
  rules.th_close = (_tokens, _index, _options, env) =>
    tableState(env).cards === null ? '</th>\n' : '</div>\n'

  rules.td_open = (tokens, index, options, env, self) => {
    const state = tableState(env)
    if (state.cards === null) return self.renderToken(tokens, index, options)
    state.cell += 1
    if (state.cell === 0) return '<div class="motai-doc-card-title">'
    const label = state.cards.labels[state.cell] ?? ''
    return `<div class="motai-doc-kv"><span class="motai-doc-k">${escapeHtml(label)}</span><span class="motai-doc-v">`
  }
  rules.td_close = (_tokens, _index, _options, env) => {
    const state = tableState(env)
    if (state.cards === null) return '</td>\n'
    return state.cell === 0 ? '</div>\n' : '</span></div>\n'
  }
}

installTableRules()

/**
 * Render one document for reading.
 *
 * Each segment is rendered on its own: a Markdown table or list cannot continue
 * across an auto block, and the markers are always written on their own lines at
 * block boundaries, so splitting costs nothing and keeps the box boundary clean.
 */
export function renderDocMarkdown(src: string, options: DocRenderOptions): string {
  const { fields, body } = splitFrontMatter(src)
  const rows = options.frontMatter === undefined
    ? []
    : fields
        .map((field) => options.frontMatter!(field))
        .filter((row): row is { label: string; value: string } => row !== null)
  const meta = rows.length === 0
    ? ''
    : `<div class="motai-doc-meta">${rows
        .map(
          (row) =>
            `<span class="motai-doc-meta-item"><span class="motai-doc-meta-key">${escapeHtml(
              row.label,
            )}</span>${escapeHtml(row.value)}</span>`,
        )
        .join('')}</div>\n`

  const parts: string[] = meta.length === 0 ? [] : [meta]
  for (const segment of splitAutoSegments(body)) {
    const env: TableState = {
      cards: null,
      cell: -1,
      ...(options.chapters === undefined ? {} : { chapters: options.chapters }),
    }
    const html = md.render(segment.text, env)
    parts.push(
      segment.kind === 'auto'
        ? `<div class="motai-doc-auto"><div class="motai-doc-auto-label">${escapeHtml(
            options.autoLabel,
          )}</div>\n${html}</div>`
        : html,
    )
  }
  return parts.join('\n')
}
