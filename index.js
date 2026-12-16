// src/host/index.ts
import { Buffer as Buffer2 } from "node:buffer";
import { statSync as statSync2 } from "node:fs";
import { realpath, stat as stat4 } from "node:fs/promises";
import { homedir as homedir2 } from "node:os";
import { basename as basename3, dirname as dirname6, join as join9, resolve as resolve2, sep as sep3 } from "node:path";

// src/core/types.ts
var IMPORT_MAX_BYTES = 64 * 1024 * 1024;
var LIBRARY_PACKAGE_MAX_BYTES = 256 * 1024 * 1024;
var IMPORT_CHUNK_BYTES = 2 * 1024 * 1024;
var IMPORT_MAX_CHAPTERS = 5e3;
var IMPORT_PREVIEW_CHAPTERS = 12;
var CHAPTER_MAX_BYTES = 2 * 1024 * 1024;
var REQUEST_MAX_BYTES = 4 * 1024 * 1024;
var PUBLISH_MAX_EXCEPTIONS = 120;
var PUBLISH_MAX_TAGS = 20;
var PUBLISH_PACK_MAX_CHAPTERS = 100;
var PUBLISH_PACK_MAX_BYTES = 8 * 1024 * 1024;
var PUBLISH_LOG_MAX = 200;

// src/core/words.ts
var CJK = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\u3040-\u30ff]/g;
var CJK_GLOBAL = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\u3040-\u30ff]/g;
var LATIN_WORD = /[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g;
function countWords(text4) {
  if (!text4) return 0;
  const cjk = text4.match(CJK)?.length ?? 0;
  const latin = text4.replace(CJK_GLOBAL, " ").match(LATIN_WORD)?.length ?? 0;
  return cjk + latin;
}

// src/core/import.ts
var PREAMBLE_TITLE = "\u524D\u8A00";
var PREAMBLE_TITLE_EN = "Preface";
var CN_NUM = "0-9\uFF10-\uFF19\u4E00\u4E8C\u4E09\u56DB\u4E94\u516D\u4E03\u516B\u4E5D\u5341\u767E\u5343\u96F6\u4E24\u3007";
var SEP = "\\s\u3000:\uFF1A.\u3001\xB7\u2014\\-";
var IMPORT_PATTERNS = [
  {
    id: "cn",
    label: { zh: "\u4E2D\u6587\u7AE0\u8282\uFF08\u7B2CX\u7AE0 / \u7B2CX\u8282 + \u7B2CX\u5377\uFF09", en: "Chinese headings (\u7B2CX\u7AE0, with \u7B2CX\u5377)" },
    sample: "\u7B2C\u4E00\u7AE0 \u521D\u9047",
    heading: new RegExp(`^\u7B2C\\s*[${CN_NUM}]+\\s*[\u7AE0\u56DE\u8282\u7BC7](?:[${SEP}]+.*)?$`),
    volume: new RegExp(`^\u7B2C\\s*[${CN_NUM}]+\\s*\u5377(?:[${SEP}]+.*)?$`)
  },
  {
    id: "cn-chapter",
    label: { zh: "\u4E2D\u6587\u7AE0\u8282\uFF08\u53EA\u8BA4\u300C\u7B2CX\u7AE0 / \u7B2CX\u56DE\u300D\uFF09", en: "Chinese headings (\u7B2CX\u7AE0 / \u7B2CX\u56DE only)" },
    sample: "\u7B2C\u5341\u4E8C\u56DE \u591C\u884C",
    heading: new RegExp(`^\u7B2C\\s*[${CN_NUM}]+\\s*[\u7AE0\u56DE](?:[${SEP}]+.*)?$`)
  },
  {
    id: "markdown",
    label: { zh: "Markdown \u6807\u9898\uFF08# / ## / ###\uFF09", en: "Markdown headings (# / ## / ###)" },
    sample: "## \u7B2C\u4E00\u7AE0",
    heading: /^#{1,3}[ \t]+\S/,
    clean: (line) => line.replace(/^#{1,3}[ \t]+/, "").trim()
  },
  {
    id: "chapter-en",
    label: { zh: "\u82F1\u6587\u7AE0\u8282\uFF08Chapter N\uFF09", en: "English headings (Chapter N)" },
    sample: "Chapter 7 The Gate",
    heading: /^chapter\s+([0-9]+|[ivxlcdm]+)\b/i,
    volume: /^(?:part|book|volume)\s+([0-9]+|[ivxlcdm]+)\b/i
  }
];
var DEFAULT_IMPORT_PATTERN = "cn";
function importPattern(id) {
  const found = IMPORT_PATTERNS.find((pattern) => pattern.id === id);
  return found ? found.id : DEFAULT_IMPORT_PATTERN;
}
function importPatternList() {
  return IMPORT_PATTERNS.map(({ id, label, sample }) => ({ id, label, sample }));
}
function tryDecode(bytes, encoding) {
  try {
    return new TextDecoder(encoding, { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}
function decodeManuscript(bytes) {
  const warnings = [];
  const at = (index) => bytes[index] ?? 0;
  if (at(0) === 239 && at(1) === 187 && at(2) === 191) {
    return { text: new TextDecoder("utf-8").decode(bytes.subarray(3)), encoding: "utf-8", warnings };
  }
  if (at(0) === 255 && at(1) === 254) {
    const text4 = tryDecode(bytes.subarray(2), "utf-16le");
    if (text4 != null) return { text: text4, encoding: "utf-16le", warnings };
    warnings.push("utf-16le BOM could not be decoded; fell back to utf-8");
  }
  if (at(0) === 254 && at(1) === 255) {
    const text4 = tryDecode(bytes.subarray(2), "utf-16be");
    if (text4 != null) return { text: text4, encoding: "utf-16be", warnings };
    warnings.push("utf-16be BOM could not be decoded; fell back to utf-8");
  }
  if (bytes.length >= 4 && at(1) === 0 && at(3) === 0) {
    const text4 = tryDecode(bytes, "utf-16le");
    if (text4 != null) return { text: text4, encoding: "utf-16le", warnings };
  }
  const utf82 = tryDecode(bytes, "utf-8");
  if (utf82 != null) return { text: utf82, encoding: "utf-8", warnings };
  const gb = tryDecode(bytes, "gb18030");
  if (gb != null) return { text: gb, encoding: "gb18030", warnings };
  warnings.push("no strict decoder matched; some characters may be wrong");
  return { text: new TextDecoder("utf-8").decode(bytes), encoding: "utf-8", warnings };
}
function bodyOf(lines) {
  return lines.join("\n").replace(/^\n+/, "").replace(/\s+$/, "");
}
function excerptOf(body) {
  const flat2 = body.replace(/\s+/g, " ").trim();
  return flat2.length > 80 ? `${flat2.slice(0, 80)}\u2026` : flat2;
}
function splitManuscript(text4, patternId, volumes, fallbackTitle) {
  const spec = IMPORT_PATTERNS.find((pattern) => pattern.id === patternId) ?? IMPORT_PATTERNS[0];
  const warnings = [];
  const normalized = text4.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const chapters = [];
  const volumesSeen = [];
  let currentVolume = "";
  let current = null;
  const preamble = [];
  const flush = () => {
    if (!current) return;
    const body = bodyOf(current.body);
    chapters.push({ title: current.title, volume: currentVolume, body, words: countWords(body) });
    current = null;
  };
  for (const line of normalized.split("\n")) {
    const trimmed2 = line.trim();
    if (volumes && spec.volume && spec.volume.test(trimmed2)) {
      flush();
      currentVolume = trimmed2.slice(0, 80);
      if (!volumesSeen.includes(currentVolume)) volumesSeen.push(currentVolume);
      continue;
    }
    if (trimmed2.length > 0 && spec.heading.test(trimmed2)) {
      flush();
      const title = (spec.clean ? spec.clean(trimmed2) : trimmed2).slice(0, 80);
      current = { title: title.length > 0 ? title : fallbackTitle, body: [] };
      continue;
    }
    if (current) current.body.push(line);
    else preamble.push(line);
  }
  flush();
  const preambleBody = bodyOf(preamble);
  const hasPreamble = chapters.length > 0 && countWords(preambleBody) > 0;
  if (hasPreamble) {
    const title = /[\u4e00-\u9fff]/.test(normalized) ? PREAMBLE_TITLE : PREAMBLE_TITLE_EN;
    chapters.unshift({ title, volume: "", body: preambleBody, words: countWords(preambleBody) });
    warnings.push(`text before the first heading was kept as \u201C${title}\u201D`);
  }
  if (chapters.length === 0) {
    const body = bodyOf(normalized.split("\n"));
    if (countWords(body) === 0) {
      warnings.push("the file is empty");
      return { chapters: [], volumes: [], words: 0, warnings };
    }
    chapters.push({ title: fallbackTitle, volume: "", body, words: countWords(body) });
    warnings.push("no chapter headings matched this rule; the whole file became one chapter");
  }
  if (!volumes || !spec.volume) {
    for (const chapter of chapters) chapter.volume = "";
  }
  const words = chapters.reduce((sum, chapter) => sum + chapter.words, 0);
  const volumeList = chapters.reduce((list2, chapter) => {
    if (chapter.volume.length > 0 && !list2.includes(chapter.volume)) list2.push(chapter.volume);
    return list2;
  }, []);
  return { chapters, volumes: volumeList, words, warnings };
}
function titleFromFileName(fileName) {
  const base = fileName.split(/[\\/]/).pop() ?? fileName;
  const stripped = base.replace(/\.(txt|md|markdown|text)$/i, "").trim();
  return stripped.length > 0 ? stripped.slice(0, 60) : "imported";
}
function previewManuscript(input) {
  const patternId = importPattern(input.patternId);
  const volumes = input.volumes !== false;
  const decoded = decodeManuscript(input.bytes);
  const fallback = titleFromFileName(input.fileName);
  const split = splitManuscript(decoded.text, patternId, volumes, fallback);
  const rows = split.chapters.slice(0, IMPORT_PREVIEW_CHAPTERS).map((chapter, index) => ({
    index: index + 1,
    title: chapter.title,
    volume: chapter.volume,
    words: chapter.words,
    excerpt: excerptOf(chapter.body)
  }));
  return {
    fileName: input.fileName,
    encoding: decoded.encoding,
    patternId,
    patterns: importPatternList(),
    volumes,
    chapterCount: split.chapters.length,
    volumeCount: split.volumes.length,
    words: split.words,
    chapters: rows,
    truncated: split.chapters.length > rows.length,
    warnings: [...decoded.warnings, ...split.warnings]
  };
}

// src/core/rewrite.ts
var REWRITE_OPEN = "<<<\u6539\u5199";
var REWRITE_CLOSE = ">>>";

// src/core/palette.ts
var BOOK_PALETTES = [
  { from: "#2b3350", to: "#171a2b", ink: "#e8e2d4", accent: "#c75b41" },
  { from: "#3c4a3f", to: "#1e2823", ink: "#e6e6d8", accent: "#c9a24e" },
  { from: "#573b36", to: "#2a1c1a", ink: "#f0e2d6", accent: "#d08a5e" },
  { from: "#43395c", to: "#221d33", ink: "#e9e2f0", accent: "#b98ad1" },
  { from: "#4a4636", to: "#26251b", ink: "#eee7cf", accent: "#c8b071" },
  { from: "#2f4a52", to: "#17272c", ink: "#dfeaea", accent: "#6fb3b8" }
];
function paletteHints() {
  return BOOK_PALETTES.map(
    (palette) => `- \u5E95\u8272\u6E10\u53D8 ${palette.from} \u2192 ${palette.to}\uFF0C\u6587\u5B57 ${palette.ink}\uFF0C\u5F3A\u8C03 ${palette.accent}`
  ).join("\n");
}

// src/core/analysis.ts
var ANALYSIS_DIR = ".motai/analysis";
var ANALYSIS_EXTRACT_DIR = `${ANALYSIS_DIR}/extract`;
var ANALYSIS_RUNS_DIR = `${ANALYSIS_DIR}/runs`;
var ANALYSIS_MANIFEST_FILE = `${ANALYSIS_DIR}/manifest.json`;
var ANALYSIS_RUN_META = "run.json";
var ANALYSIS_PENDING = "pending.txt";
var ANALYSIS_REPORT = "report.md";
var ANALYSIS_STAGED_DIR = "files";
var ANALYSIS_SNAPSHOT_DIR = "chapters";
var AUTO_BEGIN = "<!-- motai:auto:begin -->";
var AUTO_END = "<!-- motai:auto:end -->";
var AUTO_HEADING = "## \u8BC6\u522B\u8865\u5145";
var ANALYSIS_BATCH = 20;
var MAX_DIFF_CELLS = 4e5;
var RUN_ID_PATTERN = /^[0-9a-z][0-9a-z-]{5,39}$/;
var ANALYSIS_LAYERS = [
  "world",
  "cast",
  "plot",
  "beats",
  "state"
];
function isAnalysisLayer(value) {
  return typeof value === "string" && ANALYSIS_LAYERS.includes(value);
}
function chapterKey(chapterId) {
  const prefix = "chapters/";
  return chapterId.startsWith(prefix) ? chapterId.slice(prefix.length) : chapterId;
}
function analysisExtractRelPath(chapterId) {
  return `${ANALYSIS_DIR}/extract/${chapterKey(chapterId)}`;
}
function analysisRunRelPath(runId) {
  if (!RUN_ID_PATTERN.test(runId)) throw new Error(`invalid run id: ${runId}`);
  return `${ANALYSIS_DIR}/runs/${runId}`;
}
function analysisSnapshotRelPath(runId, chapterId) {
  return `${analysisRunRelPath(runId)}/chapters/${chapterKey(chapterId)}`;
}
function analysisStagedRelPath(runId, docPath) {
  return `${analysisRunRelPath(runId)}/files/${docPath}`;
}
var EMPTY_LIVE = {
  reads: [],
  cards: [],
  staged: [],
  readNow: null,
  writingNow: null,
  line: null,
  report: false,
  updatedAt: 0,
  streamingAt: 0
};
var READ_TOOLS = /* @__PURE__ */ new Set(["read", "read_file"]);
var WRITE_TOOLS = /* @__PURE__ */ new Set(["write", "write_file", "edit", "multi_edit"]);
function textOfMessage(message) {
  if (message === null || typeof message !== "object") return "";
  const content = message.content;
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  let text4 = "";
  for (const part of content) {
    if (part === null || typeof part !== "object") continue;
    const block2 = part;
    if (block2.type === "text" && typeof block2.text === "string") text4 += block2.text;
  }
  return text4;
}
function argsOf(raw) {
  if (typeof raw !== "string" || raw.length === 0) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed !== null && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}
function tailAfter(path, marker) {
  const normalized = path.replaceAll("\\", "/");
  const at = normalized.indexOf(marker);
  return at < 0 ? null : normalized.slice(at + marker.length);
}
function pushOnce(list2, value) {
  return list2.includes(value) ? list2 : [...list2, value];
}
function applyAnalysisEvent(state, event, run2) {
  const type = typeof event.type === "string" ? event.type : "";
  const time = typeof event.time === "number" ? event.time : Date.now();
  const data = event.data ?? {};
  if (type === "tool/call") {
    const name = typeof data.name === "string" ? data.name : "";
    const args = argsOf(data.arguments);
    const path = typeof args.file_path === "string" ? args.file_path : typeof args.path === "string" ? args.path : "";
    const runDir = analysisRunRelPath(run2.runId);
    if (path.length > 0 && READ_TOOLS.has(name)) {
      const key = tailAfter(path, `${runDir}/${ANALYSIS_SNAPSHOT_DIR}/`);
      const chapter = key === null ? void 0 : run2.chapters.find((entry) => chapterKey(entry.id) === key);
      if (key !== null && chapter !== void 0) {
        return { ...state, reads: pushOnce(state.reads, key), readNow: chapter.title, updatedAt: time };
      }
    }
    if (path.length > 0 && WRITE_TOOLS.has(name)) {
      const card = tailAfter(path, `${ANALYSIS_EXTRACT_DIR}/`);
      const cardChapter = card === null ? void 0 : run2.chapters.find((entry) => chapterKey(entry.id) === card);
      if (card !== null && cardChapter !== void 0) {
        return { ...state, cards: pushOnce(state.cards, card), updatedAt: time };
      }
      if (path.endsWith(`${runDir}/${ANALYSIS_REPORT}`)) {
        return { ...state, report: true, updatedAt: time };
      }
      const staged = tailAfter(path, `${runDir}/${ANALYSIS_STAGED_DIR}/`);
      if (staged !== null && staged.toLowerCase().endsWith(".md")) {
        return { ...state, staged: pushOnce(state.staged, staged), writingNow: staged, updatedAt: time };
      }
    }
    return { ...state, updatedAt: time };
  }
  if (type === "assistant/message") {
    const said = textOfMessage(data.message).trim();
    return {
      ...state,
      updatedAt: time,
      line: said.length > 0 ? said.slice(0, 200) : state.line
    };
  }
  if (type === "turn/start" || type === "turn/end") return { ...state, updatedAt: time };
  return state;
}
function scanAutoRegion(content) {
  const begins = [];
  let index = 0;
  for (; ; ) {
    const found = content.indexOf(AUTO_BEGIN, index);
    if (found === -1) break;
    begins.push(found);
    index = found + AUTO_BEGIN.length;
  }
  if (begins.length === 0) {
    return content.includes(AUTO_END) ? { kind: "broken", reason: "unterminated" } : { kind: "none" };
  }
  if (begins.length > 1) return { kind: "broken", reason: "multiple" };
  const begin = begins[0];
  const end = content.indexOf(AUTO_END, begin + AUTO_BEGIN.length);
  if (end === -1) return { kind: "broken", reason: "unterminated" };
  const innerStart = begin + AUTO_BEGIN.length;
  return {
    kind: "one",
    region: {
      begin,
      end: end + AUTO_END.length,
      inner: content.slice(innerStart, end)
    }
  };
}
function normalizeInner(inner) {
  return inner.replace(/^[ \t]*\r?\n/, "").replace(/\r?\n[ \t]*$/, "");
}
function block(inner) {
  const body = normalizeInner(inner);
  return body.length === 0 ? `${AUTO_BEGIN}
${AUTO_END}` : `${AUTO_BEGIN}
${body}
${AUTO_END}`;
}
function spliceAutoRegion(target, staged) {
  const scanned = scanAutoRegion(staged);
  if (scanned.kind !== "one") {
    return { content: target, kind: "invalid", added: 0, removed: 0 };
  }
  const stagedInner = normalizeInner(scanned.region.inner);
  if (target.trim().length === 0) {
    return {
      content: staged,
      kind: "create",
      ...lineChanges("", staged)
    };
  }
  const current = scanAutoRegion(target);
  if (current.kind === "broken") {
    return { content: target, kind: "invalid", added: 0, removed: 0 };
  }
  if (current.kind === "one") {
    const next2 = target.slice(0, current.region.begin + AUTO_BEGIN.length) + `
${stagedInner}
` + target.slice(current.region.end - AUTO_END.length);
    if (next2 === target) return { content: target, kind: "noop", added: 0, removed: 0 };
    return {
      content: next2,
      kind: "update",
      ...lineChanges(current.region.inner, stagedInner)
    };
  }
  const tail = target.endsWith("\n") ? "" : "\n";
  const next = `${target}${tail}
${AUTO_HEADING}

${block(stagedInner)}
`;
  return { content: next, kind: "update", ...lineChanges("", stagedInner) };
}
function lineChanges(before, after) {
  if (before === after) return { added: 0, removed: 0 };
  const left = before.length === 0 ? [] : before.split("\n");
  const right = after.length === 0 ? [] : after.split("\n");
  if (left.length === 0) return { added: right.length, removed: 0 };
  if (right.length === 0) return { added: 0, removed: left.length };
  if (left.length * right.length > MAX_DIFF_CELLS) {
    return { added: right.length, removed: left.length };
  }
  let previous = new Int32Array(right.length + 1);
  let current = new Int32Array(right.length + 1);
  for (let row = 1; row <= left.length; row += 1) {
    for (let column = 1; column <= right.length; column += 1) {
      current[column] = left[row - 1] === right[column - 1] ? previous[column - 1] + 1 : Math.max(previous[column], current[column - 1]);
    }
    const swap = previous;
    previous = current;
    current = swap;
    current.fill(0);
  }
  const kept = previous[right.length];
  return { added: right.length - kept, removed: left.length - kept };
}
function cardIsUsable(card, hash2, depth) {
  if (!card || card.hash !== hash2) return false;
  return depth === "standard" || card.depth === "deep";
}
function scopeBatch(input) {
  const limit = Math.max(1, Math.trunc(input.limit ?? ANALYSIS_BATCH));
  const batch = [];
  const extract = [];
  const reuse = [];
  for (const chapter of input.chapters) {
    if (batch.length >= limit) break;
    if (input.volume && chapter.volume !== input.volume) continue;
    const coveredHash = input.coverage[chapter.id];
    const covered = coveredHash !== void 0 && coveredHash === chapter.hash;
    const beatsMissing = input.beats[chapter.id] === void 0;
    const pending = input.layer === "beats" ? beatsMissing || input.overwriteBeats === true : !covered;
    if (!pending) continue;
    batch.push({ id: chapter.id, words: chapter.words, hash: chapter.hash });
    if (input.layer === "beats") continue;
    if (cardIsUsable(input.extracts[chapter.id], chapter.hash, input.depth)) {
      reuse.push(chapter.id);
    } else {
      extract.push(chapter.id);
    }
  }
  return { batch, extract, reuse };
}
function coverageOf(chapters, manifest, layer, beats = {}, overwriteBeats = false) {
  const coverage = manifest.coverage[layer]?.chapters ?? {};
  let covered = 0;
  for (const chapter of chapters) {
    if (layer === "beats") {
      if (beats[chapter.id] !== void 0) covered += 1;
    } else if (coverage[chapter.id] === chapter.hash) {
      covered += 1;
    }
  }
  const pending = layer === "beats" && overwriteBeats ? chapters.length : chapters.length - covered;
  return { covered, pending, total: chapters.length };
}

// src/core/errors.ts
var MotaiError = class extends Error {
  code;
  status;
  details;
  constructor(code, message, status, details2) {
    super(message);
    this.name = "MotaiError";
    this.code = code;
    this.status = status;
    this.details = details2;
  }
};
function notFound(message) {
  return new MotaiError("not_found", message, 404);
}
function invalid(message, details2) {
  return new MotaiError("invalid_argument", message, 400, details2);
}
function limitExceeded(message) {
  return new MotaiError("limit_exceeded", message, 413);
}
function unavailable(message) {
  return new MotaiError("unavailable", message, 503);
}
function conflict(message, details2) {
  return new MotaiError("conflict", message, 409, details2);
}

// src/core/chapter-file.ts
var CHAPTER_EXT = ".md";
var ILLEGAL_FILENAME = /[\\/:*?"<>|\u0000-\u001f]/g;
var CHAPTER_PATTERN = /^ch-(\d{3,})-(.*)\.md$/i;
var PLAIN_CHAPTER = /^(.+)\.md$/i;
function sanitizeTitle(title) {
  const cleaned = title.replace(ILLEGAL_FILENAME, " ").replace(/\s+/g, " ").trim();
  const bounded = cleaned.slice(0, 60).trim();
  return bounded.length > 0 ? bounded : "untitled";
}
function chapterFileName(number, title) {
  return `ch-${String(number).padStart(4, "0")}-${sanitizeTitle(title)}${CHAPTER_EXT}`;
}
function parseChapterFileName(name) {
  const numbered = CHAPTER_PATTERN.exec(name);
  if (numbered) {
    const number = Number(numbered[1]);
    const title = numbered[2].trim() || `ch-${number}`;
    return Number.isFinite(number) ? { number, title } : null;
  }
  const plain = PLAIN_CHAPTER.exec(name);
  if (plain) return { number: 0, title: plain[1].trim() || name };
  return null;
}

// src/core/layout.ts
var BOOK_META_FILE = "book.json";
var CHAPTERS_DIR = "chapters";
var SETTING_DIR = "setting";
var PRIVATE_DIR = ".motai";
var LORE_DIR = `${SETTING_DIR}/lore`;
var BEATS_DIR = `${SETTING_DIR}/beats`;
var LAYOUT_V2 = 2;
var WORLD_DIR = "world";
var ARCS_DIR = `${WORLD_DIR}/arcs`;
var CAST_DIR = "cast";
var PLOT_DIR = "plot";
var PLOT_BEATS_DIR = `${PLOT_DIR}/beats`;
var STATE_DIR = "state";
var README_FILE = "README.md";
var CHAPTER_TEMPLATE_FILE = `${CHAPTERS_DIR}/_template.md`;
var ASSETS_DIR = "assets";
var ASSETS_MEDIA_DIR = `${ASSETS_DIR}/media`;
var PRODUCTIONS_DIR = "productions";
var PRODUCTION_META_FILE = "production.json";
var MEDIA_EXTENSIONS = [
  "png",
  "jpg",
  "jpeg",
  "webp",
  "gif",
  "svg",
  "mp4",
  "mov",
  "m4a",
  "mp3",
  "wav"
];
var BOOK_GITIGNORE = [
  ".motai/",
  "*.tmp",
  ".DS_Store",
  "",
  "# \u6210\u7247\u4E0D\u8FDB\u7248\u672C\uFF0C\u53EA\u7559\u540C\u76EE\u5F55\u7684 tk-*.json",
  "productions/*/takes/**/*.mp4",
  "productions/*/takes/**/*.mov",
  "productions/*/takes/**/*.m4a",
  "productions/*/takes/**/*.mp3",
  "productions/*/takes/**/*.wav",
  "productions/*/takes/**/*.png",
  "productions/*/takes/**/*.jpg",
  ""
].join("\n");
var DOC_LAYERS = ["world", "cast", "plot", "state"];
var DOC_LAYER_DIR = {
  world: WORLD_DIR,
  cast: CAST_DIR,
  plot: PLOT_DIR,
  state: STATE_DIR
};
function bookLayout(meta) {
  return meta.schemaVersion === LAYOUT_V2 ? LAYOUT_V2 : 1;
}
function beatsDir(layout) {
  return layout === LAYOUT_V2 ? PLOT_BEATS_DIR : BEATS_DIR;
}
var STATS_FILE = `${PRIVATE_DIR}/stats.json`;
var COVERS_DIR = `${PRIVATE_DIR}/covers`;
var GUIDE_FILE = `${PRIVATE_DIR}/guide.json`;
var PLUGIN_STATE_FILE = `${PRIVATE_DIR}/state.json`;
var DEFAULT_VOLUME = "vol-01";
function sanitizeVolume(volume) {
  const cleaned = volume.replace(ILLEGAL_FILENAME, "-").replace(/^\.+/, "").trim();
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(cleaned)) {
    throw invalid(`invalid volume id: ${volume}`);
  }
  return cleaned;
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
var LORE_PATTERN = /\.md$/i;
function assertLorePath(path) {
  if (!path || path.trim() !== path) throw invalid("lore path is empty or padded");
  if (path.includes("\0") || path.includes("\\") || path.startsWith("/") || path.includes("..")) {
    throw invalid(`invalid lore path: ${path}`);
  }
  if (!LORE_PATTERN.test(path)) throw invalid(`lore path must end with .md: ${path}`);
  const segments = path.split("/").filter((part) => part.length > 0);
  if (segments.some((part) => part === "." || part === "..")) {
    throw invalid(`invalid lore path: ${path}`);
  }
  if (segments.length < 3 || segments[0] !== SETTING_DIR || segments[1] !== "lore") {
    throw notFound(`lore path outside ${LORE_DIR}/: ${path}`);
  }
  return segments.join("/");
}
function splitLorePath(path) {
  const segments = assertLorePath(path).split("/");
  const file = segments[segments.length - 1] ?? "";
  const name = file.replace(LORE_PATTERN, "");
  const group = segments.slice(2, -1).join("/");
  return { group, name };
}
function lorePath(group, name) {
  const cleanedName = sanitizeTitle(name);
  const cleanGroup = group.trim().length > 0 ? sanitizeTitle(group) : "";
  return cleanGroup.length > 0 ? `${LORE_DIR}/${cleanGroup}/${cleanedName}${CHAPTER_EXT}` : `${LORE_DIR}/${cleanedName}${CHAPTER_EXT}`;
}
function beatsPath(chapterId, layout = 1) {
  const rel = assertChapterPath(chapterId);
  return `${beatsDir(layout)}/${rel.slice(CHAPTERS_DIR.length + 1)}`;
}
function relativeSegments(path, what) {
  if (!path || path.trim() !== path) throw invalid(`${what} is empty or padded`);
  if (path.includes("\0") || path.includes("\\") || path.startsWith("/") || path.includes("..")) {
    throw invalid(`invalid ${what}: ${path}`);
  }
  const segments = path.split("/").filter((part) => part.length > 0);
  if (segments.length === 0) throw invalid(`invalid ${what}: ${path}`);
  for (const part of segments) {
    if (part === "." || part === "..") throw invalid(`invalid ${what}: ${path}`);
    if (part.startsWith(".")) throw invalid(`invalid ${what}: ${path}`);
    if (part.toLowerCase() === "_layer.json") throw invalid(`invalid ${what}: ${path}`);
  }
  return segments;
}
function assertProductionId(id) {
  if (!/^[a-z][a-z0-9_-]{1,23}$/.test(id)) throw invalid(`invalid production id: ${id}`);
  return id;
}
function productionSubpath(path, sub, what) {
  const segments = relativeSegments(path, what);
  if (segments.length < 4 || segments[0] !== PRODUCTIONS_DIR || segments[2] !== sub) {
    throw notFound(`${what} outside ${PRODUCTIONS_DIR}/<id>/${sub}/: ${path}`);
  }
  assertProductionId(segments[1] ?? "");
  return segments;
}
function assertSceneDir(dir) {
  const clean = dir.trim();
  if (clean.length === 0) throw invalid("refusing to delete the items root");
  const segments = relativeSegments(clean, "scene dir");
  if (segments.length > 3) throw invalid(`scene dir is too deep: ${dir}`);
  return segments.join("/");
}
function assertItemPath(path) {
  const segments = productionSubpath(path, "items", "item path");
  if (!LORE_PATTERN.test(path)) throw invalid(`item path must end with .md: ${path}`);
  return segments.join("/");
}
function assertPromptPath(path) {
  const segments = productionSubpath(path, "prompts", "prompt path");
  if (!LORE_PATTERN.test(path)) throw invalid(`prompt path must end with .md: ${path}`);
  return segments.join("/");
}
function assertAssetPath(path) {
  const segments = relativeSegments(path, "asset path");
  if (segments.length < 3 || segments[0] !== ASSETS_DIR || segments[1] === "media") {
    throw notFound(`asset path outside ${ASSETS_DIR}/<type>/: ${path}`);
  }
  if (!LORE_PATTERN.test(path)) throw invalid(`asset path must end with .md: ${path}`);
  return segments.join("/");
}
function assertSourcePath(path) {
  const segments = relativeSegments(path, "source path");
  const file = segments[segments.length - 1] ?? "";
  if (!file.toLowerCase().endsWith(".md")) {
    throw invalid(`source path must be a .md document: ${path}`);
  }
  if (segments[0] === PRODUCTIONS_DIR) {
    throw invalid(`source path cannot be inside ${PRODUCTIONS_DIR}/: ${path}`);
  }
  return segments.join("/");
}
function assertMediaPath(path) {
  const segments = relativeSegments(path, "media path");
  if (segments.length < 3 || segments[0] !== ASSETS_DIR || segments[1] !== "media") {
    throw notFound(`media path outside ${ASSETS_MEDIA_DIR}/: ${path}`);
  }
  const file = segments[segments.length - 1] ?? "";
  const ext = file.includes(".") ? file.slice(file.lastIndexOf(".") + 1).toLowerCase() : "";
  if (!MEDIA_EXTENSIONS.includes(ext)) throw invalid(`unsupported media extension: ${path}`);
  return segments.join("/");
}
function assertDocPathShape(path) {
  if (!path || path.trim() !== path) throw invalid("doc path is empty or padded");
  if (path.includes("\0") || path.includes("\\") || path.startsWith("/") || path.includes("..")) {
    throw invalid(`invalid doc path: ${path}`);
  }
  if (!LORE_PATTERN.test(path)) throw invalid(`doc path must end with .md: ${path}`);
  const segments = path.split("/").filter((part) => part.length > 0);
  if (segments.length < 2 || segments.some((part) => part === "." || part === "..")) {
    throw invalid(`invalid doc path: ${path}`);
  }
  if (segments[0] === "plot" && segments[1] === "beats") {
    throw invalid(`beats are not a document: ${path}`);
  }
  return segments.join("/");
}
function assertDocPath(path) {
  const clean = assertDocPathShape(path);
  const layer = clean.split("/")[0];
  if (!DOC_LAYERS.includes(layer)) throw notFound(`doc path outside the v2 layers: ${path}`);
  return clean;
}
function bookIdPattern(value) {
  return /^b_[a-z0-9]{6,}$/.test(value);
}
function isBookDirName(value) {
  if (value.length === 0 || value.length > 120) return false;
  if (value.startsWith(".")) return false;
  return !value.includes("/") && !value.includes("\\");
}
function newBookId(now = Date.now()) {
  const rand = Math.random().toString(36).slice(2, 8);
  return `b_${now.toString(36)}${rand}`;
}
function volumeDisplayNumber(volumeId) {
  const match = /^vol-(\S+)$/.exec(volumeId);
  return match ? match[1] : volumeId;
}

// src/core/forms.ts
var FIELD_KEY = /^[a-z][a-z0-9_]{0,23}$/;
var FORM_NAME_MAX = 24;
var FORM_UNIT_MAX = 8;
var FORM_FIELDS_MAX = 16;
var FORM_CARD_MAX = 6;
var MEDIA = ["text", "image", "audio", "video"];
var KINDS = ["text", "number", "enum", "assets", "list"];
function text(value, max) {
  if (typeof value !== "string") return null;
  const clean = value.trim();
  return clean.length === 0 || clean.length > max ? null : clean;
}
function normalizeField(raw) {
  if (!raw || typeof raw !== "object") return null;
  const value = raw;
  const key = text(value.key, 24);
  const label = text(value.label, 12);
  if (key === null || !FIELD_KEY.test(key) || label === null) return null;
  const kind = KINDS.find((item) => item === value.kind);
  if (kind === void 0) return null;
  if (kind === "enum") {
    const options = Array.isArray(value.options) ? value.options.filter((item) => typeof item === "string" && item.length > 0).slice(0, 24) : [];
    if (options.length === 0) return null;
    return { key, label, kind, options };
  }
  return { key, label, kind };
}
function normalizeForm(raw) {
  if (!raw || typeof raw !== "object") return null;
  const value = raw;
  const name = text(value.name, FORM_NAME_MAX);
  const unit = text(value.unit, FORM_UNIT_MAX);
  const medium = MEDIA.find((item) => item === value.medium);
  if (name === null || unit === null || medium === void 0) return null;
  const prefixRaw = value.prefix;
  const prefix = prefixRaw === null || prefixRaw === void 0 ? null : typeof prefixRaw === "string" && /^[a-z]{1,3}$/.test(prefixRaw) ? prefixRaw : null;
  const fields = Array.isArray(value.fields) ? value.fields.slice(0, FORM_FIELDS_MAX).map(normalizeField).filter((field) => field !== null) : [];
  const keys = new Set(fields.map((field) => field.key));
  const card = Array.isArray(value.card) ? value.card.filter((key) => typeof key === "string" && keys.has(key)).slice(0, FORM_CARD_MAX) : [];
  const executorRaw = value.executor;
  let executor;
  if (executorRaw && typeof executorRaw === "object") {
    const stage = executorRaw.stage;
    const exts = executorRaw.outputExt;
    const picked = stage === "image" || stage === "audio" || stage === "video" ? stage : null;
    if (picked !== null) {
      const outputExt = Array.isArray(exts) ? exts.filter((item) => typeof item === "string" && /^[a-z0-9]{1,5}$/.test(item)).slice(0, 6) : [];
      executor = { stage: picked, outputExt };
    }
  }
  return {
    name,
    unit,
    prefix,
    medium,
    fields,
    card,
    ...executor ? { executor } : {}
  };
}
var VIDEO_DRAMA = {
  name: "\u77ED\u5267\u7248",
  unit: "\u955C",
  prefix: "sh",
  medium: "video",
  fields: [
    { key: "size", label: "\u666F\u522B", kind: "enum", options: ["\u7279\u5199", "\u8FD1\u666F", "\u4E2D\u666F", "\u5168\u666F", "\u8FDC\u666F"] },
    { key: "move", label: "\u8FD0\u955C", kind: "enum", options: ["\u56FA\u5B9A", "\u63A8", "\u62C9", "\u6447", "\u79FB", "\u8DDF", "\u5347\u964D"] },
    { key: "dur", label: "\u65F6\u957F", kind: "number" },
    { key: "transition", label: "\u8F6C\u573A", kind: "enum", options: ["\u786C\u5207", "\u53E0\u5316", "\u6DE1\u5165", "\u6DE1\u51FA"] },
    { key: "dialogue", label: "\u53F0\u8BCD", kind: "text" },
    { key: "sfx", label: "\u97F3\u6548", kind: "text" },
    { key: "assets", label: "\u8D44\u4EA7", kind: "assets" }
  ],
  card: ["size", "dur"],
  executor: { stage: "video", outputExt: ["mp4", "mov"] }
};
var AUDIOBOOK = {
  name: "\u6709\u58F0\u4E66",
  unit: "\u7AE0",
  prefix: null,
  medium: "audio",
  fields: [
    { key: "voice", label: "\u97F3\u8272", kind: "text" },
    { key: "dur", label: "\u65F6\u957F", kind: "number" }
  ],
  card: ["voice", "dur"],
  executor: { stage: "audio", outputExt: ["m4a", "mp3", "wav"] }
};
var PICTURE_BOOK = {
  name: "\u7ED8\u672C",
  unit: "\u9875",
  prefix: "p",
  medium: "image",
  fields: [
    { key: "layout", label: "\u7248\u5F0F", kind: "enum", options: ["\u5168\u9875", "\u5BF9\u5F00", "\u4E0A\u6A2A\u4E0B\u7AD6", "\u7559\u767D"] },
    { key: "bleed", label: "\u51FA\u8840", kind: "enum", options: ["\u5426", "\u662F"] },
    { key: "textPos", label: "\u6587\u5B57\u4F4D\u7F6E", kind: "text" },
    { key: "assets", label: "\u8D44\u4EA7", kind: "assets" }
  ],
  card: ["layout"],
  executor: { stage: "image", outputExt: ["png", "jpg"] }
};
var PLAIN = {
  name: "\u7EAF\u6587\u672C",
  unit: "\u6BB5",
  prefix: null,
  medium: "text",
  fields: [],
  card: []
};
var BUILTIN_FORM_IDS = ["plain", "video-drama", "audiobook", "picturebook"];
var BUILTIN_FORMS = {
  plain: PLAIN,
  "video-drama": VIDEO_DRAMA,
  audiobook: AUDIOBOOK,
  picturebook: PICTURE_BOOK
};
var LEGACY_PROFILES = {
  video: "video-drama",
  audiobook: "audiobook",
  picturebook: "picturebook",
  plain: "plain"
};
function formFromProfile(raw) {
  if (typeof raw !== "string") return null;
  const key = LEGACY_PROFILES[raw];
  return key === void 0 ? null : presetForm(key);
}
function presetForm(id) {
  const key = BUILTIN_FORM_IDS.find((item) => item === id);
  return key === void 0 ? null : { ...BUILTIN_FORMS[key] };
}
function defaultFields(form) {
  const out = {};
  for (const field of form.fields) {
    out[field.key] = field.kind === "enum" && field.options?.length ? field.options[0] : "";
  }
  return out;
}

// src/core/production.ts
import { join as join2 } from "node:path";

// src/core/prod-format.ts
var HEADER = "---";
function emptyFrontmatter(body = "") {
  return { order: [], lists: {}, values: {}, loose: [], body, hasHeader: false };
}
function normalize(raw) {
  return raw.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
}
function parseFrontmatter(raw) {
  const text4 = normalize(raw);
  if (!text4.startsWith(`${HEADER}
`)) return emptyFrontmatter(text4);
  const end = text4.indexOf(`
${HEADER}`, 4);
  if (end === -1) return emptyFrontmatter(text4);
  const header = text4.slice(4, end);
  const body = text4.slice(end + 4).replace(/^\n/, "");
  const fm = { order: [], lists: {}, values: {}, loose: [], body, hasHeader: true };
  for (const line of header.split("\n")) {
    const trimmed2 = line.trim();
    if (trimmed2.length === 0) continue;
    const separator = line.indexOf(":");
    if (separator <= 0) {
      fm.loose.push(line);
      continue;
    }
    const key = line.slice(0, separator).trim();
    if (key.length === 0) {
      fm.loose.push(line);
      continue;
    }
    addValue(fm, key, line.slice(separator + 1).trim());
  }
  return fm;
}
function addValue(fm, key, value) {
  const existing = findKey(fm, key);
  if (existing === null) {
    fm.order.push(key);
    fm.lists[key] = [value];
    fm.values[key] = value;
    return;
  }
  fm.lists[existing].push(value);
  fm.values[existing] = value;
}
function findKey(fm, key) {
  const lower = key.toLowerCase();
  for (const candidate of fm.order) {
    if (candidate.toLowerCase() === lower) return candidate;
  }
  return null;
}
function serializeFrontmatter(fm) {
  if (!fm.hasHeader && fm.order.length === 0 && fm.loose.length === 0) return fm.body;
  const lines = [HEADER];
  for (const key of fm.order) {
    for (const value of fm.lists[key] ?? []) lines.push(`${key}: ${value}`);
  }
  for (const line of fm.loose) lines.push(line);
  lines.push(HEADER, "");
  return `${lines.join("\n")}${fm.body.replace(/^\n+/, "")}`;
}
function fmString(fm, key) {
  const actual = findKey(fm, key);
  return actual === null ? void 0 : fm.values[actual];
}
function fmList(fm, key) {
  const actual = findKey(fm, key);
  if (actual === null) return [];
  const out = [];
  for (const value of fm.lists[actual]) {
    for (const part of value.split(/[,，]/)) {
      const item = part.trim();
      if (item.length > 0) out.push(item);
    }
  }
  return out;
}
function fmSet(fm, key, value) {
  const actual = findKey(fm, key);
  if (actual === null) {
    fm.order.push(key);
    fm.lists[key] = [value];
  } else {
    fm.lists[actual] = [value];
  }
  fm.values[key] = value;
}

// src/core/hash.ts
import { createHash } from "node:crypto";
function sha8(text4) {
  return createHash("sha1").update(text4).digest("hex").slice(0, 12);
}

// src/core/source.ts
import { join } from "node:path";

// src/core/paragraphs.ts
function normalizeParagraph(text4) {
  return text4.replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
}
function normalizeNewlines(raw) {
  return raw.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
}
function bodyOf2(raw) {
  const text4 = normalizeNewlines(raw);
  const fm = parseFrontmatter(text4);
  if (!fm.hasHeader) return { text: text4, start: 0 };
  return { text: fm.body, start: text4.length - fm.body.length };
}
function blocksOf(text4) {
  const out = [];
  const blank = /\n[ \t]*\n/g;
  let cursor = 0;
  let hit = blank.exec(text4);
  while (hit !== null) {
    out.push({ start: cursor, end: hit.index });
    cursor = hit.index + hit[0].length;
    hit = blank.exec(text4);
  }
  out.push({ start: cursor, end: text4.length });
  return out;
}
function trimmed(text4, block2) {
  let start = block2.start;
  let end = block2.end;
  while (start < end && /\s/.test(text4[start])) start += 1;
  while (end > start && /\s/.test(text4[end - 1])) end -= 1;
  return { start, end };
}
function paragraphsOf(raw) {
  const { text: text4 } = bodyOf2(raw);
  const out = [];
  for (const block2 of blocksOf(text4)) {
    const span = trimmed(text4, block2);
    if (span.start >= span.end) continue;
    out.push({
      index: out.length + 1,
      raw: text4.slice(block2.start, block2.end),
      text: normalizeParagraph(text4.slice(block2.start, block2.end))
    });
  }
  return out;
}

// src/core/source.ts
function hashParagraph(text4) {
  return sha8(normalizeParagraph(text4));
}
function resolveSource(ref, raw) {
  if (raw === null) return { kind: "missing" };
  const list2 = paragraphsOf(raw);
  const same = list2.find((paragraph) => hashParagraph(paragraph.text) === ref.hash);
  if (same) return { kind: "fresh", index: same.index };
  const excerpt = ref.excerpt === void 0 ? "" : normalizeParagraph(ref.excerpt);
  const probe = excerpt.slice(0, 12);
  const head = excerpt.slice(0, 1);
  const near = (text4) => probe.length === 0 || text4.includes(probe) || head.length > 0 && text4.startsWith(head);
  if (ref.para !== void 0) {
    const at = list2.find((paragraph) => paragraph.index === ref.para);
    if (at !== void 0 && near(at.text)) return { kind: "edited", index: at.index };
  }
  const hit = probe.length === 0 ? void 0 : list2.find((paragraph) => paragraph.text.includes(probe));
  if (hit !== void 0) return { kind: "edited", index: hit.index };
  return { kind: "stale" };
}
async function linkSource(deps, from) {
  const path = assertSourcePath(from.path);
  const raw = await deps.repo.readText(join(deps.root, path)).catch(() => null);
  if (raw === null) throw notFound(`source not found: ${path}`);
  const wanted = normalizeParagraph(from.text);
  if (wanted.length === 0) throw invalid("source text is empty");
  const list2 = paragraphsOf(raw);
  const hinted = from.para === void 0 ? void 0 : list2.find((item) => item.index === from.para);
  const hit = hinted !== void 0 && hinted.text.includes(wanted) ? hinted : list2.find((item) => item.text.includes(wanted));
  if (hit === void 0) throw notFound(`source text not found in ${path}`);
  return {
    path,
    hash: hashParagraph(hit.text),
    para: hit.index,
    excerpt: hit.text.slice(0, 40)
  };
}

// src/core/production.ts
var RESERVED_ITEM_KEYS = /* @__PURE__ */ new Set([
  "title",
  "no",
  "status",
  "source",
  "sourcehash",
  "sourcepara",
  "sourceexcerpt"
]);
var ASSET_TYPES = ["cast", "scene", "prop", "style", "voice"];
var ASSET_MEDIA_MAX_BYTES = 8 * 1024 * 1024;
var ASSET_MEDIA_TOTAL_BYTES = 64 * 1024 * 1024;
var ITEM_BODY_MAX_BYTES = 256 * 1024;
function prodDir(deps, id) {
  return join2(deps.root, PRODUCTIONS_DIR, assertProductionId(id));
}
function itemsDir(deps, id) {
  return join2(prodDir(deps, id), "items");
}
function promptsDir(deps, id) {
  return join2(prodDir(deps, id), "prompts");
}
function takesDir(deps, id) {
  return join2(prodDir(deps, id), "takes");
}
async function walkMd(deps, dir) {
  const out = [];
  const visit = async (absolute2, prefix) => {
    const entries = await deps.repo.listDir(absolute2).catch(() => []);
    for (const entry of entries) {
      if (entry.name.startsWith(".") || entry.name.startsWith("_")) continue;
      const next = prefix.length > 0 ? `${prefix}/${entry.name}` : entry.name;
      if (entry.type === "directory") {
        await visit(join2(absolute2, entry.name), next);
      } else if (entry.type === "file" && entry.name.toLowerCase().endsWith(".md")) {
        out.push(next);
      }
    }
  };
  await visit(dir, "");
  return out.sort();
}
function normalizeMeta(id, raw) {
  if (!raw || typeof raw !== "object") return { meta: null, warning: "production.json \u4E0D\u662F\u5BF9\u8C61" };
  const value = raw;
  if (typeof value.title !== "string" || value.title.trim().length === 0) {
    return { meta: null, warning: "production.json \u7F3A title" };
  }
  let form = normalizeForm(value.form);
  const legacy = form === null;
  if (form === null) form = formFromProfile(value.profile);
  if (form === null) {
    return { meta: null, warning: "production.json \u7684 form \u8BFB\u4E0D\u51FA\u6765" };
  }
  const source = value.source && typeof value.source === "object" && typeof value.source.from === "string" ? {
    from: value.source.from,
    ...typeof value.source.note === "string" ? { note: value.source.note } : {}
  } : void 0;
  return {
    meta: {
      schemaVersion: 1,
      id,
      title: value.title,
      form,
      ...source ? { source } : {},
      ...typeof value.executor === "string" && value.executor.length > 0 ? { executor: value.executor } : {},
      createdAt: typeof value.createdAt === "string" ? value.createdAt : (/* @__PURE__ */ new Date(0)).toISOString()
    },
    ...legacy ? { legacy: true } : {}
  };
}
async function loadProduction(deps, id) {
  const dir = prodDir(deps, id);
  const stat5 = await deps.repo.stat(dir);
  if (!stat5 || stat5.type !== "directory") return null;
  const raw = await deps.repo.readText(join2(dir, PRODUCTION_META_FILE));
  if (raw === null) return { id, meta: null, warning: `\u7F3A ${PRODUCTION_META_FILE}` };
  try {
    const parsed = normalizeMeta(id, JSON.parse(raw));
    return {
      id,
      meta: parsed.meta,
      ...parsed.warning ? { warning: parsed.warning } : {},
      ...parsed.legacy ? { legacy: true } : {}
    };
  } catch {
    return { id, meta: null, warning: `${PRODUCTION_META_FILE} \u8BFB\u4E0D\u51FA\u6765` };
  }
}
async function listProductions(deps) {
  const entries = await deps.repo.listDir(join2(deps.root, PRODUCTIONS_DIR)).catch(() => []);
  const out = [];
  for (const entry of entries) {
    if (entry.type !== "directory" || entry.name.startsWith(".")) continue;
    if (!/^[a-z][a-z0-9_-]{1,23}$/.test(entry.name)) continue;
    const loaded = await loadProduction(deps, entry.name);
    if (!loaded) continue;
    if (loaded.legacy && loaded.meta) {
      await writeMeta(deps, loaded.meta).catch(() => void 0);
      out.push({ id: loaded.id, meta: loaded.meta });
      continue;
    }
    out.push(loaded);
  }
  return out.sort((a, b) => a.id.localeCompare(b.id));
}
async function writeMeta(deps, meta) {
  const dir = prodDir(deps, meta.id);
  await deps.repo.writeText(join2(dir, PRODUCTION_META_FILE), `${JSON.stringify(meta, null, 2)}
`);
}
function newProductionId() {
  const id = `p_${Date.now().toString(36).slice(-6)}${Math.floor(Math.random() * 1296).toString(36)}`;
  return assertProductionId(id);
}
async function createProduction(deps, input) {
  const title = input.title.trim();
  if (title.length === 0) throw invalid("production title is empty");
  const form = normalizeForm(input.form);
  if (form === null) throw invalid("form is not a usable production form");
  const id = input.id ? assertProductionId(input.id) : newProductionId();
  const dir = prodDir(deps, id);
  if (await deps.repo.stat(dir)) throw invalid(`production already exists: ${id}`);
  const meta = {
    schemaVersion: 1,
    id,
    title,
    form,
    ...input.source ? { source: input.source } : {},
    createdAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  await deps.repo.ensureDir(itemsDir(deps, id));
  await deps.repo.ensureDir(promptsDir(deps, id));
  await deps.repo.ensureDir(takesDir(deps, id));
  for (const sub of ["items", "prompts", "takes"]) {
    await deps.repo.writeText(join2(prodDir(deps, id), sub, ".keep"), "");
  }
  await writeMeta(deps, meta);
  return meta;
}
function decodeItem(path, raw) {
  const fm = parseFrontmatter(raw);
  const title = fmString(fm, "title") ?? titleFromPath(path);
  const fields = {};
  for (const key of fm.order) {
    if (RESERVED_ITEM_KEYS.has(key.toLowerCase())) continue;
    for (const value of fm.lists[key] ?? []) fields[key] = value;
  }
  const status = fmString(fm, "status") === "approved" ? "approved" : "draft";
  const para = Number(fmString(fm, "sourcePara"));
  return {
    path,
    title,
    fields,
    body: fm.body,
    status,
    etag: sha8(raw),
    ...fmString(fm, "source") ? { source: fmString(fm, "source") } : {},
    ...fmString(fm, "sourceHash") ? { sourceHash: fmString(fm, "sourceHash") } : {},
    ...Number.isFinite(para) && para > 0 ? { sourcePara: Math.floor(para) } : {},
    ...fmString(fm, "sourceExcerpt") ? { sourceExcerpt: fmString(fm, "sourceExcerpt") } : {}
  };
}
function titleFromPath(path) {
  const file = path.slice(path.lastIndexOf("/") + 1).replace(/\.md$/i, "");
  const parts = file.split("-");
  return parts.length > 2 ? parts.slice(2).join("-") : file;
}
function encodeItem(item) {
  const fm = emptyFrontmatter(item.body);
  fm.hasHeader = true;
  fmSet(fm, "title", item.title);
  fmSet(fm, "no", item.path.slice(item.path.lastIndexOf("/") + 1).split("-")[0] ?? "");
  for (const [key, value] of Object.entries(item.fields)) fmSet(fm, key, value);
  fmSet(fm, "status", item.status);
  if (item.source) fmSet(fm, "source", item.source);
  if (item.sourceHash) fmSet(fm, "sourceHash", item.sourceHash);
  if (item.sourcePara !== void 0) fmSet(fm, "sourcePara", String(item.sourcePara));
  if (item.sourceExcerpt) fmSet(fm, "sourceExcerpt", item.sourceExcerpt);
  return serializeFrontmatter(fm);
}
async function listItems(deps, productionId) {
  const paths = await walkMd(deps, itemsDir(deps, productionId));
  const out = [];
  for (const path of paths) {
    const raw = await deps.repo.readText(join2(itemsDir(deps, productionId), path));
    if (raw === null) continue;
    const item = decodeItem(path, raw);
    out.push(item);
  }
  return out;
}
async function formOf(deps, productionId) {
  const loaded = await loadProduction(deps, productionId);
  return loaded?.meta?.form ?? null;
}
async function readItem(deps, productionId, path) {
  const rel = assertItemPath(`${PRODUCTIONS_DIR}/${productionId}/items/${path.replace(/^\/+/, "")}`).slice(`${PRODUCTIONS_DIR}/${productionId}/items/`.length);
  const raw = await deps.repo.readText(join2(itemsDir(deps, productionId), rel));
  if (raw === null) return null;
  return decodeItem(rel, raw);
}
function etagOf(text4) {
  return sha8(text4);
}
async function saveItem(deps, productionId, path, input) {
  const rel = assertItemPath(
    `${PRODUCTIONS_DIR}/${productionId}/items/${path.replace(/^\/+/, "")}`
  ).slice(`${PRODUCTIONS_DIR}/${productionId}/items/`.length);
  const absolute2 = join2(itemsDir(deps, productionId), rel);
  const raw = await deps.repo.readText(absolute2);
  if (raw === null) throw notFound(`item not found: ${path}`);
  const current = decodeItem(rel, raw);
  if (input.etag !== void 0 && input.etag !== etagOf(raw)) {
    throw invalid("item changed elsewhere");
  }
  if (input.body !== void 0 && Buffer.byteLength(input.body, "utf8") > ITEM_BODY_MAX_BYTES) {
    throw limitExceeded(`item body over ${ITEM_BODY_MAX_BYTES} bytes`);
  }
  if (input.link !== void 0 && input.unlink === true) {
    throw invalid("link and unlink cannot be used together");
  }
  const linked = input.link === void 0 ? null : await linkSource(deps, input.link);
  const next = {
    ...current,
    ...input.title !== void 0 ? { title: input.title.trim() || current.title } : {},
    ...input.fields !== void 0 ? { fields: input.fields } : {},
    ...input.body !== void 0 ? { body: input.body } : {},
    ...input.status !== void 0 ? { status: input.status } : {}
  };
  if (linked !== null) {
    next.source = linked.path;
    next.sourceHash = linked.hash;
    next.sourcePara = linked.para;
    next.sourceExcerpt = linked.excerpt;
  } else if (input.unlink === true) {
    delete next.source;
    delete next.sourceHash;
    delete next.sourcePara;
    delete next.sourceExcerpt;
  }
  const text4 = encodeItem(next);
  await deps.repo.writeText(absolute2, text4);
  return { item: { ...next, path: rel }, etag: etagOf(text4) };
}
async function nextSeq(deps, dir, prefix) {
  const entries = await deps.repo.listDir(dir).catch(() => []);
  let max = 0;
  for (const entry of entries) {
    if (entry.type !== "file") continue;
    const match = new RegExp(`^${prefix}-(\\d{3})-`).exec(entry.name);
    if (match) max = Math.max(max, Number(match[1]));
  }
  return max + 1;
}
async function createItem(deps, productionId, parent, input) {
  const form = await formOf(deps, productionId);
  if (!form) throw notFound(`production not found: ${productionId}`);
  const prefix = form.prefix ?? "it";
  const cleanParent = parent.replace(/^\/+|\/+$/g, "");
  const dir = cleanParent.length > 0 ? join2(itemsDir(deps, productionId), cleanParent) : itemsDir(deps, productionId);
  await deps.repo.ensureDir(dir);
  const seq = await nextSeq(deps, dir, prefix);
  const title = input.title.trim() || "\u672A\u547D\u540D";
  const name = `${prefix}-${String(seq).padStart(3, "0")}-${sanitizeTitle(title)}.md`;
  const rel = cleanParent.length > 0 ? `${cleanParent}/${name}` : name;
  const linked = input.from === void 0 ? null : await linkSource(deps, input.from);
  const item = {
    path: rel,
    title,
    fields: defaultFields(form),
    body: "",
    status: "draft",
    ...linked === null ? {} : {
      source: linked.path,
      sourceHash: linked.hash,
      sourcePara: linked.para,
      sourceExcerpt: linked.excerpt
    }
  };
  await deps.repo.writeText(join2(itemsDir(deps, productionId), rel), encodeItem(item));
  return item;
}
function siblingsOf(items, path) {
  const parent = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
  return items.filter((item) => {
    const own = item.path.includes("/") ? item.path.slice(0, item.path.lastIndexOf("/")) : "";
    return own === parent;
  });
}
async function moveItem(deps, productionId, path, to) {
  const form = await formOf(deps, productionId);
  if (!form) throw notFound(`production not found: ${productionId}`);
  const items = await listItems(deps, productionId);
  const siblings = siblingsOf(items, path);
  const index = siblings.findIndex((item) => item.path === path);
  if (index === -1) throw notFound(`item not found: ${path}`);
  const ordered = [...siblings];
  const [moved] = ordered.splice(index, 1);
  const target = Math.max(0, Math.min(ordered.length, Math.trunc(to) - 1));
  ordered.splice(target, 0, moved);
  const prefix = form.prefix ?? "it";
  const parent = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
  const dir = parent.length > 0 ? join2(itemsDir(deps, productionId), parent) : itemsDir(deps, productionId);
  const result = [];
  for (const [position, item] of ordered.entries()) {
    const seq = String(position + 1).padStart(3, "0");
    const name = `${prefix}-${seq}-${sanitizeTitle(item.title)}.md`;
    const nextPath = parent.length > 0 ? `${parent}/${name}` : name;
    if (nextPath !== item.path) {
      await deps.repo.rename(join2(itemsDir(deps, productionId), item.path), join2(dir, name));
    }
    result.push({ ...item, path: nextPath });
  }
  for (const [position, item] of result.entries()) {
    const raw = await deps.repo.readText(join2(itemsDir(deps, productionId), item.path));
    if (raw === null) continue;
    const fm = parseFrontmatter(raw);
    fmSet(fm, "no", String(position + 1).padStart(3, "0"));
    await deps.repo.writeText(join2(itemsDir(deps, productionId), item.path), serializeFrontmatter(fm));
  }
  return result;
}
async function deleteItem(deps, productionId, path) {
  const rel = assertItemPath(
    `${PRODUCTIONS_DIR}/${productionId}/items/${path.replace(/^\/+/, "")}`
  ).slice(`${PRODUCTIONS_DIR}/${productionId}/items/`.length);
  const absolute2 = join2(itemsDir(deps, productionId), rel);
  if (!await deps.repo.stat(absolute2)) throw notFound(`item not found: ${path}`);
  await deps.repo.remove(absolute2);
}
async function deleteScene(deps, productionId, dir) {
  const rel = assertSceneDir(dir);
  const absolute2 = join2(itemsDir(deps, productionId), rel);
  const info = await deps.repo.stat(absolute2);
  if (!info) throw notFound(`scene not found: ${dir}`);
  if (info.type !== "directory") throw invalid(`not a scene directory: ${dir}`);
  const removed = (await walkMd(deps, absolute2)).length;
  await deps.repo.remove(absolute2);
  return { dir: rel, removed };
}
function assetDirOf(type) {
  return `${ASSETS_DIR}/${type}`;
}
function decodeAsset(id, type, raw) {
  const fm = parseFrontmatter(raw);
  const refs = fmList(fm, "refs");
  const license = fmString(fm, "license") ?? "";
  return {
    id,
    type,
    title: fmString(fm, "title") ?? id.slice(id.lastIndexOf("/") + 1),
    refs,
    license,
    status: license.length > 0 ? refs.length > 0 ? "ready" : "draft" : "incomplete",
    body: fm.body,
    ...fmString(fm, "source") ? { source: fmString(fm, "source") } : {}
  };
}
async function withMissing(deps, card) {
  const missing = [];
  for (const ref of card.refs) {
    if (!await deps.repo.stat(join2(deps.root, ref))) missing.push(ref);
  }
  return missing.length > 0 ? { ...card, missing, status: "incomplete" } : card;
}
async function listAssets(deps) {
  const out = [];
  for (const type of ASSET_TYPES) {
    const dir = join2(deps.root, assetDirOf(type));
    for (const rel of await walkMd(deps, dir)) {
      const raw = await deps.repo.readText(join2(dir, rel));
      if (raw === null) continue;
      const id = `${type}/${rel.replace(/\.md$/i, "")}`;
      out.push(await withMissing(deps, decodeAsset(id, type, raw)));
    }
  }
  return out;
}
async function readAsset(deps, id) {
  const [type, ...rest] = id.split("/");
  if (!ASSET_TYPES.includes(type) || rest.length === 0) return null;
  const rel = assertAssetPath(`${assetDirOf(type)}/${rest.join("/")}.md`);
  const raw = await deps.repo.readText(join2(deps.root, rel));
  if (raw === null) return null;
  return decodeAsset(id, type, raw);
}
function assetRelOf(id, type) {
  const bare = id.includes("/") ? id.split("/").slice(1).join("/") : id;
  if (bare.length === 0) throw invalid(`invalid asset id: ${id}`);
  return assertAssetPath(`${assetDirOf(type)}/${bare}.md`);
}
async function saveAsset(deps, id, input) {
  const rel = assetRelOf(id, input.type);
  const fm = emptyFrontmatter(input.body);
  fm.hasHeader = true;
  fmSet(fm, "title", input.title);
  fmSet(fm, "type", input.type);
  if (input.refs.length > 0) fmSet(fm, "refs", input.refs.join(", "));
  fmSet(fm, "license", input.license);
  if (input.source) fmSet(fm, "source", input.source);
  const absolute2 = join2(deps.root, rel);
  await deps.repo.ensureDir(absolute2.slice(0, absolute2.lastIndexOf("/")));
  const text4 = serializeFrontmatter(fm);
  await deps.repo.writeText(absolute2, text4);
  return withMissing(deps, decodeAsset(id, input.type, text4));
}
async function putAssetMedia(deps, name, bytes) {
  if (bytes.byteLength === 0) throw invalid("media file is empty");
  if (bytes.byteLength > ASSET_MEDIA_MAX_BYTES) {
    throw limitExceeded(`media file over ${ASSET_MEDIA_MAX_BYTES} bytes`);
  }
  const ext = name.slice(name.lastIndexOf(".") + 1).toLowerCase();
  if (!name.includes(".") || !MEDIA_EXTENSIONS.includes(ext)) {
    throw invalid(`unsupported media extension: ${name}`);
  }
  const usage = await mediaUsage(deps);
  if (usage + bytes.byteLength > ASSET_MEDIA_TOTAL_BYTES) {
    throw limitExceeded(`book media over ${ASSET_MEDIA_TOTAL_BYTES} bytes`);
  }
  const stem = sanitizeTitle(name.slice(0, name.lastIndexOf("."))).slice(0, 40) || "media";
  const file = `${stem}-${sha8(Buffer.from(bytes).toString("base64")).slice(0, 6)}.${ext}`;
  const rel = assertMediaPath(`${ASSETS_MEDIA_DIR}/${file}`);
  await deps.repo.ensureDir(join2(deps.root, ASSETS_MEDIA_DIR));
  await deps.repo.writeBytes(join2(deps.root, rel), bytes);
  return { path: rel, bytes: bytes.byteLength };
}
async function mediaUsage(deps) {
  const entries = await deps.repo.listDir(join2(deps.root, ASSETS_MEDIA_DIR)).catch(() => []);
  let total = 0;
  for (const entry of entries) {
    if (entry.type !== "file") continue;
    const stat5 = await deps.repo.stat(join2(deps.root, ASSETS_MEDIA_DIR, entry.name));
    if (stat5) total += stat5.size;
  }
  return total;
}
async function assetHashes(deps) {
  const out = {};
  for (const asset of await listAssets(deps)) {
    const media = [];
    for (const ref of asset.refs) {
      const bytes = await deps.repo.readBytes(join2(deps.root, ref)).catch(() => null);
      media.push(bytes ? sha8(Buffer.from(bytes).toString("base64")) : "missing");
    }
    out[asset.id] = sha8(`${asset.title}|${asset.license}|${media.join(",")}|${asset.body}`);
  }
  return out;
}
function assetIdsOf(item) {
  return (item.fields.assets ?? "").split(/[,，]/).map((part) => part.trim()).filter((part) => part.length > 0);
}
function promptSourceHash(item, assetHashesById) {
  const ids = [...new Set(assetIdsOf(item))].sort();
  const assetPart = ids.map((id) => `${id}:${assetHashesById[id] ?? "absent"}`).join(",");
  return sha8(`${encodeItem(item)}|${assetPart}`);
}
async function staleReport(deps, productionId) {
  const assets = await assetHashes(deps);
  const items = await listItems(deps, productionId);
  const report = { items: {}, prompts: {}, takes: {}, coverage: {}, sources: {} };
  const docs = /* @__PURE__ */ new Map();
  for (const item of items) {
    if (item.source === void 0 || item.sourceHash === void 0) {
      report.items[item.path] = false;
    } else {
      if (!docs.has(item.source)) {
        docs.set(item.source, await deps.repo.readText(join2(deps.root, item.source)).catch(() => null));
      }
      const state = resolveSource(
        {
          hash: item.sourceHash,
          ...item.sourceExcerpt === void 0 ? {} : { excerpt: item.sourceExcerpt },
          ...item.sourcePara === void 0 ? {} : { para: item.sourcePara }
        },
        docs.get(item.source) ?? null
      );
      report.sources[item.path] = state;
      report.items[item.path] = state.kind !== "fresh";
    }
    const expected = promptSourceHash(item, assets);
    const promptPath = join2(promptsDir(deps, productionId), `${item.path}.md`);
    const promptRaw = await deps.repo.readText(promptPath);
    const takes = await listTakes(deps, productionId, item.path);
    const picked = takes.find((take) => take.picked && take.error === null) ?? null;
    let frame;
    if (picked !== null) {
      const rel = picked.output.includes("/") ? picked.output : `${PRODUCTIONS_DIR}/${productionId}/takes/${item.path}/${picked.output}`;
      if (!picked.placeholder && await deps.repo.stat(join2(deps.root, rel)) !== null) frame = rel;
    }
    report.coverage[item.path] = {
      prompt: promptRaw !== null,
      takes: takes.length,
      picked: picked !== null,
      ...frame === void 0 ? {} : { frame }
    };
    if (promptRaw === null) {
      report.prompts[item.path] = false;
    } else {
      const fm = parseFrontmatter(promptRaw);
      report.prompts[item.path] = fmString(fm, "sourceHash") !== expected;
      const promptHash = sha8(serializeFrontmatter(fm));
      for (const take of takes) report.takes[`${item.path}/${take.take}`] = take.promptHash !== promptHash;
    }
  }
  return report;
}
async function listTakes(deps, productionId, itemPath) {
  const dir = join2(takesDir(deps, productionId), itemPath);
  const entries = await deps.repo.listDir(dir).catch(() => []);
  const out = [];
  for (const entry of entries) {
    if (entry.type !== "file" || !entry.name.endsWith(".json")) continue;
    const raw = await deps.repo.readText(join2(dir, entry.name));
    if (raw === null) continue;
    try {
      const parsed = JSON.parse(raw);
      if (typeof parsed.take === "string" && typeof parsed.output === "string") out.push(parsed);
    } catch {
    }
  }
  return out.sort((a, b) => a.take.localeCompare(b.take));
}
async function readPrompt(deps, productionId, itemPath) {
  const rel = assertPromptPath(`${PRODUCTIONS_DIR}/${productionId}/prompts/${itemPath}.md`);
  const raw = await deps.repo.readText(join2(deps.root, rel));
  if (raw === null) return null;
  const fm = parseFrontmatter(raw);
  const sourceHash = fmString(fm, "sourceHash");
  return { text: fm.body, ...sourceHash ? { sourceHash } : {} };
}
async function writePrompt(deps, productionId, itemPath, input) {
  const rel = assertPromptPath(`${PRODUCTIONS_DIR}/${productionId}/prompts/${itemPath}.md`);
  const fm = emptyFrontmatter(input.text);
  fm.hasHeader = true;
  fmSet(fm, "spec", "1");
  fmSet(fm, "stage", input.stage);
  fmSet(fm, "sourceHash", input.sourceHash);
  for (const [key, value] of Object.entries(input.params ?? {})) fmSet(fm, `param.${key}`, value);
  for (const ref of input.refs ?? []) fmSet(fm, "ref", ref);
  const absolute2 = join2(deps.root, rel);
  await deps.repo.ensureDir(absolute2.slice(0, absolute2.lastIndexOf("/")));
  await deps.repo.writeText(absolute2, serializeFrontmatter(fm));
}

// src/core/layers.ts
var LAYER_DECLARATION_FILE = "_layer.json";
var LAYER_ID_PATTERN = /^[a-z][a-z0-9-]{1,23}$/;
var LAYER_TITLE_MAX = 24;
var LAYER_HINT_MAX = 120;
var MAX_CUSTOM_LAYERS = 4;
var RESERVED_LAYER_IDS = [
  ...DOC_LAYERS,
  CHAPTERS_DIR,
  SETTING_DIR,
  PRIVATE_DIR,
  ASSETS_DIR,
  PRODUCTIONS_DIR
];
var BUILTIN_LAYER_TITLES = {
  world: "\u8BBE\u5B9A",
  cast: "\u4EBA\u7269",
  plot: "\u60C5\u8282",
  state: "\u72B6\u6001"
};
var BUILTIN_LAYER_HINTS = {
  world: "\u4E16\u754C\u89C4\u5219\u3001\u6587\u98CE\u7EAA\u5F8B\u3001\u771F\u76F8\u65F6\u95F4\u7EBF\u3001\u7EBF\u7D22\u8D26\u672C\u3001\u5377\u5F27",
  cast: "\u4EBA\u7269\u7D22\u5F15\uFF0C\u4E00\u4EBA\u4E00\u5361\u7684\u4EBA\u7269\u5361",
  plot: "\u5168\u4E66\u603B\u7EB2\u3001\u60C5\u8282\u7EBF\u72B6\u6001\u673A\u3001\u6BCF\u7AE0\u7EC6\u7EB2",
  state: "\u5DF2\u786E\u7ACB\u4E8B\u5B9E\u3001\u4EBA\u7269\u72B6\u6001\u3001\u4F0F\u7B14\u3001\u94A9\u5B50\u3001\u6865\u6BB5"
};
function isReservedLayerId(id) {
  return RESERVED_LAYER_IDS.includes(id);
}
function isLayerId(value) {
  return LAYER_ID_PATTERN.test(value);
}
function assertLayerId(id) {
  if (!isLayerId(id)) throw invalid(`invalid layer id: ${id}`);
  if (isReservedLayerId(id)) throw invalid(`layer id is reserved: ${id}`);
  return id;
}
function isLayerDirName(name) {
  if (name.length === 0 || name.length > 64) return false;
  if (name.trim() !== name) return false;
  if (name.startsWith(".") || name.includes("/") || name.includes("\\") || name.includes("\0")) return false;
  return !isReservedLayerId(name);
}
function isLayerDeclarationPath(path) {
  const segments = path.split("/");
  return segments.length === 2 && segments[1] === LAYER_DECLARATION_FILE && isLayerDirName(segments[0] ?? "");
}
function clip(text4, max) {
  const clean = text4.trim();
  const chars = [...clean];
  return chars.length > max ? chars.slice(0, max).join("") : clean;
}
function parseLayerDeclaration(raw, fallbackTitle) {
  const fallback = clip(fallbackTitle, LAYER_TITLE_MAX);
  const clean = (raw ?? "").trim();
  if (clean.length === 0) return { title: fallback, hint: "" };
  let data;
  try {
    data = JSON.parse(clean);
  } catch {
    return { title: fallback, hint: "" };
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) return { title: fallback, hint: "" };
  const record2 = data;
  const title = typeof record2.title === "string" ? clip(record2.title, LAYER_TITLE_MAX) : "";
  const hint = typeof record2.hint === "string" ? clip(record2.hint, LAYER_HINT_MAX) : "";
  return { title: title.length > 0 ? title : fallback, hint };
}
function layerDeclarationJson(input) {
  const title = clip(input.title, LAYER_TITLE_MAX);
  const hint = clip(input.hint ?? "", LAYER_HINT_MAX);
  return `${JSON.stringify({ title, hint }, null, 2)}
`;
}
function layerStarterDoc(title, hint, locale) {
  const cleanTitle = clip(title, LAYER_TITLE_MAX) || "Layer";
  const cleanHint = clip(hint, LAYER_HINT_MAX);
  if (locale === "en") {
    return `# ${cleanTitle}

${cleanHint.length > 0 ? `> ${cleanHint}

` : ""}## Purpose

- (what belongs in this layer, and what does not)
`;
  }
  return `# ${cleanTitle}

${cleanHint.length > 0 ? `> ${cleanHint}

` : ""}## \u7528\u9014

- \uFF08\u8FD9\u4E00\u5C42\u653E\u4EC0\u4E48\u3001\u4E0D\u653E\u4EC0\u4E48\uFF09
`;
}
function sortLayers(layers) {
  const rank = (layer) => {
    if (!layer.builtin) return DOC_LAYERS.length;
    const index = DOC_LAYERS.indexOf(layer.id);
    return index === -1 ? DOC_LAYERS.length : index;
  };
  return [...layers].sort((left, right) => {
    const delta = rank(left) - rank(right);
    return delta !== 0 ? delta : left.id.localeCompare(right.id);
  });
}
function describeLayers(layers) {
  const lines = ["\u672C\u4E66\u6309\u76EE\u5F55\u5206\u5C42\u7EC4\u7EC7\u6587\u6863\uFF08\u6BCF\u5C42\u4E00\u7C7B\uFF0C\u5148\u8BFB README.md \u7684\u5206\u5DE5\uFF0C\u518D\u6309\u9700\u53D6\u7528\uFF09\uFF1A"];
  for (const layer of sortLayers(layers)) {
    const title = layer.title ?? BUILTIN_LAYER_TITLES[layer.id] ?? layer.id;
    const hint = layer.hint || BUILTIN_LAYER_HINTS[layer.id] || "";
    const tail = hint.length > 0 ? `\uFF1A${hint}` : "";
    const mark = layer.builtin ? "" : "\uFF08\u81EA\u5B9A\u4E49\u5C42\uFF09";
    lines.push(`- ${layer.id}/\uFF08${title}\uFF09${tail}${mark}`);
  }
  lines.push(`- ${CHAPTERS_DIR}/\uFF1A\u6B63\u6587\uFF0C\u4E00\u7AE0\u4E00\u4E2A\u6587\u4EF6\uFF0C\u6587\u4EF6\u540D\u524D\u7F00\u662F\u7AE0\u5E8F\u53F7`);
  return lines.join("\n");
}
function assertLayerDocPath(path, layerIds) {
  const clean = assertDocPathShape(path);
  const id = clean.split("/")[0] ?? "";
  if (!layerIds.includes(id)) throw invalid(`no such layer in this book: ${id}`);
  return clean;
}

// src/core/search.ts
var CONTEXT_CHARS = 26;
var EMPTY = { hits: [], total: 0, docs: 0, truncated: false };
function cutBefore(text4) {
  const at = text4.lastIndexOf("\n");
  return at < 0 ? { text: text4, cut: false } : { text: text4.slice(at + 1), cut: true };
}
function cutAfter(text4) {
  const at = text4.indexOf("\n");
  return at < 0 ? { text: text4, cut: false } : { text: text4.slice(0, at), cut: true };
}
function flat(text4) {
  return text4.replace(/\s+/g, " ");
}
function hitOf(doc, text4, offset, length) {
  const start = Math.max(0, offset - CONTEXT_CHARS);
  const end = Math.min(text4.length, offset + length + CONTEXT_CHARS);
  const left = cutBefore(text4.slice(start, offset));
  const right = cutAfter(text4.slice(offset + length, end));
  const clippedLeft = left.cut || start > 0;
  const clippedRight = right.cut || end < text4.length;
  return {
    scope: doc.scope,
    id: doc.id,
    title: doc.title,
    group: doc.group,
    ...doc.layer === void 0 ? {} : { layer: doc.layer },
    offset,
    before: (clippedLeft ? "\u2026" : "") + flat(left.text.trimStart()),
    match: flat(text4.slice(offset, offset + length)),
    after: flat(right.text.trimEnd()) + (clippedRight ? "\u2026" : "")
  };
}
function searchDocs(docs, input) {
  const needle = input.query.trim();
  if (needle.length === 0) return { ...EMPTY };
  const limit = Math.max(1, input.limit ?? 500);
  const perDoc = Math.max(1, input.perDoc ?? 100);
  const folded = input.caseSensitive === true ? needle : needle.toLowerCase();
  const hits = [];
  let total = 0;
  let matchedDocs = 0;
  for (const doc of docs) {
    const haystack = input.caseSensitive === true ? doc.text : doc.text.toLowerCase();
    let from = 0;
    let taken = 0;
    let any = false;
    for (; ; ) {
      const at = haystack.indexOf(folded, from);
      if (at < 0) break;
      any = true;
      total += 1;
      if (taken < perDoc && hits.length < limit) {
        hits.push(hitOf(doc, doc.text, at, needle.length));
        taken += 1;
      }
      from = at + Math.max(1, folded.length);
    }
    if (any) matchedDocs += 1;
  }
  return { hits, total, docs: matchedDocs, truncated: hits.length < total };
}

// src/core/docgen.ts
import { createHash as createHash2 } from "node:crypto";
var DOCGEN_DIR = ".motai/docgen";
var DOCGEN_TTL_MS = 24 * 60 * 60 * 1e3;
var DOCGEN_STALL_MS = 3 * 60 * 1e3;
var DOCGEN_MAX_BYTES = 256 * 1024;
var DOCGEN_INSTRUCTION_MAX = 500;
var DOCGEN_REQUEST_PATTERN = /^docgen-[a-z0-9]{8,12}$/;
function isDocGenAction(value) {
  return value === "replace" || value === "append";
}
function newRequestId(random = () => Math.random().toString(36).slice(2)) {
  const raw = `${random()}${random()}`.toLowerCase().replace(/[^a-z0-9]/g, "");
  return `docgen-${raw.slice(0, 10).padEnd(10, "0")}`;
}
function assertRequestId(value) {
  if (!DOCGEN_REQUEST_PATTERN.test(value)) throw new Error(`invalid generation id: ${value}`);
  return value;
}
function draftPath(requestId, kind) {
  return `${DOCGEN_DIR}/${assertRequestId(requestId)}.${kind}`;
}
function contentHash(content) {
  return createHash2("sha1").update(content, "utf8").digest("hex");
}
function parseDraftMeta(raw) {
  if (raw === null) return null;
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const record2 = data;
  const requestId = typeof record2.requestId === "string" ? record2.requestId : "";
  const path = typeof record2.path === "string" ? record2.path : "";
  const createdAt = typeof record2.createdAt === "string" ? record2.createdAt : "";
  const base = typeof record2.base === "string" ? record2.base : "";
  const baseWords = typeof record2.baseWords === "number" ? record2.baseWords : 0;
  if (!DOCGEN_REQUEST_PATTERN.test(requestId)) return null;
  if (path.length === 0 || createdAt.length === 0 || !isDocGenAction(record2.action)) return null;
  return {
    requestId,
    path,
    action: record2.action,
    base,
    baseWords,
    createdAt
  };
}
function unwrapFence(content) {
  const clean = content.replace(/\r\n/g, "\n").trim();
  const fenced = /^```[^\n]*\n([\s\S]*?)\n?```$/.exec(clean);
  return (fenced?.[1] ?? clean).trim();
}
function composeDraft(base, draft, action) {
  const body = unwrapFence(draft);
  if (action === "replace") return `${body}
`;
  const head = base.replace(/\s+$/u, "");
  return head.length === 0 ? `${body}
` : `${head}

${body}
`;
}
function isExpired(createdAt, now = Date.now()) {
  const created = Date.parse(createdAt);
  return Number.isNaN(created) || now - created > DOCGEN_TTL_MS;
}
var trimHead = (text4, max) => text4.length > max ? `${text4.slice(0, max)}\u2026` : text4;
var trimTail = (text4, max) => text4.length > max ? `\u2026${text4.slice(-max)}` : text4;
function buildDocPromptText(input) {
  const titles = BUILTIN_LAYER_TITLES;
  const hints = BUILTIN_LAYER_HINTS;
  const layerTitle = input.layerTitle ?? titles[input.layerId] ?? input.layerId;
  const layerHint = input.layerHint || hints[input.layerId] || "";
  const body = input.current;
  const excerpt = input.action === "append" && body.length > 7e3 ? `${body.slice(0, 2e3)}
\u2026\uFF08\u4E2D\u95F4\u7565\uFF09\u2026
${body.slice(-4e3)}` : body.slice(0, 6e3);
  const lines = [
    `\u3010\u6587\u6863\u751F\u6210\u3011\u4E3A\u300A${input.bookTitle}\u300B\u8865\u4E00\u4EFD\u6587\u6863`,
    "",
    `\u76EE\u6807\uFF1A${input.path}\uFF08${input.layerId}/ \xB7 ${layerTitle}${layerHint.length > 0 ? `\uFF1A${layerHint}` : ""}\uFF09`,
    `\u52A8\u4F5C\uFF1A${input.action === "replace" ? "\u6574\u7BC7\u66FF\u6362\uFF1A\u7528\u4F60\u5199\u7684\u5185\u5BB9\u66FF\u6362\u73B0\u6709\u6B63\u6587" : "\u7EED\u5199\uFF1A\u628A\u65B0\u5185\u5BB9\u8FFD\u52A0\u5230\u73B0\u6709\u6B63\u6587\u672B\u5C3E\uFF0C\u4E0D\u6539\u5DF2\u6709\u6BB5\u843D"}`,
    `\u5F53\u524D\u5B57\u6570\uFF1A${countWords(body)}`,
    input.instruction.length > 0 ? `\u9700\u6C42\uFF1A${input.instruction}` : "\u9700\u6C42\uFF1A\u4F5C\u8005\u6CA1\u6709\u5199\u5177\u4F53\u8981\u6C42\uFF0C\u8BF7\u6309\u8FD9\u4E00\u5C42\u7684\u7528\u9014\u548C\u8FD9\u4EFD\u6587\u6863\u73B0\u6709\u7684\u4F53\u4F8B\uFF0C\u628A\u5B83\u8865\u5B8C\u6574\u3002",
    "",
    "\u3010\u53C2\u8003\u6750\u6599\u3011",
    "1. \u8FD9\u4EFD\u6587\u6863\u73B0\u5728\u7684\u6B63\u6587\uFF1A",
    "<<<",
    excerpt.length > 0 ? excerpt : "\uFF08\u7A7A\uFF09",
    ">>>"
  ];
  if (input.readme.length > 0) {
    lines.push("2. README \u5DE5\u7A0B\u5BFC\u822A\uFF08\u524D 1600 \u5B57\uFF09\uFF1A", trimHead(input.readme, 1600));
  }
  if (input.outline.length > 0) {
    lines.push("3. \u603B\u7EB2\uFF08\u524D 1200 \u5B57\uFF09\uFF1A", trimHead(input.outline, 1200));
  }
  if (input.cast.length > 0) {
    lines.push("4. \u4EBA\u7269\u7D22\u5F15\uFF08\u524D 800 \u5B57\uFF09\uFF1A", trimHead(input.cast, 800));
  }
  if (input.facts.length > 0) {
    lines.push("5. \u5DF2\u786E\u7ACB\u4E8B\u5B9E\uFF08\u672B\u5C3E 800 \u5B57\uFF0C\u6700\u65B0\u5728\u540E\uFF09\uFF1A", trimTail(input.facts, 800));
  }
  lines.push(
    "",
    "\u3010\u8F93\u51FA\u8981\u6C42\u3011",
    "- \u53EA\u5199\u8FD9\u4EFD\u6587\u6863\u7684 Markdown \u6B63\u6587\uFF1A\u4E0D\u8981\u89E3\u91CA\u3001\u4E0D\u8981\u603B\u7ED3\u3001\u4E0D\u8981\u7528 ``` \u5305\u4F4F\u6574\u7BC7\u3002",
    "- \u6CBF\u7528\u73B0\u6709\u6807\u9898\u5C42\u7EA7\u3001\u5F15\u7528\u5757\u3001\u8868\u683C\u4E0E\u5217\u8868\u4F53\u4F8B\uFF1B\u7EED\u5199\u4ECE\u672B\u5C3E\u63A5\u7740\u5199\uFF0C\u4E0D\u91CD\u590D\u5DF2\u6709\u6BB5\u843D\u3002",
    "- \u4E0D\u7F16\u9020\u4E0E README\u3001\u603B\u7EB2\u3001\u4EBA\u7269\u7D22\u5F15\u3001\u72B6\u6001\u51B2\u7A81\u7684\u8BBE\u5B9A\uFF1B\u62FF\u4E0D\u51C6\u7684\u5199 TODO\u3002",
    "- \u4E0D\u8981\u4FEE\u6539\u76EE\u6807\u6587\u6863\u672C\u8EAB\uFF0C\u4E5F\u4E0D\u8981\u52A8\u5176\u5B83\u6587\u4EF6\u3002",
    "",
    `\u3010\u843D\u76D8\u3011\u7528 write \u5DE5\u5177\u628A\u6B63\u6587\u5199\u5230\uFF1A${input.draftFile}`,
    "\u5199\u5B8C\u53EA\u56DE\u4E00\u884C\uFF1A\u5DF2\u751F\u6210\u3002"
  );
  return lines.join("\n");
}

// src/host/version.ts
import { readFileSync } from "node:fs";
var PATTERN = /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/;
function installedVersion() {
  try {
    const body = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));
    if (typeof body.version === "string" && PATTERN.test(body.version)) return body.version;
  } catch {
  }
  return "";
}

// src/host/reveal.ts
import { execFile } from "node:child_process";
import { dirname } from "node:path";
function revealPlan(target, platform = process.platform) {
  if (platform === "darwin") return { command: "open", args: ["-R", target] };
  if (platform === "win32") return { command: "explorer", args: [`/select,${target}`] };
  return { command: "xdg-open", args: [dirname(target)] };
}
function revealInFileManager(target) {
  const plan = revealPlan(target);
  execFile(plan.command, plan.args, () => {
  });
  return plan;
}

// src/core/image-model.ts
var IMAGE_REQUEST_TIMEOUT_MS = 9e4;
var IMAGE_PROBE_TIMEOUT_MS = 15e3;
var IMAGE_DOWNLOAD_TIMEOUT_MS = 3e4;
var IMAGE_MAX_BYTES = 6 * 1024 * 1024;
var IMAGE_PROVIDER_PRESETS = [
  {
    id: "openai",
    name: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    model: "gpt-image-1",
    priceNote: "\u6309\u5F20\u8BA1\u8D39",
    async: false
  },
  {
    id: "siliconflow",
    name: "\u7845\u57FA\u6D41\u52A8",
    baseUrl: "https://api.siliconflow.cn/v1",
    model: "Kwai-Kolors/Kolors",
    priceNote: "\u6309\u5F20\u8BA1\u8D39",
    async: false
  },
  {
    id: "ark",
    name: "\u706B\u5C71\u65B9\u821F",
    baseUrl: "https://ark.cn-beijing.volces.com/api/v3",
    model: "doubao-seedream-4-0-250828",
    priceNote: "\u6309\u5F20\u8BA1\u8D39",
    async: true
  },
  {
    id: "dashscope",
    name: "\u963F\u91CC\u767E\u70BC",
    baseUrl: "https://dashscope.aliyuncs.com/api/v1",
    model: "wanx2.1-t2i-plus",
    priceNote: "\u6309\u5F20\u8BA1\u8D39",
    async: true
  },
  {
    id: "zhipu",
    name: "\u667A\u8C31 BigModel",
    baseUrl: "https://open.bigmodel.cn/api/paas/v4",
    model: "cogview-3-flash",
    priceNote: "\u6309\u5F20\u8BA1\u8D39",
    async: false
  },
  {
    id: "custom",
    name: "\u81EA\u5B9A\u4E49",
    baseUrl: "",
    model: "",
    priceNote: "\u6309\u670D\u52A1\u5546",
    async: false
  }
];
var PROVIDER_IDS = IMAGE_PROVIDER_PRESETS.map((preset) => preset.id);
function isImageProviderId(value) {
  return typeof value === "string" && PROVIDER_IDS.includes(value);
}
function imageProviderPreset(id) {
  return IMAGE_PROVIDER_PRESETS.find((preset) => preset.id === id) ?? IMAGE_PROVIDER_PRESETS.find((preset) => preset.id === "custom");
}
function normalizeBaseUrl(value) {
  return value.trim().replace(/\/+$/, "");
}
function isHttpUrl(value) {
  if (value.length === 0) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}
function normalizeImageModelSettings(raw) {
  const record2 = raw ?? {};
  const provider = isImageProviderId(record2.provider) ? record2.provider : "openai";
  const preset = imageProviderPreset(provider);
  const baseUrl = typeof record2.baseUrl === "string" ? normalizeBaseUrl(record2.baseUrl) : preset.baseUrl;
  const model = typeof record2.model === "string" ? record2.model.trim() : preset.model;
  const lastCheck = record2.lastCheck;
  return {
    provider,
    baseUrl,
    model,
    lastCheck: lastCheck && typeof lastCheck === "object" && typeof lastCheck.at === "string" ? {
      at: lastCheck.at,
      ok: lastCheck.ok === true,
      message: typeof lastCheck.message === "string" ? lastCheck.message : ""
    } : null
  };
}
function credentialIdOf(provider) {
  return `motai/image-${provider}`;
}
function imageSizeOf(provider, model) {
  const name = model.toLowerCase();
  if (provider === "openai") return "1024x1536";
  if (provider === "siliconflow") return "1024x1536";
  if (provider === "ark") return name.includes("seedream") ? "1024x1536" : "1024x1024";
  if (provider === "dashscope") return "1024x1536";
  if (provider === "zhipu") return name.includes("glm-image") ? "1088x1472" : "864x1152";
  return "1024x1024";
}
function imagePromptOf(input) {
  const parts = [
    "\u4E3A\u4E00\u90E8\u5C0F\u8BF4\u753B\u5C01\u9762\u63D2\u753B\u3002",
    "\u753B\u9762\u91CC\u4E0D\u8981\u51FA\u73B0\u4EFB\u4F55\u6587\u5B57\u3001\u5B57\u6BCD\u3001\u6570\u5B57\u3001\u6807\u70B9\u6216\u6C34\u5370\u2014\u2014\u4E66\u540D\u4E0E\u4F5C\u8005\u7531\u6392\u7248\u53E6\u5916\u52A0\u4E0A\u53BB\u3002",
    `\u4E66\u540D\uFF1A\u300A${input.title}\u300B\u3002`
  ];
  if (input.author.length > 0) parts.push(`\u4F5C\u8005\uFF1A${input.author}\u3002`);
  if (input.summary.length > 0) parts.push(`\u6545\u4E8B\u7B80\u4ECB\uFF1A${input.summary.slice(0, 600)}`);
  parts.push("\u6784\u56FE\uFF1A\u7AD6\u5E45\uFF1B\u4E3B\u4F53\u5C45\u4E2D\u504F\u4E0A\uFF1B\u753B\u9762\u4E0B\u4E09\u5206\u4E4B\u4E00\u7559\u51FA\u5B89\u9759\u3001\u989C\u8272\u8F83\u6DF1\u7684\u533A\u57DF\uFF0C\u7ED9\u6807\u9898\u7559\u4F4D\u7F6E\u3002");
  parts.push("\u98CE\u683C\uFF1A\u8D34\u5408\u7B80\u4ECB\u7684\u9898\u6750\u4E0E\u5E74\u4EE3\uFF0C\u514B\u5236\u3001\u6709\u7EB8\u5F20\u8D28\u611F\uFF0C\u907F\u514D\u5938\u5F20\u7684\u5546\u4E1A\u6D77\u62A5\u611F\u3002");
  if (input.hint && input.hint.length > 0) parts.push(`\u4F5C\u8005\u7684\u989D\u5916\u8981\u6C42\uFF1A${input.hint.slice(0, 200)}`);
  return parts.join("\n");
}
function buildImageRequest(config, prompt, size = imageSizeOf(config.provider, config.model)) {
  return {
    url: `${normalizeBaseUrl(config.baseUrl)}/images/generations`,
    init: {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: config.model, prompt, size })
    }
  };
}
function imageAuthHeaders(key) {
  return { Authorization: `Bearer ${key}` };
}
function parseImageResponse(json2) {
  const record2 = json2;
  const list2 = record2?.data;
  if (!Array.isArray(list2) || list2.length === 0) return null;
  const first = list2[0];
  if (typeof first?.b64_json === "string" && first.b64_json.length > 0) {
    return { kind: "b64", data: first.b64_json };
  }
  if (typeof first?.url === "string" && isHttpUrl(first.url)) {
    return { kind: "url", url: first.url };
  }
  return null;
}
function excerptOf2(body) {
  const text4 = body.replace(/\s+/g, " ").trim();
  if (text4.length === 0) return "";
  return text4.length > 160 ? `${text4.slice(0, 160)}\u2026` : text4;
}
function describeImageError(status, body) {
  const tail = excerptOf2(body);
  const base = (() => {
    if (status === 401 || status === 403) return "\u5BC6\u94A5\u65E0\u6548\uFF0C\u6216\u8FD9\u4E2A\u5BC6\u94A5\u6CA1\u6709\u51FA\u56FE\u6743\u9650";
    if (status === 402) return "\u4F59\u989D\u4E0D\u8DB3";
    if (status === 404) return "\u63A5\u53E3\u5730\u5740\u4E0D\u5BF9\uFF0C\u6216\u8FD9\u5BB6\u6CA1\u6709 /images/generations";
    if (status === 429) return "\u88AB\u9650\u6D41\u4E86\uFF0C\u6216\u8D26\u6237\u4F59\u989D\u4E0D\u8DB3";
    if (status === 400 || status === 422) return "\u670D\u52A1\u5546\u62D2\u4E86\u8FD9\u6B21\u8BF7\u6C42\u7684\u53C2\u6570";
    if (status >= 500) return "\u56FE\u7247\u670D\u52A1\u5546\u6682\u65F6\u4E0D\u53EF\u7528";
    return "\u56FE\u7247\u670D\u52A1\u5546\u8FD4\u56DE\u4E86\u9519\u8BEF";
  })();
  return tail.length > 0 ? `${base}\uFF08HTTP ${status}\uFF09\uFF1A${tail}` : `${base}\uFF08HTTP ${status}\uFF09`;
}
function sniffImageMime(bytes) {
  if (bytes.length < 12) return null;
  if (bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71) return "image/png";
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return "image/jpeg";
  if (bytes[0] === 82 && bytes[1] === 73 && bytes[2] === 70 && bytes[3] === 70 && bytes[8] === 87 && bytes[9] === 69 && bytes[10] === 66 && bytes[11] === 80) {
    return "image/webp";
  }
  if (bytes[0] === 71 && bytes[1] === 73 && bytes[2] === 70) return "image/gif";
  return null;
}

// src/core/service.ts
import { createHash as createHash4 } from "node:crypto";
import { basename, dirname as dirname2, extname, join as join3, sep } from "node:path";

// src/core/book-input.ts
var COVER_UPLOAD_MAX_BYTES = 5 * 1024 * 1024;
var BOOK_SUMMARY_MAX = 500;
var PLANNED_CHAPTERS_MAX = 9999;
var TITLE_CHAR = /^[\p{Script=Han}A-Za-z0-9 \uFF01\uFF0C\uFF1F\u3010\u3011\uFF1A!,\?\[\]:]$/u;
function invalidBookTitleChars(title) {
  return [...new Set(Array.from(title).filter((char) => !TITLE_CHAR.test(char)))];
}

// src/core/publish.ts
import { createHash as createHash3 } from "node:crypto";
var PUBLISH_FILE = "publish.json";
var PUBLISH_SCHEMA = 1;
var PUBLISH_DEFAULT_TIMEZONE = "Asia/Shanghai";
var TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
var DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
var HASH_RE = /^sha256:[0-9a-f]{64}$/;
var DEFAULT_PUBLISH_RULES = {
  minWords: 2e3,
  titleMax: 30,
  summaryMax: 500,
  tagsMax: 5,
  allowImages: false
};
var DEFAULT_PUBLISH_MILESTONES = {
  account: false,
  verified: false,
  contracted: false,
  bookCreated: false,
  listed: false
};
function defaultPublishPlan(now, timezone = PUBLISH_DEFAULT_TIMEZONE) {
  const day = localDayOf(now, timezone);
  const startDay = addLocalDays(day, 1);
  return {
    enabled: true,
    timezone,
    startAt: zonedTimeToUtc(startDay, "12:00", timezone).toISOString(),
    cadence: { times: ["12:00"], chaptersPerSlot: 1, weekdays: [] },
    leadHours: 24,
    buffer: { target: 6, warnBelow: 3 },
    exceptions: []
  };
}
function defaultPublishDoc(now = /* @__PURE__ */ new Date()) {
  return {
    schemaVersion: PUBLISH_SCHEMA,
    revision: 0,
    platform: "fanqie",
    plan: defaultPublishPlan(now),
    platformBook: {
      category: "",
      platformTags: [],
      overrides: { title: null, summary: null },
      url: null,
      milestones: { ...DEFAULT_PUBLISH_MILESTONES }
    },
    rules: { ...DEFAULT_PUBLISH_RULES },
    chapters: {},
    retired: {},
    reminder: { enabled: false, time: "09:00", scheduleId: null },
    log: []
  };
}
var formatterCache = /* @__PURE__ */ new Map();
function formatterFor(timeZone) {
  const known = formatterCache.get(timeZone);
  if (known) return known;
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23"
  });
  formatterCache.set(timeZone, formatter);
  return formatter;
}
function partsInZone(date, timeZone) {
  const parts = {};
  for (const part of formatterFor(timeZone).formatToParts(date)) {
    if (part.type !== "literal") parts[part.type] = part.value;
  }
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second)
  };
}
function localDayOf(date, timeZone) {
  const parts = partsInZone(date, timeZone);
  return `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
}
function addLocalDays(day, delta) {
  const [year, month, date] = day.split("-").map(Number);
  const next = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, (date ?? 1) + delta));
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}-${String(
    next.getUTCDate()
  ).padStart(2, "0")}`;
}
function isoWeekday(day) {
  const [year, month, date] = day.split("-").map(Number);
  const raw = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, date ?? 1)).getUTCDay();
  return raw === 0 ? 7 : raw;
}
function zoneOffsetMs(date, timeZone) {
  const parts = partsInZone(date, timeZone);
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  return asUtc - date.getTime();
}
function zonedTimeToUtc(day, time, timeZone) {
  const [year, month, date] = day.split("-").map(Number);
  const [hour, minute] = time.split(":").map(Number);
  const guess = Date.UTC(year ?? 1970, (month ?? 1) - 1, date ?? 1, hour ?? 0, minute ?? 0, 0, 0);
  let instant = guess - zoneOffsetMs(new Date(guess), timeZone);
  instant = guess - zoneOffsetMs(new Date(instant), timeZone);
  return new Date(instant);
}
function isValidTime(value) {
  return typeof value === "string" && TIME_RE.test(value);
}
function isValidDay(value) {
  if (typeof value !== "string" || !DAY_RE.test(value)) return false;
  const [year, month, date] = value.split("-").map(Number);
  const at = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, date ?? 1));
  return at.getUTCFullYear() === year && at.getUTCMonth() + 1 === month && at.getUTCDate() === date;
}
function isValidTimezone(value) {
  if (typeof value !== "string" || value.length === 0 || value.length > 80) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}
function parseInstant(value) {
  if (typeof value !== "string" || value.length === 0) return null;
  const at = new Date(value);
  return Number.isFinite(at.getTime()) ? at : null;
}
function isoOrNull(value) {
  const at = parseInstant(value);
  return at === null ? null : at.toISOString();
}
function minusHours(iso2, hours) {
  return new Date(new Date(iso2).getTime() - hours * 36e5).toISOString();
}
function text2(value, max, fallback = "") {
  if (typeof value !== "string") return fallback;
  return value.replace(/\u0000/g, "").slice(0, max);
}
function flag(value, fallback = false) {
  return typeof value === "boolean" ? value : fallback;
}
function count(value, min, max, fallback) {
  const number = typeof value === "number" && Number.isFinite(value) ? Math.round(value) : fallback;
  return Math.max(min, Math.min(max, number));
}
function list(value) {
  return Array.isArray(value) ? value : [];
}
function normalizePlan(raw, base) {
  const input = raw && typeof raw === "object" ? raw : {};
  const timezone = isValidTimezone(input.timezone) ? input.timezone : base.timezone;
  const start = parseInstant(input.startAt);
  const cadenceRaw = input.cadence && typeof input.cadence === "object" ? input.cadence : {};
  const times = [...new Set(list(cadenceRaw.times).filter(isValidTime))].sort().slice(0, 6);
  const weekdays = [
    ...new Set(
      list(cadenceRaw.weekdays).map((value) => typeof value === "number" ? Math.round(value) : 0).filter((value) => value >= 1 && value <= 7)
    )
  ].sort((a, b) => a - b);
  const chaptersPerSlot = count(cadenceRaw.chaptersPerSlot, 1, 10, base.cadence.chaptersPerSlot);
  const target = count(
    input.buffer && typeof input.buffer === "object" ? input.buffer.target : void 0,
    0,
    100,
    base.buffer.target
  );
  const warnBelow = count(
    input.buffer && typeof input.buffer === "object" ? input.buffer.warnBelow : void 0,
    0,
    target,
    Math.min(base.buffer.warnBelow, target)
  );
  const exceptions = [
    ...new Set(list(input.exceptions).filter(isValidDay))
  ].sort().slice(0, PUBLISH_MAX_EXCEPTIONS);
  return {
    enabled: flag(input.enabled, base.enabled),
    timezone,
    startAt: (start ?? new Date(base.startAt)).toISOString(),
    cadence: {
      times: times.length > 0 ? times : base.cadence.times,
      chaptersPerSlot,
      weekdays
    },
    leadHours: count(input.leadHours, 0, 168, base.leadHours),
    buffer: { target, warnBelow },
    exceptions
  };
}
function normalizeRules(raw, base) {
  const input = raw && typeof raw === "object" ? raw : {};
  return {
    minWords: count(input.minWords, 0, 1e5, base.minWords),
    titleMax: count(input.titleMax, 1, 200, base.titleMax),
    summaryMax: count(input.summaryMax, 10, 5e3, base.summaryMax),
    tagsMax: count(input.tagsMax, 0, 50, base.tagsMax),
    allowImages: flag(input.allowImages, base.allowImages)
  };
}
function normalizePlatformBook(raw, base) {
  const input = raw && typeof raw === "object" ? raw : {};
  const overridesRaw = input.overrides && typeof input.overrides === "object" ? input.overrides : {};
  const milestonesRaw = input.milestones && typeof input.milestones === "object" ? input.milestones : {};
  const tags = list(input.platformTags).filter((value) => typeof value === "string").map((value) => value.trim().slice(0, 24)).filter(Boolean).slice(0, PUBLISH_MAX_TAGS);
  const url = typeof input.url === "string" && input.url.trim().length > 0 ? input.url.trim().slice(0, 500) : null;
  const title = typeof overridesRaw.title === "string" && overridesRaw.title.trim().length > 0 ? overridesRaw.title.trim().slice(0, 200) : null;
  const summary = typeof overridesRaw.summary === "string" && overridesRaw.summary.trim().length > 0 ? overridesRaw.summary.trim().slice(0, 2e3) : null;
  return {
    category: text2(input.category, 40),
    platformTags: tags,
    overrides: { title, summary },
    url,
    milestones: {
      account: flag(milestonesRaw.account, base.milestones.account),
      verified: flag(milestonesRaw.verified, base.milestones.verified),
      contracted: flag(milestonesRaw.contracted, base.milestones.contracted),
      bookCreated: flag(milestonesRaw.bookCreated, base.milestones.bookCreated),
      listed: flag(milestonesRaw.listed, base.milestones.listed)
    }
  };
}
function normalizeRecord(raw, now) {
  if (!raw || typeof raw !== "object") return null;
  const input = raw;
  const state = input.state;
  if (state !== "ready" && state !== "uploaded" && state !== "scheduled" && state !== "published" && state !== "blocked" && state !== "skipped") {
    return null;
  }
  const hash2 = typeof input.contentHash === "string" && HASH_RE.test(input.contentHash) ? input.contentHash : null;
  return {
    state,
    pinned: flag(input.pinned),
    plannedAt: isoOrNull(input.plannedAt),
    uploadBy: isoOrNull(input.uploadBy),
    uploadedAt: isoOrNull(input.uploadedAt),
    scheduledAt: isoOrNull(input.scheduledAt),
    publishedAt: isoOrNull(input.publishedAt),
    platformChapterId: text2(input.platformChapterId, 120) || null,
    platformUrl: text2(input.platformUrl, 500) || null,
    reason: text2(input.reason, 500) || null,
    contentHash: hash2,
    titleOverride: text2(input.titleOverride, 200) || null,
    note: text2(input.note, 2e3),
    updatedAt: isoOrNull(input.updatedAt) ?? now.toISOString()
  };
}
function normalizeLog(raw) {
  return list(raw).filter((entry) => Boolean(entry) && typeof entry === "object").map((entry) => ({
    at: isoOrNull(entry.at) ?? (/* @__PURE__ */ new Date()).toISOString(),
    chapterId: text2(entry.chapterId, 400),
    action: text2(entry.action, 40),
    detail: text2(entry.detail, 500)
  })).slice(-PUBLISH_LOG_MAX);
}
function normalizePublishDoc(raw, now = /* @__PURE__ */ new Date()) {
  const base = defaultPublishDoc(now);
  if (!raw || typeof raw !== "object") return base;
  const input = raw;
  if (input.schemaVersion !== void 0 && input.schemaVersion !== PUBLISH_SCHEMA) {
    throw invalid(`publish.json schema ${String(input.schemaVersion)} is not supported`);
  }
  const chapters = {};
  const chaptersRaw = input.chapters && typeof input.chapters === "object" ? input.chapters : {};
  for (const [key, value] of Object.entries(chaptersRaw)) {
    if (!key.startsWith("chapters/") || !key.endsWith(".md") || key.includes("..")) continue;
    const record2 = normalizeRecord(value, now);
    if (record2) chapters[key] = record2;
  }
  const retired = {};
  const retiredRaw = input.retired && typeof input.retired === "object" ? input.retired : {};
  for (const [key, value] of Object.entries(retiredRaw)) {
    if (!key.startsWith("chapters/") || key.includes("..")) continue;
    const record2 = normalizeRecord(value, now);
    if (!record2) continue;
    const extra = value;
    retired[key] = {
      ...record2,
      retiredAt: isoOrNull(extra.retiredAt) ?? now.toISOString(),
      retiredReason: text2(extra.retiredReason, 200) || "chapter-deleted"
    };
  }
  const reminderRaw = input.reminder && typeof input.reminder === "object" ? input.reminder : {};
  return {
    schemaVersion: PUBLISH_SCHEMA,
    revision: count(input.revision, 0, Number.MAX_SAFE_INTEGER, 0),
    platform: "fanqie",
    plan: normalizePlan(input.plan, base.plan),
    platformBook: normalizePlatformBook(input.platformBook, base.platformBook),
    rules: normalizeRules(input.rules, base.rules),
    chapters,
    retired,
    reminder: {
      enabled: flag(reminderRaw.enabled),
      time: isValidTime(reminderRaw.time) ? reminderRaw.time : "09:00",
      scheduleId: text2(reminderRaw.scheduleId, 120) || null
    },
    log: normalizeLog(input.log)
  };
}
function publishSlots(plan, from, need) {
  const out = [];
  if (!plan.enabled || need <= 0) return out;
  const start = parseInstant(plan.startAt);
  if (start === null) return out;
  const lower = new Date(Math.max(start.getTime(), from.getTime()));
  const exceptions = new Set(plan.exceptions);
  const weekdays = new Set(plan.cadence.weekdays);
  let day = localDayOf(lower, plan.timezone);
  let produced = 0;
  for (let guard = 0; guard < 3660 && produced < need; guard += 1) {
    const allowed = !exceptions.has(day) && (weekdays.size === 0 || weekdays.has(isoWeekday(day)));
    if (allowed) {
      for (const time of plan.cadence.times) {
        const at = zonedTimeToUtc(day, time, plan.timezone);
        if (at.getTime() < lower.getTime() || at.getTime() < start.getTime()) continue;
        out.push({ at: at.toISOString(), capacity: plan.cadence.chaptersPerSlot });
        produced += plan.cadence.chaptersPerSlot;
      }
    }
    day = addLocalDays(day, 1);
  }
  return out;
}
function applyPublishPlan(doc, chapters, now) {
  const previous = {};
  const records = { ...doc.chapters };
  const frozen = {};
  for (const record2 of Object.values(records)) {
    if (record2.state === "uploaded" || record2.state === "scheduled" || record2.state === "published" || record2.pinned) {
      if (record2.plannedAt) frozen[record2.plannedAt] = (frozen[record2.plannedAt] ?? 0) + 1;
    }
  }
  const candidates = chapters.map((chapter) => ({ id: chapter.id, record: records[chapter.id] })).filter(
    (candidate) => Boolean(candidate.record) && candidate.record.state === "ready" && !candidate.record.pinned
  );
  const slots = publishSlots(doc.plan, now, candidates.length + Object.keys(frozen).length + 8);
  const next = { ...records };
  let index = 0;
  let moved = 0;
  for (const slot of slots) {
    let used = frozen[slot.at] ?? 0;
    while (used < slot.capacity && index < candidates.length) {
      const candidate = candidates[index];
      if (!candidate) break;
      previous[candidate.id] = candidate.record.plannedAt;
      const plannedAt = slot.at;
      const uploadBy = minusHours(plannedAt, doc.plan.leadHours);
      if (candidate.record.plannedAt !== plannedAt || candidate.record.uploadBy !== uploadBy) {
        next[candidate.id] = { ...candidate.record, plannedAt, uploadBy, updatedAt: now.toISOString() };
        moved += 1;
      }
      index += 1;
      used += 1;
    }
    if (index >= candidates.length) break;
  }
  return { doc: { ...doc, chapters: next }, previous, moved };
}
var ALLOWED = {
  ready: ["uploaded", "scheduled", "published", "blocked", "skipped"],
  uploaded: ["scheduled", "published", "ready", "blocked", "skipped"],
  scheduled: ["published", "ready", "blocked", "skipped"],
  published: ["blocked", "ready"],
  blocked: ["ready", "skipped"],
  skipped: ["ready"]
};
function canTransition(from, to, reset = false) {
  if (from === "published" && to === "ready") return reset;
  return ALLOWED[from].includes(to);
}
function applyPublishTransition(input) {
  const { record: record2, to, now } = input;
  if (!canTransition(record2.state, to, input.reset)) {
    throw invalid(`cannot move a chapter from ${record2.state} to ${to}`);
  }
  if (to === "blocked" && (input.reason ?? "").trim().length === 0) {
    throw invalid("a blocked chapter needs a reason");
  }
  const stamp = now.toISOString();
  const next = { ...record2, state: to, updatedAt: stamp };
  if (to === "ready") {
    next.uploadedAt = null;
    next.scheduledAt = null;
    next.publishedAt = null;
    next.reason = null;
    next.contentHash = null;
    if (!next.plannedAt) next.plannedAt = null;
  } else if (to === "uploaded") {
    next.uploadedAt = record2.uploadedAt ?? stamp;
    next.contentHash = input.hash;
    next.reason = null;
  } else if (to === "scheduled") {
    next.uploadedAt = record2.uploadedAt ?? stamp;
    next.scheduledAt = isoOrNull(input.scheduledAt) ?? stamp;
    next.contentHash = input.hash;
    next.reason = null;
  } else if (to === "published") {
    next.uploadedAt = record2.uploadedAt ?? stamp;
    next.publishedAt = isoOrNull(input.publishedAt) ?? stamp;
    next.contentHash = input.hash;
    next.reason = null;
  } else if (to === "blocked") {
    next.reason = (input.reason ?? "").trim().slice(0, 500);
  } else if (to === "skipped") {
    next.reason = (input.reason ?? "").trim().slice(0, 500) || "skipped";
  }
  if (input.platformChapterId !== void 0) {
    next.platformChapterId = text2(input.platformChapterId, 120) || null;
  }
  if (input.platformUrl !== void 0) {
    next.platformUrl = text2(input.platformUrl, 500) || null;
  }
  return next;
}
function publishText(markdown) {
  const warnings = [];
  let text4 = markdown.replace(/\r\n/g, "\n");
  text4 = text4.replace(/^---\n[\s\S]*?\n---\n?/, "");
  text4 = text4.replace(/!\[([^\]]*)\]\([^)]*\)/g, (_match, alt) => {
    warnings.push(alt.trim().length > 0 ? `\u56FE\u7247\u672A\u6253\u5305\uFF1A${alt.trim()}` : "\u56FE\u7247\u672A\u6253\u5305");
    return "";
  });
  text4 = text4.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");
  text4 = text4.replace(/<[^>]+>/g, "");
  text4 = text4.replace(/^```[^\n]*\n([\s\S]*?)\n```[ \t]*$/gm, (_match, code) => {
    warnings.push("\u4EE3\u7801\u56F4\u680F\u5DF2\u53BB\u6389\uFF0C\u4EC5\u4FDD\u7559\u5185\u5BB9");
    return code;
  });
  text4 = text4.replace(/^#{1,6}[ \t]+/gm, "");
  text4 = text4.replace(/^>[ \t]?/gm, "");
  text4 = text4.replace(/^[ \t]*[-*+][ \t]+/gm, "");
  text4 = text4.replace(/^[ \t]*\d+\.[ \t]+/gm, "");
  text4 = text4.replace(/^[ \t]*(?:---+|\*\*\*+|___+)[ \t]*$/gm, () => {
    warnings.push("\u5206\u9694\u7EBF\u5DF2\u8F6C\u4E3A\u7A7A\u884C");
    return "";
  });
  text4 = text4.replace(/`([^`]+)`/g, "$1");
  text4 = text4.replace(/\*\*([^*]+)\*\*/g, "$1");
  text4 = text4.replace(/__([^_]+)__/g, "$1");
  text4 = text4.replace(/~~([^~]+)~~/g, "$1");
  text4 = text4.replace(/(^|[^*])\*([^*\n]+)\*/g, "$1$2");
  text4 = text4.replace(/(^|[^_])_([^_\n]+)_/g, "$1$2");
  text4 = text4.split("\n").map((line) => line.replace(/[ \t]+$/g, "")).join("\n");
  text4 = text4.replace(/\n{3,}/g, "\n\n").trim();
  return { body: text4, warnings, hadImages: warnings.some((warning) => warning.startsWith("\u56FE\u7247")) };
}
function hashPublishText(title, body) {
  return `sha256:${createHash3("sha256").update(`${title}
${body}`).digest("hex")}`;
}
function publishBuffer(doc, now) {
  const count2 = Object.values(doc.chapters).filter((record2) => {
    if (record2.state !== "uploaded" && record2.state !== "scheduled") return false;
    const at = parseInstant(record2.plannedAt);
    return at !== null && at.getTime() > now.getTime();
  }).length;
  const perDay = doc.plan.cadence.times.length * doc.plan.cadence.chaptersPerSlot;
  return {
    count: count2,
    target: doc.plan.buffer.target,
    warnBelow: doc.plan.buffer.warnBelow,
    days: perDay > 0 ? Math.round(count2 / perDay * 10) / 10 : 0
  };
}
function readinessOf(book, platformBook) {
  const checks = [
    ["title", book.title.trim().length > 0],
    ["author", book.author.trim().length > 0],
    ["summary", book.summary.trim().length > 0],
    ["category", platformBook.category.trim().length > 0],
    ["tags", platformBook.platformTags.length > 0],
    ["cover", Boolean(book.cover)],
    ["bookCreated", platformBook.milestones.bookCreated]
  ];
  const missing = checks.filter(([, ok]) => !ok).map(([name]) => name);
  return { score: checks.length - missing.length, total: checks.length, missing };
}
function flagsOf(input) {
  const flags = [];
  const plannedAt = parseInstant(input.record.plannedAt);
  if (plannedAt !== null) {
    const passed = input.now.getTime() > plannedAt.getTime();
    if (passed && (input.record.state === "ready" || input.record.state === "uploaded")) flags.push("late");
    if (passed && input.record.state === "scheduled") flags.push("awaiting-confirm");
  }
  if (input.stale) flags.push("stale");
  if (input.record.state === "ready" && input.chapterStatus === "draft") flags.push("draft-again");
  if (input.words < input.rules.minWords) flags.push("short");
  if (input.title.length > input.rules.titleMax) flags.push("long-title");
  if (input.hasImages && !input.rules.allowImages) flags.push("has-images");
  if (input.orphan) flags.push("orphan");
  return flags;
}
function pushPublishLog(doc, entry) {
  return { ...doc, log: [...doc.log, entry].slice(-PUBLISH_LOG_MAX) };
}

// src/core/ledger.ts
var DAY_RE2 = /^\d{4}-\d{2}-\d{2}$/;
var YEAR_WEEKS = 53;
var YEAR_DAYS = YEAR_WEEKS * 7;
function dayKey(date) {
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}
function shiftDay(base, offset) {
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + offset);
}
function normalizeLedger(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!DAY_RE2.test(key)) continue;
    const n = typeof value === "number" ? value : Number(value);
    if (!Number.isFinite(n)) continue;
    const rounded = Math.round(n);
    if (rounded === 0) continue;
    out[key] = rounded;
  }
  return out;
}
function addWords(ledger, day, delta) {
  if (!DAY_RE2.test(day) || !Number.isFinite(delta)) return ledger;
  const rounded = Math.round(delta);
  if (rounded === 0) return ledger;
  const next = (ledger[day] ?? 0) + rounded;
  const out = { ...ledger };
  if (next === 0) delete out[day];
  else out[day] = next;
  return out;
}
function dayWords(ledger, day) {
  const n = ledger[day];
  return typeof n === "number" && Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}
function dayNumber(key) {
  const [y, m, d] = key.split("-").map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 864e5);
}
function streaks(ledger, todayKey, today) {
  const days = Object.keys(ledger).filter((key) => dayWords(ledger, key) > 0).map(dayNumber).sort((a, b) => a - b);
  let longest = 0;
  let run2 = 0;
  let previous = Number.NaN;
  for (const day of days) {
    run2 = day === previous + 1 ? run2 + 1 : 1;
    if (run2 > longest) longest = run2;
    previous = day;
  }
  let streak = 0;
  const first = dayWords(ledger, todayKey) > 0 ? 0 : -1;
  for (let offset = first; offset >= -1e5; offset -= 1) {
    if (dayWords(ledger, dayKey(shiftDay(today, offset))) > 0) streak += 1;
    else break;
  }
  return { streak, longest };
}
function summarizeWriting(rawLedger, now) {
  const ledger = normalizeLedger(rawLedger);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayKey = dayKey(today);
  const weekDays = [];
  const weekWordsByDay = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const key = dayKey(shiftDay(today, -offset));
    weekDays.push(key);
    weekWordsByDay.push(dayWords(ledger, key));
  }
  const mondayOffset = (today.getDay() + 6) % 7;
  let weekWords = 0;
  for (let offset = mondayOffset; offset >= 0; offset -= 1) {
    weekWords += dayWords(ledger, dayKey(shiftDay(today, -offset)));
  }
  const { streak, longest } = streaks(ledger, todayKey, today);
  const yearStart = shiftDay(today, -mondayOffset - (YEAR_WEEKS - 1) * 7);
  const yearDays = [];
  const yearWords = [];
  let writtenDays = 0;
  let yearTotal = 0;
  for (let offset = 0; offset < YEAR_DAYS; offset += 1) {
    const date = shiftDay(yearStart, offset);
    const key = dayKey(date);
    const future = date.getTime() > today.getTime();
    const words = future ? 0 : dayWords(ledger, key);
    yearDays.push(key);
    yearWords.push(words);
    if (words > 0) {
      writtenDays += 1;
      yearTotal += words;
    }
  }
  const keys = Object.keys(ledger).filter((key) => dayWords(ledger, key) > 0).sort();
  return {
    today: dayWords(ledger, todayKey),
    yesterday: dayWords(ledger, dayKey(shiftDay(today, -1))),
    week: { days: weekDays, words: weekWordsByDay },
    streak,
    longest,
    weekWords,
    weekDays: mondayOffset + 1,
    year: { days: yearDays, words: yearWords },
    writtenDays,
    yearWords: yearTotal,
    since: keys[0] ?? null
  };
}

// src/core/zip.ts
import { deflateRawSync, inflateRawSync } from "node:zlib";
var CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 3988292384 ^ value >>> 1 : value >>> 1;
    }
    table[index] = value >>> 0;
  }
  return table;
})();
function crc32(bytes) {
  let crc = 4294967295;
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 255] ^ crc >>> 8;
  return (crc ^ 4294967295) >>> 0;
}
function utf8(text4) {
  return new TextEncoder().encode(text4);
}
function decodeUtf8(bytes) {
  return new TextDecoder("utf-8").decode(bytes);
}
function dosStamp(date) {
  return {
    time: date.getHours() << 11 | date.getMinutes() << 5 | date.getSeconds() >> 1,
    day: date.getFullYear() - 1980 << 9 | date.getMonth() + 1 << 5 | date.getDate()
  };
}
function zipStored(entries, now = /* @__PURE__ */ new Date()) {
  return writeZip(entries, { now });
}
function writeZip(entries, options = {}) {
  const stamp = dosStamp(options.now ?? /* @__PURE__ */ new Date());
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const entry of entries) {
    const name = utf8(entry.name);
    const stored = entry.bytes.length === 0 || !options.deflate?.(entry.name);
    const payload = stored ? entry.bytes : new Uint8Array(deflateRawSync(entry.bytes));
    const method = stored ? 0 : 8;
    const crc = crc32(entry.bytes);
    const local = new Uint8Array(30 + name.length + payload.length);
    const view = new DataView(local.buffer);
    view.setUint32(0, 67324752, true);
    view.setUint16(4, 20, true);
    view.setUint16(6, 2048, true);
    view.setUint16(8, method, true);
    view.setUint16(10, stamp.time, true);
    view.setUint16(12, stamp.day, true);
    view.setUint32(14, crc, true);
    view.setUint32(18, payload.length, true);
    view.setUint32(22, entry.bytes.length, true);
    view.setUint16(26, name.length, true);
    view.setUint16(28, 0, true);
    local.set(name, 30);
    local.set(payload, 30 + name.length);
    locals.push(local);
    const central = new Uint8Array(46 + name.length);
    const centralView = new DataView(central.buffer);
    centralView.setUint32(0, 33639248, true);
    centralView.setUint16(4, 20, true);
    centralView.setUint16(6, 20, true);
    centralView.setUint16(8, 2048, true);
    centralView.setUint16(10, method, true);
    centralView.setUint16(12, stamp.time, true);
    centralView.setUint16(14, stamp.day, true);
    centralView.setUint32(16, crc, true);
    centralView.setUint32(20, payload.length, true);
    centralView.setUint32(24, entry.bytes.length, true);
    centralView.setUint16(28, name.length, true);
    centralView.setUint16(30, 0, true);
    centralView.setUint16(32, 0, true);
    centralView.setUint16(34, 0, true);
    centralView.setUint16(36, 0, true);
    centralView.setUint32(38, 0, true);
    centralView.setUint32(42, offset, true);
    central.set(name, 46);
    centrals.push(central);
    offset += local.length;
  }
  const centralSize = centrals.reduce((sum, part) => sum + part.length, 0);
  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  endView.setUint32(0, 101010256, true);
  endView.setUint16(8, entries.length, true);
  endView.setUint16(10, entries.length, true);
  endView.setUint32(12, centralSize, true);
  endView.setUint32(16, offset, true);
  const total = offset + centralSize + end.length;
  const out = new Uint8Array(total);
  let cursor = 0;
  for (const part of [...locals, ...centrals, end]) {
    out.set(part, cursor);
    cursor += part.length;
  }
  return out;
}
function corrupt(message) {
  return new MotaiError("archive_corrupt", message, 400);
}
function tooLarge(message) {
  return new MotaiError("archive_too_large", message, 413);
}
function safePath(name) {
  if (name.length === 0 || name.includes("\0") || name.includes("\\")) return false;
  if (name.startsWith("/") || /^[A-Za-z]:/.test(name)) return false;
  return name.split("/").every((part) => part.length > 0 && part !== "." && part !== "..");
}
function readZip(bytes, limits) {
  if (bytes.length < 22) throw corrupt("zip: too short");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  const floor = Math.max(0, bytes.length - 22 - 65535);
  for (let index = bytes.length - 22; index >= floor; index -= 1) {
    if (view.getUint32(index, true) === 101010256) {
      eocd = index;
      break;
    }
  }
  if (eocd < 0) throw corrupt("zip: end of central directory not found");
  const total = view.getUint16(eocd + 10, true);
  const centralSize = view.getUint32(eocd + 12, true);
  const centralOffset = view.getUint32(eocd + 16, true);
  if (total === 65535 || centralSize === 4294967295 || centralOffset === 4294967295) {
    throw corrupt("zip: ZIP64 is not supported");
  }
  if (total > limits.maxEntries) {
    throw tooLarge(`zip: more than ${limits.maxEntries} entries`);
  }
  if (centralOffset + centralSize > bytes.length) throw corrupt("zip: central directory is out of range");
  const out = [];
  const names = /* @__PURE__ */ new Set();
  let cursor = centralOffset;
  let contentBytes = 0;
  for (let index = 0; index < total; index += 1) {
    if (cursor + 46 > bytes.length || view.getUint32(cursor, true) !== 33639248) {
      throw corrupt("zip: central directory entry is truncated");
    }
    const flags = view.getUint16(cursor + 8, true);
    const method = view.getUint16(cursor + 10, true);
    const crc = view.getUint32(cursor + 16, true);
    const compressed = view.getUint32(cursor + 20, true);
    const uncompressed = view.getUint32(cursor + 24, true);
    const nameLength = view.getUint16(cursor + 28, true);
    const extraLength = view.getUint16(cursor + 30, true);
    const commentLength = view.getUint16(cursor + 32, true);
    const external = view.getUint32(cursor + 38, true);
    const localOffset = view.getUint32(cursor + 42, true);
    const nameStart = cursor + 46;
    if (nameStart + nameLength > bytes.length) throw corrupt("zip: entry name is out of range");
    const name = decodeUtf8(bytes.subarray(nameStart, nameStart + nameLength));
    cursor = nameStart + nameLength + extraLength + commentLength;
    if ((flags & 1) !== 0) throw corrupt(`zip: encrypted entry is not supported: ${name}`);
    if (method !== 0 && method !== 8) throw corrupt(`zip: unsupported compression method ${method}: ${name}`);
    if (name.endsWith("/")) continue;
    if (!safePath(name)) throw corrupt(`zip: unsafe path: ${name}`);
    if ((external >>> 16 & 61440) === 40960) {
      throw corrupt(`zip: symbolic links are not allowed: ${name}`);
    }
    if (names.has(name)) throw corrupt(`zip: duplicate entry: ${name}`);
    names.add(name);
    if (uncompressed > limits.maxEntryBytes) {
      throw tooLarge(`zip: entry is larger than ${limits.maxEntryBytes} bytes: ${name}`);
    }
    contentBytes += uncompressed;
    if (contentBytes > limits.maxContentBytes) {
      throw tooLarge(`zip: package is larger than ${limits.maxContentBytes} bytes`);
    }
    if (localOffset + 30 > bytes.length || view.getUint32(localOffset, true) !== 67324752) {
      throw corrupt(`zip: local header is out of range: ${name}`);
    }
    const localNameLength = view.getUint16(localOffset + 26, true);
    const localExtraLength = view.getUint16(localOffset + 28, true);
    const localNameStart = localOffset + 30;
    const dataStart = localNameStart + localNameLength + localExtraLength;
    if (dataStart + compressed > bytes.length) throw corrupt(`zip: entry data is out of range: ${name}`);
    const localName = decodeUtf8(bytes.subarray(localNameStart, localNameStart + localNameLength));
    if (localName !== name) throw corrupt(`zip: local name does not match the central directory: ${name}`);
    const payload = bytes.subarray(dataStart, dataStart + compressed);
    let data = payload;
    if (method === 8) {
      try {
        data = new Uint8Array(inflateRawSync(payload, { maxOutputLength: limits.maxEntryBytes }));
      } catch (cause) {
        if (cause.code === "ERR_BUFFER_TOO_LARGE") {
          throw tooLarge(`zip: entry inflates past ${limits.maxEntryBytes} bytes: ${name}`);
        }
        throw corrupt(`zip: data could not be decompressed: ${name}`);
      }
    }
    if (data.length !== uncompressed) throw corrupt(`zip: size mismatch: ${name}`);
    if (crc32(data) !== crc) throw corrupt(`zip: checksum mismatch: ${name}`);
    out.push({ name, bytes: data, method });
  }
  return out;
}

// src/core/epub.ts
function escapeXml(text4) {
  return text4.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function inlineText(text4) {
  return escapeXml(text4).replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>").replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, "$1<em>$2</em>").replace(/`([^`\n]+)`/g, "<code>$1</code>");
}
var IMAGE = /!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
function imgTag(alt, name) {
  return `<img src="${escapeXml(name)}" alt="${escapeXml(alt)}"/>`;
}
function inline(text4, resolveImage) {
  if (!resolveImage) return inlineText(text4);
  const parts = [];
  let last = 0;
  IMAGE.lastIndex = 0;
  for (let match = IMAGE.exec(text4); match; match = IMAGE.exec(text4)) {
    parts.push(inlineText(text4.slice(last, match.index)));
    const name = resolveImage(match[2] ?? "");
    parts.push(name ? imgTag(match[1] ?? "", name) : inlineText(match[0]));
    last = match.index + match[0].length;
  }
  parts.push(inlineText(text4.slice(last)));
  return parts.join("");
}
function markdownToXhtml(markdown, resolveImage) {
  const blocks = [];
  for (const raw of markdown.replace(/\r\n?/g, "\n").split(/\n{2,}/)) {
    const block2 = raw.trim();
    if (block2.length === 0) continue;
    const heading = /^(#{1,4})\s+(.*)$/.exec(block2);
    if (heading) {
      const level = heading[1].length + 1;
      blocks.push(`<h${level}>${inline(heading[2].trim(), resolveImage)}</h${level}>`);
      continue;
    }
    IMAGE.lastIndex = 0;
    const alone = IMAGE.exec(block2);
    if (alone && alone[0] === block2) {
      const name = resolveImage?.(alone[2] ?? "");
      if (name) {
        blocks.push(`<div class="figure">${imgTag(alone[1] ?? "", name)}</div>`);
        continue;
      }
    }
    const lines = block2.split("\n");
    if (lines.every((line) => /^\s*[-*]\s+/.test(line))) {
      const items = lines.map(
        (line) => `<li>${inline(line.replace(/^\s*[-*]\s+/, "").trim(), resolveImage)}</li>`
      ).join("");
      blocks.push(`<ul>${items}</ul>`);
      continue;
    }
    blocks.push(
      `<p>${lines.map((line) => inline(line.trim(), resolveImage)).join("<br/>")}</p>`
    );
  }
  return blocks.join("\n");
}
function xhtmlDocument(title, lang, body) {
  return `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="${lang}">
<head><meta charset="utf-8"/><title>${escapeXml(title)}</title>
<link rel="stylesheet" type="text/css" href="style.css"/></head>
<body>${body}</body>
</html>
`;
}
var STYLE = `body { font-family: serif; line-height: 1.75; margin: 5%; }
img { max-width: 100%; height: auto; }
div.figure { text-align: center; margin: 1.2em 0; }
h2 { font-size: 1.3em; margin: 2em 0 0.6em; }
h3 { font-size: 1.1em; margin: 1.6em 0 0.5em; }
p { text-indent: 2em; margin: 0 0 0.8em; }
`;
function buildEpub(input) {
  const lang = input.locale === "en" ? "en" : "zh";
  const entries = [
    // The mimetype entry must be first and stored, per the OCF spec.
    { name: "mimetype", bytes: utf8("application/epub+zip") },
    {
      name: "META-INF/container.xml",
      bytes: utf8(`<?xml version="1.0" encoding="utf-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>
`)
    },
    { name: "OEBPS/style.css", bytes: utf8(STYLE) }
  ];
  for (const image of input.images ?? []) {
    entries.push({ name: `OEBPS/${image.name}`, bytes: image.bytes });
  }
  const items = [];
  const spine = [];
  const navPoints = [];
  let words = 0;
  input.chapters.forEach((chapter, index) => {
    const file = `ch${String(index + 1).padStart(4, "0")}.xhtml`;
    const id = `ch${index + 1}`;
    const heading = chapter.title.trim().length > 0 ? chapter.title.trim() : `#${index + 1}`;
    const resolve3 = input.resolveImage ? (src) => input.resolveImage(src, chapter, index) : void 0;
    const body = `<h2>${escapeXml(heading)}</h2>
${markdownToXhtml(chapter.markdown, resolve3)}`;
    entries.push({ name: `OEBPS/${file}`, bytes: utf8(xhtmlDocument(heading, lang, body)) });
    items.push(
      `<item id="${id}" href="${file}" media-type="application/xhtml+xml"/>`
    );
    spine.push(`<itemref idref="${id}"/>`);
    navPoints.push(`<navPoint id="nav${index + 1}" playOrder="${index + 1}">
      <navLabel><text>${escapeXml(heading)}</text></navLabel>
      <content src="${file}"/>
    </navPoint>`);
    words += countWords(chapter.markdown);
  });
  const bookId = `urn:motai:${Date.now().toString(36)}`;
  entries.push({
    name: "OEBPS/content.opf",
    bytes: utf8(`<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="2.0" unique-identifier="bookid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>${escapeXml(input.title)}</dc:title>
    <dc:language>${lang}</dc:language>
    <dc:creator>${escapeXml(input.author || "MoTai")}</dc:creator>
    <dc:identifier id="bookid">${bookId}</dc:identifier>
  </metadata>
  <manifest>
    <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
    <item id="css" href="style.css" media-type="text/css"/>
    ${(input.images ?? []).map(
      (image, index) => `<item id="img${index + 1}" href="${image.name}" media-type="${image.mediaType}"/>`
    ).join("\n    ")}
    ${items.join("\n    ")}
  </manifest>
  <spine toc="ncx">
    ${spine.join("\n    ")}
  </spine>
</package>
`)
  });
  entries.push({
    name: "OEBPS/toc.ncx",
    bytes: utf8(`<?xml version="1.0" encoding="utf-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
  <head><meta name="dtb:uid" content="${bookId}"/></head>
  <docTitle><text>${escapeXml(input.title)}</text></docTitle>
  <navMap>
    ${navPoints.join("\n    ")}
  </navMap>
</ncx>
`)
  });
  return { bytes: zipStored(entries), words };
}

// src/core/docs.ts
var DOC_SLOTS = {
  "world.rules": {
    layer: "world",
    path: "world/rules.md",
    title: { zh: "\u4E16\u754C\u89C2\u89C4\u5219", en: "World rules" }
  },
  "world.timeline": {
    layer: "world",
    path: "world/timeline.md",
    title: { zh: "\u771F\u76F8\u65F6\u95F4\u7EBF", en: "True timeline" }
  },
  "world.clues": {
    layer: "world",
    path: "world/clues.md",
    title: { zh: "\u7EBF\u7D22\u8D26\u672C", en: "Clue ledger" }
  },
  "cast.index": {
    layer: "cast",
    path: "cast/index.md",
    title: { zh: "\u4EBA\u7269\u7D22\u5F15", en: "Cast index" }
  },
  "plot.machine": {
    layer: "plot",
    path: "plot/state-machine.md",
    title: { zh: "\u60C5\u8282\u7EBF\u72B6\u6001\u673A", en: "Plot state machine" }
  },
  "plot.outline": {
    layer: "plot",
    path: "plot/outline.md",
    title: { zh: "\u603B\u7EB2", en: "Master outline" }
  },
  "state.facts": {
    layer: "state",
    path: "state/facts.md",
    title: { zh: "\u5DF2\u786E\u7ACB\u4E8B\u5B9E", en: "Established facts" }
  },
  "state.cast": {
    layer: "state",
    path: "state/cast-state.md",
    title: { zh: "\u4EBA\u7269\u72B6\u6001", en: "Cast state" }
  },
  "state.foreshadowing": {
    layer: "state",
    path: "state/foreshadowing.md",
    title: { zh: "\u4F0F\u7B14\u6E05\u5355", en: "Foreshadowing" }
  },
  "state.hooks": {
    layer: "state",
    path: "state/hooks.md",
    title: { zh: "\u94A9\u5B50\u6E05\u5355", en: "Hooks" }
  },
  "state.tropes": {
    layer: "state",
    path: "state/tropes.md",
    title: { zh: "\u6865\u6BB5\u8BB0\u5F55", en: "Trope log" }
  },
  "world.style": {
    layer: "world",
    path: "world/style.md",
    title: { zh: "\u6587\u98CE\u7EAA\u5F8B", en: "Style discipline" }
  }
};
var DOC_SLOT_ORDER = [
  "world.rules",
  "world.timeline",
  "world.clues",
  "cast.index",
  "plot.machine",
  "plot.outline",
  "state.facts",
  "state.cast",
  "state.foreshadowing",
  "state.hooks",
  "state.tropes",
  "world.style"
];
function isDocSlot(value) {
  return typeof value === "string" && value in DOC_SLOTS;
}
function slotOfPath(path) {
  const hit = DOC_SLOT_ORDER.find((slot) => DOC_SLOTS[slot].path === path);
  return hit;
}
function docRefForSlot(slot, exists) {
  const definition = DOC_SLOTS[slot];
  return { layer: definition.layer, path: definition.path, slot, title: definition.title.zh, exists };
}
function titleFromContent(path, content) {
  const heading = /^#\s+(.+)$/m.exec(content);
  if (heading?.[1]) return heading[1].trim().slice(0, 80);
  const file = path.split("/").pop() ?? path;
  return file.replace(/\.md$/i, "");
}
var SKELETON_DIRS = [
  "world",
  ARCS_DIR,
  CAST_DIR,
  "plot",
  "plot/beats",
  "state"
];
function tierOfContent(content) {
  const match = /^tier:\s*["']?([SABC])["']?\s*(?:#.*)?$/im.exec(content);
  return match?.[1] === void 0 ? void 0 : match[1].toUpperCase();
}
function nextDocPath(layer, taken) {
  const builtin = layer in DOC_LAYER_DIR ? DOC_LAYER_DIR[layer] : void 0;
  const folder = layer === "world" ? ARCS_DIR : builtin ?? layer;
  const prefix = layer === "world" ? "arc" : layer === "cast" ? "char" : "note";
  const pattern = new RegExp(`^${folder}/${prefix}-(\\d+)\\.md$`, "i");
  let highest = 0;
  for (const path of taken) {
    const match = pattern.exec(path);
    if (match?.[1] !== void 0) highest = Math.max(highest, Number(match[1]));
  }
  const width = layer === "cast" ? 4 : 2;
  return `${folder}/${prefix}-${String(highest + 1).padStart(width, "0")}.md`;
}

// src/core/templates.ts
var SKELETON_TITLE_TOKEN = "{title}";
var TITLE_TOKEN = SKELETON_TITLE_TOKEN;
var FIRST_CHAPTER_TITLE = {
  zh: "\u7B2C\u4E00\u7AE0",
  en: "Chapter 1"
};
var DOCS = {
  "README.md": {
    zh: `# {title} \xB7 \u5DE5\u7A0B\u5BFC\u822A

> \u8FD9\u672C\u4E66\u7684\u76EE\u5F55\u5C31\u662F\u5DE5\u4F5C\u53F0\uFF1A\u4E94\u5C42\u5404\u7BA1\u4E00\u7C7B\u4E1C\u897F\u3002\u65B0\u5EFA\u4E66\u65F6\u7531\u63D2\u4EF6\u751F\u6210\uFF0C\u4E4B\u540E\u7531\u4F5C\u8005\u4E0E\u5199\u4F5C Agent \u4E00\u8D77\u7EF4\u62A4\u3002
> \u8BFB\u54EA\u4E2A\u3001\u5199\u54EA\u4E2A\u3001\u6BCF\u7AE0\u8981\u6539\u54EA\u4E9B\uFF0C\u90FD\u5728\u8FD9\u9875\u3002

## \u4E94\u5C42

| \u8DEF\u5F84 | \u653E\u4EC0\u4E48 | \u9759\u6001\u8FD8\u662F\u6D3B |
| --- | --- | --- |
| world/ | \u4E16\u754C\u89C2\u89C4\u5219\u3001\u6587\u98CE\u7EAA\u5F8B\u3001\u771F\u76F8\u65F6\u95F4\u7EBF\u3001\u7EBF\u7D22\u8D26\u672C\u3001\u5355\u5143 A/B \u9762 | \u9759\u6001\uFF08\u771F\u76F8\u4E0E\u89C4\u8303\uFF09 |
| cast/ | \u4EBA\u7269\u7D22\u5F15\u4E0E\u4E00\u4EBA\u4E00\u5361 | \u534A\u9759\u6001\uFF0C\u6309\u9700\u589E\u8865 |
| plot/ | \u4E09\u5377\u603B\u7EB2\u3001\u591A\u7EBF\u72B6\u6001\u673A\u3001\u6BCF\u7AE0\u7EC6\u7EB2 | \u9AA8\u67B6\uFF0C\u5199\u524D\u5B9A |
| state/ | \u4E8B\u5B9E\u3001\u4EBA\u7269\u72B6\u6001\u3001\u4F0F\u7B14\u3001\u94A9\u5B50\u3001\u6865\u6BB5 | \u6D3B\u6587\u4EF6\uFF0C\u6BCF\u7AE0\u6539 |
| chapters/ | \u6B63\u6587 | \u53EA\u5199\u6B63\u6587 |

world/arcs/ \u662F\u76EE\u5F55\uFF0C\u4E0D\u662F\u79CD\u5B50\u6587\u4EF6\uFF1A\u4E00\u4E2A\u5355\u5143\uFF08\u526F\u672C\u3001\u95E8\u6D3E\u3001\u6848\u4EF6\uFF09\u4E00\u4E2A\u6587\u4EF6\uFF0C\u6B63\u6587\u53EA\u6709\u4E24\u8282\u2014\u2014## A \u9762 \xB7 \u8BFB\u8005\u89C6\u89D2 \u4E0E ## B \u9762 \xB7 \u8BBE\u5B9A\u771F\u76F8\u3002

## \u5199\u4F5C\u65F6\u5148\u8BFB\u8FD9\u51E0\u4EFD

- plot/outline.md\uFF1A\u8FD9\u4E00\u7AE0\u5728\u5168\u4E66\u91CC\u7684\u4F4D\u7F6E\u3002
- state/facts.md \u4E0E state/cast-state.md\uFF1A\u5DF2\u9501\u6B7B\u7684\u4E8B\u5B9E\u3001\u4EBA\u7269\u6B64\u523B\u7684\u5904\u5883\u3002
- world/rules.md\uFF1A\u4E0D\u80FD\u8FDD\u53CD\u7684\u89C4\u5219\u3002
- world/style.md\uFF1A\u8FD9\u672C\u4E66\u600E\u4E48\u5199\u2014\u2014\u7981\u7528\u8BCD\u3001\u89C6\u89D2\u7EAA\u5F8B\u3001\u63CF\u5199\u5C3A\u5EA6\u3002

## \u6BCF\u7AE0\u843D\u5B9A\u8981\u66F4\u65B0\u8FD9\u4E94\u4E2A

- state/facts.md\uFF1A\u65B0\u4E8B\u5B9E\u5E26\u7AE0\u53F7\u951A\u70B9\u3002
- state/cast-state.md\uFF1A\u53EA\u6539\u771F\u7684\u53D8\u4E86\u7684\u884C\u3002
- state/foreshadowing.md\uFF1A\u65B0\u57CB\u4F0F\u7B14\uFF0C\u6216\u6807\u8BB0\u7ED3\u7B97\u3002
- state/hooks.md\uFF1A\u65B0\u94A9\u5B50\uFF0C\u6216\u6807\u8BB0\u63A5\u4F4F\u3002
- state/tropes.md\uFF1A\u8FD9\u4E00\u7AE0\u7528\u4E86\u54EA\u6761\u6865\u6BB5\u3002

chapters/ \u91CC\u662F\u6B63\u6587\uFF1B.motai/ \u662F\u63D2\u4EF6\u79C1\u6709\u7684\u6D3E\u751F\u6570\u636E\uFF08\u5B57\u6570\u3001\u72B6\u6001\u3001\u5C01\u9762\u7F13\u5B58\uFF09\uFF0C\u53EF\u4EE5\u968F\u65F6\u5220\u3002
`,
    en: `# {title} \xB7 project map

> This folder is the workbench: five layers, one job each. The plugin writes the skeleton when the book is created, and the writer and the agent keep it current from then on.
> This page says what to open, what to write, and what to update after each chapter.

## The five layers

| Path | Holds | Static or live |
| --- | --- | --- |
| world/ | World rules, style discipline, true timeline, clue ledger, arc A/B sheets | Static (truth and rules) |
| cast/ | Cast index and one card per character | Mostly static, grows as needed |
| plot/ | Three-volume outline, multi-line state machine, per-chapter beats | Skeleton, settled before writing |
| state/ | Facts, cast state, foreshadowing, hooks, trope log | Live, updated every chapter |
| chapters/ | The prose | Prose only |

world/arcs/ is a directory, not a seeded file: one file per arc (a dungeon, a sect, a case), with exactly two sections \u2014 ## Side A \xB7 reader view and ## Side B \xB7 author truth.

## Read these first

- plot/outline.md: where this chapter sits in the book.
- state/facts.md and state/cast-state.md: what is locked, and where everyone stands right now.
- world/rules.md: the rules the prose cannot break.
- world/style.md: how this book is written \u2014 banned words, viewpoint discipline, description limits.

## Update these five after every chapter

- state/facts.md: new facts carry a chapter anchor.
- state/cast-state.md: rewrite only the rows that changed.
- state/foreshadowing.md: plant a new one, or mark it settled.
- state/hooks.md: open a hook, or mark it paid off.
- state/tropes.md: which trope this chapter used.

chapters/ holds the prose; .motai/ is plugin-private derived data (word counts, statuses, cover caches) and is safe to delete.
`
  },
  "world/rules.md": {
    zh: `# \u4E16\u754C\u89C2\u89C4\u5219

> \u8FD9\u4E00\u5C42\u662F\u771F\u76F8\uFF1A\u8BFB\u8005\u6682\u65F6\u770B\u4E0D\u5230\uFF0C\u4F46\u4F5C\u8005\u4E0E Agent \u5199\u7684\u65F6\u5019\u5FC5\u987B\u9075\u5B88\u3002\u89C4\u5219\u8981\u53D8\uFF0C\u5148\u6539\u8FD9\u91CC\uFF0C\u518D\u6539\u6B63\u6587\u3002
> \u4E09\u5C42\u89C4\u5219\u6309\u987A\u5E8F\u5B9A\uFF1A\u6838\u5FC3\u51B2\u7A81 \u2192 \u7269\u7406\u5C42 \u2192 \u793E\u4F1A\u5C42 \u2192 \u7EA6\u675F\u5C42\u3002\u89C4\u5219\u5BF9\u53CC\u65B9\u4E00\u81F4\uFF0C\u4E0D\u4E3A\u60C5\u8282\u8BA9\u6B65\u3002

## \u4E00\u3001\u6838\u5FC3\u51B2\u7A81

- \uFF08\u8FD9\u672C\u4E66\u771F\u6B63\u5728\u6253\u7684\u662F\u4EC0\u4E48\uFF1A\u4E2A\u4EBA vs \u4F53\u7CFB / \u4EBA\u4E0E\u4EBA / \u4EBA\u4E0E\u81EA\u5DF1\uFF1B\u4E0B\u9762\u7684\u6BCF\u4E00\u6761\u8BBE\u5B9A\u90FD\u4E3A\u5B83\u670D\u52A1\uFF09

## \u4E8C\u3001\u7269\u7406\u5C42\uFF1A\u4E16\u754C\u7684\u57FA\u672C\u6CD5\u5219

- \uFF08\u6709\u6CA1\u6709\u8D85\u81EA\u7136\uFF1B\u80FD\u91CF\u3001\u6280\u672F\u6216\u80FD\u529B\u7684\u6765\u6E90\u3001\u4F7F\u7528\u65B9\u5F0F\u3001\u8FB9\u754C\u5206\u522B\u662F\u4EC0\u4E48\uFF09
- \uFF08\u4EE3\u4EF7\u662F\u4EC0\u4E48\u3001\u7531\u8C01\u627F\u62C5\uFF1B\u5199\u6B7B\u7684\u4E1C\u897F\u4E0D\u80FD\u8FDD\u53CD\uFF09

## \u4E09\u3001\u793E\u4F1A\u5C42\uFF1A\u6743\u529B\u3001\u9636\u5C42\u4E0E\u7981\u5FCC

- \uFF08\u6743\u529B\u600E\u4E48\u5206\uFF1B\u94B1\u600E\u4E48\u6D41\u52A8\uFF1B\u5F8B\u6CD5\u3001\u9636\u5C42\u3001\u65E5\u5E38\u6587\u5316\uFF1B\u4E3B\u8981\u51B2\u7A81\u7531\u54EA\u4E00\u5C42\u627F\u8F7D\uFF09

## \u56DB\u3001\u7EA6\u675F\u5C42\uFF1A\u4EE3\u4EF7\u4E0E\u7EDD\u5BF9\u7981\u533A

- \uFF08\u7EDD\u5BF9\u4E0D\u80FD\u53D1\u751F\u7684\u4E8B\uFF1B\u4EC0\u4E48\u6761\u4EF6\u4E0B\u53EF\u4EE5\u7834\u4F8B\uFF0C\u7834\u4F8B\u8981\u4ED8\u4EC0\u4E48\u4EE3\u4EF7\uFF09
- \uFF08\u529B\u91CF\u4E0A\u9650\u4E0E\u7A00\u7F3A\u8D44\u6E90\uFF1B\u4E3B\u89D2\u4E3A\u4EC0\u4E48\u4E0D\u80FD\u968F\u624B\u7528\u67D0\u4E00\u62DB\uFF09

## \u4E94\u3001\u5355\u5143\u8BBE\u5B9A\u7D22\u5F15

world/arcs/ \u4E00\u4E2A\u5355\u5143\u4E00\u4E2A\u6587\u4EF6\uFF0C\u6B63\u6587\u53EA\u6709\u4E24\u8282\uFF0C\u6807\u9898\u56FA\u5B9A\uFF1A## A \u9762 \xB7 \u8BFB\u8005\u89C6\u89D2 \u4E0E ## B \u9762 \xB7 \u8BBE\u5B9A\u771F\u76F8\u3002
\u672C\u6587\u4EF6\u53EA\u653E\u8DE8\u5355\u5143\u5171\u7528\u7684\u89C4\u5219\uFF0C\u5355\u5143\u5185\u7684\u89C4\u5219\u5199\u8FDB\u5BF9\u5E94\u7684 arc \u6587\u4EF6\u3002
`,
    en: `# World rules

> This is the truth layer: the reader cannot see it yet, and the writer and the agent must obey it. If a rule must change, change it here first, then change the text.
> Settle three layers in order: core conflict \u2192 physics \u2192 society \u2192 constraints. Rules bind both sides and never bend for the plot.

## 1. Core conflict

- (What this book is really fighting: a person against a system / another person / themselves; every rule below serves it)

## 2. Physics: the basic laws of the world

- (Is there the supernatural? Where do energy, technology, or power come from, how are they used, and where are the limits?)
- (What does it cost, and who pays? What is fixed must never be contradicted)

## 3. Society: power, class, and taboo

- (How power is divided; how money moves; law, class, daily culture; which layer carries the main conflict)

## 4. Constraints: cost and absolute limits

- (What must never happen; under what conditions the rule bends, and what breaking it costs)
- (The ceiling of power and the scarce resource; why the protagonist cannot simply use a certain move)

## 5. Arc sheet index

world/arcs/ holds one file per arc with exactly two fixed sections: ## Side A \xB7 reader view and ## Side B \xB7 author truth.
Keep shared rules here; rules that belong to one arc go in that arc's file.
`
  },
  "world/timeline.md": {
    zh: `# \u771F\u76F8\u65F6\u95F4\u7EBF

> \u53EA\u8BB0\u771F\u76F8\u5C42\u7684\u987A\u5E8F\uFF0C\u4E0D\u8BB0\u8BFB\u8005\u4EE5\u4E3A\u7684\u987A\u5E8F\u3002\u524D\u53F2\u4E0E\u73B0\u5728\u5206\u5F00\u5217\uFF1BAgent \u5199\u5230\u67D0\u5E74\u67D0\u4E8B\u65F6\uFF0C\u56DE\u8FD9\u91CC\u5BF9\u4E00\u773C\u3002

## \u4E00\u3001\u7EAA\u5E74\u4E0E\u65F6\u95F4\u57FA\u51C6

- \uFF08\u7EAA\u5E74\u65B9\u5F0F\uFF1B\u5F53\u524D\u5E74\u4EFD\uFF1B\u4E00\u7AE0\u5927\u7EA6\u8DE8\u591A\u4E45\uFF09

## \u4E8C\u3001\u524D\u53F2\uFF08\u771F\u5B9E\u987A\u5E8F\uFF09

- \uFF08\u4E4B\u524D\u53D1\u751F\u8FC7\u4EC0\u4E48\uFF1B\u7275\u6D89\u8C01\uFF1B\u8BFB\u8005\u662F\u5426\u77E5\u9053\uFF09

## \u4E09\u3001\u4E3B\u7EBF\u65F6\u95F4\uFF08\u771F\u5B9E\u987A\u5E8F\uFF09

- [ch-0000] \uFF08\u4E8B\u4EF6\uFF1B\u8C01\u505A\u4E86\u4EC0\u4E48\uFF1B\u9020\u6210\u4EC0\u4E48\u540E\u679C\uFF09

## \u56DB\u3001\u8BFB\u8005\u4EE5\u4E3A\u7684\u987A\u5E8F

- \uFF08\u8BFB\u8005\u76EE\u524D\u76F8\u4FE1\u4EC0\u4E48\uFF1B\u548C\u771F\u76F8\u5DEE\u5728\u54EA\uFF09
`,
    en: `# True timeline

> Records the true order only, not the order the reader believes. Keep the backstory and the present apart, and have the agent check it whenever a date or an old event comes up.

## 1. Calendar and time base

- (How years are counted; the current year; roughly how long one chapter spans)

## 2. Backstory (true order)

- (What happened before the book; who was involved; whether the reader knows)

## 3. Present (true order)

- [ch-0000] (Event; who did what; the consequence)

## 4. What the reader believes

- (What the reader believes so far, and where that diverges from the truth)
`
  },
  "world/clues.md": {
    zh: `# \u7EBF\u7D22\u8D26\u672C

> \u53EA\u8BB0\u4EC0\u4E48\u65F6\u5019\u7ED9\u8FC7\u8BFB\u8005\u4EC0\u4E48\uFF0C\u4E0D\u8BB0\u771F\u76F8\u672C\u8EAB\u3002Agent \u57CB\u4E0B\u65F6\u8BB0\u4E00\u884C\uFF0C\u89E3\u91CA\u6389\u6216\u56DE\u6536\u65F6\u8865\u7ED3\u7B97\u7AE0\u53F7\u3002

## \u4E00\u3001\u4E3B\u7EBF\u7EBF\u7D22

| \u7EBF\u7D22 | \u9996\u6B21\u51FA\u73B0 | \u6307\u5411 | \u72B6\u6001 |
| --- | --- | --- | --- |
| \uFF08\u7EBF\u7D22\uFF09 | ch-0000 | \uFF08\u6307\u5411\u54EA\u4E00\u6BB5\u771F\u76F8\uFF09 | \u672A\u7ED3\u7B97 |

## \u4E8C\u3001\u5355\u5143\u7EBF\u7D22\uFF08\u5404\u81EA\u7ED3\u7B97\uFF09

- \uFF08arc-01\uFF1A\u7EBF\u7D22\uFF1Bch-0000\uFF1B\u672A\u7ED3\u7B97\uFF09

## \u4E09\u3001\u5DF2\u7ED3\u7B97

- \uFF08\u7EBF\u7D22\uFF1Ach-0000 \u57CB\uFF1Bch-0000 \u7ED3\u7B97\uFF1B\u8BFB\u8005\u5E94\u5F97\u51FA\u7684\u7ED3\u8BBA\uFF09
`,
    en: `# Clue ledger

> Records what the reader was given and when, not what it really means. The agent logs a line when planting a clue and adds the paying chapter when it lands.

## 1. Main-line clues

| Clue | First seen | Points to | Status |
| --- | --- | --- | --- |
| (clue) | ch-0000 | (which piece of truth) | open |

## 2. Arc clues (settled per arc)

- (arc-01: clue; ch-0000; open)

## 3. Settled

- (Clue: planted ch-0000; settled ch-0000; what the reader should conclude)
`
  },
  "cast/index.md": {
    zh: `# \u4EBA\u7269\u7D22\u5F15

> \u8FD9\u5F20\u8868\u53EA\u505A\u7D22\u5F15\u4E0E\u5206\u5C42\uFF1B\u6BCF\u4E2A\u4EBA\u7684\u6863\u6848\u5728 cast/<slug>.md\uFF0C\u4E00\u4EBA\u4E00\u5361\u3002\u65B0\u589E\u4EBA\u7269\u7531 Agent \u5148\u767B\u8BB0\u5728\u8FD9\u91CC\uFF0C\u518D\u5EFA\u5361\u3002

## \u4E00\u3001\u5206\u5C42\u7D22\u5F15

| \u5C42\u7EA7 | \u4EBA\u7269 | \u5361\u7247 | \u4F5C\u7528 |
| --- | --- | --- | --- |
| S\uFF08\u5168\u4E66\u652F\u67F1\uFF09 | \uFF08\u59D3\u540D\uFF09 | cast/<slug>.md | \uFF08\u63A8\u52A8\u54EA\u6761\u7EBF\uFF09 |
| A\uFF08\u4E00\u5377\u5185\u4E3B\u8981\uFF09 | \uFF08\u59D3\u540D\uFF09 | cast/<slug>.md | \uFF08\u2026\u2026\uFF09 |
| B\uFF08\u5355\u5143\u5185\u91CD\u8981\uFF09 | \uFF08\u59D3\u540D\uFF09 | cast/<slug>.md | \uFF08\u2026\u2026\uFF09 |
| C\uFF08\u4E00\u6B21\u6027\u3001\u80CC\u666F\uFF09 | \uFF08\u59D3\u540D\uFF09 | cast/<slug>.md | \uFF08\u2026\u2026\uFF09 |

## \u4E8C\u3001\u5361\u7247\u683C\u5F0F

- \u6BCF\u5F20\u5361\u9996\u90E8\u56FA\u5B9A\u4E24\u884C\uFF1Atier: S|A|B|C \u4E0E aliases: []\uFF08\u6CA1\u6709\u522B\u540D\u5C31\u7559\u7A7A\u6570\u7EC4\uFF09\u3002
- \u5361\u7684\u6B63\u6587\u662F\u4E94\u7EF4\uFF1A\u57FA\u672C\u8EAB\u4EFD\u3001\u6838\u5FC3\u6027\u683C\u3001\u7075\u9B42\u573A\u57DF\u3001\u8BED\u8A00\u6307\u7EB9\u3001\u5173\u7CFB\u4E0E\u5F27\u7EBF\u3002
  \u5206\u7EA7\u8981\u6C42\uFF1AS \u7EA7\u4E94\u7EF4\u9F50\u5168\u3001\u7075\u9B42\u573A\u57DF \u22655 \u6761\u94C1\u5F8B\uFF1BA \u7EA7\u4E94\u7EF4\u9F50\u5168\u30013\u20134 \u6761\uFF1BB \u7EA7\u8EAB\u4EFD + \u6838\u5FC3\u6027\u683C + \u8BED\u8A00\u6307\u7EB9\uFF1BC \u7EA7\u4E00\u4E2A\u8BB0\u5FC6\u94A9\u5B50 + \u4E00\u53E5\u8BDD\u3002
- \u7075\u9B42\u573A\u57DF\u662F\u300C\u5728 X \u60C5\u51B5\u4E0B\u4ED6\u4E00\u5B9A\u4F1A Y\u300D\u300C\u4EFB\u4F55\u60C5\u51B5\u4E0B\u4ED6\u90FD\u4E0D\u4F1A Z\u300D\uFF1B\u4E00\u65E6\u5199\u4E0B\uFF0C\u5168\u4E66\u4E0D\u5F97\u7834\u574F\uFF0C\u5267\u60C5\u8981\u7834\u574F\u5C31\u6539\u5267\u60C5\u6216\u6539\u8FD9\u4E00\u9875\uFF0C\u4E0D\u5141\u8BB8\u300C\u5C31\u8FD9\u4E00\u6B21\u300D\u3002
- \u7F3A tier \u7684\u5361\u5F52\u201C\u672A\u5206\u5C42\u201D\uFF0C\u4E0D\u53C2\u4E0E\u7D22\u5F15\u6392\u5E8F\u3002
- \u6B63\u6587\u91CC\u51FA\u73B0\u522B\u540D\u65F6\u6309\u540C\u4E00\u4EBA\u5904\u7406\uFF0C\u522B\u540D\u7EDF\u4E00\u5199\u8FDB aliases\u3002
`,
    en: `# Cast index

> An index and a ranking, nothing more. Each character has one card in cast/<slug>.md; the agent registers a character here first, then writes the card.

## 1. Tier index

| Tier | Character | Card | Role |
| --- | --- | --- | --- |
| S (book-wide pillar) | (name) | cast/<slug>.md | (which line they drive) |
| A (major in one volume) | (name) | cast/<slug>.md | (\u2026) |
| B (important in one arc) | (name) | cast/<slug>.md | (\u2026) |
| C (one-scene, background) | (name) | cast/<slug>.md | (\u2026) |

## 2. Card format

- The first two lines of a card are fixed: tier: S|A|B|C and aliases: [] (an empty array when there are none).
- The body has five dimensions: basic identity, core personality, soul field, speech fingerprint, relations and arc.
  Requirements by tier: S has all five and at least five soul-field laws; A has all five and three or four laws; B keeps identity + core personality + speech fingerprint; C gets one memory hook and one sentence.
- The soul field reads "in situation X they always do Y" or "they never do Z"; once written, no chapter may break it. If the plot demands it, change the plot or this page \u2014 never "just this once".
- A card without tier counts as unranked and is not sorted into this index.
- An alias in the prose refers to the same person; record every alias in aliases.
`
  },
  "plot/state-machine.md": {
    zh: `# \u60C5\u8282\u7EBF\u72B6\u6001\u673A

> \u6BCF\u6761\u7EBF\u5404\u8DD1\u4E00\u4E2A\u4E94\u9636\u6BB5\u5FAA\u73AF\uFF1A\u84C4\u52BF \u2192 \u89E6\u53D1 \u2192 \u5347\u7EA7 \u2192 \u9AD8\u6F6E \u2192 \u6536\u675F\u3002Agent \u6BCF\u7AE0\u52A8\u7B14\u524D\u770B\u5404\u7EBF\u5728\u7B2C\u51E0\u6BB5\u3001
> \u4E0B\u4E00\u6B65\u505A\u4EC0\u4E48\uFF1B\u4E00\u7AE0\u53EF\u4EE5\u63A8\u8FDB\u4E24\u4E09\u6761\u7EBF\uFF0C\u4F46\u4E0D\u8981\u8BA9\u6240\u6709\u7EBF\u540C\u65F6\u9AD8\u6F6E\u3002

## \u4E00\u3001\u4E94\u4E2A\u9636\u6BB5

1. \u84C4\u52BF\uFF1A\uFF08\u628A\u8C01\u548C\u8C01\u538B\u5230\u4EC0\u4E48\u7A0B\u5EA6\uFF1B\u8BFB\u8005\u8BE5\u611F\u89C9\u5230\u4EC0\u4E48\uFF09
2. \u89E6\u53D1\uFF1A\uFF08\u4EC0\u4E48\u4E8B\u4EF6\u6253\u7834\u5E73\u8861\uFF1B\u8C01\u5148\u52A8\u624B\uFF09
3. \u5347\u7EA7\uFF1A\uFF08\u4EE3\u4EF7\u600E\u4E48\u52A0\u7801\uFF1B\u65E7\u529E\u6CD5\u4E3A\u4EC0\u4E48\u4E0D\u7BA1\u7528\uFF09
4. \u9AD8\u6F6E\uFF1A\uFF08\u6B63\u9762\u5BF9\u649E\uFF1B\u53CC\u65B9\u5404\u5931\u53BB\u4EC0\u4E48\uFF09
5. \u6536\u675F\uFF1A\uFF08\u7559\u4E0B\u4EC0\u4E48\u65B0\u5E38\u6001\uFF1B\u54EA\u6761\u7EBF\u63A5\u51FA\u53BB\uFF09

## \u4E8C\u3001\u5404\u7EBF\u73B0\u72B6

| \u7EBF | \u5F53\u524D\u9636\u6BB5 | \u4E0B\u4E00\u6B65 | \u6536\u675F\u6761\u4EF6 |
| --- | --- | --- | --- |
| \u4E3B\u7EBF | \u84C4\u52BF | \uFF08ch-0000 \u524D\u540E\u505A\u4EC0\u4E48\uFF09 | \uFF08\u4EC0\u4E48\u7B97\u7ED3\u675F\uFF09 |
| \u611F\u60C5\u7EBF | \uFF08\u2026\u2026\uFF09 | \uFF08\u2026\u2026\uFF09 | \uFF08\u2026\u2026\uFF09 |
| \u60AC\u5FF5\u7EBF | \uFF08\u2026\u2026\uFF09 | \uFF08\u2026\u2026\uFF09 | \uFF08\u2026\u2026\uFF09 |
| \uFF08\u5176\u4ED6\u7EBF\uFF09 | \uFF08\u2026\u2026\uFF09 | \uFF08\u2026\u2026\uFF09 | \uFF08\u2026\u2026\uFF09 |

## \u4E09\u3001\u6362\u9636\u6BB5\u7EAA\u5F8B

- \u4E00\u6761\u7EBF\u6362\u9636\u6BB5\uFF0C\u5199\u4E00\u884C\uFF1A\u7EBF\u540D\uFF1Ach-0000 \u4ECE\uFF08\u65E7\u9636\u6BB5\uFF09\u5230\uFF08\u65B0\u9636\u6BB5\uFF09\uFF0C\u56E0\u4E3A\uFF08\u2026\u2026\uFF09\u3002
- \u9636\u6BB5\u6CA1\u6362\u5C31\u522B\u52A8\u8FD9\u91CC\uFF1B\u7EC6\u8282\u5199\u8FDB\u7EC6\u7EB2\uFF0C\u4E0D\u5199\u8FDB\u72B6\u6001\u673A\u3002
`,
    en: `# Plot state machine

> Each line runs its own five-stage cycle: setup \u2192 trigger \u2192 escalation \u2192 climax \u2192 resolution.
> Before writing a chapter, the agent checks which stage each line is in and what it owes next; one chapter can push two or three lines, but never let them all climax together.

## 1. The five stages

1. Setup: (who is pressed against whom; what the reader should feel)
2. Trigger: (the event that breaks the balance; who moves first)
3. Escalation: (how the cost is raised; why the old method stops working)
4. Climax: (direct collision; what each side loses either way)
5. Resolution: (what new normal is left; which line is handed off)

## 2. Line status

| Line | Current stage | Next move | Closes when |
| --- | --- | --- | --- |
| Main line | setup | (what happens around ch-0000) | (what counts as the end) |
| Romance line | (\u2026) | (\u2026) | (\u2026) |
| Mystery line | (\u2026) | (\u2026) | (\u2026) |
| (Other line) | (\u2026) | (\u2026) | (\u2026) |

## 3. Stage-change discipline

- When a line changes stage, write one line: line: ch-0000 from (old) to (new), because (\u2026).
- If the stage did not change, leave this file alone; the detail belongs in the beats.
`
  },
  "plot/outline.md": {
    zh: `# \u603B\u7EB2

> \u5168\u4E66\u7C97\u9AA8\u67B6\uFF1A\u5F00\u5377\u524D\u7531\u4F5C\u8005\u4E0E Agent \u4E00\u8D77\u5B9A\uFF0C\u4E09\u5377\u5404\u5199\u76EE\u6807\u4E0E\u8F6C\u6298\uFF1B\u4E00\u7AE0\u7684\u62CD\u5B50\u5199\u8FDB\u7EC6\u7EB2\u3002

## \u3007\u3001\u5B9A\u4F4D

- \u573A\u666F\uFF1A\u77ED\u7BC7 / \u4E2D\u7BC7 / \u957F\u7BC7\u7F51\u6587 / \u540C\u4EBA
- \u7BC7\u5E45\uFF1A\u77ED\uFF083k\u201330k\uFF09/ \u4E2D\uFF0830k\u2013100k\uFF09/ \u957F\uFF08100k+\uFF09
- \u7C7B\u578B\uFF1A
- \u89C6\u89D2\uFF1A\u7B2C\u4E00\u4EBA\u79F0 / \u7B2C\u4E09\u4EBA\u79F0\u9650\u77E5 / \u7B2C\u4E09\u4EBA\u79F0\u5168\u77E5 / \u591A\u89C6\u89D2
- \u6E29\u5EA6\uFF1A1 \u5E73\u7A33 / 2 \u8F7B\u63A8 / 3 \u7D27\u7EF7 / 4 \u9AD8\u6F6E / 5 \u5931\u63A7
- \u540C\u4EBA\uFF1A\uFF08\u4EC5\u540C\u4EBA\uFF09\u539F\u8457 / \u89D2\u8272 / \u65F6\u95F4\u7EBF\u951A\u70B9 / \u540C\u4EBA\u7C7B\u578B / CP \u5C42\u7EA7

> \u8FD9\u516D\u884C\u5148\u5B9A\uFF0C\u518D\u5199\u4E0B\u9762\u7684\u5927\u7EB2\uFF1B\u7C7B\u578B\u51B3\u5B9A\u6587\u98CE\u53D6\u5411\uFF0C\u6E29\u5EA6\u51B3\u5B9A\u53E5\u5B50\u957F\u77ED\u4E0E\u8282\u62CD\u914D\u6BD4\u3002

## \u4E00\u3001\u4E00\u53E5\u8BDD\u6545\u4E8B

- \uFF08\u4E3B\u89D2\u8981\u4EC0\u4E48\uFF1B\u8C01\u6216\u4EC0\u4E48\u62E6\u7740\uFF1B\u8F93\u4E86\u4F1A\u600E\u6837\uFF09

## \u4E8C\u3001\u4E09\u5377\u603B\u7EB2

| \u5377 | \u5377\u540D | \u76EE\u6807 | \u4E3B\u8981\u4E8B\u4EF6 | \u7ED3\u5C3E\u72B6\u6001 |
| --- | --- | --- | --- | --- |
| \u5377\u4E00 | \uFF08\u5377\u540D\uFF09 | \uFF08\u8FD9\u4E00\u5377\u8981\u62FF\u5230\u4EC0\u4E48\uFF09 | \uFF08\u4E09\u5230\u4E94\u4EF6\uFF0C\u6309\u987A\u5E8F\uFF09 | \uFF08\u4EBA\u7269\u3001\u5173\u7CFB\u3001\u4FE1\u606F\u5404\u53D8\u6210\u4EC0\u4E48\u6837\uFF09 |
| \u5377\u4E8C | \uFF08\u5377\u540D\uFF09 | \uFF08\u2026\u2026\uFF09 | \uFF08\u2026\u2026\uFF09 | \uFF08\u2026\u2026\uFF09 |
| \u5377\u4E09 | \uFF08\u5377\u540D\uFF09 | \uFF08\u2026\u2026\uFF09 | \uFF08\u2026\u2026\uFF09 | \uFF08\u2026\u2026\uFF09 |

## \u4E09\u3001\u7AE0\u8282\u7EC6\u7EB2\u7D22\u5F15

\u6BCF\u7AE0\u7EC6\u7EB2\u5728 plot/beats/<\u5377>/<\u7AE0\u6587\u4EF6\u540D>.md\uFF0C\u4E0E chapters/<\u5377>/<\u7AE0\u6587\u4EF6\u540D>.md \u540C\u540D\u540C\u5C42\u955C\u50CF\uFF1B
\u5377\u7EA7\u603B\u62CD\u5B50\u5199\u5728 plot/beats/<\u5377>/_index.md\u3002
`,
    en: `# Master outline

> The book's coarse skeleton: the writer and the agent settle it before the first chapter, one goal and turn per volume. Chapter beats do not go in this file.

## 0. Positioning

- Scene: short story / novella / serial / fanfic
- Length: short (3k\u201330k) / medium (30k\u2013100k) / long (100k+)
- Genre:
- Point of view: first / third limited / omniscient / multiple
- Temperature: 1 steady / 2 light / 3 tense / 4 climax / 5 unhinged
- Fanfic: (fanfic only) source work / characters / timeline anchor / kind / CP tier

> Settle these six lines before the outline below; the genre decides the style knobs, and the temperature decides sentence length and beat ratio.

## 1. One-sentence story

- (What the protagonist wants; who or what blocks it; what losing costs)

## 2. The three volumes

| Volume | Name | Goal | Main events | End state |
| --- | --- | --- | --- | --- |
| One | (name) | (what this volume must win) | (three to five, in order) | (what changes for characters, relationships, knowledge) |
| Two | (name) | (\u2026) | (\u2026) | (\u2026) |
| Three | (name) | (\u2026) | (\u2026) | (\u2026) |

## 3. Chapter beats index

Per-chapter beats live in plot/beats/<volume>/<chapter file>.md, mirrored by name and depth from chapters/<volume>/<chapter file>.md;
the volume-level plan lives in plot/beats/<volume>/_index.md.
`
  },
  "state/facts.md": {
    zh: `# \u5DF2\u786E\u7ACB\u4E8B\u5B9E

> \u53EA\u8FFD\u52A0\u3002Agent \u6BCF\u7AE0\u843D\u5B9A\u628A\u65B0\u4E8B\u5B9E\u5199\u4E0A\u4E00\u884C\uFF0C\u5E26\u7AE0\u53F7\u951A\u70B9\uFF1B\u5199\u4E0B\u7684\u5C31\u9501\u6B7B\uFF0C\u6539\u53E3\u8981\u7559\u75D5\u3002

## \u4E00\u3001\u4E8B\u5B9E\u6E05\u5355

- [ch-0007] \uFF08\u5DF2\u7ECF\u53D1\u751F\u3001\u4E0D\u80FD\u7FFB\u4F9B\u7684\u4E8B\u5B9E\uFF1A\u8C01\u5728\u54EA\u3001\u505A\u4E86\u4EC0\u4E48\u3001\u9020\u6210\u4EC0\u4E48\u540E\u679C\uFF09
- [ch-0000] \uFF08\u2026\u2026\uFF09

## \u4E8C\u3001\u6539\u53E3\u89C4\u5219

- \u8981\u6539\u4E00\u6761\u5DF2\u9501\u6B7B\u7684\u4E8B\u5B9E\uFF0C\u5728\u539F\u884C\u672B\u5C3E\u8FFD\u52A0\uFF1A\u6539\u4E8E ch-00xx\uFF1A\uFF08\u6539\u6210\u4EC0\u4E48\uFF1B\u4E3A\u4EC0\u4E48\uFF09\u3002
- \u6B63\u6587\u4E0E\u524D\u6587\u51B2\u7A81\u65F6\u5148\u8BB0\u5728\u8FD9\u91CC\uFF0C\u518D\u56DE\u53BB\u6539\u6B63\u6587\uFF0C\u4E0D\u8981\u4E24\u5934\u90FD\u5BF9\u3002
- \u540C\u4E00\u4EF6\u4E8B\u53EA\u7559\u4E00\u884C\uFF0C\u540E\u6765\u7684\u8865\u5145\u5E76\u8FDB\u539F\u884C\uFF0C\u4E0D\u53E6\u8D77\u4E00\u6761\u3002
`,
    en: `# Established facts

> Append only. After each chapter the agent adds new facts with a chapter anchor; once written they are locked, and a change leaves a trace instead of quietly rewriting history.

## 1. Facts

- [ch-0007] (Something that happened and cannot be retracted: who, where, what, and the consequence)
- [ch-0000] (\u2026)

## 2. Changing a locked fact

- To change a locked fact, append to the same line: changed at ch-00xx: (what it becomes, and why).
- When the prose contradicts an earlier fact, record it here first, then go back and fix the prose.
- One fact per line: fold later detail into the original line instead of adding a second entry.
`
  },
  "state/cast-state.md": {
    zh: `# \u4EBA\u7269\u72B6\u6001

> \u6D3B\u72B6\u6001\uFF1A\u6BCF\u4E2A\u4EBA\u6B64\u523B\u5728\u54EA\u3001\u77E5\u9053\u4EC0\u4E48\u3001\u60F3\u8981\u4EC0\u4E48\u3001\u548C\u8C01\u662F\u4EC0\u4E48\u5173\u7CFB\u3002Agent \u6BCF\u7AE0\u843D\u5B9A\u53EA\u770B\u8FD9\u4E00\u5F20\u8868\uFF0C
> \u53EA\u91CD\u5199\u771F\u7684\u53D8\u4E86\u7684\u884C\u3002

## \u4E00\u3001\u72B6\u6001\u8868

| \u4EBA\u7269 | \u4F4D\u7F6E | \u5DF2\u77E5\u4E0E\u672A\u77E5 | \u5F53\u524D\u76EE\u6807 | \u5BF9\u4E3B\u89D2\u7684\u5173\u7CFB | \u951A\u70B9 |
| --- | --- | --- | --- | --- | --- |
| \uFF08\u59D3\u540D\uFF09 | \uFF08\u5730\u70B9\uFF09 | \uFF08\u77E5\u9053\u4EC0\u4E48\uFF1B\u88AB\u7792\u7740\u4EC0\u4E48\uFF09 | \uFF08\u8FD9\u4E00\u9636\u6BB5\u8981\u4EC0\u4E48\uFF09 | \uFF08\u6001\u5EA6\uFF09 | ch-0000 |

## \u4E8C\u3001\u8BA4\u77E5\u53D8\u5316

- \uFF08\u8C01\u5728 ch-0000 \u77E5\u9053\u4E86\u4EC0\u4E48\uFF1B\u901A\u8FC7\u4EC0\u4E48\u77E5\u9053\u7684\uFF09

## \u4E09\u3001\u66F4\u65B0\u7EAA\u5F8B

- \u53EA\u6539\u6709\u53D8\u5316\u7684\u884C\uFF1B\u6CA1\u53D8\u5316\u7684\u884C\u4E00\u4E2A\u5B57\u90FD\u522B\u52A8\uFF0C\u4E0D\u8981\u6574\u8868\u91CD\u6392\u3002
- \u6B7B\u4EA1\u3001\u79BB\u573A\u3001\u8EAB\u4EFD\u66B4\u9732\u8FD9\u7C7B\u786C\u53D8\u5316\uFF0C\u540C\u65F6\u56DE\u586B state/facts.md\u3002
- \u8868\u91CC\u53EA\u5199\u5F53\u524D\u72B6\u6001\uFF0C\u4E0D\u5199\u5C65\u5386\uFF1B\u5C65\u5386\u5728 cast/ \u7684\u5361\u7247\u91CC\u3002
`,
    en: `# Cast state

> The live state: where each person is, what they know, what they want, and how they stand with whom. After each chapter the agent touches only the rows that actually changed.

## 1. State table

| Character | Location | Knows / does not know | Current goal | Attitude to the lead | Anchor |
| --- | --- | --- | --- | --- | --- |
| (name) | (place) | (knows; is kept from) | (what they want now) | (stance) | ch-0000 |

## 2. Changes in knowledge

- (Who learned what at ch-0000, and how they learned it)

## 3. Update discipline

- Rewrite only rows that changed; leave unchanged rows exactly as they are and never re-sort the table.
- Death, departure, or a revealed identity is a hard change: also record it in state/facts.md.
- The table holds the present only; history belongs in the cast card.
`
  },
  "state/foreshadowing.md": {
    zh: `# \u4F0F\u7B14\u6E05\u5355

> Agent \u6BCF\u7AE0\u843D\u5B9A\u53EA\u8FFD\u52A0\uFF1A\u57CB\u7684\u65F6\u5019\u5199\u6E05\u8BFB\u8005\u4F1A\u600E\u4E48\u731C\uFF0C\u7528\u6389\u6216\u89E3\u91CA\u6389\u65F6\u5728\u90A3\u4E00\u884C\u6807\u7ED3\u7B97\u7AE0\u53F7\u3002

## \u4E00\u3001\u672A\u7ED3\u7B97

- \uFF08\u4F0F\u7B14\uFF1Bch-0000\uFF1B\u8BFB\u8005\u73B0\u5728\u4F1A\u600E\u4E48\u731C\uFF09
- \uFF08\u2026\u2026\uFF09

## \u4E8C\u3001\u5DF2\u7ED3\u7B97

- \uFF08\u4F0F\u7B14\uFF1Bch-0000 \u57CB\uFF09\u5DF2\u7ED3\u7B97\uFF08ch-0000\uFF09\uFF1A\uFF08\u771F\u76F8\uFF1B\u8BFB\u8005\u8BE5\u4ECE\u54EA\u7AE0\u5F00\u59CB\u660E\u767D\uFF09

## \u4E09\u3001\u7EAA\u5F8B

- \u65B0\u4F0F\u7B14\u8FFD\u52A0\u5728\u672A\u7ED3\u7B97\u672B\u5C3E\uFF0C\u6309\u57CB\u4E0B\u7684\u7AE0\u53F7\u987A\u5E8F\u3002
- \u7ED3\u7B97\u65F6\u628A\u8FD9\u4E00\u884C\u632A\u5230\u5DF2\u7ED3\u7B97\uFF0C\u5E76\u5728\u884C\u5185\u6807\uFF1A\u5DF2\u7ED3\u7B97\uFF08ch-00xx\uFF09\u3002
- \u57CB\u4E86\u4E8C\u5341\u7AE0\u8FD8\u6CA1\u7ED3\u7B97\u7684\uFF0C\u8981\u4E48\u7ED3\u7B97\uFF0C\u8981\u4E48\u5220\u6389\u3002
`,
    en: `# Foreshadowing

> The agent appends only. When planting, write down what the reader will suspect; when it pays off or is explained, mark the line settled.

## 1. Open

- (Foreshadowing; ch-0000; what the reader suspects now)
- (\u2026)

## 2. Settled

- (Foreshadowing; planted ch-0000) settled (ch-0000): (the truth; the chapter where the reader should see it)

## 3. Discipline

- Append new items to the end of Open, in planting order.
- When one settles, move that line to Settled and mark it inline: settled (ch-00xx).
- Anything still open after twenty chapters either settles or gets cut.
`
  },
  "state/hooks.md": {
    zh: `# \u94A9\u5B50\u6E05\u5355

> \u7AE0\u672B\u94A9\u5B50\u7684\u8D26\uFF1A\u8FD9\u4E00\u7AE0\u9760\u4EC0\u4E48\u8BA9\u8BFB\u8005\u7FFB\u9875\uFF0C\u4E0B\u4E00\u7AE0\u7528\u4EC0\u4E48\u63A5\u4F4F\u3002Agent \u53EA\u8FFD\u52A0\uFF0C\u63A5\u4F4F\u540E\u6807\u7ED3\u7B97\u3002

## \u4E00\u3001\u672A\u56DE\u6536

- \uFF08\u94A9\u5B50\uFF1Bch-0000\uFF1B\u7C7B\u578B\uFF1A\u5371\u673A / \u7591\u95EE / \u53CD\u8F6C / \u671F\u5F85\uFF09
- \uFF08\u2026\u2026\uFF09

## \u4E8C\u3001\u5DF2\u56DE\u6536

- \uFF08\u94A9\u5B50\uFF1Bch-0000 \u629B\uFF09\u5DF2\u7ED3\u7B97\uFF08ch-0000\uFF09\uFF1A\uFF08\u4E0B\u4E00\u7AE0\u600E\u4E48\u63A5\u4F4F\u7684\uFF09

## \u4E09\u3001\u7EAA\u5F8B

- \u6BCF\u7AE0\u7ED3\u5C3E\u81F3\u5C11\u4E00\u4E2A\u94A9\u5B50\uFF0C\u5199\u6E05\u7C7B\u578B\uFF0C\u4E0D\u8981\u53EA\u5199\u201C\u7559\u60AC\u5FF5\u201D\u3002
- \u65B0\u94A9\u5B50\u8FFD\u52A0\u5728\u672B\u5C3E\uFF1B\u63A5\u4F4F\u540E\u5728\u884C\u5185\u6807\uFF1A\u5DF2\u7ED3\u7B97\uFF08ch-00xx\uFF09\u3002
- \u8FDE\u7EED\u4E09\u7AE0\u540C\u4E00\u4E2A\u94A9\u5B50\u6CA1\u63A5\u4F4F\uFF0C\u8FD9\u7AE0\u5C31\u63A5\u6389\uFF0C\u6216\u8005\u6362\u6210\u65B0\u7684\u3002
`,
    en: `# Hooks

> The ledger of chapter-end hooks: what makes the reader turn the page, and what pays it off next chapter. The agent appends only; mark a hook settled once it lands.

## 1. Open

- (Hook; ch-0000; kind: danger / question / reversal / promise)
- (\u2026)

## 2. Paid off

- (Hook; opened ch-0000) settled (ch-0000): (how the next chapter caught it)

## 3. Discipline

- At least one hook per chapter end, with its kind named; "a cliffhanger" alone is not a note.
- Append new hooks at the end; when one is caught, mark it inline: settled (ch-00xx).
- A hook still open after three chapters lands now or is replaced.
`
  },
  "state/tropes.md": {
    zh: `# \u6865\u6BB5\u8BB0\u5F55

> Agent \u6BCF\u7AE0\u843D\u5B9A\u8BB0\u4E00\u884C\uFF1A\u8FD9\u4E00\u7AE0\u7528\u4E86\u54EA\u4E9B\u6865\u6BB5\uFF0C\u907F\u514D\u8FDE\u7740\u51E0\u7AE0\u91CD\u590D\u540C\u4E00\u5957\u89E3\u6CD5\u3002\u53EA\u767B\u8BB0\uFF0C\u4E0D\u8BC4\u4EF7\u597D\u574F\u3002

## \u4E00\u3001\u8BB0\u5F55

| \u7AE0 | \u6865\u6BB5 | \u600E\u4E48\u7528\u7684 | \u4E0B\u6B21\u600E\u4E48\u53D8 |
| --- | --- | --- | --- |
| ch-0000 | \uFF08\u6865\u6BB5\u540D\uFF09 | \uFF08\u600E\u4E48\u7528\u7684\uFF09 | \uFF08\u6362\u89C6\u89D2\u3001\u6362\u4EE3\u4EF7\u6216\u6362\u7ED3\u679C\uFF09 |

## \u4E8C\u3001\u7EAA\u5F8B

- \u6BCF\u7AE0\u843D\u5B9A\u8865\u4E00\u884C\uFF1B\u4E00\u7AE0\u6700\u591A\u4E09\u6761\uFF0C\u53EA\u8BB0\u771F\u6B63\u8D77\u4F5C\u7528\u7684\u3002
- \u5341\u7AE0\u5185\u4E0D\u8981\u539F\u6837\u590D\u7528\u540C\u4E00\u4E2A\u6865\u6BB5\uFF1B\u8981\u590D\u7528\u5C31\u6362\u89C6\u89D2\u3001\u6362\u4EE3\u4EF7\u3001\u6362\u7ED3\u679C\u3002
- \u6865\u6BB5\u540D\u7528\u5E38\u89C1\u8BF4\u6CD5\uFF08\u8BEF\u4F1A\u3001\u626E\u732A\u5403\u864E\u3001\u5BC6\u5BA4\u5BF9\u5CD9\uFF09\uFF0C\u65B9\u4FBF\u68C0\u7D22\u3002
`,
    en: `# Trope log

> After each chapter the agent logs which tropes were used, so the same trick does not repeat. Log them; do not grade them.

## 1. Log

| Chapter | Trope | How it was used | How to vary it next time |
| --- | --- | --- | --- |
| ch-0000 | (trope) | (how it worked) | (change the view, the cost, or the outcome) |

## 2. Discipline

- Add one row after each chapter; three at most, and only those that actually did work.
- Do not reuse a trope as-is within ten chapters; if you must, change the viewpoint, the cost, or the outcome.
- Use the common name (mistaken identity, hidden strength, locked-room standoff) so it is easy to search.
`
  },
  "world/style.md": {
    zh: `# \u6587\u98CE\u7EAA\u5F8B

> \u8FD9\u91CC\u7531\u4F5C\u8005\u5B9A\uFF0CAgent \u4E0D\u81EA\u884C\u6539\uFF1A\u5199\u6B63\u6587\u524D\u5BF9\u4E00\u904D\uFF0C\u6539\u7A3F\u4E5F\u6309\u8FD9\u4EFD\u6765\uFF1B\u5B9A\u4E86\u5C31\u7167\u7740\u5199\u3002

## \u5199\u6B63\u6587\u524D\u8FC7\u4E00\u904D

- [ ] \u53D9\u8FF0\u4EBA\u79F0\u4E0E\u65F6\u6001\uFF1A\uFF08\u7B2C\u4E00\u4EBA\u79F0 / \u7B2C\u4E09\u4EBA\u79F0\u9650\u77E5 / \u5168\u77E5\uFF1B\u8FC7\u53BB\u65F6\u8FD8\u662F\u73B0\u5728\u65F6\uFF09
- [ ] \u53E5\u5B50\u8282\u594F\uFF1A\uFF08\u5E38\u89C4 15\u201330 \u5B57\uFF1B\u7D27\u5F20\u6BB5\u843D\u7528\u77ED\u53E5\uFF0C\u4E00\u53E5\u4E00\u4E2A\u52A8\u4F5C\uFF09
- [ ] \u6E29\u5EA6\u6863\u4E0E\u8282\u62CD\u914D\u6BD4\uFF1A\uFF081 \u5E73\u7A33 40/30/20/10 \xB7 2 \u8F7B\u63A8 20/20/40/20 \xB7 3 \u7D27\u7EF7 15/25/35/25 \xB7 4 \u9AD8\u6F6E 5/40/15/40 \xB7 5 \u5931\u63A7 0\u201310/50/10/30\uFF09
- [ ] \u6982\u8FF0\u4E0E\u5B8C\u6574\u620F\u5267\u5316\u7684\u6BD4\u4F8B\uFF1A\uFF08\u7EA6 3:1\uFF1B\u540C\u65F6\u95F4\u540C\u5730\u70B9\u4E0D\u5207\u573A\u666F\uFF0C\u7528\u73AF\u5883\u63A8\u79FB\u6216\u52A8\u4F5C\u627F\u63A5\u7F1D\u5408\uFF09
- [ ] \u7C7B\u578B\u53D6\u5411\uFF1A\uFF08\u559C\u5267\u9760\u52A8\u4F5C\u52A0\u7801 / \u6050\u6016\u9760\u4E0D\u53EF\u89C1\u4E4B\u7269 / \u4ED9\u4FA0\u62AC\u8BED\u8A00\u4E0E\u5BBF\u547D / \u60AC\u7591\u7ED9\u516C\u5E73\u7EBF\u7D22 / \u8A00\u60C5\u6F14\u800C\u4E0D\u8BF4 / \u79D1\u5E7B\u89C4\u5219\u81EA\u6D3D / \u73B0\u5B9E\u514B\u5236\u7559\u767D\uFF09
- [ ] \u7981\u7528\u8BCD\u4E0E\u7981\u7528\u8154\uFF08AI \u8154\uFF09\uFF1A\uFF08\u4F5C\u8005\u5217\u51FA\uFF1B\u6392\u6BD4\u4E09\u6BB5\u3001\u201C\u4E0D\u662F\u2026\u2026\u800C\u662F\u2026\u2026\u201D\u8FDE\u7528\u3001\u7ED3\u5C3E\u5347\u534E\u90FD\u7B97\uFF09
- [ ] \u89C6\u89D2\u7EAA\u5F8B\uFF1A\uFF08\u6BCF\u7AE0\u53EA\u8DDF\u4E00\u4E2A\u4EBA\uFF1B\u4E0D\u5199\u4ED6\u770B\u4E0D\u5230\u3001\u542C\u4E0D\u5230\u3001\u60F3\u4E0D\u5230\u7684\u4E1C\u897F\uFF09
- [ ] \u8840\u8165\u4E0E\u6050\u6016\u7684\u63CF\u5199\u5C3A\u5EA6\uFF1A\uFF08\u5199\u5230\u54EA\u505C\uFF1B\u7528\u672A\u77E5\u3001\u4EE3\u4EF7\u3001\u65F6\u95F4\u538B\u529B\u66FF\u4EE3\u76F4\u5199\uFF09
- [ ] \u6BCF\u7AE0\u5B57\u6570\u76EE\u6807\uFF1A\uFF08\u5E38\u89C4\u7EA6 3000 \u5B57\uFF1B\u9AD8\u6F6E\u7AE0\u7EA6 4000 \u5B57\uFF1B\u4F4E\u4E8E 2000 \u5B57\u5408\u5E76\u6216\u8865\u5199\uFF09

## \u6539\u7A3F\u65F6

- \u53EA\u6539\u88AB\u6307\u51FA\u7684\u95EE\u9898\uFF0C\u4E0D\u987A\u624B\u91CD\u5199\u6574\u7AE0\uFF1B\u6539\u5B8C\u5BF9\u7167\u4E0A\u9762\u6E05\u5355\u518D\u8BFB\u4E00\u904D\u3002
- \u4F5C\u8005\u5B9A\u4E0B\u7684\u89C4\u5219\u4E0D\u81EA\u884C\u653E\u5BBD\uFF1B\u8981\u7834\u4F8B\u5148\u95EE\uFF0C\u7834\u4F8B\u5C31\u5199\u8FDB\u8FD9\u4E00\u9875\u3002
`,
    en: `# Style discipline

> The writer sets these rules and the agent does not change them: check them before writing and when revising.

## Before writing

- [ ] Person and tense: (first person / third limited / omniscient; past or present)
- [ ] Sentence rhythm: (normal 12\u201325 words; tense passages run short, one action per sentence)
- [ ] Temperature and beat ratio: (1 steady 40/30/20/10 \xB7 2 light 20/20/40/20 \xB7 3 tense 15/25/35/25 \xB7 4 climax 5/40/15/40 \xB7 5 unhinged 0\u201310/50/10/30)
- [ ] Summary to full dramatization: (about 3:1; never cut a scene inside one time and place \u2014 stitch with a moving environment or a carried action)
- [ ] Genre orientation: (comedy escalates through action / horror stays unseen / xianxia lifts language and fate / mystery gives fair clues / romance shows rather than says / sci-fi keeps its rules consistent / realism stays restrained and leaves gaps)
- [ ] Banned words and AI voice: (the writer lists them; three-part lists, chains of "not X but Y", a closing that explains the theme)
- [ ] Point of view: (one viewpoint character per chapter; never write what they cannot see, hear, or think)
- [ ] Violence and horror: (where the camera stops; the unknown and the cost carry the dread)
- [ ] Chapter length: (about 2,000 words; 3,000 for a climax chapter; below 1,500 merge or extend)

## When revising

- Fix only what was pointed out; do not rewrite the whole chapter on the way past, and reread this list afterwards.
- Do not quietly loosen a rule the writer set; ask first, and write the exception into this page.
`
  },
  "chapters/_template.md": {
    zh: `# \u7AE0\u8282\u9AA8\u67B6

> \u8FD9\u662F\u7AE0\u8282\u9AA8\u67B6\uFF0C\u4E0D\u662F\u6B63\u6587\uFF1A\u65B0\u5EFA\u6216\u5F00\u5199\u4E00\u7AE0\u65F6\u590D\u5236\u5B83\uFF0C\u628A\u9996\u884C\u6362\u6210\u6587\u4EF6\u540D\u91CC\u7684\u7AE0\u540D\uFF08\u5982 # \u7B2C\u4E00\u7AE0\uFF09\uFF0C\u518D\u6309\u4E0B\u9762\u51E0\u8282\u5199\u3002
> \u7AE0\u8282\u4E0D\u7559 YAML \u5934\uFF0C\u6807\u9898\u4E0E\u5E8F\u53F7\u53EA\u4ECE\u6587\u4EF6\u540D\u6765\u3002

## \u5F00\u573A\u94A9\u5B50

\uFF08\u7B2C\u4E00\u6BB5\u5C31\u7ED9\u51FA\u201C\u73B0\u5728\u8981\u53D1\u751F\u4EC0\u4E48\u201D\uFF0C\u7528\u52A8\u4F5C\u6216\u4E00\u53E5\u6709\u5206\u91CF\u7684\u8BDD\uFF0C\u4E0D\u7528\u80CC\u666F\u4ECB\u7ECD\u3002\uFF09

## \u63A8\u8FDB

\uFF08\u8FD9\u4E00\u7AE0\u53D8\u7684\u662F\u4EC0\u4E48\uFF1A\u8C01\u60F3\u8981\u4EC0\u4E48\u3001\u77E5\u9053\u4E86\u4EC0\u4E48\u3001\u88AB\u63A8\u5230\u54EA\u4E00\u6B65\u3002\u5199\u6E05\u8C01\u5148\u52A8\u624B\u3002\uFF09

## \u8F6C\u6298

\uFF08\u628A\u4E3B\u89D2\u7684\u65E7\u529E\u6CD5\u5835\u6B7B\uFF0C\u8BA9\u4EE3\u4EF7\u843D\u5230\u5177\u4F53\u7684\u4EBA\u6216\u4E8B\u4E0A\uFF0C\u4E0D\u9760\u5DE7\u5408\u89E3\u5F00\u3002\uFF09

## \u7AE0\u672B\u94A9\u5B50

\uFF08\u7ED3\u5C3E\u7ED9\u4E00\u4E2A\u8BFB\u8005\u60F3\u77E5\u9053\u7B54\u6848\u7684\u95EE\u9898\uFF0C\u6216\u4E00\u6761\u521A\u7838\u4E0B\u6765\u7684\u574F\u6D88\u606F\u3002\uFF09
`,
    en: `# Chapter skeleton

> This is a chapter skeleton, not prose: copy it when starting a chapter, replace the first line with the file name's title (e.g. # Chapter 1), then write the sections below.
> No YAML header; the title and number come from the file name alone.

## Opening hook

(State what is happening now in the first paragraph, through action or one loaded line \u2014 no background dump.)

## Movement

(What changes this chapter: what someone wants, learns, or is forced into. Make clear who moves first.)

## Turn

(Close the old way out for the protagonist and let the cost land on a person or a thing, not on coincidence.)

## Closing hook

(End on a question the reader wants answered, or on bad news that has just landed.)
`
  }
};
var BUILTIN_SKELETON_PATHS = Object.keys(DOCS);
function firstChapterTitle(locale) {
  return FIRST_CHAPTER_TITLE[locale];
}
function bookSkeleton(locale, title) {
  return Object.entries(DOCS).map(([path, content]) => ({
    path,
    content: content[locale].replaceAll(TITLE_TOKEN, () => title)
  }));
}
var NEW_DOCS = {
  world: {
    zh: `# \u65B0\u5355\u5143

> \u4E00\u4E2A\u5355\u5143\uFF08\u526F\u672C / \u95E8\u6D3E / \u6848\u4EF6\uFF09\u4E00\u4EFD\u3002\u5199\u4E4B\u524D\u5148\u60F3\u6E05\u695A\uFF1A\u8BFB\u8005\u770B\u5230\u7684\u662F\u4EC0\u4E48\uFF0C\u771F\u76F8\u662F\u4EC0\u4E48\u3002

## A \u9762 \xB7 \u8BFB\u8005\u89C6\u89D2

- \uFF08\u8BFB\u8005\u6B64\u523B\u80FD\u770B\u5230\u3001\u80FD\u63A8\u65AD\u51FA\u7684\u4E8B\uFF09

## B \u9762 \xB7 \u8BBE\u5B9A\u771F\u76F8

- \uFF08\u8BBE\u8BA1\u8005\u77E5\u9053\u7684\u771F\u76F8\uFF1B\u5199\u5230\u54EA\u4E00\u6B65\u63ED\u793A\u3001\u7531\u8C01\u63ED\u793A\uFF09
`,
    en: `# New arc

> One sheet per arc (a dungeon, a sect, a case). Decide two things before writing: what the reader sees, and what is true.

## Side A \xB7 reader view

- (what the reader can see or infer right now)

## Side B \xB7 author truth

- (what the author knows; when and by whom it gets revealed)
`
  },
  cast: {
    zh: `---
tier: B
aliases: []
---

# \u65B0\u4EBA\u7269

> \u4E00\u4EBA\u4E00\u5361\u3002tier \u5199 S/A/B/C\uFF08\u7F3A\u7701\u7B97\u672A\u5206\u5C42\uFF09\uFF0C\u522B\u540D\u5199\u8FDB aliases\u3002

## \u4E00\u3001\u57FA\u672C\u8EAB\u4EFD

- \u59D3\u540D / \u5E74\u9F84 / \u6027\u522B\uFF1A
- \u8BB0\u5FC6\u951A\u70B9\uFF081\u20132 \u4E2A\u5177\u4F53\u753B\u9762\uFF0C\u4E0D\u662F\u6570\u503C\u6E05\u5355\uFF09\uFF1A
- \u804C\u4E1A / \u5E74\u4EE3 / \u80CC\u666F\uFF1A

## \u4E8C\u3001\u6838\u5FC3\u6027\u683C

- \u6838\u5FC3\u9A71\u52A8\uFF08\u652F\u6491\u4ED6\u6D3B\u4E0B\u53BB\u7684\u4E1C\u897F\uFF09\uFF1A
- \u4EF7\u503C\u951A\uFF08\u4ED6\u7EDD\u4E0D\u505A\u4EC0\u4E48\uFF09\uFF1A
- \u6050\u60E7\u4E0E\u6267\u5FF5\uFF1A
- \u51B2\u7A81\u4E0B\u7684\u7B2C\u4E00\u53CD\u5E94\uFF08\u5BF9\u6297 / \u56DE\u907F / \u89C2\u5BDF / \u9003\u79BB\uFF09\uFF1A

## \u4E09\u3001\u7075\u9B42\u573A\u57DF

- \uFF08\u5728 X \u60C5\u51B5\u4E0B\u4ED6\u4E00\u5B9A\u4F1A Y\uFF1B\u4EFB\u4F55\u60C5\u51B5\u4E0B\u4ED6\u90FD\u4E0D\u4F1A Z\uFF09
- \uFF083\u20135 \u6761\u4E0D\u53EF\u8FDD\u80CC\u7684\u94C1\u5F8B\uFF1BS \u7EA7 \u22655 \u6761\uFF0CA \u7EA7 3\u20134 \u6761\u3002\u5199\u4E0B\u5C31\u4E0D\u5F97\u7834\u574F\uFF0C\u5267\u60C5\u8981\u7834\u574F\u5C31\u6539\u5267\u60C5\u6216\u6539\u8FD9\u91CC\uFF09

## \u56DB\u3001\u8BED\u8A00\u6307\u7EB9

- \u53E5\u5F62\uFF08\u77ED\u53E5 / \u53CD\u95EE / \u81EA\u6211\u5426\u5B9A / \u7231\u7528\u6BD4\u55BB\uFF09\uFF1A
- \u53E3\u5934\u7985\uFF081\u20133 \u4E2A\u9AD8\u9891\u6807\u8BB0\uFF09\uFF1A
- \u7981\u5FCC\u8BCD\uFF08\u8FD9\u4E2A\u89D2\u8272\u6C38\u8FDC\u4E0D\u4F1A\u8BF4\u7684\u8BCD\uFF09\uFF1A
- \u751F\u6C14\u7684\u8868\u73B0\u65B9\u5F0F\uFF08\u51B7\u7B11 / \u5F00\u9A82 / \u6C89\u9ED8\uFF09\uFF1A

## \u4E94\u3001\u5173\u7CFB\u4E0E\u5F27\u7EBF

- \u5173\u7CFB\u56FE\u4E0E\u65B9\u5411\uFF1A
- \u9996\u6B21\u51FA\u573A\uFF1A
- \u6210\u957F\u76EE\u6807\uFF08\u4ECE\u4EC0\u4E48\u72B6\u6001\u5230\u4EC0\u4E48\u72B6\u6001\uFF1B\u6210\u957F\u4E0D\u5FC5\u7B49\u4E8E\u53D8\u5F3A\uFF09\uFF1A
`,
    en: `---
tier: B
aliases: []
---

# New character

> One card per character. tier is S/A/B/C (missing means unranked); aliases go in aliases.

## 1. Basic identity

- Name / age / gender:
- Memory anchors (one or two concrete images, not a stat sheet):
- Occupation / era / background:

## 2. Core personality

- Core drive (what keeps them going):
- Value anchor (what they would never do):
- Fears and obsessions:
- First reaction under pressure (fight / avoid / observe / flee):

## 3. Soul field

- (In situation X they always do Y; they never do Z)
- (Three to five unbreakable laws; S needs at least five, A needs three or four. Once written, no chapter may break them \u2014 change the plot or change this page)

## 4. Speech fingerprint

- Sentence shape (short / rhetorical / self-correcting / fond of metaphor):
- Verbal tics (one to three recurring marks):
- Forbidden words (what this character would never say):
- How anger shows (a cold laugh / swearing / silence):

## 5. Relations and arc

- Relationship map and direction:
- First appearance:
- Growth target (from one state to another; growth does not have to mean getting stronger):
`
  },
  plot: {
    zh: `# \u65B0\u60C5\u8282\u6587\u6863

> \u60C5\u8282\u5C42\u7684\u9644\u52A0\u6587\u6863\uFF1A\u5206\u5377\u5927\u7EB2\u3001\u67D0\u6761\u7EBF\u7684\u8D70\u5411\u3001\u65F6\u95F4\u8868\u90FD\u653E\u8FD9\u91CC\u3002

## \u7528\u9014

- \uFF08\u8FD9\u4EFD\u6587\u6863\u7BA1\u4EC0\u4E48\uFF09
`,
    en: `# New plot document

> Extra plot-layer document: a volume outline, one line's trajectory, a schedule.

## Purpose

- (what this document governs)
`
  },
  state: {
    zh: `# \u65B0\u72B6\u6001\u6587\u6863

> \u72B6\u6001\u5C42\u662F\u6D3B\u6587\u4EF6\uFF1A\u6BCF\u7AE0\u843D\u5B9A\u540E\u6838\u5BF9\u4E00\u904D\u3002\u4E0D\u786E\u5B9A\u7684\u6807 TODO\uFF0C\u4E0D\u8981\u7F16\u3002

- \uFF08\u5F85\u8865\uFF09
`,
    en: `# New state document

> The state layer is live: check it after every chapter. Mark TODO instead of inventing.

- (to fill in)
`
  }
};
var CUSTOM_DOC = {
  zh: `# \u65B0\u6587\u6863

> \u8FD9\u4E00\u5C42\u662F\u4F60\u81EA\u5DF1\u7684\u5206\u7C7B\uFF1B\u6587\u4EF6\u540D\u4FDD\u6301 ASCII\uFF0C\u6807\u9898\u5199\u5728\u7B2C\u4E00\u884C\u3002

## \u7528\u9014

- \uFF08\u8FD9\u4EFD\u6587\u6863\u7BA1\u4EC0\u4E48\uFF09
`,
  en: `# New document

> This layer is your own category. Keep the file name ASCII and put the title on the first line.

## Purpose

- (what this document governs)
`
};
function newDocSkeleton(layer, locale) {
  const docs = NEW_DOCS[layer];
  return docs ? docs[locale] : CUSTOM_DOC[locale];
}
function seedDocContent(path, locale, title) {
  const entry = DOCS[path];
  return entry === void 0 ? void 0 : entry[locale].replaceAll(TITLE_TOKEN, () => title);
}

// src/core/skeleton.ts
var SKELETON_MAX_BYTES = 256 * 1024;
var SKELETON_CONTRACT_PATHS = [
  "README.md",
  "world/rules.md",
  "cast/index.md",
  "plot/outline.md",
  "state/facts.md",
  "state/cast-state.md",
  "state/foreshadowing.md",
  "state/hooks.md",
  "state/tropes.md",
  CHAPTER_TEMPLATE_FILE
];
var SKELETON_OPTIONAL_PATHS = [
  "world/timeline.md",
  "world/clues.md",
  "plot/state-machine.md",
  "world/style.md"
];
function skeletonTier(path) {
  if (SKELETON_CONTRACT_PATHS.includes(path)) return "contract";
  if (SKELETON_OPTIONAL_PATHS.includes(path)) return "optional";
  return "custom";
}
function assertSkeletonPath(path, layerIds) {
  if (path === CHAPTER_TEMPLATE_FILE || path === README_FILE) return path;
  if (isLayerDeclarationPath(path)) {
    const id = path.split("/")[0] ?? "";
    if (!layerIds.includes(id)) throw invalid(`no such layer: ${id}`);
    return path;
  }
  return assertLayerDocPath(path, layerIds);
}
function skeletonLayerOf(path, layerIds) {
  const clean = assertSkeletonPath(path, layerIds);
  if (clean === README_FILE) return "readme";
  if (clean === CHAPTER_TEMPLATE_FILE) return "chapters";
  return clean.split("/")[0];
}
function sortSkeletonPaths(paths) {
  const rank = (path) => {
    if (path === "README.md") return -1;
    if (path === CHAPTER_TEMPLATE_FILE) return DOC_LAYERS.length + 1;
    const layer = path.split("/")[0];
    const index = DOC_LAYERS.indexOf(layer);
    return index === -1 ? DOC_LAYERS.length : index;
  };
  return [...paths].sort((left, right) => rank(left) - rank(right) || left.localeCompare(right));
}
function structureOnly(content, fallbackTitle) {
  const headings = content.split("\n").map((line) => line.trimEnd()).filter((line) => /^#{1,6}[ \t]+\S/.test(line));
  const kept = headings.length > 0 ? headings : [`# ${fallbackTitle}`];
  return `${kept.join("\n\n")}
`;
}
function tokenizeSkeletonTitle(path, content, title) {
  if (path !== "README.md") return content;
  const needle = title.trim();
  return needle.length === 0 ? content : content.replaceAll(needle, "{title}");
}
function fillSkeletonTitle(content, title) {
  return content.includes("{title}") ? content.replaceAll("{title}", title) : content;
}
function extractableFromBook(path, layerIds) {
  const clean = assertSkeletonPath(path, layerIds);
  if (clean === CHAPTER_TEMPLATE_FILE) return true;
  if (clean.startsWith("world/arcs/")) return false;
  if (clean.startsWith("plot/beats/")) return false;
  if (clean.startsWith("cast/")) return clean === "cast/index.md";
  return true;
}
function nextSkeletonPath(layer, taken) {
  const pattern = new RegExp(`^${layer}/note-(\\d+)\\.md$`, "i");
  let highest = 0;
  for (const path of taken) {
    const match = pattern.exec(path);
    if (match?.[1] !== void 0) highest = Math.max(highest, Number(match[1]));
  }
  return `${layer}/note-${String(highest + 1).padStart(2, "0")}.md`;
}
function extractSkeletonDoc(input) {
  const path = assertSkeletonPath(input.path, input.layerIds);
  if (!extractableFromBook(path, input.layerIds)) return null;
  const body = input.mode === "structure" ? structureOnly(input.content, input.fallbackTitle) : tokenizeSkeletonTitle(path, input.content, input.bookTitle);
  return { path, content: body };
}

// src/core/guide.ts
var GUIDE_MAX_CHARS = 16e3;
var TEXT_MAX = 300;
var NEVER_MAX = 800;
var GENRE_MAX = 40;
var VOLUME_MAX = 300;
var SCENES = ["short", "novella", "serial", "fanfic"];
var LENGTHS = ["short", "medium", "long"];
var POVS = ["first", "third-limited", "third-omniscient", "multi"];
var STRUCTURES = ["three-act", "four-beat", "webnovel"];
var FANFIC_KINDS = [
  "extend",
  "sequel",
  "if",
  "au",
  "cp",
  "crossover",
  "oc"
];
var FANFIC_CP = ["canon", "semi-canon", "fandom", "original"];
var SKIP_STEPS = ["position", "story", "world", "outline"];
function record(value, label) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw invalid(`guide: ${label} must be an object`);
  }
  return value;
}
function text3(value, label, max) {
  if (value === void 0 || value === null) return "";
  if (typeof value !== "string") throw invalid(`guide: ${label} must be a string`);
  return value.replace(/\r\n?/g, "\n").trim().slice(0, max);
}
function oneOf(value, allowed, label) {
  if (typeof value !== "string" || !allowed.includes(value)) {
    throw invalid(`guide: unknown ${label}`);
  }
  return value;
}
function section(value, label) {
  if (value === void 0 || value === null) return {};
  return record(value, label);
}
function normalizeGuide(input) {
  const raw = record(input, "guide");
  if (raw.version !== 1) throw invalid("guide: version must be 1");
  const skippedValue = raw.skipped;
  if (skippedValue !== void 0 && skippedValue !== null && !Array.isArray(skippedValue)) {
    throw invalid("guide: skipped must be an array");
  }
  const skipped = [];
  for (const item of skippedValue ?? []) {
    if (typeof item !== "string" || !SKIP_STEPS.includes(item)) {
      throw invalid("guide: unknown skipped step");
    }
    if (!skipped.includes(item)) skipped.push(item);
  }
  const scene = oneOf(raw.scene, SCENES, "scene");
  const genre = text3(raw.genre, "genre", GENRE_MAX);
  if (genre.length === 0 && !skipped.includes("position")) {
    throw invalid("guide: genre is required");
  }
  const temperature = raw.temperature;
  if (typeof temperature !== "number" || !Number.isInteger(temperature) || temperature < 1 || temperature > 5) {
    throw invalid("guide: temperature must be 1\u20135");
  }
  const story = section(raw.story, "story");
  const protagonist = section(raw.protagonist, "protagonist");
  const world = section(raw.world, "world");
  const outline = section(raw.outline, "outline");
  const volumesValue = outline.volumes;
  if (volumesValue !== void 0 && volumesValue !== null && !Array.isArray(volumesValue)) {
    throw invalid("guide: outline.volumes must be an array");
  }
  const volumesRaw = Array.isArray(volumesValue) ? volumesValue : [];
  const volumes = volumesRaw.slice(0, 3).map((item) => {
    if (typeof item !== "string") throw invalid("guide: outline.volumes must hold strings");
    return item.trim().slice(0, VOLUME_MAX);
  });
  while (volumes.length < 3) volumes.push("");
  let fanfic;
  if (scene === "fanfic") {
    const value = skipped.includes("position") ? section(raw.fanfic, "fanfic") : record(raw.fanfic, "fanfic");
    const source = text3(value.source, "fanfic.source", TEXT_MAX);
    if (source.length === 0 && !skipped.includes("position")) {
      throw invalid("guide: a fanfic brief needs the source work");
    }
    fanfic = {
      source,
      characters: text3(value.characters, "fanfic.characters", TEXT_MAX),
      anchor: text3(value.anchor, "fanfic.anchor", TEXT_MAX),
      kind: value.kind === void 0 || value.kind === null ? "extend" : oneOf(value.kind, FANFIC_KINDS, "fanfic kind"),
      cp: value.cp === void 0 || value.cp === null ? "canon" : oneOf(value.cp, FANFIC_CP, "fanfic cp")
    };
  }
  const guide = {
    version: 1,
    scene,
    length: oneOf(raw.length, LENGTHS, "length"),
    genre,
    pov: oneOf(raw.pov, POVS, "pov"),
    temperature,
    skipped,
    ...fanfic === void 0 ? {} : { fanfic },
    story: {
      want: text3(story.want, "story.want", TEXT_MAX),
      obstacle: text3(story.obstacle, "story.obstacle", TEXT_MAX),
      stake: text3(story.stake, "story.stake", TEXT_MAX),
      conflict: text3(story.conflict, "story.conflict", TEXT_MAX),
      firstHook: text3(story.firstHook, "story.firstHook", TEXT_MAX)
    },
    protagonist: {
      name: text3(protagonist.name, "protagonist.name", TEXT_MAX),
      identity: text3(protagonist.identity, "protagonist.identity", TEXT_MAX),
      drive: text3(protagonist.drive, "protagonist.drive", TEXT_MAX),
      never: text3(protagonist.never, "protagonist.never", NEVER_MAX),
      speech: text3(protagonist.speech, "protagonist.speech", TEXT_MAX)
    },
    world: {
      physics: text3(world.physics, "world.physics", TEXT_MAX),
      cost: text3(world.cost, "world.cost", TEXT_MAX),
      society: text3(world.society, "world.society", TEXT_MAX),
      taboo: text3(world.taboo, "world.taboo", TEXT_MAX)
    },
    outline: {
      structure: oneOf(outline.structure, STRUCTURES, "outline structure"),
      volumes,
      endState: text3(outline.endState, "outline.endState", TEXT_MAX)
    }
  };
  if (JSON.stringify(guide).length > GUIDE_MAX_CHARS) {
    throw invalid("guide: too large");
  }
  return guide;
}

// src/core/lore.ts
var LEVELS = ["name", "brief", "full"];
var DEFAULT_LORE_LEVEL = "brief";
function isLoreLevel(value) {
  return typeof value === "string" && LEVELS.includes(value);
}
function splitAliases(raw) {
  return raw.split(/[,，]/).map((part) => part.trim()).filter((part) => part.length > 0);
}
function parseLoreDocument(raw, fallbackTitle) {
  const normalized = raw.replace(/\r\n/g, "\n");
  if (!normalized.startsWith("---\n")) {
    return { title: fallbackTitle, aliases: [], level: DEFAULT_LORE_LEVEL, body: normalized };
  }
  const end = normalized.indexOf("\n---", 4);
  if (end === -1) {
    return { title: fallbackTitle, aliases: [], level: DEFAULT_LORE_LEVEL, body: normalized };
  }
  const header = normalized.slice(4, end);
  const body = normalized.slice(end + 4).replace(/^\n/, "");
  let title = fallbackTitle;
  let aliases = [];
  let level = DEFAULT_LORE_LEVEL;
  for (const line of header.split("\n")) {
    const separator = line.indexOf(":");
    if (separator === -1) continue;
    const key = line.slice(0, separator).trim().toLowerCase();
    const value = line.slice(separator + 1).trim();
    if (key === "title" && value.length > 0) title = value;
    else if (key === "aliases") aliases = splitAliases(value.replace(/^\[|\]$/g, ""));
    else if (key === "level" && isLoreLevel(value)) level = value;
  }
  return { title, aliases, level, body };
}
function serializeLoreDocument(document) {
  const lines = ["---", `title: ${document.title.replace(/\n/g, " ").trim()}`];
  if (document.aliases.length > 0) lines.push(`aliases: ${document.aliases.join(", ")}`);
  lines.push(`level: ${document.level}`, "---", "");
  return `${lines.join("\n")}${document.body.replace(/^\n+/, "")}`;
}
function summarizeLoreBody(body, maxChars = 90) {
  const plain = body.replace(/^#{1,6}\s+/gm, "").replace(/[*_`>]/g, "").replace(/\s+/g, " ").trim();
  return plain.length > maxChars ? `${plain.slice(0, maxChars)}\u2026` : plain;
}

// src/core/lore-import.ts
var NAME_KEYS = ["name", "title", "\u540D\u79F0", "\u540D\u5B57", "\u6807\u9898", "\u89D2\u8272", "\u89D2\u8272\u540D"];
var GROUP_KEYS = ["group", "category", "type", "\u5206\u7EC4", "\u5206\u7C7B", "\u7C7B\u578B"];
var ALIAS_KEYS = ["aliases", "alias", "\u522B\u540D", "\u522B\u79F0"];
var LEVEL_KEYS = ["level", "detail", "\u7EA7\u522B", "\u663E\u793A\u7EA7\u522B"];
var BODY_KEYS = ["body", "content", "description", "summary", "\u7B80\u4ECB", "\u63CF\u8FF0", "\u6B63\u6587", "\u5185\u5BB9", "\u8BBE\u5B9A"];
var LIST_KEYS = ["entries", "items", "lore", "characters", "list", "\u89D2\u8272\u5361", "\u8D44\u6599"];
function pick(record2, keys) {
  const normalized = /* @__PURE__ */ new Map();
  for (const [key, value] of Object.entries(record2)) {
    normalized.set(key.trim().toLowerCase(), value);
  }
  for (const key of keys) {
    const value = normalized.get(key);
    if (value !== void 0 && value !== null && value !== "") return value;
  }
  return void 0;
}
function textOf(value) {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return "";
}
function levelOf(value) {
  const raw = textOf(value).trim().toLowerCase();
  if (raw === "name" || raw === "\u540D\u5B57" || raw === "\u4EC5\u540D\u5B57") return "name";
  if (raw === "brief" || raw === "\u7B80\u4ECB" || raw === "\u7B80\u8FF0") return "brief";
  if (raw === "full" || raw === "\u8BE6\u7EC6" || raw === "\u5B8C\u6574") return "full";
  return void 0;
}
function rowOf(record2, index, errors) {
  const name = textOf(pick(record2, NAME_KEYS)).trim();
  if (name.length === 0) {
    errors.push(`\u7B2C ${index + 1} \u6761\u7F3A\u5C11\u540D\u79F0\uFF0C\u5DF2\u8DF3\u8FC7`);
    return null;
  }
  const aliasRaw = pick(record2, ALIAS_KEYS);
  const aliases = Array.isArray(aliasRaw) ? aliasRaw.map((item) => textOf(item).trim()).filter((item) => item.length > 0) : splitAliases(textOf(aliasRaw));
  const body = textOf(pick(record2, BODY_KEYS)).replace(/\r\n/g, "\n").trim();
  const group = textOf(pick(record2, GROUP_KEYS)).trim();
  return {
    name: name.slice(0, 60),
    ...group.length > 0 ? { group: group.slice(0, 40) } : {},
    title: name,
    aliases,
    ...levelOf(pick(record2, LEVEL_KEYS)) ? { level: levelOf(pick(record2, LEVEL_KEYS)) } : {},
    body
  };
}
function parseCsv(text4) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  const source = text4.replace(/^\uFEFF/, "");
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (quoted) {
      if (char === '"') {
        if (source[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') {
      quoted = true;
      continue;
    }
    if (char === ",") {
      row.push(field);
      field = "";
      continue;
    }
    if (char === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      continue;
    }
    if (char !== "\r") field += char;
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((cells) => cells.some((cell) => cell.trim().length > 0));
}
function detectDelimiter(text4) {
  const firstLine = text4.replace(/^\uFEFF/, "").split("\n")[0] ?? "";
  const counts = [
    [",", (firstLine.match(/,/g) ?? []).length],
    ["	", (firstLine.match(/\t/g) ?? []).length],
    [";", (firstLine.match(/;/g) ?? []).length]
  ];
  counts.sort((a, b) => b[1] - a[1]);
  return counts[0][1] > 0 ? counts[0][0] : ",";
}
function parseCsvRows(text4) {
  const errors = [];
  const delimiter = detectDelimiter(text4);
  const table = parseCsv(delimiter === "," ? text4 : text4.replaceAll(delimiter, ","));
  if (table.length === 0) return { rows: [], errors: ["\u6587\u4EF6\u662F\u7A7A\u7684"] };
  const header = table[0].map((cell) => cell.trim());
  const rows = [];
  for (let index = 1; index < table.length; index += 1) {
    const cells = table[index];
    const record2 = {};
    header.forEach((key, column) => {
      if (key.length > 0) record2[key] = cells[column] ?? "";
    });
    const row = rowOf(record2, index, errors);
    if (row) rows.push(row);
  }
  return { rows, errors };
}
function parseJsonRows(text4) {
  const errors = [];
  let parsed;
  try {
    parsed = JSON.parse(text4.replace(/^\uFEFF/, ""));
  } catch (cause) {
    return { rows: [], errors: [`JSON \u89E3\u6790\u5931\u8D25\uFF1A${cause instanceof Error ? cause.message : "\u672A\u77E5\u9519\u8BEF"}`] };
  }
  let list2 = parsed;
  if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
    const container = parsed;
    for (const key of LIST_KEYS) {
      const value = container[key];
      if (Array.isArray(value)) {
        list2 = value;
        break;
      }
    }
    if (list2 === parsed && !LIST_KEYS.some((key) => Array.isArray(container[key]))) list2 = [parsed];
  }
  if (!Array.isArray(list2)) {
    return { rows: [], errors: ["JSON \u91CC\u65E2\u4E0D\u662F\u6570\u7EC4\uFF0C\u4E5F\u6CA1\u6709 entries/items \u5217\u8868"] };
  }
  const rows = [];
  list2.forEach((item, index) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      errors.push(`\u7B2C ${index + 1} \u6761\u4E0D\u662F\u5BF9\u8C61\uFF0C\u5DF2\u8DF3\u8FC7`);
      return;
    }
    const row = rowOf(item, index, errors);
    if (row) rows.push(row);
  });
  return { rows, errors };
}
function parseLoreImport(text4, format = "auto") {
  const trimmed2 = text4.replace(/^\uFEFF/, "").trim();
  if (trimmed2.length === 0) return { format: "csv", rows: [], errors: ["\u5185\u5BB9\u662F\u7A7A\u7684"] };
  const kind = format === "json" || format === "auto" && /^[[{]/.test(trimmed2) ? "json" : "csv";
  const parsed = kind === "json" ? parseJsonRows(trimmed2) : parseCsvRows(trimmed2);
  return { format: kind, rows: parsed.rows, errors: parsed.errors };
}

// src/core/service.ts
function localDay(date) {
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}
function lastSevenDays() {
  const today = /* @__PURE__ */ new Date();
  const days = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - offset);
    days.push(localDay(date));
  }
  return days;
}
var STATE_DOC_FILES = {
  outline: "outline.md",
  progress: "progress.md",
  characterStates: "character-states.md",
  style: "style.md"
};
var CONTEXT_DOC_ALIASES = {
  outline: "plot.outline",
  progress: "state.facts",
  characterStates: "state.cast",
  style: "world.style"
};
var BEATS_MAX_BYTES = 32 * 1024;
var LORE_MAX_BYTES = 128 * 1024;
var STATE_DOC_MAX_BYTES = 256 * 1024;
var SHELF_MODULE_IDS = [
  "today",
  "streak",
  "triage",
  "hero",
  "activity",
  "recent",
  "week",
  "status",
  "progress"
];
function normalizeShelfModules(raw) {
  const input = raw && typeof raw === "object" ? raw : {};
  const out = {};
  for (const id of SHELF_MODULE_IDS) {
    out[id] = typeof input[id] === "boolean" ? input[id] : true;
  }
  return out;
}
var GOAL_MAX = 1e6;
var DEFAULT_SETTINGS = {
  autosaveMs: 800,
  contextBudgetBytes: 32 * 1024,
  defaultExportFormat: "md",
  snapshotPerTurn: true,
  defaultModel: null,
  // We do not put a word target on a writer who never asked for one.
  dailyGoal: 0,
  weeklyGoal: 0,
  shelfModules: normalizeShelfModules(void 0)
};
var AUTOSAVE_RANGE = [200, 5e3];
var BUDGET_RANGE = [4 * 1024, 64 * 1024];
var MODEL_ID_MAX_CHARS = 120;
function normalizeModelSelection(raw) {
  if (!raw || typeof raw !== "object") return null;
  const input = raw;
  const provider = typeof input.provider === "string" ? input.provider.trim() : "";
  const model = typeof input.model === "string" ? input.model.trim() : "";
  if (provider.length === 0 || model.length === 0) return null;
  if (provider.length > MODEL_ID_MAX_CHARS || model.length > MODEL_ID_MAX_CHARS) return null;
  const effort = typeof input.reasoningEffort === "string" ? input.reasoningEffort.trim() : "";
  return {
    provider,
    model,
    ...effort.length > 0 ? { reasoningEffort: effort.slice(0, MODEL_ID_MAX_CHARS) } : {}
  };
}
function sameModelSelection(a, b) {
  if (a === null || b === null) return a === b;
  return a.provider === b.provider && a.model === b.model && (a.reasoningEffort ?? "") === (b.reasoningEffort ?? "");
}
function clampInt(value, min, max, fallback) {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, Math.round(parsed)));
}
function normalizeSettings(raw) {
  const input = raw && typeof raw === "object" ? raw : {};
  return {
    autosaveMs: clampInt(input.autosaveMs, AUTOSAVE_RANGE[0], AUTOSAVE_RANGE[1], DEFAULT_SETTINGS.autosaveMs),
    contextBudgetBytes: clampInt(
      input.contextBudgetBytes,
      BUDGET_RANGE[0],
      BUDGET_RANGE[1],
      DEFAULT_SETTINGS.contextBudgetBytes
    ),
    defaultExportFormat: input.defaultExportFormat === "txt" ? "txt" : "md",
    snapshotPerTurn: typeof input.snapshotPerTurn === "boolean" ? input.snapshotPerTurn : DEFAULT_SETTINGS.snapshotPerTurn,
    defaultModel: normalizeModelSelection(input.defaultModel),
    dailyGoal: clampInt(input.dailyGoal, 0, GOAL_MAX, DEFAULT_SETTINGS.dailyGoal),
    weeklyGoal: clampInt(input.weeklyGoal, 0, GOAL_MAX, DEFAULT_SETTINGS.weeklyGoal),
    shelfModules: normalizeShelfModules(input.shelfModules)
  };
}
var STATE_SCHEMA = "motai/1";
var COVER_COLORS = ["#3b5b8c", "#7a5a8f", "#2f6f63", "#8c5a3b", "#4d5f8a", "#7a6a3b"];
var TAG_MAX_COUNT = 8;
var TAG_MAX_CHARS = 24;
var COVER_MAX_CHARS = 22e4;
var COVER_PREFIXES = ["data:image/svg+xml", "data:image/jpeg", "data:image/png", "data:image/webp"];
var MIME_BY_EXT = {
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp"
};
function coverKindOf(name) {
  const mime = MIME_BY_EXT[extname(name).toLowerCase()];
  if (!mime) return null;
  return mime === "image/svg+xml" ? "svg" : "image";
}
function normalizeTags(input) {
  if (!Array.isArray(input)) return [];
  const seen = /* @__PURE__ */ new Set();
  const tags = [];
  for (const raw of input) {
    if (typeof raw !== "string") continue;
    const tag = raw.trim().replace(/\s+/g, " ").slice(0, TAG_MAX_CHARS);
    if (tag.length === 0) continue;
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    tags.push(tag);
    if (tags.length >= TAG_MAX_COUNT) break;
  }
  return tags;
}
function normalizeSerialStatus(raw) {
  return raw === "completed" || raw === "paused" ? raw : "serial";
}
function normalizePlannedChapters(raw) {
  const value = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() !== "" ? Number(raw) : Number.NaN;
  if (!Number.isFinite(value)) return void 0;
  const rounded = Math.round(value);
  return rounded >= 1 ? Math.min(rounded, PLANNED_CHAPTERS_MAX) : void 0;
}
function parsePlannedChapters(raw) {
  if (raw === null || raw === void 0) return void 0;
  const value = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() !== "" ? Number(raw) : Number.NaN;
  if (!Number.isFinite(value)) throw invalid("plannedChapters must be a number or null");
  const rounded = Math.round(value);
  if (rounded <= 0) return void 0;
  if (rounded > PLANNED_CHAPTERS_MAX) {
    throw invalid(`plannedChapters cannot exceed ${PLANNED_CHAPTERS_MAX}`);
  }
  return rounded;
}
function parseSerialStatus(raw) {
  if (raw === "serial" || raw === "completed" || raw === "paused") return raw;
  throw invalid("serialStatus must be serial, completed or paused");
}
function assertBookTitle(title) {
  const bad = invalidBookTitleChars(title);
  if (bad.length > 0) {
    throw invalid(`title contains unsupported characters: ${bad.slice(0, 6).join(" ")}`);
  }
}
function readCoverField(input) {
  if (!input || typeof input !== "object") return void 0;
  const record2 = input;
  const url = typeof record2.url === "string" ? record2.url.trim() : "";
  if (url.length === 0 || url.length > COVER_MAX_CHARS) return void 0;
  if (!COVER_PREFIXES.some((prefix) => url.startsWith(prefix))) return void 0;
  return { kind: record2.kind === "image" ? "image" : "svg", url };
}
function normalizeCover(input) {
  if (input === void 0) return void 0;
  if (input === null) return null;
  if (typeof input !== "object") throw invalid("cover must be an object or null");
  const record2 = input;
  const url = typeof record2.url === "string" ? record2.url.trim() : "";
  const kind = record2.kind === "image" ? "image" : "svg";
  if (url.length === 0) return null;
  if (url.length > COVER_MAX_CHARS) throw invalid("cover is too large");
  if (!COVER_PREFIXES.some((prefix) => url.startsWith(prefix))) {
    throw invalid("cover must be a data URL image");
  }
  return { kind, url };
}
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
  return createHash4("sha1").update(content, "utf8").digest("hex").slice(0, 16);
}
function byteLength(content) {
  return new TextEncoder().encode(content).length;
}
var EPUB_IMAGE_TYPES = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  svg: "image/svg+xml",
  avif: "image/avif"
};
var EPUB_IMAGE_MAX_BYTES = 8 * 1024 * 1024;
var EPUB_IMAGE_TOTAL_BYTES = 64 * 1024 * 1024;
var EPUB_IMAGE_MAX_COUNT = 200;
var IMAGE_REF = /!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
function toPlainText(markdown) {
  return markdown.replace(/^#{1,6}[ \t]+/gm, "").replace(/\*\*([^*\n]+)\*\*/g, "$1").replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, "$1$2").replace(/`([^`\n]+)`/g, "$1");
}
function iso(now = Date.now()) {
  return new Date(now).toISOString();
}
var ANALYSIS_REPORT_MAX = 8 * 1024;
function nextAnalysisRunId(now = /* @__PURE__ */ new Date()) {
  const month = `${now.getMonth() + 1}`.padStart(2, "0");
  const day = `${now.getDate()}`.padStart(2, "0");
  return `${now.getFullYear()}${month}${day}-${Math.random().toString(36).slice(2, 8)}`;
}
function normalizeRelative(chapterDir, src) {
  const cleaned = src.split("#")[0].split("?")[0].trim();
  if (cleaned.length === 0) return null;
  if (cleaned.startsWith("/")) return null;
  const parts = `${chapterDir}${cleaned}`.split("/");
  const stack = [];
  for (const part of parts) {
    if (part === "" || part === ".") continue;
    if (part === "..") {
      if (stack.length === 0) return null;
      stack.pop();
      continue;
    }
    stack.push(part);
  }
  return stack.length > 0 ? stack.join("/") : null;
}
function localeOfTree(tree) {
  return /[\u4e00-\u9fff]/.test(tree.book.title) ? "zh" : "en";
}
function normalizeVolumeTitles(raw) {
  const out = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value !== "string") continue;
    const title = value.trim();
    if (key.length === 0 || key.length > 60 || title.length === 0) continue;
    out[key] = title.slice(0, 60);
  }
  return out;
}
function outlineFromImport(title, chapters, locale) {
  const head = locale === "en" ? "# Outline" : "# \u5927\u7EB2";
  const note = locale === "en" ? `(imported from \`${title}\`; fill in the main line and subplots)` : `\uFF08\u5BFC\u5165\u81EA\u300A${title}\u300B\uFF0C\u4E3B\u7EBF\u4E0E\u652F\u7EBF\u5F85\u8865\u5199\uFF09`;
  const structure = locale === "en" ? "## Structure" : "## \u7ED3\u6784";
  const lines = [head, "", note, "", structure, ""];
  let volume = "";
  let shown = 0;
  for (const chapter of chapters) {
    if (shown >= 200) {
      lines.push(locale === "en" ? "- \u2026" : "- \u2026\u2026");
      break;
    }
    if (chapter.volume !== volume) {
      volume = chapter.volume;
      lines.push(`- ${volume.length > 0 ? volume : locale === "en" ? "Unfiled" : "\u672A\u5206\u5377"}`);
    }
    lines.push(`  - ${chapter.title}`);
    shown += 1;
  }
  return `${lines.join("\n")}
`;
}
var MotaiService = class {
  constructor(repo, statePort, libraryRoot) {
    this.repo = repo;
    this.statePort = statePort;
    this.libraryRoot = libraryRoot;
  }
  repo;
  statePort;
  libraryRoot;
  writeLocks = /* @__PURE__ */ new Map();
  /** Creates the library root and its private directory once. */
  init = null;
  async ready() {
    this.init ??= (async () => {
      const existing = await this.repo.stat(this.libraryRoot);
      if (existing) {
        if (existing.type !== "directory") {
          throw new MotaiError("not_directory", `not a directory: ${this.libraryRoot}`, 409);
        }
      } else {
        const parent = await this.repo.stat(dirname2(this.libraryRoot));
        if (!parent || parent.type !== "directory") {
          throw new MotaiError(
            "library_missing",
            `library folder is unavailable: ${this.libraryRoot}`,
            409
          );
        }
        await this.repo.ensureDir(this.libraryRoot);
      }
      await this.repo.ensureDir(join3(this.libraryRoot, PRIVATE_DIR));
    })().catch((cause) => {
      this.init = null;
      throw cause;
    });
    await this.init;
  }
  /* ------------------------------- read side ------------------------------- */
  async state() {
    const [shelf, pluginState] = await Promise.all([this.scanShelf(), this.readState()]);
    return {
      schemaVersion: STATE_SCHEMA,
      books: shelf.books,
      lastBookId: pluginState.lastBookId,
      settings: normalizeSettings(pluginState.settings),
      recent: shelf.recent,
      activity: shelf.activity,
      // A library without a ledger (older version, or the file was lost) reads as an
      // empty history: all zeros, never an error.
      writing: summarizeWriting(normalizeLedger(pluginState.daily), /* @__PURE__ */ new Date()),
      triage: shelf.triage,
      broken: shelf.broken
    };
  }
  async readSettings() {
    await this.ready();
    return normalizeSettings((await this.readState()).settings);
  }
  async saveSettings(patch) {
    await this.ready();
    const saved = await this.updateState((state) => {
      const current = normalizeSettings(state.settings);
      return {
        ...state,
        settings: normalizeSettings({
          ...current,
          ...patch,
          // Merged key by key so flipping one switch never resets the others.
          shelfModules: normalizeShelfModules({ ...current.shelfModules, ...patch.shelfModules ?? {} })
        })
      };
    });
    return normalizeSettings(saved.settings);
  }
  /**
   * The image model behind AI covers.
   *
   * A library that never configured one answers the preset defaults, so the
   * Settings page shows what to fill in instead of an empty form.
   */
  async readImageModel() {
    await this.ready();
    const state = await this.readState();
    return normalizeImageModelSettings(state.imageModel);
  }
  /**
   * Save the non-secret half of the image model.
   *
   * The key is not a parameter: it belongs to the credential store, which only the
   * Host can reach. Passing an incomplete config is the caller's error, not a
   * silent reset — a mistyped address must not wipe a working one.
   */
  async saveImageModel(patch) {
    await this.ready();
    const saved = await this.updateState((state) => ({
      ...state,
      imageModel: normalizeImageModelSettings({ ...normalizeImageModelSettings(state.imageModel), ...patch })
    }));
    return normalizeImageModelSettings(saved.imageModel);
  }
  /** Remember how the last connectivity check went; diagnostics only. */
  async recordImageCheck(result) {
    return this.saveImageModel({
      lastCheck: { at: (/* @__PURE__ */ new Date()).toISOString(), ok: result.ok, message: result.message }
    });
  }
  async listBooks() {
    return (await this.scanShelf()).books;
  }
  /**
   * One pass over the library: the book list plus what the shelf needs to look
   * like a desk rather than an empty grid — the last chapters touched and a
   * seven-day count of them.
   *
   * The per-chapter write time is already in `stats.json`, so nothing new is
   * recorded here; a book that was never opened simply contributes nothing.
   */
  async scanShelf() {
    await this.ready();
    const entries = await this.repo.listDir(this.libraryRoot).catch(() => []);
    const books = [];
    const touched = [];
    const days = lastSevenDays();
    const perDay = new Map(days.map((day) => [day, 0]));
    const dirs = entries.filter((entry) => entry.type === "directory" && !entry.name.startsWith(".")).map((entry) => entry.name).sort();
    const brokenBooks = [];
    const draftsByBook = [];
    const metas = /* @__PURE__ */ new Map();
    for (const dir of dirs) metas.set(dir, await this.readMeta(dir));
    const owned = new Set(dirs.filter((dir) => metas.get(dir)?.id === dir));
    for (const dir of dirs) {
      const meta = metas.get(dir) ?? null;
      if (!meta || meta.id !== dir) {
        const broken = await this.describeBroken(dir, meta, owned);
        if (broken) brokenBooks.push(broken);
        continue;
      }
      const scanned = await this.scanChapters(dir);
      const stats = await this.ensureStats(dir, scanned);
      books.push({
        id: meta.id,
        title: meta.title,
        author: meta.author,
        summary: meta.summary,
        tags: meta.tags ?? [],
        ...meta.cover?.url ? { coverUrl: meta.cover.url } : {},
        coverColor: meta.coverColor,
        chapterCount: scanned.length,
        words: Object.values(stats).reduce((sum, item) => sum + item.words, 0),
        updatedAt: meta.updatedAt,
        serialStatus: meta.serialStatus ?? "serial",
        ...meta.plannedChapters ? { plannedChapters: meta.plannedChapters } : {},
        order: meta.order
      });
      let drafts = 0;
      for (const chapter of scanned) {
        const stat5 = stats[chapter.id];
        if (stat5 && stat5.status === "draft" && stat5.words > 0) drafts += 1;
      }
      if (drafts > 0) draftsByBook.push({ bookId: meta.id, title: meta.title, drafts });
      for (const chapter of scanned) {
        const stat5 = stats[chapter.id];
        if (!stat5) continue;
        const at = new Date(stat5.mtimeMs);
        touched.push({
          bookId: meta.id,
          bookTitle: meta.title,
          coverColor: meta.coverColor,
          chapterId: chapter.id,
          chapterTitle: chapter.title,
          chapterNumber: chapter.number,
          volumeTitle: meta.volumeTitles?.[chapter.volumeId]?.trim() || chapter.volumeId,
          words: stat5.words,
          at: at.toISOString()
        });
        const day = localDay(at);
        if (perDay.has(day)) perDay.set(day, (perDay.get(day) ?? 0) + 1);
      }
    }
    touched.sort((a, b) => b.at.localeCompare(a.at));
    return {
      books: books.sort((a, b) => b.order - a.order || b.updatedAt.localeCompare(a.updatedAt)).map((book) => ({
        id: book.id,
        title: book.title,
        author: book.author,
        summary: book.summary,
        tags: book.tags,
        ...book.coverUrl ? { coverUrl: book.coverUrl } : {},
        coverColor: book.coverColor,
        chapterCount: book.chapterCount,
        words: book.words,
        updatedAt: book.updatedAt,
        serialStatus: book.serialStatus,
        ...book.plannedChapters ? { plannedChapters: book.plannedChapters } : {}
      })),
      recent: touched.slice(0, 12),
      activity: { days, counts: days.map((day) => perDay.get(day) ?? 0) },
      triage: {
        drafts: draftsByBook.reduce((sum, item) => sum + item.drafts, 0),
        books: draftsByBook.sort((a, b) => b.drafts - a.drafts || a.title.localeCompare(b.title))
      },
      broken: brokenBooks
    };
  }
  /**
   * Decide whether a directory that did not read cleanly is worth reporting.
   *
   * The library root is a normal folder the writer can put anything in, so a stray
   * directory is not a problem to report. A book is only reported when something in
   * it proves it was one: a parseable `book.json`, a `book.json` that exists but is
   * broken, or a `chapters/` directory with Markdown in it.
   */
  async describeBroken(dir, meta, owned) {
    const absolute2 = join3(this.libraryRoot, dir);
    const raw = await this.repo.readText(join3(absolute2, BOOK_META_FILE));
    const chapters = (await this.scanChapters(dir)).length;
    if (meta) {
      const fallback = meta.id.length > 0 ? meta.id : void 0;
      return {
        dir,
        reason: fallback && owned.has(fallback) ? "duplicate-id" : "id-mismatch",
        ...fallback ? { id: fallback } : {},
        title: meta.title,
        chapterCount: chapters
      };
    }
    if (raw === null) {
      if (chapters === 0) return null;
      return { dir, reason: "missing-meta", chapterCount: chapters };
    }
    return { dir, reason: "invalid-meta", chapterCount: chapters };
  }
  /** Records the book the panel last opened (a derived pointer, safe to lose). */
  async markOpened(bookId) {
    await this.requireMeta(bookId);
    await this.updateState((state) => ({ ...state, lastBookId: bookId }));
  }
  async readBook(bookId) {
    await this.ready();
    return this.requireMeta(bookId);
  }
  /**
   * The opening brief written by the wizard, if this book had one.
   *
   * A missing, half-written or hand-edited file reads as `null`: the brief is an
   * input to a one-time task, never a reason the shelf or the writing desk fails
   * to open a book.
   */
  async readGuide(bookId) {
    await this.ready();
    await this.requireMeta(bookId);
    const raw = await this.repo.readText(this.absolute(bookId, GUIDE_FILE));
    if (raw === null || raw.trim().length === 0) return null;
    try {
      const parsed = JSON.parse(raw);
      return {
        locale: parsed.locale === "en" ? "en" : "zh",
        guide: normalizeGuide(parsed.guide)
      };
    } catch {
      return null;
    }
  }
  async readTree(bookId) {
    await this.ready();
    const meta = await this.requireMeta(bookId);
    const scanned = await this.scanChapters(bookId);
    const stats = await this.ensureStats(bookId, scanned);
    const titles = meta.volumeTitles ?? {};
    const volumes = /* @__PURE__ */ new Map();
    for (const chapter of scanned) {
      const bucket = volumes.get(chapter.volumeId) ?? {
        id: chapter.volumeId,
        title: titles[chapter.volumeId]?.trim() || chapter.volumeId,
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
    const absolute2 = this.absolute(bookId, rel);
    const content = await this.repo.readText(absolute2);
    if (content === null) throw notFound(`chapter not found: ${rel}`);
    const parsed = parseChapterFileName(rel.split("/").pop() ?? "");
    const stat5 = await this.repo.stat(absolute2);
    await this.patchStats(bookId, rel, {
      words: countWords(content),
      mtimeMs: stat5?.mtimeMs ?? Date.now(),
      reopenOnMtime: true
    });
    return {
      id: rel,
      title: parsed?.title ?? rel,
      content,
      etag: hash(content),
      words: countWords(content)
    };
  }
  /**
   * Session map of one slot.
   *
   * A table instead of a ternary: the third slot made the old `slot === 'write' ? … : …`
   * shape a place where a new role could silently land in the wrong map.
   */
  sessionField(slot) {
    if (slot === "write") return "sessions";
    if (slot === "analysis") return "analysisSessions";
    return "docgenSessions";
  }
  /** The Session already bound to this book, for one of its roles. */
  async sessionFor(bookId, slot = "write") {
    const state = await this.readState();
    return state[this.sessionField(slot)]?.[bookId] ?? null;
  }
  /** Remember which session works in this book; the mapping is derived state. */
  async bindSession(bookId, sessionId, slot = "write") {
    await this.updateState((state) => {
      const field = this.sessionField(slot);
      const current = state[field] ?? {};
      if (current[bookId] === sessionId) return state;
      return { ...state, [field]: { ...current, [bookId]: sessionId } };
    });
  }
  /** Drop a mapping whose Session no longer exists (archived or deleted). */
  async clearSession(bookId, slot = "write") {
    await this.updateState((state) => {
      const field = this.sessionField(slot);
      const current = state[field];
      if (!current || current[bookId] === void 0) return state;
      const next = { ...current };
      delete next[bookId];
      return { ...state, [field]: next };
    });
  }
  /**
   * Match a session working directory back to its book (the agent works in the
   * book directory).
   *
   * Two spellings reach this: the configured library path, and the canonical path
   * of the book's DSH workspace — the Host resolves a Session's cwd through
   * `realpath`, so a symlinked library root (or a symlinked `~/Documents`) makes
   * the two differ. The book id is the directory name, so a directory that matches
   * the library's own folder name plus a known id still resolves.
   */
  async bookFromDir(dir) {
    await this.ready();
    const normalized = dir.replace(/[\\/]+$/, "");
    const leaf = basename(normalized);
    const parent = basename(normalized.slice(0, Math.max(0, normalized.length - leaf.length - 1)));
    const books = await this.listBooks();
    const hit = books.find((entry) => join3(this.libraryRoot, entry.id) === normalized || leaf === entry.id && parent === basename(this.libraryRoot));
    return hit ? this.readBook(hit.id) : null;
  }
  /** Read one setting document; `null` when the file is absent (e.g. `style.md`). */
  async readDoc(bookId, doc) {
    await this.ready();
    await this.requireMeta(bookId);
    const name = STATE_DOC_FILES[doc];
    if (!name) throw invalid(`unknown state document: ${String(doc)}`);
    const relative = `${SETTING_DIR}/${name}`;
    const content = await this.repo.readText(this.absolute(bookId, relative));
    if (content === null) return null;
    return { doc, path: relative, content, words: countWords(content) };
  }
  /** Replace one setting document outright (outline/style are authored documents). */
  async writeDoc(bookId, doc, content) {
    await this.ready();
    const meta = await this.requireMeta(bookId);
    const name = STATE_DOC_FILES[doc];
    if (!name) throw invalid(`unknown state document: ${String(doc)}`);
    if (byteLength(content) > STATE_DOC_MAX_BYTES) {
      throw limitExceeded(`${STATE_DOC_FILES[doc]} exceeds ${STATE_DOC_MAX_BYTES} bytes`);
    }
    const relative = `${SETTING_DIR}/${name}`;
    const absolute2 = this.absolute(bookId, relative);
    const lockKey = `${bookId}\0${relative}`;
    return this.withLock(lockKey, async () => {
      const next = content.replace(/\r\n/g, "\n");
      await this.repo.ensureDir(join3(this.bookDir(bookId), SETTING_DIR));
      await this.repo.writeText(absolute2, next);
      await this.writeMeta(bookId, { ...meta, updatedAt: iso() });
      return { doc, path: relative, content: next, words: countWords(next) };
    });
  }
  /** Append to a setting document, creating its parent directory when needed. */
  async appendDoc(bookId, doc, text4) {
    await this.ready();
    const meta = await this.requireMeta(bookId);
    const name = STATE_DOC_FILES[doc];
    if (!name) throw invalid(`unknown state document: ${String(doc)}`);
    const addition = text4.trim();
    if (addition.length === 0) throw invalid("text is required to append");
    const relative = `${SETTING_DIR}/${name}`;
    const absolute2 = this.absolute(bookId, relative);
    const lockKey = `${bookId}\0${relative}`;
    return this.withLock(lockKey, async () => {
      const current = await this.repo.readText(absolute2) ?? "";
      const separator = current.length === 0 || current.endsWith("\n") ? "" : "\n";
      const next = `${current}${separator}${addition}
`;
      if (byteLength(next) > STATE_DOC_MAX_BYTES) {
        throw limitExceeded(`${relative} exceeds ${STATE_DOC_MAX_BYTES} bytes`);
      }
      await this.repo.ensureDir(join3(this.bookDir(bookId), SETTING_DIR));
      await this.repo.writeText(absolute2, next);
      await this.writeMeta(bookId, { ...meta, updatedAt: iso() });
      return { doc, path: relative, content: next, words: countWords(next) };
    });
  }
  /* ------------------------------ layered docs ----------------------------- */
  /* -------------------------------- layers -------------------------------- */
  /**
   * The book's document layers, built-in four first.
   *
   * Read from the directory tree on every call instead of a manifest: a directory the
   * author created by hand is a layer as soon as it holds Markdown, which is what keeps
   * a written file from being invisible in the panel.
   */
  async bookLayers(bookId) {
    await this.ready();
    const meta = await this.requireMeta(bookId);
    if (bookLayout(meta) !== LAYOUT_V2) return [];
    return this.layersAt(this.bookDir(bookId));
  }
  async layerIds(bookId) {
    return (await this.layersAt(this.bookDir(bookId))).map((layer) => layer.id);
  }
  /** Layer table of one book (or of the library skeleton): built-ins, then the author's. */
  async layersAt(root) {
    const layers = DOC_LAYERS.map((id) => ({
      id,
      title: null,
      hint: "",
      builtin: true
    }));
    for (const id of await this.customLayerDirsAt(root)) {
      const raw = await this.repo.readText(join3(root, id, LAYER_DECLARATION_FILE));
      const declaration = parseLayerDeclaration(raw, id);
      layers.push({ id, title: declaration.title, hint: declaration.hint, builtin: false });
    }
    return layers;
  }
  /**
   * Top-level directories that are layers.
   *
   * Something has to be in there — a document, or at least a declaration (an empty
   * layer is a legitimate state) — so an unrelated empty directory is not a tab.
   */
  async customLayerDirsAt(root) {
    const entries = await this.repo.listDir(root).catch(() => []);
    const dirs = [];
    for (const entry of entries) {
      if (entry.type !== "directory") continue;
      if (!isLayerDirName(entry.name)) continue;
      const absolute2 = join3(root, entry.name);
      const declared = await this.repo.stat(join3(absolute2, LAYER_DECLARATION_FILE)) !== null;
      if (!declared && (await this.walkLore(absolute2, "")).length === 0) continue;
      dirs.push(entry.name);
    }
    return dirs.sort();
  }
  /**
   * Every document a v2 book has: the seeded slots plus whatever the author added
   * (arcs, cast cards, notes in their own layers). A v1 book has no layers — the panel
   * keeps its old tabs there — so it answers `layout: 1` with an empty list.
   */
  async listDocs(bookId) {
    await this.ready();
    const meta = await this.requireMeta(bookId);
    const layout = bookLayout(meta);
    if (layout !== LAYOUT_V2) return { layout, layers: [] };
    const entries = await this.layersAt(this.bookDir(bookId));
    const ids = entries.map((layer) => layer.id);
    const layers = /* @__PURE__ */ new Map();
    const push = (doc) => {
      const bucket = layers.get(doc.layer) ?? [];
      bucket.push(doc);
      layers.set(doc.layer, bucket);
    };
    for (const slot of DOC_SLOT_ORDER) {
      const definition = DOC_SLOTS[slot];
      const exists = await this.repo.stat(this.absolute(bookId, definition.path)) !== null;
      push(docRefForSlot(slot, exists));
    }
    for (const path of await this.discoverDocs(bookId, ids)) {
      const content = await this.repo.readText(this.absolute(bookId, path)) ?? "";
      const layer = path.split("/")[0] ?? "";
      push({
        layer,
        path,
        title: titleFromContent(path, content),
        ...layer === "cast" && tierOfContent(content) !== void 0 ? { tier: tierOfContent(content) } : {},
        exists: true
      });
    }
    return {
      layout,
      layers: entries.map((layer) => ({ ...layer, docs: layers.get(layer.id) ?? [] }))
    };
  }
  /**
   * The documents the author creates, as opposed to the seeded slots.
   *
   * Every layer is walked, not just `world/arcs/` and `cast/`: a custom skeleton can
   * put documents anywhere, and a 「新建」 note in an unusual layer used to vanish from
   * the list on the next load. `plot/beats/` is skipped — those are per-chapter beat
   * sheets, not layer documents.
   */
  async discoverDocs(bookId, ids) {
    const found = [];
    for (const id of ids) {
      for (const relative of await this.walkLore(this.absolute(bookId, id), "")) {
        if (id === "plot" && relative.startsWith("beats/")) continue;
        const path = assertLayerDocPath(`${id}/${relative}`, ids);
        if (slotOfPath(path) === void 0) found.push(path);
      }
    }
    return found.sort();
  }
  /** Turn `{slot}` or `{path}` into a document reference, refusing v1 books. */
  async resolveDocRef(bookId, meta, input) {
    if (bookLayout(meta) !== LAYOUT_V2) throw invalid("this book uses the v1 layout");
    const slot = input.slot?.trim() ?? "";
    const wanted = input.path?.trim() ?? "";
    if (slot.length > 0 && wanted.length > 0) throw invalid("pass slot or path, not both");
    if (slot.length === 0 && wanted.length === 0) throw invalid("slot or path is required");
    let target;
    if (slot.length > 0) {
      if (!isDocSlot(slot)) throw invalid(`unknown doc slot: ${slot}`);
      target = DOC_SLOTS[slot].path;
    } else {
      target = assertLayerDocPath(wanted, await this.layerIds(bookId));
    }
    const known = slotOfPath(target);
    const absolute2 = this.absolute(bookId, target);
    const exists = await this.repo.stat(absolute2) !== null;
    if (known !== void 0) return docRefForSlot(known, exists);
    const content = exists ? await this.repo.readText(absolute2) ?? "" : "";
    return {
      layer: target.split("/")[0] ?? "",
      path: target,
      title: titleFromContent(target, content),
      exists
    };
  }
  /**
   * Resolve the name a caller uses for a context document onto its layer path.
   *
   * v1 books only have the four `setting/` names; v2 books answer to their slots
   * (`state.facts`) and to any path inside the five layers. The old names keep
   * working on a v2 book by mapping onto the nearest slot, so a prompt or tool
   * written before the layout change does not need to know which book it is in.
   */
  async contextDocPath(meta, name) {
    const clean = name.trim();
    if (clean.length === 0) throw invalid("doc name is required");
    if (bookLayout(meta) !== LAYOUT_V2) {
      const file = STATE_DOC_FILES[clean];
      if (file === void 0) throw invalid(`unknown state document: ${clean}`);
      return `${SETTING_DIR}/${file}`;
    }
    if (clean === README_FILE) return README_FILE;
    const aliased = CONTEXT_DOC_ALIASES[clean];
    if (aliased !== void 0) return DOC_SLOTS[aliased].path;
    if (isDocSlot(clean)) return DOC_SLOTS[clean].path;
    if (clean.includes("/")) return assertLayerDocPath(clean, await this.layerIds(meta.id));
    throw invalid(`unknown document for this book: ${clean}`);
  }
  /** Read a context document by v1 name, v2 slot, or a path inside the book. */
  async readContextDoc(bookId, name) {
    await this.ready();
    const meta = await this.requireMeta(bookId);
    const path = await this.contextDocPath(meta, name);
    const content = await this.repo.readText(this.absolute(bookId, path));
    if (content === null) return null;
    return { path, content, words: countWords(content) };
  }
  /** Append a block to a context document (the agent's progress/state channel). */
  async appendContextDoc(bookId, name, text4) {
    await this.ready();
    const meta = await this.requireMeta(bookId);
    const path = await this.contextDocPath(meta, name);
    const addition = text4.trim();
    if (addition.length === 0) throw invalid("text is required to append");
    const absolute2 = this.absolute(bookId, path);
    return this.withLock(`${bookId}\0${path}`, async () => {
      const current = await this.repo.readText(absolute2) ?? "";
      const separator = current.length === 0 || current.endsWith("\n") ? "" : "\n";
      const next = `${current}${separator}${addition}
`;
      if (byteLength(next) > STATE_DOC_MAX_BYTES) {
        throw limitExceeded(`${path} exceeds ${STATE_DOC_MAX_BYTES} bytes`);
      }
      const parent = path.split("/").slice(0, -1).join("/");
      if (parent.length > 0) await this.repo.ensureDir(join3(this.bookDir(bookId), parent));
      await this.repo.writeText(absolute2, next);
      await this.writeMeta(bookId, { ...meta, updatedAt: iso() });
      return { path, words: countWords(next) };
    });
  }
  /**
   * Create the next blank document in one layer and return it.
   *
   * Numbered file name, plain ASCII, skeleton from the same templates the seed
   * documents come from: the writer edits the heading, never the path.
   */
  async createBookDoc(bookId, layer) {
    await this.ready();
    const meta = await this.requireMeta(bookId);
    if (bookLayout(meta) !== LAYOUT_V2) throw invalid("this book uses the v1 layout");
    const layers = await this.bookLayers(bookId);
    const target = layers.find((entry) => entry.id === layer);
    if (target === void 0) throw invalid(`unknown layer: ${layer}`);
    const taken = (await this.listDocs(bookId)).layers.flatMap(
      (entry) => entry.docs.map((doc) => doc.path)
    );
    const path = nextDocPath(target.id, taken);
    const content = newDocSkeleton(target.id, this.localeOf(meta.title));
    const ref = await this.resolveDocRef(bookId, meta, { path });
    const absolute2 = this.absolute(bookId, path);
    return this.withLock(`${bookId}\0${path}`, async () => {
      const parent = path.split("/").slice(0, -1).join("/");
      await this.repo.ensureDir(join3(this.bookDir(bookId), parent));
      await this.repo.writeText(absolute2, content);
      await this.writeMeta(bookId, { ...meta, updatedAt: iso() });
      const tier = target.id === "cast" ? tierOfContent(content) : void 0;
      return {
        ref: {
          ...ref,
          title: titleFromContent(path, content),
          ...tier === void 0 ? {} : { tier },
          exists: true
        },
        content,
        words: countWords(content)
      };
    });
  }
  /** Delete one document; a seeded slot then shows up as "not created" and can be restored. */
  async deleteBookDoc(bookId, input) {
    await this.ready();
    const meta = await this.requireMeta(bookId);
    const ref = await this.resolveDocRef(bookId, meta, input);
    const absolute2 = this.absolute(bookId, ref.path);
    if (await this.repo.stat(absolute2) === null) throw notFound(`document not found: ${ref.path}`);
    await this.repo.remove(absolute2);
    await this.writeMeta(bookId, { ...meta, updatedAt: iso() });
    return ref.path;
  }
  /** Put a deleted seed document back, exactly as a new book would have written it. */
  async restoreBookDoc(bookId, slot) {
    await this.ready();
    const meta = await this.requireMeta(bookId);
    if (bookLayout(meta) !== LAYOUT_V2) throw invalid("this book uses the v1 layout");
    if (!isDocSlot(slot)) throw invalid(`unknown doc slot: ${slot}`);
    const definition = DOC_SLOTS[slot];
    const custom = await this.readCustomSkeleton();
    const stored = custom?.files.get(definition.path);
    const content = stored === void 0 ? seedDocContent(definition.path, this.localeOf(meta.title), meta.title) : fillSkeletonTitle(stored, meta.title);
    if (content === void 0) throw notFound(`no seed template for ${slot}`);
    const ref = docRefForSlot(slot, true);
    const absolute2 = this.absolute(bookId, definition.path);
    return this.withLock(`${bookId}\0${definition.path}`, async () => {
      const parent = definition.path.split("/").slice(0, -1).join("/");
      if (parent.length > 0) await this.repo.ensureDir(join3(this.bookDir(bookId), parent));
      await this.repo.writeText(absolute2, content);
      await this.writeMeta(bookId, { ...meta, updatedAt: iso() });
      return { ref, content, words: countWords(content) };
    });
  }
  /* ----------------------------- book skeleton ----------------------------- */
  /**
   * Where the library's custom skeleton lives.
   *
   * It mirrors a book's directory (`world/rules.md`, …) and has no manifest: the
   * presence of a document is what a new book gets, so a deleted optional document is
   * simply "off" and there is no list to fall out of sync. It sits under the library's
   * private `.motai/`, which the shelf scan skips because it starts with a dot.
   */
  skeletonDir() {
    return join3(this.libraryRoot, PRIVATE_DIR, "skeleton");
  }
  skeletonPath(path) {
    return join3(this.skeletonDir(), ...path.split("/"));
  }
  /** Every file under `root`; `walkLore` only sees Markdown, and a layer declares itself in JSON. */
  async walkFiles(root, prefix) {
    const entries = await this.repo.listDir(root).catch(() => []);
    const found = [];
    for (const entry of entries) {
      const relative = prefix.length > 0 ? `${prefix}/${entry.name}` : entry.name;
      if (entry.type === "directory") {
        found.push(...await this.walkFiles(join3(root, entry.name), relative));
      } else {
        found.push(relative);
      }
    }
    return found;
  }
  /** Ids of the layers the skeleton currently has (built-ins always included). */
  async skeletonLayerIds() {
    return (await this.layersAt(this.skeletonDir())).map((layer) => layer.id);
  }
  /**
   * A layer id from a request.
   *
   * Only the rules that would break a path are checked here; whether the id names a
   * built-in layer, or no layer at all, is answered by the layer table below so the
   * caller gets the specific reason instead of "invalid id".
   */
  layerIdFromInput(id) {
    const clean = id.trim();
    if (clean.length === 0 || clean !== id || clean.startsWith(".") || clean.includes("/") || clean.includes("\\")) {
      throw invalid(`invalid layer id: ${id}`);
    }
    return clean;
  }
  /**
   * The custom skeleton on disk.
   *
   * `null` means the author never customized one — the built-in templates are in
   * force. Anything the path validator refuses is ignored rather than repaired: a
   * stray `notes.txt` is not part of a skeleton.
   */
  async readCustomSkeleton() {
    const root = this.skeletonDir();
    const relatives = await this.walkFiles(root, "");
    if (relatives.length === 0) return null;
    const ids = await this.skeletonLayerIds();
    const files = /* @__PURE__ */ new Map();
    let newest = 0;
    for (const relative of relatives) {
      let path;
      try {
        path = assertSkeletonPath(relative, ids);
      } catch {
        continue;
      }
      const absolute2 = this.skeletonPath(path);
      const content = await this.repo.readText(absolute2);
      if (content === null) continue;
      files.set(path, content);
      const info = await this.repo.stat(absolute2);
      if (info !== null) newest = Math.max(newest, info.mtimeMs);
    }
    if (files.size === 0) return null;
    return { files, updatedAt: new Date(newest).toISOString() };
  }
  /** One built-in seed, with the title left as a token so a new book can fill it in. */
  builtinSkeleton(path, locale) {
    return seedDocContent(path, locale, SKELETON_TITLE_TOKEN) ?? "";
  }
  /**
   * Seed documents for a book about to be created.
   *
   * Contract documents are always present: if a contract file is missing from a custom
   * skeleton (hand-deleted, or an older skeleton), the built-in template fills the gap
   * rather than giving the book a prompt that points at nothing.
   */
  async skeletonFiles(locale, title) {
    const custom = await this.readCustomSkeleton();
    if (custom === null) return bookSkeleton(locale, title);
    const files = new Map(custom.files);
    for (const path of SKELETON_CONTRACT_PATHS) {
      if (!files.has(path)) files.set(path, this.builtinSkeleton(path, locale));
    }
    return sortSkeletonPaths([...files.keys()]).map((path) => ({
      path,
      content: fillSkeletonTitle(files.get(path) ?? "", title)
    }));
  }
  async writeSkeletonFile(path, content) {
    const parent = path.split("/").slice(0, -1);
    await this.repo.ensureDir(
      parent.length > 0 ? join3(this.skeletonDir(), ...parent) : this.skeletonDir()
    );
    await this.repo.writeText(this.skeletonPath(path), content);
  }
  /**
   * Copy the built-in skeleton into the library before the first edit.
   *
   * Editing one document must not silently drop the other thirteen: the promise on the
   * page is "改任何一份，就会生成你自己的骨架副本", so the copy happens first and the
   * edit lands on a complete skeleton.
   */
  async ensureCustomSkeleton(locale) {
    if (await this.readCustomSkeleton() !== null) return;
    for (const path of BUILTIN_SKELETON_PATHS) {
      const seed = seedDocContent(path, locale, SKELETON_TITLE_TOKEN);
      if (seed !== void 0) await this.writeSkeletonFile(path, seed);
    }
  }
  /**
   * What the settings page lists: every contract and optional path (off ones included,
   * so they can be restored), plus the author's own documents.
   */
  async skeletonView(locale = "zh") {
    await this.ready();
    const custom = await this.readCustomSkeleton();
    const layers = await this.layersAt(this.skeletonDir());
    const ids = layers.map((layer) => layer.id);
    const paths = sortSkeletonPaths([
      .../* @__PURE__ */ new Set([
        ...SKELETON_CONTRACT_PATHS,
        ...SKELETON_OPTIONAL_PATHS,
        ...custom === null ? [] : [...custom.files.keys()].filter((path) => !isLayerDeclarationPath(path))
      ])
    ]);
    const docs = paths.map((path) => {
      const stored = custom === null ? void 0 : custom.files.get(path);
      const tier = skeletonTier(path);
      const content = stored ?? this.builtinSkeleton(path, locale);
      return {
        path,
        layer: skeletonLayerOf(path, ids),
        tier,
        title: titleFromContent(path, content),
        words: countWords(content),
        // A contract document is never "off": the writing protocol names its path.
        enabled: stored !== void 0 || tier === "contract" || custom === null
      };
    });
    return {
      source: custom === null ? "builtin" : "custom",
      updatedAt: custom === null ? null : custom.updatedAt,
      layers,
      docs
    };
  }
  /** Read one skeleton document; an off optional document reads as its built-in template. */
  async readSkeletonDoc(path, locale = "zh") {
    await this.ready();
    const clean = assertSkeletonPath(path, await this.skeletonLayerIds());
    const tier = skeletonTier(clean);
    const custom = await this.readCustomSkeleton();
    const stored = custom === null ? void 0 : custom.files.get(clean);
    if (stored === void 0 && tier === "custom") {
      throw notFound(`no skeleton document: ${clean}`);
    }
    const content = stored ?? this.builtinSkeleton(clean, locale);
    return {
      path: clean,
      tier,
      title: titleFromContent(clean, content),
      content,
      words: countWords(content)
    };
  }
  /** Write one skeleton document, creating the skeleton from the built-ins if needed. */
  async saveSkeletonDoc(input) {
    await this.ready();
    const clean = assertSkeletonPath(input.path, await this.skeletonLayerIds());
    if (byteLength(input.content) > SKELETON_MAX_BYTES) {
      throw limitExceeded(`${clean} exceeds ${SKELETON_MAX_BYTES} bytes`);
    }
    await this.ensureCustomSkeleton(input.locale ?? "zh");
    return this.withLock(`skeleton\0${clean}`, async () => {
      await this.writeSkeletonFile(clean, input.content);
      return {
        path: clean,
        tier: skeletonTier(clean),
        title: titleFromContent(clean, input.content),
        content: input.content,
        words: countWords(input.content)
      };
    });
  }
  /** Add a document type to the skeleton: a numbered note in that layer. */
  async createSkeletonDoc(layer, locale = "zh") {
    await this.ready();
    const layers = await this.layersAt(this.skeletonDir());
    const target = layers.find((entry) => entry.id === layer);
    if (target === void 0) throw invalid(`unknown layer: ${layer}`);
    const view = await this.skeletonView(locale);
    const path = nextSkeletonPath(target.id, view.docs.map((doc) => doc.path));
    return this.saveSkeletonDoc({
      path,
      content: newDocSkeleton(target.id, locale),
      locale
    });
  }
  /**
   * Remove a document from the skeleton.
   *
   * Contract paths are refused — the prompt, the skills and the analysis pass all name
   * them, so a book without them is a book whose instructions point at nothing. An
   * optional path is simply "turned off": the file goes, the row stays as a way back.
   */
  async deleteSkeletonDoc(path) {
    await this.ready();
    const clean = assertSkeletonPath(path, await this.skeletonLayerIds());
    if (skeletonTier(clean) === "contract") {
      throw invalid(`contract documents cannot be removed: ${clean}`);
    }
    const absolute2 = this.skeletonPath(clean);
    if (await this.repo.stat(absolute2) === null) throw notFound(`no skeleton document: ${clean}`);
    await this.repo.remove(absolute2);
    return clean;
  }
  /** Put a seeded document back to its built-in template. */
  async restoreSkeletonDoc(path, locale = "zh") {
    await this.ready();
    const clean = assertSkeletonPath(path, await this.skeletonLayerIds());
    const seed = seedDocContent(clean, locale, SKELETON_TITLE_TOKEN);
    if (seed === void 0) throw notFound(`no built-in template for ${clean}`);
    return this.saveSkeletonDoc({ path: clean, content: seed, locale });
  }
  /** Drop the custom skeleton; the next new book gets the built-in one again. */
  async resetSkeleton() {
    await this.ready();
    await this.repo.remove(this.skeletonDir());
  }
  /**
   * Add a layer to the skeleton: the directory, its declaration, and one document.
   *
   * The starter document is not decoration: a layer with no Markdown would be a
   * directory nothing lists, so creating a layer always leaves something to open.
   */
  async createSkeletonLayer(input) {
    await this.ready();
    const locale = input.locale ?? "zh";
    const id = assertLayerId(input.id.trim());
    const layers = await this.layersAt(this.skeletonDir());
    if (layers.some((layer) => layer.id === id)) throw invalid(`layer already exists: ${id}`);
    const custom = layers.filter((layer) => !layer.builtin).length;
    if (custom >= MAX_CUSTOM_LAYERS) {
      throw invalid(`a skeleton can hold at most ${MAX_CUSTOM_LAYERS} custom layers`);
    }
    const title = (input.title ?? "").trim() || id;
    const hint = (input.hint ?? "").trim();
    await this.ensureCustomSkeleton(locale);
    await this.writeSkeletonFile(
      `${id}/${LAYER_DECLARATION_FILE}`,
      layerDeclarationJson({ title, hint })
    );
    await this.writeSkeletonFile(`${id}/index.md`, layerStarterDoc(title, hint, locale));
    return this.skeletonView(locale);
  }
  /**
   * Rename a layer or rewrite its one-line hint.
   *
   * Only the declaration changes: the directory name is the layer id, and moving it
   * would invalidate every path an editor or the agent already holds.
   */
  async updateSkeletonLayer(input) {
    await this.ready();
    const locale = input.locale ?? "zh";
    const id = this.layerIdFromInput(input.id);
    const layers = await this.layersAt(this.skeletonDir());
    const layer = layers.find((entry) => entry.id === id);
    if (layer === void 0) throw notFound(`no such layer: ${id}`);
    if (layer.builtin) throw invalid(`built-in layers cannot be renamed: ${id}`);
    const raw = await this.repo.readText(this.skeletonPath(`${id}/${LAYER_DECLARATION_FILE}`));
    const current = parseLayerDeclaration(raw, id);
    await this.writeSkeletonFile(
      `${id}/${LAYER_DECLARATION_FILE}`,
      layerDeclarationJson({
        title: input.title === void 0 ? current.title : input.title,
        hint: input.hint === void 0 ? current.hint : input.hint
      })
    );
    return this.skeletonView(locale);
  }
  /** Delete a custom layer from the skeleton, documents included. Built-ins are refused. */
  async deleteSkeletonLayer(id, locale = "zh") {
    await this.ready();
    const clean = this.layerIdFromInput(id);
    const layers = await this.layersAt(this.skeletonDir());
    const layer = layers.find((entry) => entry.id === clean);
    if (layer === void 0) throw notFound(`no such layer: ${clean}`);
    if (layer.builtin) throw invalid(`built-in layers cannot be deleted: ${clean}`);
    await this.repo.remove(this.skeletonPath(clean));
    return this.skeletonView(locale);
  }
  /**
   * Read a book's document set as a proposed skeleton.
   *
   * Nothing is written: the page shows this list, then posts back what it wants via
   * `applySkeleton`. Per-book content (arcs, cast cards, beat sheets) is skipped — see
   * `extractableFromBook` for why.
   */
  async extractSkeleton(input) {
    await this.ready();
    const meta = await this.requireMeta(input.bookId);
    if (bookLayout(meta) !== LAYOUT_V2) {
      throw invalid("only a layered book has a skeleton to extract");
    }
    const current = await this.readCustomSkeleton();
    const layers = await this.bookLayers(input.bookId);
    const ids = layers.map((layer) => layer.id);
    const docs = [];
    const paths = [];
    for (const layer of layers) {
      for (const relative of await this.walkLore(this.absolute(input.bookId, layer.id), "")) {
        paths.push(`${layer.id}/${relative}`);
      }
      if (!layer.builtin) paths.push(`${layer.id}/${LAYER_DECLARATION_FILE}`);
    }
    for (const outside of [README_FILE, CHAPTER_TEMPLATE_FILE]) {
      if (await this.repo.stat(this.absolute(input.bookId, outside)) !== null) {
        paths.push(outside);
      }
    }
    for (const path of sortSkeletonPaths(paths)) {
      let clean;
      try {
        clean = assertSkeletonPath(path, ids);
      } catch {
        continue;
      }
      const content = await this.repo.readText(this.absolute(input.bookId, clean));
      if (content === null) continue;
      const declaration = isLayerDeclarationPath(clean);
      const title = declaration ? parseLayerDeclaration(content, clean.split("/")[0] ?? "").title : titleFromContent(clean, content);
      const extracted = declaration ? { path: clean, content } : extractSkeletonDoc({
        path: clean,
        content,
        mode: input.mode,
        bookTitle: meta.title,
        fallbackTitle: title,
        layerIds: ids
      });
      if (extracted === null) continue;
      docs.push({
        path: extracted.path,
        title: declaration ? `${title} \xB7 ${LAYER_DECLARATION_FILE}` : title,
        content: extracted.content,
        words: countWords(extracted.content),
        action: current !== null && current.files.has(extracted.path) ? "update" : "create"
      });
    }
    return { bookId: input.bookId, bookTitle: meta.title, mode: input.mode, docs };
  }
  /**
   * Replace the whole skeleton with the given documents.
   *
   * Written to a temporary directory and swapped in, so a failure half way leaves the
   * previous skeleton in place. Missing contract documents are filled from the
   * built-ins; an empty list is refused.
   */
  async applySkeleton(input) {
    await this.ready();
    const locale = input.locale ?? "zh";
    const existing = await this.skeletonLayerIds();
    const declared = /* @__PURE__ */ new Set();
    for (const doc of input.docs) {
      if (isLayerDeclarationPath(doc.path)) declared.add(doc.path.split("/")[0] ?? "");
    }
    const ids = [.../* @__PURE__ */ new Set([...existing, ...declared])];
    const custom = ids.filter((id) => !DOC_LAYERS.includes(id));
    if (custom.length > MAX_CUSTOM_LAYERS) {
      throw invalid(`a skeleton can hold at most ${MAX_CUSTOM_LAYERS} custom layers`);
    }
    const files = /* @__PURE__ */ new Map();
    for (const doc of input.docs) {
      const clean = assertSkeletonPath(doc.path, ids);
      if (files.has(clean)) throw invalid(`duplicate skeleton path: ${clean}`);
      if (byteLength(doc.content) > SKELETON_MAX_BYTES) {
        throw limitExceeded(`${clean} exceeds ${SKELETON_MAX_BYTES} bytes`);
      }
      files.set(clean, doc.content);
    }
    if (files.size === 0) throw invalid("a skeleton needs at least one document");
    for (const path of SKELETON_CONTRACT_PATHS) {
      if (!files.has(path)) files.set(path, this.builtinSkeleton(path, locale));
    }
    const dir = this.skeletonDir();
    const temp = `${dir}.tmp-${Date.now().toString(36)}`;
    const backup = `${dir}.old-${Date.now().toString(36)}`;
    await this.repo.remove(temp);
    await this.repo.ensureDir(temp);
    for (const path of sortSkeletonPaths([...files.keys()])) {
      const segments = path.split("/");
      if (segments.length > 1) {
        await this.repo.ensureDir(join3(temp, ...segments.slice(0, -1)));
      }
      await this.repo.writeText(join3(temp, ...segments), files.get(path) ?? "");
    }
    const replacing = await this.repo.stat(dir) !== null;
    try {
      if (replacing) await this.repo.rename(dir, backup);
      await this.repo.rename(temp, dir);
      if (replacing) await this.repo.remove(backup);
    } catch (cause) {
      if (replacing && await this.repo.stat(dir) === null) {
        await this.repo.rename(backup, dir).catch(() => void 0);
      }
      await this.repo.remove(temp);
      throw cause;
    }
    return this.skeletonView(locale);
  }
  /** Seed language of a book, from its title: Chinese titles get the Chinese skeleton. */
  localeOf(title) {
    return /[\u4e00-\u9fff]/.test(title) ? "zh" : "en";
  }
  /** Read one v2 document; `null` when the file is not there yet (a normal empty state). */
  async readBookDoc(bookId, input) {
    await this.ready();
    const meta = await this.requireMeta(bookId);
    const ref = await this.resolveDocRef(bookId, meta, input);
    const content = await this.repo.readText(this.absolute(bookId, ref.path));
    if (content === null) return null;
    return { ref: { ...ref, exists: true }, content, words: countWords(content) };
  }
  /**
   * The book's navigation page.
   *
   * `README.md` sits at the book root, and the layer paths all require two segments,
   * so it cannot go through `readBookDoc`. It is still a document the author edits —
   * the rail opens it from the title row — hence its own pair of methods.
   */
  async readReadme(bookId) {
    await this.ready();
    const meta = await this.requireMeta(bookId);
    if (bookLayout(meta) !== LAYOUT_V2) throw notFound("this book has no README");
    const content = await this.repo.readText(this.absolute(bookId, README_FILE));
    if (content === null) return null;
    return { content, words: countWords(content) };
  }
  /**
   * Write it back, without touching `updatedAt`: the navigation page is not part of
   * the manuscript, and editing it should not jump this book to the top of the shelf.
   */
  async writeReadme(bookId, content) {
    await this.ready();
    const meta = await this.requireMeta(bookId);
    if (bookLayout(meta) !== LAYOUT_V2) throw notFound("this book has no README");
    if (byteLength(content) > STATE_DOC_MAX_BYTES) {
      throw limitExceeded(`${README_FILE} exceeds ${STATE_DOC_MAX_BYTES} bytes`);
    }
    const absolute2 = this.absolute(bookId, README_FILE);
    return this.withLock(`${bookId}\0${README_FILE}`, async () => {
      const next = content.replace(/\r\n/g, "\n");
      await this.repo.writeText(absolute2, next);
      return { content: next, words: countWords(next) };
    });
  }
  /** Replace one v2 document; creating an arc sheet or a card is the same call. */
  async saveBookDoc(bookId, input) {
    await this.ready();
    const meta = await this.requireMeta(bookId);
    const ref = await this.resolveDocRef(bookId, meta, input);
    if (byteLength(input.content) > STATE_DOC_MAX_BYTES) {
      throw limitExceeded(`${ref.path} exceeds ${STATE_DOC_MAX_BYTES} bytes`);
    }
    const absolute2 = this.absolute(bookId, ref.path);
    return this.withLock(`${bookId}\0${ref.path}`, async () => {
      const next = input.content.replace(/\r\n/g, "\n");
      const parent = ref.path.split("/").slice(0, -1).join("/");
      if (parent.length > 0) await this.repo.ensureDir(join3(this.bookDir(bookId), parent));
      await this.repo.writeText(absolute2, next);
      await this.writeMeta(bookId, { ...meta, updatedAt: iso() });
      const title = ref.slot === void 0 ? titleFromContent(ref.path, next) : ref.title;
      return { ref: { ...ref, title, exists: true }, content: next, words: countWords(next) };
    });
  }
  /* ---------------------------- document generation --------------------------- */
  /**
   * Start a generation: validate the target, remember the version it is based on.
   *
   * Nothing is sent here (the Host owns the session); this only writes the metadata the
   * draft will be checked against. Starting a second generation for the same document
   * drops the previous draft, which is what the dialog warns about.
   */
  async startDocGeneration(input) {
    await this.ready();
    const meta = await this.requireMeta(input.bookId);
    if (bookLayout(meta) !== LAYOUT_V2) throw invalid("this book uses the v1 layout");
    if (input.action !== "replace" && input.action !== "append") {
      throw invalid(`unknown generation action: ${String(input.action)}`);
    }
    const instruction = (input.instruction ?? "").trim();
    if (instruction.length > DOCGEN_INSTRUCTION_MAX) {
      throw invalid(`instruction exceeds ${DOCGEN_INSTRUCTION_MAX} characters`);
    }
    const ids = await this.layerIds(input.bookId);
    const path = assertLayerDocPath(input.path, ids);
    const content = await this.repo.readText(this.absolute(input.bookId, path));
    if (content === null) throw notFound(`document not found: ${path}`);
    const requestId = newRequestId();
    await this.pruneDocgen(input.bookId, { path });
    const draftMeta = {
      requestId,
      path,
      action: input.action,
      base: contentHash(content),
      baseWords: countWords(content),
      createdAt: iso()
    };
    await this.repo.ensureDir(this.absolute(input.bookId, DOCGEN_DIR));
    await this.repo.writeText(
      this.absolute(input.bookId, draftPath(requestId, "json")),
      `${JSON.stringify(draftMeta, null, 2)}
`
    );
    return {
      requestId,
      path,
      action: input.action,
      base: draftMeta.base,
      baseWords: draftMeta.baseWords,
      instruction
    };
  }
  /** Where one generation's draft lives (relative to the book). */
  docgenRead(bookId, requestId) {
    return this.repo.readText(this.absolute(bookId, draftPath(requestId, "json")));
  }
  async readDocgenMeta(bookId, requestId) {
    return parseDraftMeta(await this.docgenRead(bookId, requestId));
  }
  /**
   * Remove drafts: everything expired, plus (optionally) the one for a document.
   *
   * A draft is only a draft while its metadata exists; an orphan `.md` is swept too.
   */
  async pruneDocgen(bookId, options) {
    const root = this.absolute(bookId, DOCGEN_DIR);
    const entries = await this.repo.listDir(root).catch(() => []);
    for (const entry of entries) {
      const match = /^([a-z0-9-]+)\.(md|json)$/i.exec(entry.name);
      if (match?.[1] === void 0) continue;
      const requestId = match[1];
      if (!/^docgen-[a-z0-9]{8,12}$/.test(requestId)) continue;
      const meta = await this.readDocgenMeta(bookId, requestId);
      const sweep = meta === null || isExpired(meta.createdAt) || options?.path !== void 0 && meta.path === options.path;
      if (sweep) await this.removeDocgenFiles(bookId, requestId);
    }
  }
  async removeDocgenFiles(bookId, requestId) {
    await this.repo.remove(this.absolute(bookId, draftPath(requestId, "md")));
    await this.repo.remove(this.absolute(bookId, draftPath(requestId, "json")));
  }
  /** Poll one draft: running / ready / stalled. The content is only read when ready. */
  async docGenerationStatus(input) {
    await this.ready();
    await this.requireMeta(input.bookId);
    const requestId = assertRequestId(input.requestId);
    const meta = await this.readDocgenMeta(input.bookId, requestId);
    if (meta === null) throw notFound(`no generation draft: ${requestId}`);
    const raw = await this.repo.readText(this.absolute(input.bookId, draftPath(requestId, "md")));
    const content = raw === null ? "" : unwrapFence(raw);
    const ready = raw !== null && content.trim().length > 0;
    const stalled = !ready && Date.now() - Date.parse(meta.createdAt) > DOCGEN_STALL_MS;
    return {
      requestId,
      state: ready ? "ready" : stalled ? "stalled" : "running",
      action: meta.action,
      path: meta.path,
      words: countWords(content),
      createdAt: meta.createdAt,
      answer: "",
      baseWords: meta.baseWords,
      content: ready ? content : ""
    };
  }
  /**
   * Apply a draft: the only place a generated word lands in the book.
   *
   * `force` covers exactly one thing — the document changed since generation started.
   * A removed document, an empty draft or an oversized one stays refused.
   */
  async applyDocGeneration(input) {
    await this.ready();
    const meta = await this.requireMeta(input.bookId);
    if (bookLayout(meta) !== LAYOUT_V2) throw invalid("this book uses the v1 layout");
    const requestId = assertRequestId(input.requestId);
    const draftMeta = await this.readDocgenMeta(input.bookId, requestId);
    if (draftMeta === null) throw notFound(`no generation draft: ${requestId}`);
    const raw = await this.repo.readText(this.absolute(input.bookId, draftPath(requestId, "md")));
    if (raw === null) throw notFound("the draft has not been written yet");
    const draft = unwrapFence(raw);
    if (draft.trim().length === 0) throw invalid("the generation draft is empty");
    if (byteLength(draft) > DOCGEN_MAX_BYTES) {
      throw limitExceeded(`the generation draft exceeds ${DOCGEN_MAX_BYTES} bytes`);
    }
    const ids = await this.layerIds(input.bookId);
    const path = assertLayerDocPath(draftMeta.path, ids);
    const absolute2 = this.absolute(input.bookId, path);
    return this.withLock(`${input.bookId}\0${path}`, async () => {
      const current = await this.repo.readText(absolute2);
      if (current === null) throw notFound(`document not found: ${path}`);
      if (!input.force && contentHash(current) !== draftMeta.base) {
        throw conflict("the document changed while the draft was generated", {
          path,
          baseWords: draftMeta.baseWords,
          words: countWords(current)
        });
      }
      const next = composeDraft(current, draft, draftMeta.action);
      if (byteLength(next) > STATE_DOC_MAX_BYTES) {
        throw limitExceeded(`${path} exceeds ${STATE_DOC_MAX_BYTES} bytes`);
      }
      const parent = path.split("/").slice(0, -1).join("/");
      if (parent.length > 0) await this.repo.ensureDir(join3(this.bookDir(input.bookId), parent));
      await this.repo.writeText(absolute2, next);
      await this.writeMeta(input.bookId, { ...meta, updatedAt: iso() });
      await this.removeDocgenFiles(input.bookId, requestId);
      return { path, content: next, words: countWords(next) };
    });
  }
  /** Throw a draft away. Idempotent: the panel may call it after the draft is gone. */
  async discardDocGeneration(input) {
    await this.ready();
    await this.requireMeta(input.bookId);
    const requestId = assertRequestId(input.requestId);
    await this.removeDocgenFiles(input.bookId, requestId);
  }
  /** Newest unapplied draft for one document, for the bar in reading mode. */
  async latestDocGeneration(bookId, path) {
    await this.ready();
    const meta = await this.requireMeta(bookId);
    if (bookLayout(meta) !== LAYOUT_V2) return null;
    const ids = await this.layerIds(bookId);
    const clean = assertLayerDocPath(path, ids);
    await this.pruneDocgen(bookId);
    const entries = await this.repo.listDir(this.absolute(bookId, DOCGEN_DIR)).catch(() => []);
    let newest = null;
    for (const entry of entries) {
      const match = /^([a-z0-9-]+)\.json$/i.exec(entry.name);
      if (match?.[1] === void 0) continue;
      const draftMeta = await this.readDocgenMeta(bookId, match[1]);
      if (draftMeta === null || draftMeta.path !== clean) continue;
      const raw = await this.repo.readText(
        this.absolute(bookId, draftPath(draftMeta.requestId, "md"))
      );
      const words = raw === null ? 0 : countWords(unwrapFence(raw));
      if (words === 0) continue;
      if (newest === null || draftMeta.createdAt > newest.meta.createdAt) {
        newest = { meta: draftMeta, words };
      }
    }
    if (newest === null) return null;
    return {
      requestId: newest.meta.requestId,
      action: newest.meta.action,
      createdAt: newest.meta.createdAt,
      words: newest.words
    };
  }
  /* ---------------------------------- lore --------------------------------- */
  /** Every lore entry in the book, grouped by directory in path order. */
  async listLore(bookId) {
    await this.ready();
    await this.requireMeta(bookId);
    const root = this.absolute(bookId, LORE_DIR);
    const paths = await this.walkLore(root, "");
    const entries = [];
    for (const relative of paths) {
      const entry = await this.loreEntry(bookId, relative);
      if (entry) entries.push(entry);
    }
    return entries.sort(
      (a, b) => a.group.localeCompare(b.group) || a.title.localeCompare(b.title)
    );
  }
  async readLore(bookId, path) {
    await this.ready();
    await this.requireMeta(bookId);
    const relative = assertLorePath(path);
    const raw = await this.repo.readText(this.absolute(bookId, relative));
    if (raw === null) throw notFound(`lore entry not found: ${relative}`);
    const { group, name } = splitLorePath(relative);
    const document = parseLoreDocument(raw, name);
    return {
      path: relative,
      group,
      name,
      title: document.title,
      level: document.level,
      aliases: document.aliases,
      words: countWords(document.body),
      summary: summarizeLoreBody(document.body),
      content: document.body
    };
  }
  /** Create or overwrite one entry. `path` alone edits; group+title creates. */
  async saveLore(input) {
    await this.ready();
    const meta = await this.requireMeta(input.bookId);
    const title = input.title.trim();
    if (title.length === 0) throw invalid("title is required");
    const relative = input.path ? assertLorePath(input.path) : lorePath(input.group ?? "", title);
    const absolute2 = this.absolute(input.bookId, relative);
    const lockKey = `${input.bookId}\0${relative}`;
    return this.withLock(lockKey, async () => {
      const level = input.level && ["name", "brief", "full"].includes(input.level) ? input.level : DEFAULT_LORE_LEVEL;
      const body = input.content.replace(/\r\n/g, "\n");
      if (byteLength(body) > LORE_MAX_BYTES) {
        throw limitExceeded(`lore entry exceeds ${LORE_MAX_BYTES} bytes`);
      }
      const serialized = serializeLoreDocument({
        title,
        aliases: (input.aliases ?? []).map((alias) => alias.trim()).filter((alias) => alias.length > 0),
        level,
        body
      });
      await this.repo.ensureDir(join3(absolute2, ".."));
      await this.repo.writeText(absolute2, serialized);
      await this.writeMeta(input.bookId, { ...meta, updatedAt: iso() });
      return this.readLore(input.bookId, relative);
    });
  }
  /**
   * Bulk import of lore entries (cast sheets, setting dumps). Rows are validated and
   * saved one at a time: a bad row lands in `failed`, the rest still import.
   */
  async importLore(input) {
    await this.ready();
    await this.requireMeta(input.bookId);
    const parsed = parseLoreImport(input.text, input.format ?? "auto");
    const errors = [...parsed.errors];
    const result = {
      imported: 0,
      overwritten: 0,
      skipped: 0,
      failed: [],
      errors,
      paths: [],
      format: parsed.format
    };
    if (parsed.rows.length === 0) {
      errors.push("\u6CA1\u6709\u53EF\u5BFC\u5165\u7684\u6761\u76EE");
      return result;
    }
    if (parsed.rows.length > 2e3) {
      throw limitExceeded("import exceeds 2000 lore entries");
    }
    const overwrite = input.mode === "overwrite";
    const fallbackGroup = (input.group ?? "").trim();
    for (const row of parsed.rows) {
      const group = (row.group ?? fallbackGroup).trim();
      const relative = lorePath(group, row.name);
      try {
        const exists = await this.repo.stat(this.absolute(input.bookId, relative)) !== null;
        if (exists && !overwrite) {
          result.skipped += 1;
          continue;
        }
        await this.saveLore({
          bookId: input.bookId,
          path: relative,
          title: row.title?.trim() || row.name,
          ...row.level ? { level: row.level } : {},
          aliases: row.aliases,
          content: row.body
        });
        if (exists) result.overwritten += 1;
        else result.imported += 1;
        result.paths.push(relative);
      } catch (cause) {
        result.failed.push({
          name: row.name,
          reason: cause instanceof Error ? cause.message : String(cause)
        });
      }
    }
    return result;
  }
  async deleteLore(bookId, path) {
    await this.ready();
    const meta = await this.requireMeta(bookId);
    const relative = assertLorePath(path);
    const absolute2 = this.absolute(bookId, relative);
    if (await this.repo.stat(absolute2) === null) {
      throw notFound(`lore entry not found: ${relative}`);
    }
    await this.repo.remove(absolute2);
    await this.writeMeta(bookId, { ...meta, updatedAt: iso() });
  }
  /** Substring search over title, aliases, and body. */
  async searchLore(bookId, query2) {
    await this.ready();
    const needle = query2.trim().toLowerCase();
    if (needle.length === 0) return [];
    const entries = await this.listLore(bookId);
    const matches = [];
    for (const entry of entries) {
      const haystack = [entry.title, entry.name, ...entry.aliases, entry.summary].join("\n").toLowerCase();
      if (haystack.includes(needle)) {
        matches.push(entry);
        continue;
      }
      const full = await this.readLore(bookId, entry.path);
      if (full.content.toLowerCase().includes(needle)) matches.push(entry);
    }
    return matches;
  }
  /**
   * Grouped digest for the writing context (§12.4). Degrades level by level when
   * over budget and always reports what was left out — a silent truncation would
   * make the agent believe it saw everything.
   */
  async loreIndex(bookId, budgetBytes = 32 * 1024) {
    await this.ready();
    const entries = await this.listLore(bookId);
    if (entries.length === 0) return "";
    const groups = /* @__PURE__ */ new Map();
    for (const entry of entries) {
      const bucket = groups.get(entry.group) ?? [];
      bucket.push(entry);
      groups.set(entry.group, bucket);
    }
    const blocks = [];
    const skipped = [];
    let used = 0;
    const detail = { name: 0, brief: 260, full: 1600 };
    for (const [group, items] of groups) {
      const lines = [`## ${group.length > 0 ? group : "\u672A\u5206\u7EC4"}`];
      const omitted = [];
      for (const item of items) {
        const allowed = detail[item.level];
        const label = `- ${item.title}${item.aliases.length > 0 ? `\uFF08\u522B\u540D\uFF1A${item.aliases.join("\u3001")}\uFF09` : ""}`;
        let line = label;
        if (allowed > 0) {
          const excerpt = item.level === "full" ? await this.readLore(bookId, item.path).then((full) => full.content.slice(0, allowed)) : item.summary.slice(0, allowed);
          if (excerpt.trim().length > 0) line += `\uFF1A${excerpt.replace(/\s+/g, " ").trim()}`;
        }
        const size = byteLength(line) + 1;
        if (used + size > budgetBytes) {
          omitted.push(item.title);
          continue;
        }
        used += size;
        lines.push(line);
      }
      if (omitted.length > 0) {
        lines.push(`- \uFF08${omitted.length} \u6761\u672A\u6CE8\u5165\uFF1A${omitted.slice(0, 6).join("\u3001")}${omitted.length > 6 ? "\u2026" : ""}\uFF09`);
        skipped.push({ group: group.length > 0 ? group : "\u672A\u5206\u7EC4", count: omitted.length });
      }
      blocks.push(lines.join("\n"));
    }
    return blocks.join("\n\n");
  }
  async walkLore(root, prefix) {
    const entries = await this.repo.listDir(root).catch(() => []);
    const found = [];
    for (const entry of entries) {
      const relative = prefix.length > 0 ? `${prefix}/${entry.name}` : entry.name;
      if (entry.type === "directory") {
        found.push(...await this.walkLore(join3(root, entry.name), relative));
      } else if (/\.md$/i.test(entry.name)) {
        found.push(relative);
      }
    }
    return found;
  }
  async loreEntry(bookId, relative) {
    const path = assertLorePath(`${LORE_DIR}/${relative}`);
    const raw = await this.repo.readText(this.absolute(bookId, path));
    if (raw === null) return null;
    const { group, name } = splitLorePath(path);
    const document = parseLoreDocument(raw, name);
    return {
      path,
      group,
      name,
      title: document.title,
      level: document.level,
      aliases: document.aliases,
      words: countWords(document.body),
      summary: summarizeLoreBody(document.body)
    };
  }
  /* -------------------------------- export --------------------------------- */
  /** Assemble the manuscript as one Markdown document (§7.5 export scope). */
  async exportBook(input) {
    await this.ready();
    const tree = await this.readTree(input.bookId);
    const title = tree.book.title;
    const scope = input.scope === "volume" || input.scope === "chapter" ? input.scope : "book";
    const volumeHeading = (volume2) => {
      if (volume2.id.length === 0) return volume2.title;
      const named = volume2.title.trim().length > 0 && volume2.title !== volume2.id;
      return named ? `${volumeDisplayNumber(volume2.id)} \xB7 ${volume2.title}` : `\u7B2C${volumeDisplayNumber(volume2.id)}\u5377`;
    };
    const allChapters = tree.volumes.flatMap((volume2) => volume2.chapters);
    const blocks = [];
    let chapters = 0;
    let words = 0;
    for (const volume2 of tree.volumes) {
      if (scope === "volume" && input.volume && volume2.id !== input.volume) continue;
      const volumes = [];
      for (const node of volume2.chapters) {
        if (scope === "chapter" && input.chapterId && node.id !== input.chapterId) continue;
        if (scope === "volume" && input.volume && volume2.id !== input.volume) continue;
        const content = await this.readChapter(input.bookId, node.id);
        volumes.push(`## ${node.title}

${content.content.trim()}`);
        chapters += 1;
        words += node.words;
      }
      if (volumes.length === 0) continue;
      blocks.push([`# ${volumeHeading(volume2)}`, "", volumes.join("\n\n")].join("\n"));
    }
    const heading = scope === "book" ? `# ${title}

` : `# ${title}

`;
    const chapter = scope === "chapter" && input.chapterId ? allChapters.find((node) => node.id === input.chapterId) : void 0;
    const volume = scope === "volume" && input.volume ? tree.volumes.find((item) => item.id === input.volume) : void 0;
    const name = scope === "book" ? title : scope === "chapter" ? chapter?.title ?? title : volume !== void 0 ? volumeHeading(volume) : title;
    const format = input.format === "txt" || input.format === "epub" ? input.format : "md";
    if (format === "epub") {
      const collected = [];
      for (const volume2 of tree.volumes) {
        if (scope === "volume" && input.volume && volume2.id !== input.volume) continue;
        for (const node of volume2.chapters) {
          if (scope === "chapter" && input.chapterId && node.id !== input.chapterId) continue;
          const content = await this.readChapter(input.bookId, node.id);
          collected.push({
            title: node.title,
            markdown: content.content,
            volume: volume2.title,
            chapterRel: node.id
          });
        }
      }
      const warnings = [];
      const entryOf = /* @__PURE__ */ new Map();
      const images = [];
      const readFor = /* @__PURE__ */ new Map();
      let imageBytes = 0;
      for (const chapter2 of collected) {
        const dir = chapter2.chapterRel.replace(/[^/]+$/, "");
        for (const match of chapter2.markdown.matchAll(IMAGE_REF)) {
          const src = (match[2] ?? "").trim();
          if (src.length === 0) continue;
          if (/^[a-z]+:/i.test(src) || src.startsWith("//")) {
            warnings.push(`\u56FE\u7247\u4E0D\u662F\u672C\u673A\u6587\u4EF6\uFF0C\u672A\u6253\u5305\uFF1A${src}`);
            continue;
          }
          const relative = normalizeRelative(dir, src);
          if (!relative) {
            warnings.push(`\u56FE\u7247\u8DEF\u5F84\u8D8A\u754C\uFF0C\u672A\u6253\u5305\uFF1A${src}`);
            continue;
          }
          const known = readFor.get(relative);
          if (known) {
            entryOf.set(`${chapter2.chapterRel}\0${src}`, known);
            continue;
          }
          const extension = relative.split(".").pop()?.toLowerCase() ?? "";
          const mediaType = EPUB_IMAGE_TYPES[extension];
          if (!mediaType) {
            warnings.push(`\u4E0D\u652F\u6301\u7684\u56FE\u7247\u683C\u5F0F\uFF0C\u672A\u6253\u5305\uFF1A${src}`);
            continue;
          }
          if (images.length >= EPUB_IMAGE_MAX_COUNT) {
            warnings.push(`\u56FE\u7247\u6570\u91CF\u8D85\u8FC7 ${EPUB_IMAGE_MAX_COUNT} \u5F20\uFF0C\u540E\u9762\u7684\u672A\u6253\u5305`);
            break;
          }
          const bytes = await this.repo.readBytes(this.absolute(input.bookId, relative));
          if (bytes === null) {
            warnings.push(`\u56FE\u7247\u4E0D\u5B58\u5728\uFF0C\u672A\u6253\u5305\uFF1A${src}`);
            continue;
          }
          if (bytes.length > EPUB_IMAGE_MAX_BYTES || imageBytes + bytes.length > EPUB_IMAGE_TOTAL_BYTES) {
            warnings.push(`\u56FE\u7247\u8FC7\u5927\uFF0C\u672A\u6253\u5305\uFF1A${src}`);
            continue;
          }
          imageBytes += bytes.length;
          const entry = `images/img-${String(images.length + 1).padStart(4, "0")}.${extension}`;
          images.push({ name: entry, mediaType, bytes });
          readFor.set(relative, entry);
          entryOf.set(`${chapter2.chapterRel}\0${src}`, entry);
        }
      }
      const epub = buildEpub({
        title: scope === "book" ? title : `${title} \xB7 ${name}`,
        author: tree.book.author,
        locale: localeOfTree(tree),
        chapters: collected.map(({ chapterRel: _rel, ...rest }) => rest),
        ...images.length > 0 ? { images } : {},
        resolveImage: (src, _chapter, index) => entryOf.get(`${collected[index]?.chapterRel ?? ""}\0${src}`) ?? null
      });
      return {
        filename: `${sanitizeTitle(name)}.epub`,
        content: Buffer.from(epub.bytes).toString("base64"),
        encoding: "base64",
        chapters: collected.length,
        words: epub.words,
        ...warnings.length > 0 ? { warnings: [...new Set(warnings)].slice(0, 20) } : {}
      };
    }
    const markdown = `${heading}${blocks.join("\n\n")}
`;
    return {
      filename: `${sanitizeTitle(name)}.${format}`,
      content: format === "txt" ? toPlainText(markdown) : markdown,
      encoding: "text",
      chapters,
      words
    };
  }
  /* --------------------------------- beats --------------------------------- */
  /** Read the beats (细纲) of one chapter; `exists: false` is a normal empty state. */
  async readBeats(bookId, chapterId) {
    await this.ready();
    const rel = assertChapterPath(chapterId);
    if (await this.repo.stat(this.absolute(bookId, rel)) === null) {
      throw notFound(`chapter not found: ${rel}`);
    }
    const meta = await this.requireMeta(bookId);
    const path = beatsPath(rel, bookLayout(meta));
    const content = await this.repo.readText(this.absolute(bookId, path)) ?? "";
    return {
      chapterId: rel,
      path,
      content,
      words: countWords(content),
      exists: content.length > 0
    };
  }
  /**
   * The cover the writing agent last left in `<book>/.motai/covers/`.
   *
   * The agent cannot hand bytes back through a chat answer, so the draft is a file
   * and this is the pickup point: newest `.svg` (source text, a few KB) or raster
   * (base64, downscaled by the browser before it is adopted). The directory is
   * derived data, so an empty or missing one is not an error — it just means "no
   * draft yet", which is what the client polls for.
   */
  async readCoverDraft(bookId) {
    await this.ready();
    await this.requireMeta(bookId);
    const dir = this.absolute(bookId, COVERS_DIR);
    const entries = await this.repo.listDir(dir).catch(() => []);
    const candidates = [];
    for (const entry of entries) {
      if (entry.type !== "file") continue;
      const kind = coverKindOf(entry.name);
      if (!kind) continue;
      const info = await this.repo.stat(join3(dir, entry.name));
      if (!info || info.size === 0 || info.size > COVER_UPLOAD_MAX_BYTES) continue;
      candidates.push({ name: entry.name, kind, mtimeMs: info.mtimeMs, size: info.size });
    }
    candidates.sort((left, right) => right.mtimeMs - left.mtimeMs);
    for (const candidate of candidates) {
      const absolute2 = join3(dir, candidate.name);
      const url = candidate.kind === "svg" ? await this.coverSvgUrl(absolute2) : await this.coverImageUrl(absolute2, candidate.name);
      if (!url) continue;
      return {
        exists: true,
        path: `${COVERS_DIR}/${candidate.name}`,
        kind: candidate.kind,
        url,
        bytes: candidate.size,
        updatedAt: new Date(candidate.mtimeMs).toISOString()
      };
    }
    return { exists: false };
  }
  /** SVG travel as their source: no base64 bloat, and still readable in git. */
  async coverSvgUrl(absolute2) {
    const text4 = await this.repo.readText(absolute2);
    if (!text4) return null;
    const body = text4.replace(/^\uFEFF/, "").trim();
    if (!body.startsWith("<svg")) return null;
    if (/<script|foreignObject|\son[a-z]+\s*=/i.test(body)) return null;
    const url = `data:image/svg+xml;utf8,${encodeURIComponent(body)}`;
    if (url.length > COVER_MAX_CHARS) return null;
    return url;
  }
  /** Raster drafts go over as base64; the client resizes before adopting. */
  async coverImageUrl(absolute2, name) {
    const mime = MIME_BY_EXT[extname(name).toLowerCase()];
    if (!mime) return null;
    const bytes = await this.repo.readBytes(absolute2);
    if (!bytes || bytes.byteLength === 0) return null;
    return `data:${mime};base64,${Buffer.from(bytes).toString("base64")}`;
  }
  /**
   * Whole-book beats overview: which chapters are planned and what the plan starts
   * with. Beats files are small (≤32 KiB) so reading them all beats a stale index.
   */
  async beatsOverview(bookId) {
    await this.ready();
    const tree = await this.readTree(bookId);
    const layout = bookLayout(tree.book);
    const rows = [];
    let planned = 0;
    let words = 0;
    for (const volume of tree.volumes) {
      for (const chapter of volume.chapters) {
        words += chapter.words;
        const path = beatsPath(chapter.id, layout);
        const content = await this.repo.readText(this.absolute(bookId, path)) ?? "";
        const beatsWords = countWords(content);
        if (beatsWords > 0) planned += 1;
        rows.push({
          chapterId: chapter.id,
          title: chapter.title,
          volume: volume.title,
          words: chapter.words,
          beatsWords,
          excerpt: summarizeLoreBody(content, 80)
        });
      }
    }
    return { rows, chapters: rows.length, planned, words };
  }
  /** Chapter ids (paths) that already have beats, for the tree's `beats` flag. */
  async listBeats(bookId) {
    await this.ready();
    const meta = await this.requireMeta(bookId);
    const root = join3(this.bookDir(bookId), ...beatsDir(bookLayout(meta)).split("/"));
    const relative = await this.walkLore(root, "");
    return relative.map((path) => `${CHAPTERS_DIR}/${path}`);
  }
  async saveBeats(input) {
    await this.ready();
    const rel = assertChapterPath(input.chapterId);
    if (await this.repo.stat(this.absolute(input.bookId, rel)) === null) {
      throw notFound(`chapter not found: ${rel}`);
    }
    if (byteLength(input.content) > BEATS_MAX_BYTES) {
      throw limitExceeded(`beats exceed ${BEATS_MAX_BYTES} bytes`);
    }
    const meta = await this.requireMeta(input.bookId);
    const path = beatsPath(rel, bookLayout(meta));
    const absolute2 = this.absolute(input.bookId, path);
    if (input.content.trim().length === 0) {
      await this.repo.remove(absolute2);
      return { chapterId: rel, path, content: "", words: 0, exists: false };
    }
    const beatsRoot = beatsDir(bookLayout(meta));
    await this.repo.ensureDir(
      join3(this.bookDir(input.bookId), beatsRoot, ...path.split("/").slice(2, -1))
    );
    await this.repo.writeText(absolute2, input.content);
    return {
      chapterId: rel,
      path,
      content: input.content,
      words: countWords(input.content),
      exists: true
    };
  }
  /* ------------------------------- write side ------------------------------ */
  async createBook(input) {
    await this.ready();
    const title = input.title?.trim();
    if (!title) throw invalid("title is required");
    assertBookTitle(title);
    const guide = input.guide === void 0 ? void 0 : normalizeGuide(input.guide);
    const locale = input.locale === "en" ? "en" : "zh";
    const serialStatus = input.serialStatus === void 0 ? "serial" : parseSerialStatus(input.serialStatus);
    const plannedChapters = parsePlannedChapters(input.plannedChapters);
    const id = newBookId();
    const dir = this.bookDir(id);
    const now = iso();
    const order = (await this.allMetas()).reduce((max, meta2) => Math.max(max, meta2.order), 0) + 1;
    const meta = {
      schemaVersion: LAYOUT_V2,
      id,
      title,
      author: (input.author ?? "").trim(),
      summary: (input.summary ?? "").slice(0, BOOK_SUMMARY_MAX),
      tags: normalizeTags(input.tags),
      ...(() => {
        const cover = normalizeCover(input.cover);
        return cover ? { cover } : {};
      })(),
      ...serialStatus !== "serial" ? { serialStatus } : {},
      ...plannedChapters !== void 0 ? { plannedChapters } : {},
      coverColor: COVER_COLORS[order % COVER_COLORS.length] ?? COVER_COLORS[0],
      order,
      createdAt: now,
      updatedAt: now
    };
    await this.repo.ensureDir(join3(dir, CHAPTERS_DIR, DEFAULT_VOLUME));
    for (const relative of SKELETON_DIRS) {
      await this.repo.ensureDir(join3(dir, ...relative.split("/")));
    }
    await this.repo.ensureDir(join3(dir, PRIVATE_DIR));
    await this.repo.ensureDir(join3(dir, COVERS_DIR));
    await this.repo.writeText(join3(dir, BOOK_META_FILE), `${JSON.stringify(meta, null, 2)}
`);
    await this.repo.writeText(join3(dir, ".gitignore"), BOOK_GITIGNORE);
    await this.writeSkeleton(id, locale, title);
    if (guide !== void 0) {
      await this.repo.writeText(
        this.absolute(id, GUIDE_FILE),
        `${JSON.stringify({ version: 1, locale, createdAt: now, guide }, null, 2)}
`
      );
    }
    await this.createChapter({
      bookId: id,
      volume: DEFAULT_VOLUME,
      title: firstChapterTitle(locale),
      locale
    });
    await this.updateState((state) => ({ ...state, lastBookId: id }));
    const tree = await this.readTree(id);
    return { book: meta, tree };
  }
  /**
   * Write the v2 seed documents: `README.md` navigation first, then the six layers.
   *
   * Runs once per book. Every file is a skeleton with hints, never example content,
   * because an example the author did not write would be read back as a fact.
   */
  async writeSkeleton(bookId, locale, title) {
    const dir = this.bookDir(bookId);
    for (const file of await this.skeletonFiles(locale, title)) {
      const segments = file.path.split("/");
      const parent = segments.slice(0, -1);
      if (parent.length > 0) await this.repo.ensureDir(join3(dir, ...parent));
      await this.repo.writeText(join3(dir, ...segments), file.content);
    }
  }
  /**
   * Create a book from an existing manuscript (v0.3 §7.5). The split was previewed
   * by the client with the same rule; this call is the single write, so a failed
   * import leaves nothing behind but an incomplete directory the shelf ignores.
   */
  async importBook(input) {
    await this.ready();
    const title = input.title?.trim();
    if (!title) throw invalid("title is required");
    const locale = input.locale === "en" ? "en" : "zh";
    const decoded = decodeManuscript(input.bytes);
    const split = splitManuscript(
      decoded.text,
      importPattern(input.patternId),
      input.volumes !== false,
      titleFromFileName(input.fileName)
    );
    if (split.chapters.length === 0) throw invalid("the manuscript is empty");
    if (split.chapters.length > IMPORT_MAX_CHAPTERS) {
      throw limitExceeded(`import exceeds ${IMPORT_MAX_CHAPTERS} chapters`);
    }
    for (const chapter of split.chapters) {
      if (byteLength(chapter.body) > CHAPTER_MAX_BYTES) {
        throw limitExceeded(`chapter is larger than ${CHAPTER_MAX_BYTES} bytes: ${chapter.title}`);
      }
    }
    const id = newBookId();
    const dir = this.bookDir(id);
    const now = iso();
    const order = (await this.allMetas()).reduce((max, meta2) => Math.max(max, meta2.order), 0) + 1;
    const meta = {
      schemaVersion: LAYOUT_V2,
      id,
      title,
      author: (input.author ?? "").trim(),
      summary: "",
      coverColor: COVER_COLORS[order % COVER_COLORS.length] ?? COVER_COLORS[0],
      order,
      createdAt: now,
      updatedAt: now
    };
    await this.repo.ensureDir(join3(dir, CHAPTERS_DIR, DEFAULT_VOLUME));
    for (const relative of SKELETON_DIRS) {
      await this.repo.ensureDir(join3(dir, ...relative.split("/")));
    }
    await this.repo.ensureDir(join3(dir, PRIVATE_DIR));
    await this.repo.ensureDir(join3(dir, COVERS_DIR));
    await this.repo.writeText(join3(dir, BOOK_META_FILE), `${JSON.stringify(meta, null, 2)}
`);
    await this.repo.writeText(join3(dir, ".gitignore"), BOOK_GITIGNORE);
    await this.writeSkeleton(id, locale, title);
    await this.repo.writeText(
      join3(dir, "plot", "outline.md"),
      outlineFromImport(title, split.chapters, locale)
    );
    const unfiled = split.chapters.some((chapter) => chapter.volume.length === 0);
    let nextVolume = unfiled ? 2 : 1;
    const volumeIds = /* @__PURE__ */ new Map();
    const counters = /* @__PURE__ */ new Map();
    const stats = {};
    for (const chapter of split.chapters) {
      let volumeId = DEFAULT_VOLUME;
      if (chapter.volume.length > 0) {
        const known = volumeIds.get(chapter.volume);
        if (known) {
          volumeId = known;
        } else {
          volumeId = `vol-${String(nextVolume).padStart(2, "0")}`;
          nextVolume += 1;
          volumeIds.set(chapter.volume, volumeId);
          await this.repo.ensureDir(join3(dir, CHAPTERS_DIR, volumeId));
        }
      }
      const number = (counters.get(volumeId) ?? 0) + 1;
      counters.set(volumeId, number);
      const rel = `${CHAPTERS_DIR}/${volumeId}/${chapterFileName(number, chapter.title)}`;
      const body = chapter.body.length > 0 ? `${chapter.body}
` : "";
      const absolute2 = this.absolute(id, rel);
      await this.repo.writeText(absolute2, body);
      const stat5 = await this.repo.stat(absolute2);
      stats[rel] = { words: chapter.words, mtimeMs: stat5?.mtimeMs ?? Date.now(), status: "draft" };
    }
    await this.writeStats(id, stats);
    await this.writeMeta(id, meta);
    await this.updateState((state) => ({ ...state, lastBookId: id }));
    await this.readTree(id);
    return {
      book: meta,
      chapterCount: split.chapters.length,
      volumeCount: volumeIds.size,
      words: split.words,
      encoding: decoded.encoding,
      warnings: [...decoded.warnings, ...split.warnings]
    };
  }
  async updateBook(input) {
    await this.ready();
    const meta = await this.requireMeta(input.bookId);
    const cover = normalizeCover(input.cover);
    const nextTitle = input.title === void 0 ? meta.title : input.title.trim() || meta.title;
    if (input.title !== void 0 && nextTitle !== meta.title) assertBookTitle(nextTitle);
    const next = {
      ...meta,
      title: nextTitle,
      author: input.author === void 0 ? meta.author : input.author.trim(),
      summary: input.summary === void 0 ? meta.summary : input.summary.slice(0, BOOK_SUMMARY_MAX),
      tags: input.tags === void 0 ? meta.tags ?? [] : normalizeTags(input.tags),
      updatedAt: iso()
    };
    if (input.serialStatus !== void 0) {
      const serialStatus = parseSerialStatus(input.serialStatus);
      if (serialStatus === "serial") delete next.serialStatus;
      else next.serialStatus = serialStatus;
    }
    if (input.plannedChapters !== void 0) {
      const plannedChapters = parsePlannedChapters(input.plannedChapters);
      if (plannedChapters === void 0) delete next.plannedChapters;
      else next.plannedChapters = plannedChapters;
    }
    if (cover === null) delete next.cover;
    else if (cover) next.cover = cover;
    if (!next.title) throw invalid("title is required");
    await this.writeMeta(input.bookId, next);
    return next;
  }
  /**
   * Pin (or release) the model this book writes with.
   *
   * `null` puts the book back on the default. Never touches the profile default:
   * that one belongs to the settings page, so a book can be switched for one
   * difficult chapter without silently changing what the next book starts with.
   */
  async setBookModel(bookId, selection) {
    await this.ready();
    const meta = await this.requireMeta(bookId);
    if (sameModelSelection(meta.model ?? null, selection)) return meta;
    const next = { ...meta, updatedAt: iso() };
    if (selection === null) delete next.model;
    else next.model = selection;
    await this.writeMeta(bookId, next);
    return next;
  }
  /**
   * Take a directory that already holds a manuscript and make it a book again.
   *
   * This is the one repair the shelf offers when a directory cannot be listed: the
   * writer renamed the folder after creating the book, a text editor saved a broken
   * `book.json`, or a copy of a book was dropped into the library. The directory name
   * wins — it is where the files actually are — so the metadata is rewritten to match
   * it, and whatever the old `book.json` said is carried over field by field. The
   * manuscript is never touched: chapter files, beats, lore and covers stay exactly
   * where they were.
   *
   * The book's writing session is moved to the new id, so adopting a renamed folder
   * does not silently strand the conversation the writer has been having about it.
   */
  async adoptBook(dir) {
    await this.ready();
    if (!isBookDirName(dir)) throw invalid("not a book directory name");
    const absolute2 = join3(this.libraryRoot, dir);
    const info = await this.repo.stat(absolute2);
    if (!info || info.type !== "directory") throw notFound(`no such directory: ${dir}`);
    const previous = await this.readMeta(dir);
    const now = iso();
    const order = previous?.order ?? (await this.allMetas()).reduce((max, meta2) => Math.max(max, meta2.order), 0) + 1;
    const title = previous?.title?.trim() || dir;
    const legacy = await this.repo.stat(join3(absolute2, SETTING_DIR)) !== null;
    const layout = legacy ? 1 : LAYOUT_V2;
    const meta = {
      schemaVersion: layout,
      id: dir,
      title,
      author: previous?.author ?? "",
      summary: previous?.summary ?? "",
      tags: previous?.tags ?? [],
      ...previous?.cover ? { cover: previous.cover } : {},
      coverColor: previous?.coverColor ?? COVER_COLORS[order % COVER_COLORS.length] ?? COVER_COLORS[0],
      order,
      createdAt: previous?.createdAt ?? now,
      updatedAt: now,
      ...previous?.volumeTitles ? { volumeTitles: previous.volumeTitles } : {},
      ...previous?.model ? { model: previous.model } : {}
    };
    const locale = /[\u4e00-\u9fff]/.test(title) ? "zh" : "en";
    await this.repo.ensureDir(join3(absolute2, CHAPTERS_DIR, DEFAULT_VOLUME));
    await this.repo.ensureDir(join3(absolute2, PRIVATE_DIR));
    await this.repo.ensureDir(join3(absolute2, COVERS_DIR));
    await this.writeMeta(dir, meta);
    if (layout === LAYOUT_V2) {
      for (const relative of SKELETON_DIRS) {
        await this.repo.ensureDir(join3(absolute2, ...relative.split("/")));
      }
      for (const file of await this.skeletonFiles(locale, title)) {
        const segments = file.path.split("/");
        const path = join3(absolute2, ...segments);
        if (segments.length > 1) {
          await this.repo.ensureDir(join3(absolute2, ...segments.slice(0, -1)));
        }
        if (await this.repo.stat(path) === null) await this.repo.writeText(path, file.content);
      }
    } else {
      const template = TEMPLATES[locale];
      await this.repo.ensureDir(join3(absolute2, SETTING_DIR, "lore"));
      for (const [name, content] of [
        ["outline.md", template.outline],
        ["progress.md", template.progress],
        ["character-states.md", template.characterStates]
      ]) {
        const path = join3(absolute2, SETTING_DIR, name);
        if (await this.repo.stat(path) === null) {
          await this.repo.writeText(path, content);
        }
      }
    }
    if (previous && previous.id !== dir) {
      await this.updateState((current) => {
        const oldId = previous.id;
        const sessions = { ...current.sessions };
        delete sessions[oldId];
        delete sessions[dir];
        return {
          ...current,
          sessions,
          lastBookId: current.lastBookId === oldId ? dir : current.lastBookId
        };
      });
    }
    return { book: meta, tree: await this.readTree(dir) };
  }
  async deleteBook(bookId) {
    await this.ready();
    await this.requireMeta(bookId);
    await this.repo.remove(this.bookDir(bookId));
    await this.updateState((state) => {
      if (state.lastBookId !== bookId) return state;
      const sessions = { ...state.sessions ?? {} };
      delete sessions[bookId];
      return { lastBookId: null, sessions };
    });
  }
  async createChapter(input) {
    await this.ready();
    const meta = await this.requireMeta(input.bookId);
    const scanned = await this.scanChapters(input.bookId);
    const nextNumber = scanned.reduce((max, chapter) => Math.max(max, chapter.number), 0) + 1;
    const volume = input.volume ? sanitizeVolume(input.volume) : this.defaultVolume(scanned);
    const locale = input.locale === "en" ? "en" : "zh";
    const title = input.title?.trim() || (locale === "en" ? `Chapter ${nextNumber}` : `\u7B2C${nextNumber}\u7AE0`);
    const name = chapterFileName(nextNumber, title);
    const id = `${CHAPTERS_DIR}/${volume}/${name}`;
    const absolute2 = this.absolute(input.bookId, id);
    await this.repo.ensureDir(join3(this.bookDir(input.bookId), CHAPTERS_DIR, volume));
    await this.repo.writeText(absolute2, "");
    const stat5 = await this.repo.stat(absolute2);
    await this.patchStats(input.bookId, id, {
      words: 0,
      mtimeMs: stat5?.mtimeMs ?? Date.now()
    });
    await this.writeMeta(input.bookId, { ...meta, updatedAt: iso() });
    return {
      id,
      title: parseChapterFileName(name)?.title ?? title,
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
      const absolute2 = this.absolute(input.bookId, rel);
      const current = await this.repo.readText(absolute2);
      const currentEtag = current === null ? null : hash(current);
      if (!input.force && input.etag != null && input.etag !== currentEtag) {
        throw conflict("chapter changed elsewhere", {
          etag: currentEtag,
          content: current ?? ""
        });
      }
      const changed = input.content !== (current ?? "");
      await this.repo.writeText(absolute2, input.content);
      const stat5 = await this.repo.stat(absolute2);
      const words = countWords(input.content);
      const saved = await this.patchStats(input.bookId, rel, {
        words,
        mtimeMs: stat5?.mtimeMs ?? Date.now(),
        ...changed ? { status: "draft" } : {}
      });
      const updatedAt = iso();
      await this.writeMeta(input.bookId, { ...meta, updatedAt });
      return { etag: hash(input.content), words, updatedAt, status: saved.status };
    });
  }
  async renameChapter(input) {
    await this.ready();
    const rel = assertChapterPath(input.chapterId);
    const oldName = rel.split("/").pop() ?? "";
    const parsed = parseChapterFileName(oldName);
    if (!parsed) throw invalid(`not a chapter file: ${rel}`);
    const name = chapterFileName(parsed.number, input.title);
    const nextRel = rel.replace(/[^/]+$/, name);
    const absolute2 = this.absolute(input.bookId, rel);
    if (await this.repo.stat(absolute2) === null) throw notFound(`chapter not found: ${rel}`);
    if (nextRel !== rel) {
      const target = this.absolute(input.bookId, nextRel);
      if (await this.repo.stat(target)) throw conflict(`chapter already exists: ${nextRel}`);
      await this.repo.rename(absolute2, target);
      await this.moveBeats(input.bookId, rel, nextRel);
      await this.moveStats(input.bookId, rel, nextRel);
      await this.movePublishRecord(input.bookId, rel, nextRel);
    }
    const meta = await this.requireMeta(input.bookId);
    await this.writeMeta(input.bookId, { ...meta, updatedAt: iso() });
    const stats = await this.readStats(input.bookId);
    return {
      id: nextRel,
      title: parseChapterFileName(name)?.title ?? input.title,
      number: parsed.number,
      words: stats[nextRel]?.words ?? 0,
      status: stats[nextRel]?.status ?? "draft"
    };
  }
  /** Move a chapter to another volume, then compact both volumes' numbers. */
  async moveChapter(input) {
    await this.ready();
    const rel = assertChapterPath(input.chapterId);
    const meta = await this.requireMeta(input.bookId);
    const so = await this.scanChapters(input.bookId);
    const source = so.find((chapter) => chapter.id === rel);
    if (!source) throw notFound(`chapter not found: ${rel}`);
    const target = sanitizeVolume(input.volume);
    if (target === source.volumeId) {
      const tree2 = await this.readTree(input.bookId);
      const node2 = tree2.volumes.flatMap((volume) => volume.chapters).find((chapter) => chapter.id === rel);
      if (!node2) throw notFound(`chapter not found: ${rel}`);
      return node2;
    }
    const fileName = rel.split("/").pop() ?? "";
    const nextRel = `${CHAPTERS_DIR}/${target}/${fileName}`;
    if (await this.repo.stat(this.absolute(input.bookId, nextRel)) !== null) {
      throw conflict(`chapter already exists in ${target}: ${fileName}`);
    }
    await this.repo.ensureDir(join3(this.bookDir(input.bookId), CHAPTERS_DIR, target));
    await this.repo.rename(this.absolute(input.bookId, rel), this.absolute(input.bookId, nextRel));
    await this.moveBeats(input.bookId, rel, nextRel);
    await this.moveStats(input.bookId, rel, nextRel);
    await this.movePublishRecord(input.bookId, rel, nextRel);
    await this.renumberVolume(input.bookId, target);
    if (source.volumeId.length > 0) await this.renumberVolume(input.bookId, source.volumeId);
    await this.writeMeta(input.bookId, { ...meta, updatedAt: iso() });
    const tree = await this.readTree(input.bookId);
    const node = tree.volumes.filter((volume) => volume.id === target).flatMap((volume) => volume.chapters).find((chapter) => chapter.title === source.title);
    if (!node) throw notFound(`chapter not found after move: ${nextRel}`);
    return node;
  }
  /** Renumber chapters sequentially (whole book or one volume) without touching text. */
  async renumberChapters(input) {
    await this.ready();
    const meta = await this.requireMeta(input.bookId);
    const scanned = await this.scanChapters(input.bookId);
    const volumes = new Set(scanned.map((chapter) => chapter.volumeId));
    const targets = input.volume ? [sanitizeVolume(input.volume)] : [...volumes];
    let renamed = 0;
    for (const volumeId of targets) renamed += await this.renumberVolume(input.bookId, volumeId);
    await this.writeMeta(input.bookId, { ...meta, updatedAt: iso() });
    return { renamed };
  }
  /** Swap a chapter with its neighbour inside the volume (the tree's 上移/下移). */
  /** Give a volume a display title (Chinese allowed); an empty title clears it. */
  async renameVolume(input) {
    await this.ready();
    const volume = sanitizeVolume(input.volume);
    const meta = await this.requireMeta(input.bookId);
    const titles = { ...meta.volumeTitles ?? {} };
    const title = input.title.trim().slice(0, 60);
    if (title.length === 0) delete titles[volume];
    else titles[volume] = title;
    await this.writeMeta(input.bookId, { ...meta, volumeTitles: titles, updatedAt: iso() });
    return this.readTree(input.bookId);
  }
  /**
   * Remove a volume. A volume that still holds chapters must name a `mergeInto`
   * target: deleting prose is never a side effect of tidying the structure.
   */
  async deleteVolume(input) {
    await this.ready();
    if (!input.volume.trim()) throw invalid("the ungrouped root cannot be deleted");
    const volume = sanitizeVolume(input.volume);
    const meta = await this.requireMeta(input.bookId);
    const scanned = await this.scanChapters(input.bookId);
    const inVolume = scanned.filter((chapter) => chapter.volumeId === volume);
    const target = input.mergeInto ? sanitizeVolume(input.mergeInto) : null;
    if (target === volume) throw invalid("cannot merge a volume into itself");
    if (inVolume.length > 0 && !target) {
      throw conflict(`volume still has ${inVolume.length} chapters: merge them first`);
    }
    if (target) {
      await this.repo.ensureDir(join3(this.bookDir(input.bookId), CHAPTERS_DIR, target));
      let number = scanned.filter((chapter) => chapter.volumeId === target).reduce((max, chapter) => Math.max(max, chapter.number), 0);
      for (const chapter of inVolume) {
        number += 1;
        const rel = `${CHAPTERS_DIR}/${target}/${chapterFileName(number, chapter.title)}`;
        await this.repo.rename(this.absolute(input.bookId, chapter.id), this.absolute(input.bookId, rel));
        await this.moveBeats(input.bookId, chapter.id, rel);
        await this.moveStats(input.bookId, chapter.id, rel);
        await this.movePublishRecord(input.bookId, chapter.id, rel);
      }
      await this.renumberVolume(input.bookId, target);
    }
    await this.repo.remove(join3(this.bookDir(input.bookId), CHAPTERS_DIR, volume));
    const titles = { ...meta.volumeTitles ?? {} };
    delete titles[volume];
    await this.writeMeta(input.bookId, { ...meta, volumeTitles: titles, updatedAt: iso() });
    return this.readTree(input.bookId);
  }
  /**
   * Place a chapter at an explicit position (drag & drop). `index` counts the target
   * volume's chapters *after* the chapter itself is removed, so dropping "before
   * chapter N" means the index that chapter will have afterwards.
   */
  async moveChapterTo(input) {
    await this.ready();
    const rel = assertChapterPath(input.chapterId);
    const meta = await this.requireMeta(input.bookId);
    const target = sanitizeVolume(input.volume);
    const scanned = await this.scanChapters(input.bookId);
    const source = scanned.find((chapter) => chapter.id === rel);
    if (!source) throw notFound(`chapter not found: ${rel}`);
    const inTarget = scanned.filter((chapter) => chapter.volumeId === target).sort((a, b) => a.number - b.number);
    let movedId = rel;
    if (source.volumeId !== target) {
      await this.repo.ensureDir(join3(this.bookDir(input.bookId), CHAPTERS_DIR, target));
      const number = inTarget.reduce((max, chapter) => Math.max(max, chapter.number), 0) + 1;
      movedId = `${CHAPTERS_DIR}/${target}/${chapterFileName(number, source.title)}`;
      await this.repo.rename(this.absolute(input.bookId, rel), this.absolute(input.bookId, movedId));
      await this.moveBeats(input.bookId, rel, movedId);
      await this.moveStats(input.bookId, rel, movedId);
      await this.movePublishRecord(input.bookId, rel, movedId);
    }
    const order = inTarget.map((chapter) => chapter.id).filter((id) => id !== rel);
    const at = Number.isInteger(input.index) ? Math.max(0, Math.min(order.length, input.index)) : order.length;
    order.splice(at, 0, movedId);
    await this.renumberVolumeWithOrder(input.bookId, target, order);
    if (source.volumeId !== target) await this.renumberVolume(input.bookId, source.volumeId);
    await this.writeMeta(input.bookId, { ...meta, updatedAt: iso() });
    const chapterId = `${CHAPTERS_DIR}/${target}/${chapterFileName(at + 1, source.title)}`;
    return { tree: await this.readTree(input.bookId), chapterId };
  }
  async reorderChapter(input) {
    await this.ready();
    const meta = await this.requireMeta(input.bookId);
    const rel = assertChapterPath(input.chapterId);
    const scanned = await this.scanChapters(input.bookId);
    const mine = scanned.find((chapter) => chapter.id === rel);
    if (!mine) throw notFound(`chapter not found: ${rel}`);
    const siblings = scanned.filter((chapter) => chapter.volumeId === mine.volumeId).sort((a, b) => a.number - b.number);
    const index = siblings.findIndex((chapter) => chapter.id === rel);
    const target = index + input.delta;
    if (target < 0 || target >= siblings.length) {
      const tree2 = await this.readTree(input.bookId);
      const node = tree2.volumes.flatMap((volume) => volume.chapters).find((chapter) => chapter.id === rel);
      if (!node) throw notFound(`chapter not found: ${rel}`);
      return node;
    }
    const order = siblings.slice();
    const swap = order[index];
    order[index] = order[target];
    order[target] = swap;
    await this.renumberVolumeWithOrder(
      input.bookId,
      mine.volumeId,
      order.map((chapter) => chapter.id)
    );
    await this.writeMeta(input.bookId, { ...meta, updatedAt: iso() });
    const tree = await this.readTree(input.bookId);
    const list2 = tree.volumes.filter((volume) => volume.id === mine.volumeId).flatMap((volume) => volume.chapters);
    const moved = list2[target];
    if (!moved) throw notFound(`chapter not found after reorder: ${rel}`);
    return moved;
  }
  async renumberVolume(bookId, volumeId) {
    const scanned = await this.scanChapters(bookId);
    const order = scanned.filter((chapter) => chapter.volumeId === volumeId).sort((a, b) => a.number - b.number).map((chapter) => chapter.id);
    return this.renumberVolumeWithOrder(bookId, volumeId, order);
  }
  /**
   * Two-phase rename (temp name, then final name) so a number that shifts onto an
   * occupied file never collides mid-way. `order` decides who becomes ch-0001.
   */
  async renumberVolumeWithOrder(bookId, volumeId, order) {
    const scanned = await this.scanChapters(bookId);
    const byId = new Map(scanned.map((chapter) => [chapter.id, chapter]));
    const plans = order.map((id, index) => {
      const chapter = byId.get(id);
      if (!chapter) return null;
      const target = `${CHAPTERS_DIR}/${volumeId}/${chapterFileName(index + 1, chapter.title)}`;
      return { from: chapter.id, to: target };
    }).filter((plan) => plan !== null).filter((plan) => plan.from !== plan.to);
    if (plans.length === 0) return 0;
    const stamp = Date.now().toString(36);
    const temps = plans.map((plan, index) => ({
      ...plan,
      temp: `${plan.from}.renumber-${stamp}-${index}`
    }));
    for (const plan of temps) {
      await this.repo.rename(this.absolute(bookId, plan.from), this.absolute(bookId, plan.temp));
      await this.moveBeats(bookId, plan.from, plan.temp);
      await this.moveStats(bookId, plan.from, plan.temp);
      await this.movePublishRecord(bookId, plan.from, plan.temp);
    }
    for (const plan of temps) {
      await this.repo.rename(this.absolute(bookId, plan.temp), this.absolute(bookId, plan.to));
      await this.moveBeats(bookId, plan.temp, plan.to);
      await this.moveStats(bookId, plan.temp, plan.to);
      await this.movePublishRecord(bookId, plan.temp, plan.to);
    }
    return plans.length;
  }
  async deleteChapter(input) {
    await this.ready();
    const rel = assertChapterPath(input.chapterId);
    const absolute2 = this.absolute(input.bookId, rel);
    if (await this.repo.stat(absolute2) === null) throw notFound(`chapter not found: ${rel}`);
    const meta = await this.requireMeta(input.bookId);
    await this.repo.remove(absolute2);
    await this.repo.remove(this.absolute(input.bookId, beatsPath(rel, bookLayout(meta)))).catch(() => void 0);
    const stats = await this.readStats(input.bookId);
    delete stats[rel];
    await this.writeStats(input.bookId, stats);
    await this.retirePublishRecord(input.bookId, rel);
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
  /* -------------------------------- publish -------------------------------- */
  publishPath(bookId) {
    return join3(this.bookDir(bookId), PUBLISH_FILE);
  }
  async readPublish(bookId) {
    await this.requireMeta(bookId);
    const raw = await this.repo.readText(this.publishPath(bookId));
    if (raw === null) return defaultPublishDoc(/* @__PURE__ */ new Date());
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw invalid("publish.json \u4E0D\u662F\u6709\u6548\u7684 JSON");
    }
    return normalizePublishDoc(parsed, /* @__PURE__ */ new Date());
  }
  async writePublish(bookId, doc) {
    await this.repo.writeText(this.publishPath(bookId), `${JSON.stringify(doc, null, 2)}
`);
  }
  publishChapters(tree) {
    return tree.volumes.flatMap(
      (volume) => volume.chapters.map((chapter) => ({
        id: chapter.id,
        title: chapter.title,
        words: chapter.words,
        status: chapter.status
      }))
    );
  }
  newPublishRecord(now) {
    return {
      state: "ready",
      pinned: false,
      plannedAt: null,
      uploadBy: null,
      uploadedAt: null,
      scheduledAt: null,
      publishedAt: null,
      platformChapterId: null,
      platformUrl: null,
      reason: null,
      contentHash: null,
      titleOverride: null,
      note: "",
      updatedAt: now.toISOString()
    };
  }
  async publishTextOf(bookId, chapterId, title) {
    const content = await this.repo.readText(this.absolute(bookId, chapterId)) ?? "";
    const parsed = publishText(content);
    return {
      body: parsed.body,
      warnings: parsed.warnings,
      hash: hashPublishText(title, parsed.body)
    };
  }
  async publishViewLocked(bookId, options) {
    const doc = await this.readPublish(bookId);
    const tree = await this.readTree(bookId);
    const stats = await this.readStats(bookId);
    const chapters = this.publishChapters(tree);
    const byId = new Map(chapters.map((chapter) => [chapter.id, chapter]));
    const now = /* @__PURE__ */ new Date();
    const queue = [];
    const ledger = [];
    const attention = {
      due: [],
      today: [],
      late: [],
      awaiting: [],
      stale: [],
      blocked: [],
      orphan: []
    };
    const pushUnique = (target, value) => {
      if (!target.includes(value)) target.push(value);
    };
    for (const [chapterId, record2] of Object.entries(doc.chapters)) {
      const chapter = byId.get(chapterId);
      if (!chapter) {
        attention.orphan.push(chapterId);
        ledger.push({
          chapterId,
          title: parseChapterFileName(chapterId.split("/").pop() ?? "")?.title ?? chapterId,
          state: record2.state,
          plannedAt: record2.plannedAt,
          uploadedAt: record2.uploadedAt,
          scheduledAt: record2.scheduledAt,
          publishedAt: record2.publishedAt,
          platformUrl: record2.platformUrl,
          retired: false,
          flags: ["orphan"]
        });
        continue;
      }
      const title = record2.titleOverride ?? chapter.title;
      const publishedAt = record2.publishedAt ? new Date(record2.publishedAt).getTime() : Number.NaN;
      const changedAfterPublish = record2.state === "published" && Number.isFinite(publishedAt) && (stats[chapterId]?.mtimeMs ?? 0) > publishedAt - 6e4;
      const inspectText = record2.state === "ready" || record2.state === "uploaded" || record2.state === "scheduled" || changedAfterPublish;
      const text4 = inspectText ? await this.publishTextOf(bookId, chapterId, title) : null;
      const stale = text4 !== null && (record2.state === "uploaded" || record2.state === "scheduled" || record2.state === "published") && record2.contentHash !== null && record2.contentHash !== text4.hash;
      const flags = flagsOf({
        record: record2,
        chapterStatus: chapter.status,
        words: chapter.words,
        title,
        stale,
        hasImages: text4?.warnings.some((warning) => warning.startsWith("\u56FE\u7247")) ?? false,
        now,
        rules: doc.rules
      });
      const item = {
        chapterId,
        title,
        words: chapter.words,
        state: record2.state,
        plannedAt: record2.plannedAt,
        uploadBy: record2.uploadBy,
        note: record2.note,
        reason: record2.reason,
        flags
      };
      if (record2.state !== "published" && record2.state !== "skipped") queue.push(item);
      ledger.push({
        chapterId,
        title,
        state: record2.state,
        plannedAt: record2.plannedAt,
        uploadedAt: record2.uploadedAt,
        scheduledAt: record2.scheduledAt,
        publishedAt: record2.publishedAt,
        platformUrl: record2.platformUrl,
        retired: false,
        flags
      });
      if (flags.includes("late")) pushUnique(attention.late, chapterId);
      if (flags.includes("awaiting-confirm")) pushUnique(attention.awaiting, chapterId);
      if (flags.includes("stale")) pushUnique(attention.stale, chapterId);
      if (record2.state === "blocked") pushUnique(attention.blocked, chapterId);
      if (record2.state === "ready") {
        const uploadBy = record2.uploadBy ? new Date(record2.uploadBy).getTime() : Number.NaN;
        if (Number.isFinite(uploadBy) && uploadBy <= now.getTime()) pushUnique(attention.due, chapterId);
        else if (Number.isFinite(uploadBy) && uploadBy <= now.getTime() + 864e5) {
          pushUnique(attention.today, chapterId);
        }
      }
    }
    for (const [chapterId, record2] of Object.entries(doc.retired)) {
      ledger.push({
        chapterId,
        title: parseChapterFileName(chapterId.split("/").pop() ?? "")?.title ?? chapterId,
        state: record2.state,
        plannedAt: record2.plannedAt,
        uploadedAt: record2.uploadedAt,
        scheduledAt: record2.scheduledAt,
        publishedAt: record2.publishedAt,
        platformUrl: record2.platformUrl,
        retired: true,
        flags: ["orphan"]
      });
    }
    const attentionRank = (item) => item.state === "blocked" || item.flags.some((flag2) => flag2 === "late" || flag2 === "awaiting-confirm" || flag2 === "stale" || flag2 === "draft-again") ? 0 : 1;
    queue.sort((left, right) => {
      const rank = attentionRank(left) - attentionRank(right);
      if (rank !== 0) return rank;
      return (left.plannedAt ?? "9999").localeCompare(right.plannedAt ?? "9999");
    });
    ledger.sort(
      (left, right) => (right.publishedAt ?? right.plannedAt ?? "").localeCompare(left.publishedAt ?? left.plannedAt ?? "")
    );
    return {
      revision: doc.revision,
      plan: doc.plan,
      platformBook: doc.platformBook,
      rules: doc.rules,
      queue: queue.slice(0, 100),
      ledger: ledger.slice(0, 200),
      log: doc.log.slice(-50),
      buffer: publishBuffer(doc, now),
      attention,
      readiness: readinessOf(tree.book, doc.platformBook),
      reminder: {
        available: options.scheduleAvailable === true,
        enabled: doc.reminder.enabled,
        time: doc.reminder.time,
        scheduleId: doc.reminder.scheduleId
      }
    };
  }
  /** The publish desk's read: plan, queue, ledger, warnings and readiness. */
  async publishView(bookId, options = {}) {
    await this.ready();
    return this.publishViewLocked(bookId, options);
  }
  async publishLock(bookId, run2) {
    return this.withLock(`publish\0${bookId}`, run2);
  }
  async savePublishPlan(input) {
    await this.ready();
    return this.publishLock(input.bookId, async () => {
      const doc = await this.readPublish(input.bookId);
      if (input.expectedRevision !== void 0 && input.expectedRevision !== doc.revision) {
        throw conflict("\u53D1\u5E03\u8BA1\u5212\u5728\u522B\u5904\u6539\u8FC7\u4E86", { revision: doc.revision });
      }
      const plan = normalizePlan(input.plan, doc.plan);
      let next = { ...doc, plan, revision: doc.revision + 1 };
      if (plan.enabled) {
        const tree = await this.readTree(input.bookId);
        next = applyPublishPlan(next, this.publishChapters(tree), /* @__PURE__ */ new Date()).doc;
      }
      await this.writePublish(input.bookId, next);
      return this.publishViewLocked(input.bookId, {});
    });
  }
  async savePublishPlatform(input) {
    await this.ready();
    return this.publishLock(input.bookId, async () => {
      const doc = await this.readPublish(input.bookId);
      if (input.expectedRevision !== void 0 && input.expectedRevision !== doc.revision) {
        throw conflict("\u5E73\u53F0\u4FE1\u606F\u5728\u522B\u5904\u6539\u8FC7\u4E86", { revision: doc.revision });
      }
      const next = {
        ...doc,
        platformBook: normalizePlatformBook(input.platformBook, doc.platformBook),
        rules: normalizeRules(input.rules, doc.rules),
        revision: doc.revision + 1
      };
      await this.writePublish(input.bookId, next);
      return this.publishViewLocked(input.bookId, {});
    });
  }
  async setPublishState(input) {
    await this.ready();
    return this.publishLock(input.bookId, async () => {
      const doc = await this.readPublish(input.bookId);
      if (input.expectedRevision !== void 0 && input.expectedRevision !== doc.revision) {
        throw conflict("\u53D1\u5E03\u53F0\u8D26\u5728\u522B\u5904\u6539\u8FC7\u4E86", { revision: doc.revision });
      }
      const tree = await this.readTree(input.bookId);
      const chapter = this.publishChapters(tree).find((item) => item.id === input.chapterId);
      if (!chapter) throw notFound(`chapter not found: ${input.chapterId}`);
      const record2 = doc.chapters[input.chapterId];
      if (!record2) throw notFound("chapter is not in the publish queue");
      const title = record2.titleOverride ?? chapter.title;
      const text4 = await this.publishTextOf(input.bookId, input.chapterId, title);
      const nextRecord = applyPublishTransition({
        record: record2,
        to: input.to,
        now: /* @__PURE__ */ new Date(),
        hash: text4.hash,
        ...input.reason === void 0 ? {} : { reason: input.reason },
        ...input.reset === void 0 ? {} : { reset: input.reset },
        ...input.platformChapterId === void 0 ? {} : { platformChapterId: input.platformChapterId },
        ...input.platformUrl === void 0 ? {} : { platformUrl: input.platformUrl },
        ...input.scheduledAt === void 0 ? {} : { scheduledAt: input.scheduledAt },
        ...input.publishedAt === void 0 ? {} : { publishedAt: input.publishedAt }
      });
      const next = pushPublishLog(
        { ...doc, chapters: { ...doc.chapters, [input.chapterId]: nextRecord }, revision: doc.revision + 1 },
        {
          at: iso(),
          chapterId: input.chapterId,
          action: input.to,
          detail: input.reason ?? ""
        }
      );
      await this.writePublish(input.bookId, next);
      return this.publishViewLocked(input.bookId, {});
    });
  }
  async setPublishChapterPlan(input) {
    await this.ready();
    return this.publishLock(input.bookId, async () => {
      const doc = await this.readPublish(input.bookId);
      if (input.expectedRevision !== void 0 && input.expectedRevision !== doc.revision) {
        throw conflict("\u53D1\u5E03\u53F0\u8D26\u5728\u522B\u5904\u6539\u8FC7\u4E86", { revision: doc.revision });
      }
      const record2 = doc.chapters[input.chapterId];
      if (!record2) throw notFound("chapter is not in the publish queue");
      const next = { ...record2, updatedAt: iso() };
      if (input.plannedAt !== void 0) {
        if (input.plannedAt === null) {
          next.pinned = false;
          next.plannedAt = null;
          next.uploadBy = null;
        } else {
          const at = new Date(input.plannedAt);
          if (!Number.isFinite(at.getTime())) throw invalid("plannedAt must be a valid time");
          next.pinned = true;
          next.plannedAt = at.toISOString();
          next.uploadBy = new Date(at.getTime() - doc.plan.leadHours * 36e5).toISOString();
        }
      }
      if (input.titleOverride !== void 0) {
        next.titleOverride = input.titleOverride === null ? null : input.titleOverride.trim().slice(0, 200) || null;
      }
      if (input.note !== void 0) next.note = input.note.slice(0, 2e3);
      const updated = pushPublishLog(
        { ...doc, chapters: { ...doc.chapters, [input.chapterId]: next }, revision: doc.revision + 1 },
        { at: iso(), chapterId: input.chapterId, action: "planned", detail: "" }
      );
      await this.writePublish(input.bookId, updated);
      return this.publishViewLocked(input.bookId, {});
    });
  }
  async addPublishQueue(input) {
    await this.ready();
    return this.publishLock(input.bookId, async () => {
      const doc = await this.readPublish(input.bookId);
      if (input.expectedRevision !== void 0 && input.expectedRevision !== doc.revision) {
        throw conflict("\u53D1\u5E03\u53F0\u8D26\u5728\u522B\u5904\u6539\u8FC7\u4E86", { revision: doc.revision });
      }
      const tree = await this.readTree(input.bookId);
      const byId = new Map(this.publishChapters(tree).map((chapter) => [chapter.id, chapter]));
      const chapters = { ...doc.chapters };
      for (const chapterId of input.chapterIds) {
        const chapter = byId.get(chapterId);
        if (!chapter) throw notFound(`chapter not found: ${chapterId}`);
        if (chapter.status !== "done") throw invalid(`chapter is not done: ${chapterId}`);
        const existing = chapters[chapterId];
        if (existing?.state === "published") throw conflict("chapter is already published");
        if (existing && existing.state !== "blocked" && existing.state !== "skipped") continue;
        chapters[chapterId] = this.newPublishRecord(/* @__PURE__ */ new Date());
      }
      let next = { ...doc, chapters, revision: doc.revision + 1 };
      if (next.plan.enabled) {
        next = applyPublishPlan(next, this.publishChapters(tree), /* @__PURE__ */ new Date()).doc;
      }
      await this.writePublish(input.bookId, next);
      return this.publishViewLocked(input.bookId, {});
    });
  }
  async reflowPublish(input) {
    await this.ready();
    return this.publishLock(input.bookId, async () => {
      const doc = await this.readPublish(input.bookId);
      if (input.expectedRevision !== void 0 && input.expectedRevision !== doc.revision) {
        throw conflict("\u53D1\u5E03\u8BA1\u5212\u5728\u522B\u5904\u6539\u8FC7\u4E86", { revision: doc.revision });
      }
      const tree = await this.readTree(input.bookId);
      const result = applyPublishPlan(doc, this.publishChapters(tree), /* @__PURE__ */ new Date());
      const next = pushPublishLog(
        { ...result.doc, revision: doc.revision + 1 },
        { at: iso(), chapterId: "", action: "reflow", detail: `${result.moved} chapters` }
      );
      await this.writePublish(input.bookId, next);
      return {
        view: await this.publishViewLocked(input.bookId, {}),
        previous: result.previous,
        moved: result.moved
      };
    });
  }
  async buildPublishPack(input) {
    await this.ready();
    const doc = await this.readPublish(input.bookId);
    const tree = await this.readTree(input.bookId);
    const byId = new Map(this.publishChapters(tree).map((chapter) => [chapter.id, chapter]));
    const now = /* @__PURE__ */ new Date();
    const explicit = (input.chapterIds ?? []).filter(
      (chapterId) => doc.chapters[chapterId] !== void 0 && byId.has(chapterId)
    );
    let ids = explicit;
    if (explicit.length === 0 && (input.chapterIds?.length ?? 0) > 0) {
      throw invalid("\u6240\u9009\u7AE0\u8282\u5DF2\u4E0D\u5728\u4E66\u4E2D");
    }
    if (ids.length === 0) {
      ids = Object.entries(doc.chapters).filter(([, record2]) => record2.state === "ready").filter(([, record2]) => {
        const uploadBy = record2.uploadBy ? new Date(record2.uploadBy).getTime() : Number.NaN;
        return Number.isFinite(uploadBy) && uploadBy <= now.getTime() + 864e5;
      }).sort(
        ([, left], [, right]) => (left.plannedAt ?? "").localeCompare(right.plannedAt ?? "")
      ).map(([chapterId]) => chapterId);
    }
    if (ids.length === 0) {
      ids = Object.entries(doc.chapters).filter(([, record2]) => record2.state === "ready").sort(
        ([, left], [, right]) => (left.plannedAt ?? "").localeCompare(right.plannedAt ?? "")
      ).slice(0, 3).map(([chapterId]) => chapterId);
    }
    if (ids.length === 0) throw invalid("\u6CA1\u6709\u53EF\u53D1\u5E03\u7684\u7AE0\u8282");
    if (ids.length > PUBLISH_PACK_MAX_CHAPTERS) {
      throw limitExceeded(`\u4E00\u6B21\u6700\u591A\u751F\u6210 ${PUBLISH_PACK_MAX_CHAPTERS} \u7AE0`);
    }
    const files = [];
    const warnings = [];
    let bytes = 0;
    for (const chapterId of ids) {
      const chapter = byId.get(chapterId);
      const record2 = doc.chapters[chapterId];
      if (!chapter || !record2) continue;
      const title = record2.titleOverride ?? chapter.title;
      const text4 = await this.publishTextOf(input.bookId, chapterId, title);
      const chapterWarnings = [...text4.warnings];
      if (chapter.words < doc.rules.minWords) chapterWarnings.push(`\u5B57\u6570\u4F4E\u4E8E ${doc.rules.minWords}`);
      if (title.length > doc.rules.titleMax) chapterWarnings.push(`\u6807\u9898\u8D85\u8FC7 ${doc.rules.titleMax} \u5B57`);
      if (chapter.status === "draft") chapterWarnings.push("\u7AE0\u8282\u8FD8\u662F\u8349\u7A3F");
      bytes += new TextEncoder().encode(text4.body).length;
      if (bytes > PUBLISH_PACK_MAX_BYTES) throw limitExceeded("\u53D1\u5E03\u5305\u8D85\u8FC7 8 MiB\uFF0C\u8BF7\u5206\u6279");
      files.push({ chapterId, title, body: text4.body, words: chapter.words, warnings: chapterWarnings });
      warnings.push(...chapterWarnings);
    }
    return {
      book: {
        title: doc.platformBook.overrides.title ?? tree.book.title,
        author: tree.book.author,
        summary: doc.platformBook.overrides.summary ?? tree.book.summary,
        category: doc.platformBook.category,
        tags: doc.platformBook.platformTags
      },
      files,
      warnings: [...new Set(warnings)],
      generatedAt: now.toISOString()
    };
  }
  async savePublishReminder(input) {
    await this.ready();
    return this.publishLock(input.bookId, async () => {
      const doc = await this.readPublish(input.bookId);
      const next = {
        ...doc,
        reminder: {
          enabled: input.enabled,
          time: input.time && /^([01]\d|2[0-3]):[0-5]\d$/.test(input.time) ? input.time : doc.reminder.time,
          scheduleId: input.scheduleId === void 0 ? doc.reminder.scheduleId : input.scheduleId || null
        },
        revision: doc.revision + 1
      };
      await this.writePublish(input.bookId, next);
      return this.publishViewLocked(input.bookId, {});
    });
  }
  /** Keep the ledger with the chapter when the file moves; best-effort by design. */
  async movePublishRecord(bookId, from, to) {
    if (from === to) return;
    await this.publishLock(bookId, async () => {
      try {
        const raw = await this.repo.readText(this.publishPath(bookId));
        if (raw === null) return;
        const doc = normalizePublishDoc(JSON.parse(raw), /* @__PURE__ */ new Date());
        const record2 = doc.chapters[from];
        if (!record2) return;
        const chapters = { ...doc.chapters };
        delete chapters[from];
        chapters[to] = { ...record2, updatedAt: iso() };
        await this.writePublish(bookId, { ...doc, chapters, revision: doc.revision + 1 });
      } catch {
      }
    });
  }
  /** Retire a deleted chapter's record instead of erasing its platform history. */
  async retirePublishRecord(bookId, chapterId) {
    await this.publishLock(bookId, async () => {
      try {
        const raw = await this.repo.readText(this.publishPath(bookId));
        if (raw === null) return;
        const doc = normalizePublishDoc(JSON.parse(raw), /* @__PURE__ */ new Date());
        const record2 = doc.chapters[chapterId];
        if (!record2) return;
        const chapters = { ...doc.chapters };
        delete chapters[chapterId];
        await this.writePublish(bookId, {
          ...doc,
          chapters,
          retired: {
            ...doc.retired,
            [chapterId]: { ...record2, retiredAt: iso(), retiredReason: "chapter-deleted" }
          },
          revision: doc.revision + 1
        });
      } catch {
      }
    });
  }
  /* ------------------------------- analysis -------------------------------- */
  /** Narrow an untrusted layer name from a request body. */
  analysisLayerOf(layer) {
    if (!isAnalysisLayer(layer)) throw invalid(`unknown analysis layer: ${String(layer)}`);
    return layer;
  }
  /**
   * Read `manifest.json` and drop entries for chapters that no longer exist.
   *
   * A renamed chapter gets a new id, so its old card can never be matched again;
   * pruning on read keeps the file from growing without bound. A corrupt file is
   * treated as "never analyzed": the cost is re-reading, never a wrong merge.
   */
  async readAnalysisManifest(bookId, chapters) {
    const raw = await this.repo.readText(this.absolute(bookId, ANALYSIS_MANIFEST_FILE));
    let manifest = { version: 1, chapters: {}, coverage: {} };
    if (raw !== null) {
      try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          const extracts = {};
          for (const [id, card] of Object.entries(parsed.chapters ?? {})) {
            if (!card || typeof card !== "object") continue;
            if (typeof card.hash !== "string") continue;
            if (card.depth !== "standard" && card.depth !== "deep") continue;
            extracts[id] = {
              hash: card.hash,
              depth: card.depth,
              runId: typeof card.runId === "string" ? card.runId : "",
              at: typeof card.at === "string" ? card.at : ""
            };
          }
          const coverage = {};
          for (const layer of ANALYSIS_LAYERS) {
            const entry = parsed.coverage?.[layer];
            if (!entry || typeof entry !== "object") continue;
            const applied = {};
            for (const [id, hash2] of Object.entries(entry.chapters ?? {})) {
              if (typeof hash2 === "string") applied[id] = hash2;
            }
            coverage[layer] = {
              chapters: applied,
              updatedAt: typeof entry.updatedAt === "string" ? entry.updatedAt : ""
            };
          }
          manifest = { version: 1, chapters: extracts, coverage };
        }
      } catch {
      }
    }
    const known = new Set(chapters.map((chapter) => chapter.id));
    for (const id of Object.keys(manifest.chapters)) {
      if (!known.has(id)) delete manifest.chapters[id];
    }
    for (const layer of ANALYSIS_LAYERS) {
      const entry = manifest.coverage[layer];
      if (!entry) continue;
      for (const id of Object.keys(entry.chapters)) {
        if (!known.has(id)) delete entry.chapters[id];
      }
    }
    return manifest;
  }
  async writeAnalysisManifest(bookId, manifest) {
    await this.repo.ensureDir(this.absolute(bookId, ANALYSIS_DIR));
    await this.repo.writeText(
      this.absolute(bookId, ANALYSIS_MANIFEST_FILE),
      `${JSON.stringify(manifest, null, 2)}
`
    );
  }
  /** Every chapter with its content hash, in reading order. */
  async analysisChapters(bookId) {
    const meta = await this.requireMeta(bookId);
    const tree = await this.readTree(bookId);
    const chapters = [];
    for (const volume of tree.volumes) {
      for (const chapter of volume.chapters) {
        const content = await this.repo.readText(this.absolute(bookId, chapter.id)) ?? "";
        chapters.push({
          id: chapter.id,
          hash: createHash4("sha256").update(content).digest("hex"),
          words: chapter.words,
          volume: volume.id,
          title: chapter.title,
          content
        });
      }
    }
    return { chapters, layout: bookLayout(meta) };
  }
  /** Chapter id → its beats path, only for the chapters whose beats file exists. */
  async beatsIndex(bookId, layout, chapters) {
    const found = {};
    for (const chapter of chapters) {
      const path = beatsPath(chapter.id, layout);
      const stat5 = await this.repo.stat(this.absolute(bookId, path));
      if (stat5?.type === "file") found[chapter.id] = path;
    }
    return found;
  }
  /** Runs on disk, newest first. */
  async listAnalysisRuns(bookId) {
    const root = this.absolute(bookId, ANALYSIS_RUNS_DIR);
    const entries = await this.repo.listDir(root).catch(() => []);
    const runs = [];
    for (const entry of entries) {
      if (entry.type !== "directory") continue;
      const raw = await this.repo.readText(join3(root, entry.name, ANALYSIS_RUN_META));
      if (raw === null) continue;
      try {
        const parsed = JSON.parse(raw);
        if (typeof parsed.runId !== "string" || parsed.runId !== entry.name) continue;
        if (!isAnalysisLayer(parsed.layer)) continue;
        if (!Array.isArray(parsed.chapters)) continue;
        runs.push({
          runId: parsed.runId,
          sessionId: typeof parsed.sessionId === "string" ? parsed.sessionId : "",
          layer: parsed.layer,
          volume: typeof parsed.volume === "string" ? parsed.volume : null,
          depth: parsed.depth === "deep" ? "deep" : "standard",
          overwriteBeats: parsed.overwriteBeats === true,
          chapters: parsed.chapters.filter(
            (chapter) => Boolean(chapter) && typeof chapter.id === "string" && typeof chapter.hash === "string"
          ),
          createdAt: typeof parsed.createdAt === "string" ? parsed.createdAt : "",
          turnEndedAt: typeof parsed.turnEndedAt === "string" ? parsed.turnEndedAt : null,
          cancelledAt: typeof parsed.cancelledAt === "string" ? parsed.cancelledAt : null
        });
      } catch {
      }
    }
    return runs.sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  }
  async writeAnalysisRun(bookId, run2) {
    const path = `${analysisRunRelPath(run2.runId)}/${ANALYSIS_RUN_META}`;
    await this.repo.writeText(this.absolute(bookId, path), `${JSON.stringify(run2, null, 2)}
`);
  }
  /** Derived from the files on disk, never stored (design §4.3). */
  async runState(bookId, run2) {
    if (run2.cancelledAt !== null) return "cancelled";
    const report = await this.repo.stat(
      this.absolute(bookId, `${analysisRunRelPath(run2.runId)}/${ANALYSIS_REPORT}`)
    );
    if (report?.type === "file") return "ready";
    return run2.turnEndedAt !== null ? "interrupted" : "running";
  }
  async readAnalysisReport(bookId, runId) {
    return this.repo.readText(
      this.absolute(bookId, `${analysisRunRelPath(runId)}/${ANALYSIS_REPORT}`)
    );
  }
  /** Staged documents of one run, relative to the layer root (`cast/char-0001.md`). */
  async walkStaged(bookId, runId) {
    const root = this.absolute(bookId, `${analysisRunRelPath(runId)}/${ANALYSIS_STAGED_DIR}`);
    const found = [];
    const walk2 = async (relative) => {
      const entries = await this.repo.listDir(
        relative.length === 0 ? root : join3(root, ...relative.split("/"))
      ).catch(() => []);
      for (const entry of entries) {
        const next = relative.length === 0 ? entry.name : `${relative}/${entry.name}`;
        if (entry.type === "directory") await walk2(next);
        else if (next.toLowerCase().endsWith(".md")) found.push(next);
      }
    };
    await walk2("");
    return found.sort();
  }
  /** Where a staged document may land: a v2 layer document, or a beats file. */
  targetPathIsValid(path, layer) {
    if (path.length === 0 || path.includes("\\") || path.includes("..")) return false;
    if (path.startsWith("/")) return false;
    if (!path.toLowerCase().endsWith(".md")) return false;
    if (layer === "beats") return path.startsWith(`${beatsDir(LAYOUT_V2)}/`);
    try {
      assertDocPath(path);
      return true;
    } catch {
      return false;
    }
  }
  /** What applying this run would do, one row per staged document. */
  async stagedFiles(bookId, run2) {
    const rows = [];
    for (const path of await this.walkStaged(bookId, run2.runId)) {
      const staged = await this.repo.readText(
        this.absolute(bookId, analysisStagedRelPath(run2.runId, path))
      ) ?? "";
      if (staged.trim().length === 0) {
        rows.push({ path, kind: "skip", added: 0, removed: 0 });
        continue;
      }
      if (!this.targetPathIsValid(path, run2.layer)) {
        rows.push({ path, kind: "invalid", added: 0, removed: 0 });
        continue;
      }
      const target = await this.repo.readText(this.absolute(bookId, path)) ?? "";
      const merged = spliceAutoRegion(target, staged);
      rows.push({
        path,
        kind: merged.kind === "create" ? "create" : merged.kind,
        added: merged.added,
        removed: merged.removed
      });
    }
    return rows;
  }
  /**
   * Where this chapter's card is, accepting the older `extract/chapters/…` spelling.
   *
   * The skill says "mirror the chapter path", and the first runs fairly read that as
   * including the leading `chapters/`. The host's canonical path drops it; both are
   * accepted so a run in progress is never reported as "0 cards" while cards sit on
   * disk. New runs migrate the old spelling (see `migrateExtractCards`).
   */
  async extractCardPath(bookId, chapterId) {
    for (const path of [analysisExtractRelPath(chapterId), `${ANALYSIS_EXTRACT_DIR}/${chapterId}`]) {
      const stat5 = await this.repo.stat(this.absolute(bookId, path));
      if (stat5?.type === "file") return path;
    }
    return null;
  }
  /** Move cards written under `extract/chapters/…` to the canonical path. */
  async migrateExtractCards(bookId, chapterIds) {
    for (const chapterId of chapterIds) {
      const legacy = `${ANALYSIS_EXTRACT_DIR}/${chapterId}`;
      const canonical = analysisExtractRelPath(chapterId);
      const from = this.absolute(bookId, legacy);
      if ((await this.repo.stat(from))?.type !== "file") continue;
      if ((await this.repo.stat(this.absolute(bookId, canonical)))?.type === "file") continue;
      const parent = canonical.split("/").slice(0, -1).join("/");
      await this.repo.ensureDir(join3(this.bookDir(bookId), parent));
      await this.repo.rename(from, this.absolute(bookId, canonical));
    }
  }
  /**
   * Record the cards this run has produced so far.
   *
   * The Agent writes cards; the Host only checks that the file exists and that the
   * frozen hash still matches. Without this the next run would re-read chapters it
   * already read — and a cancelled run's cards would be wasted.
   */
  async reconcileCards(bookId, run2, manifest) {
    let dirty = false;
    for (const chapter of run2.chapters) {
      if (await this.extractCardPath(bookId, chapter.id) === null) continue;
      const card = manifest.chapters[chapter.id];
      const usable = card !== void 0 && card.hash === chapter.hash && (run2.depth === "standard" || card.depth === "deep");
      if (usable) continue;
      manifest.chapters[chapter.id] = {
        hash: chapter.hash,
        depth: run2.depth,
        runId: run2.runId,
        at: iso()
      };
      dirty = true;
    }
    if (dirty) await this.writeAnalysisManifest(bookId, manifest);
    return manifest;
  }
  /** Per-layer progress for the tab header and the disabled state of 「识别」. */
  async analysisCoverage(bookId) {
    await this.ready();
    const meta = await this.requireMeta(bookId);
    if (bookLayout(meta) !== LAYOUT_V2) return { layers: [] };
    const { chapters, layout } = await this.analysisChapters(bookId);
    const manifest = await this.readAnalysisManifest(bookId, chapters);
    const beats = await this.beatsIndex(bookId, layout, chapters);
    return {
      layers: ANALYSIS_LAYERS.map((layer) => ({
        layer,
        ...coverageOf(chapters, manifest, layer, beats),
        updatedAt: manifest.coverage[layer]?.updatedAt ?? null
      }))
    };
  }
  /**
   * Freeze one batch and prepare the run directory.
   *
   * The chapters are copied into the run so that editing the manuscript while the
   * pass runs cannot mix two versions into one batch; the hashes recorded here are
   * what the next run compares against.
   */
  async startAnalysis(bookId, input) {
    await this.ready();
    const meta = await this.requireMeta(bookId);
    if (bookLayout(meta) !== LAYOUT_V2) throw invalid("this book uses the v1 layout");
    const layer = this.analysisLayerOf(input.layer);
    const depth = input.depth === "deep" ? "deep" : "standard";
    const volume = input.volume?.trim() ? input.volume.trim() : null;
    for (const existing of await this.listAnalysisRuns(bookId)) {
      if (await this.runState(bookId, existing) !== "cancelled") {
        throw conflict("another analysis run is still open");
      }
    }
    const { chapters, layout } = await this.analysisChapters(bookId);
    await this.migrateExtractCards(bookId, chapters.map((chapter) => chapter.id));
    const manifest = await this.readAnalysisManifest(bookId, chapters);
    const beats = await this.beatsIndex(bookId, layout, chapters);
    const scope = scopeBatch({
      chapters,
      extracts: manifest.chapters,
      coverage: manifest.coverage[layer]?.chapters ?? {},
      beats,
      layer,
      volume,
      depth,
      overwriteBeats: input.overwriteBeats === true
    });
    if (scope.batch.length === 0) throw invalid("nothing to analyze");
    const byId = new Map(chapters.map((chapter) => [chapter.id, chapter]));
    const picked = scope.batch.map((entry) => byId.get(entry.id)).filter(Boolean);
    const runId = nextAnalysisRunId();
    const run2 = {
      runId,
      sessionId: input.sessionId,
      layer,
      volume,
      depth,
      overwriteBeats: input.overwriteBeats === true,
      chapters: picked.map((chapter) => ({
        id: chapter.id,
        hash: chapter.hash,
        words: chapter.words
      })),
      createdAt: iso(),
      turnEndedAt: null,
      cancelledAt: null
    };
    await this.repo.ensureDir(this.absolute(bookId, analysisRunRelPath(runId)));
    await this.repo.ensureDir(
      this.absolute(bookId, `${analysisRunRelPath(runId)}/${ANALYSIS_SNAPSHOT_DIR}`)
    );
    await this.repo.ensureDir(
      this.absolute(bookId, `${analysisRunRelPath(runId)}/${ANALYSIS_STAGED_DIR}`)
    );
    await this.writeAnalysisRun(bookId, run2);
    const pending = [];
    for (const chapter of picked) {
      const snapshot = analysisSnapshotRelPath(runId, chapter.id);
      const snapshotDir = snapshot.split("/").slice(0, -1).join("/");
      await this.repo.ensureDir(join3(this.bookDir(bookId), snapshotDir));
      await this.repo.writeText(this.absolute(bookId, snapshot), chapter.content);
      if (!scope.extract.includes(chapter.id)) continue;
      pending.push(
        [chapter.id, chapter.title, String(chapter.words), snapshot].join("	")
      );
    }
    await this.repo.writeText(
      this.absolute(bookId, `${analysisRunRelPath(runId)}/${ANALYSIS_PENDING}`),
      `${pending.join("\n")}${pending.length > 0 ? "\n" : ""}`
    );
    return { run: run2, extract: scope.extract, reuse: scope.reuse };
  }
  /** Everything the panel needs to draw the run: state, progress, staged rows, report. */
  async analysisStatus(bookId) {
    await this.ready();
    const meta = await this.requireMeta(bookId);
    const empty = {
      runId: null,
      sessionId: null,
      layer: null,
      depth: null,
      phase: "done",
      state: "idle",
      scope: { chapters: 0, words: 0 },
      done: 0,
      staged: [],
      report: null,
      reportTruncated: false,
      createdAt: null,
      lastActivityAt: null
    };
    if (bookLayout(meta) !== LAYOUT_V2) return empty;
    const runs = await this.listAnalysisRuns(bookId);
    const run2 = runs[0];
    if (!run2) return empty;
    const tree = await this.readTree(bookId);
    const all = tree.volumes.flatMap((volume) => volume.chapters);
    const manifest = await this.reconcileCards(
      bookId,
      run2,
      await this.readAnalysisManifest(bookId, all)
    );
    const state = await this.runState(bookId, run2);
    let done = 0;
    for (const chapter of run2.chapters) {
      const card = manifest.chapters[chapter.id];
      if (card !== void 0 && card.hash === chapter.hash) done += 1;
    }
    const report = await this.readAnalysisReport(bookId, run2.runId);
    const state_phase = done < run2.chapters.length ? "extract" : report === null ? "assemble" : "done";
    const staged = await this.stagedFiles(bookId, run2);
    let activity = 0;
    for (const chapter of run2.chapters) {
      const card = await this.extractCardPath(bookId, chapter.id);
      if (card === null) continue;
      const stat5 = await this.repo.stat(this.absolute(bookId, card));
      if (stat5) activity = Math.max(activity, stat5.mtimeMs);
    }
    for (const file of staged) {
      const stat5 = await this.repo.stat(
        this.absolute(bookId, analysisStagedRelPath(run2.runId, file.path))
      );
      if (stat5) activity = Math.max(activity, stat5.mtimeMs);
    }
    return {
      runId: run2.runId,
      sessionId: run2.sessionId,
      layer: run2.layer,
      depth: run2.depth,
      phase: state_phase,
      state,
      scope: {
        chapters: run2.chapters.length,
        words: run2.chapters.reduce((sum, chapter) => sum + chapter.words, 0)
      },
      done,
      staged,
      report: report === null ? null : report.slice(0, ANALYSIS_REPORT_MAX),
      reportTruncated: report !== null && report.length > ANALYSIS_REPORT_MAX,
      createdAt: run2.createdAt,
      lastActivityAt: activity > 0 ? new Date(activity).toISOString() : null
    };
  }
  async requireRun(bookId, runId) {
    const found = (await this.listAnalysisRuns(bookId)).find((run2) => run2.runId === runId);
    if (!found) throw notFound(`analysis run not found: ${runId}`);
    return found;
  }
  /** One staged document next to the file it would replace (for the side-by-side view). */
  async readAnalysisStaged(bookId, runId, path) {
    await this.ready();
    const meta = await this.requireMeta(bookId);
    if (bookLayout(meta) !== LAYOUT_V2) throw invalid("this book uses the v1 layout");
    const run2 = await this.requireRun(bookId, runId);
    if (!this.targetPathIsValid(path, run2.layer)) throw invalid(`invalid staged path: ${path}`);
    const staged = await this.repo.readText(
      this.absolute(bookId, analysisStagedRelPath(run2.runId, path))
    ) ?? null;
    if (staged === null) throw notFound(`staged document not found: ${path}`);
    const target = await this.repo.readText(this.absolute(bookId, path)) ?? "";
    return { path, staged, target, exists: target.length > 0 };
  }
  /**
   * Write the selected documents back, then drop the run.
   *
   * Only the AI block is replaced; everything the author wrote outside it is kept
   * byte for byte. The snapshot commit belongs to the Host (`core/` must not import
   * `host/git.ts`), so the returned result carries no commit.
   */
  async applyAnalysis(bookId, runId, paths) {
    await this.ready();
    const meta = await this.requireMeta(bookId);
    if (bookLayout(meta) !== LAYOUT_V2) throw invalid("this book uses the v1 layout");
    const run2 = await this.requireRun(bookId, runId);
    if (await this.runState(bookId, run2) !== "ready") {
      throw conflict("this run has no report yet");
    }
    let applied = 0;
    let skipped = 0;
    for (const path of paths) {
      if (!this.targetPathIsValid(path, run2.layer)) {
        skipped += 1;
        continue;
      }
      const staged = await this.repo.readText(
        this.absolute(bookId, analysisStagedRelPath(run2.runId, path))
      );
      if (staged === null) {
        skipped += 1;
        continue;
      }
      const target = await this.repo.readText(this.absolute(bookId, path)) ?? "";
      const merged = spliceAutoRegion(target, staged);
      if (merged.kind === "invalid" || merged.kind === "noop") {
        skipped += 1;
        continue;
      }
      const absolute2 = this.absolute(bookId, path);
      const parent = path.split("/").slice(0, -1).join("/");
      if (parent.length > 0) await this.repo.ensureDir(join3(this.bookDir(bookId), parent));
      await this.repo.writeText(absolute2, merged.content);
      applied += 1;
    }
    if (applied > 0) {
      const tree = await this.readTree(bookId);
      const all = tree.volumes.flatMap((volume) => volume.chapters);
      const manifest = await this.readAnalysisManifest(bookId, all);
      const coverage = manifest.coverage[run2.layer] ?? { chapters: {}, updatedAt: iso() };
      const chapters = { ...coverage.chapters };
      for (const chapter of run2.chapters) chapters[chapter.id] = chapter.hash;
      manifest.coverage[run2.layer] = { chapters, updatedAt: iso() };
      await this.writeAnalysisManifest(bookId, manifest);
      await this.writeMeta(bookId, { ...meta, updatedAt: iso() });
    }
    await this.repo.remove(this.absolute(bookId, analysisRunRelPath(run2.runId)));
    return { applied, skipped, commit: null };
  }
  /** Drop a run without touching the book; the extract cards stay for the next batch. */
  async discardAnalysis(bookId, runId) {
    await this.ready();
    await this.requireMeta(bookId);
    await this.requireRun(bookId, runId);
    await this.repo.remove(this.absolute(bookId, analysisRunRelPath(runId)));
  }
  /** Soft cancel: the Agent may still finish the card it is writing (design §4.3). */
  async cancelAnalysis(bookId, runId) {
    await this.ready();
    await this.requireMeta(bookId);
    const run2 = await this.requireRun(bookId, runId);
    if (run2.cancelledAt !== null) return run2;
    const next = { ...run2, cancelledAt: iso() };
    await this.writeAnalysisRun(bookId, next);
    return next;
  }
  /**
   * The analysis Session stopped its turn: remember it so the panel can offer
   * 「继续」 instead of a progress bar that will never move again.
   */
  async markAnalysisTurnEnded(bookId, sessionId) {
    const runs = await this.listAnalysisRuns(bookId);
    let marked = false;
    for (const run2 of runs) {
      if (run2.sessionId !== sessionId) continue;
      if (run2.turnEndedAt !== null) continue;
      await this.writeAnalysisRun(bookId, { ...run2, turnEndedAt: iso() });
      marked = true;
    }
    return marked;
  }
  /**
   * Resume an interrupted run: same frozen batch, same run directory.
   *
   * Cards written before the turn died are reused, so 「继续」 never re-reads a
   * chapter it already read. `turnEndedAt` goes back to null — the run is running
   * again from the panel's point of view.
   */
  async resumeAnalysis(bookId, runId, sessionId) {
    await this.ready();
    const meta = await this.requireMeta(bookId);
    if (bookLayout(meta) !== LAYOUT_V2) throw invalid("this book uses the v1 layout");
    const run2 = await this.requireRun(bookId, runId);
    if (await this.runState(bookId, run2) !== "interrupted") {
      throw conflict("only an interrupted run can continue");
    }
    const tree = await this.readTree(bookId);
    const all = tree.volumes.flatMap((volume) => volume.chapters);
    const manifest = await this.reconcileCards(
      bookId,
      run2,
      await this.readAnalysisManifest(bookId, all)
    );
    const extract = [];
    const reuse = [];
    if (run2.layer !== "beats") {
      for (const chapter of run2.chapters) {
        const card = manifest.chapters[chapter.id];
        const usable = card !== void 0 && card.hash === chapter.hash && (run2.depth === "standard" || card.depth === "deep");
        if (usable) reuse.push(chapter.id);
        else extract.push(chapter.id);
      }
    }
    const next = { ...run2, sessionId, turnEndedAt: null };
    await this.writeAnalysisRun(bookId, next);
    return { run: next, extract, reuse };
  }
  /** One run, for the Host's prompt builder. */
  async analysisRun(bookId, runId) {
    return (await this.listAnalysisRuns(bookId)).find((run2) => run2.runId === runId) ?? null;
  }
  /** The Session behind the newest analysis run, for 「去会话」 and pending questions. */
  async analysisSession(bookId) {
    await this.ready();
    const meta = await this.requireMeta(bookId);
    if (bookLayout(meta) !== LAYOUT_V2) return null;
    const runs = await this.listAnalysisRuns(bookId);
    return runs[0]?.sessionId ?? null;
  }
  /* -------------------------------- helpers -------------------------------- */
  bookDir(bookId) {
    if (!bookIdPattern(bookId) && !isBookDirName(bookId)) {
      throw invalid(`invalid book id: ${bookId}`);
    }
    return join3(this.libraryRoot, bookId);
  }
  absolute(bookId, rel) {
    return join3(this.bookDir(bookId), ...rel.split("/"));
  }
  /**
   * Absolute path of a book, or of one file inside it.
   *
   * `rel` is book-relative (`chapters/vol-01/ch-0001-开端.md`) — the same string the
   * agent sees as its workspace path. Anything that climbs out of the book is
   * refused here, so the copy/reveal routes cannot be turned into a file browser.
   */
  bookPath(bookId, rel) {
    if (rel === void 0 || rel.length === 0) return this.bookDir(bookId);
    const target = this.absolute(bookId, rel);
    if (!target.startsWith(`${this.bookDir(bookId)}${sep}`)) {
      throw invalid(`path escapes the book: ${rel}`);
    }
    return target;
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
    if (!isBookDirName(bookId)) return null;
    const raw = await this.repo.readText(join3(this.libraryRoot, bookId, BOOK_META_FILE));
    if (raw === null) return null;
    try {
      const parsed = JSON.parse(raw);
      if (typeof parsed.title !== "string" || typeof parsed.id !== "string") return null;
      const tags = normalizeTags(parsed.tags);
      const cover = readCoverField(parsed.cover);
      const serialStatus = normalizeSerialStatus(parsed.serialStatus);
      const plannedChapters = normalizePlannedChapters(parsed.plannedChapters);
      return {
        // A meta written before v2 has no field at all; an unknown value is treated
        // as v1 rather than guessed, so a hand-edited file never half-migrates.
        schemaVersion: parsed.schemaVersion === LAYOUT_V2 ? LAYOUT_V2 : 1,
        id: parsed.id,
        title: parsed.title,
        author: typeof parsed.author === "string" ? parsed.author : "",
        summary: typeof parsed.summary === "string" ? parsed.summary : "",
        ...tags.length > 0 ? { tags } : {},
        ...cover ? { cover } : {},
        ...serialStatus !== "serial" ? { serialStatus } : {},
        ...plannedChapters !== void 0 ? { plannedChapters } : {},
        coverColor: typeof parsed.coverColor === "string" ? parsed.coverColor : COVER_COLORS[0],
        order: typeof parsed.order === "number" ? parsed.order : 0,
        createdAt: typeof parsed.createdAt === "string" ? parsed.createdAt : iso(),
        updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : iso(),
        ...parsed.volumeTitles && typeof parsed.volumeTitles === "object" ? { volumeTitles: normalizeVolumeTitles(parsed.volumeTitles) } : {},
        ...normalizeModelSelection(parsed.model) ? { model: normalizeModelSelection(parsed.model) } : {}
      };
    } catch {
      return null;
    }
  }
  async writeMeta(bookId, meta) {
    await this.repo.writeText(
      join3(this.libraryRoot, bookId, BOOK_META_FILE),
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
    const root = join3(this.libraryRoot, bookId, CHAPTERS_DIR);
    const entries = await this.repo.listDir(root).catch(() => []);
    const out = [];
    const takeFile = (volumeId, name) => {
      const parsed = parseChapterFileName(name);
      if (!parsed) return;
      out.push({
        id: volumeId ? `${CHAPTERS_DIR}/${volumeId}/${name}` : `${CHAPTERS_DIR}/${name}`,
        volumeId,
        number: parsed.number,
        title: parsed.title
      });
    };
    for (const entry of entries) {
      if (entry.name.startsWith(".") || entry.name.startsWith("_")) continue;
      if (entry.type === "file") {
        takeFile("", entry.name);
        continue;
      }
      const inner = await this.repo.listDir(join3(root, entry.name)).catch(() => []);
      for (const child of inner) {
        if (child.type !== "file") continue;
        if (child.name.startsWith(".") || child.name.startsWith("_")) continue;
        takeFile(entry.name, child.name);
      }
    }
    return out.sort((a, b) => {
      if (a.volumeId !== b.volumeId) return a.volumeId.localeCompare(b.volumeId);
      return a.number - b.number || a.title.localeCompare(b.title);
    });
  }
  async ensureStats(bookId, scanned) {
    return this.withLock(`stats:${bookId}`, async () => {
      const stats = await this.readStats(bookId);
      let dirty = false;
      const next = {};
      for (const chapter of scanned) {
        const absolute2 = this.absolute(bookId, chapter.id);
        const stat5 = await this.repo.stat(absolute2);
        if (!stat5) continue;
        const previous = stats[chapter.id];
        if (previous && previous.mtimeMs === stat5.mtimeMs) {
          next[chapter.id] = previous;
          continue;
        }
        const content = await this.repo.readText(absolute2) ?? "";
        const words = countWords(content);
        next[chapter.id] = {
          words,
          mtimeMs: stat5.mtimeMs,
          status: "draft"
        };
        dirty = true;
        if (previous) await this.recordWords(localDay(new Date(stat5.mtimeMs)), words - previous.words);
      }
      if (dirty || Object.keys(next).length !== Object.keys(stats).length) {
        await this.writeStats(bookId, next);
      }
      return next;
    });
  }
  async readStats(bookId) {
    const raw = await this.repo.readText(join3(this.libraryRoot, bookId, STATS_FILE));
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
    await this.repo.ensureDir(join3(this.libraryRoot, bookId, PRIVATE_DIR));
    await this.repo.writeText(
      join3(this.libraryRoot, bookId, STATS_FILE),
      `${JSON.stringify({ chapters }, null, 2)}
`
    );
  }
  /**
   * Write one chapter's entry, keeping its status unless the patch says otherwise.
   *
   * `reopenOnMtime` is for the readers (chapter open, tree scan): a file whose mtime
   * moved since it was indexed was written by an editor or an Agent turn, and a
   * settled chapter reopens — 「完成」 describes this version of the text, not a
   * permission, so it cannot outlive the text it was given for.
   */
  async patchStats(bookId, chapterId, patch) {
    return this.withLock(`stats:${bookId}`, async () => {
      const stats = await this.readStats(bookId);
      const previous = stats[chapterId];
      const moved = previous !== void 0 && previous.mtimeMs !== patch.mtimeMs;
      const next = {
        words: patch.words,
        mtimeMs: patch.mtimeMs,
        status: patch.status ?? (patch.reopenOnMtime === true && moved ? "draft" : previous?.status ?? "draft")
      };
      stats[chapterId] = next;
      await this.writeStats(bookId, stats);
      if (previous) await this.recordWords(localDay(new Date(patch.mtimeMs)), patch.words - previous.words);
      return next;
    });
  }
  /**
   * Add a chapter's word change to the local day's ledger row.
   *
   * Deliberately swallowed: the ledger is a convenience on top of the manuscript, and
   * a failed ledger write (read-only folder, full disk) must never fail the save that
   * triggered it. A missing row simply means that day has no recorded words.
   */
  async recordWords(day, delta) {
    if (!Number.isFinite(delta) || Math.round(delta) === 0) return;
    try {
      await this.updateState((state) => {
        const current = normalizeLedger(state.daily);
        const next = addWords(current, day, delta);
        if (next === current) return state;
        return { ...state, daily: next };
      });
    } catch {
    }
  }
  /**
   * Beats follow their chapter. Best-effort: a missing beats file is normal, and a
   * failed move must never fail the chapter move (the beats are a plan, the chapter
   * is the manuscript).
   */
  /** Mirror path without validating the file name: two-phase renumber uses temp names. */
  beatsFileOf(chapterRel, layout) {
    return `${beatsDir(layout)}/${chapterRel.slice(CHAPTERS_DIR.length + 1)}`;
  }
  async moveBeats(bookId, fromChapter, toChapter) {
    const meta = await this.requireMeta(bookId);
    const layout = bookLayout(meta);
    const fromRel = this.beatsFileOf(fromChapter, layout);
    const toRel = this.beatsFileOf(toChapter, layout);
    const from = this.absolute(bookId, fromRel);
    const to = this.absolute(bookId, toRel);
    if (await this.repo.stat(from) === null) return;
    try {
      await this.repo.ensureDir(
        join3(this.bookDir(bookId), beatsDir(layout), ...toRel.split("/").slice(2, -1))
      );
      await this.repo.rename(from, to);
    } catch {
    }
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
  /**
   * Read-modify-write of the library state, one at a time.
   *
   * Every caller below is `{ ...(await readState()), field }`, so two requests that
   * overlap (open a book while a session gets bound; save settings while a book
   * opens) would each write a snapshot that predates the other's field and silently
   * drop it. Serializing on one key keeps the whole file consistent; the writes are
   * tiny and rare, so the queue costs nothing measurable.
   */
  async updateState(mutate) {
    return this.withLock("state.json", async () => {
      const current = await this.readState();
      const next = mutate(current);
      if (next !== current) await this.writeState(next);
      return next;
    });
  }
  async withLock(key, run2) {
    const previous = this.writeLocks.get(key) ?? Promise.resolve();
    const next = previous.then(run2, run2);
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
  /* -------------------------------- 制作 -------------------------------- */
  /**
   * 制作内容（`assets/` 与 `productions/`）的薄门面。业务规则在 `production.ts`，
   * 这里只负责：确认书存在、串行锁、以及把资产的"被引用次数"补上。
   */
  prodDeps(bookId) {
    return { repo: this.repo, root: join3(this.libraryRoot, bookId) };
  }
  async listProductions(bookId) {
    await this.ready();
    await this.requireMeta(bookId);
    return listProductions(this.prodDeps(bookId));
  }
  async createProduction(bookId, input) {
    await this.ready();
    await this.requireMeta(bookId);
    return this.withLock(
      `prod\0${bookId}`,
      () => createProduction(this.prodDeps(bookId), input)
    );
  }
  async readProduction(bookId, productionId) {
    await this.ready();
    await this.requireMeta(bookId);
    return loadProduction(this.prodDeps(bookId), productionId);
  }
  async listProdItems(bookId, productionId) {
    await this.ready();
    await this.requireMeta(bookId);
    return listItems(this.prodDeps(bookId), productionId);
  }
  async readProdItem(bookId, productionId, path) {
    await this.ready();
    await this.requireMeta(bookId);
    return readItem(this.prodDeps(bookId), productionId, path);
  }
  async saveProdItem(bookId, productionId, path, input) {
    await this.ready();
    await this.requireMeta(bookId);
    return this.withLock(
      `prod\0${bookId}\0${productionId}`,
      () => saveItem(this.prodDeps(bookId), productionId, path, input)
    );
  }
  async createProdItem(bookId, productionId, parent, input) {
    await this.ready();
    await this.requireMeta(bookId);
    return this.withLock(
      `prod\0${bookId}\0${productionId}`,
      () => createItem(this.prodDeps(bookId), productionId, parent, input)
    );
  }
  async moveProdItem(bookId, productionId, path, to) {
    await this.ready();
    await this.requireMeta(bookId);
    return this.withLock(
      `prod\0${bookId}\0${productionId}`,
      () => moveItem(this.prodDeps(bookId), productionId, path, to)
    );
  }
  async deleteProdItem(bookId, productionId, path) {
    await this.ready();
    await this.requireMeta(bookId);
    await this.withLock(
      `prod\0${bookId}\0${productionId}`,
      () => deleteItem(this.prodDeps(bookId), productionId, path)
    );
  }
  async deleteProdScene(bookId, productionId, dir) {
    await this.ready();
    await this.requireMeta(bookId);
    const result = await this.withLock(
      `prod\0${bookId}\0${productionId}`,
      () => deleteScene(this.prodDeps(bookId), productionId, dir)
    );
    return { removed: result.removed };
  }
  /** 资产列表，附上"被多少条目引用"——改形象前要让人知道影响面。 */
  async listAssets(bookId) {
    await this.ready();
    await this.requireMeta(bookId);
    const deps = this.prodDeps(bookId);
    const [assets, productions] = await Promise.all([
      listAssets(deps),
      listProductions(deps)
    ]);
    const usage = {};
    for (const loaded of productions) {
      if (!loaded.meta) continue;
      for (const item of await listItems(deps, loaded.id)) {
        for (const id of assetIdsOf(item)) usage[id] = (usage[id] ?? 0) + 1;
      }
    }
    return assets.map((asset) => ({ ...asset, usage: usage[asset.id] ?? 0 }));
  }
  async readAsset(bookId, id) {
    await this.ready();
    await this.requireMeta(bookId);
    return readAsset(this.prodDeps(bookId), id);
  }
  async saveAsset(bookId, id, input) {
    await this.ready();
    await this.requireMeta(bookId);
    return this.withLock(
      `prod\0${bookId}`,
      () => saveAsset(this.prodDeps(bookId), id, input)
    );
  }
  async putAssetMedia(bookId, name, bytes) {
    await this.ready();
    await this.requireMeta(bookId);
    return this.withLock(
      `prod\0${bookId}`,
      () => putAssetMedia(this.prodDeps(bookId), name, bytes)
    );
  }
  async prodStaleReport(bookId, productionId) {
    await this.ready();
    await this.requireMeta(bookId);
    return staleReport(this.prodDeps(bookId), productionId);
  }
  async readProdPrompt(bookId, productionId, itemPath) {
    await this.ready();
    await this.requireMeta(bookId);
    return readPrompt(this.prodDeps(bookId), productionId, itemPath);
  }
  async writeProdPrompt(bookId, productionId, itemPath, input) {
    await this.ready();
    await this.requireMeta(bookId);
    await this.withLock(
      `prod\0${bookId}\0${productionId}`,
      () => writePrompt(this.prodDeps(bookId), productionId, itemPath, input)
    );
  }
  async listProdTakes(bookId, productionId, itemPath) {
    await this.ready();
    await this.requireMeta(bookId);
    return listTakes(this.prodDeps(bookId), productionId, itemPath);
  }
  /** Exposed for the Host's state file implementation. */
  get stateFile() {
    return join3(this.libraryRoot, PRIVATE_DIR, "state.json");
  }
};

// src/host/repo.ts
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
function isMissing(cause) {
  const code = cause?.code;
  return code === "ENOENT" || code === "ENOTDIR";
}
var writeSerial = 0;
var nodeBookRepo = {
  async ensureDir(path) {
    await mkdir(path, { recursive: true });
  },
  async listDir(path) {
    const entries = await readdir(path, { withFileTypes: true });
    return entries.map((entry) => ({
      name: entry.name,
      type: entry.isSymbolicLink() ? "symlink" : entry.isDirectory() ? "directory" : "file"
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
  async readBytes(path) {
    try {
      const bytes = await readFile(path);
      return new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    } catch (cause) {
      if (isMissing(cause)) return null;
      throw cause;
    }
  },
  async writeBytes(path, content) {
    await writeFile(path, content);
  },
  async writeText(path, content) {
    writeSerial = writeSerial + 1 >>> 0;
    const temporary = `${path}.tmp-${process.pid.toString(36)}-${Date.now().toString(36)}-${writeSerial.toString(36)}`;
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
import { dirname as dirname3, join as join4 } from "node:path";
function normalize2(parsed) {
  const sessions = {};
  const raw = parsed.sessions;
  if (raw && typeof raw === "object") {
    for (const [bookId, sessionId] of Object.entries(raw)) {
      if (typeof sessionId === "string" && sessionId.length > 0) sessions[bookId] = sessionId;
    }
  }
  return {
    lastBookId: typeof parsed.lastBookId === "string" ? parsed.lastBookId : null,
    sessions,
    settings: parsed.settings && typeof parsed.settings === "object" ? parsed.settings : void 0,
    // The image model is normalized again by the service on read; here it only has
    // to survive the round trip.
    imageModel: parsed.imageModel && typeof parsed.imageModel === "object" ? parsed.imageModel : void 0,
    // Same for the daily word ledger: copied through untouched, normalized by the
    // service. A library from before the ledger simply has no `daily` key.
    daily: parsed.daily && typeof parsed.daily === "object" && !Array.isArray(parsed.daily) ? parsed.daily : void 0
  };
}
function createStatePort(repo, libraryRoot) {
  const file = join4(libraryRoot, PLUGIN_STATE_FILE);
  return {
    async read() {
      const raw = await repo.readText(file);
      if (raw === null) return { lastBookId: null, sessions: {} };
      try {
        return normalize2(JSON.parse(raw));
      } catch {
        return { lastBookId: null, sessions: {} };
      }
    },
    async write(state) {
      await repo.ensureDir(dirname3(file));
      await repo.writeText(
        file,
        `${JSON.stringify(
          {
            lastBookId: state.lastBookId,
            sessions: state.sessions ?? {},
            ...state.settings ? { settings: state.settings } : {},
            ...state.imageModel ? { imageModel: state.imageModel } : {},
            ...state.daily && Object.keys(state.daily).length > 0 ? { daily: state.daily } : {}
          },
          null,
          2
        )}
`
      );
    }
  };
}

// src/host/paths.ts
import { mkdirSync, readFileSync as readFileSync2, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname as dirname4, isAbsolute, join as join5, resolve } from "node:path";
var CONFIG_VERSION = 1;
var configCache = null;
function defaultLibraryRoot() {
  return join5(homedir(), "Documents", "MoTai");
}
function configFilePath() {
  const override = process.env.MOTAI_CONFIG_FILE?.trim();
  return override ? resolve(process.cwd(), override) : join5(homedir(), ".motai", "config.json");
}
function expandHome(value) {
  if (value === "~") return homedir();
  if (value.startsWith("~/") || value.startsWith("~\\")) return join5(homedir(), value.slice(2));
  return value;
}
function absolute(value) {
  return resolve(process.cwd(), expandHome(value));
}
function libraryPath(raw) {
  const value = raw.trim();
  const expanded = expandHome(value);
  return { path: resolve(process.cwd(), expanded), absolute: isAbsolute(expanded) };
}
function readConfig() {
  const file = configFilePath();
  let info;
  try {
    info = statSync(file);
  } catch (cause) {
    configCache = null;
    const code = cause.code;
    if (code === "ENOENT") return { root: null };
    return { root: null, warning: `library config is not readable: ${file}` };
  }
  if (!info.isFile()) return { root: null, warning: `library config is not a file: ${file}` };
  if (configCache && configCache.file === file && configCache.mtimeMs === info.mtimeMs) {
    return configCache.read;
  }
  let read;
  try {
    const text4 = readFileSync2(file, "utf8").replace(/^\uFEFF/, "");
    const parsed = JSON.parse(text4);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      read = { root: null, warning: `library config is not a JSON object: ${file}` };
    } else {
      const body = parsed;
      const version = typeof body.version === "number" ? body.version : CONFIG_VERSION;
      const raw = typeof body.libraryRoot === "string" ? body.libraryRoot.trim() : "";
      const expanded = raw.length > 0 ? expandHome(raw) : "";
      if (version > CONFIG_VERSION) {
        read = {
          root: null,
          warning: `library config version ${version} is newer than ${CONFIG_VERSION}; using the next source`
        };
      } else if (expanded.length === 0) {
        read = { root: null, warning: `library config has no libraryRoot: ${file}` };
      } else if (!isAbsolute(expanded)) {
        read = { root: null, warning: `library config libraryRoot is not absolute: ${raw}` };
      } else {
        read = { root: resolve(expanded) };
      }
    }
  } catch (cause) {
    read = {
      root: null,
      warning: `library config is not readable JSON: ${cause instanceof Error ? cause.message : String(cause)}`
    };
  }
  configCache = { file, mtimeMs: info.mtimeMs, read };
  return read;
}
function resolveLibraryRoot() {
  const env = process.env.MOTAI_LIBRARY?.trim();
  if (env) return { root: absolute(env), source: "env" };
  const configured = readConfig();
  if (configured.root) {
    return {
      root: configured.root,
      source: "config",
      ...configured.warning ? { warning: configured.warning } : {}
    };
  }
  return {
    root: defaultLibraryRoot(),
    source: "default",
    ...configured.warning ? { warning: configured.warning } : {}
  };
}
function writeLibraryRoot(root) {
  const target = configFilePath();
  const body = `${JSON.stringify(
    { version: CONFIG_VERSION, libraryRoot: resolve(expandHome(root)) },
    null,
    2
  )}
`;
  const temporary = `${target}.tmp-${process.pid.toString(36)}-${Date.now().toString(36)}`;
  try {
    mkdirSync(dirname4(target), { recursive: true });
    writeFileSync(temporary, body, { encoding: "utf8", mode: 384 });
    try {
      renameSync(temporary, target);
    } catch (cause) {
      const code = cause.code;
      if (code !== "EEXIST" && code !== "EPERM") throw cause;
      rmSync(target, { force: true });
      renameSync(temporary, target);
    }
  } catch (cause) {
    rmSync(temporary, { force: true });
    throw new MotaiError(
      "not_writable",
      `could not save library root to ${target}: ${cause instanceof Error ? cause.message : String(cause)}`,
      409
    );
  }
  configCache = null;
}
async function libraryOfCwd(repo, cwd) {
  if (!cwd) return null;
  const normalized = cwd.replace(/[\\/]+$/, "");
  if (normalized.length === 0) return null;
  const info = await repo.stat(join5(normalized, "book.json")).catch(() => null);
  return info && info.type === "file" ? dirname4(normalized) : null;
}

// src/host/git.ts
import { execFile as execFile2 } from "node:child_process";
import { rm as rm2, stat as stat2 } from "node:fs/promises";
import { join as join6 } from "node:path";
import { promisify } from "node:util";
var run = promisify(execFile2);
var IDENTITY = ["-c", "user.name=MoTai", "-c", "user.email=motai@local"];
async function git(cwd, args) {
  try {
    const { stdout } = await run("git", args, { cwd, maxBuffer: 8 * 1024 * 1024 });
    return stdout;
  } catch (cause) {
    const stderr = cause.stderr;
    const detail = typeof stderr === "string" && stderr.trim().length > 0 ? stderr.trim() : cause instanceof Error ? cause.message : String(cause);
    throw new MotaiError("internal", `git ${args[0] ?? ""} failed: ${detail}`, 500);
  }
}
async function isRepo(dir) {
  try {
    const info = await stat2(join6(dir, ".git"));
    return info.isDirectory() || info.isFile();
  } catch {
    return false;
  }
}
async function ensureRepo(dir) {
  if (await isRepo(dir)) return;
  await git(dir, ["init", "-q"]);
}
async function commitSnapshot(dir, subject) {
  await ensureRepo(dir);
  await git(dir, ["add", "-A"]);
  const staged = await git(dir, ["diff", "--cached", "--name-only"]);
  if (staged.trim().length === 0) return null;
  await git(dir, [...IDENTITY, "commit", "-q", "-m", subject]);
  const parsed = await listSnapshots(dir, 1);
  return parsed[0] ?? null;
}
async function listSnapshots(dir, limit = 30) {
  if (!await isRepo(dir)) return [];
  const bounded = Math.max(1, Math.min(200, Math.trunc(limit) || 30));
  const format = "%H%x1f%h%x1f%cI%x1f%s";
  let stdout;
  try {
    stdout = await git(dir, ["log", `--max-count=${bounded}`, `--format=${format}`]);
  } catch {
    return [];
  }
  return stdout.split("\n").filter((line) => line.trim().length > 0).map((line) => {
    const [ref = "", short = "", time = "", subject = ""] = line.split("");
    return { ref, short, time, subject };
  }).filter((entry) => entry.ref.length > 0);
}
async function restoreSnapshot(dir, ref) {
  const history = await listSnapshots(dir, 200);
  const target = history.find((entry) => entry.ref === ref || entry.short === ref);
  if (!target) throw new MotaiError("not_found", `snapshot not found: ${ref}`, 404);
  const before = await commitSnapshot(dir, `before-restore ${target.short}`);
  const baseline = before?.ref ?? target.ref;
  await git(dir, ["checkout", target.ref, "--", "."]);
  const status = await git(dir, ["diff", "--name-status", target.ref, baseline]);
  for (const line of status.split("\n")) {
    const [kind, ...rest] = line.split("	");
    if (kind === "A" && rest[0]) await rm2(join6(dir, rest[0]), { force: true });
  }
  return commitSnapshot(dir, `restore ${target.short}`);
}

// src/host/upload.ts
import { appendFile, mkdir as mkdir2, readFile as readFile2, readdir as readdir2, rm as rm3, stat as stat3 } from "node:fs/promises";
import { join as join7 } from "node:path";
var UPLOAD_ID = /^[a-z0-9]{8,40}$/;
var UPLOAD_TTL_MS = 60 * 60 * 1e3;
function stagingDir(libraryRoot) {
  return join7(libraryRoot, PRIVATE_DIR, "uploads");
}
function stagingPath(libraryRoot, uploadId) {
  const id = uploadId.trim().toLowerCase();
  if (!UPLOAD_ID.test(id)) throw invalid(`invalid uploadId: ${uploadId}`);
  return join7(stagingDir(libraryRoot), `${id}.bin`);
}
async function sizeOf(path) {
  const info = await stat3(path).catch(() => null);
  return info && info.isFile() ? info.size : 0;
}
async function appendChunk(libraryRoot, uploadId, index, bytes, maxBytes = IMPORT_MAX_BYTES) {
  const path = stagingPath(libraryRoot, uploadId);
  await mkdir2(stagingDir(libraryRoot), { recursive: true });
  const current = await sizeOf(path);
  if (current + bytes.length > maxBytes) {
    throw limitExceeded(`upload is larger than ${maxBytes} bytes`);
  }
  const expected = Math.floor(current / IMPORT_CHUNK_BYTES);
  if (index !== expected) {
    throw invalid(`chunk out of order: expected ${expected}, got ${index}`);
  }
  await appendFile(path, bytes);
  return { uploadId, size: current + bytes.length };
}
async function readStaged(libraryRoot, uploadId) {
  const path = stagingPath(libraryRoot, uploadId);
  const bytes = await readFile2(path).catch(() => null);
  if (bytes === null) {
    throw notFound(`upload not found: ${uploadId} (it may have expired)`);
  }
  return new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}
async function dropStaged(libraryRoot, uploadId) {
  await rm3(stagingPath(libraryRoot, uploadId), { force: true });
}
async function sweepStaged(libraryRoot) {
  const dir = stagingDir(libraryRoot);
  const names = await readdir2(dir).catch(() => []);
  const now = Date.now();
  let swept = 0;
  for (const name of names) {
    if (!name.endsWith(".bin")) continue;
    const path = join7(dir, name);
    const info = await stat3(path).catch(() => null);
    if (!info) continue;
    if (now - info.mtimeMs < UPLOAD_TTL_MS) continue;
    await rm3(path, { force: true }).catch(() => void 0);
    swept += 1;
  }
  return swept;
}

// src/host/proposal.ts
var PROPOSAL_ACTION = "motai/write-proposal";
var PROPOSAL_SKILL = "motai-proposal";
var MAX_PROPOSED = 2 * 1024 * 1024;
function parseProposalDetails(value) {
  const issues = [];
  const input = value && typeof value === "object" ? value : {};
  const chapterId = typeof input.chapterId === "string" ? input.chapterId.trim() : "";
  const proposed = typeof input.proposed === "string" ? input.proposed : "";
  const summary = typeof input.summary === "string" ? input.summary.trim() : "";
  const etag = typeof input.etag === "string" ? input.etag.trim() : "";
  if (chapterId.length === 0) issues.push({ path: ["chapterId"], message: "chapterId is required" });
  if (proposed.trim().length === 0) {
    issues.push({ path: ["proposed"], message: "proposed chapter text is required" });
  } else if (new TextEncoder().encode(proposed).length > MAX_PROPOSED) {
    issues.push({ path: ["proposed"], message: `proposed text exceeds ${MAX_PROPOSED} bytes` });
  }
  if (summary.length > 160) issues.push({ path: ["summary"], message: "summary is too long" });
  if (issues.length > 0) return { success: false, error: { issues } };
  return {
    success: true,
    data: {
      chapterId,
      proposed,
      ...summary.length > 0 ? { summary } : {},
      ...etag.length > 0 ? { etag } : {}
    }
  };
}
var details = { safeParse: parseProposalDetails };
function registerWriteProposal(deps) {
  const snapshot = deps.snapshot ?? commitSnapshot;
  const bookOf = async (agent) => {
    const cwd = agent?.session?.header?.cwd;
    if (typeof cwd !== "string" || cwd.length === 0) return null;
    const root = await deps.libraryOfCwd(cwd);
    if (!root) return null;
    const service = deps.serviceFor(root);
    const book = await service.bookFromDir(cwd);
    return book ? { service, root, bookId: book.id } : null;
  };
  const kind = {
    action: PROPOSAL_ACTION,
    skill: PROPOSAL_SKILL,
    invitation: "\u5361\u7247\u91CC\u662F\u6574\u7AE0\u65B0\u6B63\u6587\u7684\u6458\u8981\uFF1B\u7528\u6237\u70B9\u5E94\u7528\u624D\u4F1A\u843D\u76D8\uFF08\u5E76\u6253\u4E00\u4E2A\u5FEB\u7167\uFF09\uFF0C\u70B9\u653E\u5F03\u5219\u4E00\u5B57\u4E0D\u52A8\u3002",
    details,
    verbs: { apply: { writes: true } },
    /**
     * Runs before the user action is applied: a chapter that changed since the card
     * was proposed is refused instead of overwritten. Throwing becomes a refusal.
     */
    async reconcile(agent, proposal) {
      const target = await bookOf(agent);
      if (!target) throw new Error("this session is not inside a book directory");
      const content = await target.service.readChapter(target.bookId, proposal.details.chapterId);
      const expected = proposal.details.etag;
      if (expected && expected !== content.etag) {
        throw new Error("chapter changed since the card was proposed");
      }
    },
    async act(agent, proposal, verb) {
      if (verb !== "apply") return { status: "refused", reason: "unknown-verb" };
      const target = await bookOf(agent);
      if (!target) return { status: "refused", reason: "no-book" };
      const { chapterId, proposed, summary } = proposal.details;
      try {
        const saved = await target.service.saveChapter({
          bookId: target.bookId,
          chapterId,
          content: proposed,
          force: true
        });
        const subject = summary && summary.length > 0 ? `\u63A5\u53D7\u6539\u5199\u5EFA\u8BAE\uFF1A${summary}` : "\u63A5\u53D7\u6539\u5199\u5EFA\u8BAE";
        try {
          await snapshot(deps.bookDir(target.root, target.bookId), subject);
        } catch {
        }
        const decision = {
          callId: proposal.callId,
          action: PROPOSAL_ACTION,
          phase: "applied",
          data: { chapterId, words: saved.words }
        };
        deps.cards.record(agent, decision);
        return { status: "settled", decision };
      } catch (cause) {
        return {
          status: "refused",
          reason: cause instanceof Error ? cause.message : "write-failed"
        };
      }
    }
  };
  try {
    return deps.cards.register(kind);
  } catch (cause) {
    console.warn("[motai] write-proposal card skipped:", cause instanceof Error ? cause.message : cause);
    return null;
  }
}
function actionCardsOf(get) {
  try {
    const cards = get("actionCards");
    return cards && typeof cards.register === "function" ? cards : null;
  } catch {
    return null;
  }
}

// src/core/archive.ts
import { basename as basename2, dirname as dirname5, extname as extname2, join as join8, sep as sep2 } from "node:path";
var FORMAT = "motai-library";
var FORMAT_VERSION = 1;
var LIBRARY_CONTENT_MAX_BYTES = 512 * 1024 * 1024;
var LIBRARY_ENTRY_MAX_BYTES = 64 * 1024 * 1024;
var LIBRARY_ENTRY_MAX_COUNT = 1e5;
var LIBRARY_LIMITS = {
  maxEntries: LIBRARY_ENTRY_MAX_COUNT,
  maxContentBytes: LIBRARY_CONTENT_MAX_BYTES,
  maxEntryBytes: LIBRARY_ENTRY_MAX_BYTES
};
var MANIFEST_FILE = "motai-library.json";
var MANIFEST_BOOKS = "books";
var SKELETON_PREFIX = "library/skeleton";
var BOOK_JSON = "book.json";
var BOOK_SKIP_FILES = /* @__PURE__ */ new Set([".DS_Store", "Thumbs.db"]);
var BOOK_SKIP_DIRS = /* @__PURE__ */ new Set([".git", ".motai"]);
var TEXT_EXTENSIONS = /* @__PURE__ */ new Set([
  ".md",
  ".json",
  ".txt",
  ".yml",
  ".yaml",
  ".csv",
  ".html",
  ".svg",
  ".css"
]);
function shouldDeflate(name) {
  return TEXT_EXTENSIONS.has(extname2(name).toLowerCase());
}
function tooLarge2(message) {
  return new MotaiError("archive_too_large", message, 413);
}
function corrupt2(message) {
  return new MotaiError("archive_corrupt", message, 400);
}
function unsupported(message) {
  return new MotaiError("unsupported_format", message, 400);
}
async function walk(repo, absolute2, prefix, state, limits) {
  const entries = await repo.listDir(absolute2).catch(() => null);
  if (!entries) {
    state.warnings.push(`folder could not be read and was skipped: ${prefix}`);
    return;
  }
  for (const entry of entries) {
    if (BOOK_SKIP_FILES.has(entry.name)) continue;
    if (entry.type === "symlink") {
      state.warnings.push(`symlink was skipped: ${prefix}/${entry.name}`);
      continue;
    }
    const absolutePath = join8(absolute2, entry.name);
    const name = `${prefix}/${entry.name}`;
    if (entry.type === "directory") {
      if (BOOK_SKIP_DIRS.has(entry.name)) continue;
      await walk(repo, absolutePath, name, state, limits);
      continue;
    }
    const bytes = await repo.readBytes(absolutePath);
    if (bytes === null) {
      state.warnings.push(`file could not be read and was skipped: ${name}`);
      continue;
    }
    if (bytes.length > limits.maxEntryBytes) {
      throw tooLarge2(`file is larger than ${limits.maxEntryBytes} bytes: ${name}`);
    }
    state.entriesCount += 1;
    if (state.entriesCount > limits.maxEntries) {
      throw tooLarge2(`package has more than ${limits.maxEntries} entries`);
    }
    state.contentBytes += bytes.length;
    if (state.contentBytes > limits.maxContentBytes) {
      throw tooLarge2(`package content is larger than ${limits.maxContentBytes} bytes`);
    }
    state.entries.push({ name, bytes });
  }
}
async function collectLibrary(input) {
  const limits = input.limits ?? LIBRARY_LIMITS;
  const state = { entries: [], entriesCount: 0, contentBytes: 0, warnings: [] };
  const books = [];
  for (const broken of input.broken) {
    state.warnings.push(`book-like folder was not exported (${broken.reason}): ${broken.dir}`);
  }
  for (const book of input.books) {
    const prefix = `${MANIFEST_BOOKS}/${book.id}`;
    const before = state.entriesCount;
    const bytesBefore = state.contentBytes;
    await walk(input.repo, join8(input.libraryRoot, book.id), prefix, state, limits);
    books.push({
      id: book.id,
      title: book.title,
      author: book.author,
      chapters: book.chapterCount,
      words: book.words,
      bytes: state.contentBytes - bytesBefore
    });
    if (state.entriesCount === before) {
      state.warnings.push(`book folder was empty and was skipped: ${book.id}`);
    }
  }
  let skeleton = false;
  const skeletonRoot = join8(input.libraryRoot, ".motai", "skeleton");
  const skeletonInfo = await input.repo.stat(skeletonRoot).catch(() => null);
  if (skeletonInfo?.type === "directory") {
    skeleton = true;
    await walk(input.repo, skeletonRoot, SKELETON_PREFIX, state, limits);
  }
  const manifest = {
    format: FORMAT,
    formatVersion: FORMAT_VERSION,
    createdAt: (input.now ?? /* @__PURE__ */ new Date()).toISOString(),
    appVersion: input.appVersion,
    libraryName: basename2(input.libraryRoot) || "library",
    books,
    skeleton,
    warnings: state.warnings.slice(0, 200)
  };
  const manifestBytes = new TextEncoder().encode(`${JSON.stringify(manifest, null, 2)}
`);
  return {
    entries: [{ name: MANIFEST_FILE, bytes: manifestBytes }, ...state.entries],
    manifest
  };
}
function isRecord(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
function numberOrNull(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}
function parseLibraryPackage(bytes, limits = LIBRARY_LIMITS) {
  const zipEntries = readZip(bytes, limits);
  const manifestEntry = zipEntries.find((entry) => entry.name === MANIFEST_FILE);
  if (!manifestEntry) throw unsupported("not a MoTai library package: motai-library.json is missing");
  let raw;
  try {
    raw = JSON.parse(new TextDecoder().decode(manifestEntry.bytes));
  } catch {
    throw corrupt2("motai-library.json is not valid JSON");
  }
  if (!isRecord(raw) || raw.format !== FORMAT) {
    throw unsupported("not a MoTai library package");
  }
  const formatVersion = numberOrNull(raw.formatVersion);
  if (formatVersion !== FORMAT_VERSION) {
    throw unsupported(
      formatVersion === null ? "motai-library.json has no formatVersion" : `library package format ${formatVersion} is not supported (expected ${FORMAT_VERSION})`
    );
  }
  const warnings = [];
  const manifestBooks = Array.isArray(raw.books) ? raw.books : [];
  const described = /* @__PURE__ */ new Map();
  for (const entry of manifestBooks) {
    if (isRecord(entry) && typeof entry.id === "string") described.set(entry.id, entry);
  }
  const byBook = /* @__PURE__ */ new Map();
  const kept = [];
  let skeleton = false;
  for (const entry of zipEntries) {
    if (entry.name === MANIFEST_FILE) continue;
    if (entry.name === SKELETON_PREFIX || entry.name.startsWith(`${SKELETON_PREFIX}/`)) {
      skeleton = true;
      kept.push(entry);
      continue;
    }
    if (!entry.name.startsWith(`${MANIFEST_BOOKS}/`)) {
      if (warnings.length < 20) warnings.push(`unexpected entry was ignored: ${entry.name}`);
      continue;
    }
    const rest = entry.name.slice(MANIFEST_BOOKS.length + 1);
    const slash = rest.indexOf("/");
    const id = slash < 0 ? rest : rest.slice(0, slash);
    if (!id || slash < 0) {
      if (warnings.length < 20) warnings.push(`entry outside a book folder was ignored: ${entry.name}`);
      continue;
    }
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(id)) {
      throw corrupt2(`book folder id is not valid: ${id}`);
    }
    const relative = rest.slice(id.length + 1);
    const first = relative.split("/")[0];
    if (first === ".git" || first === ".motai") {
      if (warnings.length < 20) warnings.push(`derived or history entry was ignored: ${entry.name}`);
      continue;
    }
    const list2 = byBook.get(id);
    if (list2) list2.push(entry);
    else byBook.set(id, [entry]);
    kept.push(entry);
  }
  const books = [];
  for (const [id, entries] of byBook) {
    const bookEntry = entries.find((entry) => entry.name === `${MANIFEST_BOOKS}/${id}/${BOOK_JSON}`);
    if (!bookEntry) throw corrupt2(`book has no book.json: ${id}`);
    let meta;
    try {
      meta = JSON.parse(new TextDecoder().decode(bookEntry.bytes));
    } catch {
      throw corrupt2(`book.json is not valid JSON: ${id}`);
    }
    if (!isRecord(meta) || meta.id !== id) throw corrupt2(`book.json id does not match its folder: ${id}`);
    const title = typeof meta.title === "string" ? meta.title.trim() : "";
    if (title.length === 0) throw corrupt2(`book.json has no title: ${id}`);
    const author = typeof meta.author === "string" ? meta.author.trim() : "";
    const about = described.get(id);
    books.push({
      id,
      title,
      author,
      chapters: numberOrNull(about?.chapters),
      words: numberOrNull(about?.words),
      bytes: entries.reduce((sum, entry) => sum + entry.bytes.length, 0),
      bookJson: new TextDecoder().decode(bookEntry.bytes)
    });
  }
  const manifest = {
    format: FORMAT,
    formatVersion: FORMAT_VERSION,
    createdAt: typeof raw.createdAt === "string" ? raw.createdAt : "",
    appVersion: typeof raw.appVersion === "string" ? raw.appVersion : "",
    libraryName: typeof raw.libraryName === "string" ? raw.libraryName : "",
    books: books.map((book) => ({
      id: book.id,
      title: book.title,
      author: book.author,
      chapters: book.chapters ?? 0,
      words: book.words ?? 0,
      bytes: book.bytes
    })),
    skeleton,
    warnings
  };
  return { manifest, entries: kept, books, skeleton, warnings };
}
function inside(root, relative) {
  if (relative.length === 0 || relative.startsWith("/") || relative.includes("\0")) return null;
  const base = root.replace(/[\\/]+$/, "");
  const target = join8(base, relative);
  return target === base || !target.startsWith(`${base}${sep2}`) ? null : target;
}
async function extractBook(input) {
  const prefix = `${MANIFEST_BOOKS}/${input.id}/`;
  for (const entry of input.entries) {
    if (!entry.name.startsWith(prefix)) continue;
    const relative = entry.name.slice(prefix.length);
    const target = inside(input.destDir, relative);
    if (!target) throw corrupt2(`book entry escapes its folder: ${entry.name}`);
    await input.repo.ensureDir(dirname5(target));
    await input.repo.writeBytes(target, entry.bytes);
  }
}
async function extractSkeleton(input) {
  const prefix = `${SKELETON_PREFIX}/`;
  for (const entry of input.entries) {
    if (!entry.name.startsWith(prefix)) continue;
    const relative = entry.name.slice(prefix.length);
    const target = inside(input.destDir, relative);
    if (!target) throw corrupt2(`skeleton entry escapes its folder: ${entry.name}`);
    await input.repo.ensureDir(dirname5(target));
    await input.repo.writeBytes(target, entry.bytes);
  }
}

// src/host/index.ts
var QUOTE_MAX_COUNT = 6;
var QUOTE_BUDGET_CHARS = 4e3;
var inject = ["connection"];
var API_PREFIX = "/api/motai";
var WRITER_PRESET = "motai-writer";
var VERBS = ["GET", "POST"];
var CAPABILITIES = [
  "storageDomain",
  "tools",
  "sessionController",
  "modelController",
  "agentDefaultModel",
  "subprocess",
  "workspaceRegistry",
  "actionCards",
  "systemPrompt",
  "workspaceChanges",
  "userQuestions",
  "credentials"
];
var RECEIPT_MAX_BYTES = 24 * 1024;
function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store"
    }
  });
}
function failure(cause) {
  if (cause instanceof MotaiError) {
    return json(
      {
        ok: false,
        code: cause.code,
        message: cause.message,
        ...cause.details === void 0 ? {} : { details: cause.details }
      },
      cause.status
    );
  }
  const message = cause instanceof Error ? cause.message : String(cause);
  return json({ ok: false, code: "internal", message }, 500);
}
function route(method, suffix, run2) {
  return {
    path: `${API_PREFIX}${suffix}`,
    methods: [method],
    requestBody: "buffered",
    async fetch(request) {
      try {
        const url = new URL(request.url);
        return json({ ok: true, data: await run2(request, url) });
      } catch (cause) {
        return failure(cause);
      }
    }
  };
}
function bytesRoute(suffix, run2) {
  return {
    path: `${API_PREFIX}${suffix}`,
    methods: ["GET"],
    requestBody: "buffered",
    async fetch(request) {
      try {
        return await run2(new URL(request.url));
      } catch (cause) {
        return failure(cause);
      }
    }
  };
}
function invalid2(message) {
  return new MotaiError("invalid_argument", message, 400);
}
async function fetchWithin(url, init, ms) {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(ms) });
  } catch (cause) {
    const name = cause instanceof Error ? cause.name : "";
    if (name === "TimeoutError" || name === "AbortError") {
      throw unavailable(`\u56FE\u7247\u670D\u52A1\u5546\u6CA1\u6709\u5728 ${Math.round(ms / 1e3)} \u79D2\u5185\u8FD4\u56DE`);
    }
    throw unavailable(`\u8FDE\u4E0D\u4E0A\u56FE\u7247\u670D\u52A1\u5546\uFF1A${cause instanceof Error ? cause.message : String(cause)}`);
  }
}
async function readCapped(response) {
  const declared = Number(response.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > IMAGE_MAX_BYTES) {
    throw new MotaiError("limit_exceeded", "\u56FE\u7247\u670D\u52A1\u5546\u8FD4\u56DE\u7684\u56FE\u8D85\u8FC7 6 MB", 502);
  }
  const body = response.body;
  if (body === null) return new Uint8Array();
  const reader = body.getReader();
  const chunks = [];
  let total = 0;
  for (; ; ) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > IMAGE_MAX_BYTES) {
      await reader.cancel().catch(() => void 0);
      throw new MotaiError("limit_exceeded", "\u56FE\u7247\u670D\u52A1\u5546\u8FD4\u56DE\u7684\u56FE\u8D85\u8FC7 6 MB", 502);
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}
async function imageAnswerToDataUrl(answer) {
  if (answer.kind === "b64") {
    const bytes2 = Buffer2.from(answer.data, "base64");
    if (bytes2.byteLength === 0) throw new MotaiError("unavailable", "\u56FE\u7247\u670D\u52A1\u5546\u8FD4\u56DE\u4E86\u7A7A\u56FE", 502);
    if (bytes2.byteLength > IMAGE_MAX_BYTES) {
      throw new MotaiError("limit_exceeded", "\u56FE\u7247\u670D\u52A1\u5546\u8FD4\u56DE\u7684\u56FE\u8D85\u8FC7 6 MB", 502);
    }
    const mime2 = sniffImageMime(bytes2);
    if (mime2 === null) throw new MotaiError("unavailable", "\u56FE\u7247\u670D\u52A1\u5546\u8FD4\u56DE\u7684\u5185\u5BB9\u4E0D\u662F\u56FE\u7247", 502);
    return `data:${mime2};base64,${bytes2.toString("base64")}`;
  }
  const response = await fetchWithin(answer.url, { method: "GET" }, IMAGE_DOWNLOAD_TIMEOUT_MS);
  if (!response.ok) {
    throw new MotaiError("unavailable", `\u4E0B\u8F7D\u56FE\u7247\u5931\u8D25\uFF08HTTP ${response.status}\uFF09`, 502);
  }
  const bytes = await readCapped(response);
  const mime = sniffImageMime(bytes);
  if (mime === null) throw new MotaiError("unavailable", "\u4E0B\u8F7D\u5230\u7684\u5185\u5BB9\u4E0D\u662F\u56FE\u7247", 502);
  return `data:${mime};base64,${Buffer2.from(bytes).toString("base64")}`;
}
async function drawWithVendor(config, key, prompt) {
  const request = buildImageRequest(config, prompt);
  const headers = {
    ...request.init.headers,
    ...imageAuthHeaders(key)
  };
  const response = await fetchWithin(
    request.url,
    { ...request.init, headers },
    IMAGE_REQUEST_TIMEOUT_MS
  );
  const text4 = await response.text();
  if (!response.ok) throw unavailable(describeImageError(response.status, text4));
  let body;
  try {
    body = JSON.parse(text4);
  } catch {
    throw new MotaiError("unavailable", "\u56FE\u7247\u670D\u52A1\u5546\u7684\u8FD4\u56DE\u4E0D\u662F JSON", 502);
  }
  const answer = parseImageResponse(body);
  if (answer === null) {
    throw new MotaiError("unavailable", "\u8FD4\u56DE\u91CC\u6CA1\u6709\u56FE\uFF1A\u68C0\u67E5\u6A21\u578B ID \u4E0E\u63A5\u53E3\u5730\u5740", 502);
  }
  return imageAnswerToDataUrl(answer);
}
async function probeVendor(config, key) {
  const url = `${normalizeBaseUrl(config.baseUrl)}/models`;
  const response = await fetchWithin(url, { headers: imageAuthHeaders(key) }, IMAGE_PROBE_TIMEOUT_MS);
  if (response.ok) return { ok: true };
  const text4 = await response.text().catch(() => "");
  if (response.status === 404 || response.status === 405) {
    return { ok: false, unsupported: true, message: "" };
  }
  return { ok: false, unsupported: false, message: describeImageError(response.status, text4) };
}
async function readJson(request) {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > REQUEST_MAX_BYTES) {
    throw new MotaiError("limit_exceeded", "request body too large", 413);
  }
  const text4 = await request.text();
  if (text4.length > REQUEST_MAX_BYTES) {
    throw new MotaiError("limit_exceeded", "request body too large", 413);
  }
  if (text4.trim().length === 0) return {};
  let parsed;
  try {
    parsed = JSON.parse(text4);
  } catch {
    throw invalid2("body must be valid JSON");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw invalid2("body must be a JSON object");
  }
  return parsed;
}
function requiredString(body, key, max = 400) {
  const value = body[key];
  if (typeof value !== "string" || value.trim().length === 0) {
    throw invalid2(`${key} is required`);
  }
  if (value.length > max) throw invalid2(`${key} is too long`);
  return value;
}
function optionalString(body, key, max = 400) {
  const value = body[key];
  if (value === void 0 || value === null) return void 0;
  if (typeof value !== "string") throw invalid2(`${key} must be a string`);
  if (value.length > max) throw invalid2(`${key} is too long`);
  return value;
}
function revisionOf(body) {
  const value = body.expectedRevision;
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? { expectedRevision: value } : {};
}
function query(url, key) {
  const value = url.searchParams.get(key);
  if (!value) throw invalid2(`${key} is required`);
  return value;
}
function queryOptional(url, key) {
  return url.searchParams.get(key) ?? "";
}
function sourceInputOf(body, key) {
  const value = body[key];
  if (value === void 0 || value === null) return void 0;
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw invalid2(`${key} must be an object`);
  }
  const raw = value;
  const path = requiredString(raw, "path", 400);
  const text4 = requiredString(raw, "text", 4e3);
  const para = Number(raw.para);
  return {
    path,
    text: text4,
    ...Number.isInteger(para) && para > 0 ? { para } : {}
  };
}
function stringRecordOf(body, key) {
  const value = body[key];
  if (value === void 0) return void 0;
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw invalid2(`${key} must be an object of strings`);
  }
  const out = {};
  for (const [name, item] of Object.entries(value)) {
    if (typeof item !== "string") throw invalid2(`${key}.${name} must be a string`);
    out[name] = item;
  }
  return out;
}
var MEDIA_TYPES = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  svg: "image/svg+xml",
  mp4: "video/mp4",
  mov: "video/quicktime",
  m4a: "audio/mp4",
  mp3: "audio/mpeg",
  wav: "audio/wav"
};
function mediaTypeOf(path) {
  const ext = path.slice(path.lastIndexOf(".") + 1).toLowerCase();
  return MEDIA_TYPES[ext] ?? "application/octet-stream";
}
function localeOf(body) {
  return body.locale === "en" ? "en" : "zh";
}
function localeParam(url) {
  return url.searchParams.get("locale") === "en" ? "en" : "zh";
}
function statusOf(body) {
  return body.status === "done" ? "done" : "draft";
}
function docOf(url, key) {
  const raw = url instanceof URL ? url.searchParams.get(key) ?? "" : String(url[key] ?? "");
  if (raw in STATE_DOC_FILES) return raw;
  throw invalid2(`${key} must be one of ${Object.keys(STATE_DOC_FILES).join(" | ")}`);
}
function loreLevelOf(body) {
  const level = body.level;
  return level === "name" || level === "brief" || level === "full" ? level : void 0;
}
function stringList(body, key) {
  const value = body[key];
  if (value === void 0 || value === null) return void 0;
  if (!Array.isArray(value)) throw invalid2(`${key} must be an array of strings`);
  return value.filter((item) => typeof item === "string");
}
function quoteListOf(body) {
  const value = body["quotes"];
  if (value === void 0 || value === null) return void 0;
  if (!Array.isArray(value)) return void 0;
  const quotes = [];
  for (const item of value) {
    if (typeof item !== "object" || item === null) continue;
    const record2 = item;
    const chapterId = typeof record2["chapterId"] === "string" ? record2["chapterId"] : "";
    const text4 = typeof record2["text"] === "string" ? record2["text"] : "";
    if (chapterId.length === 0 || text4.trim().length === 0) continue;
    quotes.push({ chapterId, text: text4 });
  }
  return quotes.length > 0 ? quotes : void 0;
}
function booleanOf(body, key, fallback) {
  const value = body[key];
  return typeof value === "boolean" ? value : fallback;
}
function base64Bytes(body, key, max) {
  const value = body[key];
  if (typeof value !== "string" || value.length === 0) throw invalid2(`${key} is required`);
  if (value.length > Math.ceil(max * 4 / 3) + 16) {
    throw new MotaiError("limit_exceeded", `${key} is larger than ${max} bytes`, 413);
  }
  const decoded = Buffer2.from(value, "base64");
  if (decoded.length === 0) throw invalid2(`${key} is not valid base64`);
  if (decoded.length > max) {
    throw new MotaiError("limit_exceeded", `${key} is larger than ${max} bytes`, 413);
  }
  return new Uint8Array(decoded);
}
async function importBytes(body, library) {
  const uploadId = optionalString(body, "uploadId", 40);
  if (uploadId) {
    void sweepStaged(library).catch(() => void 0);
    return readStaged(library, uploadId);
  }
  return base64Bytes(body, "contentBase64", IMPORT_MAX_BYTES);
}
function scopeOf(body) {
  return body.scope === "volume" || body.scope === "chapter" ? body.scope : "book";
}
function apply(ctx) {
  const initialRoot = resolveLibraryRoot();
  let library = initialRoot.root;
  let rootSource = initialRoot.source;
  let rootWarning = initialRoot.warning;
  const createService = (root) => new MotaiService(nodeBookRepo, createStatePort(nodeBookRepo, root), root);
  const services = /* @__PURE__ */ new Map();
  const serviceFor = (root) => {
    const known = services.get(root);
    if (known) {
      services.delete(root);
      services.set(root, known);
      return known;
    }
    const created = createService(root);
    services.set(root, created);
    while (services.size > 8) {
      const oldest = [...services.keys()].find((key) => key !== library);
      if (oldest === void 0) break;
      services.delete(oldest);
    }
    return created;
  };
  let service = serviceFor(library);
  const ensureLibrary = () => {
    let next;
    try {
      next = resolveLibraryRoot();
    } catch {
      return;
    }
    rootSource = next.source;
    rootWarning = next.warning;
    if (next.root === library) return;
    library = next.root;
    service = serviceFor(library);
  };
  const hasService = (name) => {
    try {
      return typeof ctx.get === "function" ? Boolean(ctx.get(name)) : false;
    } catch {
      return false;
    }
  };
  const libraryExists = () => {
    try {
      return statSync2(library).isDirectory();
    } catch {
      return false;
    }
  };
  const health = () => ({
    version: installedVersion(),
    api: { prefix: API_PREFIX, verbs: VERBS },
    capabilities: Object.fromEntries(
      CAPABILITIES.map((name) => [name, hasService(name)])
    ),
    libraryRoot: library,
    libraryRootSource: rootSource,
    libraryRootEditable: rootSource !== "env",
    libraryRootDefault: defaultLibraryRoot(),
    libraryExists: libraryExists(),
    platform: process.platform,
    ...rootWarning ? { libraryRootWarning: rootWarning } : {},
    spikes: {
      S1: "unverified",
      S2: "unverified",
      S3: "ok",
      S4: "pending",
      S5: "pending",
      S6: "pending"
    }
  });
  const serviceOf = (name) => typeof ctx.get === "function" ? ctx.get(name) : void 0;
  const credentials = () => serviceOf("credentials");
  const imageHasKey = async (provider) => {
    const store = credentials();
    if (store === void 0) return false;
    try {
      return (await store.describeRecord(credentialIdOf(provider))).configured;
    } catch {
      return false;
    }
  };
  const imageKeyOf = async (provider) => {
    const store = credentials();
    if (store === void 0) return void 0;
    const record2 = await store.readRecord(credentialIdOf(provider));
    if (record2 === void 0 || record2.kind !== "api-key") return void 0;
    const value = typeof record2.key === "string" ? record2.key.trim() : "";
    return value.length > 0 ? value : void 0;
  };
  const setImageKey = async (provider, key) => {
    const store = credentials();
    if (store === void 0) {
      throw unavailable("\u8FD9\u53F0 Host \u6CA1\u6709\u51ED\u636E\u5E93\uFF0C\u5BC6\u94A5\u65E0\u5904\u5B58\u653E");
    }
    await store.modifyRecord(credentialIdOf(provider), async () => ({ kind: "api-key", key }));
  };
  const imageView = async () => {
    const settings = await service.readImageModel();
    return {
      settings,
      hasKey: await imageHasKey(settings.provider),
      presets: [...IMAGE_PROVIDER_PRESETS]
    };
  };
  const imageConfigOf = async (body) => {
    const saved = await service.readImageModel();
    const provider = body.provider === void 0 ? saved.provider : body.provider;
    if (!isImageProviderId(provider)) throw invalid2("provider is not a known image provider");
    const baseUrl = body.baseUrl === void 0 ? saved.baseUrl : optionalString(body, "baseUrl", 2048) ?? "";
    const model = body.model === void 0 ? saved.model : optionalString(body, "model", 200) ?? "";
    return {
      config: {
        provider,
        baseUrl: normalizeBaseUrl(baseUrl),
        model: model.trim(),
        lastCheck: saved.lastCheck
      },
      saved
    };
  };
  const scheduleReady = () => Boolean(serviceOf("schedule"));
  const publishViewNow = (view) => ({
    ...view,
    reminder: { ...view.reminder, available: scheduleReady() }
  });
  const publishReply = async (pending) => publishViewNow(await pending);
  const bookDirOf = (bookId) => join9(library, bookId);
  const sessionControllerOf = () => serviceOf("sessionController");
  const defaultSelection = async () => {
    const settings = await service.readSettings();
    if (settings.defaultModel) return settings.defaultModel;
    return normalizeModelSelection(serviceOf("agentDefaultModel")?.currentSelection?.());
  };
  const publishDefault = async (selection) => {
    const target = serviceOf("agentDefaultModel");
    if (!target?.saveSelection) return;
    if (!selection) return;
    try {
      await target.saveSelection(selection);
    } catch (cause) {
      console.warn("[motai] default model not published:", cause instanceof Error ? cause.message : cause);
    }
  };
  const sessionSelectionOf = async (controller, sessionId) => {
    if (!controller.projections) return void 0;
    try {
      const value = await controller.projections({ sessionId }, AbortSignal.timeout(3e3));
      const entry = value?.values?.["modelSelection"];
      return normalizeModelSelection(entry?.next ?? null);
    } catch {
      return void 0;
    }
  };
  const catalogFor = async (bookId) => {
    const meta = bookId ? await service.readBook(bookId) : null;
    const modelController = serviceOf("modelController");
    const fallback = await defaultSelection();
    let fromHost = null;
    let groups = [];
    let failures = [];
    if (modelController?.catalog) {
      try {
        const catalog = await modelController.catalog();
        fromHost = normalizeModelSelection(catalog.default ?? null);
        groups = (catalog.groups ?? []).map((group) => ({
          id: group.id,
          name: group.name,
          models: (group.models ?? []).map((model) => {
            const efforts = model.reasoning?.efforts ?? [];
            return {
              id: model.id,
              name: model.name,
              ...model.description ? { description: model.description } : {},
              ...efforts.length > 0 ? {
                reasoning: {
                  efforts: efforts.map((effort) => ({
                    id: effort.id,
                    name: effort.name,
                    ...effort.description ? { description: effort.description } : {}
                  })),
                  ...model.reasoning?.defaultEffort ? { defaultEffort: model.reasoning.defaultEffort } : {}
                }
              } : {}
            };
          })
        }));
        failures = (catalog.failures ?? []).map((failure2) => ({
          id: failure2.id,
          name: failure2.name,
          message: failure2.message
        }));
      } catch (cause) {
        failures = [
          {
            id: "catalog",
            name: "model catalog",
            message: cause instanceof Error ? cause.message : String(cause)
          }
        ];
      }
    }
    const fallbackDefault = fallback ?? fromHost;
    const book = normalizeModelSelection(meta?.model ?? null);
    return {
      default: fallbackDefault,
      book,
      effective: book ?? fallbackDefault,
      groups,
      failures,
      unavailable: typeof modelController?.catalog !== "function"
    };
  };
  const pinBookModel = async (body) => {
    const bookId = requiredString(body, "bookId", 80);
    const pinned = body.pin === false ? null : normalizeModelSelection(body);
    if (body.pin !== false && !pinned) throw invalid2("model pin needs a provider and a model");
    await service.setBookModel(bookId, pinned);
    return catalogFor(bookId);
  };
  const seedBookModel = async (bookId) => {
    const meta = await service.readBook(bookId);
    if (meta.model) return;
    const seed = await defaultSelection();
    if (!seed) return;
    await service.setBookModel(bookId, seed);
  };
  const assertSessionModel = async (bookId, sessionId) => {
    const controller = sessionControllerOf();
    if (!controller?.selectModel) return;
    const meta = await service.readBook(bookId);
    const target = normalizeModelSelection(meta.model ?? null) ?? await defaultSelection();
    if (!target) return;
    const current = await sessionSelectionOf(controller, sessionId);
    if (current === void 0) {
      if (appliedModels.get(sessionId) === modelSignature(target)) return;
    } else if (current !== null && sameModelSelection(current, target)) {
      appliedModels.set(sessionId, modelSignature(target));
      return;
    }
    await controller.selectModel({ sessionId, ...target });
    appliedModels.set(sessionId, modelSignature(target));
  };
  const appliedModels = /* @__PURE__ */ new Map();
  const modelSignature = (selection) => `${selection.provider}\0${selection.model}\0${selection.reasoningEffort ?? ""}`;
  const trySnapshot = async (bookDir, subject) => {
    try {
      await commitSnapshot(bookDir, subject);
    } catch (cause) {
      console.warn(`[motai] snapshot failed for ${bookDir}:`, cause instanceof Error ? cause.message : cause);
    }
  };
  const bindTurnSnapshots = () => {
    if (typeof ctx.on !== "function") return;
    ctx.on("agent/turn-stopping", async (payload) => {
      try {
        const cwd = payload?.agent?.session?.header?.cwd;
        if (typeof cwd !== "string" || cwd.length === 0) return;
        const root = await libraryOfCwd(nodeBookRepo, cwd) ?? library;
        const sessionService = serviceFor(root);
        const book = await sessionService.bookFromDir(cwd);
        if (!book) return;
        const session = payload?.agent?.session;
        const sessionId = typeof session?.id === "string" ? session.id : payload?.agent?.id ?? "";
        if (sessionId.length > 0 && await sessionService.markAnalysisTurnEnded(book.id, sessionId)) {
          return;
        }
        if (!(await sessionService.readSettings()).snapshotPerTurn) return;
        const turn = typeof payload.turn === "number" ? payload.turn : 0;
        await trySnapshot(join9(root, book.id), `\u7B2C ${turn} \u8F6E\uFF08Agent\uFF09`);
      } catch (cause) {
        console.warn("[motai] turn snapshot skipped:", cause instanceof Error ? cause.message : cause);
      }
    });
  };
  const bookWorkspace = async (bookId) => {
    const registry = serviceOf("workspaceRegistry");
    if (!registry) return void 0;
    const meta = await service.readBook(bookId);
    const dir = join9(library, bookId);
    const existing = await registry.resolveByPath(dir);
    if (!existing) return { workspace: await registry.create(dir, meta.title), created: true };
    const automatic = !existing.title || existing.title === basename3(dir);
    if (automatic && existing.title !== meta.title && typeof existing.setTitle === "function") {
      try {
        await existing.setTitle(meta.title);
      } catch (cause) {
        console.warn(
          `[motai] workspace title not updated for ${bookId}:`,
          cause instanceof Error ? cause.message : cause
        );
      }
    }
    return { workspace: existing, created: false };
  };
  const attachToWorkspace = async (workspace, sessionId) => {
    if (typeof workspace.attachSession !== "function") return;
    try {
      await workspace.attachSession(sessionId);
    } catch (cause) {
      console.warn(
        `[motai] session ${sessionId} not attached to workspace ${workspace.id}:`,
        cause instanceof Error ? cause.message : cause
      );
    }
  };
  const ensureSession = async (bookId, workspace, slot = "write") => {
    const controller = serviceOf("sessionController");
    if (!controller) {
      throw new MotaiError("unavailable", "sessionController is unavailable in this profile", 503);
    }
    await service.readBook(bookId);
    const target = workspace ?? (await bookWorkspace(bookId))?.workspace;
    const stored = await service.sessionFor(bookId, slot);
    if (stored) {
      if (target) await attachToWorkspace(target, stored);
      await seedBookModel(bookId);
      return { sessionId: stored, sessionCreated: false };
    }
    const created = await controller.create({
      ...target ? { workspaceId: target.id } : { cwd: join9(library, bookId) },
      agentPreset: WRITER_PRESET
    });
    if (target) await attachToWorkspace(target, created.sessionId);
    await service.bindSession(bookId, created.sessionId, slot);
    await seedBookModel(bookId);
    return { sessionId: created.sessionId, sessionCreated: true };
  };
  const ensureAnalysisSession = async (bookId) => {
    const target = await bookWorkspace(bookId);
    if (!target) {
      throw new MotaiError("unavailable", "workspaceRegistry is unavailable in this profile", 503);
    }
    const session = await ensureSession(bookId, target.workspace, "analysis");
    return { sessionId: session.sessionId };
  };
  const openWritingSession = async (bookId) => {
    const target = await bookWorkspace(bookId);
    if (!target) {
      throw new MotaiError("unavailable", "workspaceRegistry is unavailable in this profile", 503);
    }
    const session = await ensureSession(bookId, target.workspace);
    return {
      workspaceId: target.workspace.id,
      workspaceCreated: target.created,
      ...session
    };
  };
  const codeOf = (cause) => {
    const code = cause?.code;
    return typeof code === "string" ? code : "";
  };
  const modeOf = (body) => {
    if (body.mode === "instruct") return "instruct";
    if (body.mode === "review") return "review";
    if (body.mode === "rewrite") return "rewrite";
    if (body.mode === "beats") return "beats";
    if (body.mode === "state") return "state";
    if (body.mode === "cover") return "cover";
    return "continue";
  };
  const MODE_LABEL = {
    continue: "\u63A5\u7740\u5F80\u4E0B\u5199\u8FD9\u4E00\u7AE0",
    instruct: "\u6309\u4F5C\u8005\u7684\u8981\u6C42\u5904\u7406\u8FD9\u4E00\u7AE0",
    review: "\u4E25\u683C\u5BA1\u8FD9\u4E00\u7AE0\uFF0C\u53EA\u7ED9\u95EE\u9898\u6E05\u5355",
    rewrite: "\u6539\u5199\u9009\u4E2D\u7684\u7247\u6BB5",
    beats: "\u5148\u628A\u8FD9\u4E00\u7AE0\u7684\u7EC6\u7EB2\u5199\u51FA\u6765",
    state: "\u6309\u8FD9\u4E00\u7AE0\u66F4\u65B0\u72B6\u6001\u6587\u4EF6\uFF08\u4E8B\u5B9E / \u4EBA\u7269\u72B6\u6001 / \u4F0F\u7B14 / \u94A9\u5B50 / \u6865\u6BB5\uFF09",
    cover: "\u7ED9\u8FD9\u672C\u4E66\u8BBE\u8BA1\u4E00\u5F20\u5C01\u9762"
  };
  const buildCoverPrompt = async (bookId, instruction) => {
    const meta = await service.readBook(bookId);
    const path = `${COVERS_DIR}/cover.svg`;
    const tags = (meta.tags ?? []).join("\u3001");
    const lines = [
      "\u3010\u5C01\u9762\u8BBE\u8BA1\u3011\u7ED9\u8FD9\u672C\u4E66\u753B\u4E00\u5F20\u7AD6\u7248\u5C01\u9762\uFF0C\u5B58\u6210\u4E00\u4E2A\u7EAF SVG \u6587\u4EF6\u3002\u8FD9\u4E00\u6761\u4E0E\u6B63\u6587\u65E0\u5173\uFF0C\u4E0D\u8981\u8BFB\u7AE0\u8282\uFF0C\u4E5F\u4E0D\u8981\u6539\u4EFB\u4F55\u5176\u5B83\u6587\u4EF6\u3002",
      "",
      `\u4E66\uFF1A\u300A${meta.title}\u300B`,
      meta.author.trim() ? `\u4F5C\u8005\uFF1A${meta.author.trim()}` : "",
      tags ? `\u6807\u7B7E\uFF1A${tags}` : "",
      meta.summary.trim() ? `\u7B80\u4ECB\uFF1A${meta.summary.trim()}` : "",
      `\u5B58\u5230\uFF1A${path}`,
      instruction?.trim() ? `\u4F5C\u8005\u5BF9\u5C01\u9762\u7684\u8981\u6C42\uFF1A${instruction.trim()}` : "",
      "",
      "\u786C\u6027\u8981\u6C42\uFF08\u4F1A\u88AB\u7A0B\u5E8F\u68C0\u67E5\uFF0C\u9010\u6761\u7167\u505A\uFF09\uFF1A",
      `1. \u6839\u5143\u7D20\u5199\u6210 \`<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800" viewBox="0 0 480 640">\`\uFF0C\u53EA\u753B\u4E00\u4E2A\u6587\u4EF6\u3002`,
      '2. \u53EA\u5141\u8BB8 rect / circle / ellipse / path / line / polyline / polygon / text / tspan / g / defs / linearGradient / radialGradient / stop\u3002\u4E0D\u5141\u8BB8 `<image>`\u3001`<foreignObject>`\u3001`<script>`\u3001\u5916\u90E8\u5B57\u4F53\uFF08font-family \u7528 `Songti SC, STSong, serif`\uFF09\uFF1B\u9664\u4E86\u6839\u5143\u7D20\u5FC5\u987B\u5E26\u7684 `xmlns="http://www.w3.org/2000/svg"`\uFF0C\u4E0D\u8981\u518D\u51FA\u73B0\u4EFB\u4F55 http(s) \u94FE\u63A5\u6216 `@import`\u3002',
      "3. \u56DB\u5468\u7559 24px \u5B89\u5168\u8FB9\u8DDD\uFF0C\u4EFB\u4F55\u56FE\u5F62\u90FD\u4E0D\u8981\u538B\u5230\u753B\u5E03\u8FB9\u7F18\u4E4B\u5916\u3002",
      `4. \u4E66\u540D\u5FC5\u987B\u7528 \`<text>\` \u771F\u5B9E\u5199\u5728\u5C01\u9762\u4E0A\uFF0C\u4E0D\u8981\u8F6C\u6210\u8DEF\u5F84\uFF1A\u5B57\u53F7 \u2265 36\uFF0C\u6700\u591A 3 \u884C\uFF0C\u884C\u9AD8 56\uFF0C\u8D77\u70B9 x=54\uFF0C\u6700\u540E\u4E00\u884C\u57FA\u7EBF\u4E0D\u8D85\u8FC7 y=560\uFF1B\u4E2D\u6587\u52A0 \`letter-spacing="6"\`\u3002`,
      meta.author.trim() ? `5. \u4F5C\u8005\u540D\u7528 16px \u5C0F\u5B57\u653E\u5728\u5DE6\u4E0B\uFF08x=56\uFF0Cy\u2248588\uFF0Copacity 0.7\uFF09\u3002` : "5. \u6CA1\u6709\u4F5C\u8005\uFF0C\u5C31\u4E0D\u8981\u753B\u4F5C\u8005\u540D\u3002",
      "6. \u5E95\u8272\u4ECE\u4E0B\u9762\u516D\u7EC4\u91CC\u6311\u4E00\u7EC4\uFF0C\u4E0D\u8981\u81EA\u521B\u914D\u8272\uFF1A",
      paletteHints(),
      "7. \u98CE\u683C\uFF1A\u5E73\u9762\u3001\u514B\u5236\u3001\u6709\u7559\u767D\uFF0C\u50CF\u6587\u5B66\u4E66\u7684\u5C01\u9762\uFF1B\u4E00\u4E2A\u51E0\u4F55\u4E3B\u4F53\uFF08\u5706 / \u5F27 / \u7AD6\u6761 / \u7EC6\u7F51\u683C\uFF09+ \u4E00\u5904\u5F3A\u8C03\u8272\uFF0C\u53EF\u4EE5\u52A0\u4E00\u4E2A 34\xD734 \u7684\u65B9\u7AE0\uFF08accent \u8272\u5706\u89D2\u65B9\u5757 + \u4E00\u4E2A\u767D\u8272\u6C49\u5B57\uFF09\u3002\u4E0D\u8981\u5199\u5B9E\u63D2\u753B\uFF0C\u4E0D\u8981\u91CD\u9634\u5F71\uFF0C\u603B\u5143\u7D20\u4E0D\u8D85\u8FC7 40 \u4E2A\u3002",
      "8. \u4E0D\u8981\u52A8\u6B63\u6587\u3001\u8BBE\u5B9A\u3001\u7EC6\u7EB2\u6216\u4EFB\u4F55\u5176\u5B83\u6587\u4EF6\uFF1B\u53EA\u5199\u8FD9\u4E00\u4E2A SVG\u3002\u5199\u5B8C\u53EA\u56DE\u4E00\u884C\uFF1A`\u5DF2\u4FDD\u5B58 " + path + "`\u3002"
    ];
    return lines.filter((line) => line !== "").join("\n");
  };
  const buildGuidePrompt = async (bookId) => {
    const brief = await service.readGuide(bookId);
    if (brief === null) throw invalid2("this book has no opening guide");
    const meta = await service.readBook(bookId);
    const skipLabels = {
      position: "\u5B9A\u4F4D",
      story: "\u6545\u4E8B\u4E0E\u4E3B\u89D2",
      world: "\u4E16\u754C\u89C2",
      outline: "\u5927\u7EB2"
    };
    const skipped = brief.guide.skipped.map((id) => skipLabels[id] ?? id).filter((label) => label.length > 0);
    return [
      "\u3010\u5F00\u4E66\u5F15\u5BFC\u3011\u8FD9\u672C\u4E66\u521A\u5EFA\u597D\uFF0C\u4F5C\u8005\u9009\u4E86\u5F15\u5BFC\u521B\u5EFA\u3002\u5148\u52A0\u8F7D\u6280\u80FD motai-start\uFF08\u7528 skill \u5DE5\u5177\uFF09\uFF0C\u518D\u6309\u5B83\u628A\u9AA8\u67B6\u642D\u597D\u3002",
      "",
      `\u4E66\uFF1A\u300A${meta.title}\u300B \xB7 \u5199\u4F5C\u8BED\u8A00\uFF1A${brief.locale === "en" ? "\u82F1\u6587" : "\u4E2D\u6587"}`,
      "\u8FC7\u7A0B\u8BF4\u660E\u548C\u6700\u540E\u7684\u6C47\u62A5\u90FD\u7528\u8FD9\u672C\u4E66\u7684\u8BED\u8A00\uFF08\u4E2D\u6587\u4E66\u5199\u4E2D\u6587\uFF0C\u82F1\u6587\u4E66\u5199\u82F1\u6587\uFF09\uFF1B\u4E0D\u8981\u5148\u5199\u4E00\u53E5\u82F1\u6587\u65C1\u767D\uFF0C\u76F4\u63A5\u8C03\u7528\u5DE5\u5177\u3002",
      "\u4F5C\u8005\u7684\u5B8C\u6574\u9009\u62E9\u5728 .motai/guide.json\uFF08\u7528 read \u8BFB\u53D6\uFF09\uFF1B\u518D\u8BFB README.md \u4E0E\u8981\u6539\u7684\u9AA8\u67B6\u6587\u6863\u3002",
      "\u6309\u6280\u80FD\u91CC\u7684\u987A\u5E8F\u5199\uFF1A\u5B9A\u4F4D\u4E0E\u603B\u7EB2 \u2192 \u4E16\u754C\u89C2\u4E09\u5C42\u89C4\u5219 \u2192 \u4E3B\u89D2\u5361\u4E0E\u4EBA\u7269\u7D22\u5F15 \u2192 \u6587\u98CE\u4E0E\u6E29\u5EA6 \u2192 \u60C5\u8282\u7EBF\u72B6\u6001 \u2192 \u7B2C\u4E00\u7AE0\u7EC6\u7EB2 \u2192 \u521D\u59CB\u72B6\u6001\u3002",
      "\u4F5C\u8005\u6CA1\u586B\u7684\u9879\u6309\u7C7B\u578B\u7ED9\u5EFA\u8BAE\u5E76\u6807\u300C\uFF08\u5EFA\u8BAE\uFF0C\u53EF\u6539\uFF09\u300D\uFF1B\u62FF\u4E0D\u51C6\u7684\u5199\u300C\uFF08\u5F85\u5B9A\uFF09\u300D\uFF0C\u4E0D\u8981\u7F16\u3002\u4E3B\u89D2\u59D3\u540D\u4E0E\u7C7B\u578B\u90FD\u7F3A\u65F6\u53EA\u95EE\u4E00\u6B21\uFF0C\u95EE\u5B8C\u7EE7\u7EED\u3002",
      skipped.length > 0 ? `\u4F5C\u8005\u4EA4\u7ED9 Agent \u7684\u90E8\u5206\uFF1A${skipped.join("\u3001")}\u3002\u6309\u6280\u80FD\u7ED9\u4E00\u6B21\u5EFA\u8BAE\u5E76\u6807\u300C\uFF08\u5EFA\u8BAE\uFF0C\u53EF\u6539\uFF09\u300D\uFF0C\u4E0D\u8981\u4E3A\u4E86\u586B\u7A7A\u53CD\u590D\u8FFD\u95EE\uFF1B\u540C\u4EBA\u539F\u8457\u8FD9\u7C7B\u65E0\u6CD5\u63A8\u65AD\u7684\u4FE1\u606F\u6309\u6280\u80FD\u95EE\u4E00\u6B21\u3002` : "",
      "\u8FD9\u6B21\u4E0D\u5199 chapters/ \u6B63\u6587\uFF0C\u4E0D\u6539 book.json\uFF0C\u4E0D\u95EE\u5DF2\u7ECF\u7ED9\u51FA\u7684\u4FE1\u606F\u3002\u5199\u5B8C\u7528\u4E00\u6BB5\u8BDD\u6C47\u62A5\uFF1A\u5199\u4E86\u54EA\u4E9B\u6587\u4EF6\u3001\u4E0B\u4E00\u6B65\u4E09\u6761\u5EFA\u8BAE\u3002"
    ].join("\n");
  };
  const buildWritePrompt = async (input) => {
    if (input.mode === "cover") return buildCoverPrompt(input.bookId, input.instruction);
    const [meta, tree] = await Promise.all([
      service.readBook(input.bookId),
      service.readTree(input.bookId)
    ]);
    const chapters = tree.volumes.flatMap((volume) => volume.chapters);
    const current = input.chapterId ? chapters.find((chapter) => chapter.id === input.chapterId) : void 0;
    const index = current ? chapters.indexOf(current) : chapters.length - 1;
    const recent = chapters.slice(Math.max(0, index - 2), Math.max(1, index)).map((chapter) => `- ${chapter.id}\uFF08${chapter.title}\uFF0C${chapter.words} \u5B57\uFF09`);
    const settings = await service.readSettings();
    const layout = bookLayout(meta);
    const layered = layout === LAYOUT_V2;
    const readContext = async (name) => ((await service.readContextDoc(input.bookId, name))?.content ?? "").trim();
    const trimTail2 = (text4, maxChars) => {
      if (!text4) return "";
      const body = text4.trim();
      return body.length > maxChars ? `\u2026${body.slice(-maxChars)}` : body;
    };
    const trimHead2 = (text4, maxChars) => text4.length > maxChars ? `${text4.slice(0, maxChars)}\u2026` : text4;
    const outlineText = await readContext("outline");
    const beats = current ? await service.readBeats(input.bookId, current.id) : null;
    const layeredLines = [];
    if (layered) {
      const layerTable = describeLayers(await service.bookLayers(input.bookId));
      const [readme, rules, style, castIndex, facts, castState, foreshadow, hooks, tropes] = await Promise.all([
        readContext("README.md"),
        readContext("world.rules"),
        // The style sheet is short and constrains the sentence itself; carrying it
        // beats hoping the session remembers to open `world/style.md` during its
        // self-check.
        readContext("style"),
        readContext("cast.index"),
        readContext("state.facts"),
        readContext("state.cast"),
        readContext("state.foreshadowing"),
        readContext("state.hooks"),
        readContext("state.tropes")
      ]);
      layeredLines.push(
        readme.length > 0 ? `\u8FD9\u672C\u4E66\u7684\u5DE5\u7A0B\u5BFC\u822A\uFF08\u5404\u5C42\u600E\u4E48\u5206\u5DE5\u3001\u5148\u8BFB\u54EA\u4E9B\u3001\u6BCF\u7AE0\u8981\u66F4\u65B0\u54EA\u4E9B\uFF09\uFF1A
${trimHead2(readme, 1600)}` : "",
        layerTable,
        rules.length > 0 ? `\u4E16\u754C\u89C2\u89C4\u5219\uFF08\u4E0D\u80FD\u8FDD\u53CD\uFF0C\u524D 2000 \u5B57\uFF09\uFF1A
${trimHead2(rules, 2e3)}` : "",
        style.length > 0 ? `\u6587\u98CE\u7EAA\u5F8B\uFF08\u786C\u7EA6\u675F\uFF0C\u5199\u524D\u5BF9\u4E00\u904D\uFF0C\u524D 1200 \u5B57\uFF09\uFF1A
${trimHead2(style, 1200)}` : "",
        castIndex.length > 0 ? `\u4EBA\u7269\u7D22\u5F15\uFF1A
${trimHead2(castIndex, 1200)}` : "",
        facts.length > 0 ? `\u5DF2\u786E\u7ACB\u4E8B\u5B9E\uFF08\u9501\u6B7B\uFF0C\u6539\u8981\u5199\u201C\u6539\u4E8E ch-00xx\u201D\uFF09\uFF1A
${trimTail2(facts, 1500)}` : "",
        castState.length > 0 ? `\u4EBA\u7269\u5F53\u524D\u72B6\u6001\uFF1A
${trimTail2(castState, 1200)}` : "",
        foreshadow.length > 0 ? `\u672A\u7ED3\u7B97\u4F0F\u7B14\uFF1A
${trimTail2(foreshadow, 900)}` : "",
        hooks.length > 0 ? `\u672A\u63A5\u4F4F\u7684\u94A9\u5B50\uFF1A
${trimTail2(hooks, 700)}` : "",
        tropes.length > 0 ? `\u6865\u6BB5\u8BB0\u5F55\uFF08\u907F\u514D\u91CD\u590D\u7528\u540C\u4E00\u6761\uFF09\uFF1A
${trimTail2(tropes, 700)}` : "",
        "\u771F\u76F8\u5C42\u5728 world/\uFF08\u65F6\u95F4\u7EBF\u3001\u7EBF\u7D22\u8D26\u672C\u3001\u5355\u5143 A/B \u9762\uFF09\uFF1A\u5199\u5230\u67D0\u4E2A\u5355\u5143\u65F6\u518D\u7528 motai_context read \u90A3\u4E2A arc\uFF0C\u4E0D\u8981\u4E00\u6B21\u5168\u8BFB\u3002",
        "\u6807\u4E86\u300C\u81EA\u5B9A\u4E49\u5C42\u300D\u7684\u76EE\u5F55\u662F\u4F5C\u8005\u81EA\u5DF1\u7684\u5206\u7C7B\uFF08\u8003\u636E\u3001\u672F\u8BED\u3001\u573A\u6B21\u8868\u7B49\uFF09\uFF1A\u5B83\u4EEC\u4E0D\u5728\u8BC6\u522B\u8303\u56F4\uFF0C\u4E5F\u4E0D\u8FDB\u6BCF\u7AE0\u4E0A\u4E0B\u6587\uFF1B\u8981\u7528\u91CC\u9762\u7684\u8D44\u6599\u5C31\u7528 motai_context read \u5BF9\u5E94\u6587\u4EF6\uFF0C\u4E0D\u8981\u5F80\u4E0D\u5B58\u5728\u7684\u76EE\u5F55\u91CC\u5199\u3002"
      );
    }
    const lore = layered ? "" : await service.loreIndex(input.bookId, settings.contextBudgetBytes);
    const progress = layered ? null : await service.readDoc(input.bookId, "progress");
    const quoteLines = [];
    if (input.quotes !== void 0 && input.quotes.length > 0) {
      let used = 0;
      let cut = false;
      for (const quote of input.quotes.slice(0, QUOTE_MAX_COUNT)) {
        const chapter = chapters.find((item) => item.id === quote.chapterId);
        if (!chapter) continue;
        const text4 = quote.text.trim();
        const room = QUOTE_BUDGET_CHARS - used;
        if (room <= 0) {
          cut = true;
          break;
        }
        const body = text4.length > room ? text4.slice(0, room) : text4;
        if (body.length < text4.length) cut = true;
        used += body.length;
        quoteLines.push(
          `[${quoteLines.length + 1}] ${chapter.title}\uFF08${countWords(body)} \u5B57\uFF09`,
          "<<<",
          body,
          ">>>"
        );
      }
      if (cut) quoteLines.push("\uFF08\u5F15\u7528\u8FC7\u957F\uFF0C\u5DF2\u622A\u65AD\uFF09");
    }
    const lines = [
      `\u3010\u5199\u4F5C\u4EFB\u52A1\u3011${MODE_LABEL[input.mode]}`,
      "",
      `\u4E66\uFF1A\u300A${meta.title}\u300B`,
      current ? `\u5F53\u524D\u7AE0\uFF1A${current.id}\uFF08${current.title}\uFF0C${current.words} \u5B57\uFF0C${current.status === "done" ? "\u5DF2\u5B8C\u6210" : "\u8349\u7A3F"}\uFF09` : "\u5F53\u524D\u7AE0\uFF1A\u672A\u6307\u5B9A\uFF0C\u8BF7\u5148\u7528 motai_structure \u7684 tree \u786E\u8BA4\u8981\u5199\u54EA\u4E00\u7AE0",
      // 「完成」是作者对这一版正文的判断，不是禁止编辑：正文一改它就会退回草稿，
      // 所以这里约定的是"什么时候该动它"，不是"能不能动"。
      current?.status === "done" ? "\u8FD9\u4E00\u7AE0\u5DF2\u6807\u8BB0\u5B8C\u6210\uFF08\u5B9A\u7A3F\uFF09\uFF1A\u4F5C\u8005\u6CA1\u6709\u660E\u786E\u8981\u6C42\u5C31\u4E0D\u8981\u6539\u5199\u5B83\u7684\u6B63\u6587\uFF1B\u53EA\u6539\u4ED6\u6307\u51FA\u6765\u7684\u5730\u65B9\u3002\u6539\u5199\u4E4B\u540E\u5B83\u4F1A\u81EA\u52A8\u9000\u56DE\u8349\u7A3F\uFF0C\u4E0D\u9700\u8981\u4F60\u53E6\u5916\u6807\u8BB0\u3002" : "",
      recent.length > 0 ? `\u524D\u6587\u7AE0\u8282\uFF1A
${recent.join("\n")}` : "",
      input.instruction?.trim() ? `\u4F5C\u8005\u8981\u6C42\uFF1A${input.instruction.trim()}` : "",
      input.selection?.trim() ? `\u9009\u4E2D\u7247\u6BB5\uFF08\u5C5E\u4E8E\u5F53\u524D\u7AE0\uFF09\uFF1A
<<<
${input.selection.trim()}
>>>` : "",
      quoteLines.length > 0 ? ["\u4F5C\u8005\u5F15\u7528\u7684\u7247\u6BB5\uFF08\u53EA\u4F5C\u53C2\u7167\uFF0C\u4E0D\u8981\u6539\u5199\u5B83\u4EEC\uFF1B\u8981\u6539\u54EA\u6BB5\u7531\u4F5C\u8005\u53E6\u884C\u6307\u793A\uFF09\uFF1A", ...quoteLines].join("\n") : "",
      outlineText.length > 0 ? `\u5927\u7EB2\uFF08\u524D 4000 \u5B57\uFF09\uFF1A
${trimHead2(outlineText, 4e3)}` : "",
      beats?.exists ? `\u672C\u7AE0\u7EC6\u7EB2\uFF08${beats.path}\uFF0C\u5148\u6309\u5B83\u5199\uFF09\uFF1A
${beats.content.trim().slice(0, 4e3)}` : beats ? `\u672C\u7AE0\u7EC6\u7EB2\uFF1A\u8FD8\u6CA1\u6709\uFF0C\u9700\u8981\u65F6\u5199\u5230 ${beats.path}\uFF085\u20138 \u4E2A beat\uFF0C\u4E00\u4E2A beat \u4E00\u884C\uFF09` : "",
      ...layeredLines.filter((line) => line.length > 0),
      progress?.content.trim() ? `\u6700\u8FD1\u8FDB\u5EA6\uFF1A
${trimTail2(progress.content, 1200)}` : "",
      lore.trim().length > 0 ? `\u8D44\u6599\u7D22\u5F15\uFF08\u6309\u5206\u7EC4\uFF0C\u663E\u793A\u7EA7\u522B\u51B3\u5B9A\u8BE6\u7EC6\u5EA6\uFF1B\u9700\u8981\u7EC6\u8282\u8BF7 motai_lore read\uFF09\uFF1A
${lore}` : "",
      "",
      input.mode === "continue" || input.mode === "instruct" ? "\u6574\u7AE0\u91CD\u5199\u6216\u5927\u6BB5\u6539\u52A8\u65F6\uFF1A\u5148\u52A0\u8F7D\u6280\u80FD motai-proposal\uFF0C\u518D\u8C03 propose_action\uFF08action \u4E3A motai/write-proposal\uFF0Cdetails.proposed \u653E\u6574\u7AE0\u65B0\u6B63\u6587\uFF09\uFF0C\u7136\u540E\u505C\u624B\u7B49\u4F5C\u8005\u70B9\u300C\u5E94\u7528\u300D\uFF1B\u5C0F\u4FEE\u5C0F\u8865\u76F4\u63A5\u7528\u6587\u4EF6\u5DE5\u5177\u6539\u3002" : "",
      input.mode === "rewrite" ? [
        "\u8FD9\u6B21\u53EA\u6539\u5199\u9009\u4E2D\u7684\u7247\u6BB5\uFF0C**\u4E0D\u8981\u52A8\u4EFB\u4F55\u6587\u4EF6**\uFF08\u4F5C\u8005\u4F1A\u5728\u6B63\u6587\u4E0A\u65B9\u770B\u5230\u300C\u6539\u5199\u524D / \u6539\u5199\u540E\u300D\uFF0C\u81EA\u5DF1\u51B3\u5B9A\u91C7\u7EB3\u8FD8\u662F\u653E\u5F03\uFF09\u3002",
        `\u628A\u6539\u5199\u7ED3\u679C\u7528\u4E24\u884C\u6807\u8BB0\u5305\u8D77\u6765\u539F\u6837\u8F93\u51FA\uFF1A\u5148\u5355\u72EC\u4E00\u884C ${REWRITE_OPEN}\uFF0C\u63A5\u7740\u5199\u6539\u5199\u540E\u7684\u6587\u5B57\uFF08\u4FDD\u7559\u539F\u6709\u5206\u6BB5\uFF09\uFF0C\u6700\u540E\u5355\u72EC\u4E00\u884C ${REWRITE_CLOSE}\u3002`,
        "\u6807\u8BB0\u4E4B\u5916\u6700\u591A\u4E00\u53E5\u8BDD\u8BF4\u660E\u6539\u4E86\u4EC0\u4E48\uFF1B\u4E0D\u8981\u8F93\u51FA\u6574\u7AE0\uFF0C\u4E5F\u4E0D\u8981\u89E3\u91CA\u5199\u4F5C\u601D\u8DEF\u3002"
      ].join("\n") : "",
      input.mode === "beats" ? `\u53EA\u505A\u7EC6\u7EB2\uFF1A\u628A 5\u20138 \u4E2A beat \u5199\u8FDB ${beats?.path ?? (layered ? "plot/beats/<\u5377>/<\u7AE0\u6587\u4EF6\u540D>.md" : "setting/beats/<\u5377>/<\u7AE0\u6587\u4EF6\u540D>.md")}\uFF08\u6BCF\u884C \`- beat\uFF1A\u76EE\u6807 / \u51B2\u7A81 / \u8F6C\u6298 / \u7ED3\u5C3E\u94A9\u5B50\`\uFF09\uFF0C\u4E0D\u8981\u52A8\u6B63\u6587\uFF0C\u5199\u5B8C\u505C\u624B\u7B49\u4F5C\u8005\u786E\u8BA4\u3002` : input.mode === "rewrite" ? "\u53EA\u4EA4\u8FD9\u4E00\u4E2A\u7247\u6BB5\uFF1A\u4E0D\u5199\u6587\u4EF6\u3001\u4E0D\u8FFD\u52A0\u8FDB\u5EA6\u3001\u4E0D\u6539\u89D2\u8272\u72B6\u6001\u3002" : input.mode === "review" ? "\u8FD9\u6B21\u53EA\u4EA4\u6E05\u5355\uFF1A\u4E0D\u5199\u6587\u4EF6\u3001\u4E0D\u8FFD\u52A0\u8FDB\u5EA6\u3001\u4E0D\u6539\u89D2\u8272\u72B6\u6001\u3002\u4F5C\u8005\u770B\u5B8C\u518D\u51B3\u5B9A\u6539\u54EA\u51E0\u5904\u3002" : "\u6309 motai-workflow \u7684\u6B65\u9AA4\u505A\uFF1A\u5148\u7528 motai_context \u8BFB\u9700\u8981\u7684\u5927\u7EB2/\u8FDB\u5EA6/\u89D2\u8272\u72B6\u6001\uFF0C\u6B63\u6587\u7528\u6587\u4EF6\u5DE5\u5177\u76F4\u63A5\u6539\u5F53\u524D\u7AE0\u7684 .md\uFF0C",
      input.mode === "state" ? "\u8FD9\u6B21\u53EA\u6574\u7406\u72B6\u6001\u3001\u4E0D\u6539\u6B63\u6587\uFF1A\u6309\u5F53\u524D\u7AE0\u6838\u5BF9 state/ \u4E0B\u7684\u4E94\u4EFD\u6587\u4EF6\uFF08facts / cast-state / foreshadowing / hooks / tropes\uFF09\uFF0C\u7F3A\u7684\u7528 motai_context append \u8865\u4E0A\uFF0C\u5199\u9519\u7684\u76F4\u63A5\u6539\u6587\u4EF6\uFF1B\u62FF\u4E0D\u51C6\u7684\u6807 TODO\uFF0C\u4E0D\u8981\u7F16\u4E00\u6761\u4E8B\u5B9E\u3002" : "",
      input.mode === "beats" || input.mode === "rewrite" || input.mode === "review" ? "" : layered ? "\u672C\u7AE0\u843D\u5B9A\u540E\u7528 motai_context append \u66F4\u65B0\uFF1Astate.facts\uFF08\u65B0\u4E8B\u5B9E\u5E26 [ch-\u5E8F\u53F7] \u951A\u70B9\uFF09\u3001state.cast\uFF08\u53EA\u6539\u53D8\u4E86\u7684\u884C\uFF09\u3001state.foreshadowing \u6216 state.hooks\uFF08\u65B0\u57CB\u7684\u4F0F\u7B14 / \u94A9\u5B50\uFF0C\u6216\u6807\u8BB0\u7ED3\u7B97\uFF09\u3001state.tropes\uFF08\u8FD9\u4E00\u7AE0\u7528\u4E86\u54EA\u6761\u6865\u6BB5\uFF09\uFF1B\u53EA\u52A8\u5F53\u524D\u7AE0\u3002" : "\u6539\u5B8C\u7528 motai_context append \u5F80 progress \u8FFD\u52A0\u4E00\u884C\u8FDB\u5C55\uFF08\u4EBA\u7269\u6709\u53D8\u5316\u65F6\u4E5F\u8FFD\u52A0 characterStates\uFF09\uFF1B\u53EA\u52A8\u5F53\u524D\u7AE0\u3002"
    ];
    return lines.filter((line) => line !== "").join("\n");
  };
  const sendToSession = async (input) => {
    const controller = serviceOf("sessionController");
    if (!controller) {
      throw new MotaiError("unavailable", "sessionController is unavailable in this profile", 503);
    }
    const explicit = input.sessionId?.trim();
    let sessionId = explicit ?? (await ensureSession(input.bookId, void 0, input.slot)).sessionId;
    const requestId = input.requestId ?? `motai-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const send = async (target) => {
      try {
        await assertSessionModel(input.bookId, target);
      } catch (cause) {
        console.warn(
          "[motai] model not applied to the writing session:",
          cause instanceof Error ? cause.message : cause
        );
      }
      await controller.prompt(
        {
          requestId,
          sessionId: target,
          mode: "queue",
          content: [{ type: "text", text: input.content }]
        },
        AbortSignal.timeout(15e3)
      );
    };
    try {
      await send(sessionId);
    } catch (cause) {
      if (codeOf(cause) !== "session/not-found") {
        const reason = cause instanceof Error ? cause.message : String(cause);
        throw new MotaiError("unavailable", `${input.label} session refused the request: ${reason}`, 503);
      }
      await service.clearSession(input.bookId, input.slot);
      sessionId = (await ensureSession(input.bookId, void 0, input.slot)).sessionId;
      await send(sessionId);
    }
    return { sessionId, requestId };
  };
  const promptWriter = async (input) => {
    const content = await buildWritePrompt(input);
    const sent = await sendToSession({
      bookId: input.bookId,
      slot: "write",
      content,
      label: "writing",
      ...input.sessionId === void 0 ? {} : { sessionId: input.sessionId }
    });
    return { sessionId: sent.sessionId, requestId: sent.requestId, mode: input.mode };
  };
  const buildDocPrompt = async (input) => {
    const [meta, layers, current, readme, outline, cast, facts] = await Promise.all([
      service.readBook(input.bookId),
      service.bookLayers(input.bookId),
      service.readBookDoc(input.bookId, { path: input.path }),
      service.readContextDoc(input.bookId, "README.md"),
      service.readContextDoc(input.bookId, "plot.outline"),
      service.readContextDoc(input.bookId, "cast.index"),
      service.readContextDoc(input.bookId, "state.facts")
    ]);
    if (current === null) throw notFound(`document not found: ${input.path}`);
    const layerId = input.path.split("/")[0] ?? "";
    const layer = layers.find((entry) => entry.id === layerId);
    return buildDocPromptText({
      bookTitle: meta.title,
      path: input.path,
      layerId,
      layerTitle: layer?.title ?? null,
      layerHint: layer?.hint ?? "",
      action: input.action,
      instruction: input.instruction,
      current: current.content,
      readme: readme?.content ?? "",
      outline: outline?.content ?? "",
      cast: cast?.content ?? "",
      facts: facts?.content ?? "",
      draftFile: join9(library, input.bookId, draftPath(input.requestId, "md"))
    });
  };
  const analysisWatches = /* @__PURE__ */ new Map();
  const watchAnalysis = async (bookId, runId, sessionId) => {
    const known = analysisWatches.get(sessionId);
    if (known !== void 0 && known.runId === runId) return;
    const run2 = await service.analysisRun(bookId, runId);
    if (run2 === null) return;
    const titles = /* @__PURE__ */ new Map();
    const tree = await service.readTree(bookId);
    for (const volume of tree.volumes) {
      for (const chapter of volume.chapters) titles.set(chapter.id, chapter.title);
    }
    analysisWatches.set(sessionId, {
      bookId,
      runId,
      chapters: run2.chapters.map((chapter) => ({
        id: chapter.id,
        title: titles.get(chapter.id) ?? chapter.id
      })),
      state: { ...EMPTY_LIVE }
    });
  };
  const liveOf = (sessionId, runId) => {
    const watch = analysisWatches.get(sessionId);
    if (watch === void 0 || watch.runId !== runId) return null;
    const state = watch.state;
    return {
      updatedAt: state.updatedAt === 0 ? null : new Date(state.updatedAt).toISOString(),
      streamingAt: state.streamingAt === 0 ? null : new Date(state.streamingAt).toISOString(),
      reads: state.reads.length,
      readNow: state.readNow,
      cards: state.cards.length,
      staged: state.staged.length,
      writingNow: state.writingNow,
      line: state.line,
      report: state.report
    };
  };
  const bindAnalysisLive = () => {
    if (typeof ctx.on !== "function") return;
    ctx.on("session/event", (session, event) => {
      const sessionId = typeof session?.id === "string" ? session.id : "";
      if (sessionId.length === 0) return;
      trackPendingCall(sessionId, event);
      const watch = analysisWatches.get(sessionId);
      if (watch === void 0) return;
      watch.state = applyAnalysisEvent(watch.state, event, {
        runId: watch.runId,
        chapters: watch.chapters
      });
    });
    ctx.on("agent/assistant-stream", (payload) => {
      const sessionId = typeof payload?.agent?.id === "string" ? payload.agent.id : "";
      const watch = analysisWatches.get(sessionId);
      if (watch === void 0) return;
      const type = payload?.frame?.type;
      if (type === "start" || type === "chunk") watch.state.streamingAt = Date.now();
    });
  };
  const pendingCalls = /* @__PURE__ */ new Map();
  function toolArguments(raw) {
    if (typeof raw !== "string" || raw.length === 0) return {};
    try {
      const parsed = JSON.parse(raw);
      return parsed !== null && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }
  function questionListOf(args) {
    if (!Array.isArray(args.questions)) return [];
    const questions = [];
    for (const entry of args.questions) {
      if (entry === null || typeof entry !== "object") continue;
      const record2 = entry;
      const id = typeof record2.id === "string" ? record2.id : "";
      const question = typeof record2.question === "string" ? record2.question : "";
      if (id.length === 0 || question.length === 0) continue;
      const options = [];
      if (Array.isArray(record2.options)) {
        for (const option of record2.options) {
          if (option === null || typeof option !== "object") continue;
          const label = option.label;
          const description = option.description;
          if (typeof label !== "string" || label.length === 0) continue;
          options.push({ label, ...typeof description === "string" ? { description } : {} });
        }
      }
      questions.push({
        id,
        question,
        ...typeof record2.detail === "string" ? { detail: record2.detail } : {},
        ...typeof record2.header === "string" ? { header: record2.header } : {},
        ...options.length > 0 ? { options } : {},
        ...record2.multiSelect === true ? { multiSelect: true } : {}
      });
    }
    return questions;
  }
  function trackPendingCall(sessionId, event) {
    const data = event.data ?? {};
    if (event.type === "tool/call") {
      if (data.name !== "ask_user_question") return;
      const callId = typeof data.callId === "string" ? data.callId : "";
      if (callId.length === 0) return;
      const questions = questionListOf(toolArguments(data.arguments));
      if (questions.length === 0) return;
      pendingCalls.set(callId, {
        sessionId,
        callId,
        questions,
        askedAt: typeof event.time === "number" ? event.time : Date.now()
      });
      return;
    }
    if (event.type === "tool/result") {
      const message = data.message;
      const callId = message !== null && typeof message === "object" ? message.toolCallId : void 0;
      if (typeof callId === "string") pendingCalls.delete(callId);
      return;
    }
    if (event.type === "turn/end" || event.type === "user/message") {
      for (const [key, call] of pendingCalls) {
        if (call.sessionId === sessionId) pendingCalls.delete(key);
      }
    }
  }
  const pendingFor = async (sessionId) => {
    const calls = [...pendingCalls.values()].filter((call2) => call2.sessionId === sessionId).sort((left, right) => left.askedAt - right.askedAt);
    const call = calls[0];
    if (call !== void 0) {
      return {
        sessionId,
        kind: "question",
        callId: call.callId,
        questions: call.questions,
        askedAt: new Date(call.askedAt).toISOString()
      };
    }
    const controller = sessionControllerOf();
    let input = [];
    try {
      const state = typeof controller?.state === "function" ? await controller.state({ sessionId }, AbortSignal.timeout(3e3)) : null;
      input = (state?.pendingInput ?? []).filter((item) => typeof item === "string");
    } catch {
      return null;
    }
    if (input.length === 0) return null;
    const kind = input.includes("approval") ? "approval" : input.includes("question") ? "question" : "other";
    return { sessionId, kind, callId: null, questions: [], askedAt: null };
  };
  const pendingViewSetOf = async (bookId) => {
    const writing = await service.sessionFor(bookId);
    const analysis = await service.analysisSession(bookId);
    const [writingView, analysisView] = await Promise.all([
      writing === null ? null : pendingFor(writing),
      analysis === null ? null : pendingFor(analysis)
    ]);
    return { writing: writingView, analysis: analysisView };
  };
  function answerListOf(raw) {
    if (!Array.isArray(raw) || raw.length === 0) throw invalid2("answers must be a non-empty array");
    const answers = [];
    for (const entry of raw) {
      if (entry === null || typeof entry !== "object") throw invalid2("each answer must be an object");
      const record2 = entry;
      const id = typeof record2.id === "string" ? record2.id : "";
      if (id.length === 0) throw invalid2("each answer needs an id");
      const selected = Array.isArray(record2.selected) ? record2.selected.filter((item) => typeof item === "string") : [];
      const custom = typeof record2.custom === "string" && record2.custom.trim().length > 0 ? record2.custom.trim() : void 0;
      if (selected.length === 0 && custom === void 0) throw invalid2(`answer ${id} is empty`);
      answers.push({ id, selected, ...custom === void 0 ? {} : { custom } });
    }
    return answers;
  }
  const answerPending = async (body) => {
    const bookId = requiredString(body, "bookId", 80);
    const sessionId = requiredString(body, "sessionId", 160);
    const callId = requiredString(body, "callId", 160);
    const answers = answerListOf(body.answers);
    const writing = await service.sessionFor(bookId);
    const analysis = await service.analysisSession(bookId);
    if (sessionId !== writing && sessionId !== analysis) {
      throw invalid2("session does not belong to this book");
    }
    const controller = sessionControllerOf();
    if (typeof controller?.resolveAgent !== "function") {
      throw new MotaiError("unavailable", "sessionController cannot resolve the session", 503);
    }
    const questions = serviceOf("userQuestions");
    if (questions?.answer === void 0) {
      throw new MotaiError("unavailable", "userQuestions is unavailable in this profile", 503);
    }
    const resolved = await controller.resolveAgent(sessionId);
    const agent = resolved.agent;
    if (agent === void 0 || typeof agent.id !== "string") throw notFound("session is not live");
    try {
      const accepted = await questions.answer(agent, callId, { answers });
      pendingCalls.delete(callId);
      return { accepted: true, queued: accepted === false };
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause);
      if (message.includes("REPLY_QUEUED")) {
        pendingCalls.delete(callId);
        return { accepted: true, queued: true };
      }
      throw conflict(message);
    }
  };
  const ANALYSIS_LAYER_LABEL = {
    world: "\u8BBE\u5B9A",
    cast: "\u4EBA\u7269",
    plot: "\u60C5\u8282",
    beats: "\u7EC6\u7EB2",
    state: "\u72B6\u6001"
  };
  const chapterRangeLabel = (run2) => {
    const number = (id) => /ch-(\d{3,})/i.exec(id)?.[1] ?? "";
    const from = number(run2.chapters[0]?.id ?? "");
    const to = number(run2.chapters.at(-1)?.id ?? "");
    if (from.length === 0 || to.length === 0) return `${run2.chapters.length} \u7AE0`;
    return `ch-${from}\u2013ch-${to}`;
  };
  const buildAnalysisPrompt = async (bookId, runId, extract, reuse) => {
    const run2 = await service.analysisRun(bookId, runId);
    if (!run2) throw new MotaiError("not_found", `analysis run not found: ${runId}`, 404);
    const base = `${ANALYSIS_DIR}/runs/${run2.runId}`;
    const label = ANALYSIS_LAYER_LABEL[run2.layer];
    const lines = [
      `\u3010\u8BC6\u522B\u4EFB\u52A1\u3011\u5C42=${label}\uFF08${run2.layer}\uFF09\xB7 ${run2.chapters.length} \u7AE0\uFF08${chapterRangeLabel(run2)}\uFF09\xB7 \u6DF1\u5EA6=${run2.depth === "deep" ? "\u7CBE\u8BFB" : "\u6807\u51C6"}`,
      `\u7AE0\u8282\u5FEB\u7167\uFF08\u53EA\u8BFB\uFF09\uFF1A${base}/chapters/\uFF1B\u9010\u7AE0\u6E05\u5355\u4E0E\u5B57\u6570\uFF1A${base}/pending.txt`,
      extract.length > 0 ? `\u9700\u8981\u65B0\u62BD\u5E95\u7A3F\u7684 ${extract.length} \u7AE0\uFF1A${extract.map((id) => basename3(id)).join("\u3001")}` : "\u8FD9\u4E00\u6279\u7684\u5E95\u7A3F\u90FD\u5DF2\u5728\u5E93\u91CC\uFF1A\u76F4\u63A5\u88C5\u914D\uFF0C\u4E0D\u8981\u91CD\u8BFB\u6B63\u6587\u3002",
      reuse.length > 0 ? `\u76F4\u63A5\u590D\u7528\u5DF2\u6709\u5E95\u7A3F\u7684 ${reuse.length} \u7AE0\uFF1A${reuse.map((id) => basename3(id)).join("\u3001")}\uFF08\u5728 ${ANALYSIS_DIR}/extract/ \u4E0B\uFF09` : "",
      `\u6B65\u9AA4\uFF1A\u2460 \u52A0\u8F7D\u6280\u80FD motai-analyze\uFF1B\u2461 \u9010\u7AE0\u8BFB\u5FEB\u7167\uFF0C\u5E95\u7A3F\u5199\u5230 ${ANALYSIS_DIR}/extract/<\u7AE0 id \u53BB\u6389 chapters/ \u524D\u7F00>.md\uFF08\u5982 chapters/vol-01/ch-0007-x.md \u2192 ${ANALYSIS_DIR}/extract/vol-01/ch-0007-x.md\uFF1B${ANALYSIS_DIR}/extract/chapters/ \u4E0B\u5DF2\u6709\u7684\u65E7\u5361\u76F4\u63A5\u590D\u7528\uFF09\uFF1B\u2462 \u628A${label}\u5C42\u6682\u5B58\u6587\u6863\u5199\u5230 ${base}/files/<\u4E66\u5185\u8DEF\u5F84>\uFF08\u53EA\u5199\u81EA\u52A8\u533A\uFF0C\u533A\u5916\u4E00\u5B57\u4E0D\u52A8\uFF09\uFF1B\u2463 \u6700\u540E\u5199 ${base}/report.md\u3002`,
      run2.layer === "beats" ? `\u8FD9\u4E00\u5C42\u662F\u7EC6\u7EB2\uFF1A\u4E0D\u7528\u5E95\u7A3F\uFF0C\u8BFB\u6BCF\u4E00\u7AE0\u5FEB\u7167\uFF0C\u628A 5\u20138 \u4E2A beat \u5199\u8FDB ${base}/files/plot/beats/<\u5377>/<\u7AE0>.md\u3002` : "",
      run2.depth === "deep" ? "\u7CBE\u8BFB\u6863\uFF1A\u6BCF 4 \u7AE0\u6D3E\u4E00\u4E2A\u5B50\u4EE3\u7406\u62BD\u5E95\u7A3F\uFF08\u56DE\u4F20\u540C\u4E00\u683C\u5F0F\uFF09\uFF0C\u4F60\u53EA\u8D1F\u8D23\u5408\u5E76\u4E0E\u88C5\u914D\u3002" : "",
      "\u4E0D\u8981\u6539 chapters/ \u4E0B\u7684\u4E66\u7A3F\uFF0C\u4E0D\u8981\u6539\u4EFB\u4F55\u5C42\u6587\u6863\u672C\u4F53\uFF0C\u4E0D\u8981\u5EFA world/arcs\uFF0C\u4E0D\u8981 git \u63D0\u4EA4\uFF1B\u53EA\u6709\u4F5C\u8005\u70B9\u300C\u5E94\u7528\u300D\u624D\u4F1A\u843D\u76D8\u3002"
    ];
    return lines.filter((line) => line.length > 0).join("\n");
  };
  const sendAnalysisPrompt = async (bookId, sessionId, run2, extract, reuse) => {
    const controller = sessionControllerOf();
    if (!controller) {
      throw new MotaiError("unavailable", "sessionController is unavailable in this profile", 503);
    }
    const content = await buildAnalysisPrompt(bookId, run2.runId, extract, reuse);
    try {
      await assertSessionModel(bookId, sessionId);
    } catch (cause) {
      console.warn(
        "[motai] model not applied to the analysis session:",
        cause instanceof Error ? cause.message : cause
      );
    }
    try {
      await controller.prompt(
        {
          requestId: `motai-analysis-${run2.runId}-${Math.random().toString(36).slice(2, 8)}`,
          sessionId,
          mode: "queue",
          content: [{ type: "text", text: content }]
        },
        AbortSignal.timeout(15e3)
      );
    } catch (cause) {
      const reason = cause instanceof Error ? cause.message : String(cause);
      throw new MotaiError("unavailable", `analysis session refused the request: ${reason}`, 503);
    }
  };
  const startAnalysisRun = async (body) => {
    const bookId = requiredString(body, "bookId", 80);
    const layer = requiredString(body, "layer", 20);
    if (!isAnalysisLayer(layer)) throw invalid2(`unknown analysis layer: ${layer}`);
    const volume = optionalString(body, "volume", 40) ?? null;
    const depth = body.depth === "deep" ? "deep" : "standard";
    const overwriteBeats = body.overwriteBeats === true;
    if (!sessionControllerOf()) {
      throw new MotaiError("unavailable", "sessionController is unavailable in this profile", 503);
    }
    const session = await ensureAnalysisSession(bookId);
    const { run: run2, extract, reuse } = await service.startAnalysis(bookId, {
      bookId,
      layer,
      volume,
      depth,
      overwriteBeats,
      sessionId: session.sessionId
    });
    await watchAnalysis(bookId, run2.runId, session.sessionId);
    try {
      await sendAnalysisPrompt(bookId, session.sessionId, run2, extract, reuse);
    } catch (cause) {
      analysisWatches.delete(session.sessionId);
      await service.discardAnalysis(bookId, run2.runId).catch(() => void 0);
      throw cause;
    }
    return { runId: run2.runId, sessionId: session.sessionId };
  };
  const continueAnalysisRun = async (body) => {
    const bookId = requiredString(body, "bookId", 80);
    const runId = requiredString(body, "runId", 60);
    if (!sessionControllerOf()) {
      throw new MotaiError("unavailable", "sessionController is unavailable in this profile", 503);
    }
    const session = await ensureAnalysisSession(bookId);
    const { run: run2, extract, reuse } = await service.resumeAnalysis(
      bookId,
      runId,
      session.sessionId
    );
    await watchAnalysis(bookId, run2.runId, session.sessionId);
    await sendAnalysisPrompt(bookId, session.sessionId, run2, extract, reuse);
    return { runId: run2.runId, sessionId: session.sessionId };
  };
  const textOfMessage2 = (message) => {
    const content = message.content;
    if (typeof content === "string") return content;
    if (!Array.isArray(content)) return "";
    let text4 = "";
    for (const part of content) {
      if (part === null || typeof part !== "object") continue;
      const block2 = part;
      if (block2.type === "text" && typeof block2.text === "string") text4 += block2.text;
    }
    return text4;
  };
  const lastAnswer = (sessionId) => {
    const sessions = serviceOf("sessions");
    const session = sessions?.get?.(sessionId);
    const messages = typeof session?.deriveMessages === "function" ? session.deriveMessages() : [];
    for (let index = messages.length - 1; index >= 0; index -= 1) {
      const message = messages[index];
      if (message?.role !== "assistant") continue;
      const text4 = textOfMessage2(message).trim();
      if (text4.length === 0) continue;
      const bytes = new TextEncoder().encode(text4);
      if (bytes.length <= RECEIPT_MAX_BYTES) return { text: text4, truncated: false };
      return { text: new TextDecoder().decode(bytes.slice(0, RECEIPT_MAX_BYTES)), truncated: true };
    }
    return { text: "", truncated: false };
  };
  const rpcIdOf = (message) => {
    const source = message.source;
    return typeof source?.rpcId === "string" ? source.rpcId : "";
  };
  const answerOf = (sessionId, requestId) => {
    const sessions = serviceOf("sessions");
    const session = sessions?.get?.(sessionId);
    const messages = typeof session?.deriveMessages === "function" ? session.deriveMessages() : [];
    let at = -1;
    for (let index = messages.length - 1; index >= 0; index -= 1) {
      if (messages[index]?.role === "user" && rpcIdOf(messages[index]) === requestId) {
        at = index;
        break;
      }
    }
    if (at < 0) return { accepted: false, text: "", truncated: false };
    let text4 = "";
    for (let index = at + 1; index < messages.length; index += 1) {
      const message = messages[index];
      if (message.role === "user" && rpcIdOf(message).length > 0) break;
      if (message.role !== "assistant") continue;
      const body = textOfMessage2(message).trim();
      if (body.length > 0) text4 = body;
    }
    const bytes = new TextEncoder().encode(text4);
    if (bytes.length <= RECEIPT_MAX_BYTES) return { accepted: true, text: text4, truncated: false };
    return {
      accepted: true,
      text: new TextDecoder().decode(bytes.slice(0, RECEIPT_MAX_BYTES)),
      truncated: true
    };
  };
  const sessionStateOf = async (bookId) => {
    const sessionId = await service.sessionFor(bookId);
    if (!sessionId) return { sessionId: null, running: false, queue: [], pendingInput: [] };
    const controller = serviceOf("sessionController");
    if (typeof controller?.state !== "function") {
      return { sessionId, running: false, queue: [], pendingInput: [] };
    }
    try {
      const state = await controller.state({ sessionId }, AbortSignal.timeout(5e3));
      return {
        sessionId,
        running: state.running === true,
        queue: (state.queue ?? []).map((item) => ({
          requestId: typeof item.rpcId === "string" ? item.rpcId : null,
          placement: typeof item.placement === "string" ? item.placement : "queued"
        })),
        pendingInput: (state.pendingInput ?? []).filter((item) => typeof item === "string")
      };
    } catch {
      return { sessionId, running: false, queue: [], pendingInput: [] };
    }
  };
  const pathInside = (child, parent) => {
    const left = child.replace(/[\\/]+$/, "");
    const right = parent.replace(/[\\/]+$/, "");
    return left !== right && left.startsWith(`${right}${sep3}`);
  };
  const realOrResolved = async (value) => {
    const missing = [];
    let current = resolve2(value);
    for (; ; ) {
      try {
        const real = await realpath(current);
        return missing.length === 0 ? real : join9(real, ...missing.reverse());
      } catch {
        const parent = dirname6(current);
        if (parent === current) return resolve2(value);
        missing.push(basename3(current));
        current = parent;
      }
    }
  };
  const countBooks = async (root) => {
    const entries = await nodeBookRepo.listDir(root).catch(() => null);
    if (!entries) return 0;
    let count2 = 0;
    for (const entry of entries) {
      if (entry.type !== "directory" || entry.name.startsWith(".")) continue;
      const raw = await nodeBookRepo.readText(join9(root, entry.name, "book.json")).catch(() => null);
      if (!raw) continue;
      try {
        const meta = JSON.parse(raw);
        if (meta.id === entry.name) count2 += 1;
      } catch {
      }
    }
    return count2;
  };
  const canWrite = async (path) => {
    const probe = join9(path, `.motai-write-test-${process.pid.toString(36)}-${Date.now().toString(36)}`);
    try {
      await nodeBookRepo.writeText(probe, "ok");
      await nodeBookRepo.remove(probe);
      return true;
    } catch {
      return false;
    }
  };
  const checkLibrary = async (raw) => {
    const resolved = resolveLibraryRoot();
    const { path, absolute: absolute2 } = libraryPath(raw);
    const realTarget = await realOrResolved(path);
    const realCurrent = await realOrResolved(library);
    const home = homedir2();
    const configDir = dirname6(configFilePath());
    const dshHome = process.env.DSH_HOME?.trim() ? resolve2(process.env.DSH_HOME.trim()) : "";
    const volumeRoot = dirname6(path) === path;
    const unsafe = !absolute2 || volumeRoot || path === resolve2(home) || path === configDir || dshHome.length > 0 && path === dshHome;
    const sameRoot = realTarget === realCurrent;
    const insideCurrent = pathInside(realTarget, realCurrent);
    const containsCurrent = pathInside(realCurrent, realTarget);
    const inspect = absolute2 && !unsafe;
    const info = await nodeBookRepo.stat(path).catch(() => null);
    const exists = info !== null;
    const isDirectory = info?.type === "directory";
    let entryCount = 0;
    let isEmpty = false;
    let isLibrary = false;
    let bookCount = 0;
    if (isDirectory && inspect) {
      const entries = await nodeBookRepo.listDir(path).catch(() => []);
      entryCount = entries.length;
      isEmpty = entryCount === 0;
      bookCount = await countBooks(path);
      const privateDir = await nodeBookRepo.stat(join9(path, ".motai")).catch(() => null);
      isLibrary = privateDir?.type === "directory" || bookCount > 0;
    }
    const parentInfo = await nodeBookRepo.stat(dirname6(path)).catch(() => null);
    const parentExists = parentInfo?.type === "directory";
    const writable = !inspect ? false : isDirectory ? await canWrite(path) : parentExists ? await canWrite(dirname6(path)) : false;
    const needsConfirm = exists && isDirectory && !isEmpty && !isLibrary;
    const canUse = absolute2 && !unsafe && !insideCurrent && !sameRoot && isDirectory && writable;
    return {
      path,
      editable: resolved.source !== "env",
      absolute: absolute2,
      unsafe,
      insideCurrent,
      containsCurrent,
      sameRoot,
      exists,
      isDirectory,
      isEmpty,
      isLibrary,
      parentExists,
      writable,
      bookCount,
      entryCount,
      needsConfirm,
      canUse
    };
  };
  const copyTree = async (repo, from, to) => {
    await repo.ensureDir(to);
    const entries = await repo.listDir(from);
    for (const entry of entries) {
      if (entry.type === "symlink") continue;
      const source = join9(from, entry.name);
      const target = join9(to, entry.name);
      if (entry.type === "directory") {
        await copyTree(repo, source, target);
      } else {
        const bytes = await repo.readBytes(source);
        if (bytes) await repo.writeBytes(target, bytes);
      }
    }
  };
  const switchLibrary = async (raw, confirm, create) => {
    const checked = await checkLibrary(raw);
    if (!checked.editable) {
      throw new MotaiError("env_override", "library root is pinned by MOTAI_LIBRARY", 409);
    }
    if (!checked.absolute || checked.unsafe) {
      throw new MotaiError("unsafe_path", `not a usable library path: ${checked.path}`, 400);
    }
    if (checked.sameRoot) {
      throw new MotaiError("same_root", "this is already the active library", 409);
    }
    if (checked.insideCurrent) {
      throw new MotaiError("inside_library", "the new library cannot live inside the current one", 400);
    }
    if (checked.exists && !checked.isDirectory) {
      throw new MotaiError("not_directory", `not a directory: ${checked.path}`, 400);
    }
    if (!checked.exists && !checked.parentExists && !create) {
      throw new MotaiError(
        "library_missing",
        `parent folder does not exist: ${dirname6(checked.path)}`,
        409
      );
    }
    if (checked.needsConfirm && !confirm) {
      throw new MotaiError(
        "needs_confirm",
        "the folder is not empty and does not look like a library",
        409
      );
    }
    if (checked.exists && !checked.writable) {
      throw new MotaiError("not_writable", `not writable: ${checked.path}`, 400);
    }
    const warnings = [];
    if (!checked.exists) {
      try {
        await nodeBookRepo.ensureDir(checked.path);
      } catch (cause) {
        throw new MotaiError(
          "not_writable",
          `could not create ${checked.path}: ${cause instanceof Error ? cause.message : String(cause)}`,
          400
        );
      }
    }
    let previousSettings = null;
    try {
      previousSettings = await service.readSettings();
    } catch (cause) {
      warnings.push(`previous settings could not be read: ${cause instanceof Error ? cause.message : String(cause)}`);
    }
    const seeded = { settings: false, skeleton: false };
    const nextStateFile = join9(checked.path, ".motai", "state.json");
    const nextStateInfo = await nodeBookRepo.stat(nextStateFile).catch(() => null);
    if (!nextStateInfo && previousSettings) {
      await createStatePort(nodeBookRepo, checked.path).write({
        lastBookId: null,
        sessions: {},
        settings: previousSettings
      });
      seeded.settings = true;
    }
    const previousSkeleton = join9(library, ".motai", "skeleton");
    const nextSkeleton = join9(checked.path, ".motai", "skeleton");
    const skeletonInfo = await nodeBookRepo.stat(previousSkeleton).catch(() => null);
    const nextSkeletonInfo = await nodeBookRepo.stat(nextSkeleton).catch(() => null);
    if (skeletonInfo?.type === "directory" && !nextSkeletonInfo) {
      try {
        await copyTree(nodeBookRepo, previousSkeleton, nextSkeleton);
        seeded.skeleton = true;
      } catch (cause) {
        warnings.push(`skeleton could not be copied: ${cause instanceof Error ? cause.message : String(cause)}`);
      }
    }
    const candidate = serviceFor(checked.path);
    const state = await candidate.state();
    writeLibraryRoot(checked.path);
    ensureLibrary();
    return { health: health(), state, seeded, warnings };
  };
  const agentCwds = () => {
    const agents = serviceOf("agents");
    if (!agents || typeof agents.list !== "function") return { cwds: [], available: false };
    try {
      const list2 = agents.list();
      if (!Array.isArray(list2)) return { cwds: [], available: false };
      const cwds = [];
      for (const entry of list2) {
        const cwd = entry?.session?.header?.cwd;
        if (typeof cwd === "string" && cwd.length > 0) cwds.push(cwd);
      }
      return { cwds, available: true };
    } catch {
      return { cwds: [], available: false };
    }
  };
  const insideLibrary = async (cwd, root) => {
    const target = await realOrResolved(cwd);
    const base = await realOrResolved(root);
    return target === base || pathInside(target, base);
  };
  const bookBusy = async (bookDir, cwds) => {
    for (const cwd of cwds) {
      if (await insideLibrary(cwd, bookDir)) return true;
    }
    return false;
  };
  const titleOfInstalledBook = async (id) => {
    const raw = await nodeBookRepo.readText(join9(library, id, "book.json")).catch(() => null);
    if (raw === null) return void 0;
    try {
      const meta = JSON.parse(raw);
      return typeof meta.title === "string" ? meta.title.trim() || void 0 : void 0;
    } catch {
      return void 0;
    }
  };
  const stagedPackage = async (uploadId) => {
    const path = stagingPath(library, uploadId);
    const info = await stat4(path).catch(() => null);
    if (!info || !info.isFile()) {
      throw new MotaiError("not_found", `upload not found: ${uploadId} (it may have expired)`, 404);
    }
    if (info.size > LIBRARY_PACKAGE_MAX_BYTES) {
      throw new MotaiError(
        "archive_too_large",
        `library package is larger than ${LIBRARY_PACKAGE_MAX_BYTES} bytes`,
        413
      );
    }
    return readStaged(library, uploadId);
  };
  const localDate = (now) => {
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  };
  const uniqueExportName = async (dest) => {
    const base = `MoTai-${localDate(/* @__PURE__ */ new Date())}`;
    for (let index = 1; index <= 99; index += 1) {
      const name = index === 1 ? `${base}.zip` : `${base}-${index}.zip`;
      const info = await nodeBookRepo.stat(join9(dest, name)).catch(() => null);
      if (!info) return name;
    }
    throw new MotaiError("conflict", "too many backups in this folder for today", 409);
  };
  const importTimestamp = (now) => {
    const pad = (value) => String(value).padStart(2, "0");
    return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  };
  const verifyImportedBook = async (dir, id) => {
    const raw = await nodeBookRepo.readText(join9(dir, "book.json")).catch(() => null);
    if (raw === null) throw new MotaiError("archive_corrupt", `imported book has no book.json: ${id}`, 400);
    let meta;
    try {
      meta = JSON.parse(raw);
    } catch {
      throw new MotaiError("archive_corrupt", `imported book.json is not valid JSON: ${id}`, 400);
    }
    const record2 = meta;
    if (!record2 || typeof record2 !== "object" || record2.id !== id) {
      throw new MotaiError("archive_corrupt", `imported book.json id does not match its folder: ${id}`, 400);
    }
    if (typeof record2.title !== "string" || record2.title.trim().length === 0) {
      throw new MotaiError("archive_corrupt", `imported book.json has no title: ${id}`, 400);
    }
  };
  const routes = [
    route("GET", "/health", async () => health()),
    route("GET", "/state", async () => service.state()),
    route("POST", "/library/check", async (request) => {
      const body = await readJson(request);
      return checkLibrary(requiredString(body, "path", 4096));
    }),
    route("POST", "/library/switch", async (request) => {
      const body = await readJson(request);
      return switchLibrary(
        requiredString(body, "path", 4096),
        body.confirm === true,
        body.create === true
      );
    }),
    route("POST", "/library/export", async (request) => {
      const body = await readJson(request);
      const dest = libraryPath(requiredString(body, "destDir", 4096)).path;
      const info = await stat4(dest).catch(() => null);
      if (!info || !info.isDirectory()) {
        throw new MotaiError("not_directory", `not a directory: ${dest}`, 400);
      }
      const realDest = await realOrResolved(dest);
      const realLibrary = await realOrResolved(library);
      if (realDest === realLibrary || pathInside(realDest, realLibrary)) {
        throw new MotaiError("inside_library", "the backup folder cannot live inside the library", 400);
      }
      if (!await canWrite(dest)) {
        throw new MotaiError("not_writable", `not writable: ${dest}`, 400);
      }
      const state = await service.state();
      if (state.books.length === 0) {
        throw new MotaiError("empty_library", "there are no books to export", 409);
      }
      const agents = agentCwds();
      const collected = await collectLibrary({
        repo: nodeBookRepo,
        libraryRoot: library,
        books: state.books.map((book) => ({
          id: book.id,
          title: book.title,
          author: book.author,
          chapterCount: book.chapterCount,
          words: book.words
        })),
        broken: state.broken.map((book) => ({ dir: book.dir, reason: book.reason })),
        appVersion: installedVersion()
      });
      const bytes = writeZip(collected.entries, { deflate: shouldDeflate });
      if (bytes.length > LIBRARY_PACKAGE_MAX_BYTES) {
        throw new MotaiError(
          "archive_too_large",
          `library package is larger than ${LIBRARY_PACKAGE_MAX_BYTES} bytes`,
          413
        );
      }
      const name = await uniqueExportName(dest);
      const target = join9(dest, name);
      const temporary = join9(dest, `.${name}.tmp-${process.pid.toString(36)}-${Date.now().toString(36)}`);
      try {
        await nodeBookRepo.writeBytes(temporary, bytes);
        await nodeBookRepo.rename(temporary, target);
      } catch (cause) {
        await nodeBookRepo.remove(temporary).catch(() => void 0);
        throw new MotaiError(
          "not_writable",
          `could not write ${target}: ${cause instanceof Error ? cause.message : String(cause)}`,
          400
        );
      }
      let activeSessions = 0;
      for (const cwd of agents.cwds) {
        if (await insideLibrary(cwd, library)) activeSessions += 1;
      }
      const warnings = [...collected.manifest.warnings];
      if (!agents.available) {
        warnings.push("active sessions could not be checked; the export is a disk snapshot");
      }
      return {
        path: target,
        bytes: bytes.length,
        books: state.books.length,
        warnings,
        activeSessions
      };
    }),
    route("POST", "/library/import/preview", async (request) => {
      const body = await readJson(request);
      const uploadId = requiredString(body, "uploadId", 40);
      const bytes = await stagedPackage(uploadId);
      const parsed = parseLibraryPackage(bytes);
      const state = await service.state();
      const agents = agentCwds();
      const warnings = [...parsed.warnings];
      if (!agents.available) {
        warnings.push("active sessions could not be checked; replacing a busy book may interrupt a running session");
      }
      const books = [];
      for (const book of parsed.books) {
        const dir = join9(library, book.id);
        const existing = await nodeBookRepo.stat(dir).catch(() => null);
        const conflict2 = existing !== null;
        const sameTitle = state.books.find(
          (entry) => entry.id !== book.id && entry.title === book.title
        );
        books.push({
          id: book.id,
          title: book.title,
          author: book.author,
          chapters: book.chapters,
          words: book.words,
          bytes: book.bytes,
          conflict: conflict2,
          busy: conflict2 && agents.available ? await bookBusy(dir, agents.cwds) : false,
          ...conflict2 ? { existingTitle: await titleOfInstalledBook(book.id) ?? void 0 } : {},
          ...sameTitle ? { sameTitleAs: sameTitle.title } : {}
        });
      }
      const skeletonDir = await nodeBookRepo.stat(join9(library, ".motai", "skeleton")).catch(() => null);
      return {
        formatVersion: parsed.manifest.formatVersion,
        createdAt: parsed.manifest.createdAt,
        appVersion: parsed.manifest.appVersion,
        libraryName: parsed.manifest.libraryName,
        books,
        skeleton: parsed.skeleton && !skeletonDir ? "install" : "keep",
        warnings,
        totalBytes: bytes.length,
        totalBooks: parsed.books.length
      };
    }),
    route("POST", "/library/import/commit", async (request) => {
      const body = await readJson(request);
      const uploadId = requiredString(body, "uploadId", 40);
      const requested = (stringList(body, "import") ?? []).map((id) => id.trim()).filter((id) => id.length > 0);
      if (requested.length === 0) throw invalid2("select at least one book to import");
      if (requested.length > 2e3) throw invalid2("too many books selected");
      const selected = [...new Set(requested)];
      const replace = new Set(
        (stringList(body, "replace") ?? []).map((id) => id.trim()).filter((id) => id.length > 0)
      );
      for (const id of selected) {
        if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(id)) {
          throw invalid2(`invalid book id: ${id}`);
        }
      }
      const bytes = await stagedPackage(uploadId);
      const parsed = parseLibraryPackage(bytes);
      const available = new Map(parsed.books.map((book) => [book.id, book]));
      const missing = selected.filter((id) => !available.has(id));
      if (missing.length > 0) throw invalid2(`library package has no book: ${missing.join(", ")}`);
      const stamp = `${importTimestamp(/* @__PURE__ */ new Date())}-${Math.random().toString(36).slice(2, 6)}`;
      const tempRoot = join9(library, ".motai", "import", stamp);
      const trashRoot = join9(library, ".motai", "trash", stamp);
      try {
        await nodeBookRepo.ensureDir(tempRoot);
      } catch (cause) {
        throw new MotaiError(
          "import_failed",
          `could not create the import folder: ${cause instanceof Error ? cause.message : String(cause)}`,
          500
        );
      }
      const agents = agentCwds();
      const imported = [];
      const replaced = [];
      const failed = [];
      let trashUsed = false;
      let skeleton = "kept";
      const fail = (id, cause) => {
        failed.push({
          id,
          code: cause instanceof MotaiError ? cause.code : "import_failed",
          message: cause instanceof Error ? cause.message : String(cause)
        });
      };
      for (const id of selected) {
        const dir = join9(library, id);
        const existing = await nodeBookRepo.stat(dir).catch(() => null);
        const wantsReplace = replace.has(id) && existing !== null;
        try {
          if (existing && !wantsReplace) {
            throw new MotaiError(
              "book_conflict",
              `a book with this id already exists: ${id}`,
              409
            );
          }
          if (wantsReplace && agents.available && await bookBusy(dir, agents.cwds)) {
            throw new MotaiError("book_busy", `a writing session is using this book: ${id}`, 409);
          }
          const stagingBook = join9(tempRoot, id);
          await nodeBookRepo.remove(stagingBook).catch(() => void 0);
          await extractBook({
            repo: nodeBookRepo,
            entries: parsed.entries,
            id,
            destDir: stagingBook
          });
          await verifyImportedBook(stagingBook, id);
          if (wantsReplace) {
            if (agents.available && await bookBusy(dir, agents.cwds)) {
              throw new MotaiError("book_busy", `a writing session is using this book: ${id}`, 409);
            }
            await nodeBookRepo.ensureDir(trashRoot);
            const trashBook = join9(trashRoot, id);
            await nodeBookRepo.remove(trashBook).catch(() => void 0);
            await nodeBookRepo.rename(dir, trashBook);
            try {
              await nodeBookRepo.rename(stagingBook, dir);
            } catch (cause) {
              await nodeBookRepo.rename(trashBook, dir).catch(() => void 0);
              throw new MotaiError(
                "not_writable",
                `could not install ${id}; the old book should still be at ${dir} (backup: ${trashBook}): ${cause instanceof Error ? cause.message : String(cause)}`,
                500
              );
            }
            trashUsed = true;
            replaced.push(id);
          } else {
            try {
              await nodeBookRepo.rename(stagingBook, dir);
            } catch (cause) {
              if (await nodeBookRepo.stat(dir).catch(() => null)) {
                throw new MotaiError("book_conflict", `a book with this id appeared during import: ${id}`, 409);
              }
              throw cause;
            }
          }
          imported.push(id);
          try {
            await ensureRepo(dir);
            await commitSnapshot(dir, "\u4ECE\u5907\u4EFD\u5305\u5BFC\u5165");
          } catch (cause) {
            console.warn("[motai] import snapshot skipped:", cause instanceof Error ? cause.message : cause);
          }
        } catch (cause) {
          fail(id, cause);
        }
      }
      if (parsed.skeleton) {
        const skeletonTarget = join9(library, ".motai", "skeleton");
        const existing = await nodeBookRepo.stat(skeletonTarget).catch(() => null);
        if (!existing) {
          try {
            await extractSkeleton({
              repo: nodeBookRepo,
              entries: parsed.entries,
              destDir: skeletonTarget
            });
            skeleton = "installed";
          } catch (cause) {
            failed.push({
              id: "library/skeleton",
              code: "import_failed",
              message: `could not install the book skeleton: ${cause instanceof Error ? cause.message : String(cause)}`
            });
          }
        }
      }
      await nodeBookRepo.remove(tempRoot).catch(() => void 0);
      if (failed.length === 0) {
        await dropStaged(library, uploadId).catch(() => void 0);
      }
      const skipped = parsed.books.map((book) => book.id).filter((id) => !selected.includes(id));
      return {
        imported,
        replaced,
        skipped,
        failed,
        skeleton,
        ...trashUsed ? { trashDir: trashRoot } : {}
      };
    }),
    route("POST", "/settings/save", async (request) => {
      const body = await readJson(request);
      const rawDefault = body.defaultModel;
      const defaultModel = rawDefault === void 0 ? void 0 : rawDefault === null ? null : normalizeModelSelection(rawDefault);
      if (defaultModel === null && rawDefault !== null) {
        throw invalid2("defaultModel needs a provider and a model");
      }
      const saved = await service.saveSettings({
        ...body.autosaveMs === void 0 ? {} : { autosaveMs: Number(body.autosaveMs) },
        ...body.contextBudgetBytes === void 0 ? {} : { contextBudgetBytes: Number(body.contextBudgetBytes) },
        ...body.defaultExportFormat === "md" || body.defaultExportFormat === "txt" ? { defaultExportFormat: body.defaultExportFormat } : {},
        ...typeof body.snapshotPerTurn === "boolean" ? { snapshotPerTurn: body.snapshotPerTurn } : {},
        ...body.dailyGoal === void 0 ? {} : { dailyGoal: Number(body.dailyGoal) },
        ...body.weeklyGoal === void 0 ? {} : { weeklyGoal: Number(body.weeklyGoal) },
        ...body.shelfModules && typeof body.shelfModules === "object" && !Array.isArray(body.shelfModules) ? { shelfModules: body.shelfModules } : {},
        ...defaultModel === void 0 ? {} : { defaultModel }
      });
      if (defaultModel !== void 0) await publishDefault(defaultModel);
      return saved;
    }),
    /*
     * 图片模型：设置与出图。
     *
     * 密钥只在这三条写/用它的路由里出现，而且不出本进程：客户端拿到的是
     * `hasKey` 和一张排好版的图，永远不是 key 本身。
     */
    route("GET", "/image-model", async () => imageView()),
    route("POST", "/image-model/save", async (request) => {
      const body = await readJson(request);
      const { config } = await imageConfigOf(body);
      if (!isHttpUrl(config.baseUrl)) throw invalid2("baseUrl must be an http(s) URL");
      if (config.model.length === 0) throw invalid2("model is required");
      const saved = await service.saveImageModel(config);
      const apiKey = optionalString(body, "apiKey", 4096)?.trim();
      if (apiKey !== void 0 && apiKey.length > 0) await setImageKey(saved.provider, apiKey);
      return imageView();
    }),
    route("POST", "/image-model/test", async (request) => {
      const body = await readJson(request);
      const { config, saved } = await imageConfigOf(body);
      const sameAsSaved = config.provider === saved.provider && config.baseUrl === saved.baseUrl && config.model === saved.model;
      const posted = optionalString(body, "apiKey", 4096)?.trim();
      const key = posted !== void 0 && posted.length > 0 ? posted : await imageKeyOf(config.provider);
      const started = Date.now();
      const done = async (result) => {
        if (sameAsSaved) await service.recordImageCheck(result).catch(() => void 0);
        return { ...result, ms: Date.now() - started };
      };
      if (!isHttpUrl(config.baseUrl)) {
        return done({ ok: false, message: "\u63A5\u53E3\u5730\u5740\u8981\u586B http(s) \u5F00\u5934\u7684\u5B8C\u6574\u5730\u5740" });
      }
      if (config.model.length === 0) return done({ ok: false, message: "\u8FD8\u6CA1\u586B\u6A21\u578B ID" });
      if (key === void 0) {
        return done({ ok: false, message: "\u8FD8\u6CA1\u6709\u5BC6\u94A5\uFF1A\u5148\u5728\u4E0B\u9762\u7C98\u8D34\u670D\u52A1\u5546\u7684 API Key" });
      }
      try {
        const probe = await probeVendor(config, key);
        if (probe.ok) {
          return done({ ok: true, message: "\u5730\u5740\u4E0E\u5BC6\u94A5\u53EF\u7528\uFF08\u8FD9\u4E00\u6B65\u6CA1\u6709\u51FA\u56FE\uFF0C\u4E0D\u8BA1\u8D39\uFF09" });
        }
        if (!probe.unsupported) return done({ ok: false, message: probe.message });
        await drawWithVendor(config, key, "\u4E00\u5F20\u5B89\u9759\u7684\u7070\u84DD\u8272\u7EB8\u8D28\u7EB9\u7406\uFF0C\u7EAF\u80CC\u666F\uFF0C\u6CA1\u6709\u4EFB\u4F55\u6587\u5B57");
        return done({ ok: true, message: "\u8FD9\u5BB6\u6CA1\u6709\u514D\u8D39\u7684\u63A2\u6D4B\u63A5\u53E3\uFF0C\u5DF2\u771F\u5B9E\u51FA\u56FE\u9A8C\u8BC1\uFF08\u8FD9\u4E00\u6B21\u4F1A\u8BA1\u8D39\uFF09" });
      } catch (cause) {
        return done({ ok: false, message: cause instanceof Error ? cause.message : String(cause) });
      }
    }),
    route("POST", "/book/cover-image", async (request) => {
      const body = await readJson(request);
      const title = requiredString(body, "title", 120).trim();
      const author = optionalString(body, "author", 80)?.trim() ?? "";
      const summary = optionalString(body, "summary", 2e3)?.trim() ?? "";
      const hint = optionalString(body, "hint", 200)?.trim();
      const settings = await service.readImageModel();
      if (settings.baseUrl.length === 0 || settings.model.length === 0) {
        throw invalid2("\u8FD8\u6CA1\u914D\u7F6E\u56FE\u7247\u6A21\u578B\uFF1A\u5148\u5728\u300C\u8BBE\u7F6E \u2192 \u56FE\u7247\u6A21\u578B\u300D\u91CC\u586B\u597D\u670D\u52A1\u5546\u548C\u6A21\u578B");
      }
      const key = await imageKeyOf(settings.provider);
      if (key === void 0) {
        throw invalid2("\u56FE\u7247\u6A21\u578B\u8FD8\u6CA1\u6709\u5BC6\u94A5\uFF1A\u5148\u5728\u300C\u8BBE\u7F6E \u2192 \u56FE\u7247\u6A21\u578B\u300D\u91CC\u4FDD\u5B58 API Key");
      }
      const image = await drawWithVendor(
        settings,
        key,
        imagePromptOf({ title, author, summary, ...hint === void 0 || hint.length === 0 ? {} : { hint } })
      );
      return { image };
    }),
    route(
      "GET",
      "/book/tree",
      async (_request, url) => service.readTree(query(url, "bookId"))
    ),
    // Pickup point for a cover the agent drew: the client polls it while it waits.
    route(
      "GET",
      "/book/cover-draft",
      async (_request, url) => service.readCoverDraft(query(url, "bookId"))
    ),
    route("POST", "/book/open", async (request) => {
      const body = await readJson(request);
      const bookId = requiredString(body, "bookId", 80);
      await service.markOpened(bookId);
      return service.readTree(bookId);
    }),
    route("POST", "/book/create", async (request) => {
      const body = await readJson(request);
      const created = await service.createBook({
        title: requiredString(body, "title", 200),
        author: optionalString(body, "author", 200),
        summary: optionalString(body, "summary", 2e3),
        tags: body.tags,
        cover: body.cover,
        locale: localeOf(body),
        ...body.serialStatus === void 0 ? {} : { serialStatus: body.serialStatus },
        ...body.plannedChapters === void 0 ? {} : { plannedChapters: body.plannedChapters },
        ...body.guide === void 0 ? {} : { guide: body.guide }
      });
      try {
        await ensureRepo(bookDirOf(created.book.id));
        await commitSnapshot(bookDirOf(created.book.id), "\u521B\u5EFA\u4E66\u7A3F");
      } catch (cause) {
        console.warn("[motai] git init skipped:", cause instanceof Error ? cause.message : cause);
      }
      return created;
    }),
    route("POST", "/import/upload", async (request) => {
      const body = await readJson(request);
      const uploadId = requiredString(body, "uploadId", 40).toLowerCase();
      const index = Number(body.index);
      if (!Number.isInteger(index) || index < 0 || index > 4096) {
        throw invalid2("index must be a small non-negative integer");
      }
      if (index === 0) void sweepStaged(library).catch(() => void 0);
      const maxBytes = body.kind === "library" ? LIBRARY_PACKAGE_MAX_BYTES : IMPORT_MAX_BYTES;
      return appendChunk(
        library,
        uploadId,
        index,
        base64Bytes(body, "contentBase64", IMPORT_CHUNK_BYTES),
        maxBytes
      );
    }),
    route("POST", "/import/discard", async (request) => {
      const body = await readJson(request);
      await dropStaged(library, requiredString(body, "uploadId", 40));
      return { discarded: true };
    }),
    route("POST", "/import/preview", async (request) => {
      const body = await readJson(request);
      return previewManuscript({
        fileName: requiredString(body, "fileName", 300),
        bytes: await importBytes(body, library),
        patternId: optionalString(body, "patternId", 40),
        volumes: booleanOf(body, "volumes", true)
      });
    }),
    route("POST", "/import/commit", async (request) => {
      const body = await readJson(request);
      const imported = await service.importBook({
        title: requiredString(body, "title", 200),
        author: optionalString(body, "author", 200),
        locale: localeOf(body),
        fileName: requiredString(body, "fileName", 300),
        bytes: await importBytes(body, library),
        patternId: optionalString(body, "patternId", 40),
        volumes: booleanOf(body, "volumes", true)
      });
      try {
        const dir = bookDirOf(imported.book.id);
        await ensureRepo(dir);
        await commitSnapshot(dir, "\u5BFC\u5165\u4E66\u7A3F");
      } catch (cause) {
        console.warn("[motai] git init skipped:", cause instanceof Error ? cause.message : cause);
      }
      const uploadId = optionalString(body, "uploadId", 40);
      if (uploadId) await dropStaged(library, uploadId).catch(() => void 0);
      return imported;
    }),
    route("POST", "/book/update", async (request) => {
      const body = await readJson(request);
      return service.updateBook({
        bookId: requiredString(body, "bookId", 80),
        title: optionalString(body, "title", 200),
        author: optionalString(body, "author", 200),
        summary: optionalString(body, "summary", 2e3),
        tags: body.tags,
        // Keep the "absent vs null" distinction: absent leaves the cover alone.
        ..."cover" in body ? { cover: body.cover } : {},
        ...body.serialStatus === void 0 ? {} : { serialStatus: body.serialStatus },
        ..."plannedChapters" in body ? { plannedChapters: body.plannedChapters } : {}
      });
    }),
    // Repair path for a directory that holds a manuscript but cannot be listed:
    // the folder was renamed, its book.json was edited into invalid JSON, or it is a
    // copy of a book. The directory name becomes the id; the manuscript is untouched.
    route("POST", "/book/adopt", async (request) => {
      const body = await readJson(request);
      return service.adoptBook(requiredString(body, "dir", 120));
    }),
    /**
     * The navigation page (`README.md`): one document outside the five layers, at the
     * book root, where `assertDocPath` refuses to go — so it has its own pair of
     * verbs instead of `/doc?path=`.
     *
     * One route, two verbs: the Host's fetch registry refuses a second registration
     * for the same path, and that refusal fails the whole plugin activation.
     */
    {
      path: `${API_PREFIX}/book/readme`,
      methods: ["GET", "POST"],
      requestBody: "buffered",
      async fetch(request) {
        try {
          if (request.method === "POST") {
            const body = await readJson(request);
            if (typeof body.content !== "string") throw invalid2("content must be a string");
            const written = await service.writeReadme(
              requiredString(body, "bookId", 80),
              body.content
            );
            return json({ ok: true, data: written });
          }
          const bookId = new URL(request.url).searchParams.get("bookId") ?? "";
          const found = await service.readReadme(bookId);
          return json({
            ok: true,
            data: { content: found?.content ?? "", words: found?.words ?? 0, exists: found !== null }
          });
        } catch (cause) {
          return failure(cause);
        }
      }
    },
    route("POST", "/book/delete", async (request) => {
      const body = await readJson(request);
      await service.deleteBook(requiredString(body, "bookId", 80));
      return { deleted: true };
    }),
    route(
      "GET",
      "/chapter",
      async (_request, url) => service.readChapter(query(url, "bookId"), query(url, "chapterId"))
    ),
    route("POST", "/chapter/create", async (request) => {
      const body = await readJson(request);
      return service.createChapter({
        bookId: requiredString(body, "bookId", 80),
        volume: optionalString(body, "volume", 40),
        title: optionalString(body, "title", 120),
        locale: localeOf(body)
      });
    }),
    route("POST", "/chapter/save", async (request) => {
      const body = await readJson(request);
      const content = body.content;
      if (typeof content !== "string") throw invalid2("content must be a string");
      const etag = body.etag;
      if (etag !== void 0 && etag !== null && typeof etag !== "string") {
        throw invalid2("etag must be a string");
      }
      return service.saveChapter({
        bookId: requiredString(body, "bookId", 80),
        chapterId: requiredString(body, "chapterId", 400),
        content,
        etag: etag ?? null,
        force: body.force === true
      });
    }),
    route("POST", "/chapter/rename", async (request) => {
      const body = await readJson(request);
      return service.renameChapter({
        bookId: requiredString(body, "bookId", 80),
        chapterId: requiredString(body, "chapterId", 400),
        title: requiredString(body, "title", 120)
      });
    }),
    route("POST", "/chapter/delete", async (request) => {
      const body = await readJson(request);
      await service.deleteChapter({
        bookId: requiredString(body, "bookId", 80),
        chapterId: requiredString(body, "chapterId", 400)
      });
      return { deleted: true };
    }),
    route("POST", "/chapter/status", async (request) => {
      const body = await readJson(request);
      return service.setChapterStatus({
        bookId: requiredString(body, "bookId", 80),
        chapterId: requiredString(body, "chapterId", 400),
        status: statusOf(body)
      });
    }),
    /** The absolute and book-relative path of a chapter — for 复制路径 / 在 Finder 中显示. */
    route("GET", "/book/path", async (_request, url) => {
      const bookId = query(url, "bookId");
      const rel = queryOptional(url, "path");
      return {
        relative: rel,
        absolute: service.bookPath(bookId, rel.length > 0 ? rel : void 0)
      };
    }),
    route("POST", "/reveal", async (request) => {
      const body = await readJson(request);
      const bookId = requiredString(body, "bookId", 80);
      const rel = optionalString(body, "path", 400);
      const target = service.bookPath(bookId, rel ?? void 0);
      const plan = revealPlan(target);
      if (body.dryRun === true) {
        return { platform: process.platform, revealed: false, target, command: plan.command, args: plan.args };
      }
      revealInFileManager(target);
      return { platform: process.platform, revealed: true, target, command: plan.command };
    }),
    route("POST", "/session/open", async (request) => {
      const body = await readJson(request);
      return openWritingSession(requiredString(body, "bookId", 80));
    }),
    route(
      "GET",
      "/lore/list",
      async (_request, url) => service.listLore(query(url, "bookId"))
    ),
    route(
      "GET",
      "/lore",
      async (_request, url) => service.readLore(query(url, "bookId"), query(url, "path"))
    ),
    route("POST", "/lore/save", async (request) => {
      const body = await readJson(request);
      const content = body.content;
      if (typeof content !== "string") throw invalid2("content must be a string");
      return service.saveLore({
        bookId: requiredString(body, "bookId", 80),
        path: optionalString(body, "path", 400),
        group: optionalString(body, "group", 120),
        title: requiredString(body, "title", 200),
        level: loreLevelOf(body),
        aliases: stringList(body, "aliases"),
        content
      });
    }),
    route("POST", "/lore/import", async (request) => {
      const body = await readJson(request);
      return service.importLore({
        bookId: requiredString(body, "bookId", 80),
        text: typeof body.content === "string" ? body.content : "",
        format: body.format === "json" || body.format === "csv" || body.format === "auto" ? body.format : "auto",
        group: optionalString(body, "group", 40),
        mode: body.mode === "overwrite" ? "overwrite" : "skip"
      });
    }),
    route("POST", "/lore/delete", async (request) => {
      const body = await readJson(request);
      await service.deleteLore(requiredString(body, "bookId", 80), requiredString(body, "path", 400));
      return { deleted: true };
    }),
    route(
      "GET",
      "/lore/search",
      async (_request, url) => service.searchLore(query(url, "bookId"), url.searchParams.get("q") ?? "")
    ),
    /**
     * Full-text search inside one book: the prose of every chapter, and (when asked)
     * the book's documents — setting, cast, plot, beats, state, the author's own
     * layers, plus a v1 book's fixed documents and lore entries.
     *
     * Reading every chapter on each keystroke would be too much, so the Client
     * debounces; the Host just answers one query honestly, with the cap it applied.
     */
    route("GET", "/search", async (_request, url) => {
      const bookId = query(url, "bookId");
      const raw = (url.searchParams.get("q") ?? "").trim();
      const asked = url.searchParams.get("scope");
      const scope = asked === "docs" || asked === "all" ? asked : "body";
      const caseSensitive = url.searchParams.get("case") === "1";
      await service.readBook(bookId);
      if (raw.length === 0) {
        return { hits: [], total: 0, docs: 0, truncated: false, chapters: 0, scannedDocs: 0 };
      }
      const docs = [];
      let chapters = 0;
      if (scope !== "docs") {
        const tree = await service.readTree(bookId);
        for (const volume of tree.volumes) {
          for (const chapter of volume.chapters) {
            chapters += 1;
            const content = await service.readChapter(bookId, chapter.id);
            docs.push({
              scope: "body",
              id: chapter.id,
              title: chapter.title,
              group: volume.title,
              text: content.content
            });
          }
        }
      }
      let scannedDocs = 0;
      if (scope !== "body") {
        const view = await service.listDocs(bookId);
        for (const layer of view.layers) {
          for (const ref of layer.docs) {
            if (!ref.exists) continue;
            const content = await service.readBookDoc(bookId, { path: ref.path });
            if (content === null) continue;
            scannedDocs += 1;
            docs.push({
              scope: "docs",
              id: ref.path,
              title: ref.title,
              group: layer.title ?? layer.id,
              layer: layer.id,
              text: content.content
            });
          }
        }
        if (view.layout === 1) {
          const fixed = [
            { doc: "outline", title: "\u5927\u7EB2" },
            { doc: "progress", title: "\u8FDB\u5EA6" },
            { doc: "characterStates", title: "\u4EBA\u7269\u72B6\u6001" },
            { doc: "style", title: "\u6587\u98CE" }
          ];
          for (const entry of fixed) {
            const content = await service.readDoc(bookId, entry.doc);
            if (content === null) continue;
            scannedDocs += 1;
            docs.push({
              scope: "docs",
              id: content.path,
              title: entry.title,
              group: "\u8BBE\u5B9A",
              layer: "setting",
              text: content.content
            });
          }
          for (const entry of await service.listLore(bookId)) {
            const full = await service.readLore(bookId, entry.path);
            scannedDocs += 1;
            docs.push({
              scope: "docs",
              id: entry.path,
              title: entry.title,
              group: `\u8D44\u6599 \xB7 ${entry.group}`,
              layer: "lore",
              text: full.content
            });
          }
        }
      }
      return {
        ...searchDocs(docs, { query: raw, caseSensitive }),
        chapters,
        scannedDocs,
        scope
      };
    }),
    route("GET", "/lore/index", async (_request, url) => {
      const bookId = query(url, "bookId");
      return { index: await service.loreIndex(bookId), entries: (await service.listLore(bookId)).length };
    }),
    // v2 layered documents: one route for the slot the panel knows by name and the
    // path of a document the author created (`world/arcs/*`, cast cards).
    route("GET", "/docs", async (_request, url) => service.listDocs(query(url, "bookId"))),
    // The rail's tabs, without any document bodies: the panel only needs ids, titles
    // and the hint it shows in the skeleton's layer picker.
    route("GET", "/book/layers", async (_request, url) => ({
      layers: await service.bookLayers(query(url, "bookId"))
    })),
    route("GET", "/doc", async (_request, url) => {
      const bookId = query(url, "bookId");
      const slot = url.searchParams.get("slot")?.trim() ?? "";
      const path = url.searchParams.get("path")?.trim() ?? "";
      if (slot.length > 0 || path.length > 0) {
        const found2 = await service.readBookDoc(bookId, { slot, path });
        return found2 ? { ref: found2.ref, found: true, content: found2.content, words: found2.words } : { ref: null, found: false, content: "", words: 0 };
      }
      const doc = docOf(url, "doc");
      const found = await service.readDoc(bookId, doc);
      return found ? { doc, path: found.path, found: true, content: found.content, words: found.words } : { doc, path: `setting/${STATE_DOC_FILES[doc]}`, found: false, content: "", words: 0 };
    }),
    route("GET", "/beats", async (_request, url) => {
      const beats = await service.readBeats(
        query(url, "bookId"),
        query(url, "chapterId")
      );
      return beats;
    }),
    route("GET", "/beats/overview", async (_request, url) => {
      return service.beatsOverview(query(url, "bookId"));
    }),
    route("POST", "/beats/save", async (request) => {
      const body = await readJson(request);
      return service.saveBeats({
        bookId: requiredString(body, "bookId", 80),
        chapterId: requiredString(body, "chapterId", 400),
        content: typeof body.content === "string" ? body.content : ""
      });
    }),
    route("POST", "/doc/create", async (request) => {
      const body = await readJson(request);
      const written = await service.createBookDoc(
        requiredString(body, "bookId", 80),
        requiredString(body, "layer", 64)
      );
      return { ref: written.ref, content: written.content, words: written.words };
    }),
    route("POST", "/doc/delete", async (request) => {
      const body = await readJson(request);
      const deleted = await service.deleteBookDoc(requiredString(body, "bookId", 80), {
        ...typeof body.slot === "string" ? { slot: body.slot } : {},
        ...typeof body.path === "string" ? { path: body.path } : {}
      });
      return { deleted: true, path: deleted };
    }),
    route("POST", "/doc/restore", async (request) => {
      const body = await readJson(request);
      const written = await service.restoreBookDoc(
        requiredString(body, "bookId", 80),
        requiredString(body, "slot", 40)
      );
      return { ref: written.ref, content: written.content, words: written.words };
    }),
    // Document generation: the agent writes a draft under `.motai/docgen/`, the panel
    // previews it, and only `apply` touches the document.
    route("POST", "/doc/generate", async (request) => {
      const body = await readJson(request);
      const bookId = requiredString(body, "bookId", 80);
      const action = body.action === "append" ? "append" : body.action === "replace" ? "replace" : null;
      if (action === null) throw invalid2('action must be "replace" or "append"');
      const started = await service.startDocGeneration({
        bookId,
        path: requiredString(body, "path", 400),
        action,
        ...typeof body.instruction === "string" ? { instruction: body.instruction } : {}
      });
      const content = await buildDocPrompt({
        bookId,
        requestId: started.requestId,
        path: started.path,
        action: started.action,
        instruction: started.instruction
      });
      try {
        const sent = await sendToSession({
          bookId,
          slot: "docgen",
          content,
          requestId: started.requestId,
          label: "document"
        });
        return {
          requestId: started.requestId,
          sessionId: sent.sessionId,
          action: started.action,
          base: started.base,
          baseWords: started.baseWords
        };
      } catch (cause) {
        await service.discardDocGeneration({ bookId, requestId: started.requestId }).catch(() => void 0);
        throw cause;
      }
    }),
    route("GET", "/doc/generate/status", async (_request, url) => {
      const bookId = query(url, "bookId");
      const requestId = query(url, "requestId");
      const generation = await service.docGenerationStatus({ bookId, requestId });
      const sessionId = await service.sessionFor(bookId, "docgen");
      const answer = sessionId === null ? "" : answerOf(sessionId, requestId).text;
      return { ...generation, answer };
    }),
    route("POST", "/doc/generate/apply", async (request) => {
      const body = await readJson(request);
      return service.applyDocGeneration({
        bookId: requiredString(body, "bookId", 80),
        requestId: requiredString(body, "requestId", 80),
        ...body.force === true ? { force: true } : {}
      });
    }),
    route("POST", "/doc/generate/discard", async (request) => {
      const body = await readJson(request);
      await service.discardDocGeneration({
        bookId: requiredString(body, "bookId", 80),
        requestId: requiredString(body, "requestId", 80)
      });
      return { discarded: true };
    }),
    route(
      "GET",
      "/doc/generate/latest",
      async (_request, url) => service.latestDocGeneration(query(url, "bookId"), query(url, "path"))
    ),
    route("POST", "/doc/save", async (request) => {
      const body = await readJson(request);
      const content = body.content;
      if (typeof content !== "string") throw invalid2("content must be a string");
      const bookId = requiredString(body, "bookId", 80);
      const slot = typeof body.slot === "string" ? body.slot.trim() : "";
      const path = typeof body.path === "string" ? body.path.trim() : "";
      if (slot.length > 0 || path.length > 0) {
        const written2 = await service.saveBookDoc(bookId, { slot, path, content });
        return { ref: written2.ref, path: written2.ref.path, words: written2.words };
      }
      const written = await service.writeDoc(bookId, docOf(body, "doc"), content);
      return { doc: written.doc, path: written.path, words: written.words };
    }),
    // The library's book skeleton: what a NEW v2 book starts with. Library-level on
    // purpose — editing it must not touch a book that already exists.
    route("GET", "/skeleton", async (_request, url) => service.skeletonView(localeParam(url))),
    route(
      "GET",
      "/skeleton/doc",
      async (_request, url) => service.readSkeletonDoc(query(url, "path"), localeParam(url))
    ),
    route("POST", "/skeleton/doc/save", async (request) => {
      const body = await readJson(request);
      if (typeof body.content !== "string") throw invalid2("content must be a string");
      return service.saveSkeletonDoc({
        path: requiredString(body, "path", 400),
        content: body.content,
        locale: localeOf(body)
      });
    }),
    route("POST", "/skeleton/doc/create", async (request) => {
      const body = await readJson(request);
      return service.createSkeletonDoc(requiredString(body, "layer", 20), localeOf(body));
    }),
    route("POST", "/skeleton/doc/delete", async (request) => {
      const body = await readJson(request);
      const removed = await service.deleteSkeletonDoc(requiredString(body, "path", 400));
      return { deleted: true, path: removed };
    }),
    route("POST", "/skeleton/doc/restore", async (request) => {
      const body = await readJson(request);
      return service.restoreSkeletonDoc(requiredString(body, "path", 400), localeOf(body));
    }),
    route("POST", "/skeleton/reset", async () => {
      await service.resetSkeleton();
      return { reset: true };
    }),
    // Custom layers of the skeleton. The directory name is the layer id and cannot be
    // renamed (paths in books and prompts point at it); only the declaration changes.
    route("POST", "/skeleton/layer/create", async (request) => {
      const body = await readJson(request);
      return service.createSkeletonLayer({
        id: requiredString(body, "id", 64),
        ...typeof body.title === "string" ? { title: body.title } : {},
        ...typeof body.hint === "string" ? { hint: body.hint } : {},
        locale: localeOf(body)
      });
    }),
    route("POST", "/skeleton/layer/update", async (request) => {
      const body = await readJson(request);
      return service.updateSkeletonLayer({
        id: requiredString(body, "id", 64),
        ...typeof body.title === "string" ? { title: body.title } : {},
        ...typeof body.hint === "string" ? { hint: body.hint } : {},
        locale: localeOf(body)
      });
    }),
    route("POST", "/skeleton/layer/delete", async (request) => {
      const body = await readJson(request);
      return service.deleteSkeletonLayer(
        requiredString(body, "id", 64),
        localeOf(body)
      );
    }),
    route("POST", "/skeleton/extract", async (request) => {
      const body = await readJson(request);
      return service.extractSkeleton({
        bookId: requiredString(body, "bookId", 80),
        mode: body.mode === "content" ? "content" : "structure",
        locale: localeOf(body)
      });
    }),
    route("POST", "/skeleton/apply", async (request) => {
      const body = await readJson(request);
      const entries = Array.isArray(body.docs) ? body.docs : [];
      return service.applySkeleton({
        docs: entries.map((entry) => {
          const item = entry ?? {};
          return {
            path: requiredString(item, "path", 400),
            content: typeof item.content === "string" ? item.content : ""
          };
        }),
        locale: localeOf(body)
      });
    }),
    route("POST", "/doc/append", async (request) => {
      const body = await readJson(request);
      const written = await service.appendDoc(
        requiredString(body, "bookId", 80),
        docOf(body, "doc"),
        requiredString(body, "text", 8e3)
      );
      return { doc: written.doc, path: written.path, words: written.words };
    }),
    route("POST", "/export", async (request) => {
      const body = await readJson(request);
      const settings = await service.readSettings();
      return service.exportBook({
        bookId: requiredString(body, "bookId", 80),
        scope: scopeOf(body),
        volume: optionalString(body, "volume", 60),
        chapterId: optionalString(body, "chapterId", 400),
        format: body.format === "md" || body.format === "txt" || body.format === "epub" ? body.format : settings.defaultExportFormat
      });
    }),
    /* ------------------------------- publish -------------------------------- */
    route(
      "GET",
      "/publish",
      async (_request, url) => service.publishView(query(url, "bookId"), {
        scheduleAvailable: scheduleReady()
      })
    ),
    route("POST", "/publish/plan/save", async (request) => {
      const body = await readJson(request);
      return publishReply(service.savePublishPlan({
        bookId: requiredString(body, "bookId", 80),
        plan: body.plan,
        ...revisionOf(body)
      }));
    }),
    route("POST", "/publish/platform/save", async (request) => {
      const body = await readJson(request);
      return publishReply(service.savePublishPlatform({
        bookId: requiredString(body, "bookId", 80),
        platformBook: body.platformBook,
        rules: body.rules,
        ...revisionOf(body)
      }));
    }),
    route("POST", "/publish/chapter/state", async (request) => {
      const body = await readJson(request);
      const to = requiredString(body, "to", 20);
      if (to !== "ready" && to !== "uploaded" && to !== "scheduled" && to !== "published" && to !== "blocked" && to !== "skipped") {
        throw invalid2("unknown publish state");
      }
      return publishReply(service.setPublishState({
        bookId: requiredString(body, "bookId", 80),
        chapterId: requiredString(body, "chapterId", 400),
        to,
        ...revisionOf(body),
        ...typeof body.reason === "string" ? { reason: body.reason } : {},
        ...body.reset === true ? { reset: true } : {},
        ...typeof body.platformChapterId === "string" || body.platformChapterId === null ? { platformChapterId: body.platformChapterId } : {},
        ...typeof body.platformUrl === "string" || body.platformUrl === null ? { platformUrl: body.platformUrl } : {},
        ...typeof body.scheduledAt === "string" || body.scheduledAt === null ? { scheduledAt: body.scheduledAt } : {},
        ...typeof body.publishedAt === "string" || body.publishedAt === null ? { publishedAt: body.publishedAt } : {}
      }));
    }),
    route("POST", "/publish/chapter/plan", async (request) => {
      const body = await readJson(request);
      return publishReply(service.setPublishChapterPlan({
        bookId: requiredString(body, "bookId", 80),
        chapterId: requiredString(body, "chapterId", 400),
        ...revisionOf(body),
        ..."plannedAt" in body ? { plannedAt: body.plannedAt === null ? null : String(body.plannedAt) } : {},
        ..."titleOverride" in body ? { titleOverride: body.titleOverride === null ? null : String(body.titleOverride) } : {},
        ...typeof body.note === "string" ? { note: body.note } : {}
      }));
    }),
    route("POST", "/publish/queue/add", async (request) => {
      const body = await readJson(request);
      const chapterIds = Array.isArray(body.chapterIds) ? body.chapterIds.filter((value) => typeof value === "string").slice(0, 500) : [];
      if (chapterIds.length === 0) throw invalid2("chapterIds is required");
      return publishReply(service.addPublishQueue({
        bookId: requiredString(body, "bookId", 80),
        chapterIds,
        ...revisionOf(body)
      }));
    }),
    route("POST", "/publish/reflow", async (request) => {
      const body = await readJson(request);
      const result = await service.reflowPublish({
        bookId: requiredString(body, "bookId", 80),
        ...revisionOf(body)
      });
      return { ...result, view: publishViewNow(result.view) };
    }),
    route("POST", "/publish/pack", async (request) => {
      const body = await readJson(request);
      const chapterIds = Array.isArray(body.chapterIds) ? body.chapterIds.filter((value) => typeof value === "string").slice(0, 500) : void 0;
      return service.buildPublishPack({
        bookId: requiredString(body, "bookId", 80),
        ...chapterIds === void 0 ? {} : { chapterIds }
      });
    }),
    route("POST", "/publish/reminder", async (request) => {
      const body = await readJson(request);
      const bookId = requiredString(body, "bookId", 80);
      const enabled = body.enabled === true;
      const schedule = serviceOf("schedule");
      if (!schedule) {
        throw new MotaiError("unavailable", "\u5F53\u524D profile \u6CA1\u6709\u81EA\u52A8\u5316\u4EFB\u52A1\u670D\u52A1", 503);
      }
      const current = await service.publishView(bookId, { scheduleAvailable: true });
      const time = typeof body.time === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(body.time) ? body.time : current.reminder.time;
      if (!enabled) {
        if (current.reminder.scheduleId) {
          try {
            await schedule.edit({ id: current.reminder.scheduleId, action: "delete" });
          } catch {
          }
        }
        return publishReply(service.savePublishReminder({ bookId, enabled: false, time, scheduleId: null }));
      }
      const meta = await service.readBook(bookId);
      const sessionId = await service.sessionFor(bookId);
      const target = sessionId ? { kind: "session", sessionId } : {
        kind: "new_once",
        create: { cwd: bookDirOf(bookId), agentPreset: WRITER_PRESET }
      };
      const timing = { kind: "daily", daily: { time, time_zone: "Asia/Shanghai" } };
      const title = `\u58A8\u53F0\u53D1\u5E03\u63D0\u9192 \xB7 ${meta.title}`.slice(0, 120);
      const prompt = [
        "[\u58A8\u53F0\u53D1\u5E03\u63D0\u9192] \u8FD9\u662F\u53D1\u5E03\u53F0\u751F\u6210\u7684\u63D0\u9192\uFF0C\u4E0D\u662F\u5199\u4F5C\u6307\u4EE4\u3002",
        "\u8BFB\u53D6\u5F53\u524D\u4E66\u76EE\u5F55\u7684 publish.json\uFF0C\u6309 plan \u8BA1\u7B97\u4ECA\u5929\u9700\u8981\u653E\u8FDB\u756A\u8304\u5B58\u7A3F\u7BB1\u7684\u7AE0\u8282\u3001\u4E0A\u4F20\u622A\u6B62\u65F6\u95F4\u4E0E\u5F53\u524D\u5B58\u7A3F\u7F13\u51B2\u3002",
        "\u7528\u4E09\u884C\u4EE5\u5185\u544A\u8BC9\u4F5C\u8005\uFF1A\u7AE0\u8282\u3001\u622A\u6B62\u3001\u7F13\u51B2\u3002",
        "\u4E0D\u8981\u4FEE\u6539\u4EFB\u4F55\u6587\u4EF6\uFF0C\u4E0D\u8981\u7EED\u5199\u6216\u6539\u5199\u6B63\u6587\u3002",
        "\u6CA1\u6709\u5230\u671F\u7AE0\u8282\u65F6\u53EA\u56DE\uFF1A\u201C\u4ECA\u5929\u6CA1\u6709\u8981\u4F20\u7684\u7AE0\u8282\u3002\u201D"
      ].join("\n");
      let scheduleId = current.reminder.scheduleId;
      if (scheduleId) {
        try {
          const viewed = await schedule.view({ id: scheduleId });
          if (viewed.code !== void 0) {
            scheduleId = null;
          } else {
            const edited = await schedule.edit({
              id: scheduleId,
              action: "update",
              patch: { title, prompt, timing, target }
            });
            if (edited.code !== void 0) scheduleId = null;
          }
        } catch {
          scheduleId = null;
        }
      }
      if (!scheduleId) {
        let created;
        try {
          created = await schedule.create({ title, prompt, timing, target });
        } catch (cause) {
          if (target.kind !== "session") throw cause;
          created = await schedule.create({
            title,
            prompt,
            timing,
            target: { kind: "new_once", create: { cwd: bookDirOf(bookId), agentPreset: WRITER_PRESET } }
          });
        }
        scheduleId = created.id ?? null;
      }
      if (!scheduleId) throw new MotaiError("unavailable", "\u81EA\u52A8\u5316\u4EFB\u52A1\u6CA1\u6709\u8FD4\u56DE id", 503);
      return publishReply(service.savePublishReminder({ bookId, enabled: true, time, scheduleId }));
    }),
    route("POST", "/chapter/move", async (request) => {
      const body = await readJson(request);
      return service.moveChapter({
        bookId: requiredString(body, "bookId", 80),
        chapterId: requiredString(body, "chapterId", 400),
        volume: requiredString(body, "volume", 60)
      });
    }),
    route("POST", "/volume/rename", async (request) => {
      const body = await readJson(request);
      return service.renameVolume({
        bookId: requiredString(body, "bookId", 80),
        volume: requiredString(body, "volume", 60),
        title: typeof body.title === "string" ? body.title : ""
      });
    }),
    route("POST", "/volume/delete", async (request) => {
      const body = await readJson(request);
      return service.deleteVolume({
        bookId: requiredString(body, "bookId", 80),
        volume: requiredString(body, "volume", 60),
        mergeInto: optionalString(body, "mergeInto", 60)
      });
    }),
    route("POST", "/chapter/place", async (request) => {
      const body = await readJson(request);
      const index = Number(body.index);
      if (!Number.isInteger(index) || index < 0 || index > 1e5) {
        throw invalid2("index must be a non-negative integer");
      }
      return service.moveChapterTo({
        bookId: requiredString(body, "bookId", 80),
        chapterId: requiredString(body, "chapterId", 400),
        volume: requiredString(body, "volume", 60),
        index
      });
    }),
    route("POST", "/chapter/reorder", async (request) => {
      const body = await readJson(request);
      const delta = body.delta === -1 ? -1 : 1;
      return service.reorderChapter({
        bookId: requiredString(body, "bookId", 80),
        chapterId: requiredString(body, "chapterId", 400),
        delta
      });
    }),
    route("POST", "/chapter/renumber", async (request) => {
      const body = await readJson(request);
      return service.renumberChapters({
        bookId: requiredString(body, "bookId", 80),
        volume: optionalString(body, "volume", 60)
      });
    }),
    route("GET", "/version/list", async (_request, url) => {
      const bookId = query(url, "bookId");
      await service.readBook(bookId);
      const dir = bookDirOf(bookId);
      const repo = await isRepo(dir);
      const limit = Number(url.searchParams.get("limit") ?? "30");
      const versions = repo ? await listSnapshots(dir, limit) : [];
      return { versions, isRepo: repo };
    }),
    route("POST", "/version/create", async (request) => {
      const body = await readJson(request);
      const bookId = requiredString(body, "bookId", 80);
      await service.readBook(bookId);
      const reason = optionalString(body, "reason", 200)?.trim();
      const snapshot = await commitSnapshot(
        bookDirOf(bookId),
        reason && reason.length > 0 ? reason : "\u624B\u52A8\u5FEB\u7167"
      );
      return { version: snapshot };
    }),
    route("POST", "/version/restore", async (request) => {
      const body = await readJson(request);
      const bookId = requiredString(body, "bookId", 80);
      const ref = requiredString(body, "ref", 80);
      await service.readBook(bookId);
      const snapshot = await restoreSnapshot(bookDirOf(bookId), ref);
      return { version: snapshot };
    }),
    route("POST", "/write-request", async (request) => {
      const body = await readJson(request);
      return promptWriter({
        bookId: requiredString(body, "bookId", 80),
        chapterId: optionalString(body, "chapterId", 400),
        mode: modeOf(body),
        instruction: optionalString(body, "instruction", 2e3),
        selection: optionalString(body, "selection", 4e3),
        quotes: quoteListOf(body),
        sessionId: optionalString(body, "sessionId", 120)
      });
    }),
    /**
     * Start the opening-guide task for a book the wizard created.
     *
     * Separate from `/write-request`: that route speaks about a chapter, and this
     * task has no chapter. It reads `.motai/guide.json` so the call can be retried
     * after a failed session without losing the author's answers.
     */
    route("POST", "/guide/start", async (request) => {
      const body = await readJson(request);
      const bookId = requiredString(body, "bookId", 80);
      const content = await buildGuidePrompt(bookId);
      const sent = await sendToSession({
        bookId,
        slot: "write",
        content,
        label: "opening guide"
      });
      return { sessionId: sent.sessionId, requestId: sent.requestId };
    }),
    /**
     * Everything both model pickers need: the catalog, the default, and this book.
     *
     * `bookId` is optional so the settings page can read the same shape without
     * pretending to be a book (its `book` is then always null).
     *
     * One route, two verbs. The Host's fetch registry refuses a second registration
     * for the same **path** (`exact Fetch route "/api/motai/models" is already
     * registered`), and the refusal fails the whole plugin activation — so the verb
     * is dispatched here instead of registering `route('GET')` + `route('POST')`.
     */
    {
      path: `${API_PREFIX}/models`,
      methods: ["GET", "POST"],
      requestBody: "buffered",
      async fetch(request) {
        try {
          const data = request.method === "GET" ? await catalogFor(new URL(request.url).searchParams.get("bookId") ?? null) : await pinBookModel(await readJson(request));
          return json({ ok: true, data });
        } catch (cause) {
          return failure(cause);
        }
      }
    },
    /**
     * What the writing session answered last, so the panel can show it in place.
     * Read-only and best-effort: no store, no live session, or no answer yet all
     * come back as an empty receipt.
     */
    route("GET", "/session/receipt", async (_request, url) => {
      const bookId = query(url, "bookId");
      await service.readBook(bookId);
      const sessionId = await service.sessionFor(bookId);
      if (!sessionId) return { sessionId: null, text: "", truncated: false };
      const requestId = url.searchParams.get("requestId") ?? "";
      if (requestId) return { sessionId, ...answerOf(sessionId, requestId) };
      return { sessionId, ...lastAnswer(sessionId) };
    }),
    /** Whether the writing session is busy, so the panel can say "queued" honestly. */
    route(
      "GET",
      "/session/state",
      async (_request, url) => sessionStateOf(query(url, "bookId"))
    ),
    /**
     * What the book's two sessions are blocked on: the writing one and the
     * analysis one. Each entry carries the questions when this Host saw the call,
     * or only `kind` when it learned about it from `/session/state`.
     */
    route(
      "GET",
      "/session/pending",
      async (_request, url) => pendingViewSetOf(query(url, "bookId"))
    ),
    /** Answer a continued `ask_user_question`; the reply is steered into the Session. */
    route("POST", "/session/answer", async (request) => answerPending(await readJson(request))),
    /* ----------------------------- analysis pass ---------------------------- */
    /**
     * Disk facts plus the live block. The live block only exists while this Host
     * watches the run's Session; after a restart it is null and the panel says so
     * instead of resurrecting a position it no longer knows.
     */
    route("GET", "/analysis/status", async (_request, url) => {
      const bookId = query(url, "bookId");
      const status = await service.analysisStatus(bookId);
      if (status.runId === null) return status;
      const run2 = await service.analysisRun(bookId, status.runId);
      if (run2 === null) return status;
      return { ...status, live: liveOf(run2.sessionId, run2.runId) };
    }),
    route(
      "GET",
      "/analysis/coverage",
      async (_request, url) => service.analysisCoverage(query(url, "bookId"))
    ),
    /** Last answer of the analysis Session; the result view shows it beside the report. */
    route("GET", "/analysis/receipt", async (_request, url) => {
      const bookId = query(url, "bookId");
      await service.readBook(bookId);
      const sessionId = await service.sessionFor(bookId, "analysis");
      if (!sessionId) return { sessionId: null, text: "", truncated: false };
      return { sessionId, ...lastAnswer(sessionId) };
    }),
    route(
      "POST",
      "/analysis/start",
      async (request) => startAnalysisRun(await readJson(request))
    ),
    route(
      "POST",
      "/analysis/continue",
      async (request) => continueAnalysisRun(await readJson(request))
    ),
    /**
     * Stop means stop: mark the run, then end the Session's turn. Without the
     * second half the Agent keeps writing staged files behind a pane that already
     * says "stopped". A Session that ended on its own has nothing to cancel, and
     * that failure must not undo the mark.
     */
    route("POST", "/analysis/cancel", async (request) => {
      const body = await readJson(request);
      const bookId = requiredString(body, "bookId", 80);
      const runId = requiredString(body, "runId", 60);
      const run2 = await service.analysisRun(bookId, runId);
      const cancelled = await service.cancelAnalysis(bookId, runId);
      if (run2 !== null) {
        try {
          await sessionControllerOf()?.cancel?.({ sessionId: run2.sessionId });
        } catch (cause) {
          console.warn(
            "[motai] analysis cancel could not stop the Session:",
            cause instanceof Error ? cause.message : cause
          );
        }
      }
      return cancelled;
    }),
    route(
      "GET",
      "/analysis/staged",
      async (_request, url) => service.readAnalysisStaged(
        query(url, "bookId"),
        query(url, "runId"),
        query(url, "path")
      )
    ),
    /**
     * Apply the selected staged documents, then snapshot once.
     *
     * The commit belongs here rather than in `core/service.ts`: the service must not
     * import `host/git.ts`. A failed commit never fails the apply — the files are
     * already written, and the version panel is the only thing that would notice.
     */
    route("POST", "/analysis/apply", async (request) => {
      const body = await readJson(request);
      const bookId = requiredString(body, "bookId", 80);
      const runId = requiredString(body, "runId", 60);
      const paths = Array.isArray(body.paths) ? body.paths.filter((path) => typeof path === "string") : [];
      if (paths.length === 0) throw invalid2("paths is required");
      if (paths.length > 500) throw invalid2("too many paths");
      const run2 = await service.analysisRun(bookId, runId);
      const result = await service.applyAnalysis(bookId, runId, paths);
      let commit = null;
      if (result.applied > 0 && run2) {
        const subject = `\u5206\u6790\uFF1A${ANALYSIS_LAYER_LABEL[run2.layer]} ${chapterRangeLabel(run2)}`;
        commit = await commitSnapshot(bookDirOf(bookId), subject).then((snapshot) => snapshot?.short ?? null).catch(() => null);
      }
      return { ...result, commit };
    }),
    route("POST", "/analysis/discard", async (request) => {
      const body = await readJson(request);
      await service.discardAnalysis(
        requiredString(body, "bookId", 80),
        requiredString(body, "runId", 60)
      );
      return { discarded: true };
    }),
    /* ------------------------------ 制作（P0–P2） ------------------------------ */
    route("GET", "/prod/list", async (_request, url) => service.listProductions(query(url, "bookId"))),
    route("GET", "/prod/meta", async (_request, url) => service.readProduction(query(url, "bookId"), query(url, "productionId"))),
    route("GET", "/prod/items", async (_request, url) => service.listProdItems(query(url, "bookId"), query(url, "productionId"))),
    route("GET", "/prod/item", async (_request, url) => service.readProdItem(query(url, "bookId"), query(url, "productionId"), query(url, "path"))),
    route("GET", "/prod/prompt", async (_request, url) => service.readProdPrompt(query(url, "bookId"), query(url, "productionId"), query(url, "path"))),
    route("GET", "/prod/takes", async (_request, url) => service.listProdTakes(query(url, "bookId"), query(url, "productionId"), query(url, "path"))),
    route("GET", "/prod/assets", async (_request, url) => service.listAssets(query(url, "bookId"))),
    route("GET", "/prod/stale", async (_request, url) => service.prodStaleReport(query(url, "bookId"), query(url, "productionId"))),
    bytesRoute("/prod/media", async (url) => {
      const bookId = query(url, "bookId");
      const rel = assertMediaPath(query(url, "path"));
      const bytes = await nodeBookRepo.readBytes(join9(bookDirOf(bookId), rel));
      if (bytes === null) throw notFound(`media not found: ${rel}`);
      return new Response(bytes, {
        headers: {
          "content-type": mediaTypeOf(rel),
          "cache-control": "no-store"
        }
      });
    }),
    route("POST", "/prod/create", async (request) => {
      const body = await readJson(request);
      const presetId = optionalString(body, "preset", 32);
      const form = body.form !== void 0 ? normalizeForm(body.form) : presetId ? presetForm(presetId) : null;
      if (form === null) throw invalid2("form or a known preset is required");
      const id = optionalString(body, "id", 24);
      return service.createProduction(requiredString(body, "bookId", 80), {
        ...id ? { id } : {},
        title: requiredString(body, "title", 120),
        form
      });
    }),
    route("POST", "/prod/item/save", async (request) => {
      const body = await readJson(request);
      if (body.source !== void 0 || body.sourceHash !== void 0) {
        throw invalid2("source cannot be written directly; use `link` or `unlink`");
      }
      const fields = stringRecordOf(body, "fields");
      const link = sourceInputOf(body, "link");
      const status = body.status === "approved" ? "approved" : body.status === "draft" ? "draft" : void 0;
      return service.saveProdItem(
        requiredString(body, "bookId", 80),
        requiredString(body, "productionId", 24),
        requiredString(body, "path", 400),
        {
          ...optionalString(body, "title", 200) ? { title: optionalString(body, "title", 200) } : {},
          ...fields ? { fields } : {},
          ...typeof body.body === "string" ? { body: body.body } : {},
          ...status ? { status } : {},
          ...link ? { link } : {},
          ...body.unlink === true ? { unlink: true } : {},
          ...optionalString(body, "etag", 40) ? { etag: optionalString(body, "etag", 40) } : {}
        }
      );
    }),
    route("POST", "/prod/item/create", async (request) => {
      const body = await readJson(request);
      const from = sourceInputOf(body, "from");
      return service.createProdItem(
        requiredString(body, "bookId", 80),
        requiredString(body, "productionId", 24),
        optionalString(body, "parent", 300) ?? "",
        {
          title: optionalString(body, "title", 200) ?? "",
          ...from ? { from } : {}
        }
      );
    }),
    route("POST", "/prod/item/move", async (request) => {
      const body = await readJson(request);
      const to = Number(body.to);
      if (!Number.isInteger(to) || to < 1 || to > 5e3) throw invalid2("to must be a small positive integer");
      return service.moveProdItem(
        requiredString(body, "bookId", 80),
        requiredString(body, "productionId", 24),
        requiredString(body, "path", 400),
        to
      );
    }),
    route("POST", "/prod/item/delete", async (request) => {
      const body = await readJson(request);
      await service.deleteProdItem(
        requiredString(body, "bookId", 80),
        requiredString(body, "productionId", 24),
        requiredString(body, "path", 400)
      );
      return { deleted: true };
    }),
    route("POST", "/prod/scene/delete", async (request) => {
      const body = await readJson(request);
      return service.deleteProdScene(
        requiredString(body, "bookId", 80),
        requiredString(body, "productionId", 24),
        requiredString(body, "dir", 200)
      );
    }),
    route("POST", "/prod/asset/save", async (request) => {
      const body = await readJson(request);
      const type = requiredString(body, "type", 20);
      if (!["cast", "scene", "prop", "style", "voice"].includes(type)) {
        throw invalid2(`unknown asset type: ${type}`);
      }
      const refs = Array.isArray(body.refs) ? body.refs.filter((ref) => typeof ref === "string") : [];
      return service.saveAsset(requiredString(body, "bookId", 80), requiredString(body, "id", 200), {
        title: requiredString(body, "title", 120),
        type,
        refs,
        license: optionalString(body, "license", 200) ?? "",
        body: typeof body.body === "string" ? body.body : "",
        ...optionalString(body, "source", 200) ? { source: optionalString(body, "source", 200) } : {}
      });
    }),
    route("POST", "/prod/media/upload", async (request) => {
      const body = await readJson(request);
      const uploadId = requiredString(body, "uploadId", 40).toLowerCase();
      const index = Number(body.index);
      if (!Number.isInteger(index) || index < 0 || index > 4096) {
        throw invalid2("index must be a small non-negative integer");
      }
      if (index === 0) void sweepStaged(library).catch(() => void 0);
      const staged = await appendChunk(
        library,
        uploadId,
        index,
        base64Bytes(body, "contentBase64", IMPORT_CHUNK_BYTES),
        ASSET_MEDIA_MAX_BYTES
      );
      if (body.last !== true) return { ...staged, done: false };
      const bytes = await readStaged(library, uploadId);
      const name = requiredString(body, "name", 200);
      try {
        const put = await service.putAssetMedia(requiredString(body, "bookId", 80), name, bytes);
        return { ...put, done: true };
      } finally {
        await dropStaged(library, uploadId).catch(() => void 0);
      }
    })
  ];
  bindTurnSnapshots();
  bindAnalysisLive();
  const cards = actionCardsOf((name) => typeof ctx.get === "function" ? ctx.get(name) : void 0);
  if (cards) {
    ctx.effect(() => {
      const dispose = registerWriteProposal({
        cards,
        serviceFor,
        libraryOfCwd: (cwd) => libraryOfCwd(nodeBookRepo, cwd),
        bookDir: (root, bookId) => join9(root, bookId),
        snapshot: commitSnapshot
      });
      return () => dispose?.();
    });
  }
  ctx.effect(() => {
    const dispose = routes.map(
      (entry) => ctx.connection.fetch.register({
        ...entry,
        async fetch(request) {
          try {
            ensureLibrary();
          } catch (cause) {
            console.warn("[motai] library refresh failed:", cause instanceof Error ? cause.message : cause);
          }
          return entry.fetch(request);
        }
      })
    );
    return () => {
      for (const release of dispose) release();
    };
  });
}
export {
  apply,
  inject
};
