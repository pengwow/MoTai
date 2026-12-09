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

/** Process-wide write counter; see the comment in `writeText`. */
let writeSerial = 0

export const nodeBookRepo: BookRepo = {
  async ensureDir(path: string): Promise<void> {
    await mkdir(path, { recursive: true })
  },

  async listDir(path: string): Promise<DirEntry[]> {
    const entries = await readdir(path, { withFileTypes: true })
    return entries
      .map((entry) => ({
        name: entry.name,
        type: entry.isSymbolicLink()
          ? ('symlink' as const)
          : entry.isDirectory()
            ? ('directory' as const)
            : ('file' as const),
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

  async readBytes(path: string): Promise<Uint8Array | null> {
    try {
      const bytes = await readFile(path)
      return new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    } catch (cause) {
      if (isMissing(cause)) return null
      throw cause
    }
  },

  async writeBytes(path: string, content: Uint8Array): Promise<void> {
    await writeFile(path, content)
  },

  async writeText(path: string, content: string): Promise<void> {
    // Write next to the target and rename over it: a crash mid-write must never
    // leave a half-written manuscript, and `rename` is atomic within one directory.
    //
    // The counter is load-bearing, not decoration. `pid + millisecond` is not
    // unique: two writes to the *same path in the same millisecond* (an autosave
    // and an agent-side write, or two library-state mutations) produce one temp
    // name, the first `rename` moves it away, and the second fails with
    // `ENOENT: rename '…/state.json.tmp-…' -> '…/state.json'` — which is exactly
    // how book creation broke with a 500.
    writeSerial = (writeSerial + 1) >>> 0
    const temporary = `${path}.tmp-${process.pid.toString(36)}-${Date.now().toString(36)}-${writeSerial.toString(36)}`
    await writeFile(temporary, content, 'utf8')
    try {
      await rename(temporary, path)
    } catch (cause) {
      await rm(temporary, { force: true })
      throw cause
    }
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
