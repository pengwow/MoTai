/**
 * Character-level diff for the selection-rewrite review.
 *
 * The review shows the old and the new passage side by side; without marks the
 * reader has to re-read both to find what actually changed. This splits the pair
 * into `same` / `ins` / `del` runs so the "改写后" column can highlight only the
 * new words and the "改写前" column only the dropped ones.
 *
 * Pure and browser-safe: keys off CJK/latin tokens, no Node built-ins.
 */
export type DiffKind = 'same' | 'ins' | 'del'

export interface DiffSegment {
  kind: DiffKind
  text: string
}

/** Token guard: an LCS table beyond this is not worth the wait, so the pair is replaced whole. */
const MAX_CELLS = 400_000

/** Latin/digit runs stay together; whitespace runs stay together; everything else is one token. */
function tokenize(text: string): string[] {
  const tokens: string[] = []
  let word = ''
  let space = ''
  const flushWord = (): void => {
    if (word.length > 0) {
      tokens.push(word)
      word = ''
    }
  }
  const flushSpace = (): void => {
    if (space.length > 0) {
      tokens.push(space)
      space = ''
    }
  }
  for (const char of text) {
    if (char === ' ' || char === '\n' || char === '\t' || char === '\u3000') {
      flushWord()
      space += char
      continue
    }
    flushSpace()
    if (/[A-Za-z0-9'’-]/.test(char)) {
      word += char
      continue
    }
    flushWord()
    tokens.push(char)
  }
  flushSpace()
  flushWord()
  return tokens
}

/**
 * Longest-common-subsequence table, computed on token arrays.
 * @param left - old tokens.
 * @param right - new tokens.
 * @returns `rows × cols` table with cell `(i,j)` = LCS length of `left[i:]`, `right[j:]`.
 */
function lcsTable(left: readonly string[], right: readonly string[]): Int32Array {
  const rows = left.length + 1
  const cols = right.length + 1
  const table = new Int32Array(rows * cols)
  for (let i = left.length - 1; i >= 0; i -= 1) {
    for (let j = right.length - 1; j >= 0; j -= 1) {
      table[i * cols + j] = left[i] === right[j]
        ? table[(i + 1) * cols + j + 1] + 1
        : Math.max(table[(i + 1) * cols + j], table[i * cols + j + 1])
    }
  }
  return table
}

/**
 * Diff two passages into same / inserted / deleted runs.
 *
 * Segments alternate kinds in reading order, so a renderer can walk them once and
 * put `same` + `del` in the old column and `same` + `ins` in the new one.
 * @param before - the selected text as it was sent.
 * @param after - the passage the session proposed.
 * @returns the runs; a pair too large to diff comes back as one delete plus one insert.
 */
export function diffSegments(before: string, after: string): DiffSegment[] {
  if (before === after) return after.length === 0 ? [] : [{ kind: 'same', text: after }]
  const left = tokenize(before)
  const right = tokenize(after)
  if (left.length * right.length > MAX_CELLS) {
    return [
      ...(before.length === 0 ? [] : [{ kind: 'del' as const, text: before }]),
      ...(after.length === 0 ? [] : [{ kind: 'ins' as const, text: after }]),
    ]
  }
  const cols = right.length + 1
  const table = lcsTable(left, right)
  const segments: DiffSegment[] = []
  const push = (kind: DiffKind, text: string): void => {
    if (text.length === 0) return
    const last = segments[segments.length - 1]
    if (last !== undefined && last.kind === kind) last.text += text
    else segments.push({ kind, text })
  }
  let i = 0
  let j = 0
  while (i < left.length && j < right.length) {
    if (left[i] === right[j]) {
      push('same', left[i] as string)
      i += 1
      j += 1
    } else if (table[(i + 1) * cols + j] >= table[i * cols + j + 1]) {
      push('del', left[i] as string)
      i += 1
    } else {
      push('ins', right[j] as string)
      j += 1
    }
  }
  while (i < left.length) {
    push('del', left[i] as string)
    i += 1
  }
  while (j < right.length) {
    push('ins', right[j] as string)
    j += 1
  }
  return segments
}

/**
 * Share of the old text that the new text keeps, 0–1. Used by the panel's summary
 * line ("改了 12%"); a token-level ratio is enough for that.
 * @param segments - diff output.
 * @param beforeLength - length of the old passage.
 * @returns kept share in the old passage.
 */
export function keptRatio(segments: readonly DiffSegment[], beforeLength: number): number {
  if (beforeLength === 0) return 0
  let kept = 0
  for (const segment of segments) if (segment.kind === 'same') kept += segment.text.length
  return kept / beforeLength
}
