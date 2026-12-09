/**
 * Chunked staging for the two things the panel uploads: a manuscript and a whole
 * library package. Both go through `/import/upload` in 2 MiB slices so the page
 * never holds the file in memory, and a closed dialog can be discarded by id.
 */
import { IMPORT_CHUNK_BYTES } from '../core/types'
import { api } from './api'

export interface UploadProgress {
  done: number
  total: number
}

/** Lower-case alphanumeric, 8–40 chars: the id the Host validates. */
export function newUploadId(): string {
  const rand = (): string => Math.random().toString(36).slice(2, 10)
  return `${Date.now().toString(36)}${rand()}${rand()}`.replace(/[^a-z0-9]/g, '').slice(0, 40)
}

export function readBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('read failed'))
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : ''
      const comma = result.indexOf(',')
      resolve(comma >= 0 ? result.slice(comma + 1) : result)
    }
    reader.readAsDataURL(blob)
  })
}

/**
 * Stage one file and return its upload id.
 *
 * The progress callback runs after each slice lands; a failure is the caller's to
 * report. The id is generated here so two dialogs cannot collide.
 */
export async function uploadBlob(
  blob: Blob,
  options: {
    kind?: 'library'
    onProgress?: (progress: UploadProgress) => void
  } = {},
): Promise<string> {
  const uploadId = newUploadId()
  const total = Math.max(1, Math.ceil(blob.size / IMPORT_CHUNK_BYTES))
  for (let index = 0; index < total; index += 1) {
    const slice = blob.slice(index * IMPORT_CHUNK_BYTES, (index + 1) * IMPORT_CHUNK_BYTES)
    const contentBase64 = await readBase64(slice)
    await api.uploadChunk({
      uploadId,
      index,
      contentBase64,
      ...(options.kind === undefined ? {} : { kind: options.kind }),
    })
    options.onProgress?.({ done: index + 1, total })
  }
  return uploadId
}

/** `12345` → `12 KB` / `1.2 MB`; used by both upload dialogs. */
export function formatBytes(bytes: number): string {
  const mb = bytes / (1024 * 1024)
  if (mb >= 1) return `${mb.toFixed(mb >= 10 ? 0 : 1)} MB`
  const kb = Math.max(1, Math.round(bytes / 1024))
  return `${kb} KB`
}
