/**
 * The two typography popovers that sit on the chapter bar.
 *
 * 「Aa」 is the quick one — 字号 + 行间距, what an author changes mid-sentence.
 * ⚙ is the full sheet: 字体 / 字号 / 行距 / 版心 / 首行缩进 / 恢复默认, i.e. the same
 * preferences 「设置 → 通用」 holds. Both write through `onChange`, which the panel
 * funnels into `saveAppearance`, so the two places can never disagree — there is no
 * second copy of the state and no save button.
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
import { uiFont } from './styles'

/**
 * The seven `Aa` stops between 15 and 24.
 *
 * Deliberately not an arithmetic series: the default (17.5) has to be *on* the row,
 * otherwise the sheet opens with no chip pressed and looks like it lost the setting.
 */
const SIZE_STOPS: readonly number[] = [15, 16.5, 17.5, 19, 20.5, 22, 24]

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
  borderColor: 'var(--mt-accent)',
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
          title={`${size}px`}
          onClick={() => onChange({ readingSize: size })}
        >
          Aa
        </button>
      ))}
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

/** 「Aa」: 字号 + 行距 only — the two knobs worth reaching for without opening the sheet. */
export function SizeMenu({
  t,
  value,
  onChange,
}: {
  t: Translate
  value: Appearance
  onChange: (patch: Partial<Appearance>) => void
}): React.ReactElement {
  return (
    <div className="motai-menu motai-typo-panel" style={{ ...panel, width: 268 }} role="dialog" aria-label={t('sizeMenu')}>
      <div style={body}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ ...labelText, flex: '1 1 auto' }}>{t('appearanceReadingSize')}</span>
          <button
            type="button"
            style={tinyLink}
            onClick={() => onChange({ readingSize: DEFAULT_APPEARANCE.readingSize })}
          >
            {t('sizeDefault')}
          </button>
        </div>
        <SizeStops t={t} value={value} onChange={onChange} />
        <LineHeightSlider t={t} value={value} onChange={onChange} />
      </div>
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
            <button
              type="button"
              style={tinyLink}
              onClick={() => onChange({ readingSize: DEFAULT_APPEARANCE.readingSize })}
            >
              {t('sizeDefault')}
            </button>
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
                title={`≈ ${READING_MEASURE_EM[measure]} em`}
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
    </div>
  )
}
