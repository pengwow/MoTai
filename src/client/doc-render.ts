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

/** What the reader shows above an Agent-maintained block. */
export interface DocRenderOptions {
  autoLabel: string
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
}

const md = new MarkdownIt({ html: false, linkify: true, breaks: true })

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
  const parts: string[] = []
  for (const segment of splitAutoSegments(src)) {
    const env: TableState = { cards: null, cell: -1 }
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
