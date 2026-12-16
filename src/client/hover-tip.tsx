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
 * Every tooltip (including calendar-day cells) renders through the same `TipCard`.
 */
import * as React from 'react'
import type { Translate } from './ctx'
import { uiFont } from './styles'

export interface TipText {
  /** What the button does, in the button's own words (matches its `aria-label`). */
  label: string
  /** One short line: a shortcut, or what clicking changes. */
  hint?: string
  /** Long text reveals (full title / path / summary) wrap inside the card instead of nowrap. */
  multiline?: boolean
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
  //
  // `click` is in here for the buttons whose click *removes the button* (右栏的「展开」):
  // pointerdown hides the card, then the browser moves focus onto the button, and a
  // plain focus handler put the card right back — with the button gone a moment later,
  // nothing could ever fire the mouseleave. The card sat there until a scroll or Esc.
  React.useEffect(() => {
    if (anchor === null) return
    const hide = (): void => setAnchor(null)
    const key = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') hide()
    }
    window.addEventListener('scroll', hide, true)
    window.addEventListener('resize', hide)
    window.addEventListener('keydown', key)
    window.addEventListener('click', hide, true)
    return () => {
      window.removeEventListener('scroll', hide, true)
      window.removeEventListener('resize', hide)
      window.removeEventListener('keydown', key)
      window.removeEventListener('click', hide, true)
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
    onFocus: (event) => {
      // 鼠标按下会把焦点挪到这个按钮上；那是「已经知道它是什么了」，不该再弹一次说明。
      // 只有键盘来的焦点（:focus-visible）才配一张卡片。
      if (!event.currentTarget.matches(':focus-visible')) return
      place(event.currentTarget, text)
    },
    onBlur: () => setAnchor(null),
    // Pressing means the button is understood; drop the card before the view changes.
    onPointerDown: () => setAnchor(null),
  })

  const node =
    anchor === null ? null : (
      <TipCard
        boxRef={box}
        left={position?.left ?? 0}
        top={position?.top ?? 0}
        visible={position !== null}
        above={position?.above === true}
        label={anchor.label}
        hint={anchor.hint}
        multiline={anchor.multiline === true}
      />
    )

  return { tip, node }
}

interface TipCardProps {
  boxRef: React.RefObject<HTMLDivElement | null>
  left: number
  top: number
  visible: boolean
  above?: boolean
  label: string
  hint?: string | undefined
  multiline?: boolean
}

/**
 * The one visual card behind every hover tooltip.
 *
 * Buttons, long text reveals and the calendar-day cards (writing activity, streak
 * dots, weekly bars) all render this component, so surface, border, type scale and
 * spacing cannot drift apart between them.
 */
function TipCard({
  boxRef,
  left,
  top,
  visible,
  above,
  label,
  hint,
  multiline,
}: TipCardProps): React.ReactElement {
  return (
    <div
      ref={boxRef}
      className="motai-tip"
      role="tooltip"
      style={{
        ...tipBox,
        left,
        top,
        visibility: visible ? 'visible' : 'hidden',
        ...(above === true ? { transform: 'translateY(-100%)' } : {}),
      }}
    >
      <span
        className="motai-tip-label"
        style={multiline === true ? tipLabelMultiline : tipLabel}
      >
        {label}
      </span>
      {hint === undefined ? null : (
        <span className="motai-tip-hint" style={tipHint}>
          {hint}
        </span>
      )}
    </div>
  )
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

const tipLabelMultiline: React.CSSProperties = {
  ...tipLabel,
  whiteSpace: 'normal',
  overflowWrap: 'anywhere',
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
/** 2026 年 12 月 16 日 / Dec 16, 2026 — the bold first line of a day card. */
function dayDateLabel(iso: string, locale: 'zh' | 'en'): string {
  const date = new Date(`${iso}T00:00:00`)
  if (Number.isNaN(date.getTime())) return iso
  return locale === 'en'
    ? date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })
    : `${date.getFullYear()} 年 ${date.getMonth() + 1} 月 ${date.getDate()} 日`
}

/** 周五 / Fri — the weekday shown in the day card. */
function dayWeekdayLabel(iso: string, locale: 'zh' | 'en'): string {
  const date = new Date(`${iso}T00:00:00`)
  if (Number.isNaN(date.getTime())) return ''
  if (locale === 'en') return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][date.getDay()] ?? ''
  return `周${['日', '一', '二', '三', '四', '五', '六'][date.getDay()] ?? ''}`
}

interface DayHover {
  iso: string
  words: number
  /** False for days before the ledger starts: they have no record, not a zero. */
  known: boolean
  center: number
  top: number
  bottom: number
}

/**
 * The calendar-day card shared by the year heat map, the seven streak dots and the
 * seven word bars.
 *
 * It draws the same `TipCard` as every other tooltip: a date label, then
 * `weekday · words` (or 没写 / 还没有记录) as the hint. One hook owns its
 * measurement and listeners; callers only spread `handlers` on the container whose
 * descendants carry `data-day` / `data-words` / `data-known`, and render `node` once.
 */
export function useDayHoverTip(
  t: Translate,
  locale: 'zh' | 'en',
): { handlers: React.DOMAttributes<HTMLElement>; node: React.ReactNode } {
  const [hover, setHover] = React.useState<DayHover | null>(null)
  const [pos, setPos] = React.useState<{ left: number; top: number } | null>(null)
  const box = React.useRef<HTMLDivElement | null>(null)

  React.useLayoutEffect(() => {
    const element = box.current
    if (hover === null || element === null) return
    const width = element.offsetWidth
    const height = element.offsetHeight
    const left = Math.max(8, Math.min(hover.center - width / 2, window.innerWidth - width - 8))
    const above = hover.top - height - 8 >= 8
    const top = above
      ? hover.top - height - 8
      : Math.min(hover.bottom + 8, Math.max(8, window.innerHeight - height - 8))
    setPos({ left: Math.round(left), top: Math.round(top) })
  }, [hover])

  // A card that stays put while the page moves underneath points at nothing.
  React.useEffect(() => {
    if (hover === null) return
    const hide = (): void => setHover(null)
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
  }, [hover])

  const handlers: React.DOMAttributes<HTMLElement> = {
    onMouseOver: (event) => {
      const target = (event.target as HTMLElement).closest<HTMLElement>('[data-day]')
      const iso = target?.dataset.day
      if (target == null || iso === undefined) return
      const rect = target.getBoundingClientRect()
      setPos(null)
      setHover({
        iso,
        words: Number(target.dataset.words ?? '0') || 0,
        known: target.dataset.known === '1',
        center: rect.left + rect.width / 2,
        top: rect.top,
        bottom: rect.bottom,
      })
    },
    onMouseOut: (event) => {
      const from = (event.target as HTMLElement).closest('[data-day]')
      if (from === null) return
      // Moving between days must not flash the card away: the next mouseover on the
      // same container replaces it in place.
      const to =
        event.relatedTarget instanceof HTMLElement
          ? event.relatedTarget.closest('[data-day]')
          : null
      if (to !== null) return
      setHover(null)
    },
    onMouseLeave: () => setHover(null),
  }

  const hint =
    hover === null
      ? ''
      : `${dayWeekdayLabel(hover.iso, locale)} · ${
          hover.words > 0
            ? `${Math.round(hover.words).toLocaleString('en-US')} ${t('wordsUnit')}`
            : hover.known
              ? t('shelfActNone')
              : t('shelfActNoRecord')
        }`
  const node =
    hover === null ? null : (
      <TipCard
        boxRef={box}
        left={pos?.left ?? 0}
        top={pos?.top ?? 0}
        visible={pos !== null}
        label={dayDateLabel(hover.iso, locale)}
        hint={hint}
      />
    )

  return { handlers, node }
}
