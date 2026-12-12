/**
 * The source view's minimap: the whole chapter shrunk to a column of tiny lines,
 * with a window showing where the editor currently is.
 *
 * Deliberately not a rendered preview — that is what the 「预览」 toggle is for. This
 * is the code-editor affordance: a map of the *text*, so a long chapter can be
 * crossed in one drag. Every line is drawn as itself (no bars, no abstraction), the
 * whole thing is scaled to fit the pane, and clicking or dragging jumps the editor.
 */
import * as React from 'react'

/** Line box and glyph size at scale 1: small enough to read as texture, not prose. */
const LINE_H = 4
const GLYPH = 3
const WIDTH = 92

/** Beyond this many lines the map is sampled — a 5000-line file would cost more than it gives. */
const MAX_LINES = 1200

export interface MinimapScroll {
  top: number
  height: number
  client: number
}

export interface MinimapProps {
  text: string
  scroll: MinimapScroll
  /** 0–1 down the document; the editor puts the middle of the viewport there. */
  onJump: (ratio: number) => void
}

export function Minimap({ text, scroll, onJump }: MinimapProps): React.ReactElement {
  const box = React.useRef<HTMLDivElement | null>(null)
  const [pane, setPane] = React.useState(0)

  React.useLayoutEffect(() => {
    const element = box.current
    if (element === null) return
    const measure = (): void => setPane(element.clientHeight)
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const lines = React.useMemo(() => {
    const all = text.split('\n')
    if (all.length <= MAX_LINES) return all
    const step = Math.ceil(all.length / MAX_LINES)
    return all.filter((_, index) => index % step === 0)
  }, [text])

  const natural = Math.max(1, lines.length * LINE_H)
  const scale = pane > 0 ? Math.min(1, pane / natural) : 1
  const shown = natural * scale
  const viewportTop = scroll.height > 0 ? Math.min(shown, (scroll.top / scroll.height) * shown) : 0
  const viewportHeight = scroll.height > 0
    ? Math.max(10, (scroll.client / scroll.height) * shown)
    : shown

  /**
   * 那一列小字只跟内容与缩放走。
   *
   * 滚动改的是视窗框，不改文字；不把这一层 memo 住的话，每一帧滚轮都要把上千个 div
   * 重新算一遍——长章里就是明显的拖尾。元素本身缓存住，滚动时 React 直接复用。
   */
  const mapLayer = React.useMemo(
    () => (
      <div
        style={{
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
          width: WIDTH / scale,
          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
          fontSize: GLYPH,
          lineHeight: `${LINE_H}px`,
          color: 'var(--mt-text-3)',
          opacity: 0.9,
        }}
      >
        {lines.map((line, index) => (
          <div
            key={index}
            style={{ whiteSpace: 'pre', overflow: 'hidden', height: LINE_H, textIndent: 0 }}
          >
            {line.length === 0 ? ' ' : line}
          </div>
        ))}
      </div>
    ),
    [lines, scale],
  )

  const jump = (clientY: number): void => {
    const rect = box.current?.getBoundingClientRect()
    if (rect === undefined || rect.height <= 0) return
    const ratio = (clientY - rect.top) / rect.height
    onJump(Math.max(0, Math.min(1, ratio)))
  }

  return (
    <div
      ref={box}
      data-motai-minimap=""
      aria-hidden="true"
      style={frame}
      onPointerDown={(event) => {
        // 先跳再捕获：捕获对没有真实按下的指针会抛错，不能让它挡住滚动。
        jump(event.clientY)
        try {
          event.currentTarget.setPointerCapture(event.pointerId)
        } catch {
          // 合成事件、或指针已经抬起：没有捕获照样能拖，不影响这次点击。
        }
      }}
      onPointerMove={(event) => {
        let captured = false
        try {
          captured = event.currentTarget.hasPointerCapture(event.pointerId)
        } catch {
          captured = false
        }
        if (event.buttons === 1 || captured) jump(event.clientY)
      }}
    >
      {mapLayer}
      <div
        data-motai-minimap-view=""
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: viewportTop,
          height: viewportHeight,
          borderRadius: 3,
          background: 'var(--mt-line-2)',
          opacity: 0.55,
          pointerEvents: 'none',
        }}
      />
    </div>
  )
}

const frame: React.CSSProperties = {
  width: WIDTH,
  flex: '0 0 auto',
  position: 'relative',
  overflow: 'hidden',
  cursor: 'pointer',
  borderLeft: '1px solid var(--mt-line)',
  background: 'transparent',
}
