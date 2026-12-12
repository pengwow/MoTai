/**
 * The panel's own tooltip, for icon-only buttons.
 *
 * `title` is a browser feature: roughly a second of hovering before it appears, no
 * styling, and it sits on the OS layer. Those buttons have no text of their own, so
 * the one thing they need — "what does this do" — is the thing `title` is worst at.
 * This draws the same answer immediately: a label, plus an optional second line for
 * the part a label cannot say (a shortcut, or what clicking changes).
 *
 * Fixed, so a scrolled chapter tree or a 234px rail still gets a card that is not
 * clipped; `pointer-events: none`, so it never steals the `mouseleave` that hides it.
 */
import * as React from 'react'
import { uiFont } from './styles'

export interface TipText {
  /** What the button does, in the button's own words (matches its `aria-label`). */
  label: string
  /** One short line: a shortcut, or what clicking changes. */
  hint?: string
}

export interface TipHandlers {
  onMouseEnter: React.MouseEventHandler<HTMLElement>
  onMouseLeave: React.MouseEventHandler<HTMLElement>
  onFocus: React.FocusEventHandler<HTMLElement>
  onBlur: React.FocusEventHandler<HTMLElement>
  onPointerDown: React.PointerEventHandler<HTMLElement>
}

/** Where the button is. The card's own size is only known after it lays out. */
interface TipAnchor extends TipText {
  center: number
  top: number
  bottom: number
}

interface TipPosition {
  left: number
  top: number
  above: boolean
}

const TIP_MAX_W = 240

/**
 * One card for a whole row of buttons.
 *
 * The hook is called once per view; `tip(text)` is spread onto each button, so a
 * single `node` covers all of them and the handlers still carry their own label.
 */
export function useHoverTip(): { tip: (text: TipText) => TipHandlers; node: React.ReactNode } {
  const [anchor, setAnchor] = React.useState<TipAnchor | null>(null)
  const [position, setPosition] = React.useState<TipPosition | null>(null)
  const box = React.useRef<HTMLDivElement | null>(null)

  // A card that stays put while the page moves underneath it points at nothing.
  React.useEffect(() => {
    if (anchor === null) return
    const hide = (): void => setAnchor(null)
    const key = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') hide()
    }
    window.addEventListener('scroll', hide, true)
    window.addEventListener('resize', hide)
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('scroll', hide, true)
      window.removeEventListener('resize', hide)
      window.removeEventListener('keydown', key)
    }
  }, [anchor])

  /**
   * Centre the card under its button, but only once the card knows its own width and
   * height — a fixed guess made short labels sit visibly left of the icon. Runs before
   * paint, so the guessed position is never the one on screen.
   */
  React.useLayoutEffect(() => {
    const element = box.current
    if (anchor === null || element === null) return
    const width = Math.min(element.offsetWidth, Math.max(0, window.innerWidth - 16))
    const height = element.offsetHeight
    const left = Math.max(8, Math.min(anchor.center - width / 2, window.innerWidth - width - 8))
    // Below the button, growing upwards when there is no room underneath. Above is
    // `top` plus `translateY(-100%)`, which needs no second measurement.
    const above = window.innerHeight - anchor.bottom < height + 16
    setPosition({ left, top: above ? anchor.top - 6 : anchor.bottom + 6, above })
  }, [anchor])

  const place = (element: HTMLElement, text: TipText): void => {
    const rect = element.getBoundingClientRect()
    setPosition(null)
    setAnchor({
      ...text,
      center: rect.left + rect.width / 2,
      top: rect.top,
      bottom: rect.bottom,
    })
  }

  const tip = (text: TipText): TipHandlers => ({
    onMouseEnter: (event) => place(event.currentTarget, text),
    onMouseLeave: () => setAnchor(null),
    onFocus: (event) => place(event.currentTarget, text),
    onBlur: () => setAnchor(null),
    // Pressing means the button is understood; drop the card before the view changes.
    onPointerDown: () => setAnchor(null),
  })

  const node =
    anchor === null ? null : (
      <div
        ref={box}
        className="motai-tip"
        role="tooltip"
        style={{
          ...tipBox,
          left: position?.left ?? 0,
          top: position?.top ?? 0,
          visibility: position === null ? 'hidden' : 'visible',
          ...(position?.above === true ? { transform: 'translateY(-100%)' } : {}),
        }}
      >
        <span style={tipLabel}>{anchor.label}</span>
        {anchor.hint === undefined ? null : <span style={tipHint}>{anchor.hint}</span>}
      </div>
    )

  return { tip, node }
}

/**
 * The card's box. No fade-in on purpose — the complaint was the wait, and a 120ms
 * animation would reintroduce it.
 */
export const tipBox: React.CSSProperties = {
  position: 'fixed',
  zIndex: 60,
  maxWidth: TIP_MAX_W,
  padding: '6px 9px',
  borderRadius: 8,
  border: '1px solid var(--mt-line-2)',
  background: 'var(--mt-surface)',
  boxShadow: 'var(--mt-shadow-lift)',
  pointerEvents: 'none',
}

const tipLabel: React.CSSProperties = {
  display: 'block',
  color: 'var(--mt-text)',
  fontSize: uiFont(11.5),
  fontWeight: 500,
  lineHeight: 1.5,
  whiteSpace: 'nowrap',
}

const tipHint: React.CSSProperties = {
  display: 'block',
  color: 'var(--mt-text-3)',
  fontSize: uiFont(11),
  lineHeight: 1.55,
  // 说明可以换行：`nowrap` 会让长句顶出 `maxWidth`，在窄窗口里直接溢出到屏外。
  whiteSpace: 'normal',
  overflowWrap: 'anywhere',
}
