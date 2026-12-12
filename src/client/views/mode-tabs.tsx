/**
 * 工作区顶部的「写作 / 制作」页签。
 *
 * 原型里这一行是工作区的第一行（不是面板外壳的右上角）：左边两个页签，右边放当前
 * 形态的控件——制作面放制作工程下拉与「＋ 新制作」，写作面什么都不放。
 *
 * 两个面共用同一个组件，样式写在这里而不是 `storyboard-css.ts`：写作面不会加载
 * 制作台那套样式。
 *
 * 制作面还没做完，所以那一页签是**禁用的**：点它不会切面，鼠标停留或点一下都会
 * 就地说明「功能未完成」。制作台本身的代码还在（`MakeDesk`），从记忆里恢复的旧
 * 制作面仍然打得开。
 */
import * as React from 'react'
import { uiFont } from '../styles'
import { tipBox } from '../hover-tip'

export type WorkMode = 'write' | 'make'

export interface ModeTabsProps {
  mode: WorkMode
  onMode: (mode: WorkMode) => void
  /** 右侧控件槽：制作面放工程下拉，写作面留空。 */
  children?: React.ReactNode
  /** Localized words for the disabled tab's card; the panel passes its own `t`. */
  t?: (key: string) => string
}

const FALLBACK: Record<string, string> = {
  makeTab: '制作',
  makeTabNote: '功能未完成',
}

const bar: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  padding: '5px 12px 0',
  borderBottom: '1px solid var(--mt-line)',
  background: 'var(--mt-surface)',
  flexWrap: 'wrap',
}

function tabStyle(on: boolean, locked = false): React.CSSProperties {
  return {
    appearance: 'none',
    border: 0,
    background: 'transparent',
    color: on ? 'var(--mt-text)' : 'var(--mt-text-3)',
    borderBottom: `2px solid ${on ? 'var(--mt-accent)' : 'transparent'}`,
    padding: '5px 2px 6px',
    marginBottom: -1,
    cursor: locked ? 'not-allowed' : 'pointer',
    font: 'inherit',
    fontSize: uiFont(12),
    fontWeight: on ? 600 : 400,
    opacity: locked ? 0.62 : 1,
  }
}

/** How long the clicked tab keeps saying why it did nothing. */
const HINT_MS = 2400

export function ModeTabs({ mode, onMode, children, t }: ModeTabsProps): React.JSX.Element {
  const translate = (key: string): string => t?.(key) ?? FALLBACK[key] ?? key
  const makeTab = React.useRef<HTMLButtonElement | null>(null)
  const timer = React.useRef(0)
  const [hint, setHint] = React.useState<{ left: number; top: number } | null>(null)

  React.useEffect(() => () => window.clearTimeout(timer.current), [])

  const place = (): void => {
    const rect = makeTab.current?.getBoundingClientRect()
    if (rect === undefined) return
    // The card's width is fixed by `maxWidth`; clamp it the way the hover tip does.
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - 248))
    setHint({ left: Math.round(left), top: Math.round(rect.bottom + 6) })
  }

  return (
    <div style={bar}>
      <button
        data-mode="write"
        style={tabStyle(mode === 'write')}
        onClick={() => onMode('write')}
      >
        ✎ 写作
      </button>
      <button
        ref={makeTab}
        data-mode="make"
        data-disabled=""
        aria-disabled="true"
        style={tabStyle(mode === 'make', true)}
        onMouseEnter={() => {
          window.clearTimeout(timer.current)
          timer.current = 0
          place()
        }}
        onMouseLeave={() => {
          // A clicked hint stays for its few seconds; a hover one goes with the mouse.
          if (timer.current === 0) setHint(null)
        }}
        onFocus={place}
        onBlur={() => {
          if (timer.current === 0) setHint(null)
        }}
        onClick={() => {
          place()
          window.clearTimeout(timer.current)
          timer.current = window.setTimeout(() => {
            timer.current = 0
            setHint(null)
          }, HINT_MS)
        }}
      >
        ▤ 制作
      </button>
      <span style={{ flex: 1 }} />
      {children}
      {hint === null ? null : (
        <div
          className="motai-mode-hint"
          role="tooltip"
          style={{ ...tipBox, left: hint.left, top: hint.top }}
        >
          <span style={{ display: 'block', color: 'var(--mt-text)', fontSize: uiFont(11.5), fontWeight: 500, lineHeight: 1.5 }}>
            {translate('makeTab')}
          </span>
          <span style={{ display: 'block', color: 'var(--mt-text-3)', fontSize: uiFont(11), lineHeight: 1.55 }}>
            {translate('makeTabNote')}
          </span>
        </div>
      )}
    </div>
  )
}
