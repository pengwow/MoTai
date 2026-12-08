/**
 * One inline prompt dialog.
 *
 * `window.prompt` does not exist in the Electron renderer, so every "ask for a
 * string" action used to silently do nothing there (rename a chapter, move it to a
 * volume, create a volume, rename a book). This is the replacement: a small, focus-
 * trapped dialog with Enter to confirm and Escape to cancel.
 */
import * as React from 'react'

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

const overlay: React.CSSProperties = {
  position: 'fixed',
  inset: 0,
  zIndex: 50,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: 24,
  background: 'rgba(0,0,0,0.32)',
}
const card: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 10,
  width: 'min(360px, 100%)',
  padding: 18,
  borderRadius: 14,
  border: '1px solid var(--dsw-alias-border-l2)',
  background: 'var(--dsw-alias-bg-layer-1)',
  boxShadow: '0 24px 60px rgba(0,0,0,0.28)',
}
const title: React.CSSProperties = { margin: 0, fontSize: 14.5, fontWeight: 600 }
const label: React.CSSProperties = {
  fontSize: 11.5,
  color: 'var(--dsw-alias-label-tertiary)',
  lineHeight: 1.6,
}
const input: React.CSSProperties = {
  height: 32,
  padding: '0 10px',
  fontSize: 13,
  borderRadius: 9,
  border: '1px solid var(--dsw-alias-border-l2)',
  background: 'var(--dsw-alias-bg-base)',
  color: 'var(--dsw-alias-label-primary)',
  font: 'inherit',
}
const row: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 8 }
const button: React.CSSProperties = {
  height: 28,
  padding: '0 11px',
  fontSize: 12.5,
  borderRadius: 8,
  border: '1px solid var(--dsw-alias-border-l2)',
  background: 'transparent',
  color: 'var(--dsw-alias-label-primary)',
  font: 'inherit',
  cursor: 'pointer',
}
const primary: React.CSSProperties = {
  ...button,
  background: 'var(--dsw-alias-button-primary-fill)',
  color: 'var(--dsw-alias-label-on-color)',
  borderColor: 'transparent',
}

export function PromptDialog({
  title: heading,
  label: hint,
  initial = '',
  placeholder,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
}: PromptDialogProps) {
  const [value, setValue] = React.useState(initial)
  const inputRef = React.useRef<HTMLInputElement | null>(null)

  React.useEffect(() => {
    const field = inputRef.current
    if (!field) return
    field.focus()
    field.select()
  }, [])

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onCancel()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onCancel])

  const submit = (): void => {
    const next = value.trim()
    if (next.length === 0) return
    onConfirm(next)
  }

  return (
    <div
      style={overlay}
      onClick={(event) => {
        if (event.target === event.currentTarget) onCancel()
      }}
    >
      <div
        style={card}
        role="dialog"
        aria-modal="true"
        aria-label={heading}
        onKeyDown={(event) => {
          if (event.key === 'Tab') {
            // Two focusable children: cycle between them instead of leaving the dialog.
            event.preventDefault()
            const focusable = event.currentTarget.querySelectorAll<HTMLElement>(
              'input, button',
            )
            if (focusable.length === 0) return
            const list = [...focusable]
            const index = list.indexOf(document.activeElement as HTMLElement)
            const next = list[(index + (event.shiftKey ? list.length - 1 : 1)) % list.length]
            next?.focus()
          }
        }}
      >
        <h2 style={title}>{heading}</h2>
        {hint ? <span style={label}>{hint}</span> : null}
        <input
          ref={inputRef}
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
        <div style={row}>
          <span style={{ flex: '1 1 auto' }} />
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
