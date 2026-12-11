/**
 * One inline prompt dialog.
 *
 * `window.prompt` does not exist in the Electron renderer, so every "ask for a
 * string" action used to silently do nothing there (rename a chapter, move it to a
 * volume, create a volume, rename a book). This is the replacement: a small dialog
 * with Enter to confirm, Escape to cancel, and a real focus trap.
 */
import * as React from 'react'
import { useFocusTrap } from './focus'
import {
  button,
  column,
  dialogCard,
  dialogOverlay,
  dialogTitle,
  hint,
  input,
  primary,
  row,
  spacer,
} from './styles'

export interface PromptDialogProps {
  title: string
  label?: string
  initial?: string
  placeholder?: string
  confirmLabel: string
  cancelLabel: string
  onConfirm: (value: string) => void
  onCancel: () => void
}

const narrowCard: React.CSSProperties = {
  ...dialogCard,
  width: 'min(360px, 100%)',
  gap: 10,
  padding: 18,
}

export function PromptDialog({
  title: heading,
  label: hintText,
  initial = '',
  placeholder,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
}: PromptDialogProps) {
  const [value, setValue] = React.useState(initial)
  const trapped = useFocusTrap<HTMLDivElement>(true, onCancel)

  const submit = (): void => {
    const next = value.trim()
    if (next.length === 0) return
    onConfirm(next)
  }

  return (
    <div
      style={dialogOverlay}
      onClick={(event) => {
        if (event.target === event.currentTarget) onCancel()
      }}
    >
      <div ref={trapped} style={narrowCard} role="dialog" aria-modal="true" aria-label={heading}>
        <h2 style={dialogTitle}>{heading}</h2>
        {hintText ? <span style={hint}>{hintText}</span> : null}
        <div style={column}>
          <input
            style={input}
            value={value}
            placeholder={placeholder}
            onChange={(event) => setValue(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                submit()
              }
            }}
          />
        </div>
        <div style={row}>
          <span style={spacer} />
          <button style={button} onClick={onCancel}>
            {cancelLabel}
          </button>
          <button style={primary} disabled={value.trim().length === 0} onClick={submit}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}

/** A yes/no dialog: no input, one decision. */
export interface ConfirmDialogProps {
  title: string
  body?: string
  confirmLabel: string
  cancelLabel: string
  onConfirm: () => void
  onCancel: () => void
}

export function ConfirmDialog({
  title: heading,
  body,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const trapped = useFocusTrap<HTMLDivElement>(true, onCancel)
  return (
    <div
      style={dialogOverlay}
      onClick={(event) => {
        if (event.target === event.currentTarget) onCancel()
      }}
    >
      <div ref={trapped} style={narrowCard} role="dialog" aria-modal="true" aria-label={heading}>
        <h2 style={dialogTitle}>{heading}</h2>
        {body === undefined ? null : (
          <p style={{ margin: 0, color: 'var(--mt-text-2)', fontSize: 'inherit', lineHeight: 1.7 }}>
            {body}
          </p>
        )}
        <div style={row}>
          <span style={spacer} />
          <button style={button} onClick={onCancel}>
            {cancelLabel}
          </button>
          <button style={primary} onClick={onConfirm}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
