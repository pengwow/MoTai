/**
 * Per-turn versions: git snapshots inside the book directory (v0.3 §8.3).
 *
 * Every book directory is its own repository, so a snapshot is a plain commit of
 * the Markdown files the agent and the editor just changed. The plugin never
 * inspects the rest of the user's git config: identity is passed per command, so a
 * machine without a global `user.name` still works.
 *
 * `node:child_process` is used directly for the same reason `node:fs` is (§8.2):
 * the subprocess service is model-facing plumbing, and a plugin that owns its
 * library directory can call `git` itself.
 */
import { execFile } from 'node:child_process'
import { rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import type { SnapshotEntry } from '../core/types'
import { MotaiError } from '../core/errors'

const run = promisify(execFile)

/** Identity for snapshot commits; a book repo never inherits the user's global one. */
const IDENTITY = ['-c', 'user.name=MoTai', '-c', 'user.email=motai@local']

/** A snapshot that changed nothing returns `null` instead of an empty commit. */
export type CommitResult = SnapshotEntry | null

async function git(cwd: string, args: string[]): Promise<string> {
  try {
    const { stdout } = await run('git', args, { cwd, maxBuffer: 8 * 1024 * 1024 })
    return stdout
  } catch (cause) {
    const stderr = (cause as { stderr?: unknown }).stderr
    const detail =
      typeof stderr === 'string' && stderr.trim().length > 0
        ? stderr.trim()
        : cause instanceof Error
          ? cause.message
          : String(cause)
    throw new MotaiError('internal', `git ${args[0] ?? ''} failed: ${detail}`, 500)
  }
}

/** Whether this directory is already a git work tree. */
export async function isRepo(dir: string): Promise<boolean> {
  try {
    const info = await stat(join(dir, '.git'))
    return info.isDirectory() || info.isFile()
  } catch {
    return false
  }
}

/** `git init` when needed; idempotent, so createBook and the turn hook can both call it. */
export async function ensureRepo(dir: string): Promise<void> {
  if (await isRepo(dir)) return
  await git(dir, ['init', '-q'])
}

/** Commit every change under the book directory. Returns `null` when nothing changed. */
export async function commitSnapshot(dir: string, subject: string): Promise<CommitResult> {
  await ensureRepo(dir)
  await git(dir, ['add', '-A'])
  const staged = await git(dir, ['diff', '--cached', '--name-only'])
  if (staged.trim().length === 0) return null
  await git(dir, [...IDENTITY, 'commit', '-q', '-m', subject])
  const parsed = await listSnapshots(dir, 1)
  return parsed[0] ?? null
}

/** Newest-first snapshot history. */
export async function listSnapshots(dir: string, limit = 30): Promise<SnapshotEntry[]> {
  if (!(await isRepo(dir))) return []
  const bounded = Math.max(1, Math.min(200, Math.trunc(limit) || 30))
  const format = '%H%x1f%h%x1f%cI%x1f%s'
  let stdout: string
  try {
    stdout = await git(dir, ['log', `--max-count=${bounded}`, `--format=${format}`])
  } catch {
    // A repository without commits answers with a git error; that is "no versions".
    return []
  }
  return stdout
    .split('\n')
    .filter((line) => line.trim().length > 0)
    .map((line) => {
      const [ref = '', short = '', time = '', subject = ''] = line.split('\u001f')
      return { ref, short, time, subject }
    })
    .filter((entry) => entry.ref.length > 0)
}

/**
 * Restore the tracked files to `ref`. The current state is committed first, so a
 * restore is itself undoable; the restore then lands as one more commit rather
 * than rewriting history.
 */
export async function restoreSnapshot(dir: string, ref: string): Promise<CommitResult> {
  const history = await listSnapshots(dir, 200)
  const target = history.find((entry) => entry.ref === ref || entry.short === ref)
  if (!target) throw new MotaiError('not_found', `snapshot not found: ${ref}`, 404)
  const before = await commitSnapshot(dir, `before-restore ${target.short}`)
  const baseline = before?.ref ?? target.ref

  // `checkout -- .` restores files the snapshot knows about; files added after it
  // would survive, so delete those separately to make the tree match the snapshot.
  await git(dir, ['checkout', target.ref, '--', '.'])
  const status = await git(dir, ['diff', '--name-status', target.ref, baseline])
  for (const line of status.split('\n')) {
    const [kind, ...rest] = line.split('\t')
    if (kind === 'A' && rest[0]) await rm(join(dir, rest[0]), { force: true })
  }
  return commitSnapshot(dir, `restore ${target.short}`)
}
