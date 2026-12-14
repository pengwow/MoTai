/**
 * Settings → 通用: the device-local typography controls.
 *
 * Changes apply and persist immediately (they are local preferences, not library
 * settings), so this section has no save button of its own. The preview paragraph
 * uses the real `.motai-prose` rules, which is also what the editor and preview use.
 */
import * as React from 'react'
import type { CSSProperties } from 'react'
import {
  DEFAULT_APPEARANCE,
  READING_FONTS,
  READING_FONT_STACKS,
  READING_LINE_HEIGHTS,
  READING_MEASURE_EM,
  READING_MEASURES,
  READING_SIZE_MAX,
  READING_SIZE_MIN,
  READING_SIZE_STEP,
  UI_FONTS,
  UI_FONT_STACKS,
  UI_SIZES,
  type Appearance,
} from '../appearance'
import { useTranslate, type ClientContext } from '../ctx'
import { button, hint, label, metaText, row, spacer, uiFont } from '../styles'

/**
 * The chosen chip has to be inline: `button` already carries inline background and
 * colour, and an inline style wins over any class rule. A `[data-on]` rule in this
 * sheet looked right in review but never painted, so selection was invisible.
 */
const SEG_ON: CSSProperties = {
  background: 'var(--mt-accent)',
  color: 'var(--mt-on-accent)',
  // 整套 border，不单改 border-color：混用简写与 longhand 时，取消选中会把基础
  // 边框的颜色一起抹掉，退回浏览器默认的黑边（这一排看起来就比别处脏）。
  border: '1px solid transparent',
}

/** 示例那张纸的左右内边距（px），要跟 .motai-appearance-page 的 padding 对齐。 */
const SAMPLE_PAGE_PAD = 14

const APPEARANCE_CSS = `
.motai-appearance-seg { display: flex; gap: 4px; flex-wrap: wrap; }
.motai-appearance-range { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.motai-appearance-range input { width: min(210px, 100%); accent-color: var(--mt-accent); }

/*
 * 示例是**一张缩小的纸**：最宽一档 40em、按最大字号 24px 算合计 960px，控制列
 * 只有几百像素，不缩就三档全被裁成一样宽（切了像没生效）。
 *
 * 纸的宽度只由**版心**决定（宽 / 标准 / 窄），与当前字号无关：拖字号时纸不动，
 * 变的是里面文字的大小。缩放比同理只跟栏宽和最宽那一档有关——以前把比例算成
 * 栏宽 ÷（40em × 当前字号），字号一变大比例就变小，两者相乘正好抵消，示例原地
 * 不动；把字号也算进纸宽里，则拖字号整张纸跟着胀缩，同样看不出「字变大了」。
 */
.motai-set-field-wide { grid-template-columns: minmax(0, 1fr); }
/* 外面不再套一层框：里面那张纸就是示例本身，套两层框看起来像嵌了张卡片。 */
.motai-appearance-sample { margin: 0; padding: 2px 0; }
/* 一张纸：宽度在组件里按「版心 × 最大字号」写成 px，纸边让三档版心看得出差别。 */
.motai-appearance-page {
  margin: 0 auto;
  padding: 10px 14px;
  border-radius: 8px;
  border: 1px solid var(--mt-line-2);
  background: var(--mt-bg);
  font-size: var(--mt-body);
  line-height: var(--mt-lh);
  overflow: hidden;
}
.motai-appearance-page .motai-prose { max-width: none; margin: 0; }
.motai-appearance-page p { margin: 0; }
`

interface SegmentedProps<T extends string> {
  value: T
  options: readonly { value: T; label: string; fontFamily?: string }[]
  onChange: (value: T) => void
  ariaLabel: string
}

function Segmented<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
}: SegmentedProps<T>) {
  return (
    <div className="motai-appearance-seg" role="group" aria-label={ariaLabel}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          style={{
            ...button,
            ...(option.value === value ? SEG_ON : {}),
            ...(option.fontFamily ? { fontFamily: option.fontFamily } : {}),
          }}
          data-on={option.value === value ? '1' : '0'}
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

export interface AppearanceSectionProps {
  ctx: ClientContext
  value: Appearance
  onChange: (patch: Partial<Appearance>) => void
}

export function AppearanceSection({ ctx, value, onChange }: AppearanceSectionProps) {
  const t = useTranslate(ctx)
  /**
   * 示例的缩放比：栏宽 ÷「最宽一档的纸」，分母是 40em × 24px（最大字号）加内边距，
   * 一个**不随设置变**的常数。若把它换成当前字号，比例会随字号反向变化，字号和
   * 缩放相乘相消，示例看起来一动不动。
   *
   * 纸本身的宽度另算：版心 × 24px（见 pageWidth），跟当前字号无关——拖字号时
   * 纸不动，只有里面的字变大变小。
   */
  const sampleRef = React.useRef<HTMLDivElement | null>(null)
  const [sampleFit, setSampleFit] = React.useState(1)
  React.useLayoutEffect(() => {
    const element = sampleRef.current
    if (element === null) return
    const measure = (): void => {
      const style = getComputedStyle(element)
      const inner =
        element.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
      // 与 `.motai-appearance-page` 的左右 padding 和 1px 边框保持一致。
      const pageWidth = READING_MEASURE_EM.wide * READING_SIZE_MAX + SAMPLE_PAGE_PAD * 2 + 2
      setSampleFit(inner > 0 ? Math.min(1, inner / pageWidth) : 1)
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  const uiFontOptions = UI_FONTS.map((kind) => ({
    value: kind,
    label:
      kind === 'system'
        ? t('appearanceUiFontSystem')
        : kind === 'hei'
          ? t('appearanceUiFontHei')
          : t('appearanceUiFontSong'),
    fontFamily: UI_FONT_STACKS[kind],
  }))
  const uiSizeOptions = UI_SIZES.map((kind) => ({
    value: kind,
    label:
      kind === 'small'
        ? t('appearanceUiSizeSmall')
        : kind === 'standard'
          ? t('appearanceUiSizeStandard')
          : kind === 'large'
            ? t('appearanceUiSizeLarge')
            : t('appearanceUiSizeXLarge'),
  }))
  const readingFontOptions = READING_FONTS.map((kind) => ({
    value: kind,
    label:
      kind === 'song'
        ? t('appearanceReadingFontSong')
        : kind === 'hei'
          ? t('appearanceReadingFontHei')
          : kind === 'kai'
            ? t('appearanceReadingFontKai')
            : t('appearanceReadingFontFang'),
    fontFamily: READING_FONT_STACKS[kind],
  }))
  const lineOptions = READING_LINE_HEIGHTS.map((kind) => ({
    value: kind,
    label:
      kind === 'tight'
        ? t('appearanceLineTight')
        : kind === 'normal'
          ? t('appearanceLineNormal')
          : t('appearanceLineLoose'),
  }))
  const measureOptions = READING_MEASURES.map((kind) => ({
    value: kind,
    label:
      kind === 'narrow'
        ? t('appearanceMeasureNarrow')
        : kind === 'normal'
          ? t('appearanceMeasureNormal')
          : t('appearanceMeasureWide'),
  }))

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <style>{APPEARANCE_CSS}</style>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
        <span style={{ fontSize: uiFont(14), fontWeight: 600 }}>{t('settingsGeneral')}</span>
        <span style={hint}>{t('settingsGeneralHint')}</span>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="motai-set-field">
          <span style={label}>{t('appearanceUiFont')}</span>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <Segmented
              value={value.uiFont}
              options={uiFontOptions}
              onChange={(uiFont) => onChange({ uiFont })}
              ariaLabel={t('appearanceUiFont')}
            />
            <span
              style={{
                ...hint,
                fontFamily: UI_FONT_STACKS[value.uiFont],
                fontSize: uiFont(13),
                color: 'var(--mt-text-2)',
              }}
            >
              {t('appearanceUiPreview')}
            </span>
          </div>
        </div>

        <div className="motai-set-field">
          <span style={label}>{t('appearanceUiSize')}</span>
          <Segmented
            value={value.uiSize}
            options={uiSizeOptions}
            onChange={(uiSize) => onChange({ uiSize })}
            ariaLabel={t('appearanceUiSize')}
          />
        </div>

        <div className="motai-set-field">
          <span style={label}>{t('appearanceReadingFont')}</span>
          <Segmented
            value={value.readingFont}
            options={readingFontOptions}
            onChange={(readingFont) => onChange({ readingFont })}
            ariaLabel={t('appearanceReadingFont')}
          />
        </div>

        <div className="motai-set-field">
          <span style={label}>{t('appearanceReadingSize')}</span>
          <div className="motai-appearance-range">
            <input
              type="range"
              min={READING_SIZE_MIN}
              max={READING_SIZE_MAX}
              step={READING_SIZE_STEP}
              value={value.readingSize}
              onChange={(event) => onChange({ readingSize: Number(event.currentTarget.value) })}
              aria-label={t('appearanceReadingSize')}
            />
            <span style={metaText}>{value.readingSize.toFixed(1)} px</span>
          </div>
        </div>

        <div className="motai-set-field">
          <span style={label}>{t('appearanceReadingLineHeight')}</span>
          <Segmented
            value={value.readingLineHeight}
            options={lineOptions}
            onChange={(readingLineHeight) => onChange({ readingLineHeight })}
            ariaLabel={t('appearanceReadingLineHeight')}
          />
        </div>

        <div className="motai-set-field">
          <span style={label}>{t('appearanceReadingMeasure')}</span>
          <Segmented
            value={value.readingMeasure}
            options={measureOptions}
            onChange={(readingMeasure) => onChange({ readingMeasure })}
            ariaLabel={t('appearanceReadingMeasure')}
          />
        </div>

        <div className="motai-set-field">
          <span style={label}>{t('readingIndentOn')}</span>
          <label style={{ ...metaText, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <input
              type="checkbox"
              checked={value.readingIndent}
              onChange={(event) => onChange({ readingIndent: event.currentTarget.checked })}
              aria-label={t('readingIndentOn')}
            />
            {t('readingIndentHint')}
          </label>
        </div>

        {/* 示例占满整张卡片：留在原来那一行，但要多一点宽度，缩小的比例才不至于太小。 */}
        <div className="motai-set-field motai-set-field-wide">
          <span style={label}>{t('appearancePreview')}</span>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <div ref={sampleRef} className="motai-appearance-sample">
              <div style={sampleFit < 0.999 ? { zoom: sampleFit } : undefined}>
                <div
                  className="motai-appearance-page"
                  style={{ width: READING_MEASURE_EM[value.readingMeasure] * READING_SIZE_MAX }}
                >
                  <div className="motai-prose">
                    <p>{t('appearancePreviewText')}</p>
                  </div>
                </div>
              </div>
            </div>
            {sampleFit < 0.999 ? (
              <span style={{ ...hint, fontSize: uiFont(10.5) }}>{t('appearancePreviewFit')}</span>
            ) : null}
          </div>
        </div>

        <div style={{ ...row, alignItems: 'center' }}>
          <span style={hint}>{t('appearanceResetHint')}</span>
          <span style={spacer} />
          <button style={button} onClick={() => onChange(DEFAULT_APPEARANCE)}>
            {t('appearanceReset')}
          </button>
        </div>
      </div>
    </div>
  )
}
