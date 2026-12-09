/**
 * Chunked staging for manuscript imports.
 *
 * A finished web novel is 10 MB+ and a single JSON body cannot carry it: base64
 * inflates 4/3 and this bundle refuses request bodies over 4 MiB. So the client
 * posts fixed 2 MiB chunks here, and only a short upload id travels to
 * `/import/preview` and `/import/commit`. The page therefore never holds the whole
 * manuscript in memory — it slices the `File` it was handed and forgets each chunk.
 *
 * Staged bytes live under `<libraryRoot>/.motai/uploads/`, are never part of a book,
 * and are swept after an hour (a closed dialog that never committed leaves one).
 */
import { appendFile, mkdir, readFile, readdir, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { invalid, limitExceeded, notFound } from '../core/errors'
import { PRIVATE_DIR } from '../core/layout'
import { IMPORT_MAX_BYTES, IMPORT_CHUNK_BYTES } from '../core/types'

const UPLOAD_ID = /^[a-z0-9]{8,40}$/
const UPLOAD_TTL_MS = 60 * 60 * 1000

export interface StagedUpload {
  uploadId: string
  /** Bytes staged so far. */
  size: number
}

function stagingDir(libraryRoot: string): string {
  return join(libraryRoot, PRIVATE_DIR, 'uploads')
}

export function stagingPath(libraryRoot: string, uploadId: string): string {
  const id = uploadId.trim().toLowerCase()
  if (!UPLOAD_ID.test(id)) throw invalid(`invalid uploadId: ${uploadId}`)
  return join(stagingDir(libraryRoot), `${id}.bin`)
}

async function sizeOf(path: string): Promise<number> {
  const info = await stat(path).catch(() => null)
  return info && info.isFile() ? info.size : 0
}

export async function appendChunk(
  libraryRoot: string,
  uploadId: string,
  index: number,
  bytes: Uint8Array,
  /** Manuscripts stay at `IMPORT_MAX_BYTES`; a library package uses its own cap. */
  maxBytes: number = IMPORT_MAX_BYTES,
): Promise<StagedUpload> {
  const path = stagingPath(libraryRoot, uploadId)
  await mkdir(stagingDir(libraryRoot), { recursive: true })
  const current = await sizeOf(path)
  if (current + bytes.length > maxBytes) {
    throw limitExceeded(`upload is larger than ${maxBytes} bytes`)
  }
  // Chunks are fixed size but for the last one, so the offset is derivable: this
  // rejects a retried or reordered chunk instead of silently interleaving bytes.
  const expected = Math.floor(current / IMPORT_CHUNK_BYTES)
  if (index !== expected) {
    throw invalid(`chunk out of order: expected ${expected}, got ${index}`)
  }
  await appendFile(path, bytes)
  return { uploadId, size: current + bytes.length }
}

export async function readStaged(libraryRoot: string, uploadId: string): Promise<Uint8Array> {
  const path = stagingPath(libraryRoot, uploadId)
  const bytes = await readFile(path).catch(() => null)
  if (bytes === null) {
    throw notFound(`upload not found: ${uploadId} (it may have expired)`)
  }
  return new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)
}

export async function dropStaged(libraryRoot: string, uploadId: string): Promise<void> {
  await rm(stagingPath(libraryRoot, uploadId), { force: true })
}

/** Drop staged uploads nobody came back for. Called on the way in, never on a timer. */
export async function sweepStaged(libraryRoot: string): Promise<number> {
  const dir = stagingDir(libraryRoot)
  const names = await readdir(dir).catch(() => [] as string[])
  const now = Date.now()
  let swept = 0
  for (const name of names) {
    if (!name.endsWith('.bin')) continue
    const path = join(dir, name)
    const info = await stat(path).catch(() => null)
    if (!info) continue
    if (now - info.mtimeMs < UPLOAD_TTL_MS) continue
    await rm(path, { force: true }).catch(() => undefined)
    swept += 1
  }
  return swept
}
