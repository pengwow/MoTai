/**
 * How a reference document is shown in the rail: reading view first, the Markdown
 * source only when you ask for it.
 *
 * A layer document is a working document — an index, a rule list, a state machine —
 * and reading `| 线 | 阶段 |` in a 300px column is worse than useless. So a document
 * opens rendered (`DocReader`), and `编辑` swaps in `DocEditor`: the same text, but
 * with the syntax marks (`#`, `>`, `**`, `|`) faded so the prose underneath stays
 * readable while it is still exactly the Markdown that gets saved.
 *
 * The source is the single truth. Nothing here keeps a second copy of a document:
 * the reader renders whatever draft the rail currently holds.
 */

import { uiFont, uiFontCss } from '../styles'
import { tipBox } from '../hover-tip'
import * as React from 'react'
import { EditorState } from '@codemirror/state'
import {
  Decoration,
  EditorView,
  ViewPlugin,
  drawSelection,
  keymap,
  type DecorationSet,
  type ViewUpdate,
} from '@codemirror/view'
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'
import { markdown } from '@codemirror/lang-markdown'
import { syntaxTree } from '@codemirror/language'
import { renderDocMarkdown, type ChapterAnchors, type FrontMatterField } from '../doc-render'
import { lineDiff } from '../../core/analysis'

/* ------------------------------- reading -------------------------------- */

const AUTO_LABEL_FALLBACK = '墨台维护 · 可整体重算'

/**
 * One front-matter line as a reader-facing pair.
 *
 * `tier` and `aliases` are the two keys a character card always starts with; they
 * read as 「层级 S」/「别名 阿沉、陈画师」. An empty alias list is dropped (nothing
 * to say), any other key keeps its own name — the card is the author's file, not
 * ours to hide.
 */
function readField(
  field: FrontMatterField,
  t: (key: string) => string,
): { label: string; value: string } | null {
  if (field.key === 'tier') {
    const tier = field.value.trim()
    return { label: t('docFrontTier'), value: tier.length === 0 ? t('docUntiered') : tier }
  }
  if (field.key === 'aliases') {
    // The parser already understood `[]`, `[a, b]` and a block of `- a` lines; a
    // hand-written plain string still splits on either comma.
    const list = field.list
      ?? field.value
        .split(/[,，]/)
        .map((part) => part.trim())
        .filter((part) => part.length > 0)
    return list.length === 0
      ? null
      : { label: t('docFrontAliases'), value: list.join(t('docListSep')) }
  }
  return {
    label: field.key,
    value: field.list === undefined ? field.value : field.list.join(t('docListSep')),
  }
}

/** Rendered Markdown. `html: false` upstream, so the HTML here is all ours. */
export function DocReader({
  content,
  autoLabel,
  emptyText,
  chapters,
  onOpenChapter,
  t,
}: {
  content: string
  autoLabel: string
  emptyText: string
  /**
   * Local word for the card's front-matter keys (「层级 / 别名」). Passed in rather
   * than read from a context so the renderer keeps one source of language.
   */
  t?: (key: string) => string
  /** Resolve `[ch-0007]` citations to chapters; omitted leaves them as written. */
  chapters?: ChapterAnchors
  /** Called with the chapter id behind a clicked citation. */
  onOpenChapter?: (chapterId: string) => void
}) {
  const html = React.useMemo(
    () =>
      renderDocMarkdown(content, {
        autoLabel: autoLabel || AUTO_LABEL_FALLBACK,
        ...(chapters === undefined ? {} : { chapters }),
        ...(t === undefined ? {} : { frontMatter: (field: FrontMatterField) => readField(field, t) }),
      }),
    [content, autoLabel, chapters, t],
  )
  /**
   * The citation's hover card, placed once and drawn `fixed`.
   *
   * The browser's own `title` needs about a second before it appears and cannot be
   * styled or kept inside a 300px rail; this shows on `mouseover` instead, above the
   * citation when there is room and below it otherwise.
   */
  const [hint, setHint] = React.useState<{ text: string; left: number; top: number; above: boolean } | null>(
    null,
  )

  // A re-render means the document or the chapter under it changed: the old card's
  // position no longer belongs to anything.
  React.useEffect(() => {
    setHint(null)
  }, [html])

  const showHint = (event: React.MouseEvent<HTMLDivElement>): void => {
    const target = (event.target as HTMLElement).closest<HTMLElement>('[data-chapter-tip]')
    if (target === null) return
    const text = target.getAttribute('data-chapter-tip') ?? ''
    if (text.length === 0) return
    const rect = target.getBoundingClientRect()
    const width = Math.min(280, window.innerWidth - 16)
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8))
    // Above the citation, unless the citation is too close to the top. `top` plus a
    // `translateY(-100%)` says "grow upwards" without measuring the card first, and
    // it never consults `innerHeight` — which a screenshot viewport can disagree with.
    if (rect.top > 96) setHint({ text, left, top: rect.top - 6, above: true })
    else setHint({ text, left, top: rect.bottom + 6, above: false })
  }

  const hideHint = (event: React.MouseEvent<HTMLDivElement>): void => {
    const target = (event.target as HTMLElement).closest<HTMLElement>('[data-chapter-tip]')
    if (target === null) return
    const next = event.relatedTarget
    if (next instanceof Node && target.contains(next)) return
    setHint(null)
  }

  /**
   * A citation is a jump inside the panel, not a link out: the document stays where
   * the author reads it, and the manuscript moves behind it.
   */
  const follow = (event: React.MouseEvent<HTMLDivElement>): void => {
    if (onOpenChapter === undefined) return
    const hit = (event.target as HTMLElement).closest('a.motai-ch-ref[data-chapter-id]')
    const id = hit?.getAttribute('data-chapter-id') ?? null
    if (id === null) return
    event.preventDefault()
    onOpenChapter(id)
  }
  return (
    <div style={reader} onScroll={() => setHint(null)}>
      {content.trim().length === 0 ? (
        <span style={emptyStyle}>{emptyText}</span>
      ) : (
        <div
          className="motai-doc"
          onClick={follow}
          onMouseOver={showHint}
          onMouseOut={hideHint}
          dangerouslySetInnerHTML={{ __html: html }}
        />
      )}
      {hint === null ? null : (
        <div
          className="motai-ch-tip"
          style={{
            ...chTip,
            left: hint.left,
            top: hint.top,
            ...(hint.above ? { transform: 'translateY(-100%)' } : {}),
          }}
        >
          {hint.text}
        </div>
      )}
    </div>
  )
}

const reader: React.CSSProperties = {
  flex: '1 1 auto',
  minHeight: 0,
  overflowY: 'auto',
  overflowX: 'hidden',
  padding: '2px 2px 22px',
}
const emptyStyle: React.CSSProperties = {
  fontSize: uiFont(12),
  color: 'var(--mt-text-3)',
  lineHeight: 1.8,
}

/**
 * The citation's card: a plain box that never takes the pointer.
 *
 * No fade-in on purpose — the complaint was the wait, and a 120ms animation would
 * reintroduce it. `pointer-events: none` keeps it from stealing the `mouseout` that
 * hides it when the pointer leaves the citation.
 */
const chTip: React.CSSProperties = {
  ...tipBox,
  maxWidth: 280,
  color: 'var(--mt-text-2)',
  fontSize: uiFont(11.5),
  lineHeight: 1.55,
  whiteSpace: 'normal',
}

/* -------------------------------- editing -------------------------------- */

/**
 * Faded syntax marks, in CodeMirror.
 *
 * Lexical styling would need a highlight style (and `@lezer/highlight` just to name
 * the tags); a decoration pass says the same thing in one place and can also set
 * opacity and font, which a token colour cannot. Ranges are built disjoint or
 * properly nested, so nothing here relies on partial overlaps.
 */
function buildMarks(view: EditorView): DecorationSet {
  const marks: Array<{ from: number; to: number; cls: string }> = []
  const lines = new Map<number, string[]>()
  const state = view.state

  const mark = (from: number, to: number, cls: string): void => {
    if (to > from) marks.push({ from, to, cls })
  }
  const line = (pos: number, cls: string): void => {
    const from = state.doc.lineAt(pos).from
    const list = lines.get(from) ?? []
    if (!list.includes(cls)) list.push(cls)
    lines.set(from, list)
  }
  /** The text between a node's opening and closing marks (e.g. the `#` and the closing `###`). */
  const inner = (node: HitNode, markName: string): { from: number; to: number } => {
    const first = node.node.firstChild
    const last = node.node.lastChild
    return {
      from: first !== null && first.name === markName ? first.to : node.from,
      to: last !== null && last.name === markName ? last.from : node.to,
    }
  }

  const DIM = 'mt-mark'
  const nodeClass: Record<string, string> = {
    HeaderMark: DIM,
    QuoteMark: DIM,
    EmphasisMark: DIM,
    CodeMark: DIM,
    LinkMark: DIM,
    URL: DIM,
    TableDelimiter: DIM,
    CodeInfo: DIM,
    ListMark: 'mt-list-mark',
  }

  for (const range of view.visibleRanges) {
    syntaxTree(state).iterate({
      from: range.from,
      to: range.to,
      enter: (node) => {
        const dim = nodeClass[node.name]
        if (dim !== undefined) mark(node.from, node.to, dim)
        else if (node.name.startsWith('ATXHeading') || node.name.startsWith('SetextHeading')) {
          const level = node.name.endsWith('1') ? 1 : node.name.endsWith('2') ? 2 : 3
          const text = inner(node, 'HeaderMark')
          mark(text.from, text.to, `mt-h${level}`)
        } else if (node.name === 'InlineCode') {
          const text = inner(node, 'CodeMark')
          mark(text.from, text.to, 'mt-code')
        } else if (node.name === 'StrongEmphasis') {
          const text = inner(node, 'EmphasisMark')
          mark(text.from, text.to, 'mt-strong')
        } else if (node.name === 'Emphasis') {
          const text = inner(node, 'EmphasisMark')
          mark(text.from, text.to, 'mt-em')
        } else if (
          node.name === 'Blockquote' ||
          node.name === 'FencedCode' ||
          node.name === 'CodeBlock'
        ) {
          const cls = node.name === 'Blockquote' ? 'mt-quote-line' : 'mt-code-line'
          for (let pos = node.from; pos <= node.to; ) {
            line(pos, cls)
            const next = state.doc.lineAt(pos).to + 1
            if (next <= pos || next > state.doc.length) break
            pos = next
          }
        }
      },
    })
  }

  const ranges = [...marks]
    .sort((left, right) => left.from - right.from || right.to - left.to)
    .map((entry) => Decoration.mark({ class: entry.cls }).range(entry.from, entry.to))
  for (const [from, classes] of lines) {
    ranges.push(Decoration.line({ class: classes.join(' ') }).range(from))
  }
  return Decoration.set(ranges, true)
}

/** The node shape `syntaxTree().iterate` hands to `enter`. */
interface HitNode {
  name: string
  from: number
  to: number
  node: {
    firstChild: { name: string; to: number } | null
    lastChild: { name: string; from: number } | null
  }
}

const markDecorations = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet
    constructor(view: EditorView) {
      this.decorations = buildMarks(view)
    }
    update(update: ViewUpdate) {
      if (update.docChanged || update.viewportChanged) {
        this.decorations = buildMarks(update.view)
      }
    }
  },
  { decorations: (value) => value.decorations },
)

const editorTheme = EditorView.theme({
  '&': {
    height: '100%',
    fontSize: uiFont(12),
    color: 'var(--mt-text)',
    backgroundColor: 'transparent',
  },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': {
    overflow: 'auto',
    fontFamily: 'var(--mt-mono)',
    lineHeight: '1.85',
    letterSpacing: '0',
  },
  '.cm-content': { padding: '8px 0 30vh', caretColor: 'var(--mt-accent)' },
  '.cm-line': { padding: '0' },
  '.cm-cursor': { borderLeftColor: 'var(--mt-accent)' },
  '.cm-selectionBackground': { backgroundColor: 'var(--mt-sel)' },
  '&.cm-focused .cm-selectionBackground': { backgroundColor: 'var(--mt-sel)' },
})

export interface DocEditorProps {
  value: string
  onChange: (value: string) => void
  /** ⌘S / Ctrl-S. */
  onSave: () => void
  /** Esc: back to reading. */
  onEscape: () => void
}

/**
 * Markdown source with the marks faded.
 *
 * Mounted per document (the rail remounts the pane when the document changes), so
 * the initial value is the document and later values arrive through the effect.
 */
export function DocEditor({ value, onChange, onSave, onEscape }: DocEditorProps) {
  const host = React.useRef<HTMLDivElement | null>(null)
  const view = React.useRef<EditorView | null>(null)
  const initial = React.useRef(value)
  const handlers = React.useRef({ onChange, onSave, onEscape })
  handlers.current = { onChange, onSave, onEscape }

  React.useEffect(() => {
    const parent = host.current
    if (!parent) return
    const instance = new EditorView({
      parent,
      state: EditorState.create({
        doc: initial.current,
        extensions: [
          history(),
          drawSelection(),
          EditorView.lineWrapping,
          keymap.of([
            {
              key: 'Mod-s',
              run: () => {
                handlers.current.onSave()
                return true
              },
            },
            {
              key: 'Escape',
              run: () => {
                handlers.current.onEscape()
                return true
              },
            },
            ...defaultKeymap,
            ...historyKeymap,
          ]),
          markdown(),
          markDecorations,
          editorTheme,
          EditorView.updateListener.of((update: ViewUpdate) => {
            if (update.docChanged) handlers.current.onChange(update.state.doc.toString())
          }),
        ],
      }),
    })
    view.current = instance
    return () => {
      instance.destroy()
      view.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  React.useEffect(() => {
    const instance = view.current
    if (!instance) return
    const current = instance.state.doc.toString()
    if (current === value) return
    const anchor = Math.min(instance.state.selection.main.from, value.length)
    instance.dispatch({
      changes: { from: 0, to: current.length, insert: value },
      selection: { anchor },
    })
  }, [value])

  return <div ref={host} className="motai-doc-editor" style={editorHost} />
}

const editorHost: React.CSSProperties = { flex: '1 1 auto', minHeight: 0, overflow: 'hidden' }

/**
 * A line diff of two document bodies.
 *
 * Extracted from the analysis pane so the draft preview and the recognition result
 * speak the same visual language: additions green, deletions struck, context quiet.
 */
export function LineDiff({
  before,
  after,
  maxHeight = 260,
}: {
  before: string
  after: string
  maxHeight?: number
}): React.ReactElement {
  return (
    <pre style={{ ...diffHost, maxHeight }}>
      {lineDiff(before, after).map((line, index) => (
        <div
          key={index}
          style={{
            background:
              line.kind === 'add'
                ? 'rgba(64, 160, 110, 0.18)'
                : line.kind === 'del'
                  ? 'rgba(200, 80, 80, 0.16)'
                  : undefined,
            textDecoration: line.kind === 'del' ? 'line-through' : undefined,
            opacity: line.kind === 'same' ? 0.72 : 1,
          }}
        >
          {line.text.length > 0 ? line.text : ' '}
        </div>
      ))}
    </pre>
  )
}

const diffHost: React.CSSProperties = {
  fontFamily: 'ui-monospace, SFMono-Regular, monospace',
  fontSize: uiFont(11),
  lineHeight: 1.7,
  overflow: 'auto',
  margin: 0,
  padding: 8,
  border: '1px solid var(--mt-line)',
  borderRadius: 6,
  whiteSpace: 'pre-wrap',
  overflowWrap: 'anywhere',
}

/* --------------------------------- styles -------------------------------- */

/**
 * One stylesheet for both views. Scoped under `.motai-doc` / `.motai-doc-editor`,
 * so it cannot reach the manuscript or the rail's other tabs, and mounted once by
 * the pane that shows a document.
 */
export const DOC_CSS = `
.motai-doc {
  font-family: var(--mt-serif);
  font-size: ${uiFontCss(13)};
  line-height: 1.85;
  letter-spacing: 0.01em;
  color: var(--mt-text);
  overflow-wrap: anywhere;
}
.motai-doc > *:first-child { margin-top: 0; }
.motai-doc h1 {
  font-size: ${uiFontCss(16)};
  font-weight: 600;
  letter-spacing: 0.09em;
  margin: 2px 0 12px;
  padding-bottom: 9px;
  border-bottom: 1px solid var(--mt-line-2);
  position: relative;
}
.motai-doc h1::after {
  content: "";
  position: absolute;
  left: 0;
  right: 0;
  bottom: -3px;
  height: 1px;
  background: var(--mt-line);
}
.motai-doc h2 { font-size: ${uiFontCss(13.5)}; font-weight: 600; letter-spacing: 0.07em; margin: 17px 0 6px; }
.motai-doc h3 { font-size: ${uiFontCss(12.5)}; font-weight: 600; letter-spacing: 0.05em; margin: 13px 0 5px; color: var(--mt-text-2); }
.motai-doc p { margin: 6px 0; }
/* 卡片头部的 front matter：层级 / 别名。只读视图里它是资料，不是正文。 */
.motai-doc-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 3px 14px;
  margin: 0 0 12px;
  padding: 0 0 9px;
  border-bottom: 1px dashed var(--mt-line);
  font-family: var(--mt-ui-font, var(--mt-sans));
  font-size: ${uiFontCss(11.5)};
  line-height: 1.6;
  color: var(--mt-text-2);
}
.motai-doc-meta-item { display: inline-flex; align-items: baseline; gap: 5px; }
.motai-doc-meta-key { color: var(--mt-text-3); }
.motai-doc ul, .motai-doc ol { margin: 5px 0; padding-left: 17px; }
.motai-doc li { margin: 2px 0; }
.motai-doc ol { list-style: none; counter-reset: motai-item; }
.motai-doc ol > li { counter-increment: motai-item; position: relative; }
.motai-doc ol > li::before {
  content: counter(motai-item) ".";
  position: absolute;
  left: -15px;
  color: var(--mt-accent);
  font-family: var(--mt-ui-font, var(--mt-sans));
  font-size: ${uiFontCss(11)};
  font-variant-numeric: tabular-nums;
}
.motai-doc blockquote {
  margin: 9px 0;
  padding: 8px 10px 8px 11px;
  border-left: 3px solid var(--mt-accent-line);
  background: var(--mt-surface-2);
  border-radius: 0 7px 7px 0;
  font-size: ${uiFontCss(11.5)};
  line-height: 1.8;
  color: var(--mt-text-2);
}
.motai-doc blockquote p { margin: 2px 0; }
.motai-doc code {
  font-family: var(--mt-mono);
  font-size: ${uiFontCss(11)};
  padding: 1px 4px;
  border-radius: 4px;
  background: var(--mt-surface-2);
  color: var(--mt-text-2);
}
.motai-doc pre {
  padding: 9px 10px;
  border-radius: 7px;
  background: var(--mt-surface-2);
  overflow-x: auto;
}
.motai-doc pre code { padding: 0; background: none; }
.motai-doc hr { border: none; border-top: 1px solid var(--mt-line); margin: 14px 0; }
/* A chapter citation: the number the Agent wrote, resolved to the chapter it names. */
.motai-doc .motai-ch-ref {
  color: var(--mt-accent);
  text-decoration: none;
  border-bottom: 1px dashed color-mix(in srgb, var(--mt-accent) 45%, transparent);
  cursor: pointer;
  white-space: nowrap;
}
.motai-doc .motai-ch-ref:hover { border-bottom-style: solid; }
.motai-doc .motai-ch-ref[data-current="1"] { font-weight: 600; border-bottom-style: solid; }
.motai-doc .motai-ch-missing {
  color: var(--mt-text-3);
  border-bottom: 1px dotted var(--mt-line-3);
  cursor: help;
}
.motai-doc a { color: var(--mt-accent); text-decoration: none; border-bottom: 1px solid var(--mt-accent-line); }
.motai-doc strong { font-weight: 600; }

/* Narrow tables keep their columns and scroll sideways if a cell runs long. */
.motai-doc-scroll { overflow-x: auto; margin: 6px 0 2px; }
.motai-doc-scroll table {
  border-collapse: collapse;
  font-family: var(--mt-ui-font, var(--mt-sans));
  font-size: ${uiFontCss(10.5)};
}
.motai-doc-scroll th, .motai-doc-scroll td {
  padding: 4px 8px;
  border-bottom: 1px solid var(--mt-line);
  text-align: left;
  vertical-align: top;
}
.motai-doc-scroll th {
  color: var(--mt-text-3);
  font-weight: 500;
  font-size: ${uiFontCss(10)};
  letter-spacing: 0.06em;
  white-space: nowrap;
}
.motai-doc-scroll td { color: var(--mt-text-2); }
.motai-doc-scroll td:first-child { color: var(--mt-text); font-family: var(--mt-serif); font-size: ${uiFontCss(12)}; }

/* Four columns or more: one card per row, each cell labelled by its header. */
.motai-doc-cards { display: flex; flex-direction: column; gap: 6px; margin: 7px 0 2px; }
.motai-doc-head { display: none; }
.motai-doc-body { display: flex; flex-direction: column; gap: 6px; }
/* The card is the grid: every label in column one, every value in column two, so
   the values line up across rows without a fixed label width (labels are Chinese
   words of three or four characters, and a hard 32px clipped them). */
.motai-doc-card {
  display: grid;
  grid-template-columns: max-content 1fr;
  column-gap: 8px;
  row-gap: 1px;
  align-items: baseline;
  border: 1px solid var(--mt-line);
  border-radius: 9px;
  padding: 7px 9px 8px;
  background: var(--mt-surface);
  font-family: var(--mt-ui-font, var(--mt-sans));
  font-size: ${uiFontCss(10.5)};
  line-height: 1.7;
}
.motai-doc-card-title {
  grid-column: 1 / -1;
  font-family: var(--mt-serif);
  font-size: ${uiFontCss(13)};
  font-weight: 600;
  letter-spacing: 0.04em;
  color: var(--mt-text);
  margin-bottom: 2px;
}
.motai-doc-kv { display: contents; }
.motai-doc-k { color: var(--mt-text-3); white-space: nowrap; }
.motai-doc-v { min-width: 0; color: var(--mt-text-2); overflow-wrap: anywhere; }

/* The Agent's block: same rules, visibly not the author's. */
.motai-doc-auto {
  margin-top: 16px;
  padding: 8px 9px 6px;
  border: 1px dashed var(--mt-line-2);
  border-radius: 9px;
}
.motai-doc-auto-label {
  display: flex;
  align-items: center;
  gap: 5px;
  font-family: var(--mt-ui-font, var(--mt-sans));
  font-size: ${uiFontCss(9.5)};
  letter-spacing: 0.12em;
  color: var(--mt-text-3);
  margin-bottom: 6px;
}
.motai-doc-auto-label::before {
  content: "";
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--mt-accent);
  opacity: 0.55;
}

/* Editing: the same text, marks faded. */
.motai-doc-editor .mt-mark { color: var(--mt-text-3); opacity: 0.8; }
.motai-doc-editor .mt-list-mark { color: var(--mt-accent); opacity: 0.9; }
.motai-doc-editor .mt-h1 { font-family: var(--mt-serif); font-size: ${uiFontCss(15)}; font-weight: 700; letter-spacing: 0.06em; }
.motai-doc-editor .mt-h2 { font-family: var(--mt-serif); font-size: ${uiFontCss(13)}; font-weight: 700; letter-spacing: 0.05em; }
.motai-doc-editor .mt-h3 { font-family: var(--mt-serif); font-size: ${uiFontCss(12)}; font-weight: 700; }
.motai-doc-editor .mt-strong { font-weight: 700; }
.motai-doc-editor .mt-em { font-style: italic; color: var(--mt-text-2); }
.motai-doc-editor .mt-code { font-family: var(--mt-mono); font-size: ${uiFontCss(11)}; background: var(--mt-surface-2); border-radius: 4px; padding: 0 3px; }
.motai-doc-editor .mt-code-line { color: var(--mt-text-2); }
.motai-doc-editor .mt-quote-line { color: var(--mt-text-2); }
`

/** Mounted once per open document; the two views above need it to look like anything. */
export function DocStyles() {
  return <style>{DOC_CSS}</style>
}
