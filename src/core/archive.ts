/**
 * Library package: the whole shelf as one ZIP.
 *
 * `collectLibrary` is the export side: walk every readable book (plus the custom
 * skeleton), skip what is derived or machine-local, and describe the result in
 * `motai-library.json`. `parseLibraryPackage` is the import side: validate the
 * archive, enumerate the books it actually contains, and hand the selected books
 * to `extractBook`. The host route owns conflicts, trash and git; this module owns
 * the container and the paths.
 */
import { basename, dirname, extname, join, sep } from 'node:path'
import { MotaiError } from './errors'
import type { BookRepo } from './repo'
import { LIBRARY_PACKAGE_MAX_BYTES } from './types'
import { readZip, type ReadZipEntry, type ZipEntry, type ZipLimits } from './zip'

export const FORMAT = 'motai-library'
export const FORMAT_VERSION = 1

/** Caps shared by export and import. Below the ZIP64 threshold on purpose. */
export { LIBRARY_PACKAGE_MAX_BYTES }
export const LIBRARY_CONTENT_MAX_BYTES = 512 * 1024 * 1024
export const LIBRARY_ENTRY_MAX_BYTES = 64 * 1024 * 1024
export const LIBRARY_ENTRY_MAX_COUNT = 100_000
export const LIBRARY_LIMITS: ZipLimits = {
  maxEntries: LIBRARY_ENTRY_MAX_COUNT,
  maxContentBytes: LIBRARY_CONTENT_MAX_BYTES,
  maxEntryBytes: LIBRARY_ENTRY_MAX_BYTES,
}

const MANIFEST_FILE = 'motai-library.json'
const MANIFEST_BOOKS = 'books'
const SKELETON_PREFIX = 'library/skeleton'
const BOOK_JSON = 'book.json'
/** Per-book derived history/state; never part of a package. */
const BOOK_SKIP_FILES = new Set(['.DS_Store', 'Thumbs.db'])
const BOOK_SKIP_DIRS = new Set(['.git', '.motai'])

const TEXT_EXTENSIONS = new Set([
  '.md',
  '.json',
  '.txt',
  '.yml',
  '.yaml',
  '.csv',
  '.html',
  '.svg',
  '.css',
])

/** Decide deflation by extension: text shrinks, images are already compressed. */
export function shouldDeflate(name: string): boolean {
  return TEXT_EXTENSIONS.has(extname(name).toLowerCase())
}

export interface LibraryArchiveBook {
  id: string
  title: string
  author: string
  chapters: number
  words: number
  bytes: number
}

export interface LibraryArchiveManifest {
  format: typeof FORMAT
  formatVersion: number
  createdAt: string
  appVersion: string
  libraryName: string
  books: LibraryArchiveBook[]
  skeleton: boolean
  warnings: string[]
}

export interface CollectedLibrary {
  entries: ZipEntry[]
  manifest: LibraryArchiveManifest
}

interface ExportBookInput {
  id: string
  title: string
  author: string
  chapterCount: number
  words: number
}

interface ExportBrokenInput {
  dir: string
  reason: string
}

interface WalkState {
  entries: ZipEntry[]
  entriesCount: number
  contentBytes: number
  warnings: string[]
}

function tooLarge(message: string): MotaiError {
  return new MotaiError('archive_too_large', message, 413)
}

function corrupt(message: string): MotaiError {
  return new MotaiError('archive_corrupt', message, 400)
}

function unsupported(message: string): MotaiError {
  return new MotaiError('unsupported_format', message, 400)
}

/**
 * Walk one tree into zip entries. Symlinks are skipped rather than followed: a book
 * is a normal folder, and following a link could export a file outside the library.
 */
async function walk(
  repo: BookRepo,
  absolute: string,
  prefix: string,
  state: WalkState,
  limits: ZipLimits,
): Promise<void> {
  const entries = await repo.listDir(absolute).catch(() => null)
  if (!entries) {
    state.warnings.push(`folder could not be read and was skipped: ${prefix}`)
    return
  }
  for (const entry of entries) {
    if (BOOK_SKIP_FILES.has(entry.name)) continue
    if (entry.type === 'symlink') {
      state.warnings.push(`symlink was skipped: ${prefix}/${entry.name}`)
      continue
    }
    const absolutePath = join(absolute, entry.name)
    const name = `${prefix}/${entry.name}`
    if (entry.type === 'directory') {
      if (BOOK_SKIP_DIRS.has(entry.name)) continue
      await walk(repo, absolutePath, name, state, limits)
      continue
    }
    const bytes = await repo.readBytes(absolutePath)
    if (bytes === null) {
      state.warnings.push(`file could not be read and was skipped: ${name}`)
      continue
    }
    if (bytes.length > limits.maxEntryBytes) {
      throw tooLarge(`file is larger than ${limits.maxEntryBytes} bytes: ${name}`)
    }
    state.entriesCount += 1
    if (state.entriesCount > limits.maxEntries) {
      throw tooLarge(`package has more than ${limits.maxEntries} entries`)
    }
    state.contentBytes += bytes.length
    if (state.contentBytes > limits.maxContentBytes) {
      throw tooLarge(`package content is larger than ${limits.maxContentBytes} bytes`)
    }
    state.entries.push({ name, bytes })
  }
}

/**
 * Build the archive entries and manifest from the shelf snapshot. `books` is the
 * same list the shelf shows; `broken` is only warned about (a directory whose
 * book.json cannot be read is not a backup candidate until repaired).
 */
export async function collectLibrary(input: {
  repo: BookRepo
  libraryRoot: string
  books: ExportBookInput[]
  broken: ExportBrokenInput[]
  appVersion: string
  limits?: ZipLimits
  now?: Date
}): Promise<CollectedLibrary> {
  const limits = input.limits ?? LIBRARY_LIMITS
  const state: WalkState = { entries: [], entriesCount: 0, contentBytes: 0, warnings: [] }
  const books: LibraryArchiveBook[] = []
  for (const broken of input.broken) {
    state.warnings.push(`book-like folder was not exported (${broken.reason}): ${broken.dir}`)
  }

  for (const book of input.books) {
    const prefix = `${MANIFEST_BOOKS}/${book.id}`
    const before = state.entriesCount
    const bytesBefore = state.contentBytes
    await walk(input.repo, join(input.libraryRoot, book.id), prefix, state, limits)
    books.push({
      id: book.id,
      title: book.title,
      author: book.author,
      chapters: book.chapterCount,
      words: book.words,
      bytes: state.contentBytes - bytesBefore,
    })
    if (state.entriesCount === before) {
      state.warnings.push(`book folder was empty and was skipped: ${book.id}`)
    }
  }

  let skeleton = false
  const skeletonRoot = join(input.libraryRoot, '.motai', 'skeleton')
  const skeletonInfo = await input.repo.stat(skeletonRoot).catch(() => null)
  if (skeletonInfo?.type === 'directory') {
    skeleton = true
    await walk(input.repo, skeletonRoot, SKELETON_PREFIX, state, limits)
  }

  // The manifest itself is deliberately not counted against the content cap: it is
  // a few hundred bytes and must be present for the archive to be readable.
  const manifest: LibraryArchiveManifest = {
    format: FORMAT,
    formatVersion: FORMAT_VERSION,
    createdAt: (input.now ?? new Date()).toISOString(),
    appVersion: input.appVersion,
    libraryName: basename(input.libraryRoot) || 'library',
    books,
    skeleton,
    warnings: state.warnings.slice(0, 200),
  }
  const manifestBytes = new TextEncoder().encode(`${JSON.stringify(manifest, null, 2)}\n`)
  return {
    entries: [{ name: MANIFEST_FILE, bytes: manifestBytes }, ...state.entries],
    manifest,
  }
}

export interface ParsedPackageBook {
  id: string
  title: string
  author: string
  chapters: number | null
  words: number | null
  bytes: number
  bookJson: string
}

export interface ParsedLibraryPackage {
  manifest: LibraryArchiveManifest
  entries: ReadZipEntry[]
  books: ParsedPackageBook[]
  skeleton: boolean
  warnings: string[]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function numberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

/** Read and validate a package's container and manifest without touching the library. */
export function parseLibraryPackage(bytes: Uint8Array, limits: ZipLimits = LIBRARY_LIMITS): ParsedLibraryPackage {
  const zipEntries = readZip(bytes, limits)
  const manifestEntry = zipEntries.find((entry) => entry.name === MANIFEST_FILE)
  if (!manifestEntry) throw unsupported('not a MoTai library package: motai-library.json is missing')

  let raw: unknown
  try {
    raw = JSON.parse(new TextDecoder().decode(manifestEntry.bytes))
  } catch {
    throw corrupt('motai-library.json is not valid JSON')
  }
  if (!isRecord(raw) || raw.format !== FORMAT) {
    throw unsupported('not a MoTai library package')
  }
  const formatVersion = numberOrNull(raw.formatVersion)
  if (formatVersion !== FORMAT_VERSION) {
    throw unsupported(
      formatVersion === null
        ? 'motai-library.json has no formatVersion'
        : `library package format ${formatVersion} is not supported (expected ${FORMAT_VERSION})`,
    )
  }

  const warnings: string[] = []
  const manifestBooks = Array.isArray(raw.books) ? raw.books : []
  const described = new Map<string, Record<string, unknown>>()
  for (const entry of manifestBooks) {
    if (isRecord(entry) && typeof entry.id === 'string') described.set(entry.id, entry)
  }

  const byBook = new Map<string, ReadZipEntry[]>()
  const kept: ReadZipEntry[] = []
  let skeleton = false
  for (const entry of zipEntries) {
    if (entry.name === MANIFEST_FILE) continue
    if (entry.name === SKELETON_PREFIX || entry.name.startsWith(`${SKELETON_PREFIX}/`)) {
      skeleton = true
      kept.push(entry)
      continue
    }
    if (!entry.name.startsWith(`${MANIFEST_BOOKS}/`)) {
      if (warnings.length < 20) warnings.push(`unexpected entry was ignored: ${entry.name}`)
      continue
    }
    const rest = entry.name.slice(MANIFEST_BOOKS.length + 1)
    const slash = rest.indexOf('/')
    const id = slash < 0 ? rest : rest.slice(0, slash)
    if (!id || slash < 0) {
      if (warnings.length < 20) warnings.push(`entry outside a book folder was ignored: ${entry.name}`)
      continue
    }
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(id)) {
      throw corrupt(`book folder id is not valid: ${id}`)
    }
    const relative = rest.slice(id.length + 1)
    const first = relative.split('/')[0]
    if (first === '.git' || first === '.motai') {
      if (warnings.length < 20) warnings.push(`derived or history entry was ignored: ${entry.name}`)
      continue
    }
    const list = byBook.get(id)
    if (list) list.push(entry)
    else byBook.set(id, [entry])
    kept.push(entry)
  }

  const books: ParsedPackageBook[] = []
  for (const [id, entries] of byBook) {
    const bookEntry = entries.find((entry) => entry.name === `${MANIFEST_BOOKS}/${id}/${BOOK_JSON}`)
    if (!bookEntry) throw corrupt(`book has no book.json: ${id}`)
    let meta: unknown
    try {
      meta = JSON.parse(new TextDecoder().decode(bookEntry.bytes))
    } catch {
      throw corrupt(`book.json is not valid JSON: ${id}`)
    }
    if (!isRecord(meta) || meta.id !== id) throw corrupt(`book.json id does not match its folder: ${id}`)
    const title = typeof meta.title === 'string' ? meta.title.trim() : ''
    if (title.length === 0) throw corrupt(`book.json has no title: ${id}`)
    const author = typeof meta.author === 'string' ? meta.author.trim() : ''
    const about = described.get(id)
    books.push({
      id,
      title,
      author,
      chapters: numberOrNull(about?.chapters),
      words: numberOrNull(about?.words),
      bytes: entries.reduce((sum, entry) => sum + entry.bytes.length, 0),
      bookJson: new TextDecoder().decode(bookEntry.bytes),
    })
  }

  const manifest: LibraryArchiveManifest = {
    format: FORMAT,
    formatVersion: FORMAT_VERSION,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : '',
    appVersion: typeof raw.appVersion === 'string' ? raw.appVersion : '',
    libraryName: typeof raw.libraryName === 'string' ? raw.libraryName : '',
    books: books.map((book) => ({
      id: book.id,
      title: book.title,
      author: book.author,
      chapters: book.chapters ?? 0,
      words: book.words ?? 0,
      bytes: book.bytes,
    })),
    skeleton,
    warnings,
  }
  return { manifest, entries: kept, books, skeleton, warnings }
}

function inside(root: string, relative: string): string | null {
  if (relative.length === 0 || relative.startsWith('/') || relative.includes('\0')) return null
  const base = root.replace(/[\\/]+$/, '')
  const target = join(base, relative)
  return target === base || !target.startsWith(`${base}${sep}`) ? null : target
}

/**
 * Write one book's files below `destDir`. The archive was already path-validated;
 * the strip is the second line of defence, and derived/history folders were
 * filtered by the parser.
 */
export async function extractBook(input: {
  repo: BookRepo
  entries: ReadZipEntry[]
  id: string
  destDir: string
}): Promise<void> {
  const prefix = `${MANIFEST_BOOKS}/${input.id}/`
  for (const entry of input.entries) {
    if (!entry.name.startsWith(prefix)) continue
    const relative = entry.name.slice(prefix.length)
    const target = inside(input.destDir, relative)
    if (!target) throw corrupt(`book entry escapes its folder: ${entry.name}`)
    await input.repo.ensureDir(dirname(target))
    await input.repo.writeBytes(target, entry.bytes)
  }
}

/** Write the optional skeleton into `<library>/.motai/skeleton`. */
export async function extractSkeleton(input: {
  repo: BookRepo
  entries: ReadZipEntry[]
  destDir: string
}): Promise<void> {
  const prefix = `${SKELETON_PREFIX}/`
  for (const entry of input.entries) {
    if (!entry.name.startsWith(prefix)) continue
    const relative = entry.name.slice(prefix.length)
    const target = inside(input.destDir, relative)
    if (!target) throw corrupt(`skeleton entry escapes its folder: ${entry.name}`)
    await input.repo.ensureDir(dirname(target))
    await input.repo.writeBytes(target, entry.bytes)
  }
}
