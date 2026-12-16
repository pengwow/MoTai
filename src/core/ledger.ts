/**
 * The daily word ledger.
 *
 * MoTai used to know only each chapter's *current* word count and last write time,
 * which is enough to say "12 minutes ago" but not "how much did I write today".
 * This module keeps one small map — local calendar day → net words written that
 * day — and derives every number the shelf's writing cards show from it.
 *
 * Rules that keep the numbers traceable:
 *   - A day's value is the sum of (new words − previous words) over every chapter
 *     whose text changed on that day. Editing a typo down does not inflate the day.
 *   - A brand-new chapter or a first scan contributes nothing: there is no previous
 *     count to subtract, so imported or pre-existing text is not "written today".
 *   - Values may go negative when more is cut than added; readers clamp at 0 and a
 *     day only counts toward the streak while its value is above 0.
 *   - Absent or broken ledger data reads as an empty ledger. Older libraries simply
 *     have no history yet; nothing here throws.
 *
 * Pure functions only: no I/O, no Host imports, safe to unit test.
 */
import type { ShelfWriting, WordLedger } from './types'

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/
/** How far back the year map reaches: 53 Monday-first columns × 7 days. */
export const YEAR_WEEKS = 53
const YEAR_DAYS = YEAR_WEEKS * 7

/** Local calendar day, `YYYY-MM-DD`. Local, not UTC: "today" must match the wall clock. */
export function dayKey(date: Date): string {
  const month = `${date.getMonth() + 1}`.padStart(2, '0')
  const day = `${date.getDate()}`.padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

/** Calendar arithmetic on local dates (avoids DST shifts landing on 23:00 the day before). */
function shiftDay(base: Date, offset: number): Date {
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + offset)
}

/**
 * Accept whatever was read from disk and keep only the entries that make sense.
 *
 * Anything else — `null`, an array, a string, keys that are not dates, values that
 * are not finite numbers — is dropped silently. Losing a corrupt ledger loses
 * history, never the shelf.
 */
export function normalizeLedger(raw: unknown): WordLedger {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const out: WordLedger = {}
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!DAY_RE.test(key)) continue
    const n = typeof value === 'number' ? value : Number(value)
    if (!Number.isFinite(n)) continue
    const rounded = Math.round(n)
    if (rounded === 0) continue
    out[key] = rounded
  }
  return out
}

/**
 * Add a day's net words. Returns the same object when there is nothing to record,
 * so callers can keep the state reference identical and skip a write.
 */
export function addWords(ledger: WordLedger, day: string, delta: number): WordLedger {
  if (!DAY_RE.test(day) || !Number.isFinite(delta)) return ledger
  const rounded = Math.round(delta)
  if (rounded === 0) return ledger
  const next = (ledger[day] ?? 0) + rounded
  const out = { ...ledger }
  if (next === 0) delete out[day]
  else out[day] = next
  return out
}

/** Net words on one day, never below 0 for display. */
export function dayWords(ledger: WordLedger, day: string): number {
  const n = ledger[day]
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.round(n) : 0
}

/** Day number since the epoch for a `YYYY-MM-DD` key, in UTC so dates are pure integers. */
function dayNumber(key: string): number {
  const [y, m, d] = key.split('-').map(Number)
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000)
}

/** Longest run of consecutive days with words > 0, and the run still alive right now. */
function streaks(ledger: WordLedger, todayKey: string, today: Date): { streak: number; longest: number } {
  const days = Object.keys(ledger)
    .filter((key) => dayWords(ledger, key) > 0)
    .map(dayNumber)
    .sort((a, b) => a - b)
  let longest = 0
  let run = 0
  let previous = Number.NaN
  for (const day of days) {
    run = day === previous + 1 ? run + 1 : 1
    if (run > longest) longest = run
    previous = day
  }
  // Today still empty? The streak through yesterday is alive — writing today extends it.
  let streak = 0
  const first = dayWords(ledger, todayKey) > 0 ? 0 : -1
  for (let offset = first; offset >= -100_000; offset -= 1) {
    if (dayWords(ledger, dayKey(shiftDay(today, offset))) > 0) streak += 1
    else break
  }
  return { streak, longest }
}

/**
 * Derive every number the shelf shows from the ledger and a "now".
 *
 * `now` is a parameter so tests can pin a calendar day; production passes `new Date()`.
 */
export function summarizeWriting(rawLedger: WordLedger, now: Date): ShelfWriting {
  const ledger = normalizeLedger(rawLedger)
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const todayKey = dayKey(today)

  // Rolling seven days ending today.
  const weekDays: string[] = []
  const weekWordsByDay: number[] = []
  for (let offset = 6; offset >= 0; offset -= 1) {
    const key = dayKey(shiftDay(today, -offset))
    weekDays.push(key)
    weekWordsByDay.push(dayWords(ledger, key))
  }

  // Monday through today.
  const mondayOffset = (today.getDay() + 6) % 7
  let weekWords = 0
  for (let offset = mondayOffset; offset >= 0; offset -= 1) {
    weekWords += dayWords(ledger, dayKey(shiftDay(today, -offset)))
  }

  const { streak, longest } = streaks(ledger, todayKey, today)

  // 53 Monday-first week columns ending with the current week; days after today stay 0.
  const yearStart = shiftDay(today, -mondayOffset - (YEAR_WEEKS - 1) * 7)
  const yearDays: string[] = []
  const yearWords: number[] = []
  let writtenDays = 0
  let yearTotal = 0
  for (let offset = 0; offset < YEAR_DAYS; offset += 1) {
    const date = shiftDay(yearStart, offset)
    const key = dayKey(date)
    const future = date.getTime() > today.getTime()
    const words = future ? 0 : dayWords(ledger, key)
    yearDays.push(key)
    yearWords.push(words)
    if (words > 0) {
      writtenDays += 1
      yearTotal += words
    }
  }

  const keys = Object.keys(ledger).filter((key) => dayWords(ledger, key) > 0).sort()
  return {
    today: dayWords(ledger, todayKey),
    yesterday: dayWords(ledger, dayKey(shiftDay(today, -1))),
    week: { days: weekDays, words: weekWordsByDay },
    streak,
    longest,
    weekWords,
    weekDays: mondayOffset + 1,
    year: { days: yearDays, words: yearWords },
    writtenDays,
    yearWords: yearTotal,
    since: keys[0] ?? null,
  }
}
