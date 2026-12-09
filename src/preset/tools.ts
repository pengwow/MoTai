/**
 * The `motai_*` tools the writing preset exposes to its agent (v0.3 §12.2).
 *
 * Chapters are deliberately NOT written through a tool: the agent edits the real
 * Markdown files with the native file tools, so the Host's per-turn change card,
 * diff view, and file-version guards all apply. These tools cover what the file
 * tools cannot express — book metadata, volume/chapter structure, and the
 * append-only setting documents.
 *
 * The definitions are plain objects rather than `defineTool` output: a bundle
 * linked into the profile cannot resolve `@deepseek-ai/dsh-tools`, and the
 * registry only needs the shape.
 *
 * Consequence worth knowing: `defineTool` compiles the author-facing parameter
 * DSL (a property map with per-property `required: true`) into object-rooted JSON
 * Schema, and `ToolDefinition.parameters` is the **already compiled** schema the
 * model receives. Hand-written definitions therefore declare raw JSON Schema
 * themselves — `{ type: 'object', properties, required: [...] }`. Shipping the
 * author DSL here once produced a 400 from the model provider: a parameter named
 * `title` was read as JSON Schema's `title` annotation.
 */
import type { MotaiService } from '../core/service'
import { STATE_DOC_FILES } from '../core/service'
import { DOC_SLOT_ORDER } from '../core/docs'
import { MotaiError } from '../core/errors'

/** One text block of a tool result; the only block kind these tools produce. */
interface TextBlock {
  type: 'text'
  text: string
}

/** Session header fields the preset reads to infer the book from the working directory. */
interface ToolSession {
  header?: { cwd?: string }
}

/** The parts of `ToolRunContext` these tools use. */
export interface ToolExec {
  agent?: { id: string; session?: ToolSession }
  signal?: AbortSignal
}

/** The parts of `ToolDefinition` the registry reads. */
export interface PresetTool {
  name: string
  description: string
  parameters: Record<string, unknown>
  output: {
    schema: Record<string, unknown>
    render(args: unknown, value: never): TextBlock[]
  }
  execute(args: unknown, exec: ToolExec): Promise<unknown>
}

const BOOK_ID_PARAM = {
  type: 'string',
  description:
    'Book id (`b_…`). Omit inside a writing session whose working directory is the book folder.',
}

function text(...lines: string[]): TextBlock[] {
  return [{ type: 'text', text: lines.join('\n') }]
}

function json(value: unknown): TextBlock[] {
  return text(JSON.stringify(value, null, 2))
}

/** Re-throw service errors with their stable code so the model can react to `conflict`. */
function rethrow(cause: unknown): never {
  if (cause instanceof MotaiError) throw new Error(`${cause.code}: ${cause.message}`)
  throw cause
}

function stringArg(args: Record<string, unknown>, key: string): string {
  const value = args[key]
  return typeof value === 'string' ? value : ''
}

function requireString(args: Record<string, unknown>, key: string, what: string): string {
  const value = stringArg(args, key).trim()
  if (value.length === 0) throw new Error(`${key} is required: ${what}`)
  return value
}

function enumArg<T extends string>(
  args: Record<string, unknown>,
  key: string,
  allowed: readonly T[],
): T {
  const value = stringArg(args, key).trim()
  if (!allowed.includes(value as T)) {
    throw new Error(`action must be one of ${allowed.join(' | ')} (got ${JSON.stringify(value)})`)
  }
  return value as T
}

export function registerMotaiTools(
  register: (tool: PresetTool) => void,
  /** The service for the library the session's cwd belongs to (or the active one). */
  getService: (cwd?: string) => Promise<MotaiService>,
): void {
  /** Resolve the book from an explicit id first, then from the session working directory. */
  const bookOf = async (
    args: Record<string, unknown>,
    exec: ToolExec,
    service: MotaiService,
  ): Promise<string> => {
    const explicit = stringArg(args, 'bookId').trim()
    if (explicit.length > 0) return explicit
    const cwd = exec.agent?.session?.header?.cwd
    if (cwd) {
      const book = await service.bookFromDir(cwd)
      if (book) return book.id
    }
    throw new Error(
      'bookId is required here: this session does not work inside a book directory',
    )
  }

  const guard = (exec: ToolExec): void => {
    if (exec.signal?.aborted) throw new Error('cancelled')
  }

  register({
    name: 'motai_book',
    description:
      'Read or edit book-level metadata (title, author, summary). Use action "list" to see the library, "read" for one book plus its volume/chapter counts, and "update" to change metadata. Chapter bodies are files, not tool input.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        action: {
          type: 'string',
          enum: ['list', 'read', 'update'],
          description: 'list the library | read one book | update book metadata.',
        },
        bookId: BOOK_ID_PARAM,
        title: { type: 'string', description: 'New title (update).' },
        author: { type: 'string', description: 'New author (update).' },
        summary: { type: 'string', description: 'New blurb/summary (update).' },
      },
      required: ['action'],
    },
    output: {
      schema: { type: 'object', additionalProperties: true },
      render: (_args, value) => json(value),
    },
    async execute(args, exec) {
      guard(exec)
      const service = await getService(exec.agent?.session?.header?.cwd)
      const input = (args ?? {}) as Record<string, unknown>
      const action = enumArg(input, 'action', ['list', 'read', 'update'] as const)
      try {
        if (action === 'list') {
          const books = await service.listBooks()
          return {
            books: books.map((book) => ({
              bookId: book.id,
              title: book.title,
              author: book.author,
              chapters: book.chapterCount,
              words: book.words,
              updatedAt: book.updatedAt,
            })),
          }
        }
        const bookId = await bookOf(input, exec, service)
        if (action === 'read') {
          const [book, tree] = await Promise.all([
            service.readBook(bookId),
            service.readTree(bookId),
          ])
          return {
            bookId,
            book,
            words: tree.words,
            volumes: tree.volumes.map((volume) => ({
              volume: volume.id,
              title: volume.title,
              chapters: volume.chapters.length,
            })),
          }
        }
        const book = await service.updateBook({
          bookId,
          title: stringArg(input, 'title') || undefined,
          author: stringArg(input, 'author') || undefined,
          summary: typeof input.summary === 'string' ? input.summary : undefined,
        })
        return { bookId, book }
      } catch (cause) {
        rethrow(cause)
      }
    },
  })

  register({
    name: 'motai_structure',
    description:
      'Inspect or change the volume/chapter structure: "tree" lists every chapter with the exact `chapterId` used by other calls (and whether it already has beats), "create" adds a chapter, "rename" changes a chapter title, "delete" removes one, "status" marks draft/done, "move" moves a chapter into another volume and renumbers both volumes, "reorder" swaps with the neighbour (up/down), "place" puts a chapter at an explicit zero-based index inside a volume (the drag & drop equivalent, use it for "把第 5 章放到第 2 章前面"), "renumber" compacts chapter numbers (whole book or one volume). Never write chapter text through this tool — edit the .md file instead.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        action: {
          type: 'string',
          enum: [
            'tree',
            'create',
            'rename',
            'delete',
            'status',
            'move',
            'renumber',
            'reorder',
            'place',
          ],
          description: 'The structural operation to run.',
        },
        bookId: BOOK_ID_PARAM,
        volume: {
          type: 'string',
          description:
            'Volume directory id such as `vol-01` (create, move). For reorder use `up` or `down`.',
        },
        chapter: {
          type: 'string',
          description: 'Exact chapterId from "tree", e.g. `chapters/vol-01/ch-0001-开端.md`.',
        },
        index: {
          type: 'integer',
          description:
            'Zero-based target position inside `volume` for "place" (drag & drop equivalent).',
        },
        title: { type: 'string', description: 'Chapter title (create, rename).' },
        status: {
          type: 'string',
          enum: ['draft', 'done'],
          description:
            'Chapter status (status). "done" means 已定稿 for the current text, not a lock: any later '
            + 'change to the chapter file reopens it as a draft automatically.',
        },
      },
      required: ['action'],
    },
    output: {
      schema: { type: 'object', additionalProperties: true },
      render: (_args, value) => json(value),
    },
    async execute(args, exec) {
      guard(exec)
      const service = await getService(exec.agent?.session?.header?.cwd)
      const input = (args ?? {}) as Record<string, unknown>
      const action = enumArg(input, 'action', [
        'tree',
        'create',
        'rename',
        'delete',
        'status',
        'move',
        'renumber',
        'reorder',
        'place',
      ] as const)
      try {
        const bookId = await bookOf(input, exec, service)
        const chapter = stringArg(input, 'chapter').trim()
        if (action === 'tree') {
          const [tree, withBeats] = await Promise.all([
            service.readTree(bookId),
            service.listBeats(bookId),
          ])
          const beatSet = new Set(withBeats)
          return {
            bookId,
            title: tree.book.title,
            words: tree.words,
            volumes: tree.volumes.map((volume) => ({
              volume: volume.id,
              title: volume.title,
              chapters: volume.chapters.map((node) => ({
                chapterId: node.id,
                title: node.title,
                number: node.number,
                words: node.words,
                status: node.status,
                beats: beatSet.has(node.id),
              })),
            })),
          }
        }
        if (action === 'create') {
          const node = await service.createChapter({
            bookId,
            volume: stringArg(input, 'volume') || undefined,
            title: stringArg(input, 'title') || undefined,
            locale: 'zh',
          })
          return { bookId, chapter: node }
        }
        if (action === 'place') {
          const chapterRel = stringArg(input, 'chapter')
          if (!chapterRel) throw new Error('invalid_argument: chapter is required for place')
          const target = stringArg(input, 'volume')
          if (!target) throw new Error('invalid_argument: volume is required for place')
          const rawIndex = input.index
          if (typeof rawIndex !== 'number' || !Number.isInteger(rawIndex) || rawIndex < 0) {
            throw new Error('invalid_argument: index must be a non-negative integer for place')
          }
          const placed = await service.moveChapterTo({
            bookId,
            chapterId: chapterRel,
            volume: target,
            index: rawIndex,
          })
          return {
            bookId,
            volume: target,
            index: rawIndex,
            chapterId: placed.chapterId,
            chapters: placed.tree.volumes.flatMap((volume) => volume.chapters).length,
          }
        }
        if (action === 'reorder') {
          const node = await service.reorderChapter({
            bookId,
            chapterId: chapter,
            delta: stringArg(input, 'volume').trim() === 'down' ? 1 : -1,
          })
          return { bookId, chapter: node }
        }
        if (action === 'renumber') {
          const result = await service.renumberChapters({
            bookId,
            volume: stringArg(input, 'volume') || undefined,
          })
          return { bookId, ...result }
        }
        if (chapter.length === 0) throw new Error('chapter is required for this action')
        if (action === 'rename') {
          const node = await service.renameChapter({
            bookId,
            chapterId: chapter,
            title: requireString(input, 'title', 'the new chapter title'),
          })
          return { bookId, chapter: node }
        }
        if (action === 'delete') {
          await service.deleteChapter({ bookId, chapterId: chapter })
          return { bookId, deleted: chapter }
        }
        if (action === 'move') {
          const node = await service.moveChapter({
            bookId,
            chapterId: chapter,
            volume: requireString(input, 'volume', 'the target volume id, e.g. vol-02'),
          })
          return { bookId, moved: node }
        }
        const node = await service.setChapterStatus({
          bookId,
          chapterId: chapter,
          status: stringArg(input, 'status').trim() === 'done' ? 'done' : 'draft',
        })
        return { bookId, chapter: node }
      } catch (cause) {
        rethrow(cause)
      }
    },
  })

  register({
    name: 'motai_lore',
    description:
      'The story bible: read, search, create, or edit lore entries grouped by kind (人物/地点/设定…). Each entry has a title, optional aliases, a display level (name | brief | full) that decides how much the next writing turn receives, and a Markdown body. Search before creating so the same person does not end up twice; use "save" with `path` to edit an existing entry.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        action: {
          type: 'string',
          enum: ['list', 'read', 'search', 'save', 'delete', 'import'],
          description: 'What to do with the lore.',
        },
        bookId: BOOK_ID_PARAM,
        path: {
          type: 'string',
          description: 'Entry path from "list", e.g. `setting/lore/人物/江烬.md` (read, save-edit, delete).',
        },
        group: {
          type: 'string',
          description: 'Group directory for a new entry, e.g. `人物` or `地点` (save-create).',
        },
        title: { type: 'string', description: 'Entry title (save).' },
        level: {
          type: 'string',
          enum: ['name', 'brief', 'full'],
          description: 'How much of this entry the writing context injects (save).',
        },
        aliases: {
          type: 'array',
          items: { type: 'string' },
          description: 'Other names the same thing goes by (save).',
        },
        content: {
          type: 'string',
          description: 'Markdown body (save), or the whole cast sheet / JSON text (import).',
        },
        query: { type: 'string', description: 'Substring to search for (search).' },
        format: {
          type: 'string',
          enum: ['auto', 'json', 'csv'],
          description: 'Bulk import format (import); "auto" sniffs JSON vs CSV.',
        },
        overwrite: {
          type: 'boolean',
          description: 'Overwrite entries that already exist (import). Defaults to skipping them.',
        },
      },
      required: ['action'],
    },
    output: {
      schema: { type: 'object', additionalProperties: true },
      render: (_args, value) => json(value),
    },
    async execute(args, exec) {
      guard(exec)
      const service = await getService(exec.agent?.session?.header?.cwd)
      const input = (args ?? {}) as Record<string, unknown>
      const action = enumArg(input, 'action', [
        'list',
        'read',
        'search',
        'save',
        'delete',
        'import',
      ] as const)
      try {
        const bookId = await bookOf(input, exec, service)
        if (action === 'list') return { bookId, entries: await service.listLore(bookId) }
        if (action === 'search') {
          return {
            bookId,
            entries: await service.searchLore(bookId, requireString(input, 'query', 'what to look for')),
          }
        }
        if (action === 'read') {
          const entry = await service.readLore(
            bookId,
            requireString(input, 'path', 'the entry path from "list"'),
          )
          return { bookId, entry }
        }
        if (action === 'delete') {
          const path = requireString(input, 'path', 'the entry path from "list"')
          await service.deleteLore(bookId, path)
          return { bookId, deleted: path }
        }
        const path = stringArg(input, 'path').trim()
        const title = stringArg(input, 'title').trim()
        if (path.length === 0 && title.length === 0) {
          throw new Error('save needs `path` (edit) or `title` + `group` (create)')
        }
        const entry = await service.saveLore({
          bookId,
          ...(path.length > 0 ? { path } : {}),
          group: stringArg(input, 'group'),
          title: title.length > 0 ? title : (path.split('/').pop() ?? '').replace(/\.md$/, ''),
          ...(typeof input.level === 'string' ? { level: input.level as never } : {}),
          aliases: Array.isArray(input.aliases)
            ? input.aliases.filter((alias): alias is string => typeof alias === 'string')
            : undefined,
          content: stringArg(input, 'content'),
        })
        return { bookId, entry }
      } catch (cause) {
        rethrow(cause)
      }
    },
  })

  // Both document vocabularies stay valid: the v1 names a pre-v2 prompt used, and
  // the v2 slots a layered book is written from. A path is not enumerated — the book
  // may have layers the tool schema cannot know about — so the service validates it
  // against that book's layer table instead.
  const contextDocs: string[] = [...Object.keys(STATE_DOC_FILES), ...DOC_SLOT_ORDER]

  register({
    name: 'motai_context',
    description: `Read or append the documents that carry the story state. Names: ${Object.keys(
      STATE_DOC_FILES,
    )
      .map((doc) => `"${doc}"`)
      .join(', ')} on an older book, or a layer slot on a layered one: ${DOC_SLOT_ORDER.map(
      (slot) => `"${slot}"`,
    ).join(', ')}; a path inside the book works too, including an author-created layer such as "research/note-01.md" (the layer table in the prompt lists what this book has). "append" adds text at the end and is how facts, cast state, foreshadowing and hooks are recorded; it never rewrites existing text.`,
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        action: {
          type: 'string',
          enum: ['read', 'append'],
          description: 'read one document | append a block to it.',
        },
        doc: {
          type: 'string',
          description: `Which document: one of ${contextDocs.join(', ')}, or a path inside the book (a book's own layers included).`,
        },
        text: { type: 'string', description: 'Markdown to append (append only).' },
        bookId: BOOK_ID_PARAM,
      },
      required: ['action', 'doc'],
    },
    output: {
      schema: { type: 'object', additionalProperties: true },
      render: (_args, value) => json(value),
    },
    async execute(args, exec) {
      guard(exec)
      const service = await getService(exec.agent?.session?.header?.cwd)
      const input = (args ?? {}) as Record<string, unknown>
      const action = enumArg(input, 'action', ['read', 'append'] as const)
      // Not `enumArg`: the accepted set depends on the book's layout, and the service
      // is where that is known.
      const doc = requireString(input, 'doc', 'the document to read')
      try {
        const bookId = await bookOf(input, exec, service)
        if (action === 'read') {
          const found = await service.readContextDoc(bookId, doc)
          if (!found) return { bookId, found: false, path: doc, content: '' }
          return { bookId, found: true, path: found.path, words: found.words, content: found.content }
        }
        const written = await service.appendContextDoc(
          bookId,
          doc,
          requireString(input, 'text', 'the block to append'),
        )
        return { bookId, appended: true, path: written.path, words: written.words }
      } catch (cause) {
        rethrow(cause)
      }
    },
  })
}
