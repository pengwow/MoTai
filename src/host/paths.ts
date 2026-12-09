/**
 * Where the library lives on this machine.
 *
 * The root is user data, not plugin configuration: it lives outside the library
 * (the library's own settings are stored under `<root>/.motai/state.json`, so the
 * root cannot be stored there). The bootstrap file is `MOTAI_CONFIG_FILE` when set,
 * otherwise `~/.motai/config.json`; `MOTAI_LIBRARY` stays the highest-priority
 * override so portable installs and tests can pin a directory without touching the
 * user's config.
 *
 * Both halves of the bundle (the `/api/motai/*` Host entry and the `motai-writer`
 * preset entry) read this module. They are bundled separately, so the file — not
 * process memory — is the shared source of truth; reading it per operation is what
 * makes a switch visible to both without restarting DSH.
 */
import { mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { MotaiError } from '../core/errors'
import type { BookRepo } from '../core/repo'
import type { LibraryRootSource } from '../core/types'

const CONFIG_VERSION = 1

export interface ResolvedLibraryRoot {
  root: string
  source: LibraryRootSource
  warning?: string
}

interface ConfigRead {
  root: string | null
  warning?: string
}

let configCache: { file: string; mtimeMs: number; read: ConfigRead } | null = null

export function defaultLibraryRoot(): string {
  return join(homedir(), 'Documents', 'MoTai')
}

/** `MOTAI_CONFIG_FILE` (advanced/testing) or the user-level `~/.motai/config.json`. */
export function configFilePath(): string {
  const override = process.env.MOTAI_CONFIG_FILE?.trim()
  return override ? resolve(process.cwd(), override) : join(homedir(), '.motai', 'config.json')
}

/** Expand `~` and `~/…` before the absolute-path requirement is applied. */
function expandHome(value: string): string {
  if (value === '~') return homedir()
  if (value.startsWith('~/') || value.startsWith('~\\')) return join(homedir(), value.slice(2))
  return value
}

function absolute(value: string): string {
  return resolve(process.cwd(), expandHome(value))
}

/**
 * Resolve a user-entered path and report whether it was absolute *before*
 * resolution. The switch dialog uses that to reject relative input instead of
 * silently picking a directory under the process's cwd.
 */
export function libraryPath(raw: string): { path: string; absolute: boolean } {
  const value = raw.trim()
  const expanded = expandHome(value)
  return { path: resolve(process.cwd(), expanded), absolute: isAbsolute(expanded) }
}

/**
 * Parse the bootstrap file. A broken or newer-versioned file is reported, not
 * rewritten: the author may have edited it by hand, and silently replacing it
 * would be the one change they cannot see.
 */
function readConfig(): ConfigRead {
  const file = configFilePath()
  let info
  try {
    info = statSync(file)
  } catch (cause) {
    configCache = null
    const code = (cause as NodeJS.ErrnoException).code
    if (code === 'ENOENT') return { root: null }
    return { root: null, warning: `library config is not readable: ${file}` }
  }
  if (!info.isFile()) return { root: null, warning: `library config is not a file: ${file}` }
  if (configCache && configCache.file === file && configCache.mtimeMs === info.mtimeMs) {
    return configCache.read
  }

  let read: ConfigRead
  try {
    const text = readFileSync(file, 'utf8').replace(/^\uFEFF/, '')
    const parsed: unknown = JSON.parse(text)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      read = { root: null, warning: `library config is not a JSON object: ${file}` }
    } else {
      const body = parsed as Record<string, unknown>
      const version = typeof body.version === 'number' ? body.version : CONFIG_VERSION
      const raw = typeof body.libraryRoot === 'string' ? body.libraryRoot.trim() : ''
      const expanded = raw.length > 0 ? expandHome(raw) : ''
      if (version > CONFIG_VERSION) {
        read = {
          root: null,
          warning: `library config version ${version} is newer than ${CONFIG_VERSION}; using the next source`,
        }
      } else if (expanded.length === 0) {
        read = { root: null, warning: `library config has no libraryRoot: ${file}` }
      } else if (!isAbsolute(expanded)) {
        read = { root: null, warning: `library config libraryRoot is not absolute: ${raw}` }
      } else {
        read = { root: resolve(expanded) }
      }
    }
  } catch (cause) {
    read = {
      root: null,
      warning: `library config is not readable JSON: ${cause instanceof Error ? cause.message : String(cause)}`,
    }
  }
  configCache = { file, mtimeMs: info.mtimeMs, read }
  return read
}

/**
 * Resolve the active root. Precedence: `MOTAI_LIBRARY` > config file > default.
 * The environment variable is read on every call (not cached), because tests and
 * portable installs change it while the process is alive.
 */
export function resolveLibraryRoot(): ResolvedLibraryRoot {
  const env = process.env.MOTAI_LIBRARY?.trim()
  if (env) return { root: absolute(env), source: 'env' }

  const configured = readConfig()
  if (configured.root) {
    return {
      root: configured.root,
      source: 'config',
      ...(configured.warning ? { warning: configured.warning } : {}),
    }
  }
  return {
    root: defaultLibraryRoot(),
    source: 'default',
    ...(configured.warning ? { warning: configured.warning } : {}),
  }
}

/** Backwards-compatible convenience used by both halves at apply time. */
export function libraryRoot(): string {
  return resolveLibraryRoot().root
}

/**
 * Persist a new root atomically. The caller has already validated the directory;
 * this function only owns the bootstrap file. A failed write keeps the old config
 * and reports `not_writable` instead of leaving a half-written file behind.
 */
export function writeLibraryRoot(root: string): void {
  const target = configFilePath()
  const body = `${JSON.stringify(
    { version: CONFIG_VERSION, libraryRoot: resolve(expandHome(root)) },
    null,
    2,
  )}\n`
  const temporary = `${target}.tmp-${process.pid.toString(36)}-${Date.now().toString(36)}`
  try {
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(temporary, body, { encoding: 'utf8', mode: 0o600 })
    try {
      renameSync(temporary, target)
    } catch (cause) {
      // Windows refuses to rename over an existing file; the config is a single
      // tiny file, so removing it first is safer than leaving a stale root.
      const code = (cause as NodeJS.ErrnoException).code
      if (code !== 'EEXIST' && code !== 'EPERM') throw cause
      rmSync(target, { force: true })
      renameSync(temporary, target)
    }
  } catch (cause) {
    rmSync(temporary, { force: true })
    throw new MotaiError(
      'not_writable',
      `could not save library root to ${target}: ${cause instanceof Error ? cause.message : String(cause)}`,
      409,
    )
  }
  configCache = null
}

/**
 * Which library a writing session belongs to: a Session's cwd is the book
 * directory, so `<cwd>/book.json` is the proof. Used by the preset tools and by
 * the Host's turn snapshot / proposal hooks so an old session keeps operating on
 * its original library after a switch.
 */
export async function libraryOfCwd(repo: BookRepo, cwd?: string): Promise<string | null> {
  if (!cwd) return null
  const normalized = cwd.replace(/[\\/]+$/, '')
  if (normalized.length === 0) return null
  const info = await repo.stat(join(normalized, 'book.json')).catch(() => null)
  return info && info.type === 'file' ? dirname(normalized) : null
}
