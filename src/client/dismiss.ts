/**
 * Popover dismissal.
 *
 * Every menu in this plugin was only closable with Escape: the book card's `⋯`
 * menu, the export menu and the chapter/volume menus all had no click-away, so a
 * mis-click left them stuck open. This hook gives them the behaviour people expect
 * — the next mousedown anywhere outside the popover (or its trigger) closes it.
 *
 * The trigger must be part of `selector` so that clicking it toggles closed
 * instead of closing and immediately re-opening.
 */
import * as React from 'react'

export function useDismissOnOutside(open: boolean, close: () => void, selector: string): void {
  const closeRef = React.useRef(close)
  closeRef.current = close

  React.useEffect(() => {
    if (!open) return
    const onPointerDown = (event: MouseEvent): void => {
      const target = event.target
      if (target instanceof Element && target.closest(selector)) return
      closeRef.current()
    }
    // Capture phase: a nested control that stops propagation must not trap the menu open.
    document.addEventListener('mousedown', onPointerDown, true)
    return () => document.removeEventListener('mousedown', onPointerDown, true)
  }, [open, selector])
}
