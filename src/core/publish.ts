/**
 * Publish desk: plan arithmetic, the chapter state machine, and the text a
 * platform actually receives. Pure functions only — the Host owns `publish.json`.
 *
 * The rule this file protects: the platform is the publisher, MoTai is the desk.
 * Nothing here talks to a network, and the schedule it computes is only advice for
 * the writer ("upload by …"), never an upload.
 */
import { createHash } from 'node:crypto'
import {
  PUBLISH_LOG_MAX,
  PUBLISH_MAX_EXCEPTIONS,
  PUBLISH_MAX_TAGS,
  type PublishChapterRecord,
  type PublishDoc,
  type PublishFlag,
  type PublishLogEntry,
  type PublishMilestones,
  type PublishPlan,
  type PublishPlatformBook,
  type PublishRetiredRecord,
  type PublishRules,
  type PublishState,
} from './types'
import { invalid } from './errors'

export const PUBLISH_FILE = 'publish.json'
export const PUBLISH_SCHEMA = 1
export const PUBLISH_DEFAULT_TIMEZONE = 'Asia/Shanghai'
export const PUBLISH_DEFAULT_START_HOUR = 12

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/
const HASH_RE = /^sha256:[0-9a-f]{64}$/

/* --------------------------------- defaults -------------------------------- */

export const DEFAULT_PUBLISH_RULES: PublishRules = {
  minWords: 2000,
  titleMax: 30,
  summaryMax: 500,
  tagsMax: 5,
  allowImages: false,
}

export const DEFAULT_PUBLISH_MILESTONES: PublishMilestones = {
  account: false,
  verified: false,
  contracted: false,
  bookCreated: false,
  listed: false,
}

export function defaultPublishPlan(now: Date, timezone = PUBLISH_DEFAULT_TIMEZONE): PublishPlan {
  const day = localDayOf(now, timezone)
  const startDay = addLocalDays(day, 1)
  return {
    enabled: true,
    timezone,
    startAt: zonedTimeToUtc(startDay, '12:00', timezone).toISOString(),
    cadence: { times: ['12:00'], chaptersPerSlot: 1, weekdays: [] },
    leadHours: 24,
    buffer: { target: 6, warnBelow: 3 },
    exceptions: [],
  }
}

export function defaultPublishDoc(now = new Date()): PublishDoc {
  return {
    schemaVersion: PUBLISH_SCHEMA,
    revision: 0,
    platform: 'fanqie',
    plan: defaultPublishPlan(now),
    platformBook: {
      category: '',
      platformTags: [],
      overrides: { title: null, summary: null },
      url: null,
      milestones: { ...DEFAULT_PUBLISH_MILESTONES },
    },
    rules: { ...DEFAULT_PUBLISH_RULES },
    chapters: {},
    retired: {},
    reminder: { enabled: false, time: '09:00', scheduleId: null },
    log: [],
  }
}

/* --------------------------------- time ---------------------------------- */

const formatterCache = new Map<string, Intl.DateTimeFormat>()

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  const known = formatterCache.get(timeZone)
  if (known) return known
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  })
  formatterCache.set(timeZone, formatter)
  return formatter
}

interface ZoneParts {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  second: number
}

export function partsInZone(date: Date, timeZone: string): ZoneParts {
  const parts: Record<string, string> = {}
  for (const part of formatterFor(timeZone).formatToParts(date)) {
    if (part.type !== 'literal') parts[part.type] = part.value
  }
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
  }
}

export function localDayOf(date: Date, timeZone: string): string {
  const parts = partsInZone(date, timeZone)
  return `${parts.year}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`
}

export function addLocalDays(day: string, delta: number): string {
  const [year, month, date] = day.split('-').map(Number)
  const next = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, (date ?? 1) + delta))
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, '0')}-${String(
    next.getUTCDate(),
  ).padStart(2, '0')}`
}

export function isoWeekday(day: string): number {
  const [year, month, date] = day.split('-').map(Number)
  const raw = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, date ?? 1)).getUTCDay()
  return raw === 0 ? 7 : raw
}

function zoneOffsetMs(date: Date, timeZone: string): number {
  const parts = partsInZone(date, timeZone)
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second)
  return asUtc - date.getTime()
}

/** Convert a wall-clock time in `timeZone` to the matching UTC instant. */
export function zonedTimeToUtc(day: string, time: string, timeZone: string): Date {
  const [year, month, date] = day.split('-').map(Number)
  const [hour, minute] = time.split(':').map(Number)
  const guess = Date.UTC(year ?? 1970, (month ?? 1) - 1, date ?? 1, hour ?? 0, minute ?? 0, 0, 0)
  let instant = guess - zoneOffsetMs(new Date(guess), timeZone)
  instant = guess - zoneOffsetMs(new Date(instant), timeZone)
  return new Date(instant)
}

export function isValidTime(value: unknown): value is string {
  return typeof value === 'string' && TIME_RE.test(value)
}

export function isValidDay(value: unknown): value is string {
  if (typeof value !== 'string' || !DAY_RE.test(value)) return false
  const [year, month, date] = value.split('-').map(Number)
  const at = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, date ?? 1))
  return at.getUTCFullYear() === year && at.getUTCMonth() + 1 === month && at.getUTCDate() === date
}

export function isValidTimezone(value: unknown): value is string {
  if (typeof value !== 'string' || value.length === 0 || value.length > 80) return false
  try {
    new Intl.DateTimeFormat('en', { timeZone: value })
    return true
  } catch {
    return false
  }
}

function parseInstant(value: unknown): Date | null {
  if (typeof value !== 'string' || value.length === 0) return null
  const at = new Date(value)
  return Number.isFinite(at.getTime()) ? at : null
}

function isoOrNull(value: unknown): string | null {
  const at = parseInstant(value)
  return at === null ? null : at.toISOString()
}

function minusHours(iso: string, hours: number): string {
  return new Date(new Date(iso).getTime() - hours * 3_600_000).toISOString()
}

/* -------------------------------- normalize -------------------------------- */

function text(value: unknown, max: number, fallback = ''): string {
  if (typeof value !== 'string') return fallback
  return value.replace(/\u0000/g, '').slice(0, max)
}

function flag(value: unknown, fallback = false): boolean {
  return typeof value === 'boolean' ? value : fallback
}

function count(value: unknown, min: number, max: number, fallback: number): number {
  const number = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : fallback
  return Math.max(min, Math.min(max, number))
}

function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}

export function normalizePlan(raw: unknown, base: PublishPlan): PublishPlan {
  const input = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const timezone = isValidTimezone(input.timezone) ? input.timezone : base.timezone
  const start = parseInstant(input.startAt)
  const cadenceRaw =
    input.cadence && typeof input.cadence === 'object'
      ? (input.cadence as Record<string, unknown>)
      : {}
  const times = [...new Set(list(cadenceRaw.times).filter(isValidTime))].sort().slice(0, 6)
  const weekdays = [
    ...new Set(
      list(cadenceRaw.weekdays)
        .map((value) => (typeof value === 'number' ? Math.round(value) : 0))
        .filter((value): value is number => value >= 1 && value <= 7),
    ),
  ].sort((a, b) => a - b)
  const chaptersPerSlot = count(cadenceRaw.chaptersPerSlot, 1, 10, base.cadence.chaptersPerSlot)
  const target = count(
    input.buffer && typeof input.buffer === 'object'
      ? (input.buffer as Record<string, unknown>).target
      : undefined,
    0,
    100,
    base.buffer.target,
  )
  const warnBelow = count(
    input.buffer && typeof input.buffer === 'object'
      ? (input.buffer as Record<string, unknown>).warnBelow
      : undefined,
    0,
    target,
    Math.min(base.buffer.warnBelow, target),
  )
  const exceptions = [
    ...new Set(list(input.exceptions).filter(isValidDay)),
  ]
    .sort()
    .slice(0, PUBLISH_MAX_EXCEPTIONS)
  return {
    enabled: flag(input.enabled, base.enabled),
    timezone,
    startAt: (start ?? new Date(base.startAt)).toISOString(),
    cadence: {
      times: times.length > 0 ? times : base.cadence.times,
      chaptersPerSlot,
      weekdays,
    },
    leadHours: count(input.leadHours, 0, 168, base.leadHours),
    buffer: { target, warnBelow },
    exceptions,
  }
}

export function normalizeRules(raw: unknown, base: PublishRules): PublishRules {
  const input = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  return {
    minWords: count(input.minWords, 0, 100_000, base.minWords),
    titleMax: count(input.titleMax, 1, 200, base.titleMax),
    summaryMax: count(input.summaryMax, 10, 5_000, base.summaryMax),
    tagsMax: count(input.tagsMax, 0, 50, base.tagsMax),
    allowImages: flag(input.allowImages, base.allowImages),
  }
}

export function normalizePlatformBook(
  raw: unknown,
  base: PublishPlatformBook,
): PublishPlatformBook {
  const input = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const overridesRaw =
    input.overrides && typeof input.overrides === 'object'
      ? (input.overrides as Record<string, unknown>)
      : {}
  const milestonesRaw =
    input.milestones && typeof input.milestones === 'object'
      ? (input.milestones as Record<string, unknown>)
      : {}
  const tags = list(input.platformTags)
    .filter((value): value is string => typeof value === 'string')
    .map((value) => value.trim().slice(0, 24))
    .filter(Boolean)
    .slice(0, PUBLISH_MAX_TAGS)
  const url = typeof input.url === 'string' && input.url.trim().length > 0 ? input.url.trim().slice(0, 500) : null
  const title = typeof overridesRaw.title === 'string' && overridesRaw.title.trim().length > 0
    ? overridesRaw.title.trim().slice(0, 200)
    : null
  const summary = typeof overridesRaw.summary === 'string' && overridesRaw.summary.trim().length > 0
    ? overridesRaw.summary.trim().slice(0, 2_000)
    : null
  return {
    category: text(input.category, 40),
    platformTags: tags,
    overrides: { title, summary },
    url,
    milestones: {
      account: flag(milestonesRaw.account, base.milestones.account),
      verified: flag(milestonesRaw.verified, base.milestones.verified),
      contracted: flag(milestonesRaw.contracted, base.milestones.contracted),
      bookCreated: flag(milestonesRaw.bookCreated, base.milestones.bookCreated),
      listed: flag(milestonesRaw.listed, base.milestones.listed),
    },
  }
}

function normalizeRecord(raw: unknown, now: Date): PublishChapterRecord | null {
  if (!raw || typeof raw !== 'object') return null
  const input = raw as Record<string, unknown>
  const state = input.state
  if (
    state !== 'ready' &&
    state !== 'uploaded' &&
    state !== 'scheduled' &&
    state !== 'published' &&
    state !== 'blocked' &&
    state !== 'skipped'
  ) {
    return null
  }
  const hash = typeof input.contentHash === 'string' && HASH_RE.test(input.contentHash)
    ? input.contentHash
    : null
  return {
    state,
    pinned: flag(input.pinned),
    plannedAt: isoOrNull(input.plannedAt),
    uploadBy: isoOrNull(input.uploadBy),
    uploadedAt: isoOrNull(input.uploadedAt),
    scheduledAt: isoOrNull(input.scheduledAt),
    publishedAt: isoOrNull(input.publishedAt),
    platformChapterId: text(input.platformChapterId, 120) || null,
    platformUrl: text(input.platformUrl, 500) || null,
    reason: text(input.reason, 500) || null,
    contentHash: hash,
    titleOverride: text(input.titleOverride, 200) || null,
    note: text(input.note, 2_000),
    updatedAt: isoOrNull(input.updatedAt) ?? now.toISOString(),
  }
}

function normalizeLog(raw: unknown): PublishLogEntry[] {
  return list(raw)
    .filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === 'object')
    .map((entry) => ({
      at: isoOrNull(entry.at) ?? new Date().toISOString(),
      chapterId: text(entry.chapterId, 400),
      action: text(entry.action, 40),
      detail: text(entry.detail, 500),
    }))
    .slice(-PUBLISH_LOG_MAX)
}

/** Parse a stored file into the current shape. Unknown versions are refused. */
export function normalizePublishDoc(raw: unknown, now = new Date()): PublishDoc {
  const base = defaultPublishDoc(now)
  if (!raw || typeof raw !== 'object') return base
  const input = raw as Record<string, unknown>
  if (input.schemaVersion !== undefined && input.schemaVersion !== PUBLISH_SCHEMA) {
    throw invalid(`publish.json schema ${String(input.schemaVersion)} is not supported`)
  }
  const chapters: Record<string, PublishChapterRecord> = {}
  const chaptersRaw = input.chapters && typeof input.chapters === 'object' ? input.chapters : {}
  for (const [key, value] of Object.entries(chaptersRaw as Record<string, unknown>)) {
    if (!key.startsWith('chapters/') || !key.endsWith('.md') || key.includes('..')) continue
    const record = normalizeRecord(value, now)
    if (record) chapters[key] = record
  }
  const retired: Record<string, PublishRetiredRecord> = {}
  const retiredRaw = input.retired && typeof input.retired === 'object' ? input.retired : {}
  for (const [key, value] of Object.entries(retiredRaw as Record<string, unknown>)) {
    if (!key.startsWith('chapters/') || key.includes('..')) continue
    const record = normalizeRecord(value, now)
    if (!record) continue
    const extra = value as Record<string, unknown>
    retired[key] = {
      ...record,
      retiredAt: isoOrNull(extra.retiredAt) ?? now.toISOString(),
      retiredReason: text(extra.retiredReason, 200) || 'chapter-deleted',
    }
  }
  const reminderRaw =
    input.reminder && typeof input.reminder === 'object'
      ? (input.reminder as Record<string, unknown>)
      : {}
  return {
    schemaVersion: PUBLISH_SCHEMA,
    revision: count(input.revision, 0, Number.MAX_SAFE_INTEGER, 0),
    platform: 'fanqie',
    plan: normalizePlan(input.plan, base.plan),
    platformBook: normalizePlatformBook(input.platformBook, base.platformBook),
    rules: normalizeRules(input.rules, base.rules),
    chapters,
    retired,
    reminder: {
      enabled: flag(reminderRaw.enabled),
      time: isValidTime(reminderRaw.time) ? reminderRaw.time : '09:00',
      scheduleId: text(reminderRaw.scheduleId, 120) || null,
    },
    log: normalizeLog(input.log),
  }
}

/* --------------------------------- slots ---------------------------------- */

export interface PublishSlot {
  at: string
  capacity: number
}

/** Consecutive slots from `from` (never before `plan.startAt`). */
export function publishSlots(plan: PublishPlan, from: Date, need: number): PublishSlot[] {
  const out: PublishSlot[] = []
  if (!plan.enabled || need <= 0) return out
  const start = parseInstant(plan.startAt)
  if (start === null) return out
  const lower = new Date(Math.max(start.getTime(), from.getTime()))
  const exceptions = new Set(plan.exceptions)
  const weekdays = new Set(plan.cadence.weekdays)
  let day = localDayOf(lower, plan.timezone)
  let produced = 0
  for (let guard = 0; guard < 3_660 && produced < need; guard += 1) {
    const allowed = !exceptions.has(day) && (weekdays.size === 0 || weekdays.has(isoWeekday(day)))
    if (allowed) {
      for (const time of plan.cadence.times) {
        const at = zonedTimeToUtc(day, time, plan.timezone)
        if (at.getTime() < lower.getTime() || at.getTime() < start.getTime()) continue
        out.push({ at: at.toISOString(), capacity: plan.cadence.chaptersPerSlot })
        produced += plan.cadence.chaptersPerSlot
      }
    }
    day = addLocalDays(day, 1)
  }
  return out
}

/**
 * Assign release slots to queued chapters.
 *
 * Uploaded / scheduled / published chapters keep their date and consume capacity;
 * manually pinned ones do too. `ready` chapters are re-filled in tree order from
 * the first free future slot. Returning `previous` is what lets the UI offer
 * "put the plan back" without the Host keeping an undo stack.
 */
export function applyPublishPlan(
  doc: PublishDoc,
  chapters: Array<{ id: string }>,
  now: Date,
): { doc: PublishDoc; previous: Record<string, string | null>; moved: number } {
  const previous: Record<string, string | null> = {}
  const records = { ...doc.chapters }
  const frozen: Record<string, number> = {}
  for (const record of Object.values(records)) {
    if (record.state === 'uploaded' || record.state === 'scheduled' || record.state === 'published' || record.pinned) {
      if (record.plannedAt) frozen[record.plannedAt] = (frozen[record.plannedAt] ?? 0) + 1
    }
  }
  const candidates = chapters
    .map((chapter) => ({ id: chapter.id, record: records[chapter.id] }))
    .filter(
      (candidate): candidate is { id: string; record: PublishChapterRecord } =>
        Boolean(candidate.record) &&
        candidate.record.state === 'ready' &&
        !candidate.record.pinned,
    )
  const slots = publishSlots(doc.plan, now, candidates.length + Object.keys(frozen).length + 8)
  const next = { ...records }
  let index = 0
  let moved = 0
  for (const slot of slots) {
    let used = frozen[slot.at] ?? 0
    while (used < slot.capacity && index < candidates.length) {
      const candidate = candidates[index]
      if (!candidate) break
      previous[candidate.id] = candidate.record.plannedAt
      const plannedAt = slot.at
      const uploadBy = minusHours(plannedAt, doc.plan.leadHours)
      if (candidate.record.plannedAt !== plannedAt || candidate.record.uploadBy !== uploadBy) {
        next[candidate.id] = { ...candidate.record, plannedAt, uploadBy, updatedAt: now.toISOString() }
        moved += 1
      }
      index += 1
      used += 1
    }
    if (index >= candidates.length) break
  }
  return { doc: { ...doc, chapters: next }, previous, moved }
}

/* ------------------------------- transitions ------------------------------- */

const ALLOWED: Record<PublishState, PublishState[]> = {
  ready: ['uploaded', 'scheduled', 'published', 'blocked', 'skipped'],
  uploaded: ['scheduled', 'published', 'ready', 'blocked', 'skipped'],
  scheduled: ['published', 'ready', 'blocked', 'skipped'],
  published: ['blocked', 'ready'],
  blocked: ['ready', 'skipped'],
  skipped: ['ready'],
}

export function canTransition(from: PublishState, to: PublishState, reset = false): boolean {
  if (from === 'published' && to === 'ready') return reset
  return ALLOWED[from].includes(to)
}

export interface TransitionInput {
  record: PublishChapterRecord
  to: PublishState
  now: Date
  hash: string | null
  reason?: string
  reset?: boolean
  platformChapterId?: string | null
  platformUrl?: string | null
  scheduledAt?: string | null
  publishedAt?: string | null
}

export function applyPublishTransition(input: TransitionInput): PublishChapterRecord {
  const { record, to, now } = input
  if (!canTransition(record.state, to, input.reset)) {
    throw invalid(`cannot move a chapter from ${record.state} to ${to}`)
  }
  if (to === 'blocked' && (input.reason ?? '').trim().length === 0) {
    throw invalid('a blocked chapter needs a reason')
  }
  const stamp = now.toISOString()
  const next: PublishChapterRecord = { ...record, state: to, updatedAt: stamp }
  if (to === 'ready') {
    next.uploadedAt = null
    next.scheduledAt = null
    next.publishedAt = null
    next.reason = null
    next.contentHash = null
    if (!next.plannedAt) next.plannedAt = null
  } else if (to === 'uploaded') {
    next.uploadedAt = record.uploadedAt ?? stamp
    next.contentHash = input.hash
    next.reason = null
  } else if (to === 'scheduled') {
    next.uploadedAt = record.uploadedAt ?? stamp
    next.scheduledAt = isoOrNull(input.scheduledAt) ?? stamp
    next.contentHash = input.hash
    next.reason = null
  } else if (to === 'published') {
    next.uploadedAt = record.uploadedAt ?? stamp
    next.publishedAt = isoOrNull(input.publishedAt) ?? stamp
    next.contentHash = input.hash
    next.reason = null
  } else if (to === 'blocked') {
    next.reason = (input.reason ?? '').trim().slice(0, 500)
  } else if (to === 'skipped') {
    next.reason = (input.reason ?? '').trim().slice(0, 500) || 'skipped'
  }
  if (input.platformChapterId !== undefined) {
    next.platformChapterId = text(input.platformChapterId, 120) || null
  }
  if (input.platformUrl !== undefined) {
    next.platformUrl = text(input.platformUrl, 500) || null
  }
  return next
}

/* -------------------------------- text ------------------------------------ */

export interface PublishText {
  body: string
  warnings: string[]
  hadImages: boolean
}

/**
 * Turn chapter Markdown into the plain text a platform's editor expects.
 *
 * This is deliberately conservative: it removes syntax, not prose. Images and
 * code fences are dropped with a warning because the target editor would either
 * strip or mangle them; scene breaks survive as blank lines.
 */
export function publishText(markdown: string): PublishText {
  const warnings: string[] = []
  let text = markdown.replace(/\r\n/g, '\n')
  // A leading YAML frontmatter block is metadata, not prose.
  text = text.replace(/^---\n[\s\S]*?\n---\n?/, '')
  text = text.replace(/!\[([^\]]*)\]\([^)]*\)/g, (_match, alt: string) => {
    warnings.push(alt.trim().length > 0 ? `图片未打包：${alt.trim()}` : '图片未打包')
    return ''
  })
  text = text.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
  text = text.replace(/<[^>]+>/g, '')
  text = text.replace(/^```[^\n]*\n([\s\S]*?)\n```[ \t]*$/gm, (_match, code: string) => {
    warnings.push('代码围栏已去掉，仅保留内容')
    return code
  })
  text = text.replace(/^#{1,6}[ \t]+/gm, '')
  text = text.replace(/^>[ \t]?/gm, '')
  text = text.replace(/^[ \t]*[-*+][ \t]+/gm, '')
  text = text.replace(/^[ \t]*\d+\.[ \t]+/gm, '')
  text = text.replace(/^[ \t]*(?:---+|\*\*\*+|___+)[ \t]*$/gm, () => {
    warnings.push('分隔线已转为空行')
    return ''
  })
  text = text.replace(/`([^`]+)`/g, '$1')
  text = text.replace(/\*\*([^*]+)\*\*/g, '$1')
  text = text.replace(/__([^_]+)__/g, '$1')
  text = text.replace(/~~([^~]+)~~/g, '$1')
  text = text.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1$2')
  text = text.replace(/(^|[^_])_([^_\n]+)_/g, '$1$2')
  text = text
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n')
  text = text.replace(/\n{3,}/g, '\n\n').trim()
  return { body: text, warnings, hadImages: warnings.some((warning) => warning.startsWith('图片')) }
}

export function hashPublishText(title: string, body: string): string {
  return `sha256:${createHash('sha256').update(`${title}\n${body}`).digest('hex')}`
}

/* -------------------------------- derived --------------------------------- */

export function publishBuffer(doc: PublishDoc, now: Date) {
  const count = Object.values(doc.chapters).filter((record) => {
    if (record.state !== 'uploaded' && record.state !== 'scheduled') return false
    const at = parseInstant(record.plannedAt)
    return at !== null && at.getTime() > now.getTime()
  }).length
  const perDay = doc.plan.cadence.times.length * doc.plan.cadence.chaptersPerSlot
  return {
    count,
    target: doc.plan.buffer.target,
    warnBelow: doc.plan.buffer.warnBelow,
    days: perDay > 0 ? Math.round((count / perDay) * 10) / 10 : 0,
  }
}

export function readinessOf(
  book: { title: string; author: string; summary: string; tags?: string[]; cover?: unknown },
  platformBook: PublishPlatformBook,
): { score: number; total: number; missing: string[] } {
  const checks: Array<[string, boolean]> = [
    ['title', book.title.trim().length > 0],
    ['author', book.author.trim().length > 0],
    ['summary', book.summary.trim().length > 0],
    ['category', platformBook.category.trim().length > 0],
    ['tags', platformBook.platformTags.length > 0],
    ['cover', Boolean(book.cover)],
    ['bookCreated', platformBook.milestones.bookCreated],
  ]
  const missing = checks.filter(([, ok]) => !ok).map(([name]) => name)
  return { score: checks.length - missing.length, total: checks.length, missing }
}

export function flagsOf(input: {
  record: PublishChapterRecord
  chapterStatus: 'draft' | 'done'
  words: number
  title: string
  stale: boolean
  hasImages: boolean
  now: Date
  rules: PublishRules
  orphan?: boolean
}): PublishFlag[] {
  const flags: PublishFlag[] = []
  const plannedAt = parseInstant(input.record.plannedAt)
  if (plannedAt !== null) {
    const passed = input.now.getTime() > plannedAt.getTime()
    if (passed && (input.record.state === 'ready' || input.record.state === 'uploaded')) flags.push('late')
    if (passed && input.record.state === 'scheduled') flags.push('awaiting-confirm')
  }
  if (input.stale) flags.push('stale')
  if (input.record.state === 'ready' && input.chapterStatus === 'draft') flags.push('draft-again')
  if (input.words < input.rules.minWords) flags.push('short')
  if (input.title.length > input.rules.titleMax) flags.push('long-title')
  if (input.hasImages && !input.rules.allowImages) flags.push('has-images')
  if (input.orphan) flags.push('orphan')
  return flags
}

export function pushPublishLog(doc: PublishDoc, entry: PublishLogEntry): PublishDoc {
  return { ...doc, log: [...doc.log, entry].slice(-PUBLISH_LOG_MAX) }
}
