/**
 * Per-device appearance preferences: interface and reading typography.
 *
 * These are deliberately local (`localStorage`) rather than library settings: a
 * font stack that exists on this Mac may be missing on another machine, and an
 * appearance choice is about the screen in front of the author, not about the
 * books. Nothing here touches the Host, the `.motai/state.json` settings or a
 * library backup.
 *
 * The module has no React runtime import: `appearanceStyle` only names the CSS
 * custom properties the panel root sets, so the smoke check can load it in Node.
 */
import type * as React from 'react'

export interface Appearance {
  uiFont: 'system' | 'hei' | 'song'
  uiSize: 'small' | 'standard' | 'large' | 'xlarge'
  readingFont: 'song' | 'hei' | 'kai' | 'fang'
  /** 15–24px, half-pixel steps. */
  readingSize: number
  readingLineHeight: 'tight' | 'normal' | 'loose'
  readingMeasure: 'narrow' | 'normal' | 'wide'
  /**
   * 书架上一本书的显示大小，百分比（70–160，默认 100）。
   *
   * 书架是一栏网格，卡片的宽度由「一栏至少多宽」决定，所以调它等于调每本书的
   * 那一格：100% 时一栏 220px，缩小就多排几本，放大就少排几本。封面的 3:4 比例
   * 跟卡片宽度走，所以只看这一项就能把整排书放大或缩小，不必再单独调图。
   */
  shelfScale: number
  /**
   * 正文首行缩进。
   *
   * It only paints: the file keeps its plain paragraphs, so turning this off never
   * rewrites a chapter. Off is for people who set the first line with spaces (or
   * write verse, where an indent would be wrong).
   */
  readingIndent: boolean
}

export const UI_FONTS = ['system', 'hei', 'song'] as const
export const UI_SIZES = ['small', 'standard', 'large', 'xlarge'] as const
export const READING_FONTS = ['song', 'hei', 'kai', 'fang'] as const
export const READING_LINE_HEIGHTS = ['tight', 'normal', 'loose'] as const
export const READING_MEASURES = ['narrow', 'normal', 'wide'] as const

/** 书架卡片大小的百分比范围；步长 5%，够粗也够细。 */
export const SHELF_SCALE_MIN = 70
export const SHELF_SCALE_MAX = 160
export const SHELF_SCALE_STEP = 5

/** The panel's UI face; the brand title keeps its own `--mt-serif`. */
export const UI_FONT_STACKS: Record<Appearance['uiFont'], string> = {
  system:
    'system-ui, -apple-system, "Hiragino Sans GB", "Heiti SC", "Noto Sans CJK SC", sans-serif',
  hei: '"PingFang SC", "Heiti SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif',
  song: '"Songti SC", "SimSun", "Noto Serif CJK SC", serif',
}

/** Reading faces for the manuscript editor and preview. */
export const READING_FONT_STACKS: Record<Appearance['readingFont'], string> = {
  song: '"Songti SC", "STSong", "Noto Serif CJK SC", "Source Han Serif SC", Georgia, serif',
  hei: 'system-ui, -apple-system, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif',
  kai: '"Kaiti SC", "STKaiti", "KaiTi", "Noto Serif CJK SC", serif',
  fang: '"FangSong", "STFangsong", "FangSong_GB2312", "Noto Serif CJK SC", serif',
}

export const UI_SIZE_PX: Record<Appearance['uiSize'], number> = {
  small: 13,
  standard: 14,
  large: 15.5,
  xlarge: 17,
}

export const READING_LINE_HEIGHT_VALUE: Record<Appearance['readingLineHeight'], number> = {
  tight: 1.8,
  normal: 2.05,
  loose: 2.3,
}

/** Expressed in `em` of the reading size, so "roughly N characters per line" holds. */
export const READING_MEASURE_EM: Record<Appearance['readingMeasure'], number> = {
  narrow: 31,
  normal: 34.5,
  wide: 40,
}

export const DEFAULT_APPEARANCE: Appearance = {
  uiFont: 'system',
  uiSize: 'standard',
  readingFont: 'song',
  readingSize: 17.5,
  readingLineHeight: 'normal',
  readingMeasure: 'normal',
  shelfScale: 100,
  readingIndent: true,
}

export const READING_SIZE_MIN = 15
export const READING_SIZE_MAX = 24
export const READING_SIZE_STEP = 0.5

const STORAGE_KEY = 'motai.appearance.v1'

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.find((entry) => entry === value) ?? fallback
}

function clampReadingSize(value: unknown): number {
  const raw = typeof value === 'number' && Number.isFinite(value) ? value : DEFAULT_APPEARANCE.readingSize
  const clamped = Math.min(READING_SIZE_MAX, Math.max(READING_SIZE_MIN, raw))
  return Math.round(clamped / READING_SIZE_STEP) * READING_SIZE_STEP
}

function clampShelfScale(value: unknown): number {
  const raw =
    typeof value === 'number' && Number.isFinite(value) ? value : DEFAULT_APPEARANCE.shelfScale
  const clamped = Math.min(SHELF_SCALE_MAX, Math.max(SHELF_SCALE_MIN, raw))
  return Math.round(clamped / SHELF_SCALE_STEP) * SHELF_SCALE_STEP
}

/** Accept only known enums and a bounded half-pixel reading size; everything else falls back. */
export function normalizeAppearance(raw: unknown): Appearance {
  const source = raw !== null && typeof raw === 'object' && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : {}
  return {
    uiFont: pick(source.uiFont, UI_FONTS, DEFAULT_APPEARANCE.uiFont),
    uiSize: pick(source.uiSize, UI_SIZES, DEFAULT_APPEARANCE.uiSize),
    readingFont: pick(source.readingFont, READING_FONTS, DEFAULT_APPEARANCE.readingFont),
    readingSize: clampReadingSize(source.readingSize),
    readingLineHeight: pick(
      source.readingLineHeight,
      READING_LINE_HEIGHTS,
      DEFAULT_APPEARANCE.readingLineHeight,
    ),
    readingMeasure: pick(source.readingMeasure, READING_MEASURES, DEFAULT_APPEARANCE.readingMeasure),
    shelfScale: clampShelfScale(source.shelfScale),
    readingIndent:
      typeof source.readingIndent === 'boolean' ? source.readingIndent : DEFAULT_APPEARANCE.readingIndent,
  }
}

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

/** Read the device's appearance; absent, corrupt or unavailable storage means defaults. */
export function readAppearance(): Appearance {
  let raw: unknown
  try {
    const stored = storage()?.getItem(STORAGE_KEY)
    raw = stored === null || stored === undefined ? undefined : JSON.parse(stored)
  } catch {
    raw = undefined
  }
  return normalizeAppearance(raw)
}

/** Merge one change into the stored appearance and return the normalized result. */
export function saveAppearance(patch: Partial<Appearance>): Appearance {
  const next = normalizeAppearance({ ...readAppearance(), ...patch })
  try {
    storage()?.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {
    // Private mode or a full quota: the in-memory state still drives this mount.
  }
  return next
}

/**
 * The CSS custom properties the panel root sets. The theme's `SHARED` block keeps
 * the same names as fallbacks, so an old client without this module still renders
 * the current typography.
 */
export function appearanceStyle(value: Appearance): React.CSSProperties {
  return {
    '--mt-ui-font': UI_FONT_STACKS[value.uiFont],
    '--mt-ui-size': `${UI_SIZE_PX[value.uiSize]}px`,
    '--mt-reading-font': READING_FONT_STACKS[value.readingFont],
    '--mt-body': `${value.readingSize}px`,
    '--mt-lh': String(READING_LINE_HEIGHT_VALUE[value.readingLineHeight]),
    '--mt-measure': `${READING_MEASURE_EM[value.readingMeasure]}em`,
    // 无量纲倍数：书架的 minmax 下限要拿它乘一个 px 值，带 % 会算不出来。
    '--mt-shelf-scale': String(value.shelfScale / 100),
    // 0 而不是 `none`：`text-indent` 不接受 `none`，认不出的值会让缩进回到初值。
    '--mt-indent': value.readingIndent ? '2em' : '0',
  } as React.CSSProperties
}
