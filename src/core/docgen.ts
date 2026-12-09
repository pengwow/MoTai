/**
 * Document generation: the pure half.
 *
 * The author fills any document of any layer from the rail: agent writes a **draft**
 * under `.motai/docgen/`, the panel previews it, and only 「应用」 touches the book.
 * Nothing here talks to the disk or a session — `service.ts` does that — so the rules
 * (paths, fence stripping, append composition, hashing) can be tested on their own.
 */
import { createHash } from 'node:crypto'
import { countWords } from './words'
import { BUILTIN_LAYER_HINTS, BUILTIN_LAYER_TITLES } from './layers'
import type { DocGenAction } from './types'

/** Metadata stored beside `<requestId>.md`; an orphan `.md` is not a draft. */
export interface DocGenMeta {
  requestId: string
  path: string
  action: DocGenAction
  /** sha1 of the target document when generation started. */
  base: string
  baseWords: number
  createdAt: string
}

export const DOCGEN_DIR = '.motai/docgen'
export const DOCGEN_TTL_MS = 24 * 60 * 60 * 1000
export const DOCGEN_STALL_MS = 3 * 60 * 1000
export const DOCGEN_MAX_BYTES = 256 * 1024
export const DOCGEN_INSTRUCTION_MAX = 500
export const DOCGEN_REQUEST_PATTERN = /^docgen-[a-z0-9]{8,12}$/

export function isDocGenAction(value: unknown): value is DocGenAction {
  return value === 'replace' || value === 'append'
}

/** `docgen-<10 lower-case base36 chars>`, short enough for a file name. */
export function newRequestId(random: () => string = () => Math.random().toString(36).slice(2)): string {
  const raw = `${random()}${random()}`.toLowerCase().replace(/[^a-z0-9]/g, '')
  return `docgen-${raw.slice(0, 10).padEnd(10, '0')}`
}

export function assertRequestId(value: string): string {
  if (!DOCGEN_REQUEST_PATTERN.test(value)) throw new Error(`invalid generation id: ${value}`)
  return value
}

export function draftPath(requestId: string, kind: 'md' | 'json'): string {
  return `${DOCGEN_DIR}/${assertRequestId(requestId)}.${kind}`
}

export function contentHash(content: string): string {
  return createHash('sha1').update(content, 'utf8').digest('hex')
}

/** Parse a metadata file; anything malformed is ignored rather than repaired. */
export function parseDraftMeta(raw: string | null): DocGenMeta | null {
  if (raw === null) return null
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return null
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null
  const record = data as Record<string, unknown>
  const requestId = typeof record.requestId === 'string' ? record.requestId : ''
  const path = typeof record.path === 'string' ? record.path : ''
  const createdAt = typeof record.createdAt === 'string' ? record.createdAt : ''
  const base = typeof record.base === 'string' ? record.base : ''
  const baseWords = typeof record.baseWords === 'number' ? record.baseWords : 0
  if (!DOCGEN_REQUEST_PATTERN.test(requestId)) return null
  if (path.length === 0 || createdAt.length === 0 || !isDocGenAction(record.action)) return null
  return {
    requestId,
    path,
    action: record.action,
    base,
    baseWords,
    createdAt,
  }
}

/**
 * Remove the code fence an agent sometimes wraps a whole document in.
 *
 * The prompt forbids it; this is the cheap second line of defence so one stray fence
 * does not become part of the author's document.
 */
export function unwrapFence(content: string): string {
  const clean = content.replace(/\r\n/g, '\n').trim()
  const fenced = /^```[^\n]*\n([\s\S]*?)\n?```$/.exec(clean)
  return (fenced?.[1] ?? clean).trim()
}

/**
 * Compose the final document.
 *
 * `replace` swaps the whole body; `append` keeps everything and adds the draft after a
 * blank line, so 「续写」 never rewrites a word the author already has.
 */
export function composeDraft(base: string, draft: string, action: DocGenAction): string {
  const body = unwrapFence(draft)
  if (action === 'replace') return `${body}\n`
  const head = base.replace(/\s+$/u, '')
  return head.length === 0 ? `${body}\n` : `${head}\n\n${body}\n`
}

/** Whether a draft older than the TTL should be swept. */
export function isExpired(createdAt: string, now: number = Date.now()): boolean {
  const created = Date.parse(createdAt)
  return Number.isNaN(created) || now - created > DOCGEN_TTL_MS
}

/** Everything the prompt needs, gathered by the Host so this stays pure. */
export interface DocGenPromptInput {
  bookTitle: string
  path: string
  layerId: string
  /** Custom layer title; `null` for a built-in one, whose name comes from the constants. */
  layerTitle: string | null
  layerHint: string
  action: DocGenAction
  instruction: string
  /** The target document's current Markdown. */
  current: string
  readme: string
  outline: string
  cast: string
  facts: string
  /** Absolute path of the draft the agent must write. */
  draftFile: string
}

const trimHead = (text: string, max: number): string =>
  text.length > max ? `${text.slice(0, max)}…` : text
const trimTail = (text: string, max: number): string =>
  text.length > max ? `…${text.slice(-max)}` : text

/**
 * The instruction for a document draft.
 *
 * Five sections in a fixed order: what to write, the author's requirement, the
 * material it may consult, the output discipline, and where to leave the draft.
 * 「续写」 gets the tail of the document (that is what it continues) while a whole
 * rewrite gets the head (that is where the shape is).
 */
export function buildDocPromptText(input: DocGenPromptInput): string {
  const titles = BUILTIN_LAYER_TITLES as Record<string, string>
  const hints = BUILTIN_LAYER_HINTS as Record<string, string>
  const layerTitle = input.layerTitle ?? titles[input.layerId] ?? input.layerId
  const layerHint = input.layerHint || hints[input.layerId] || ''
  const body = input.current
  const excerpt =
    input.action === 'append' && body.length > 7000
      ? `${body.slice(0, 2000)}\n…（中间略）…\n${body.slice(-4000)}`
      : body.slice(0, 6000)
  const lines = [
    `【文档生成】为《${input.bookTitle}》补一份文档`,
    '',
    `目标：${input.path}（${input.layerId}/ · ${layerTitle}${layerHint.length > 0 ? `：${layerHint}` : ''}）`,
    `动作：${
      input.action === 'replace'
        ? '整篇替换：用你写的内容替换现有正文'
        : '续写：把新内容追加到现有正文末尾，不改已有段落'
    }`,
    `当前字数：${countWords(body)}`,
    input.instruction.length > 0
      ? `需求：${input.instruction}`
      : '需求：作者没有写具体要求，请按这一层的用途和这份文档现有的体例，把它补完整。',
    '',
    '【参考材料】',
    '1. 这份文档现在的正文：',
    '<<<',
    excerpt.length > 0 ? excerpt : '（空）',
    '>>>',
  ]
  if (input.readme.length > 0) {
    lines.push('2. README 工程导航（前 1600 字）：', trimHead(input.readme, 1600))
  }
  if (input.outline.length > 0) {
    lines.push('3. 总纲（前 1200 字）：', trimHead(input.outline, 1200))
  }
  if (input.cast.length > 0) {
    lines.push('4. 人物索引（前 800 字）：', trimHead(input.cast, 800))
  }
  if (input.facts.length > 0) {
    lines.push('5. 已确立事实（末尾 800 字，最新在后）：', trimTail(input.facts, 800))
  }
  lines.push(
    '',
    '【输出要求】',
    '- 只写这份文档的 Markdown 正文：不要解释、不要总结、不要用 ``` 包住整篇。',
    '- 沿用现有标题层级、引用块、表格与列表体例；续写从末尾接着写，不重复已有段落。',
    '- 不编造与 README、总纲、人物索引、状态冲突的设定；拿不准的写 TODO。',
    '- 不要修改目标文档本身，也不要动其它文件。',
    '',
    `【落盘】用 write 工具把正文写到：${input.draftFile}`,
    '写完只回一行：已生成。',
  )
  return lines.join('\n')
}
