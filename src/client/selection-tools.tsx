/**
 * Floating tools over a text selection — and nothing else.
 *
 * Two states, one anchor:
 *  - `bar`  : ✎ 编辑 ｜ ❝ 引用 ｜ ▤ 建一镜, right under the selection.
 *  - `edit` : the same anchor, replaced by a card that asks *how* to edit this
 *             passage and sends it through the existing rewrite channel.
 *
 * Presentational only: it owns no request, no selection and no text state. The
 * project view decides what a click means; this file decides where the box lands
 * and how it looks. That split matters because the placement math (flip above the
 * selection when the caret is near the bottom) is the fiddly part, and it should
 * be readable without the rest of the panel around it.
 */

import { uiFontCss } from './styles'
import * as React from 'react'
import type { SelectionRect } from './editor'

export interface SelectionToolsProps {
  /** Selection end, relative to the editor host. */
  rect: SelectionRect
  /** Editor host size, for flipping and clamping. */
  bounds: { width: number; height: number }
  mode: 'bar' | 'edit'
  /** Distinct characters in the selection, shown in the card header. */
  chars: number
  chapterTitle: string
  instruction: string
  busy: boolean
  error?: string
  onInstruction: (value: string) => void
  onEdit: () => void
  onQuote: () => void
  /** 把这段原文变成一镜（打开建条目面板）。 */
  onMakeItem: () => void
  onSend: () => void
  onClose: () => void
  t: (key: string) => string
}

/** Quick phrasings: filling the box, never sending on their own. */
const PRESETS = ['selPresetShort', 'selPresetCold', 'selPresetDetail', 'selPresetRestate'] as const

const GAP = 8
const MARGIN = 8
const BAR_HEIGHT = 34
const BAR_WIDTH = 214
const CARD_HEIGHT = 176
const CARD_WIDTH = 426

const TOOLS_CSS = `
.motai-sel-tools {
  position: absolute;
  z-index: 6;
  font-family: var(--mt-ui-font, var(--mt-sans));
  background: var(--mt-surface);
  border: 1px solid var(--mt-line);
  border-radius: 9px;
  box-shadow: var(--mt-shadow-lift);
}
.motai-sel-tools.bar {
  display: flex; align-items: center; gap: 2px; padding: 3px;
  /* 宽度由内容决定：三个按钮里「建一镜」是后来加的，用估的固定宽度放不下，
     浏览器就会把按钮压窄、把标签折成两行（字号越大越明显）。 */
  width: max-content; max-width: calc(100% - 16px);
}
.motai-sel-tools.bar button {
  display: flex; align-items: center; gap: 5px; flex: 0 0 auto; white-space: nowrap;
  border: 0; background: transparent; color: var(--mt-text);
  font: inherit; font-size: ${uiFontCss(12.5)}; padding: 4px 9px; border-radius: 6px; cursor: pointer;
}
.motai-sel-tools.bar button:hover { background: var(--mt-surface-2); }
.motai-sel-tools.bar .ico { color: var(--mt-accent); font-size: ${uiFontCss(12)}; line-height: 1; }
.motai-sel-tools.bar .sep { width: 1px; height: 14px; background: var(--mt-line-2); margin: 0 1px; }

.motai-sel-tools.edit { padding: 11px 12px 10px; border-radius: 11px; display: flex; flex-direction: column; gap: 8px; }
.motai-sel-tools .head { display: flex; align-items: baseline; gap: 6px; font-size: ${uiFontCss(11)}; color: var(--mt-text-3); letter-spacing: .06em; }
.motai-sel-tools .head b { color: var(--mt-accent); font-weight: 600; font-size: ${uiFontCss(11.5)}; letter-spacing: .02em; }
.motai-sel-tools input {
  border: 1px solid var(--mt-line-2); border-radius: 8px; background: #fffefb;
  font: inherit; font-size: ${uiFontCss(13.5)}; color: var(--mt-text); padding: 7px 9px; outline: none;
}
.motai-sel-tools input:focus { border-color: var(--mt-accent-line); }
.motai-sel-tools .chips { display: flex; gap: 6px; flex-wrap: wrap; }
.motai-sel-tools .chip {
  border: 1px solid var(--mt-line-2); background: transparent; color: var(--mt-text-2);
  border-radius: 999px; padding: 3px 9px; font: inherit; font-size: ${uiFontCss(11.5)}; cursor: pointer;
}
.motai-sel-tools .chip:hover { background: var(--mt-surface-2); color: var(--mt-text); }
.motai-sel-tools .foot { display: flex; align-items: center; gap: 8px; font-size: ${uiFontCss(11.5)}; color: var(--mt-text-3); }
.motai-sel-tools .foot .send {
  margin-left: auto; border: 0; border-radius: 8px; padding: 5px 12px;
  background: var(--mt-accent); color: var(--mt-on-accent); font: inherit; font-size: ${uiFontCss(12)}; cursor: pointer;
}
.motai-sel-tools .foot .send:disabled { opacity: .55; cursor: default; }
.motai-sel-tools .fail { font-size: ${uiFontCss(12)}; color: var(--mt-error); }
`

/**
 * Where the box goes.
 *
 * The two-button bar prefers the space to the *right* of the caret: the manuscript
 * column is 604px wide inside a much wider pane, so that strip is empty, and a bar
 * sitting there covers nothing. The instruction card is too wide for that and goes
 * below the selection (above when there is no room), clamped horizontally so a
 * selection at the right margin does not push it off the pane.
 */
function place(
  rect: SelectionRect,
  bounds: { width: number; height: number },
  width: number,
  height: number,
  beside: boolean,
): { top: number; left: number } {
  // 就贴在选区的后面：它在读者的目光落点上，不用再往右找。
  // 这一行后面还有字时就只能退到面板右侧的空白，免得把正文压住；一行放不下
  // （选区一直划到右边）则退到下一行。
  if (beside) {
    const line = rect.bottom - rect.top
    const top = Math.round(rect.top + (line - height) / 2)
    const after = rect.right + GAP
    const marginLeft = bounds.width - MARGIN - width
    if (after + width <= bounds.width - MARGIN) {
      if (!rect.tail || marginLeft < after) return { top, left: after }
      return { top, left: marginLeft }
    }
    const below = Math.min(Math.round(rect.bottom + GAP / 2), bounds.height - height - MARGIN)
    return { top: Math.max(MARGIN, below), left: Math.max(MARGIN, marginLeft) }
  }
  const below = rect.bottom + GAP
  const above = rect.top - GAP - height
  const top = below + height <= bounds.height - MARGIN ? below : Math.max(MARGIN, above)
  const left = Math.min(Math.max(MARGIN, rect.left), Math.max(MARGIN, bounds.width - width - MARGIN))
  return { top, left }
}

export function SelectionTools({
  rect,
  bounds,
  mode,
  chars,
  chapterTitle,
  instruction,
  busy,
  error,
  onInstruction,
  onEdit,
  onQuote,
  onMakeItem,
  onSend,
  onClose,
  t,
}: SelectionToolsProps): React.ReactElement {
  const input = React.useRef<HTMLInputElement | null>(null)
  React.useEffect(() => {
    if (mode === 'edit') input.current?.focus()
  }, [mode])

  /**
   * 位置要用盒子自己的尺寸算。`BAR_WIDTH` 只是首帧的估计：字号调到特大、或者
   * 「建一镜」这类按钮再加一个，估计值就偏小，右侧那一贴会算出「放得下」，实际
   * 却把按钮挤成两行。这个 effect 在绘制前跑完，量到的尺寸立刻重排一次。
   */
  const shell = React.useRef<HTMLElement | null>(null)
  const [measured, setMeasured] = React.useState<{ width: number; height: number } | null>(null)
  React.useLayoutEffect(() => {
    const element = shell.current
    if (element === null) return
    const width = element.offsetWidth
    const height = element.offsetHeight
    setMeasured((previous) =>
      previous !== null && previous.width === width && previous.height === height
        ? previous
        : { width, height },
    )
  })

  const width = measured?.width ?? (mode === 'bar' ? BAR_WIDTH : CARD_WIDTH)
  const height = measured?.height ?? (mode === 'bar' ? BAR_HEIGHT : CARD_HEIGHT)
  const spot = place(rect, bounds, width, height, mode === 'bar')

  if (mode === 'bar') {
    return (
      <section
        ref={shell as React.RefObject<HTMLElement>}
        className="motai-sel-tools bar"
        style={{ top: spot.top, left: spot.left }}
        role="toolbar"
        aria-label={t('selTools')}
        data-motai-selection-tools=""
        onKeyDown={(event) => {
          if (event.key === 'Escape') onClose()
        }}
      >
        <style>{TOOLS_CSS}</style>
        <button type="button" onClick={onEdit}>
          <span className="ico" aria-hidden="true">✎</span>
          {t('selEdit')}
        </button>
        <span className="sep" aria-hidden="true" />
        <button type="button" onClick={onQuote}>
          <span className="ico" aria-hidden="true">❝</span>
          {t('selQuote')}
        </button>
        <span className="sep" aria-hidden="true" />
        <button type="button" onClick={onMakeItem}>
          <span className="ico" aria-hidden="true">▤</span>
          {t('selMakeItem')}
        </button>
      </section>
    )
  }

  return (
    <section
      ref={shell as React.RefObject<HTMLElement>}
      className="motai-sel-tools edit"
      style={{ top: spot.top, left: spot.left, width: CARD_WIDTH }}
      aria-label={t('selEditHead')}
      data-motai-selection-tools=""
      onKeyDown={(event) => {
        if (event.key === 'Escape') onClose()
        if (event.key === 'Enter' && !event.nativeEvent.isComposing) onSend()
      }}
    >
      <style>{TOOLS_CSS}</style>
      <div className="head">
        <b>{t('selEditHead')}</b>
        <span>
          · {chars} {t('wordsUnit')}
          {chapterTitle.length > 0 ? ` · ${chapterTitle}` : ''}
        </span>
      </div>
      <input
        ref={input}
        value={instruction}
        placeholder={t('selEditPlaceholder')}
        onChange={(event) => onInstruction(event.target.value)}
        disabled={busy}
      />
      <div className="chips">
        {PRESETS.map((key) => (
          <button
            key={key}
            type="button"
            className="chip"
            disabled={busy}
            onClick={() => onInstruction(t(key))}
          >
            {t(key)}
          </button>
        ))}
      </div>
      {error === undefined ? null : <span className="fail">{error}</span>}
      <div className="foot">
        <span>{t('selKeys')}</span>
        <button type="button" className="send" disabled={busy} onClick={onSend}>
          {busy ? t('aiSending') : t('selSend')}
        </button>
      </div>
    </section>
  )
}
