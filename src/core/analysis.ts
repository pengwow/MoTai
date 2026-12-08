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
import { ANALYSIS_DIR } from './layout'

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
function underChapters(chapterId: string): string {
  const prefix = 'chapters/'
  return chapterId.startsWith(prefix) ? chapterId.slice(prefix.length) : chapterId
}

/** Where one chapter's card lives, mirroring the chapter path. Book-relative. */
export function analysisExtractRelPath(chapterId: string): string {
  return `${ANALYSIS_DIR}/extract/${underChapters(chapterId)}`
}

/** Where a run's own directory lives, relative to the book. */
export function analysisRunRelPath(runId: string): string {
  if (!RUN_ID_PATTERN.test(runId)) throw new Error(`invalid run id: ${runId}`)
  return `${ANALYSIS_DIR}/runs/${runId}`
}

/** The frozen copy of a chapter that one run reads. */
export function analysisSnapshotRelPath(runId: string, chapterId: string): string {
  return `${analysisRunRelPath(runId)}/chapters/${underChapters(chapterId)}`
}

/** A staged document mirrors its target: `files/cast/char-0001.md`. */
export function analysisStagedRelPath(runId: string, docPath: string): string {
  return `${analysisRunRelPath(runId)}/files/${docPath}`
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
