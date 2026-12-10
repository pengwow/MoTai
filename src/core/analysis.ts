/**
 * The AI analysis pass, pure half (design: docs/specs/…-layer-analysis-design.md).
 *
 * Shared by the Host and the Client, so nothing here may import Node built-ins or
 * touch the disk: hashing, copying snapshots and writing manifests live in
 * `core/service.ts`. This file only answers three questions —
 *
 * 1. which chapters does this layer still need (`scopeBatch`)?
 * 2. where does an AI-maintained block start and end (`scanAutoRegion`)?
 * 3. what does applying one staged document do to one target (`spliceAutoRegion`)?
 *
 * The third is the whole safety story of the feature: the Agent may rewrite the
 * block, and everything outside the markers is preserved byte for byte.
 */
import type {
  AnalysisDepth,
  AnalysisLayer,
  AnalysisManifest,
  AnalysisStagedKind,
} from './types'


/**
 * Where the pass keeps its derived data. Declared here rather than in `layout.ts`
 * because the Client renders these paths, and `layout.ts` imports `node:path`.
 * `.motai/` is the private area every layout generation shares; deleting this whole
 * directory is always safe.
 */
export const ANALYSIS_DIR = '.motai/analysis'
export const ANALYSIS_EXTRACT_DIR = `${ANALYSIS_DIR}/extract`
export const ANALYSIS_RUNS_DIR = `${ANALYSIS_DIR}/runs`
export const ANALYSIS_MANIFEST_FILE = `${ANALYSIS_DIR}/manifest.json`
export const ANALYSIS_RUN_META = 'run.json'
export const ANALYSIS_PENDING = 'pending.txt'
export const ANALYSIS_REPORT = 'report.md'
export const ANALYSIS_STAGED_DIR = 'files'
export const ANALYSIS_SNAPSHOT_DIR = 'chapters'

export const AUTO_BEGIN = '<!-- motai:auto:begin -->'
export const AUTO_END = '<!-- motai:auto:end -->'
/** Heading the first application puts above the block, in books that have none yet. */
export const AUTO_HEADING = '## 识别补充'

/** Chapters per run. Small enough to finish in one turn, large enough to be worth it. */
export const ANALYSIS_BATCH = 20

/** Above this many table cells a line diff is not worth the wait; fall back to counts. */
const MAX_DIFF_CELLS = 400_000

const RUN_ID_PATTERN = /^[0-9a-z][0-9a-z-]{5,39}$/

export const ANALYSIS_LAYERS: readonly AnalysisLayer[] = [
  'world',
  'cast',
  'plot',
  'beats',
  'state',
]

export function isAnalysisLayer(value: unknown): value is AnalysisLayer {
  return typeof value === 'string' && (ANALYSIS_LAYERS as readonly string[]).includes(value)
}

/* --------------------------------- paths ---------------------------------- */

/** `chapters/vol-01/ch-0007-x.md` → `vol-01/ch-0007-x.md` (kept under the same volume). */
export function chapterKey(chapterId: string): string {
  const prefix = 'chapters/'
  return chapterId.startsWith(prefix) ? chapterId.slice(prefix.length) : chapterId
}

/** Where one chapter's card lives, mirroring the chapter path. Book-relative. */
export function analysisExtractRelPath(chapterId: string): string {
  return `${ANALYSIS_DIR}/extract/${chapterKey(chapterId)}`
}

/** Where a run's own directory lives, relative to the book. */
export function analysisRunRelPath(runId: string): string {
  if (!RUN_ID_PATTERN.test(runId)) throw new Error(`invalid run id: ${runId}`)
  return `${ANALYSIS_DIR}/runs/${runId}`
}

/** The frozen copy of a chapter that one run reads. */
export function analysisSnapshotRelPath(runId: string, chapterId: string): string {
  return `${analysisRunRelPath(runId)}/chapters/${chapterKey(chapterId)}`
}

/** A staged document mirrors its target: `files/cast/char-0001.md`. */
export function analysisStagedRelPath(runId: string, docPath: string): string {
  return `${analysisRunRelPath(runId)}/files/${docPath}`
}

/* ------------------------------ live progress ----------------------------- */

/**
 * In-memory progress of one analysis run, fed by the Session's own events.
 *
 * The disk answers "what has landed"; an Agent that writes twenty cards in one
 * bash script makes that answer jump from 0 to 20, which is why the panel used to
 * look fake. These fields answer "what did it touch", so the running line can say
 * "reading chapter 7" or "writing cast/char-0010.md" while it happens.
 *
 * Kept pure and out of the Host so the event shapes can be exercised without a
 * Session: `applyAnalysisEvent` is the whole state machine.
 */
export interface AnalysisLiveState {
  /** Chapter keys (`vol-01/ch-0007-….md`) whose snapshot was read in this run. */
  reads: string[]
  /** Chapter keys whose card was written in this run. */
  cards: string[]
  /** Staged documents written in this run (`cast/char-0010.md`). */
  staged: string[]
  /** Chapter being read now (last `read`), by title. */
  readNow: string | null
  /** Staged document written last (book-relative), or null. */
  writingNow: string | null
  /** Last thing the Agent said, trimmed to one short line. */
  line: string | null
  /** This run has written `report.md`. */
  report: boolean
  /** Epoch ms of the last event applied. */
  updatedAt: number
  /** Epoch ms of the last model-stream frame (set by the Host, not here). */
  streamingAt: number
}

export const EMPTY_LIVE: AnalysisLiveState = {
  reads: [],
  cards: [],
  staged: [],
  readNow: null,
  writingNow: null,
  line: null,
  report: false,
  updatedAt: 0,
  streamingAt: 0,
}

/** The part of a Session event this reducer reads; structural, no Host types. */
export interface AnalysisEventLike {
  type?: string
  time?: number
  data?: Record<string, unknown>
}

export interface AnalysisRunShape {
  runId: string
  chapters: ReadonlyArray<{ id: string; title: string }>
}

const READ_TOOLS = new Set(['read', 'read_file'])
const WRITE_TOOLS = new Set(['write', 'write_file', 'edit', 'multi_edit'])

/** Flatten the text blocks of a message; tool-call blocks are ignored. */
function textOfMessage(message: unknown): string {
  if (message === null || typeof message !== 'object') return ''
  const content = (message as { content?: unknown }).content
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  let text = ''
  for (const part of content) {
    if (part === null || typeof part !== 'object') continue
    const block = part as { type?: unknown; text?: unknown }
    if (block.type === 'text' && typeof block.text === 'string') text += block.text
  }
  return text
}

/** Tool arguments arrive as a JSON string; a malformed one must not throw. */
function argsOf(raw: unknown): Record<string, unknown> {
  if (typeof raw !== 'string' || raw.length === 0) return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    return parsed !== null && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

/** What follows `marker` in `path` (absolute or book-relative), or null. */
function tailAfter(path: string, marker: string): string | null {
  const normalized = path.replaceAll('\\', '/')
  const at = normalized.indexOf(marker)
  return at < 0 ? null : normalized.slice(at + marker.length)
}

function pushOnce(list: readonly string[], value: string): string[] {
  return list.includes(value) ? list as string[] : [...list, value]
}

/**
 * Fold one Session event into the run's live state.
 *
 * Only tool calls and what the Agent says are read: bash scripts are recorded as
 * activity but not parsed — the same command will be written differently next
 * time, and guessing inside it would be a new lie.
 */
export function applyAnalysisEvent(
  state: AnalysisLiveState,
  event: AnalysisEventLike,
  run: AnalysisRunShape,
): AnalysisLiveState {
  const type = typeof event.type === 'string' ? event.type : ''
  const time = typeof event.time === 'number' ? event.time : Date.now()
  const data = event.data ?? {}
  if (type === 'tool/call') {
    const name = typeof data.name === 'string' ? data.name : ''
    const args = argsOf(data.arguments)
    const path =
      typeof args.file_path === 'string'
        ? args.file_path
        : typeof args.path === 'string'
          ? args.path
          : ''
    const runDir = analysisRunRelPath(run.runId)
    if (path.length > 0 && READ_TOOLS.has(name)) {
      const key = tailAfter(path, `${runDir}/${ANALYSIS_SNAPSHOT_DIR}/`)
      const chapter = key === null ? undefined : run.chapters.find((entry) => chapterKey(entry.id) === key)
      if (key !== null && chapter !== undefined) {
        return { ...state, reads: pushOnce(state.reads, key), readNow: chapter.title, updatedAt: time }
      }
    }
    if (path.length > 0 && WRITE_TOOLS.has(name)) {
      const card = tailAfter(path, `${ANALYSIS_EXTRACT_DIR}/`)
      const cardChapter = card === null ? undefined : run.chapters.find((entry) => chapterKey(entry.id) === card)
      if (card !== null && cardChapter !== undefined) {
        return { ...state, cards: pushOnce(state.cards, card), updatedAt: time }
      }
      if (path.endsWith(`${runDir}/${ANALYSIS_REPORT}`)) {
        return { ...state, report: true, updatedAt: time }
      }
      const staged = tailAfter(path, `${runDir}/${ANALYSIS_STAGED_DIR}/`)
      if (staged !== null && staged.toLowerCase().endsWith('.md')) {
        return { ...state, staged: pushOnce(state.staged, staged), writingNow: staged, updatedAt: time }
      }
    }
    // Any other tool call is still evidence that the run is alive.
    return { ...state, updatedAt: time }
  }
  if (type === 'assistant/message') {
    const said = textOfMessage(data.message).trim()
    return {
      ...state,
      updatedAt: time,
      line: said.length > 0 ? said.slice(0, 200) : state.line,
    }
  }
  if (type === 'turn/start' || type === 'turn/end') return { ...state, updatedAt: time }
  return state
}

/* ------------------------------ auto region ------------------------------- */

export interface AutoRegion {
  /** Offset of the line that starts the block. */
  begin: number
  /** Offset just past the line that ends the block. */
  end: number
  /** Everything between the two marker lines, markers excluded. */
  inner: string
}

export type AutoRegionScan =
  | { kind: 'none' }
  | { kind: 'one'; region: AutoRegion }
  | { kind: 'broken'; reason: 'multiple' | 'unterminated' }

/**
 * Find the AI-maintained block.
 *
 * A document without one is normal (the templates ship without markers); two
 * blocks, or a begin without an end, means the file was hand-edited into a shape
 * the merge cannot reason about, so the caller must refuse to touch it.
 */
export function scanAutoRegion(content: string): AutoRegionScan {
  const begins: number[] = []
  let index = 0
  for (;;) {
    const found = content.indexOf(AUTO_BEGIN, index)
    if (found === -1) break
    begins.push(found)
    index = found + AUTO_BEGIN.length
  }
  if (begins.length === 0) {
    return content.includes(AUTO_END) ? { kind: 'broken', reason: 'unterminated' } : { kind: 'none' }
  }
  if (begins.length > 1) return { kind: 'broken', reason: 'multiple' }
  const begin = begins[0]!
  const end = content.indexOf(AUTO_END, begin + AUTO_BEGIN.length)
  if (end === -1) return { kind: 'broken', reason: 'unterminated' }
  const innerStart = begin + AUTO_BEGIN.length
  return {
    kind: 'one',
    region: {
      begin,
      end: end + AUTO_END.length,
      inner: content.slice(innerStart, end),
    },
  }
}

/** `(本轮无新增)` and friends are content too: only the blank padding is stripped. */
function normalizeInner(inner: string): string {
  return inner.replace(/^[ \t]*\r?\n/, '').replace(/\r?\n[ \t]*$/, '')
}

function block(inner: string): string {
  const body = normalizeInner(inner)
  return body.length === 0
    ? `${AUTO_BEGIN}\n${AUTO_END}`
    : `${AUTO_BEGIN}\n${body}\n${AUTO_END}`
}

export interface SpliceResult {
  content: string
  kind: Extract<AnalysisStagedKind, 'create' | 'update' | 'noop' | 'invalid'>
  /** Lines added inside the block (or the whole file, when creating). */
  added: number
  removed: number
}

/**
 * Write one staged document into one target.
 *
 * Rules (design §6):
 * - target is empty → the staged file becomes the file (`create`)
 * - target has a block → only its inner text is replaced (`update` / `noop`)
 * - target has no block → the block is appended under `## 识别补充` (`update`)
 * - staged has no block, or either side is malformed → `invalid`, target untouched
 */
export function spliceAutoRegion(target: string, staged: string): SpliceResult {
  const scanned = scanAutoRegion(staged)
  if (scanned.kind !== 'one') {
    return { content: target, kind: 'invalid', added: 0, removed: 0 }
  }
  const stagedInner = normalizeInner(scanned.region.inner)

  if (target.trim().length === 0) {
    return {
      content: staged,
      kind: 'create',
      ...lineChanges('', staged),
    }
  }

  const current = scanAutoRegion(target)
  if (current.kind === 'broken') {
    return { content: target, kind: 'invalid', added: 0, removed: 0 }
  }
  if (current.kind === 'one') {
    const next =
      target.slice(0, current.region.begin + AUTO_BEGIN.length) +
      `\n${stagedInner}\n` +
      target.slice(current.region.end - AUTO_END.length)
    if (next === target) return { content: target, kind: 'noop', added: 0, removed: 0 }
    return {
      content: next,
      kind: 'update',
      ...lineChanges(current.region.inner, stagedInner),
    }
  }

  // No block yet: append one. The heading is what a reader sees in the editor; the
  // markers are what the next application keys off.
  const tail = target.endsWith('\n') ? '' : '\n'
  const next = `${target}${tail}\n${AUTO_HEADING}\n\n${block(stagedInner)}\n`
  return { content: next, kind: 'update', ...lineChanges('', stagedInner) }
}

/** Line-level `added` / `removed`, enough for a `+12 −3` badge. */
export function lineChanges(before: string, after: string): { added: number; removed: number } {
  if (before === after) return { added: 0, removed: 0 }
  const left = before.length === 0 ? [] : before.split('\n')
  const right = after.length === 0 ? [] : after.split('\n')
  if (left.length === 0) return { added: right.length, removed: 0 }
  if (right.length === 0) return { added: 0, removed: left.length }
  if (left.length * right.length > MAX_DIFF_CELLS) {
    return { added: right.length, removed: left.length }
  }

  // Rolling LCS rows: two `Int32Array`s instead of a full table.
  let previous = new Int32Array(right.length + 1)
  let current = new Int32Array(right.length + 1)
  for (let row = 1; row <= left.length; row += 1) {
    for (let column = 1; column <= right.length; column += 1) {
      current[column] =
        left[row - 1] === right[column - 1]
          ? previous[column - 1]! + 1
          : Math.max(previous[column]!, current[column - 1]!)
    }
    const swap = previous
    previous = current
    current = swap
    current.fill(0)
  }
  const kept = previous[right.length]!
  return { added: right.length - kept, removed: left.length - kept }
}

export interface DiffRow {
  kind: 'same' | 'add' | 'del'
  text: string
}

/**
 * Full line diff for the review pane.
 *
 * `lineChanges` only answers "how many"; the author also wants to see which lines.
 * Same table and same cap, so the two stay consistent about when they give up.
 */
export function lineDiff(before: string, after: string): DiffRow[] {
  const left = before.length === 0 ? [] : before.split('\n')
  const right = after.length === 0 ? [] : after.split('\n')
  if (left.length * right.length > MAX_DIFF_CELLS) {
    return [
      ...left.map((text): DiffRow => ({ kind: 'del', text })),
      ...right.map((text): DiffRow => ({ kind: 'add', text })),
    ]
  }

  const width = right.length + 1
  const table = new Int32Array((left.length + 1) * width)
  for (let row = left.length - 1; row >= 0; row -= 1) {
    for (let column = right.length - 1; column >= 0; column -= 1) {
      table[row * width + column] =
        left[row] === right[column]
          ? table[(row + 1) * width + column + 1]! + 1
          : Math.max(table[(row + 1) * width + column]!, table[row * width + column + 1]!)
    }
  }

  const rows: DiffRow[] = []
  let row = 0
  let column = 0
  while (row < left.length && column < right.length) {
    if (left[row] === right[column]) {
      rows.push({ kind: 'same', text: left[row]! })
      row += 1
      column += 1
    } else if (table[(row + 1) * width + column]! >= table[row * width + column + 1]!) {
      rows.push({ kind: 'del', text: left[row]! })
      row += 1
    } else {
      rows.push({ kind: 'add', text: right[column]! })
      column += 1
    }
  }
  while (row < left.length) {
    rows.push({ kind: 'del', text: left[row]! })
    row += 1
  }
  while (column < right.length) {
    rows.push({ kind: 'add', text: right[column]! })
    column += 1
  }
  return rows
}

/* --------------------------------- scope ---------------------------------- */

export interface ScopeChapter {
  id: string
  volume: string
  words: number
  hash: string
}

export interface ScopeInput {
  /** Whole book, in reading order. */
  chapters: readonly ScopeChapter[]
  /** `manifest.chapters`: the extract cards that already exist. */
  extracts: Readonly<Record<string, { hash: string; depth: AnalysisDepth }>>
  /** `manifest.coverage[layer].chapters`: chapter id → hash at apply time. */
  coverage: Readonly<Record<string, string>>
  /** Chapter id → beats path, only for the chapters whose beats file exists. */
  beats: Readonly<Record<string, string>>
  layer: AnalysisLayer
  volume?: string | null
  depth: AnalysisDepth
  overwriteBeats?: boolean
  limit?: number
}

export interface ScopeBatch {
  /** The chapters this run reads or assembles, in order. */
  batch: Array<{ id: string; words: number; hash: string }>
  /** Of those, the ones whose card must be written now. */
  extract: string[]
  /** Of those, the ones whose existing card is valid and can be reused. */
  reuse: string[]
}

/** Whether a card can stand in for reading the chapter again, at the requested depth. */
function cardIsUsable(
  card: { hash: string; depth: AnalysisDepth } | undefined,
  hash: string,
  depth: AnalysisDepth,
): boolean {
  if (!card || card.hash !== hash) return false
  return depth === 'standard' || card.depth === 'deep'
}

/**
 * Which chapters this layer still has work for.
 *
 * The unit of progress is the layer, not the extract cache: a chapter covered by
 * `plot` is still pending for `cast`, but its card is reused, so the second layer
 * costs assembly only. A chapter whose text changed is pending again for every
 * layer, because both its card and every summary built from it are stale.
 */
export function scopeBatch(input: ScopeInput): ScopeBatch {
  const limit = Math.max(1, Math.trunc(input.limit ?? ANALYSIS_BATCH))
  const batch: ScopeBatch['batch'] = []
  const extract: string[] = []
  const reuse: string[] = []

  for (const chapter of input.chapters) {
    if (batch.length >= limit) break
    if (input.volume && chapter.volume !== input.volume) continue

    const coveredHash = input.coverage[chapter.id]
    const covered = coveredHash !== undefined && coveredHash === chapter.hash
    const beatsMissing = input.beats[chapter.id] === undefined

    const pending =
      input.layer === 'beats'
        ? beatsMissing || input.overwriteBeats === true
        : !covered
    if (!pending) continue

    batch.push({ id: chapter.id, words: chapter.words, hash: chapter.hash })
    if (input.layer === 'beats') continue
    if (cardIsUsable(input.extracts[chapter.id], chapter.hash, input.depth)) {
      reuse.push(chapter.id)
    } else {
      extract.push(chapter.id)
    }
  }

  return { batch, extract, reuse }
}

/** Per-layer counts for the tab header and the disabled state of 「识别」. */
export function coverageOf(
  chapters: ReadonlyArray<{ id: string; hash: string }>,
  manifest: AnalysisManifest,
  layer: AnalysisLayer,
  beats: Readonly<Record<string, string>> = {},
  overwriteBeats = false,
): { covered: number; pending: number; total: number } {
  const coverage = manifest.coverage[layer]?.chapters ?? {}
  let covered = 0
  for (const chapter of chapters) {
    if (layer === 'beats') {
      if (beats[chapter.id] !== undefined) covered += 1
    } else if (coverage[chapter.id] === chapter.hash) {
      covered += 1
    }
  }
  const pending = layer === 'beats' && overwriteBeats ? chapters.length : chapters.length - covered
  return { covered, pending, total: chapters.length }
}
