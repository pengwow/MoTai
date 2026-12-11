/**
 * 制作台三个组件（索引 / 墙 / 检查器）共用的纯函数。
 *
 * 这里不碰 React，也不碰形态之外的业务：形态是数据，所以"第几镜""卡片上写什么"
 * 全靠传进来的 `ProductionForm`，不认任何具体形态。
 */
import type { ProdItem, ProductionForm, StaleReport } from '../../core/types'

export function parentOf(path: string): string {
  return path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : ''
}

export function leafOf(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1)
}

/**
 * `sh-007` / `007`：前缀来自形态，数字来自文件名。
 *
 * 文件名有两种写法：带前缀 `sh-001-破庙.md`，不带的 `001-归途.md`。数字永远是
 * 第一段（或前缀后面那一段）；认不出数字就整段文件名当标签，不猜。
 */
export function shotLabel(path: string, form: ProductionForm | null): string {
  const stem = leafOf(path).replace(/\.[^.]+$/, '')
  const serial = stem.split('-').find((part) => /^\d+$/.test(part))
  if (serial === undefined) return stem
  return form?.prefix ? `${form.prefix}-${serial}` : serial
}

export function firstLine(body: string): string {
  const line = body.split('\n').find((row) => row.trim().length > 0) ?? ''
  return line.trim()
}

export function assetIdsOf(fields: Record<string, string>): string[] {
  return (fields.assets ?? '')
    .split(/[,，\s]+/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
}

/** 卡片底部那行字：形态指定的 `card` 字段，空了退回标题。 */
export function cardCaption(item: ProdItem, form: ProductionForm): string {
  const picked = form.card
    .map((key) => item.fields[key])
    .filter((value): value is string => typeof value === 'string' && value.trim().length > 0)
  if (picked.length > 0) return picked.join(' · ')
  return item.title
}

export interface SceneGroup {
  /** 条目所在目录；根目录为空串。 */
  dir: string
  items: ProdItem[]
}

/** 按目录分组，保持条目原有顺序；空目录不出现。 */
export function groupItems(items: ProdItem[]): SceneGroup[] {
  const order: string[] = []
  const map = new Map<string, ProdItem[]>()
  for (const item of items) {
    const dir = parentOf(item.path)
    const bucket = map.get(dir)
    if (bucket) {
      bucket.push(item)
    } else {
      map.set(dir, [item])
      order.push(dir)
    }
  }
  return order.map((dir) => ({ dir, items: map.get(dir) ?? [] }))
}

/** 三段进度：已采纳 → 提示词 → 出片。没有执行器的形态只有第一段。 */
export function stepsOf(
  item: ProdItem,
  form: ProductionForm,
  stale: StaleReport | null,
): boolean[] {
  const approved = item.status === 'approved'
  if (!form.executor) return [approved]
  const coverage = stale?.coverage[item.path]
  return [approved, coverage?.prompt === true, coverage?.picked === true]
}

/** 主预览区：有选中的成片就放成片，否则按介质给个占位。 */
export function previewKind(form: ProductionForm): 'text' | 'image' | 'audio' | 'video' {
  return form.medium
}

/** 成片可播放吗？`placeholder` 的假产物只显示角标。 */
export function frameOf(stale: StaleReport | null, path: string): string | null {
  return stale?.coverage[path]?.frame ?? null
}

/**
 * 出处的人话标题：`chapters/vol-01/ch-0003-铜牌.md` → `铜牌`。
 *
 * 只剥目录、扩展名和 `ch-0003-` 前缀；剥不出名字就退回文件名，不猜章节语义。
 */
export function sourceLabel(path: string): string {
  const file = path.slice(path.lastIndexOf('/') + 1).replace(/\.md$/i, '')
  const named = file.replace(/^ch-\d+-/, '')
  return named.length > 0 ? named : file
}
