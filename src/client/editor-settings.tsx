/**
 * The chapter bar's ⚙ 「编辑器设置」 sheet: 字体 / 字号 / 行距 / 版心 / 首行缩进 / 恢复默认.
 *
 * It holds the same device preferences 「设置 → 通用」 does and writes through
 * `onChange`, which the panel funnels into `saveAppearance` — one copy of the state,
 * no save button, and changing either place is visible in both immediately.
 */
import * as React from 'react'
import {
  DEFAULT_APPEARANCE,
  READING_FONTS,
  READING_FONT_STACKS,
  READING_LINE_HEIGHTS,
  READING_LINE_HEIGHT_VALUE,
  READING_MEASURES,
  READING_MEASURE_EM,
  type Appearance,
} from './appearance'
import type { Translate } from './ctx'
import { useHoverTip } from './hover-tip'
import { uiFont } from './styles'

/**
 * The seven `Aa` stops between 15 and 24.
 *
 * Deliberately not an arithmetic series: the default (17.5) has to be *on* the row,
 * otherwise the sheet opens with no chip pressed and looks like it lost the setting.
 */
const SIZE_STOPS: readonly number[] = [15, 16.5, 17.5, 19, 20.5, 22, 24]

/** 15px / 16.5px — the same shape 「设置 → 通用」 shows, so both read alike. */
function sizeLabel(size: number): string {
  return `${Number.isInteger(size) ? size : size.toFixed(1)} px`
}

const FONT_LABEL: Record<Appearance['readingFont'], string> = {
  song: 'appearanceReadingFontSong',
  hei: 'appearanceReadingFontHei',
  kai: 'appearanceReadingFontKai',
  fang: 'appearanceReadingFontFang',
}

const MEASURE_LABEL: Record<Appearance['readingMeasure'], string> = {
  narrow: 'appearanceMeasureNarrow',
  normal: 'appearanceMeasureNormal',
  wide: 'appearanceMeasureWide',
}

export const EDITOR_SETTINGS_CSS = `
/* 开关的圆点是伪元素，只能走类；其余尺寸都写在行内样式里。 */
.motai-typo-switch {
  position: relative;
  width: 34px;
  height: 20px;
  border: none;
  padding: 0;
  border-radius: 999px;
  cursor: pointer;
  background: var(--mt-line-2);
  flex: 0 0 auto;
  transition: background .12s ease;
}
.motai-typo-switch[data-on='1'] { background: var(--mt-accent); }
.motai-typo-switch::after {
  content: '';
  position: absolute;
  top: 2px;
  left: 2px;
  width: 16px;
  height: 16px;
  border-radius: 999px;
  background: #fff;
  transition: transform .12s ease;
}
.motai-typo-switch[data-on='1']::after { transform: translateX(14px); }
.motai-typo-range { accent-color: var(--mt-accent); }

/* 字号那排 Aa：原来只给了行内字号，没给底色和边框，浏览器默认按钮在暗色下是一块灰砖，
   按下的那一档也看不出来。这里补齐常态与按下态——按下的那档有 accent 边框、底色和字色。 */
.motai-typo-sizes {
  display: flex;
  align-items: flex-end;
  gap: 4px;
  flex-wrap: wrap;
}
.motai-typo-size {
  min-width: 28px;
  height: 28px;
  padding: 0 6px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--mt-line);
  border-radius: 7px;
  background: var(--mt-surface);
  color: var(--mt-text-2);
  cursor: pointer;
  line-height: 1;
  font-family: var(--mt-ui-font);
  transition: color .12s ease, border-color .12s ease, background .12s ease;
}
.motai-typo-size:hover {
  color: var(--mt-text);
  border-color: var(--mt-line-3);
}
.motai-typo-size[data-on='1'] {
  color: var(--mt-accent);
  border-color: var(--mt-accent);
  background: var(--mt-sel);
  box-shadow: inset 0 0 0 1px var(--mt-accent);
  font-weight: 600;
}
`

const panel: React.CSSProperties = {
  right: 0,
  top: 26,
  width: 300,
  maxHeight: 'min(560px, calc(100vh - 90px))',
  overflowY: 'auto',
  borderRadius: 12,
  padding: 0,
}

const head: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  padding: '9px 11px',
  borderBottom: '1px solid var(--mt-line)',
}

const headTitle: React.CSSProperties = {
  fontSize: uiFont(12.5),
  fontWeight: 600,
  flex: '1 1 auto',
}

const body: React.CSSProperties = {
  padding: '10px 11px 12px',
  display: 'flex',
  flexDirection: 'column',
  gap: 12,
}

const card: React.CSSProperties = {
  border: '1px solid var(--mt-line)',
  borderRadius: 9,
  padding: '9px 10px',
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
  background: 'var(--mt-surface)',
}

const cardHead: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 6 }

const labelText: React.CSSProperties = { fontSize: uiFont(12), color: 'var(--mt-text-2)' }

const chip: React.CSSProperties = {
  height: 26,
  padding: '0 9px',
  borderRadius: 7,
  border: '1px solid var(--mt-line)',
  background: 'var(--mt-surface)',
  color: 'var(--mt-text)',
  fontSize: uiFont(12),
  cursor: 'pointer',
}

const chipOn: React.CSSProperties = {
  border: '1px solid var(--mt-accent)',
  color: 'var(--mt-accent)',
  boxShadow: 'inset 0 0 0 1px var(--mt-accent)',
}

const tinyLink: React.CSSProperties = {
  border: 'none',
  background: 'none',
  padding: 0,
  fontSize: uiFont(11.5),
  color: 'var(--mt-text-3)',
  cursor: 'pointer',
}

const select: React.CSSProperties = {
  height: 28,
  borderRadius: 7,
  border: '1px solid var(--mt-line)',
  background: 'var(--mt-surface)',
  color: 'var(--mt-text)',
  fontSize: uiFont(12),
  fontFamily: 'var(--mt-reading-font, var(--mt-serif))',
  padding: '0 6px',
  width: '100%',
}

const hintText: React.CSSProperties = {
  fontSize: uiFont(11.5),
  color: 'var(--mt-text-3)',
  lineHeight: 1.5,
}

/** The Aa row: every stop is drawn at its own size, so the row *is* the scale. */
function SizeStops({
  t,
  value,
  onChange,
}: {
  t: Translate
  value: Appearance
  onChange: (patch: Partial<Appearance>) => void
}): React.ReactElement {
  const tip = useHoverTip()
  return (
    <div className="motai-typo-sizes" role="group" aria-label={t('appearanceReadingSize')}>
      {SIZE_STOPS.map((size, index) => (
        <button
          key={size}
          type="button"
          className="motai-typo-size"
          data-on={value.readingSize === size ? '1' : '0'}
          style={{ fontSize: 12 + index * 1.15 }}
          aria-pressed={value.readingSize === size}
          aria-label={`${size}px`}
          {...tip.tip({ label: `${size}px` })}
          onClick={() => onChange({ readingSize: size })}
        >
          Aa
        </button>
      ))}
      {tip.node}
    </div>
  )
}

/** 行距 as a three-stop slider: the model is an enum, the thumb still drags. */
function LineHeightSlider({
  t,
  value,
  onChange,
}: {
  t: Translate
  value: Appearance
  onChange: (patch: Partial<Appearance>) => void
}): React.ReactElement {
  const index = READING_LINE_HEIGHTS.indexOf(value.readingLineHeight)
  const numerical = READING_LINE_HEIGHT_VALUE[value.readingLineHeight]
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <div style={cardHead}>
        <span style={labelText}>{t('appearanceReadingLineHeight')}</span>
        <span style={{ flex: '1 1 auto' }} />
        <span className="motai-typo-value" style={{ fontSize: uiFont(12) }}>
          {numerical.toFixed(2).replace(/0$/, '')}
        </span>
      </div>
      <input
        className="motai-typo-range"
        type="range"
        min={0}
        max={READING_LINE_HEIGHTS.length - 1}
        step={1}
        value={index < 0 ? 1 : index}
        aria-label={t('appearanceReadingLineHeight')}
        onChange={(event) =>
          onChange({ readingLineHeight: READING_LINE_HEIGHTS[Number(event.target.value)] })
        }
      />
    </div>
  )
}

function Switch({
  t,
  value,
  onChange,
}: {
  t: Translate
  value: Appearance
  onChange: (patch: Partial<Appearance>) => void
}): React.ReactElement {
  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
      <div style={{ flex: '1 1 auto', display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span style={{ fontSize: uiFont(12.5) }}>{t('readingIndentOn')}</span>
        <span style={hintText}>{t('readingIndentHint')}</span>
      </div>
      <button
        type="button"
        className="motai-typo-switch"
        data-on={value.readingIndent ? '1' : '0'}
        role="switch"
        aria-checked={value.readingIndent}
        aria-label={t('readingIndentOn')}
        onClick={() => onChange({ readingIndent: !value.readingIndent })}
      />
    </div>
  )
}

/** ⚙ 「编辑器设置」: everything `Aa` has, plus 字体 / 版心 / 首行缩进 / 恢复默认. */
export function EditorSettingsMenu({
  t,
  value,
  onChange,
  onReset,
  onClose,
}: {
  t: Translate
  value: Appearance
  onChange: (patch: Partial<Appearance>) => void
  onReset: () => void
  onClose: () => void
}): React.ReactElement {
  const tip = useHoverTip()
  return (
    <div
      className="motai-menu motai-typo-panel"
      style={panel}
      role="dialog"
      aria-label={t('editorSettings')}
    >
      <div style={head}>
        <span style={headTitle}>{t('editorSettings')}</span>
        <button type="button" style={chip} onClick={onClose}>
          {t('editorSettingsClose')}
        </button>
      </div>
      <div style={body}>
        <div style={card}>
          <div style={cardHead}>
            <span style={labelText}>{t('appearanceReadingFont')}</span>
          </div>
          <select
            style={select}
            value={value.readingFont}
            aria-label={t('appearanceReadingFont')}
            onChange={(event) =>
              onChange({ readingFont: event.target.value as Appearance['readingFont'] })
            }
          >
            {READING_FONTS.map((font) => (
              <option key={font} value={font} style={{ fontFamily: READING_FONT_STACKS[font] }}>
                {t(FONT_LABEL[font])}
              </option>
            ))}
          </select>
        </div>

        <div style={card}>
          <div style={cardHead}>
            <span style={{ ...labelText, flex: '1 1 auto' }}>{t('appearanceReadingSize')}</span>
            <span
              className="motai-typo-size-value"
              data-motai-size
              style={{ fontSize: uiFont(12), color: 'var(--mt-text)', fontVariantNumeric: 'tabular-nums' }}
            >
              {sizeLabel(value.readingSize)}
            </span>
            {value.readingSize === DEFAULT_APPEARANCE.readingSize ? null : (
              <button
                type="button"
                style={tinyLink}
                {...tip.tip({ label: t('sizeDefault') })}
                onClick={() => onChange({ readingSize: DEFAULT_APPEARANCE.readingSize })}
              >
                {t('sizeDefault')}
              </button>
            )}
          </div>
          <SizeStops t={t} value={value} onChange={onChange} />
          <LineHeightSlider t={t} value={value} onChange={onChange} />
        </div>

        <div style={card}>
          <span style={labelText}>{t('appearanceReadingMeasure')}</span>
          <div style={{ display: 'flex', gap: 4 }}>
            {READING_MEASURES.map((measure) => (
              <button
                key={measure}
                type="button"
                style={{ ...chip, ...(value.readingMeasure === measure ? chipOn : {}) }}
                aria-pressed={value.readingMeasure === measure}
                {...tip.tip({ label: `≈ ${READING_MEASURE_EM[measure]} em` })}
                onClick={() => onChange({ readingMeasure: measure })}
              >
                {t(MEASURE_LABEL[measure])}
              </button>
            ))}
          </div>
        </div>

        <div style={card}>
          <Switch t={t} value={value} onChange={onChange} />
        </div>

        <button type="button" style={{ ...chip, height: 30, width: '100%' }} onClick={onReset}>
          {t('appearanceReset')}
        </button>
      </div>
      {tip.node}
    </div>
  )
}
