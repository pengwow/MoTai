/**
 * 形态模板（设计稿 §1.2）：声明一种输出形态的序列单元、字段、执行阶段与产物。
 *
 * 数据模型与执行器都不认识「视频」「绘本」这些名字，只认识 profile。加第四种
 * 形态（漫画分格、广播剧）＝在这里加一个对象 + 一个中间区渲染器，不动别处。
 *
 * 与 `types.ts` 一样，客户端也要 import，所以不得带任何 Node 内建。
 */
import type { ProfileId, TakeStage } from './types'

export type ProfileFieldKind = 'text' | 'number' | 'enum' | 'assets'

export interface ProfileField {
  /** frontmatter 里的键。 */
  key: string
  /** 界面直接用的中文标签。 */
  label: string
  kind: ProfileFieldKind
  /** `kind: 'enum'` 时的可选值，第一项为默认。 */
  options?: string[]
}

export interface Profile {
  id: ProfileId
  label: string
  /** 序列单元：视频=镜、有声书=章、绘本=页。 */
  unit: 'shot' | 'chapter' | 'page'
  stage: TakeStage
  /** 条目文件名的前缀（章用 null：沿用正文章名）。 */
  itemPrefix: 'sh' | 'p' | null
  fields: ProfileField[]
  /** 表格里显示哪些键，按顺序。 */
  columns: string[]
  /** 执行器未配 `timeoutMs` 时的默认值。 */
  timeoutMs: number
  /** 产物允许的扩展名。 */
  outputExt: string[]
}

const VIDEO: Profile = {
  id: 'video',
  label: '短剧版',
  unit: 'shot',
  stage: 'video',
  itemPrefix: 'sh',
  fields: [
    { key: 'size', label: '景别', kind: 'enum', options: ['特写', '近景', '中景', '全景', '远景'] },
    { key: 'move', label: '运镜', kind: 'enum', options: ['固定', '推', '拉', '摇', '移', '跟', '升降'] },
    { key: 'dur', label: '时长', kind: 'number' },
    { key: 'transition', label: '转场', kind: 'enum', options: ['硬切', '叠化', '淡入', '淡出'] },
    { key: 'dialogue', label: '台词', kind: 'text' },
    { key: 'sfx', label: '音效', kind: 'text' },
    { key: 'assets', label: '资产', kind: 'assets' },
  ],
  columns: ['size', 'move', 'dur'],
  timeoutMs: 15 * 60 * 1000,
  outputExt: ['mp4', 'mov'],
}

const AUDIOBOOK: Profile = {
  id: 'audiobook',
  label: '有声书',
  unit: 'chapter',
  stage: 'tts',
  itemPrefix: null,
  fields: [
    { key: 'voice', label: '音色', kind: 'text' },
    { key: 'dur', label: '时长', kind: 'number' },
  ],
  columns: ['voice', 'dur'],
  timeoutMs: 10 * 60 * 1000,
  outputExt: ['m4a', 'mp3', 'wav'],
}

const PICTUREBOOK: Profile = {
  id: 'picturebook',
  label: '绘本',
  unit: 'page',
  stage: 'image',
  itemPrefix: 'p',
  fields: [
    { key: 'layout', label: '版式', kind: 'enum', options: ['全页', '对开', '上横下竖', '留白'] },
    { key: 'bleed', label: '出血', kind: 'enum', options: ['否', '是'] },
    { key: 'textPos', label: '文字位置', kind: 'text' },
    { key: 'assets', label: '资产', kind: 'assets' },
  ],
  columns: ['layout', 'bleed'],
  timeoutMs: 5 * 60 * 1000,
  outputExt: ['png', 'jpg'],
}

export const PROFILES: Record<ProfileId, Profile> = {
  video: VIDEO,
  audiobook: AUDIOBOOK,
  picturebook: PICTUREBOOK,
}

export const PROFILE_IDS: readonly ProfileId[] = ['video', 'audiobook', 'picturebook']

/** 未知形态返回 `null`；调用方按"只读 + 提示升级"处理，不猜字段。 */
export function getProfile(id: string): Profile | null {
  return Object.prototype.hasOwnProperty.call(PROFILES, id) ? PROFILES[id as ProfileId] : null
}

/** 表头：三个固定列（编号/画面/状态）由渲染器自己加，这里只回 profile 声明的列。 */
export function profileColumns(profile: Profile): ProfileField[] {
  return profile.fields.filter((field) => profile.columns.includes(field.key))
}

/** 新建条目时的默认字段值。 */
export function defaultFields(profile: Profile): Record<string, string> {
  const out: Record<string, string> = {}
  for (const field of profile.fields) {
    out[field.key] = field.kind === 'enum' && field.options?.length ? field.options[0]! : ''
  }
  return out
}
