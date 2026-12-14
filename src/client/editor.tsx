/**
 * Markdown editor surface (CodeMirror 6).
 *
 * Mounted once per chapter view; external content changes (chapter switch,
 * conflict reload) replace the document, while user input flows back through
 * `onChange`. Composition events are surfaced so autosave can stay quiet during
 * Chinese IME input.
 */

import { uiFont } from './styles'
import { Minimap, type MinimapScroll } from './minimap'

import * as React from 'react'
import {
  Compartment,
  EditorState,
  StateEffect,
  StateField,
  type Extension,
  type Range,
} from '@codemirror/state'
import {
  Decoration,
  EditorView,
  ViewPlugin,
  WidgetType,
  drawSelection,
  highlightActiveLine,
  keymap,
  lineNumbers,
  placeholder,
  type DecorationSet,
  type ViewUpdate,
} from '@codemirror/view'
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'
import { markdown } from '@codemirror/lang-markdown'
import { HighlightStyle, syntaxHighlighting, syntaxTree } from '@codemirror/language'
import { tags } from '@lezer/highlight'

const theme = EditorView.theme({
  '&': {
    height: '100%',
    fontSize: 'var(--mt-body)',
    color: 'var(--mt-text)',
    backgroundColor: 'transparent',
  },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': {
    overflow: 'auto',
    fontFamily: 'var(--mt-reading-font, var(--mt-serif))',
    lineHeight: 'var(--mt-lh)',
    letterSpacing: '0.015em',
  },
  '.cm-content': {
    padding: '46px 8px 45vh',
    maxWidth: 'var(--mt-measure)',
    margin: '0 auto',
    caretColor: 'var(--mt-accent)',
    color: 'var(--mt-body-soft)',
  },
  // 段落：首行缩进 2em，折行不缩；两端对齐，和预览同一套字。
  '.cm-line.motai-para': {
    textIndent: 'var(--mt-indent)',
    textAlign: 'justify',
  },
  // 空行不占满一行：源码里的分隔空行只留 10px，段落之间才像书页。
  // 空元素没有内容，line-height 撑不开它，必须给一个最小高度。
  '.cm-line.motai-blank': { minHeight: '10px', lineHeight: '0' },
  // 章首：预览的 25px / 600 / 双细线。行级装饰挂在这里，字号不写在 span 上。
  '.cm-line.motai-h1': {
    position: 'relative',
    fontSize: '1.43em',
    lineHeight: '1.55',
    fontWeight: '600',
    letterSpacing: '0.08em',
    color: 'var(--mt-text)',
    padding: '6px 0 20px',
  },
  '.cm-line.motai-h1::after': {
    content: '""',
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: '8px',
    height: '4px',
    borderTop: '1px solid var(--mt-line-2)',
    borderBottom: '1px solid var(--mt-line)',
  },
  '.cm-line.motai-h2': {
    position: 'relative',
    fontSize: '1.2em',
    lineHeight: '1.6',
    fontWeight: '600',
    letterSpacing: '0.06em',
    color: 'var(--mt-text)',
    padding: '4px 0 8px',
  },
  '.cm-line.motai-h3': {
    fontSize: '1.03em',
    lineHeight: '1.7',
    fontWeight: '600',
    color: 'var(--mt-text)',
  },
  // `#` 不删，只收进左边距：源码视图里仍是原样，正文视图里像一条页边记号。
  '.motai-hash': { fontSize: '0', letterSpacing: '0' },
  '.motai-hash-gap': { fontSize: '0', letterSpacing: '0' },
  '.motai-ord': { color: 'var(--mt-text-2)', fontWeight: '500', letterSpacing: '0.13em' },
  '.motai-hash::before': {
    content: '"#"',
    position: 'absolute',
    left: '-1.35em',
    top: '0.32em',
    fontSize: '14px',
    lineHeight: '1',
    letterSpacing: '0',
    color: 'var(--mt-accent)',
    opacity: '0.35',
  },
  '.cm-gutters': {
    backgroundColor: 'transparent',
    border: 'none',
    color: 'var(--mt-text-3)',
    fontSize: uiFont(12),
  },
  // 源码外观（章头的 `</>`）：等宽 + 行号，用来核对标记和表格。折行保持开着——
  // 一章的中文段落就是一行，不折行会变成横向拉不到头的长条。
  '&.motai-source .cm-scroller': {
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
    fontSize: '13px',
    lineHeight: '1.75',
    letterSpacing: '0',
  },
  '&.motai-source .cm-content': {
    maxWidth: 'none',
    padding: '18px 8px 45vh',
    color: 'var(--mt-text)',
  },
  '&.motai-source .cm-gutters': { fontSize: '11.5px' },
  '.cm-activeLine': { backgroundColor: 'transparent' },
  '.cm-activeLineGutter': {
    backgroundColor: 'transparent',
    color: 'var(--mt-text-2)',
  },
  '.cm-cursor': { borderLeftColor: 'var(--mt-accent)' },
  // CodeMirror's own selection layer (only drawn when `drawSelection` is on).
  // The native highlight is styled in `theme.ts` — a `::selection` key inside a
  // `EditorView.theme` object did not survive scoping, which is why dark mode was
  // left showing the browser's pale lavender behind cream type.
  '&.cm-focused .cm-selectionBackground': { backgroundColor: 'var(--mt-sel)' },
  '.cm-selectionBackground': { backgroundColor: 'var(--mt-sel)' },
  '.cm-placeholder': { color: 'var(--mt-text-3)' },
  // The held range: same wash as a native selection, drawn by the decoration above.
  '.motai-hold': { backgroundColor: 'var(--mt-sel)', borderRadius: '2px' },
  // Every other hit of the open search: the same wash, watered down, so the current
  // one (drawn by `.motai-hold`) still reads as the one you are standing on.
  '.motai-match': {
    backgroundColor: 'color-mix(in srgb, var(--mt-sel) 55%, transparent)',
    borderRadius: '2px',
  },
})

/**
 * Prose highlighting.
 *
 * CodeMirror's default palette paints headings with an underline and cool
 * syntax colours; neither belongs in a manuscript. This style keeps the few
 * semantic tags a chapter actually uses (emphasis, links, inline code, fenced
 * code) in the MoTai palette, while the heading size and rule are handled by
 * the line decorations below — a span-level font-size would fight the measure.
 */
const proseHighlight = HighlightStyle.define([
  { tag: tags.heading, fontWeight: '600', letterSpacing: '0.08em', textDecoration: 'none' },
  { tag: tags.emphasis, fontStyle: 'italic' },
  { tag: tags.strong, fontWeight: '600' },
  { tag: tags.link, color: 'var(--mt-accent)', textDecoration: 'underline' },
  { tag: tags.url, color: 'var(--mt-text-2)' },
  { tag: tags.monospace, fontFamily: 'var(--mt-mono)', fontSize: '0.92em' },
  { tag: tags.strikethrough, color: 'var(--mt-text-3)', textDecoration: 'line-through' },
  { tag: [tags.processingInstruction, tags.meta], color: 'var(--mt-text-3)' },
  { tag: tags.contentSeparator, color: 'var(--mt-line-3)' },
  { tag: tags.invalid, color: 'var(--mt-error)' },
  { tag: [tags.keyword, tags.operator], color: 'var(--mt-accent)' },
  { tag: [tags.string, tags.deleted], color: 'var(--mt-warn)' },
  { tag: [tags.literal, tags.inserted], color: 'var(--mt-ok)' },
  { tag: tags.comment, color: 'var(--mt-text-3)' },
  { tag: [tags.typeName, tags.className, tags.propertyName], color: 'var(--mt-text-2)' },
  { tag: [tags.number, tags.bool, tags.atom], color: 'var(--mt-text)' },
])

const headingLine: Readonly<Record<string, Decoration>> = {
  ATXHeading1: Decoration.line({ class: 'motai-h1' }),
  ATXHeading2: Decoration.line({ class: 'motai-h2' }),
  ATXHeading3: Decoration.line({ class: 'motai-h3' }),
}
const paragraphLine = Decoration.line({ class: 'motai-para' })
const blankLine = Decoration.line({ class: 'motai-blank' })
const hashMark = Decoration.mark({ class: 'motai-hash' })
/** The ASCII space between `#` and the title; zero-width in prose, literal in source. */
const hashGap = Decoration.mark({ class: 'motai-hash-gap' })
/** 「第二章」 recedes a step; the title after it keeps the full ink. */
const ordinalMark = Decoration.mark({ class: 'motai-ord' })

/**
 * The prose-only decorations: heading classes, paragraph indent, blank-line
 * height, and the `#` that moves into the margin.
 *
 * Source view does not get this extension, so its Markdown stays literal. The
 * decoration is derived from the syntax tree rather than a regex: a `#` inside
 * a fenced code block is not a heading mark and must not disappear.
 */
function proseDecorations(view: EditorView): DecorationSet {
  const ranges: Range<Decoration>[] = []
  const seen = new Set<number>()
  const doc = view.state.doc
  const tree = syntaxTree(view.state)
  const addLine = (decoration: Decoration, from: number): void => {
    if (seen.has(from)) return
    seen.add(from)
    ranges.push(decoration.range(from))
  }
  for (const visible of view.visibleRanges) {
    const first = doc.lineAt(visible.from).number
    const last = doc.lineAt(visible.to).number
    tree.iterate({
      from: doc.line(first).from,
      to: doc.line(last).to,
      enter(node) {
        if (node.name === 'HeaderMark') {
          const parent = node.node.parent
          if (parent !== null && parent.name.startsWith('ATXHeading')) {
            ranges.push(hashMark.range(node.from, node.to))
            if (view.state.sliceDoc(node.to, node.to + 1) === ' ') {
              ranges.push(hashGap.range(node.to, node.to + 1))
            }
          }
          return
        }
        const decoration = headingLine[node.name]
        if (decoration !== undefined) {
          const line = doc.lineAt(node.from)
          addLine(decoration, line.from)
          if (node.name === 'ATXHeading1') {
            const space = line.text.indexOf(' ')
            if (space > 0) {
              const bodyStart = line.from + space + 1
              const ordinal = /^第[一二三四五六七八九十百零〇两\d]+章/.exec(doc.sliceString(bodyStart, line.to))
              if (ordinal !== null) {
                ranges.push(ordinalMark.range(bodyStart, bodyStart + ordinal[0].length))
              }
            }
          }
          return
        }
        if (node.name === 'Paragraph') {
          const parent = node.node.parent?.name
          // A list item or a quote owns its own indentation; only body prose gets 2em.
          if (parent !== 'ListItem' && parent !== 'Blockquote') {
            addLine(paragraphLine, doc.lineAt(node.from).from)
          }
        }
      },
    })
    for (let number = first; number <= last; number += 1) {
      const line = doc.line(number)
      if (line.text.trim() === '') addLine(blankLine, line.from)
    }
  }
  return Decoration.set(ranges, true)
}

const proseTyping = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet
    constructor(view: EditorView) {
      this.decorations = proseDecorations(view)
    }
    update(update: ViewUpdate) {
      if (
        update.docChanged
        || update.viewportChanged
        || syntaxTree(update.state) !== syntaxTree(update.startState)
      ) {
        this.decorations = proseDecorations(update.view)
      }
    }
  },
  { decorations: (plugin) => plugin.decorations },
)

/** The chapter-end note: a quiet line under the prose, plus its second way to reopen. */
export interface EditorColophon {
  label: string
  action: string
  onAction: () => void
}

class ColophonWidget extends WidgetType {
  constructor(private readonly note: EditorColophon) {
    super()
  }

  eq(other: ColophonWidget): boolean {
    return other.note.label === this.note.label && other.note.action === this.note.action
  }

  toDOM(): HTMLElement {
    const box = document.createElement('div')
    box.className = 'motai-colophon'
    const left = document.createElement('span')
    left.className = 'motai-colophon-rule'
    const label = document.createElement('span')
    label.className = 'motai-colophon-label'
    label.textContent = this.note.label
    const action = document.createElement('button')
    action.type = 'button'
    action.className = 'motai-colophon-action'
    action.textContent = this.note.action
    action.addEventListener('mousedown', (event) => event.preventDefault())
    action.addEventListener('click', (event) => {
      event.preventDefault()
      event.stopPropagation()
      this.note.onAction()
    })
    const right = document.createElement('span')
    right.className = 'motai-colophon-rule'
    box.append(left, label, action, right)
    return box
  }

  /** The button is the point of the widget; CodeMirror must not swallow its events. */
  ignoreEvent(): boolean {
    return false
  }
}

/**
 * A block widget at the end of the document.
 *
 * It is decoration, not text: the manuscript file never gains a footer, and the
 * source view is untouched. Rebuilt on every document change so it stays at the
 * new end while the author types above it.
 */
function colophonExtension(note: EditorColophon): Extension {
  const widget = Decoration.widget({
    widget: new ColophonWidget(note),
    side: 1,
    block: true,
  })
  // Block decorations are a state field, not a plugin: CodeMirror refuses them
  // from a plugin because their height has to be known before layout.
  return StateField.define<DecorationSet>({
    create(state) {
      return Decoration.set([widget.range(state.doc.length)])
    },
    update(decorations, tr) {
      return tr.docChanged
        ? Decoration.set([widget.range(tr.state.doc.length)])
        : decorations
    },
    provide: (field) => EditorView.decorations.from(field),
  })
}

/**
 * A range kept visually selected while the floating tools own the focus.
 *
 * The panel paints selection with the browser's native `::selection` (the drawn
 * layer is deliberately switched off in `theme.ts`), and native selection vanishes
 * the moment focus moves into the instruction box — so the author would be editing
 * a passage they can no longer see. A mark decoration keeps the wash on screen
 * without touching the global selection styling.
 */
const holdSelection = StateEffect.define<{ from: number; to: number } | null>()

const holdField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(marks, transaction) {
    let next = marks.map(transaction.changes)
    for (const effect of transaction.effects) {
      if (!effect.is(holdSelection)) continue
      next = effect.value === null
        ? Decoration.none
        : Decoration.set([
            Decoration.mark({ class: 'motai-hold' }).range(effect.value.from, effect.value.to),
          ])
    }
    return next
  },
  provide: (field) => EditorView.decorations.from(field),
})

/** The open search's hits in this chapter; replaced wholesale on every jump. */
const matchSet = StateEffect.define<ReadonlyArray<{ from: number; to: number }>>()

const matchField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(marks, transaction) {
    let next = marks.map(transaction.changes)
    for (const effect of transaction.effects) {
      if (!effect.is(matchSet)) continue
      const length = transaction.state.doc.length
      const ranges = effect.value
        .map((range) => ({
          from: Math.max(0, Math.min(range.from, length)),
          to: Math.max(0, Math.min(range.to, length)),
        }))
        .filter((range) => range.to > range.from)
        .sort((left, right) => left.from - right.from)
      next = Decoration.set(
        ranges.map((range) => Decoration.mark({ class: 'motai-match' }).range(range.from, range.to)),
      )
    }
    return next
  },
  provide: (field) => EditorView.decorations.from(field),
})

/** Locked: no edits from typing, paste or programmatic transactions. */
const lockExtension = (locked: boolean): Extension[] => [
  EditorState.readOnly.of(locked),
  EditorView.editable.of(!locked),
]

const container: React.CSSProperties = { height: '100%', minHeight: 0 }

/** Source view: the editor takes the room the map does not. */
const mapRow: React.CSSProperties = { ...container, display: 'flex', flexDirection: 'row' }
const mapHost: React.CSSProperties = { flex: '1 1 auto', minWidth: 0, height: '100%' }

/** Where a selection ends on screen, in pixels relative to the editor host. */
export interface SelectionRect {
  top: number
  bottom: number
  left: number
  right: number
  /**
   * 这一行在选区后面还有字。
   *
   * 决定浮条能不能贴着选区放：贴上去好看，但后面有字就会被压住；没有字时
   * （选中到行尾）正好落在这行的空白里。
   */
  tail: boolean
}

/** One reported selection, as text plus character offsets in the document. */
export interface EditorSelection {
  text: string
  from: number
  to: number
  /**
   * Screen box of the selection's end, for anchoring the floating tools.
   *
   * The editor owns this: it is the only place with a CodeMirror `view`, and
   * `coordsAtPos` already does the hard part (wrapped lines, scroll offset).
   */
  rect: SelectionRect | null
}

/** Line numbers + monospace class, or nothing at all for the prose surface. */
function surfaceExtension(source: boolean): Extension {
  return source
    ? [lineNumbers(), EditorView.editorAttributes.of({ class: 'motai-source' })]
    : [proseTyping]
}

export interface MarkdownEditorProps {
  value: string
  placeholderText?: string
  onChange: (value: string) => void
  onCompositionChange?: (composing: boolean) => void
  /**
   * Current selection; `text` is empty when the caret has no range.
   *
   * The offsets come along because a rewrite review has to put the accepted
   * passage back exactly where it came from — the same sentence can appear twice
   * in a chapter, and text alone would then land in the wrong place.
   */
  onSelectionChange?: (selection: EditorSelection) => void
  /** Range to keep painted while the floating tools are open; null clears it. */
  hold?: { from: number; to: number } | null
  /**
   * Every search hit in the open chapter, so the list and the article agree about
   * where the word is. The caller memoises this array: a new identity re-applies
   * the decorations, which is exactly what a chapter switch needs.
   */
  matches?: ReadonlyArray<{ from: number; to: number }> | null
  /** Bring a range into view and park the caret at its end (no selection, no tools). */
  reveal?: { from: number; to: number; key: number } | null
  /**
   * A range to select and scroll to right after an external buffer replacement.
   *
   * A ref rather than state on purpose: the panel sets it synchronously together
   * with the new chapter text, and the value effect below consumes it in the same
   * commit — no second render, so the caret cannot be put back by a later effect.
   */
  revealAfterReplace?: React.MutableRefObject<{ from: number; to: number } | null>
  /**
   * Imperative handle for "select this range now".
   *
   * The panel needs it for the case where the chapter text was already adopted by a
   * file poll before the accept callback ran: no value change is left to hook into,
   * so the reveal has to be requested directly.
   */
  revealApi?: React.MutableRefObject<{ revealRange: (from: number, to: number) => void } | null>
  /**
   * Read the chapter without being able to change it.
   *
   * A settled chapter opens locked: selecting and copying still work, typing does
   * not — the author has to say 「继续编辑」 first, which reopens it as a draft.
   */
  readOnly?: boolean
  /**
   * Plain-source appearance: monospace, line numbers, no prose measure.
   *
   * The document is the same Markdown either way — this only changes what the
   * surface looks like, so switching back cannot lose a keystroke.
   */
  sourceView?: boolean
  /**
   * A settled note drawn after the last line, never in source view.
   *
   * `onAction` is the second way back into the chapter, matching the seal in the
   * header. The caller supplies the words so the editor stays locale-free.
   */
  colophon?: EditorColophon | null
  /**
   * Draw the chapter map on the right edge (source view only).
   *
   * It is a map of the text, not a rendered preview: click or drag it to scroll.
   */
  minimap?: boolean
}

export function MarkdownEditor({
  value,
  placeholderText,
  onChange,
  onCompositionChange,
  onSelectionChange,
  hold,
  matches,
  reveal,
  revealAfterReplace,
  revealApi,
  readOnly = false,
  sourceView = false,
  colophon = null,
  minimap = false,
}: MarkdownEditorProps) {
  const host = React.useRef<HTMLDivElement | null>(null)
  const view = React.useRef<EditorView | null>(null)
  const initialValue = React.useRef(value)
  /** Reconfigurable: locking/unlocking must not rebuild the document under the author. */
  const lock = React.useRef(new Compartment())
  /** Source/prose appearance: swapped in place, never a second editor instance. */
  const surface = React.useRef(new Compartment())
  /** The end note follows the settled state and must vanish in source view. */
  const colophonSlot = React.useRef(new Compartment())
  const colophonRef = React.useRef<EditorColophon | null>(colophon)
  colophonRef.current = colophon
  /** Where the scroller is, for the minimap's window; fed by the same scroll rAF. */
  const [scroll, setScroll] = React.useState<MinimapScroll>({ top: 0, height: 0, client: 0 })
  /**
   * 这些磅数只有地图用，而地图只在源码视图里挂着。
   *
   * 正文模式里每滚一下都 `setState` 是白花的：一次滚动事件一次重渲染，字一个没动。
   * 用 ref 读当前的 `minimap`，这样挂载时注册的滚动监听不必因为开关而重挂。
   */
  const minimapRef = React.useRef(minimap)
  minimapRef.current = minimap
  /** 内容只在地图出现时才喂：打字时正文每变一次就重建上千行小字，打字会拖尾。 */
  const [mapText, setMapText] = React.useState(value)
  /** 位置没变就不写 state：滚动事件比帧还密，同值 setState 也会重渲染一次。 */
  const pushScroll = (next: MinimapScroll): void => {
    setScroll((prev) =>
      prev.top === next.top && prev.height === next.height && prev.client === next.client ? prev : next,
    )
  }
  const handlers = React.useRef({ onChange, onCompositionChange, onSelectionChange })
  handlers.current = { onChange, onCompositionChange, onSelectionChange }

  const colophonFor = (source: boolean): Extension => {
    const note = colophonRef.current
    if (source || note === null) return []
    return colophonExtension({
      label: note.label,
      action: note.action,
      onAction: () => colophonRef.current?.onAction(),
    })
  }

  React.useEffect(() => {
    if (revealApi === undefined) return
    revealApi.current = {
      revealRange: (from: number, to: number): void => {
        const instance = view.current
        if (instance === null) return
        const length = instance.state.doc.length
        const start = Math.max(0, Math.min(from, length))
        const end = Math.max(start, Math.min(to, length))
        instance.dispatch({
          selection: { anchor: start, head: end },
          effects: EditorView.scrollIntoView(start, { y: 'center' }),
          scrollIntoView: false,
        })
        instance.focus()
      },
    }
    return () => {
      revealApi.current = null
    }
  }, [revealApi])

  React.useEffect(() => {
    const instance = view.current
    if (instance === null) return
    instance.dispatch({ effects: lock.current.reconfigure(lockExtension(readOnly)) })
  }, [readOnly])

  React.useEffect(() => {
    const instance = view.current
    if (instance === null) return
    instance.dispatch({ effects: surface.current.reconfigure(surfaceExtension(sourceView)) })
  }, [sourceView])

  React.useEffect(() => {
    const instance = view.current
    if (instance === null) return
    instance.dispatch({
      effects: colophonSlot.current.reconfigure(colophonFor(sourceView)),
    })
    // The callback identity is deliberately excluded: callers inline it, and the
    // ref above is what keeps the latest one. Label/action are the real content.
  }, [colophon?.label, colophon?.action, sourceView])

  React.useEffect(() => {
    const parent = host.current
    if (!parent) return
    const extensions = [
      lock.current.of(lockExtension(readOnly)),
      surface.current.of(surfaceExtension(sourceView)),
      colophonSlot.current.of(colophonFor(sourceView)),
      history(),
      drawSelection(),
      highlightActiveLine(),
      EditorView.lineWrapping,
      keymap.of([...defaultKeymap, ...historyKeymap]),
      markdown(),
      syntaxHighlighting(proseHighlight),
      holdField,
      matchField,
      theme,
    ]
    if (placeholderText) extensions.push(placeholder(placeholderText))
    const state = EditorState.create({
      doc: initialValue.current,
      extensions: [
        ...extensions,
        EditorView.updateListener.of((update) => {
          if (update.docChanged) handlers.current.onChange(update.state.doc.toString())
          if (update.selectionSet || update.docChanged) report()
        }),
      ],
    })
    const instance = new EditorView({ state, parent })
    view.current = instance

    /**
     * Re-report the selection with fresh coordinates.
     *
     * Called on every selection change and once per animation frame while the
     * text scrolls: the floating tools are absolutely positioned from these
     * numbers, so a scroll without a re-report would leave them pointing at the
     * old line.
     */
    function report(): void {
      const editorState = instance.state
      const range = editorState.selection.main
      const text = range.empty ? '' : editorState.sliceDoc(range.from, range.to)
      let rect: SelectionRect | null = null
      if (!range.empty) {
        const coords = instance.coordsAtPos(range.to) ?? instance.coordsAtPos(range.from)
        const box = host.current?.getBoundingClientRect()
        if (coords && box !== undefined) {
          // 选区后面的那个字符：和末尾在同一视觉行、又更靠右，就说明这行后面还有字。
          // 用「下一个字符」而不是「段落末尾」，是因为段落一旦软换行，末尾就跑到下一行去了，
          // 那会让「后面还有字」被误判成「没有」。
          const next = range.to < editorState.doc.length
            ? instance.coordsAtPos(range.to + 1)
            : null
          const tail = next !== null
            && Math.abs(next.top - coords.top) < 1.5
            && next.left > coords.left + 1
          rect = {
            top: Math.round(coords.top - box.top),
            bottom: Math.round(coords.bottom - box.top),
            left: Math.round(coords.left - box.left),
            right: Math.round(coords.right - box.left),
            tail,
          }
        }
      }
      // 选区范围也写进 DOM：冒烟测试没有 CodeMirror 的 view，只能从这里看。
      instance.dom.dataset.motaiSel = `${range.from}-${range.to}`
      handlers.current.onSelectionChange?.({ text, from: range.from, to: range.to, rect })
    }

    /** Feed the minimap its window — but only while there is a map to feed. */
    const measureScroll = (): void => {
      if (!minimapRef.current) return
      const element = instance.scrollDOM
      pushScroll({ top: element.scrollTop, height: element.scrollHeight, client: element.clientHeight })
    }

    let scrolling = 0
    const onScroll = (): void => {
      // 地图的窗口按事件立刻更新：它只是一次 setState，等下一帧反而会慢半拍。
      measureScroll()
      if (scrolling !== 0) return
      scrolling = window.requestAnimationFrame(() => {
        scrolling = 0
        report()
      })
    }
    measureScroll()
    instance.scrollDOM.addEventListener('scroll', onScroll, { passive: true })

    const composingStart = (): void => handlers.current.onCompositionChange?.(true)
    const composingEnd = (): void => handlers.current.onCompositionChange?.(false)
    instance.contentDOM.addEventListener('compositionstart', composingStart)
    instance.contentDOM.addEventListener('compositionend', composingEnd)
    return () => {
      instance.scrollDOM.removeEventListener('scroll', onScroll)
      if (scrolling !== 0) window.cancelAnimationFrame(scrolling)
      instance.contentDOM.removeEventListener('compositionstart', composingStart)
      instance.contentDOM.removeEventListener('compositionend', composingEnd)
      instance.destroy()
      view.current = null
    }
    // Mount once: later `value` changes are applied by the sync effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  React.useEffect(() => {
    const instance = view.current
    if (!instance) return
    instance.dispatch({ effects: holdSelection.of(hold ?? null) })
    // 保住的那一段自己会铺一层底色；原生选区高亮同时还在画，两层叠起来就是深浅两条边。
    // 有了 hold 就把原生那层关掉（样式见 theme.ts 的 `.motai-holding`），一种选区只有一层底色。
    instance.contentDOM.classList.toggle('motai-holding', hold !== null && hold !== undefined)
  }, [hold])

  React.useEffect(() => {
    const instance = view.current
    if (!instance) return
    instance.dispatch({ effects: matchSet.of(matches ?? []) })
  }, [matches])

  /**
   * Put the middle of the viewport at `ratio` down the document.
   *
   * Goes through `scrollIntoView` instead of `scrollTop`: CodeMirror keeps its own
   * idea of the scroll position, and a raw assignment can be undone by its next
   * measure pass (exactly what made the map feel like it ignored clicks).
   */
  const jumpTo = React.useCallback((ratio: number): void => {
    const instance = view.current
    if (instance === null) return
    const length = instance.state.doc.length
    const position = Math.max(0, Math.min(length, Math.round(ratio * length)))
    instance.dispatch({
      effects: EditorView.scrollIntoView(position, { y: 'center' }),
      scrollIntoView: false,
    })
    // 也直接给滚动位置：`scrollIntoView` 走的是编辑器的测量回合，点一下地图时
    // 不能等那一拍——两者落在同一处，谁后到都一样。
    const element = instance.scrollDOM
    element.scrollTop = ratio * element.scrollHeight - element.clientHeight / 2
    // 拖地图时窗口要跟着走；浏览器把滚动事件合并到下一帧，等它会让地图慢半拍。
    pushScroll({ top: element.scrollTop, height: element.scrollHeight, client: element.clientHeight })
  }, [])

  // 打开源码视图时补一次位置：之前正文模式下没有跟踪，地图一挂上就要有窗口框。
  React.useEffect(() => {
    const instance = view.current
    if (instance === null || !minimap) return
    const element = instance.scrollDOM
    setMapText(value)
    pushScroll({ top: element.scrollTop, height: element.scrollHeight, client: element.clientHeight })
    // 只在开关翻转时跑；正文变化由下面的防抖负责。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [minimap])

  /**
   * 地图上的字晚一拍再跟。
   *
   * 它只是纹理：把上千行小字每敲一个字重建一次，换不来任何信息，换来的只有打字拖尾。
   * 正文模式下干脆不记账。
   */
  React.useEffect(() => {
    if (!minimap) return
    const handle = window.setTimeout(() => {
      setMapText(value)
      // 字变多/变少会改 scrollHeight；顺手把窗口框的量也补上（滚动事件不一定来）。
      const instance = view.current
      if (instance === null) return
      const element = instance.scrollDOM
      pushScroll({ top: element.scrollTop, height: element.scrollHeight, client: element.clientHeight })
    }, 220)
    return () => window.clearTimeout(handle)
  }, [value, minimap])

  React.useEffect(() => {
    const instance = view.current
    if (!instance) return
    const current = instance.state.doc.toString()
    if (current === value) return
    const pending = revealAfterReplace?.current ?? null
    if (pending !== null) revealAfterReplace!.current = null
    const keepTop = instance.scrollDOM.scrollTop
    if (pending !== null) {
      // 替换的是刚改过的那一段：把新句子选中，并把它带回视野中间。
      const from = Math.max(0, Math.min(pending.from, value.length))
      const to = Math.max(from, Math.min(pending.to, value.length))
      instance.dispatch({
        changes: { from: 0, to: current.length, insert: value },
        selection: { anchor: from, head: to },
        effects: EditorView.scrollIntoView(from, { y: 'center' }),
        scrollIntoView: false,
      })
      instance.focus()
      return
    }
    const anchor = Math.min(instance.state.selection.main.from, value.length)
    instance.dispatch({
      changes: { from: 0, to: current.length, insert: value },
      selection: { anchor },
    })
    // A whole-buffer replacement can push the viewport to the top of the chapter;
    // the reader should stay where they were unless `reveal` says otherwise.
    instance.scrollDOM.scrollTop = keepTop
  }, [value])

  /**
   * Scroll a jump target into the middle — and, for an accepted rewrite, select it.
   *
   * Declared after the value sync so the reveal lands on the *new* document: the
   * rewrite's offsets only exist once the replaced buffer has been dispatched.
   * A search jump parks the caret at the end instead; a selection there would open
   * the floating tools over the very line the author just searched for.
   */
  React.useEffect(() => {
    const instance = view.current
    if (!instance || reveal === undefined || reveal === null) return
    const length = instance.state.doc.length
    const from = Math.max(0, Math.min(reveal.from, length))
    const to = Math.max(from, Math.min(reveal.to, length))
    instance.dispatch({
      selection: { anchor: to },
      effects: EditorView.scrollIntoView(from, { y: 'center' }),
      scrollIntoView: false,
    })
    instance.focus()
  }, [reveal])

  return (
    <div style={minimap ? mapRow : container}>
      <div ref={host} style={mapHost} />
      {minimap ? <Minimap text={mapText} scroll={scroll} onJump={jumpTo} /> : null}
    </div>
  )
}
