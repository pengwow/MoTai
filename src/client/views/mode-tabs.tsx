/**
 * 工作区顶部的「写作 / 制作」页签。
 *
 * 原型里这一行是工作区的第一行（不是面板外壳的右上角）：左边两个页签，右边放当前
 * 形态的控件——制作面放制作工程下拉与「＋ 新制作」，写作面什么都不放。
 *
 * 两个面共用同一个组件，样式写在这里而不是 `storyboard-css.ts`：写作面不会加载
 * 制作台那套样式。
 */
import * as React from 'react'
import { uiFont } from '../styles'

export type WorkMode = 'write' | 'make'

export interface ModeTabsProps {
  mode: WorkMode
  onMode: (mode: WorkMode) => void
  /** 右侧控件槽：制作面放工程下拉，写作面留空。 */
  children?: React.ReactNode
}

const bar: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  padding: '6px 14px 0',
  borderBottom: '1px solid var(--mt-line)',
  background: 'var(--mt-surface)',
  flexWrap: 'wrap',
}

function tabStyle(on: boolean): React.CSSProperties {
  return {
    appearance: 'none',
    border: 0,
    background: 'transparent',
    color: on ? 'var(--mt-text)' : 'var(--mt-text-3)',
    borderBottom: `2px solid ${on ? 'var(--mt-accent)' : 'transparent'}`,
    padding: '5px 2px 6px',
    marginBottom: -1,
    cursor: 'pointer',
    font: 'inherit',
    fontSize: uiFont(13),
    fontWeight: on ? 600 : 400,
  }
}

export function ModeTabs({ mode, onMode, children }: ModeTabsProps): React.JSX.Element {
  return (
    <div style={bar}>
      <button
        data-mode="write"
        style={tabStyle(mode === 'write')}
        onClick={() => onMode('write')}
      >
        ✎ 写作
      </button>
      <button data-mode="make" style={tabStyle(mode === 'make')} onClick={() => onMode('make')}>
        ▤ 制作
      </button>
      <span style={{ flex: 1 }} />
      {children}
    </div>
  )
}
