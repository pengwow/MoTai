/**
 * Shared visual tokens for the Client half.
 *
 * Six views each used to carry their own copy of "button", "input" and "hint", with
 * drifting heights and font sizes (28 vs 30px, 12 vs 12.5). One source keeps the
 * panel looking like one product; anything view-specific (grids, panes, the
 * composer) stays next to the view that owns it.
 */
import type * as React from 'react'

export const spacer: React.CSSProperties = { flex: '1 1 auto' }

export const row: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 8 }

export const column: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 8 }

export const button: React.CSSProperties = {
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

export const primary: React.CSSProperties = {
  ...button,
  background: 'var(--dsw-alias-button-primary-fill)',
  color: 'var(--dsw-alias-label-on-color)',
  borderColor: 'transparent',
}

export const linkButton: React.CSSProperties = {
  ...button,
  border: 'none',
  padding: '2px 4px',
  height: 'auto',
  color: 'var(--dsw-alias-label-secondary)',
}

export const input: React.CSSProperties = {
  height: 30,
  padding: '0 10px',
  fontSize: 12.5,
  borderRadius: 9,
  border: '1px solid var(--dsw-alias-border-l2)',
  background: 'var(--dsw-alias-bg-base)',
  color: 'var(--dsw-alias-label-primary)',
  font: 'inherit',
}

export const select: React.CSSProperties = { ...input, paddingRight: 6 }

export const textarea: React.CSSProperties = {
  width: '100%',
  minHeight: 160,
  padding: 8,
  fontSize: 12.5,
  lineHeight: 1.7,
  borderRadius: 8,
  border: '1px solid var(--dsw-alias-border-l2)',
  background: 'var(--dsw-alias-bg-base)',
  color: 'var(--dsw-alias-label-primary)',
  font: 'inherit',
}

export const label: React.CSSProperties = {
  fontSize: 12,
  color: 'var(--dsw-alias-label-secondary)',
}

export const hint: React.CSSProperties = {
  fontSize: 11.5,
  color: 'var(--dsw-alias-label-tertiary)',
  lineHeight: 1.6,
}

export const errorText: React.CSSProperties = {
  fontSize: 12,
  color: 'var(--dsw-alias-state-error)',
}

export const metaText: React.CSSProperties = {
  fontSize: 11.5,
  color: 'var(--dsw-alias-label-tertiary)',
  display: 'flex',
  gap: 10,
  alignItems: 'center',
  flexWrap: 'wrap',
}

export const pageTitle: React.CSSProperties = {
  margin: 0,
  fontSize: 20,
  fontWeight: 600,
  letterSpacing: 0.2,
}

export const dialogOverlay: React.CSSProperties = {
  position: 'fixed',
  inset: 0,
  zIndex: 50,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: 24,
  background: 'rgba(0,0,0,0.32)',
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
  border: '1px solid var(--dsw-alias-border-l2)',
  background: 'var(--dsw-alias-bg-layer-1)',
  boxShadow: '0 24px 60px rgba(0,0,0,0.28)',
}

export const dialogTitle: React.CSSProperties = { margin: 0, fontSize: 15, fontWeight: 600 }
