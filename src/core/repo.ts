/**
 * Storage seam for the book library. The Host implements it over `node:fs`;
 * tests implement it over a temporary directory. Paths are absolute strings.
 */
export interface DirEntry {
  name: string
  type: 'file' | 'directory' | 'symlink'
}

export interface FileStat {
  type: 'file' | 'directory'
  size: number
  mtimeMs: number
}

export interface BookRepo {
  /** Create the directory and any missing parents; succeeds when it exists. */
  ensureDir(path: string): Promise<void>
  listDir(path: string): Promise<DirEntry[]>
  readText(path: string): Promise<string | null>
  /** Binary read for embedded assets (EPUB images); `null` when the file is missing. */
  readBytes(path: string): Promise<Uint8Array | null>
  writeText(path: string, content: string): Promise<void>
  /** Binary write, byte-for-byte: library packages carry images and must not be re-encoded. */
  writeBytes(path: string, content: Uint8Array): Promise<void>
  stat(path: string): Promise<FileStat | null>
  /** Remove a file or a directory tree. */
  remove(path: string): Promise<void>
  rename(from: string, to: string): Promise<void>
}
