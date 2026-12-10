/**
 * Shared visual primitives for the Client half.
 *
 * Six views each used to carry their own copy of "button", "input" and "hint", with
 * drifting heights and font sizes (28 vs 30px, 12 vs 12.5). One source keeps the
 * panel looking like one product; anything view-specific (grids, panes, the
 * composer) stays next to the view that owns it.
 *
 * Colours and faces resolve to the `--mt-*` tokens in `theme.ts`, never to the
 * host's `--dsw-alias-*`: the panel is its own surface (warm paper / warm ink) and
 * follows the host only through the dark-mode attribute.
 */
import type * as React from 'react'

export const spacer: React.CSSProperties = { flex: '1 1 auto' }

/**
 * Interface type scale, relative to the panel root's `--mt-ui-size`.
 *
 * Not `em`: components nest controls inside other sized elements, so an em would
 * multiply twice (a 12px hint inside a 12.5px button became ~10.3px). A `calc()`
 * against the root size gives every caller the same physical size.
 */
export function uiFont(px: number): string {
  return `calc(var(--mt-ui-size, 14px) * ${(px / 14).toFixed(4)})`
}

/** Same expression for a CSS template string (`font-size: ${uiFontCss(12)}`). */
export function uiFontCss(px: number): string {
  return uiFont(px)
}

/**
 * A control row. `flexWrap` matters: in the 300px rail these rows hold a button
 * plus a sentence, and without wrapping the sentence crushed the button label.
 */
export const row: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  flexWrap: 'wrap',
}

export const column: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 8 }

/**
 * `whiteSpace: nowrap` + `flex: 0 0 auto` are load-bearing: without them a tight
 * toolbar squeezes the button and the label wraps out of the 28px box ("预览"
 * stacked over two lines, spilling past the border).
 */
export const button: React.CSSProperties = {
  height: 28,
  padding: '0 11px',
  fontSize: uiFont(12.5),
  borderRadius: 8,
  border: '1px solid var(--mt-line-2)',
  background: 'var(--mt-surface)',
  color: 'var(--mt-text-2)',
  font: 'inherit',
  whiteSpace: 'nowrap',
  flex: '0 0 auto',
  cursor: 'pointer',
}

export const primary: React.CSSProperties = {
  ...button,
  background: 'var(--mt-accent)',
  color: 'var(--mt-on-accent)',
  borderColor: 'transparent',
}

export const linkButton: React.CSSProperties = {
  ...button,
  border: 'none',
  background: 'transparent',
  padding: '2px 4px',
  height: 'auto',
  color: 'var(--mt-text-2)',
}

/** One row inside a popover menu: flat, full width, left aligned. */
export const menuItem: React.CSSProperties = {
  ...button,
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  width: '100%',
  height: 30,
  padding: '0 9px',
  borderRadius: 6,
  border: 'none',
  background: 'transparent',
  justifyContent: 'flex-start',
  textAlign: 'left',
}

/**
 * Destructive row. Colour is set inline because `menuItem` spreads `button`,
 * whose inline `color` would beat any stylesheet rule (attribute selectors
 * included) — this is the only way the red actually lands.
 */
export const menuItemDanger: React.CSSProperties = {
  ...menuItem,
  color: 'var(--mt-error)',
}

/** Outlined-but-quiet: for "+ 新建章节" style affordances inside the tree. */
export const dashedButton: React.CSSProperties = {
  ...button,
  borderStyle: 'dashed',
  background: 'transparent',
  color: 'var(--mt-text-3)',
}

export const input: React.CSSProperties = {
  minWidth: 0,
  height: 30,
  padding: '0 10px',
  fontSize: uiFont(12.5),
  borderRadius: 8,
  border: '1px solid var(--mt-line-2)',
  background: 'var(--mt-surface)',
  color: 'var(--mt-text)',
  font: 'inherit',
}

export const select: React.CSSProperties = { ...input, paddingRight: 6 }

export const textarea: React.CSSProperties = {
  width: '100%',
  minHeight: 160,
  padding: 8,
  fontSize: uiFont(12.5),
  lineHeight: 1.7,
  borderRadius: 8,
  border: '1px solid var(--mt-line-2)',
  background: 'var(--mt-bg)',
  color: 'var(--mt-text)',
  font: 'inherit',
}

export const label: React.CSSProperties = {
  fontSize: uiFont(12),
  color: 'var(--mt-text-2)',
}

export const hint: React.CSSProperties = {
  fontSize: uiFont(11.5),
  color: 'var(--mt-text-3)',
  lineHeight: 1.6,
}

export const errorText: React.CSSProperties = {
  fontSize: uiFont(12),
  color: 'var(--mt-error)',
}

export const metaText: React.CSSProperties = {
  fontSize: uiFont(11.5),
  color: 'var(--mt-text-3)',
  display: 'flex',
  gap: 10,
  alignItems: 'center',
  flexWrap: 'wrap',
}

/**
 * Shelf / settings heading. The accent rule under it comes from `.motai-title`
 * (see `theme.ts`) — `::after` cannot be expressed inline.
 */
export const pageTitle: React.CSSProperties = {
  margin: 0,
  fontFamily: 'var(--mt-serif)',
  fontSize: uiFont(23),
  fontWeight: 600,
  letterSpacing: '0.08em',
}

export const dialogOverlay: React.CSSProperties = {
  position: 'fixed',
  inset: 0,
  zIndex: 50,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: 24,
  background: 'var(--mt-scrim)',
}

export const dialogCard: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 12,
  width: 'min(760px, 100%)',
  maxHeight: '86vh',
  overflow: 'auto',
  padding: 20,
  borderRadius: 14,
  border: '1px solid var(--mt-line-2)',
  background: 'var(--mt-surface)',
  boxShadow: 'var(--mt-shadow-lift)',
}

export const dialogTitle: React.CSSProperties = { margin: 0, fontSize: uiFont(15), fontWeight: 600 }
