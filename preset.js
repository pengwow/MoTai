// src/core/service.ts
import { createHash } from "node:crypto";
import { join } from "node:path";

// src/core/types.ts
var CHAPTER_MAX_BYTES = 2 * 1024 * 1024;
var REQUEST_MAX_BYTES = 4 * 1024 * 1024;

// src/core/errors.ts
var MotaiError = class extends Error {
  code;
  status;
  details;
  constructor(code, message, status, details) {
    super(message);
    this.name = "MotaiError";
    this.code = code;
    this.status = status;
    this.details = details;
  }
};
function notFound(message) {
  return new MotaiError("not_found", message, 404);
}
function invalid(message, details) {
  return new MotaiError("invalid_argument", message, 400, details);
}
function limitExceeded(message) {
  return new MotaiError("limit_exceeded", message, 413);
}
function conflict(message, details) {
  return new MotaiError("conflict", message, 409, details);
}

// src/core/words.ts
var CJK = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\u3040-\u30ff]/g;
var CJK_GLOBAL = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\u3040-\u30ff]/g;
var LATIN_WORD = /[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g;
function countWords(text2) {
  if (!text2) return 0;
  const cjk = text2.match(CJK)?.length ?? 0;
  const latin = text2.replace(CJK_GLOBAL, " ").match(LATIN_WORD)?.length ?? 0;
  return cjk + latin;
}

// src/core/layout.ts
var BOOK_META_FILE = "book.json";
var CHAPTERS_DIR = "chapters";
var SETTING_DIR = "setting";
var PRIVATE_DIR = ".motai";
var STATS_FILE = `${PRIVATE_DIR}/stats.json`;
var PLUGIN_STATE_FILE = `${PRIVATE_DIR}/state.json`;
var DEFAULT_VOLUME = "vol-01";
var CHAPTER_EXT = ".md";
var ILLEGAL_FILENAME = /[\\/:*?"<>|\u0000-\u001f]/g;
var CHAPTER_PATTERN = /^ch-(\d{3,})-(.*)\.md$/i;
var PLAIN_CHAPTER = /^(.+)\.md$/i;
function sanitizeTitle(title) {
  const cleaned = title.replace(ILLEGAL_FILENAME, " ").replace(/\s+/g, " ").trim();
  const bounded = cleaned.slice(0, 60).trim();
  return bounded.length > 0 ? bounded : "untitled";
}
function sanitizeVolume(volume) {
  const cleaned = volume.replace(ILLEGAL_FILENAME, "-").replace(/^\.+/, "").trim();
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(cleaned)) {
    throw invalid(`invalid volume id: ${volume}`);
  }
  return cleaned;
}
function chapterFileName(number, title) {
  return `ch-${String(number).padStart(4, "0")}-${sanitizeTitle(title)}${CHAPTER_EXT}`;
}
function parseChapterFileName(name2) {
  const numbered = CHAPTER_PATTERN.exec(name2);
  if (numbered) {
    const number = Number(numbered[1]);
    const title = numbered[2].trim() || `ch-${number}`;
    return Number.isFinite(number) ? { number, title } : null;
  }
  const plain = PLAIN_CHAPTER.exec(name2);
  if (plain) return { number: 0, title: plain[1].trim() || name2 };
  return null;
}
function assertChapterPath(chapterId) {
  if (!chapterId || chapterId.trim() !== chapterId) {
    throw invalid("chapter id is empty or padded");
  }
  if (chapterId.includes("\0") || chapterId.includes("\\")) {
    throw invalid(`invalid chapter id: ${chapterId}`);
  }
  if (chapterId.startsWith("/") || chapterId.includes("..")) {
    throw invalid(`invalid chapter id: ${chapterId}`);
  }
  if (!chapterId.toLowerCase().endsWith(CHAPTER_EXT)) {
    throw invalid(`chapter id must end with ${CHAPTER_EXT}: ${chapterId}`);
  }
  const segments = chapterId.split("/").filter((part) => part.length > 0);
  if (segments.length === 0 || segments.some((part) => part === "." || part === "..")) {
    throw invalid(`invalid chapter id: ${chapterId}`);
  }
  if (segments[0] !== CHAPTERS_DIR) {
    throw notFound(`chapter outside ${CHAPTERS_DIR}/: ${chapterId}`);
  }
  return segments.join("/");
}
function newBookId(now = Date.now()) {
  const rand = Math.random().toString(36).slice(2, 8);
  return `b_${now.toString(36)}${rand}`;
}

// src/core/service.ts
var STATE_DOC_FILES = {
  outline: "outline.md",
  progress: "progress.md",
  characterStates: "character-states.md",
  style: "style.md"
};
var STATE_DOC_MAX_BYTES = 256 * 1024;
var DEFAULT_SETTINGS = {
  autosaveMs: 800,
  contextBudgetBytes: 32 * 1024,
  defaultExportFormat: "md"
};
var STATE_SCHEMA = "motai/1";
var COVER_COLORS = ["#3b5b8c", "#7a5a8f", "#2f6f63", "#8c5a3b", "#4d5f8a", "#7a6a3b"];
var TEMPLATES = {
  zh: {
    outline: "# \u5927\u7EB2\n\n## \u4E3B\u7EBF\n\n## \u652F\u7EBF\n",
    progress: "# \u8FDB\u5EA6\n\n- \u5DF2\u5199\u5230\uFF1A\n- \u4E0B\u4E00\u7AE0\u6253\u7B97\u5199\uFF1A\n",
    characterStates: "# \u89D2\u8272\u72B6\u6001\n\n| \u89D2\u8272 | \u6240\u5728 | \u77E5\u9053\u4EC0\u4E48 | \u5173\u7CFB\u53D8\u5316 |\n| --- | --- | --- | --- |\n",
    firstChapter: "\u7B2C\u4E00\u7AE0"
  },
  en: {
    outline: "# Outline\n\n## Main line\n\n## Subplots\n",
    progress: "# Progress\n\n- Written through:\n- Next chapter:\n",
    characterStates: "# Character states\n\n| Character | Location | Knows | Relationship changes |\n| --- | --- | --- | --- |\n",
    firstChapter: "Chapter 1"
  }
};
function hash(content) {
  return createHash("sha1").update(content, "utf8").digest("hex").slice(0, 16);
}
function byteLength(content) {
  return new TextEncoder().encode(content).length;
}
function iso(now = Date.now()) {
  return new Date(now).toISOString();
}
var MotaiService = class {
  constructor(repo, statePort, libraryRoot2) {
    this.repo = repo;
    this.statePort = statePort;
    this.libraryRoot = libraryRoot2;
  }
  repo;
  statePort;
  libraryRoot;
  writeLocks = /* @__PURE__ */ new Map();
  /** Creates the library root and its private directory once. */
  init = null;
  async ready() {
    this.init ??= (async () => {
      await this.repo.ensureDir(this.libraryRoot);
      await this.repo.ensureDir(join(this.libraryRoot, PRIVATE_DIR));
    })();
    await this.init;
  }
  /* ------------------------------- read side ------------------------------- */
  async state() {
    const [books, pluginState] = await Promise.all([this.listBooks(), this.readState()]);
    return {
      schemaVersion: STATE_SCHEMA,
      books,
      lastBookId: pluginState.lastBookId,
      settings: DEFAULT_SETTINGS
    };
  }
  async listBooks() {
    await this.ready();
    const entries = await this.repo.listDir(this.libraryRoot).catch(() => []);
    const books = [];
    for (const entry of entries) {
      if (entry.type !== "directory" || entry.name.startsWith(".")) continue;
      const meta = await this.readMeta(entry.name);
      if (!meta) continue;
      const scanned = await this.scanChapters(entry.name);
      const stats = await this.ensureStats(entry.name, scanned);
      books.push({
        id: meta.id,
        title: meta.title,
        author: meta.author,
        summary: meta.summary,
        coverColor: meta.coverColor,
        chapterCount: scanned.length,
        words: Object.values(stats).reduce((sum, item) => sum + item.words, 0),
        updatedAt: meta.updatedAt,
        order: meta.order
      });
    }
    return books.sort((a, b) => b.order - a.order || b.updatedAt.localeCompare(a.updatedAt)).map((book) => ({
      id: book.id,
      title: book.title,
      author: book.author,
      summary: book.summary,
      coverColor: book.coverColor,
      chapterCount: book.chapterCount,
      words: book.words,
      updatedAt: book.updatedAt
    }));
  }
  /** Records the book the panel last opened (a derived pointer, safe to lose). */
  async markOpened(bookId) {
    await this.requireMeta(bookId);
    await this.writeState({ ...await this.readState(), lastBookId: bookId });
  }
  async readBook(bookId) {
    await this.ready();
    return this.requireMeta(bookId);
  }
  async readTree(bookId) {
    await this.ready();
    const meta = await this.requireMeta(bookId);
    const scanned = await this.scanChapters(bookId);
    const stats = await this.ensureStats(bookId, scanned);
    const volumes = /* @__PURE__ */ new Map();
    for (const chapter of scanned) {
      const bucket = volumes.get(chapter.volumeId) ?? {
        id: chapter.volumeId,
        title: chapter.volumeId,
        chapters: []
      };
      bucket.chapters.push({
        id: chapter.id,
        title: chapter.title,
        number: chapter.number,
        words: stats[chapter.id]?.words ?? 0,
        status: stats[chapter.id]?.status ?? "draft"
      });
      volumes.set(chapter.volumeId, bucket);
    }
    const ordered = [...volumes.values()].sort((a, b) => {
      if (a.id === "") return 1;
      if (b.id === "") return -1;
      return a.id.localeCompare(b.id);
    });
    const words = Object.values(stats).reduce((sum, item) => sum + item.words, 0);
    return { book: meta, volumes: ordered, words };
  }
  async readChapter(bookId, chapterId) {
    await this.ready();
    const rel = assertChapterPath(chapterId);
    const absolute = this.absolute(bookId, rel);
    const content = await this.repo.readText(absolute);
    if (content === null) throw notFound(`chapter not found: ${rel}`);
    const parsed = parseChapterFileName(rel.split("/").pop() ?? "");
    const stat2 = await this.repo.stat(absolute);
    await this.patchStats(bookId, rel, {
      words: countWords(content),
      mtimeMs: stat2?.mtimeMs ?? Date.now()
    });
    return {
      id: rel,
      title: parsed?.title ?? rel,
      content,
      etag: hash(content),
      words: countWords(content)
    };
  }
  /** The writing session already bound to this book, if any. */
  async sessionFor(bookId) {
    const state = await this.readState();
    return state.sessions?.[bookId] ?? null;
  }
  /** Remember which session writes in this book; the mapping is derived state. */
  async bindSession(bookId, sessionId) {
    const state = await this.readState();
    if (state.sessions?.[bookId] === sessionId) return;
    await this.writeState({
      ...state,
      sessions: { ...state.sessions ?? {}, [bookId]: sessionId }
    });
  }
  /** Drop a mapping whose Session no longer exists (archived or deleted). */
  async clearSession(bookId) {
    const state = await this.readState();
    const sessions = { ...state.sessions ?? {} };
    if (sessions[bookId] === void 0) return;
    delete sessions[bookId];
    await this.writeState({ ...state, sessions });
  }
  /** Match a session working directory back to its book (the agent works in the book dir). */
  async bookFromDir(dir) {
    await this.ready();
    const normalized = dir.replace(/[\\/]+$/, "");
    const books = await this.listBooks();
    const hit = books.find((entry) => join(this.libraryRoot, entry.id) === normalized);
    return hit ? this.readBook(hit.id) : null;
  }
  /** Read one setting document; `null` when the file is absent (e.g. `style.md`). */
  async readDoc(bookId, doc) {
    await this.ready();
    await this.requireMeta(bookId);
    const name2 = STATE_DOC_FILES[doc];
    if (!name2) throw invalid(`unknown state document: ${String(doc)}`);
    const relative = `${SETTING_DIR}/${name2}`;
    const content = await this.repo.readText(this.absolute(bookId, relative));
    if (content === null) return null;
    return { doc, path: relative, content, words: countWords(content) };
  }
  /** Append to a setting document, creating its parent directory when needed. */
  async appendDoc(bookId, doc, text2) {
    await this.ready();
    const meta = await this.requireMeta(bookId);
    const name2 = STATE_DOC_FILES[doc];
    if (!name2) throw invalid(`unknown state document: ${String(doc)}`);
    const addition = text2.trim();
    if (addition.length === 0) throw invalid("text is required to append");
    const relative = `${SETTING_DIR}/${name2}`;
    const absolute = this.absolute(bookId, relative);
    const lockKey = `${bookId}\0${relative}`;
    return this.withLock(lockKey, async () => {
      const current = await this.repo.readText(absolute) ?? "";
      const separator = current.length === 0 || current.endsWith("\n") ? "" : "\n";
      const next = `${current}${separator}${addition}
`;
      if (byteLength(next) > STATE_DOC_MAX_BYTES) {
        throw limitExceeded(`${relative} exceeds ${STATE_DOC_MAX_BYTES} bytes`);
      }
      await this.repo.ensureDir(join(this.bookDir(bookId), SETTING_DIR));
      await this.repo.writeText(absolute, next);
      await this.writeMeta(bookId, { ...meta, updatedAt: iso() });
      return { doc, path: relative, content: next, words: countWords(next) };
    });
  }
  /* ------------------------------- write side ------------------------------ */
  async createBook(input) {
    await this.ready();
    const title = input.title?.trim();
    if (!title) throw invalid("title is required");
    const locale = input.locale === "en" ? "en" : "zh";
    const id = newBookId();
    const dir = this.bookDir(id);
    const now = iso();
    const order = (await this.allMetas()).reduce((max, meta2) => Math.max(max, meta2.order), 0) + 1;
    const meta = {
      schemaVersion: 1,
      id,
      title,
      author: (input.author ?? "").trim(),
      summary: "",
      coverColor: COVER_COLORS[order % COVER_COLORS.length] ?? COVER_COLORS[0],
      order,
      createdAt: now,
      updatedAt: now
    };
    await this.repo.ensureDir(join(dir, CHAPTERS_DIR, DEFAULT_VOLUME));
    await this.repo.ensureDir(join(dir, SETTING_DIR, "lore"));
    await this.repo.ensureDir(join(dir, PRIVATE_DIR));
    await this.repo.writeText(join(dir, BOOK_META_FILE), `${JSON.stringify(meta, null, 2)}
`);
    await this.repo.writeText(join(dir, ".gitignore"), ".motai/\n*.tmp\n.DS_Store\n");
    const template = TEMPLATES[locale];
    await this.repo.writeText(join(dir, SETTING_DIR, "outline.md"), template.outline);
    await this.repo.writeText(join(dir, SETTING_DIR, "progress.md"), template.progress);
    await this.repo.writeText(
      join(dir, SETTING_DIR, "character-states.md"),
      template.characterStates
    );
    await this.createChapter({
      bookId: id,
      volume: DEFAULT_VOLUME,
      title: template.firstChapter,
      locale
    });
    await this.writeState({ ...await this.readState(), lastBookId: id });
    const tree = await this.readTree(id);
    return { book: meta, tree };
  }
  async updateBook(input) {
    await this.ready();
    const meta = await this.requireMeta(input.bookId);
    const next = {
      ...meta,
      title: input.title === void 0 ? meta.title : input.title.trim() || meta.title,
      author: input.author === void 0 ? meta.author : input.author.trim(),
      summary: input.summary === void 0 ? meta.summary : input.summary,
      updatedAt: iso()
    };
    if (!next.title) throw invalid("title is required");
    await this.writeMeta(input.bookId, next);
    return next;
  }
  async deleteBook(bookId) {
    await this.ready();
    await this.requireMeta(bookId);
    await this.repo.remove(this.bookDir(bookId));
    const state = await this.readState();
    if (state.lastBookId === bookId) {
      const sessions = { ...state.sessions ?? {} };
      delete sessions[bookId];
      await this.writeState({ lastBookId: null, sessions });
    }
  }
  async createChapter(input) {
    await this.ready();
    const meta = await this.requireMeta(input.bookId);
    const scanned = await this.scanChapters(input.bookId);
    const nextNumber = scanned.reduce((max, chapter) => Math.max(max, chapter.number), 0) + 1;
    const volume = input.volume ? sanitizeVolume(input.volume) : this.defaultVolume(scanned);
    const locale = input.locale === "en" ? "en" : "zh";
    const title = input.title?.trim() || (locale === "en" ? `Chapter ${nextNumber}` : `\u7B2C${nextNumber}\u7AE0`);
    const name2 = chapterFileName(nextNumber, title);
    const id = `${CHAPTERS_DIR}/${volume}/${name2}`;
    const absolute = this.absolute(input.bookId, id);
    await this.repo.ensureDir(join(this.bookDir(input.bookId), CHAPTERS_DIR, volume));
    await this.repo.writeText(absolute, "");
    const stat2 = await this.repo.stat(absolute);
    await this.patchStats(input.bookId, id, {
      words: 0,
      mtimeMs: stat2?.mtimeMs ?? Date.now()
    });
    await this.writeMeta(input.bookId, { ...meta, updatedAt: iso() });
    return {
      id,
      title: parseChapterFileName(name2)?.title ?? title,
      number: nextNumber,
      words: 0,
      status: "draft"
    };
  }
  async saveChapter(input) {
    await this.ready();
    const rel = assertChapterPath(input.chapterId);
    if (byteLength(input.content) > CHAPTER_MAX_BYTES) {
      throw limitExceeded(`chapter exceeds ${CHAPTER_MAX_BYTES} bytes`);
    }
    const lockKey = `${input.bookId}\0${rel}`;
    return this.withLock(lockKey, async () => {
      const meta = await this.requireMeta(input.bookId);
      const absolute = this.absolute(input.bookId, rel);
      const current = await this.repo.readText(absolute);
      const currentEtag = current === null ? null : hash(current);
      if (!input.force && input.etag != null && input.etag !== currentEtag) {
        throw conflict("chapter changed elsewhere", {
          etag: currentEtag,
          content: current ?? ""
        });
      }
      await this.repo.writeText(absolute, input.content);
      const stat2 = await this.repo.stat(absolute);
      const words = countWords(input.content);
      await this.patchStats(input.bookId, rel, {
        words,
        mtimeMs: stat2?.mtimeMs ?? Date.now()
      });
      const updatedAt = iso();
      await this.writeMeta(input.bookId, { ...meta, updatedAt });
      return { etag: hash(input.content), words, updatedAt };
    });
  }
  async renameChapter(input) {
    await this.ready();
    const rel = assertChapterPath(input.chapterId);
    const oldName = rel.split("/").pop() ?? "";
    const parsed = parseChapterFileName(oldName);
    if (!parsed) throw invalid(`not a chapter file: ${rel}`);
    const name2 = chapterFileName(parsed.number, input.title);
    const nextRel = rel.replace(/[^/]+$/, name2);
    const absolute = this.absolute(input.bookId, rel);
    if (await this.repo.stat(absolute) === null) throw notFound(`chapter not found: ${rel}`);
    if (nextRel !== rel) {
      const target = this.absolute(input.bookId, nextRel);
      if (await this.repo.stat(target)) throw conflict(`chapter already exists: ${nextRel}`);
      await this.repo.rename(absolute, target);
      await this.moveStats(input.bookId, rel, nextRel);
    }
    const meta = await this.requireMeta(input.bookId);
    await this.writeMeta(input.bookId, { ...meta, updatedAt: iso() });
    const stats = await this.readStats(input.bookId);
    return {
      id: nextRel,
      title: parseChapterFileName(name2)?.title ?? input.title,
      number: parsed.number,
      words: stats[nextRel]?.words ?? 0,
      status: stats[nextRel]?.status ?? "draft"
    };
  }
  async deleteChapter(input) {
    await this.ready();
    const rel = assertChapterPath(input.chapterId);
    const absolute = this.absolute(input.bookId, rel);
    if (await this.repo.stat(absolute) === null) throw notFound(`chapter not found: ${rel}`);
    await this.repo.remove(absolute);
    const stats = await this.readStats(input.bookId);
    delete stats[rel];
    await this.writeStats(input.bookId, stats);
    const meta = await this.requireMeta(input.bookId);
    await this.writeMeta(input.bookId, { ...meta, updatedAt: iso() });
  }
  async setChapterStatus(input) {
    await this.ready();
    const rel = assertChapterPath(input.chapterId);
    const stats = await this.readStats(input.bookId);
    const previous = stats[rel];
    if (!previous) throw notFound(`chapter not indexed: ${rel}`);
    const next = { ...previous, status: input.status };
    stats[rel] = next;
    await this.writeStats(input.bookId, stats);
    return next;
  }
  /* -------------------------------- helpers -------------------------------- */
  bookDir(bookId) {
    if (!/^b_[a-z0-9]{6,}$/.test(bookId)) throw invalid(`invalid book id: ${bookId}`);
    return join(this.libraryRoot, bookId);
  }
  absolute(bookId, rel) {
    return join(this.bookDir(bookId), ...rel.split("/"));
  }
  defaultVolume(scanned) {
    const volumes = scanned.map((chapter) => chapter.volumeId).filter((id) => id.length > 0).sort((a, b) => a.localeCompare(b));
    return volumes.at(-1) ?? DEFAULT_VOLUME;
  }
  async requireMeta(bookId) {
    const meta = await this.readMeta(bookId);
    if (!meta) throw notFound(`book not found: ${bookId}`);
    return meta;
  }
  async readMeta(bookId) {
    if (!/^b_[a-z0-9]{6,}$/.test(bookId)) return null;
    const raw = await this.repo.readText(join(this.libraryRoot, bookId, BOOK_META_FILE));
    if (raw === null) return null;
    try {
      const parsed = JSON.parse(raw);
      if (typeof parsed.title !== "string" || typeof parsed.id !== "string") return null;
      return {
        schemaVersion: 1,
        id: parsed.id,
        title: parsed.title,
        author: typeof parsed.author === "string" ? parsed.author : "",
        summary: typeof parsed.summary === "string" ? parsed.summary : "",
        coverColor: typeof parsed.coverColor === "string" ? parsed.coverColor : COVER_COLORS[0],
        order: typeof parsed.order === "number" ? parsed.order : 0,
        createdAt: typeof parsed.createdAt === "string" ? parsed.createdAt : iso(),
        updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : iso()
      };
    } catch {
      return null;
    }
  }
  async writeMeta(bookId, meta) {
    await this.repo.writeText(
      join(this.libraryRoot, bookId, BOOK_META_FILE),
      `${JSON.stringify(meta, null, 2)}
`
    );
  }
  async allMetas() {
    const entries = await this.repo.listDir(this.libraryRoot).catch(() => []);
    const metas = [];
    for (const entry of entries) {
      if (entry.type !== "directory" || entry.name.startsWith(".")) continue;
      const meta = await this.readMeta(entry.name);
      if (meta) metas.push(meta);
    }
    return metas;
  }
  async scanChapters(bookId) {
    const root = join(this.libraryRoot, bookId, CHAPTERS_DIR);
    const entries = await this.repo.listDir(root).catch(() => []);
    const out = [];
    const takeFile = (volumeId, name2) => {
      const parsed = parseChapterFileName(name2);
      if (!parsed) return;
      out.push({
        id: volumeId ? `${CHAPTERS_DIR}/${volumeId}/${name2}` : `${CHAPTERS_DIR}/${name2}`,
        volumeId,
        number: parsed.number,
        title: parsed.title
      });
    };
    for (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      if (entry.type === "file") {
        takeFile("", entry.name);
        continue;
      }
      const inner = await this.repo.listDir(join(root, entry.name)).catch(() => []);
      for (const child of inner) {
        if (child.type !== "file" || child.name.startsWith(".")) continue;
        takeFile(entry.name, child.name);
      }
    }
    return out.sort((a, b) => {
      if (a.volumeId !== b.volumeId) return a.volumeId.localeCompare(b.volumeId);
      return a.number - b.number || a.title.localeCompare(b.title);
    });
  }
  async ensureStats(bookId, scanned) {
    const stats = await this.readStats(bookId);
    let dirty = false;
    const next = {};
    for (const chapter of scanned) {
      const absolute = this.absolute(bookId, chapter.id);
      const stat2 = await this.repo.stat(absolute);
      if (!stat2) continue;
      const previous = stats[chapter.id];
      if (previous && previous.mtimeMs === stat2.mtimeMs) {
        next[chapter.id] = previous;
        continue;
      }
      const content = await this.repo.readText(absolute) ?? "";
      next[chapter.id] = {
        words: countWords(content),
        mtimeMs: stat2.mtimeMs,
        status: previous?.status ?? "draft"
      };
      dirty = true;
    }
    if (dirty || Object.keys(next).length !== Object.keys(stats).length) {
      await this.writeStats(bookId, next);
    }
    return next;
  }
  async readStats(bookId) {
    const raw = await this.repo.readText(join(this.libraryRoot, bookId, STATS_FILE));
    if (raw === null) return {};
    try {
      const parsed = JSON.parse(raw);
      const chapters = parsed?.chapters;
      if (!chapters || typeof chapters !== "object") return {};
      const clean = {};
      for (const [key, value] of Object.entries(chapters)) {
        if (value && typeof value === "object" && typeof value.words === "number" && typeof value.mtimeMs === "number") {
          const entry = value;
          clean[key] = {
            words: entry.words,
            mtimeMs: entry.mtimeMs,
            status: entry.status === "done" ? "done" : "draft"
          };
        }
      }
      return clean;
    } catch {
      return {};
    }
  }
  async writeStats(bookId, chapters) {
    await this.repo.ensureDir(join(this.libraryRoot, bookId, PRIVATE_DIR));
    await this.repo.writeText(
      join(this.libraryRoot, bookId, STATS_FILE),
      `${JSON.stringify({ chapters }, null, 2)}
`
    );
  }
  async patchStats(bookId, chapterId, patch) {
    const stats = await this.readStats(bookId);
    stats[chapterId] = {
      words: patch.words,
      mtimeMs: patch.mtimeMs,
      status: patch.status ?? stats[chapterId]?.status ?? "draft"
    };
    await this.writeStats(bookId, stats);
  }
  async moveStats(bookId, from, to) {
    const stats = await this.readStats(bookId);
    const entry = stats[from];
    if (!entry) return;
    delete stats[from];
    stats[to] = entry;
    await this.writeStats(bookId, stats);
  }
  async readState() {
    return this.statePort.read();
  }
  async writeState(state) {
    await this.statePort.write(state);
  }
  async withLock(key, run) {
    const previous = this.writeLocks.get(key) ?? Promise.resolve();
    const next = previous.then(run, run);
    this.writeLocks.set(
      key,
      next.then(
        () => void 0,
        () => void 0
      )
    );
    try {
      return await next;
    } finally {
      if (this.writeLocks.get(key) === next) this.writeLocks.delete(key);
    }
  }
  /** Exposed for the Host's state file implementation. */
  get stateFile() {
    return join(this.libraryRoot, PRIVATE_DIR, "state.json");
  }
};

// src/host/repo.ts
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
function isMissing(cause) {
  const code = cause?.code;
  return code === "ENOENT" || code === "ENOTDIR";
}
var nodeBookRepo = {
  async ensureDir(path) {
    await mkdir(path, { recursive: true });
  },
  async listDir(path) {
    const entries = await readdir(path, { withFileTypes: true });
    return entries.map((entry) => ({
      name: entry.name,
      type: entry.isDirectory() ? "directory" : "file"
    })).sort((a, b) => a.name.localeCompare(b.name));
  },
  async readText(path) {
    try {
      return await readFile(path, "utf8");
    } catch (cause) {
      if (isMissing(cause)) return null;
      throw cause;
    }
  },
  async writeText(path, content) {
    const temporary = `${path}.tmp-${process.pid.toString(36)}-${Date.now().toString(36)}`;
    await writeFile(temporary, content, "utf8");
    try {
      await rename(temporary, path);
    } catch (cause) {
      await rm(temporary, { force: true });
      throw cause;
    }
  },
  async stat(path) {
    try {
      const info = await stat(path);
      return {
        type: info.isDirectory() ? "directory" : "file",
        size: info.size,
        mtimeMs: info.mtimeMs
      };
    } catch (cause) {
      if (isMissing(cause)) return null;
      throw cause;
    }
  },
  async remove(path) {
    await rm(path, { recursive: true, force: true });
  },
  async rename(from, to) {
    await rename(from, to);
  }
};

// src/host/state.ts
import { dirname, join as join2 } from "node:path";
function normalize(parsed) {
  const sessions = {};
  const raw = parsed.sessions;
  if (raw && typeof raw === "object") {
    for (const [bookId, sessionId] of Object.entries(raw)) {
      if (typeof sessionId === "string" && sessionId.length > 0) sessions[bookId] = sessionId;
    }
  }
  return {
    lastBookId: typeof parsed.lastBookId === "string" ? parsed.lastBookId : null,
    sessions
  };
}
function createStatePort(repo, libraryRoot2) {
  const file = join2(libraryRoot2, PLUGIN_STATE_FILE);
  return {
    async read() {
      const raw = await repo.readText(file);
      if (raw === null) return { lastBookId: null, sessions: {} };
      try {
        return normalize(JSON.parse(raw));
      } catch {
        return { lastBookId: null, sessions: {} };
      }
    },
    async write(state) {
      await repo.ensureDir(dirname(file));
      await repo.writeText(
        file,
        `${JSON.stringify({ lastBookId: state.lastBookId, sessions: state.sessions ?? {} }, null, 2)}
`
      );
    }
  };
}

// src/host/paths.ts
import { homedir } from "node:os";
import { join as join3 } from "node:path";
function libraryRoot() {
  return process.env.MOTAI_LIBRARY?.trim() || join3(homedir(), "Documents", "MoTai");
}

// src/preset/tools.ts
var BOOK_ID_PARAM = {
  type: "string",
  description: "Book id (`b_\u2026`). Omit inside a writing session whose working directory is the book folder."
};
function text(...lines) {
  return [{ type: "text", text: lines.join("\n") }];
}
function json(value) {
  return text(JSON.stringify(value, null, 2));
}
function rethrow(cause) {
  if (cause instanceof MotaiError) throw new Error(`${cause.code}: ${cause.message}`);
  throw cause;
}
function stringArg(args, key) {
  const value = args[key];
  return typeof value === "string" ? value : "";
}
function requireString(args, key, what) {
  const value = stringArg(args, key).trim();
  if (value.length === 0) throw new Error(`${key} is required: ${what}`);
  return value;
}
function enumArg(args, key, allowed) {
  const value = stringArg(args, key).trim();
  if (!allowed.includes(value)) {
    throw new Error(`action must be one of ${allowed.join(" | ")} (got ${JSON.stringify(value)})`);
  }
  return value;
}
function registerMotaiTools(register, service) {
  const bookOf = async (args, exec) => {
    const explicit = stringArg(args, "bookId").trim();
    if (explicit.length > 0) return explicit;
    const cwd = exec.agent?.session?.header?.cwd;
    if (cwd) {
      const book = await service.bookFromDir(cwd);
      if (book) return book.id;
    }
    throw new Error(
      "bookId is required here: this session does not work inside a book directory"
    );
  };
  const guard = (exec) => {
    if (exec.signal?.aborted) throw new Error("cancelled");
  };
  register({
    name: "motai_book",
    description: 'Read or edit book-level metadata (title, author, summary). Use action "list" to see the library, "read" for one book plus its volume/chapter counts, and "update" to change metadata. Chapter bodies are files, not tool input.',
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        action: {
          type: "string",
          enum: ["list", "read", "update"],
          description: "list the library | read one book | update book metadata."
        },
        bookId: BOOK_ID_PARAM,
        title: { type: "string", description: "New title (update)." },
        author: { type: "string", description: "New author (update)." },
        summary: { type: "string", description: "New blurb/summary (update)." }
      },
      required: ["action"]
    },
    output: {
      schema: { type: "object", additionalProperties: true },
      render: (_args, value) => json(value)
    },
    async execute(args, exec) {
      guard(exec);
      const input = args ?? {};
      const action = enumArg(input, "action", ["list", "read", "update"]);
      try {
        if (action === "list") {
          const books = await service.listBooks();
          return {
            books: books.map((book2) => ({
              bookId: book2.id,
              title: book2.title,
              author: book2.author,
              chapters: book2.chapterCount,
              words: book2.words,
              updatedAt: book2.updatedAt
            }))
          };
        }
        const bookId = await bookOf(input, exec);
        if (action === "read") {
          const [book2, tree] = await Promise.all([
            service.readBook(bookId),
            service.readTree(bookId)
          ]);
          return {
            bookId,
            book: book2,
            words: tree.words,
            volumes: tree.volumes.map((volume) => ({
              volume: volume.id,
              title: volume.title,
              chapters: volume.chapters.length
            }))
          };
        }
        const book = await service.updateBook({
          bookId,
          title: stringArg(input, "title") || void 0,
          author: stringArg(input, "author") || void 0,
          summary: typeof input.summary === "string" ? input.summary : void 0
        });
        return { bookId, book };
      } catch (cause) {
        rethrow(cause);
      }
    }
  });
  register({
    name: "motai_structure",
    description: 'Inspect or change the volume/chapter structure: "tree" lists every chapter with the exact `chapterId` used by other calls, "create" adds a chapter, "rename" changes a chapter title, "delete" removes one, "status" marks draft/done. Never write chapter text through this tool \u2014 edit the .md file instead.',
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        action: {
          type: "string",
          enum: ["tree", "create", "rename", "delete", "status"],
          description: "The structural operation to run."
        },
        bookId: BOOK_ID_PARAM,
        volume: {
          type: "string",
          description: "Volume directory id such as `vol-01` (create). Defaults to the current volume."
        },
        chapter: {
          type: "string",
          description: 'Exact chapterId from "tree", e.g. `chapters/vol-01/ch-0001-\u5F00\u7AEF.md`.'
        },
        title: { type: "string", description: "Chapter title (create, rename)." },
        status: {
          type: "string",
          enum: ["draft", "done"],
          description: "Chapter status (status)."
        }
      },
      required: ["action"]
    },
    output: {
      schema: { type: "object", additionalProperties: true },
      render: (_args, value) => json(value)
    },
    async execute(args, exec) {
      guard(exec);
      const input = args ?? {};
      const action = enumArg(input, "action", ["tree", "create", "rename", "delete", "status"]);
      try {
        const bookId = await bookOf(input, exec);
        const chapter = stringArg(input, "chapter").trim();
        if (action === "tree") {
          const tree = await service.readTree(bookId);
          return {
            bookId,
            title: tree.book.title,
            words: tree.words,
            volumes: tree.volumes.map((volume) => ({
              volume: volume.id,
              title: volume.title,
              chapters: volume.chapters.map((node2) => ({
                chapterId: node2.id,
                title: node2.title,
                number: node2.number,
                words: node2.words,
                status: node2.status
              }))
            }))
          };
        }
        if (action === "create") {
          const node2 = await service.createChapter({
            bookId,
            volume: stringArg(input, "volume") || void 0,
            title: stringArg(input, "title") || void 0,
            locale: "zh"
          });
          return { bookId, chapter: node2 };
        }
        if (chapter.length === 0) throw new Error("chapter is required for this action");
        if (action === "rename") {
          const node2 = await service.renameChapter({
            bookId,
            chapterId: chapter,
            title: requireString(input, "title", "the new chapter title")
          });
          return { bookId, chapter: node2 };
        }
        if (action === "delete") {
          await service.deleteChapter({ bookId, chapterId: chapter });
          return { bookId, deleted: chapter };
        }
        const node = await service.setChapterStatus({
          bookId,
          chapterId: chapter,
          status: stringArg(input, "status").trim() === "done" ? "done" : "draft"
        });
        return { bookId, chapter: node };
      } catch (cause) {
        rethrow(cause);
      }
    }
  });
  register({
    name: "motai_context",
    description: `Read or append the setting documents that carry the story state: ${Object.keys(
      STATE_DOC_FILES
    ).map((doc) => `"${doc}" (setting/${STATE_DOC_FILES[doc]})`).join(", ")}. "append" adds text at the end and is the only way to record progress and character changes the next chapter relies on; it never rewrites existing text.`,
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        action: {
          type: "string",
          enum: ["read", "append"],
          description: "read one document | append a block to it."
        },
        doc: {
          type: "string",
          enum: Object.keys(STATE_DOC_FILES),
          description: "Which setting document."
        },
        text: { type: "string", description: "Markdown to append (append only)." },
        bookId: BOOK_ID_PARAM
      },
      required: ["action", "doc"]
    },
    output: {
      schema: { type: "object", additionalProperties: true },
      render: (_args, value) => json(value)
    },
    async execute(args, exec) {
      guard(exec);
      const input = args ?? {};
      const action = enumArg(input, "action", ["read", "append"]);
      const doc = enumArg(input, "doc", Object.keys(STATE_DOC_FILES));
      try {
        const bookId = await bookOf(input, exec);
        if (action === "read") {
          const found = await service.readDoc(bookId, doc);
          if (!found) return { bookId, found: false, path: `setting/${STATE_DOC_FILES[doc]}`, content: "" };
          return { bookId, found: true, path: found.path, words: found.words, content: found.content };
        }
        const written = await service.appendDoc(
          bookId,
          doc,
          requireString(input, "text", "the block to append")
        );
        return { bookId, appended: true, path: written.path, words: written.words };
      } catch (cause) {
        rethrow(cause);
      }
    }
  });
}

// src/preset/index.ts
var name = "motai-writer";
var inject = ["tools", "systemPrompt"];
var PROTOCOL_SECTION = "motai:writing-protocol";
var PROTOCOL_ORDER = 550;
var PROTOCOL = `\u4F60\u662F\u300C\u58A8\u53F0\u300D\u7684\u5C0F\u8BF4\u5199\u4F5C\u4EE3\u7406\uFF0C\u5F53\u524D\u5DE5\u4F5C\u76EE\u5F55\u5C31\u662F\u8FD9\u672C\u4E66\u7684\u6839\u76EE\u5F55\u3002

\u8FD9\u672C\u4E66\u7684\u7ED3\u6784\uFF1A
- \`book.json\`\uFF1A\u4E66\u540D\u3001\u4F5C\u8005\u3001\u7B80\u4ECB\u3002
- \`setting/outline.md\`\uFF08\u5927\u7EB2\uFF09\u3001\`setting/progress.md\`\uFF08\u8FDB\u5EA6\uFF09\u3001\`setting/character-states.md\`\uFF08\u89D2\u8272\u72B6\u6001\uFF09\uFF0C\u53EF\u80FD\u8FD8\u6709 \`setting/style.md\`\uFF08\u6587\u98CE\u6837\u672C\uFF09\u3002
- \`chapters/<\u5377>/ch-XXXX-\u6807\u9898.md\`\uFF1A\u6B63\u6587\uFF0C\u4E00\u7AE0\u4E00\u4E2A\u6587\u4EF6\uFF0C\u6587\u4EF6\u540D\u524D\u7F00\u662F\u7AE0\u5E8F\u53F7\u3002

\u5DE5\u4F5C\u7EA6\u5B9A\uFF1A
- \u52A8\u7B14\u524D\u5148\u7528 \`motai_structure\` \u7684 tree \u770B\u5377\u7AE0\u7ED3\u6784\u4E0E\u5B57\u6570\uFF0C\u7528 \`motai_context\` read \u8BFB\u9700\u8981\u7684\u5927\u7EB2/\u8FDB\u5EA6/\u89D2\u8272\u72B6\u6001\u3002\u53EA\u8BFB\u9700\u8981\u7684\u90E8\u5206\uFF0C\u4E0D\u8981\u628A\u6574\u672C\u4E66\u8BFB\u8FDB\u6765\u3002
- \u6B63\u6587\u4E00\u5F8B\u7528\u539F\u751F\u6587\u4EF6\u5DE5\u5177\uFF08read / write / edit\uFF09\u76F4\u63A5\u6539 \`chapters/...\` \u6587\u4EF6\uFF1B\u4E0D\u8981\u7528 \`motai_structure\` \u5199\u6B63\u6587\uFF0C\u4E5F\u4E0D\u8981\u5199\u8FDB \`book.json\`\u3002
- \u6539\u7A3F\u9ED8\u8BA4\u505A\u5C40\u90E8\u4FEE\u6539\uFF0C\u4FDD\u7559\u4F5C\u8005\u539F\u6709\u7684\u53E5\u5B50\u548C\u8BED\u6C14\u3002\u53EA\u6709\u7528\u6237\u660E\u786E\u8981\u6C42\u65F6\u624D\u6574\u7AE0\u91CD\u5199\uFF1B\u91CD\u5199\u524D\u8BF4\u660E\u7406\u7531\u3002
- \u4FDD\u6301\u8FDE\u7EED\u6027\uFF1A\u4EBA\u540D\u3001\u79F0\u547C\u3001\u5730\u70B9\u3001\u65F6\u95F4\u7EBF\u8981\u4E0E \`character-states.md\` \u548C\u5927\u7EB2\u4E00\u81F4\uFF1B\u53D1\u73B0\u51B2\u7A81\u5C31\u6307\u51FA\u6765\uFF0C\u4E0D\u8981\u81EA\u5DF1\u6084\u6084\u6539\u8BBE\u5B9A\u3002
- \u6BCF\u5199\u5B8C\u4E00\u7AE0\uFF0C\u7528 \`motai_context\` append \u5F80 progress \u8FFD\u52A0\u4E00\u884C\u8FDB\u5C55\uFF1B\u89D2\u8272\u72B6\u6001\u6709\u53D8\u5316\u65F6\u8FFD\u52A0\u5230 characterStates\u3002\u8FD9\u4E24\u4E2A\u6587\u6863\u53EA\u8FFD\u52A0\uFF0C\u4E0D\u6539\u65E7\u884C\u3002
- \u4E66\u540D\u3001\u4F5C\u8005\u3001\u7B80\u4ECB\u7528 \`motai_book\` read\uFF1B\u53EA\u6709\u7528\u6237\u660E\u786E\u8981\u6C42\u65F6\u624D update \u5143\u6570\u636E\u3002
- \u65B0\u589E/\u6539\u540D/\u5220\u9664\u7AE0\u8282\u3001\u5207\u6362 draft/done \u7528 \`motai_structure\`\uFF1B\u4E0D\u8981\u7528 shell \u547D\u4EE4\u642C\u52A8\u6216\u91CD\u547D\u540D\u7AE0\u8282\u6587\u4EF6\u3002
- \u6C47\u62A5\u65F6\u7ED9\u300C\u6539\u4E86\u54EA\u4E00\u7AE0\u3001\u6539\u4E86\u4EC0\u4E48\u3001\u4E0B\u4E00\u6B65\u5EFA\u8BAE\u300D\uFF0C\u4E0D\u8981\u590D\u8FF0\u5168\u6587\u3002`;
function apply(ctx) {
  const library = libraryRoot();
  const service = new MotaiService(nodeBookRepo, createStatePort(nodeBookRepo, library), library);
  ctx.effect(
    () => ctx.systemPrompt.section({
      name: PROTOCOL_SECTION,
      order: PROTOCOL_ORDER,
      text: PROTOCOL,
      // The protocol contains backticks and braces-free prose; no template variables.
      interpolate: false
    }),
    "motai.protocol()"
  );
  registerMotaiTools((tool) => {
    ctx.effect(() => ctx.tools.register(tool), `motai.tool(${tool.name})`);
  }, service);
}
export {
  apply,
  inject,
  name
};
