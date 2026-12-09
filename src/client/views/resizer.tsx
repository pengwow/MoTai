/**
 * The divider between two panes, draggable with a mouse, a pen, a touch or the
 * keyboard.
 *
 * It is a real control, not a decorative line: `role="separator"` with
 * `aria-valuenow`, focusable, and the arrow keys move the same boundary the pointer
 * does. The drag itself lives on `window` rather than on the handle, so a fast drag
 * that leaves the 7px strip does not freeze, and so a test can drive it with plain
 * `PointerEvent`s.
 *
 * Widths are clamped by the caller (see `panes.ts`); this component only converts
 * pointer motion into a width and reports it.
 */
import * as React from 'react'
import { NUDGE, NUDGE_LARGE } from '../panes'

export interface PaneResizerProps {
  /** The pane this divider belongs to: a left pane grows when dragged right. */
  side: 'left' | 'right'
  /** Current width, so a drag is relative to where it started. */
  width: number
  min: number
  max: number
  /** Accessible name, e.g. 「章节目录宽度」. */
  label: string
  /** Every intermediate width while dragging. */
  onChange: (width: number) => void
  /** The final width, on pointer up or a completed key press — this one is persisted. */
  onCommit: (width: number) => void
  /** Double-click: back to the pane's default width. */
  onReset: () => void
}

const clamp = (value: number, min: number, max: number): number =>
  Math.round(Math.min(max, Math.max(min, value)))

export function PaneResizer({
  side,
  width,
  min,
  max,
  label,
  onChange,
  onCommit,
  onReset,
}: PaneResizerProps) {
  const [dragging, setDragging] = React.useState(false)
  /** Handler and bounds of the current render, read by the window listeners. */
  const live = React.useRef({ side, width, min, max, onChange, onCommit })
  live.current = { side, width, min, max, onChange, onCommit }
  const origin = React.useRef({ x: 0, width: 0 })
  const latest = React.useRef(width)

  React.useEffect(() => {
    if (!dragging) return
    const move = (event: PointerEvent): void => {
      const now = live.current
      const travelled = event.clientX - origin.current.x
      // Dragging a left pane's divider right widens it; a right pane's widens left.
      const delta = now.side === 'left' ? travelled : -travelled
      const next = clamp(origin.current.width + delta, now.min, now.max)
      latest.current = next
      now.onChange(next)
    }
    const finish = (): void => {
      setDragging(false)
      live.current.onCommit(latest.current)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', finish)
    window.addEventListener('pointercancel', finish)
    // A drag over text would otherwise select it: the pointer is the control now.
    const body = document.body
    const cursor = body.style.cursor
    const select = body.style.userSelect
    body.style.cursor = 'col-resize'
    body.style.userSelect = 'none'
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', finish)
      window.removeEventListener('pointercancel', finish)
      body.style.cursor = cursor
      body.style.userSelect = select
    }
  }, [dragging])

  const start = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0) return
    event.preventDefault()
    origin.current = { x: event.clientX, width }
    latest.current = width
    setDragging(true)
    event.currentTarget.focus()
  }

  const key = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    const step = event.shiftKey ? NUDGE_LARGE : NUDGE
    // Arrow keys mean "move the boundary", not "grow": for a right-hand pane that
    // is the opposite direction, which is why `side` decides the sign.
    const towardLeft = event.key === 'ArrowLeft'
    const towardRight = event.key === 'ArrowRight'
    let next: number | null = null
    if (towardLeft || towardRight) {
      const sign = (towardRight ? 1 : -1) * (side === 'left' ? 1 : -1)
      next = clamp(width + sign * step, min, max)
    } else if (event.key === 'Home') {
      next = min
    } else if (event.key === 'End') {
      next = max
    }
    if (next === null) return
    event.preventDefault()
    onChange(next)
    onCommit(next)
  }

  const style: React.CSSProperties = {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 7,
    cursor: 'col-resize',
    zIndex: 6,
    touchAction: 'none',
    ...(side === 'left' ? { right: -3 } : { left: -3 }),
  }

  return (
    <div
      className="motai-resizer"
      style={style}
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={width}
      data-dragging={dragging ? 'true' : 'false'}
      tabIndex={0}
      onPointerDown={start}
      onDoubleClick={onReset}
      onKeyDown={key}
    />
  )
}
