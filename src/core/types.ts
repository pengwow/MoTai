/**
 * Wire types shared by the Host half and the Client half.
 *
 * This file is deliberately free of Host imports: it is the seed of `src/core/`
 * described in docs/specs/2026-12-08-motai-design-v0.3.md §8.1. Business services
 * (books, chapters, snapshots) land in the next milestone; today it carries the
 * skeleton's health/state contract only.
 */

/** HTTP verbs this bundle registers on the gated `/api/motai` prefix. */
export type ApiVerb = 'GET' | 'HEAD' | 'POST'

/** M0 spike verdicts (docs/specs/2026-12-08-motai-design-v0.3.md §14.1). */
export type SpikeId = 'S1' | 'S2' | 'S3' | 'S4' | 'S5' | 'S6'

export type SpikeStatus = 'ok' | 'pending' | 'unverified'

export interface ApiOk<T> {
  ok: true
  data: T
}

export interface ApiErr {
  ok: false
  code: string
  message: string
}

export type ApiResult<T> = ApiOk<T> | ApiErr

export interface HealthReport {
  /** Bundle version from package.json. */
  version: string
  api: { prefix: string; verbs: ApiVerb[] }
  /** Host services this bundle can see right now (`ctx.get(name)`). */
  capabilities: Record<string, boolean>
  /** What each M0 spike still needs; the panel fills S1/S2 from its own render. */
  spikes: Record<SpikeId, SpikeStatus>
}

export interface BookSummary {
  id: string
  title: string
  updatedAt: string
}

export interface MotaiSettings {
  autosaveMs: number
  contextBudgetBytes: number
  defaultExportFormat: 'md' | 'txt'
}

export interface MotaiState {
  schemaVersion: string
  /** Empty until the bookshelf lands (M1). */
  books: BookSummary[]
  lastBookId: string | null
  settings: MotaiSettings
}
