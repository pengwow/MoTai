/**
 * Focus management for the overlays this bundle opens by hand (drawers, dialogs).
 *
 * The panel is a single React root inside the DSH console, so nothing brings a focus
 * trap for free: without this, Tab walks into the shelf behind a dialog and Escape
 * does not close a drawer. The hook moves focus in, cycles Tab inside the container,
 * closes on Escape, and restores the previous focus on unmount.
 */
import * as React from 'react'

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

export function useFocusTrap<T extends HTMLElement>(
  active: boolean,
  onEscape?: () => void,
): React.RefObject<T | null> {
  const ref = React.useRef<T | null>(null)
  const escapeRef = React.useRef(onEscape)
  escapeRef.current = onEscape

  React.useEffect(() => {
    if (!active) return
    const node = ref.current
    if (!node) return
    const previous = document.activeElement as HTMLElement | null

    const focusables = (): HTMLElement[] =>
      [...node.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
        (element) => element.offsetParent !== null || element === document.activeElement,
      )

    // A dialog knows which field the writer wants: let it say so, otherwise the
    // first focusable wins (which in a cover-first layout is the upload button).
    const preferred = node.querySelector<HTMLElement>('[data-autofocus]')
    const first = preferred ?? focusables()[0] ?? node
    if (first === node) node.focus()
    else first.focus()

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        escapeRef.current?.()
        return
      }
      if (event.key !== 'Tab') return
      const list = focusables()
      if (list.length === 0) {
        event.preventDefault()
        return
      }
      const index = list.indexOf(document.activeElement as HTMLElement)
      const step = event.shiftKey ? list.length - 1 : 1
      event.preventDefault()
      const next = list[(index + step + list.length) % list.length] ?? list[0]
      next?.focus()
    }

    document.addEventListener('keydown', onKeyDown, true)
    return () => {
      document.removeEventListener('keydown', onKeyDown, true)
      previous?.focus?.()
    }
  }, [active])

  return ref
}
