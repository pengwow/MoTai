/**
 * Plugin state persistence.
 *
 * The v0.3 design put the book index in a `storageDomain`, but a hand-written
 * profile-linked bundle cannot resolve `@deepseek-ai/dsh-storage-domain` (verified:
 * the package is not reachable from the bundle or the profile root). Until the
 * build can emit that dependency, the plugin keeps its small derived state in
 * `<libraryRoot>/.motai/state.json`; the book directories remain the source of
 * truth and every value here is rebuildable.
 */
import { dirname, join } from 'node:path'
import type { PluginState, StatePort } from '../core/service'
import { PLUGIN_STATE_FILE } from '../core/layout'
import type { BookRepo } from '../core/repo'

function normalize(parsed: Partial<PluginState>): PluginState {
  const sessions: Record<string, string> = {}
  const raw = parsed.sessions
  if (raw && typeof raw === 'object') {
    for (const [bookId, sessionId] of Object.entries(raw)) {
      if (typeof sessionId === 'string' && sessionId.length > 0) sessions[bookId] = sessionId
    }
  }
  return {
    lastBookId: typeof parsed.lastBookId === 'string' ? parsed.lastBookId : null,
    sessions,
    settings:
      parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : undefined,
    // The image model is normalized again by the service on read; here it only has
    // to survive the round trip.
    imageModel:
      parsed.imageModel && typeof parsed.imageModel === 'object' ? parsed.imageModel : undefined,
    // Same for the daily word ledger: copied through untouched, normalized by the
    // service. A library from before the ledger simply has no `daily` key.
    daily: parsed.daily && typeof parsed.daily === 'object' && !Array.isArray(parsed.daily) ? parsed.daily : undefined,
  }
}

export function createStatePort(repo: BookRepo, libraryRoot: string): StatePort {
  const file = join(libraryRoot, PLUGIN_STATE_FILE)
  return {
    async read(): Promise<PluginState> {
      const raw = await repo.readText(file)
      if (raw === null) return { lastBookId: null, sessions: {} }
      try {
        return normalize(JSON.parse(raw) as Partial<PluginState>)
      } catch {
        return { lastBookId: null, sessions: {} }
      }
    },
    async write(state: PluginState): Promise<void> {
      await repo.ensureDir(dirname(file))
      await repo.writeText(
        file,
        `${JSON.stringify(
          {
            lastBookId: state.lastBookId,
            sessions: state.sessions ?? {},
            ...(state.settings ? { settings: state.settings } : {}),
            ...(state.imageModel ? { imageModel: state.imageModel } : {}),
            ...(state.daily && Object.keys(state.daily).length > 0 ? { daily: state.daily } : {}),
          },
          null,
          2,
        )}\n`,
      )
    },
  }
}
