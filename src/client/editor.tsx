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
  lineNumbers,
  placeholder,
} from '@codemirror/view'
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'
import { markdown } from '@codemirror/lang-markdown'
import { defaultHighlightStyle, syntaxHighlighting } from '@codemirror/language'

const theme = EditorView.theme({
  '&': {
    height: '100%',
    fontSize: '15px',
    color: 'var(--dsw-alias-label-primary)',
    backgroundColor: 'transparent',
  },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': {
    overflow: 'auto',
    fontFamily: 'ui-serif, "Songti SC", "Noto Serif CJK SC", Georgia, serif',
    lineHeight: '1.95',
  },
  '.cm-content': {
    padding: '28px 8px 45vh',
    maxWidth: '46rem',
    margin: '0 auto',
    caretColor: 'var(--dsw-alias-brand-primary)',
  },
  '.cm-gutters': {
    backgroundColor: 'transparent',
    border: 'none',
    color: 'var(--dsw-alias-label-tertiary)',
    fontSize: '12px',
  },
  '.cm-activeLine': { backgroundColor: 'transparent' },
  '.cm-activeLineGutter': {
    backgroundColor: 'transparent',
    color: 'var(--dsw-alias-label-secondary)',
  },
  '.cm-cursor': { borderLeftColor: 'var(--dsw-alias-brand-primary)' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': {
    backgroundColor: 'var(--dsw-alias-bg-layer-3)',
  },
  '.cm-placeholder': { color: 'var(--dsw-alias-label-tertiary)' },
})

const container: React.CSSProperties = { height: '100%', minHeight: 0 }

export interface MarkdownEditorProps {
  value: string
  placeholderText?: string
  onChange: (value: string) => void
  onCompositionChange?: (composing: boolean) => void
  /** Current selection text; empty string when the caret has no range. */
  onSelectionChange?: (selection: string) => void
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
      lineNumbers(),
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
            handlers.current.onSelectionChange?.(
              range.empty ? '' : update.state.sliceDoc(range.from, range.to),
            )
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
