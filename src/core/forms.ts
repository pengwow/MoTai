/**
 * 形态模板（设计稿 §1.2）：一种输出形态就是一份**数据**，不是代码里的枚举。
 *
 * 这里只写死两样东西：
 *   - 4 个介质（text / image / audio / video）——它们决定卡片长什么样、预览区放什么、
 *     派发交给哪一类执行器；
 *   - 5 个字段类型（text / number / enum / assets / list）——界面认识它们就够了。
 *
 * 「短剧版 / 有声书 / 绘本」只是内置预设，新建时可选，存进 `production.json` 后就是
 * 一份快照。所以以后加「广播剧」「漫画分格」「推图文案」不用改代码，也不用发版。
 */
import type { Medium, ProductionForm, FormField, FieldKind } from './types'

/** 字段键：小写字母开头，允许数字与下划线，最长 24。 */
const FIELD_KEY = /^[a-z][a-z0-9_]{0,23}$/
export const FORM_NAME_MAX = 24
export const FORM_UNIT_MAX = 8
export const FORM_FIELDS_MAX = 16
export const FORM_CARD_MAX = 6

const MEDIA: readonly Medium[] = ['text', 'image', 'audio', 'video']
const KINDS: readonly FieldKind[] = ['text', 'number', 'enum', 'assets', 'list']

function text(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null
  const clean = value.trim()
  return clean.length === 0 || clean.length > max ? null : clean
}

function normalizeField(raw: unknown): FormField | null {
  if (!raw || typeof raw !== 'object') return null
  const value = raw as Record<string, unknown>
  const key = text(value.key, 24)
  const label = text(value.label, 12)
  if (key === null || !FIELD_KEY.test(key) || label === null) return null
  const kind = KINDS.find((item) => item === value.kind)
  if (kind === undefined) return null
  if (kind === 'enum') {
    const options = Array.isArray(value.options)
      ? value.options.filter((item): item is string => typeof item === 'string' && item.length > 0).slice(0, 24)
      : []
    if (options.length === 0) return null
    return { key, label, kind, options }
  }
  return { key, label, kind }
}

/**
 * 把任意 JSON 读成一份模板。读不出来返回 `null`——调用方按"只读 + 提示"处理，不猜。
 */
export function normalizeForm(raw: unknown): ProductionForm | null {
  if (!raw || typeof raw !== 'object') return null
  const value = raw as Record<string, unknown>
  const name = text(value.name, FORM_NAME_MAX)
  const unit = text(value.unit, FORM_UNIT_MAX)
  const medium = MEDIA.find((item) => item === value.medium)
  if (name === null || unit === null || medium === undefined) return null

  const prefixRaw = value.prefix
  const prefix = prefixRaw === null || prefixRaw === undefined
    ? null
    : typeof prefixRaw === 'string' && /^[a-z]{1,3}$/.test(prefixRaw)
      ? prefixRaw
      : null

  const fields = Array.isArray(value.fields)
    ? value.fields
        .slice(0, FORM_FIELDS_MAX)
        .map(normalizeField)
        .filter((field): field is FormField => field !== null)
    : []
  const keys = new Set(fields.map((field) => field.key))
  const card = Array.isArray(value.card)
    ? value.card.filter((key): key is string => typeof key === 'string' && keys.has(key)).slice(0, FORM_CARD_MAX)
    : []

  const executorRaw = value.executor
  let executor: ProductionForm['executor']
  if (executorRaw && typeof executorRaw === 'object') {
    const stage = (executorRaw as Record<string, unknown>).stage
    const exts = (executorRaw as Record<string, unknown>).outputExt
    const picked = stage === 'image' || stage === 'audio' || stage === 'video' ? stage : null
    if (picked !== null) {
      const outputExt = Array.isArray(exts)
        ? exts.filter((item): item is string => typeof item === 'string' && /^[a-z0-9]{1,5}$/.test(item)).slice(0, 6)
        : []
      executor = { stage: picked, outputExt }
    }
  }

  return {
    name,
    unit,
    prefix,
    medium,
    fields,
    card,
    ...(executor ? { executor } : {}),
  }
}

/* ------------------------------ 内置预设 ------------------------------ */

const VIDEO_DRAMA: ProductionForm = {
  name: '短剧版',
  unit: '镜',
  prefix: 'sh',
  medium: 'video',
  fields: [
    { key: 'size', label: '景别', kind: 'enum', options: ['特写', '近景', '中景', '全景', '远景'] },
    { key: 'move', label: '运镜', kind: 'enum', options: ['固定', '推', '拉', '摇', '移', '跟', '升降'] },
    { key: 'dur', label: '时长', kind: 'number' },
    { key: 'transition', label: '转场', kind: 'enum', options: ['硬切', '叠化', '淡入', '淡出'] },
    { key: 'dialogue', label: '台词', kind: 'text' },
    { key: 'sfx', label: '音效', kind: 'text' },
    { key: 'assets', label: '资产', kind: 'assets' },
  ],
  card: ['size', 'dur'],
  executor: { stage: 'video', outputExt: ['mp4', 'mov'] },
}

const AUDIOBOOK: ProductionForm = {
  name: '有声书',
  unit: '章',
  prefix: null,
  medium: 'audio',
  fields: [
    { key: 'voice', label: '音色', kind: 'text' },
    { key: 'dur', label: '时长', kind: 'number' },
  ],
  card: ['voice', 'dur'],
  executor: { stage: 'audio', outputExt: ['m4a', 'mp3', 'wav'] },
}

const PICTURE_BOOK: ProductionForm = {
  name: '绘本',
  unit: '页',
  prefix: 'p',
  medium: 'image',
  fields: [
    { key: 'layout', label: '版式', kind: 'enum', options: ['全页', '对开', '上横下竖', '留白'] },
    { key: 'bleed', label: '出血', kind: 'enum', options: ['否', '是'] },
    { key: 'textPos', label: '文字位置', kind: 'text' },
    { key: 'assets', label: '资产', kind: 'assets' },
  ],
  card: ['layout'],
  executor: { stage: 'image', outputExt: ['png', 'jpg'] },
}

/** 纯文本：默认形态。没有执行器——产品就是条目正文本身。 */
const PLAIN: ProductionForm = {
  name: '纯文本',
  unit: '段',
  prefix: null,
  medium: 'text',
  fields: [],
  card: [],
}

export const BUILTIN_FORM_IDS = ['plain', 'video-drama', 'audiobook', 'picturebook'] as const
export type BuiltinFormId = (typeof BUILTIN_FORM_IDS)[number]

export const BUILTIN_FORMS: Record<BuiltinFormId, ProductionForm> = {
  plain: PLAIN,
  'video-drama': VIDEO_DRAMA,
  audiobook: AUDIOBOOK,
  picturebook: PICTURE_BOOK,
}

/**
 * 0.2.x 的 `production.json` 只写了 `profile: 'video' | 'audiobook' | 'picturebook'`。
 * 老文件打开时按这张表换算成一份内置形态——这不是"猜"，是把已知的旧值读成新形状。
 * 换算过一次之后文件里就有整份 `form` 了（`listProductions` 会顺手写回）。
 */
const LEGACY_PROFILES: Record<string, BuiltinFormId> = {
  video: 'video-drama',
  audiobook: 'audiobook',
  picturebook: 'picturebook',
  plain: 'plain',
}

export function formFromProfile(raw: unknown): ProductionForm | null {
  if (typeof raw !== 'string') return null
  const key = LEGACY_PROFILES[raw]
  return key === undefined ? null : presetForm(key)
}

/** 新建时的预设列表（顺序即界面顺序）。 */
export const FORM_PRESETS: ReadonlyArray<{ id: BuiltinFormId; form: ProductionForm }> = [
  { id: 'video-drama', form: VIDEO_DRAMA },
  { id: 'audiobook', form: AUDIOBOOK },
  { id: 'picturebook', form: PICTURE_BOOK },
  { id: 'plain', form: PLAIN },
]

export function presetForm(id: string): ProductionForm | null {
  const key = BUILTIN_FORM_IDS.find((item) => item === id)
  return key === undefined ? null : { ...BUILTIN_FORMS[key] }
}

/** 空模板：用户想自己定义时从这里起步。 */
export function blankForm(): ProductionForm {
  return { name: '新形态', unit: '条', prefix: null, medium: 'text', fields: [], card: [] }
}

/** 卡片上显示哪几个字段（按 `card` 声明的顺序，认不出的跳过）。 */
export function cardFields(form: ProductionForm): FormField[] {
  return form.card
    .map((key) => form.fields.find((field) => field.key === key))
    .filter((field): field is FormField => field !== undefined)
}

/** 新建条目时的默认字段值。 */
export function defaultFields(form: ProductionForm): Record<string, string> {
  const out: Record<string, string> = {}
  for (const field of form.fields) {
    out[field.key] = field.kind === 'enum' && field.options?.length ? field.options[0]! : ''
  }
  return out
}

/** 条目的定位标签：`sh-001` / `p-003` / `001`。 */
export function itemLabel(form: ProductionForm, number: string, fallback: string): string {
  if (number.length === 0) return fallback
  return form.prefix ? `${form.prefix}-${number}` : number
}

/** 介质是否要交给执行器；纯文本不派发。 */
export function needsExecutor(form: ProductionForm): boolean {
  return form.executor !== undefined
}
