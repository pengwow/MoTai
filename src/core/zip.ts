/**
 * ZIP bits shared by the EPUB exporter and the library backup package.
 *
 * The Host half is bundled to a dependency-free ESM, so the container is written
 * by hand. EPUB keeps stored entries (a novel is small); the library package
 * deflates text and stores images, which cuts a backup to roughly a third without
 * pulling a dependency. The reader is deliberately strict: it is the trust
 * boundary for an imported archive, so paths, symlinks, CRCs and declared sizes are
 * all checked before anything is written to disk.
 */
import { deflateRawSync, inflateRawSync } from 'node:zlib'
import { MotaiError } from './errors'

const CRC_TABLE = ((): Uint32Array => {
  const table = new Uint32Array(256)
  for (let index = 0; index < 256; index += 1) {
    let value = index
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1
    }
    table[index] = value >>> 0
  }
  return table
})()

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff]! ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

export function utf8(text: string): Uint8Array {
  return new TextEncoder().encode(text)
}

function decodeUtf8(bytes: Uint8Array): string {
  return new TextDecoder('utf-8').decode(bytes)
}

/** MS-DOS date/time pair for the ZIP local header. */
function dosStamp(date: Date): { time: number; day: number } {
  return {
    time: (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1),
    day: ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
  }
}

export interface ZipEntry {
  name: string
  bytes: Uint8Array
}

export interface WriteZipOptions {
  /** Return true for entries that should be deflated; everything else is stored. */
  deflate?: (name: string) => boolean
  now?: Date
}

/** Stored ZIP, kept for the EPUB exporter (mimetype must be first and uncompressed). */
export function zipStored(entries: ZipEntry[], now: Date = new Date()): Uint8Array {
  return writeZip(entries, { now })
}

/**
 * Write a ZIP. `deflate` decides per entry; empty files stay stored (deflating an
 * empty payload only adds two bytes). All sizes are below 4 GiB by construction,
 * so ZIP64 is not emitted.
 */
export function writeZip(entries: ZipEntry[], options: WriteZipOptions = {}): Uint8Array {
  const stamp = dosStamp(options.now ?? new Date())
  const locals: Uint8Array[] = []
  const centrals: Uint8Array[] = []
  let offset = 0
  for (const entry of entries) {
    const name = utf8(entry.name)
    const stored = entry.bytes.length === 0 || !options.deflate?.(entry.name)
    const payload = stored ? entry.bytes : new Uint8Array(deflateRawSync(entry.bytes))
    const method = stored ? 0 : 8
    const crc = crc32(entry.bytes)

    const local = new Uint8Array(30 + name.length + payload.length)
    const view = new DataView(local.buffer)
    view.setUint32(0, 0x04034b50, true)
    view.setUint16(4, 20, true) // version needed
    view.setUint16(6, 0x0800, true) // UTF-8 names
    view.setUint16(8, method, true)
    view.setUint16(10, stamp.time, true)
    view.setUint16(12, stamp.day, true)
    view.setUint32(14, crc, true)
    view.setUint32(18, payload.length, true)
    view.setUint32(22, entry.bytes.length, true)
    view.setUint16(26, name.length, true)
    view.setUint16(28, 0, true)
    local.set(name, 30)
    local.set(payload, 30 + name.length)
    locals.push(local)

    const central = new Uint8Array(46 + name.length)
    const centralView = new DataView(central.buffer)
    centralView.setUint32(0, 0x02014b50, true)
    centralView.setUint16(4, 20, true) // version made by
    centralView.setUint16(6, 20, true) // version needed
    centralView.setUint16(8, 0x0800, true)
    centralView.setUint16(10, method, true)
    centralView.setUint16(12, stamp.time, true)
    centralView.setUint16(14, stamp.day, true)
    centralView.setUint32(16, crc, true)
    centralView.setUint32(20, payload.length, true)
    centralView.setUint32(24, entry.bytes.length, true)
    centralView.setUint16(28, name.length, true)
    centralView.setUint16(30, 0, true) // extra
    centralView.setUint16(32, 0, true) // comment
    centralView.setUint16(34, 0, true) // disk
    centralView.setUint16(36, 0, true) // internal attrs
    centralView.setUint32(38, 0, true) // external attrs
    centralView.setUint32(42, offset, true)
    central.set(name, 46)
    centrals.push(central)

    offset += local.length
  }

  const centralSize = centrals.reduce((sum, part) => sum + part.length, 0)
  const end = new Uint8Array(22)
  const endView = new DataView(end.buffer)
  endView.setUint32(0, 0x06054b50, true)
  endView.setUint16(8, entries.length, true)
  endView.setUint16(10, entries.length, true)
  endView.setUint32(12, centralSize, true)
  endView.setUint32(16, offset, true)

  const total = offset + centralSize + end.length
  const out = new Uint8Array(total)
  let cursor = 0
  for (const part of [...locals, ...centrals, end]) {
    out.set(part, cursor)
    cursor += part.length
  }
  return out
}

/* --------------------------------- reading -------------------------------- */

export interface ZipLimits {
  maxEntries: number
  maxContentBytes: number
  maxEntryBytes: number
}

export interface ReadZipEntry {
  name: string
  bytes: Uint8Array
  method: 0 | 8
}

function corrupt(message: string): MotaiError {
  return new MotaiError('archive_corrupt', message, 400)
}

function tooLarge(message: string): MotaiError {
  return new MotaiError('archive_too_large', message, 413)
}

function safePath(name: string): boolean {
  if (name.length === 0 || name.includes('\0') || name.includes('\\')) return false
  if (name.startsWith('/') || /^[A-Za-z]:/.test(name)) return false
  return name
    .split('/')
    .every((part) => part.length > 0 && part !== '.' && part !== '..')
}

/**
 * Read a ZIP produced by `writeZip`, by another standard tool, or by a malicious
 * one. The central directory is authoritative; local header sizes are ignored
 * (data-descriptor archives leave them at zero). Directory entries are skipped,
 * symlink entries are refused, and every file is size- and CRC-checked before it
 * is returned.
 */
export function readZip(bytes: Uint8Array, limits: ZipLimits): ReadZipEntry[] {
  if (bytes.length < 22) throw corrupt('zip: too short')
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let eocd = -1
  const floor = Math.max(0, bytes.length - 22 - 0xffff)
  for (let index = bytes.length - 22; index >= floor; index -= 1) {
    if (view.getUint32(index, true) === 0x06054b50) {
      eocd = index
      break
    }
  }
  if (eocd < 0) throw corrupt('zip: end of central directory not found')

  const total = view.getUint16(eocd + 10, true)
  const centralSize = view.getUint32(eocd + 12, true)
  const centralOffset = view.getUint32(eocd + 16, true)
  if (total === 0xffff || centralSize === 0xffffffff || centralOffset === 0xffffffff) {
    throw corrupt('zip: ZIP64 is not supported')
  }
  if (total > limits.maxEntries) {
    throw tooLarge(`zip: more than ${limits.maxEntries} entries`)
  }
  if (centralOffset + centralSize > bytes.length) throw corrupt('zip: central directory is out of range')

  const out: ReadZipEntry[] = []
  const names = new Set<string>()
  let cursor = centralOffset
  let contentBytes = 0
  for (let index = 0; index < total; index += 1) {
    if (cursor + 46 > bytes.length || view.getUint32(cursor, true) !== 0x02014b50) {
      throw corrupt('zip: central directory entry is truncated')
    }
    const flags = view.getUint16(cursor + 8, true)
    const method = view.getUint16(cursor + 10, true)
    const crc = view.getUint32(cursor + 16, true)
    const compressed = view.getUint32(cursor + 20, true)
    const uncompressed = view.getUint32(cursor + 24, true)
    const nameLength = view.getUint16(cursor + 28, true)
    const extraLength = view.getUint16(cursor + 30, true)
    const commentLength = view.getUint16(cursor + 32, true)
    const external = view.getUint32(cursor + 38, true)
    const localOffset = view.getUint32(cursor + 42, true)
    const nameStart = cursor + 46
    if (nameStart + nameLength > bytes.length) throw corrupt('zip: entry name is out of range')
    const name = decodeUtf8(bytes.subarray(nameStart, nameStart + nameLength))
    cursor = nameStart + nameLength + extraLength + commentLength

    if ((flags & 0x1) !== 0) throw corrupt(`zip: encrypted entry is not supported: ${name}`)
    if (method !== 0 && method !== 8) throw corrupt(`zip: unsupported compression method ${method}: ${name}`)
    if (name.endsWith('/')) continue
    if (!safePath(name)) throw corrupt(`zip: unsafe path: ${name}`)
    if (((external >>> 16) & 0o170000) === 0o120000) {
      throw corrupt(`zip: symbolic links are not allowed: ${name}`)
    }
    if (names.has(name)) throw corrupt(`zip: duplicate entry: ${name}`)
    names.add(name)

    if (uncompressed > limits.maxEntryBytes) {
      throw tooLarge(`zip: entry is larger than ${limits.maxEntryBytes} bytes: ${name}`)
    }
    contentBytes += uncompressed
    if (contentBytes > limits.maxContentBytes) {
      throw tooLarge(`zip: package is larger than ${limits.maxContentBytes} bytes`)
    }

    if (localOffset + 30 > bytes.length || view.getUint32(localOffset, true) !== 0x04034b50) {
      throw corrupt(`zip: local header is out of range: ${name}`)
    }
    const localNameLength = view.getUint16(localOffset + 26, true)
    const localExtraLength = view.getUint16(localOffset + 28, true)
    const localNameStart = localOffset + 30
    const dataStart = localNameStart + localNameLength + localExtraLength
    if (dataStart + compressed > bytes.length) throw corrupt(`zip: entry data is out of range: ${name}`)
    const localName = decodeUtf8(bytes.subarray(localNameStart, localNameStart + localNameLength))
    if (localName !== name) throw corrupt(`zip: local name does not match the central directory: ${name}`)

    const payload = bytes.subarray(dataStart, dataStart + compressed)
    let data = payload
    if (method === 8) {
      try {
        // `maxOutputLength` bounds a crafted header that understates its size; the
        // central-directory check above is not enough against a malicious archive.
        data = new Uint8Array(inflateRawSync(payload, { maxOutputLength: limits.maxEntryBytes }))
      } catch (cause) {
        if ((cause as { code?: unknown }).code === 'ERR_BUFFER_TOO_LARGE') {
          throw tooLarge(`zip: entry inflates past ${limits.maxEntryBytes} bytes: ${name}`)
        }
        throw corrupt(`zip: data could not be decompressed: ${name}`)
      }
    }
    if (data.length !== uncompressed) throw corrupt(`zip: size mismatch: ${name}`)
    if (crc32(data) !== crc) throw corrupt(`zip: checksum mismatch: ${name}`)
    out.push({ name, bytes: data, method })
  }
  return out
}
