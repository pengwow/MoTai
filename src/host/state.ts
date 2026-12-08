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

export function createStatePort(repo: BookRepo, libraryRoot: string): StatePort {
  const file = join(libraryRoot, PLUGIN_STATE_FILE)
  return {
    async read(): Promise<PluginState> {
      const raw = await repo.readText(file)
      if (raw === null) return { lastBookId: null }
      try {
        const parsed = JSON.parse(raw) as Partial<PluginState>
        return { lastBookId: typeof parsed.lastBookId === 'string' ? parsed.lastBookId : null }
      } catch {
        return { lastBookId: null }
      }
    },
    async write(state: PluginState): Promise<void> {
      await repo.ensureDir(dirname(file))
      await repo.writeText(
        file,
        `${JSON.stringify({ lastBookId: state.lastBookId }, null, 2)}\n`,
      )
    },
  }
}
