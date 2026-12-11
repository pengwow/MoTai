/**
 * 出处：一条制作条目"来自书里哪一篇的第几段"，以及那段文字有没有被改过。
 *
 * 判定只看**段落指纹**，不看段号也不看字符偏移——上面插一段、删一段，指纹照样
 * 对得上；真改了字才对不上。所以这个文件只做三件事：
 *
 *   1. `hashParagraph`：规范化文字 → 短哈希；
 *   2. `resolveSource`：四态（未改 / 被改过 / 找不到 / 文件不在）；
 *   3. `linkSource`：建条目时把"选中的文字"翻译成 路径 + 段号 + 指纹 + 引文。
 *
 * 指纹永远在这里算，客户端只提交"哪篇文档 + 选中的文字"。这样不会出现
 * "路径对、哈希错"的半坏条目。
 */
import { join } from 'node:path'
import type { BookRepo } from './repo'
import type { ItemSourceState, SourceKind } from './types'
import { invalid, notFound } from './errors'
import { assertSourcePath } from './layout'
import { sha8 } from './hash'
import { normalizeParagraph, paragraphsOf } from './paragraphs'

/** 四态与报告里的类型是同一份定义，这里只是转手。 */
export type { SourceKind, ItemSourceState as SourceState }

/** 条目上记的四件事；写盘时对应 frontmatter 四行。 */
export interface SourceRef {
  path: string
  hash: string
  /** 建立时的段号，只用于显示与跳转。 */
  para: number
  /** 建立时那段的前 40 字，指纹对不上时用来说明"原本是哪一段"。 */
  excerpt: string
}

/** 段落指纹：规范化后取短哈希，所以空白差异不算改动。 */
export function hashParagraph(text: string): string {
  return sha8(normalizeParagraph(text))
}

/**
 * 判定一条出处现在是什么状态。
 *
 * `raw` 为 `null` 表示原文文件读不到（删了、改名了、挪出书目录了）。
 */
export function resolveSource(
  ref: { hash: string; excerpt?: string; para?: number },
  raw: string | null,
): ItemSourceState {
  if (raw === null) return { kind: 'missing' }
  const list = paragraphsOf(raw)

  const same = list.find((paragraph) => hashParagraph(paragraph.text) === ref.hash)
  if (same) return { kind: 'fresh', index: same.index }

  // 指纹对不上：先看"记下的那一段"还在不在原位，再退到按引文全文找。
  // 原位判断只要"开头第一个字还对得上"——短段落（「甲。」改成「甲改了。」）也认得出；
  // 而删段之后那个位置换成了别的内容，开头对不上，就会走到 stale。
  const excerpt = ref.excerpt === undefined ? '' : normalizeParagraph(ref.excerpt)
  const probe = excerpt.slice(0, 12)
  const head = excerpt.slice(0, 1)
  const near = (text: string): boolean =>
    probe.length === 0 || text.includes(probe) || (head.length > 0 && text.startsWith(head))

  if (ref.para !== undefined) {
    const at = list.find((paragraph) => paragraph.index === ref.para)
    if (at !== undefined && near(at.text)) return { kind: 'edited', index: at.index }
  }
  const hit = probe.length === 0 ? undefined : list.find((paragraph) => paragraph.text.includes(probe))
  if (hit !== undefined) return { kind: 'edited', index: hit.index }
  return { kind: 'stale' }
}

export interface LinkDeps {
  repo: BookRepo
  /** 书目录（绝对路径）。 */
  root: string
}

/**
 * 把"选中的文字"翻译成一条出处。
 *
 * `para` 是客户端给的段号提示：命中且真的包含这段文字就用它，否则全文找第一段
 * 包含者——跨段选区因此稳定地落在**第一段**上，不会静默吞掉后半段。
 *
 * 找不到（文档不在、文字对不上）就抛错：宁可建不出条目，也不建一条没有出处的。
 */
export async function linkSource(
  deps: LinkDeps,
  from: { path: string; text: string; para?: number },
): Promise<SourceRef> {
  const path = assertSourcePath(from.path)
  const raw = await deps.repo.readText(join(deps.root, path)).catch(() => null)
  if (raw === null) throw notFound(`source not found: ${path}`)

  const wanted = normalizeParagraph(from.text)
  if (wanted.length === 0) throw invalid('source text is empty')

  const list = paragraphsOf(raw)
  const hinted = from.para === undefined ? undefined : list.find((item) => item.index === from.para)
  const hit =
    hinted !== undefined && hinted.text.includes(wanted)
      ? hinted
      : list.find((item) => item.text.includes(wanted))

  if (hit === undefined) throw notFound(`source text not found in ${path}`)

  return {
    path,
    hash: hashParagraph(hit.text),
    para: hit.index,
    excerpt: hit.text.slice(0, 40),
  }
}
