/**
 * Sidebar glyph for the global panel list.
 *
 * The shell owns the row: button, label, tooltip, `aria-current` and the selected
 * fill. This component is only the glyph inside it (rendered in an `aria-hidden`
 * span), so it must not draw its own tile or background. `size` is 16 in the wide
 * sidebar and 18 on the collapsed rail.
 */
export interface PanelIconProps {
  size: number
  active: boolean
}

export function PanelIcon({ size, active }: PanelIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden="true"
      style={{ display: 'block', opacity: active ? 1 : 0.82 }}
    >
      <path
        d="M8 7.5h13.5L26 12v16.5H11.5A3.5 3.5 0 0 1 8 25z"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinejoin="round"
      />
      <path
        d="M21.5 7.5V12H26"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinejoin="round"
      />
      <path
        d="M12.5 17h8M12.5 21h5.5"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        opacity={0.6}
      />
      <circle cx={24} cy={27} r={3} fill="var(--dsw-alias-brand-primary, #247bbf)" />
    </svg>
  )
}
