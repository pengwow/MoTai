/**
 * Markdown editor surface (CodeMirror 6).
 *
 * Mounted once per chapter view; external content changes (chapter switch,
 * conflict reload) replace the document, while user input flows back through
 * `onChange`. Composition events are surfaced so autosave can stay quiet during
 * Chinese IME input.
 */
import * as React from 'react'
import { EditorState } from '@codemirror/state'
import {
  EditorView,
  drawSelection,
  highlightActiveLine,
  keymap,
  placeholder,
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
    fontFamily: 'var(--mt-serif)',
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
    fontSize: '12px',
  },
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
})

const container: React.CSSProperties = { height: '100%', minHeight: 0 }

/** One reported selection, as text plus character offsets in the document. */
export interface EditorSelection {
  text: string
  from: number
  to: number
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
}

export function MarkdownEditor({
  value,
  placeholderText,
  onChange,
  onCompositionChange,
  onSelectionChange,
}: MarkdownEditorProps) {
  const host = React.useRef<HTMLDivElement | null>(null)
  const view = React.useRef<EditorView | null>(null)
  const initialValue = React.useRef(value)
  const handlers = React.useRef({ onChange, onCompositionChange, onSelectionChange })
  handlers.current = { onChange, onCompositionChange, onSelectionChange }

  React.useEffect(() => {
    const parent = host.current
    if (!parent) return
    const extensions = [
      history(),
      drawSelection(),
      highlightActiveLine(),
      EditorView.lineWrapping,
      keymap.of([...defaultKeymap, ...historyKeymap]),
      markdown(),
      syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
      theme,
    ]
    if (placeholderText) extensions.push(placeholder(placeholderText))
    const state = EditorState.create({
      doc: initialValue.current,
      extensions: [
        ...extensions,
        EditorView.updateListener.of((update) => {
          if (update.docChanged) handlers.current.onChange(update.state.doc.toString())
          if (update.selectionSet || update.docChanged) {
            const range = update.state.selection.main
            handlers.current.onSelectionChange?.({
              text: range.empty ? '' : update.state.sliceDoc(range.from, range.to),
              from: range.from,
              to: range.to,
            })
          }
        }),
      ],
    })
    const instance = new EditorView({ state, parent })
    view.current = instance
    const composingStart = (): void => handlers.current.onCompositionChange?.(true)
    const composingEnd = (): void => handlers.current.onCompositionChange?.(false)
    instance.contentDOM.addEventListener('compositionstart', composingStart)
    instance.contentDOM.addEventListener('compositionend', composingEnd)
    return () => {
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
    const current = instance.state.doc.toString()
    if (current === value) return
    const anchor = Math.min(instance.state.selection.main.from, value.length)
    instance.dispatch({
      changes: { from: 0, to: current.length, insert: value },
      selection: { anchor },
    })
  }, [value])

  return <div ref={host} style={container} />
}
