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
import { Compartment, EditorState, StateEffect, StateField, type Extension } from '@codemirror/state'
import {
  Decoration,
  EditorView,
  drawSelection,
  highlightActiveLine,
  keymap,
  lineNumbers,
  placeholder,
  type DecorationSet,
} from '@codemirror/view'
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'
import { markdown } from '@codemirror/lang-markdown'
import { defaultHighlightStyle, syntaxHighlighting } from '@codemirror/language'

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
    padding: '52px 8px 45vh',
    maxWidth: 'var(--mt-measure)',
    margin: '0 auto',
    caretColor: 'var(--mt-accent)',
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
  '&.motai-source .cm-content': { maxWidth: 'none', padding: '18px 8px 45vh' },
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
  return source ? [lineNumbers(), EditorView.editorAttributes.of({ class: 'motai-source' })] : []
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
  minimap = false,
}: MarkdownEditorProps) {
  const host = React.useRef<HTMLDivElement | null>(null)
  const view = React.useRef<EditorView | null>(null)
  const initialValue = React.useRef(value)
  /** Reconfigurable: locking/unlocking must not rebuild the document under the author. */
  const lock = React.useRef(new Compartment())
  /** Source/prose appearance: swapped in place, never a second editor instance. */
  const surface = React.useRef(new Compartment())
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
    const parent = host.current
    if (!parent) return
    const extensions = [
      lock.current.of(lockExtension(readOnly)),
      surface.current.of(surfaceExtension(sourceView)),
      history(),
      drawSelection(),
      highlightActiveLine(),
      EditorView.lineWrapping,
      keymap.of([...defaultKeymap, ...historyKeymap]),
      markdown(),
      syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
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
