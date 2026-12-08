/**
 * `BookRepo` over `node:fs`.
 *
 * The abstract `ctx.fs` service has no directory-creation method and is aimed at
 * model-facing access; a plugin that owns its own library directory uses Node's
 * filesystem directly (documented deviation in the v0.3 spec §8.2).
 */
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import type { BookRepo, DirEntry, FileStat } from '../core/repo'

function isMissing(cause: unknown): boolean {
  const code = (cause as NodeJS.ErrnoException | undefined)?.code
  return code === 'ENOENT' || code === 'ENOTDIR'
}

export const nodeBookRepo: BookRepo = {
  async ensureDir(path: string): Promise<void> {
    await mkdir(path, { recursive: true })
  },

  async listDir(path: string): Promise<DirEntry[]> {
    const entries = await readdir(path, { withFileTypes: true })
    return entries
      .map((entry) => ({
        name: entry.name,
        type: entry.isDirectory() ? ('directory' as const) : ('file' as const),
      }))
      .sort((a, b) => a.name.localeCompare(b.name))
  },

  async readText(path: string): Promise<string | null> {
    try {
      return await readFile(path, 'utf8')
    } catch (cause) {
      if (isMissing(cause)) return null
      throw cause
    }
  },

  async writeText(path: string, content: string): Promise<void> {
    await writeFile(path, content, 'utf8')
  },

  async stat(path: string): Promise<FileStat | null> {
    try {
      const info = await stat(path)
      return {
        type: info.isDirectory() ? 'directory' : 'file',
        size: info.size,
        mtimeMs: info.mtimeMs,
      }
    } catch (cause) {
      if (isMissing(cause)) return null
      throw cause
    }
  },

  async remove(path: string): Promise<void> {
    await rm(path, { recursive: true, force: true })
  },

  async rename(from: string, to: string): Promise<void> {
    await rename(from, to)
  },
}
