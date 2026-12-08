// src/host/index.ts
import { Buffer as Buffer2 } from "node:buffer";
import { join as join6 } from "node:path";

// src/core/types.ts
var IMPORT_MAX_BYTES = 64 * 1024 * 1024;
var IMPORT_CHUNK_BYTES = 2 * 1024 * 1024;
var IMPORT_MAX_CHAPTERS = 5e3;
var IMPORT_PREVIEW_CHAPTERS = 12;
var CHAPTER_MAX_BYTES = 2 * 1024 * 1024;
var REQUEST_MAX_BYTES = 4 * 1024 * 1024;

// src/core/words.ts
var CJK = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\u3040-\u30ff]/g;
var CJK_GLOBAL = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\u3040-\u30ff]/g;
var LATIN_WORD = /[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g;
function countWords(text) {
  if (!text) return 0;
  const cjk = text.match(CJK)?.length ?? 0;
  const latin = text.replace(CJK_GLOBAL, " ").match(LATIN_WORD)?.length ?? 0;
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
    const text = tryDecode(bytes.subarray(2), "utf-16le");
    if (text != null) return { text, encoding: "utf-16le", warnings };
    warnings.push("utf-16le BOM could not be decoded; fell back to utf-8");
  }
  if (at(0) === 254 && at(1) === 255) {
    const text = tryDecode(bytes.subarray(2), "utf-16be");
    if (text != null) return { text, encoding: "utf-16be", warnings };
    warnings.push("utf-16be BOM could not be decoded; fell back to utf-8");
  }
  if (bytes.length >= 4 && at(1) === 0 && at(3) === 0) {
    const text = tryDecode(bytes, "utf-16le");
    if (text != null) return { text, encoding: "utf-16le", warnings };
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
  const flat = body.replace(/\s+/g, " ").trim();
  return flat.length > 80 ? `${flat.slice(0, 80)}\u2026` : flat;
}
function splitManuscript(text, patternId, volumes, fallbackTitle) {
  const spec = IMPORT_PATTERNS.find((pattern) => pattern.id === patternId) ?? IMPORT_PATTERNS[0];
  const warnings = [];
  const normalized = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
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
    const trimmed = line.trim();
    if (volumes && spec.volume && spec.volume.test(trimmed)) {
      flush();
      currentVolume = trimmed.slice(0, 80);
      if (!volumesSeen.includes(currentVolume)) volumesSeen.push(currentVolume);
      continue;
    }
    if (trimmed.length > 0 && spec.heading.test(trimmed)) {
      flush();
      const title = (spec.clean ? spec.clean(trimmed) : trimmed).slice(0, 80);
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
  const volumeList = chapters.reduce((list, chapter) => {
    if (chapter.volume.length > 0 && !list.includes(chapter.volume)) list.push(chapter.volume);
    return list;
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
function conflict(message, details2) {
  return new MotaiError("conflict", message, 409, details2);
}

// src/core/layout.ts
var BOOK_META_FILE = "book.json";
var CHAPTERS_DIR = "chapters";
var SETTING_DIR = "setting";
var PRIVATE_DIR = ".motai";
var LORE_DIR = `${SETTING_DIR}/lore`;
var BEATS_DIR = `${SETTING_DIR}/beats`;
var STATS_FILE = `${PRIVATE_DIR}/stats.json`;
var COVERS_DIR = `${PRIVATE_DIR}/covers`;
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
function beatsPath(chapterId) {
  const rel = assertChapterPath(chapterId);
  return `${BEATS_DIR}/${rel.slice(CHAPTERS_DIR.length + 1)}`;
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

// src/core/service.ts
import { createHash } from "node:crypto";
import { extname, join } from "node:path";

// src/core/epub.ts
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
function utf8(text) {
  return new TextEncoder().encode(text);
}
function dosStamp(date) {
  return {
    time: date.getHours() << 11 | date.getMinutes() << 5 | date.getSeconds() >> 1,
    day: date.getFullYear() - 1980 << 9 | date.getMonth() + 1 << 5 | date.getDate()
  };
}
function zipStored(entries, now = /* @__PURE__ */ new Date()) {
  const stamp = dosStamp(now);
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const entry of entries) {
    const name = utf8(entry.name);
    const crc = crc32(entry.bytes);
    const local = new Uint8Array(30 + name.length + entry.bytes.length);
    const view = new DataView(local.buffer);
    view.setUint32(0, 67324752, true);
    view.setUint16(4, 20, true);
    view.setUint16(6, 2048, true);
    view.setUint16(8, 0, true);
    view.setUint16(10, stamp.time, true);
    view.setUint16(12, stamp.day, true);
    view.setUint32(14, crc, true);
    view.setUint32(18, entry.bytes.length, true);
    view.setUint32(22, entry.bytes.length, true);
    view.setUint16(26, name.length, true);
    view.setUint16(28, 0, true);
    local.set(name, 30);
    local.set(entry.bytes, 30 + name.length);
    locals.push(local);
    const central = new Uint8Array(46 + name.length);
    const centralView = new DataView(central.buffer);
    centralView.setUint32(0, 33639248, true);
    centralView.setUint16(4, 20, true);
    centralView.setUint16(6, 20, true);
    centralView.setUint16(8, 2048, true);
    centralView.setUint16(10, 0, true);
    centralView.setUint16(12, stamp.time, true);
    centralView.setUint16(14, stamp.day, true);
    centralView.setUint32(16, crc, true);
    centralView.setUint32(20, entry.bytes.length, true);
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
function escapeXml(text) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function inlineText(text) {
  return escapeXml(text).replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>").replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, "$1<em>$2</em>").replace(/`([^`\n]+)`/g, "<code>$1</code>");
}
var IMAGE = /!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
function imgTag(alt, name) {
  return `<img src="${escapeXml(name)}" alt="${escapeXml(alt)}"/>`;
}
function inline(text, resolveImage) {
  if (!resolveImage) return inlineText(text);
  const parts = [];
  let last = 0;
  IMAGE.lastIndex = 0;
  for (let match = IMAGE.exec(text); match; match = IMAGE.exec(text)) {
    parts.push(inlineText(text.slice(last, match.index)));
    const name = resolveImage(match[2] ?? "");
    parts.push(name ? imgTag(match[1] ?? "", name) : inlineText(match[0]));
    last = match.index + match[0].length;
  }
  parts.push(inlineText(text.slice(last)));
  return parts.join("");
}
function markdownToXhtml(markdown, resolveImage) {
  const blocks = [];
  for (const raw of markdown.replace(/\r\n?/g, "\n").split(/\n{2,}/)) {
    const block = raw.trim();
    if (block.length === 0) continue;
    const heading = /^(#{1,4})\s+(.*)$/.exec(block);
    if (heading) {
      const level = heading[1].length + 1;
      blocks.push(`<h${level}>${inline(heading[2].trim(), resolveImage)}</h${level}>`);
      continue;
    }
    IMAGE.lastIndex = 0;
    const alone = IMAGE.exec(block);
    if (alone && alone[0] === block) {
      const name = resolveImage?.(alone[2] ?? "");
      if (name) {
        blocks.push(`<div class="figure">${imgTag(alone[1] ?? "", name)}</div>`);
        continue;
      }
    }
    const lines = block.split("\n");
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
    const resolve = input.resolveImage ? (src) => input.resolveImage(src, chapter, index) : void 0;
    const body = `<h2>${escapeXml(heading)}</h2>
${markdownToXhtml(chapter.markdown, resolve)}`;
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
function pick(record, keys) {
  const normalized = /* @__PURE__ */ new Map();
  for (const [key, value] of Object.entries(record)) {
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
function rowOf(record, index, errors) {
  const name = textOf(pick(record, NAME_KEYS)).trim();
  if (name.length === 0) {
    errors.push(`\u7B2C ${index + 1} \u6761\u7F3A\u5C11\u540D\u79F0\uFF0C\u5DF2\u8DF3\u8FC7`);
    return null;
  }
  const aliasRaw = pick(record, ALIAS_KEYS);
  const aliases = Array.isArray(aliasRaw) ? aliasRaw.map((item) => textOf(item).trim()).filter((item) => item.length > 0) : splitAliases(textOf(aliasRaw));
  const body = textOf(pick(record, BODY_KEYS)).replace(/\r\n/g, "\n").trim();
  const group = textOf(pick(record, GROUP_KEYS)).trim();
  return {
    name: name.slice(0, 60),
    ...group.length > 0 ? { group: group.slice(0, 40) } : {},
    title: name,
    aliases,
    ...levelOf(pick(record, LEVEL_KEYS)) ? { level: levelOf(pick(record, LEVEL_KEYS)) } : {},
    body
  };
}
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  const source = text.replace(/^\uFEFF/, "");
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
function detectDelimiter(text) {
  const firstLine = text.replace(/^\uFEFF/, "").split("\n")[0] ?? "";
  const counts = [
    [",", (firstLine.match(/,/g) ?? []).length],
    ["	", (firstLine.match(/\t/g) ?? []).length],
    [";", (firstLine.match(/;/g) ?? []).length]
  ];
  counts.sort((a, b) => b[1] - a[1]);
  return counts[0][1] > 0 ? counts[0][0] : ",";
}
function parseCsvRows(text) {
  const errors = [];
  const delimiter = detectDelimiter(text);
  const table = parseCsv(delimiter === "," ? text : text.replaceAll(delimiter, ","));
  if (table.length === 0) return { rows: [], errors: ["\u6587\u4EF6\u662F\u7A7A\u7684"] };
  const header = table[0].map((cell) => cell.trim());
  const rows = [];
  for (let index = 1; index < table.length; index += 1) {
    const cells = table[index];
    const record = {};
    header.forEach((key, column) => {
      if (key.length > 0) record[key] = cells[column] ?? "";
    });
    const row = rowOf(record, index, errors);
    if (row) rows.push(row);
  }
  return { rows, errors };
}
function parseJsonRows(text) {
  const errors = [];
  let parsed;
  try {
    parsed = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch (cause) {
    return { rows: [], errors: [`JSON \u89E3\u6790\u5931\u8D25\uFF1A${cause instanceof Error ? cause.message : "\u672A\u77E5\u9519\u8BEF"}`] };
  }
  let list = parsed;
  if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
    const container = parsed;
    for (const key of LIST_KEYS) {
      const value = container[key];
      if (Array.isArray(value)) {
        list = value;
        break;
      }
    }
    if (list === parsed && !LIST_KEYS.some((key) => Array.isArray(container[key]))) list = [parsed];
  }
  if (!Array.isArray(list)) {
    return { rows: [], errors: ["JSON \u91CC\u65E2\u4E0D\u662F\u6570\u7EC4\uFF0C\u4E5F\u6CA1\u6709 entries/items \u5217\u8868"] };
  }
  const rows = [];
  list.forEach((item, index) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      errors.push(`\u7B2C ${index + 1} \u6761\u4E0D\u662F\u5BF9\u8C61\uFF0C\u5DF2\u8DF3\u8FC7`);
      return;
    }
    const row = rowOf(item, index, errors);
    if (row) rows.push(row);
  });
  return { rows, errors };
}
function parseLoreImport(text, format = "auto") {
  const trimmed = text.replace(/^\uFEFF/, "").trim();
  if (trimmed.length === 0) return { format: "csv", rows: [], errors: ["\u5185\u5BB9\u662F\u7A7A\u7684"] };
  const kind = format === "json" || format === "auto" && /^[[{]/.test(trimmed) ? "json" : "csv";
  const parsed = kind === "json" ? parseJsonRows(trimmed) : parseCsvRows(trimmed);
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
var BEATS_MAX_BYTES = 32 * 1024;
var LORE_MAX_BYTES = 128 * 1024;
var STATE_DOC_MAX_BYTES = 256 * 1024;
var DEFAULT_SETTINGS = {
  autosaveMs: 800,
  contextBudgetBytes: 32 * 1024,
  defaultExportFormat: "md",
  snapshotPerTurn: true,
  defaultModel: null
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
    defaultModel: normalizeModelSelection(input.defaultModel)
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
var COVER_SOURCE_MAX_BYTES = 4 * 1024 * 1024;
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
function readCoverField(input) {
  if (!input || typeof input !== "object") return void 0;
  const record = input;
  const url = typeof record.url === "string" ? record.url.trim() : "";
  if (url.length === 0 || url.length > COVER_MAX_CHARS) return void 0;
  if (!COVER_PREFIXES.some((prefix) => url.startsWith(prefix))) return void 0;
  return { kind: record.kind === "image" ? "image" : "svg", url };
}
function normalizeCover(input) {
  if (input === void 0) return void 0;
  if (input === null) return null;
  if (typeof input !== "object") throw invalid("cover must be an object or null");
  const record = input;
  const url = typeof record.url === "string" ? record.url.trim() : "";
  const kind = record.kind === "image" ? "image" : "svg";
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
  return createHash("sha1").update(content, "utf8").digest("hex").slice(0, 16);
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
    const [shelf, pluginState] = await Promise.all([this.scanShelf(), this.readState()]);
    return {
      schemaVersion: STATE_SCHEMA,
      books: shelf.books,
      lastBookId: pluginState.lastBookId,
      settings: normalizeSettings(pluginState.settings),
      recent: shelf.recent,
      activity: shelf.activity,
      broken: shelf.broken
    };
  }
  async readSettings() {
    await this.ready();
    return normalizeSettings((await this.readState()).settings);
  }
  async saveSettings(patch) {
    await this.ready();
    const saved = await this.updateState((state) => ({
      ...state,
      settings: normalizeSettings({ ...normalizeSettings(state.settings), ...patch })
    }));
    return normalizeSettings(saved.settings);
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
        order: meta.order
      });
      for (const chapter of scanned) {
        const stat4 = stats[chapter.id];
        if (!stat4) continue;
        const at = new Date(stat4.mtimeMs);
        touched.push({
          bookId: meta.id,
          bookTitle: meta.title,
          coverColor: meta.coverColor,
          chapterId: chapter.id,
          chapterTitle: chapter.title,
          chapterNumber: chapter.number,
          volumeTitle: meta.volumeTitles?.[chapter.volumeId]?.trim() || chapter.volumeId,
          words: stat4.words,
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
        updatedAt: book.updatedAt
      })),
      recent: touched.slice(0, 12),
      activity: { days, counts: days.map((day) => perDay.get(day) ?? 0) },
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
    const absolute = join(this.libraryRoot, dir);
    const raw = await this.repo.readText(join(absolute, BOOK_META_FILE));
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
    const absolute = this.absolute(bookId, rel);
    const content = await this.repo.readText(absolute);
    if (content === null) throw notFound(`chapter not found: ${rel}`);
    const parsed = parseChapterFileName(rel.split("/").pop() ?? "");
    const stat4 = await this.repo.stat(absolute);
    await this.patchStats(bookId, rel, {
      words: countWords(content),
      mtimeMs: stat4?.mtimeMs ?? Date.now()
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
    await this.updateState(
      (state) => state.sessions?.[bookId] === sessionId ? state : { ...state, sessions: { ...state.sessions ?? {}, [bookId]: sessionId } }
    );
  }
  /** Drop a mapping whose Session no longer exists (archived or deleted). */
  async clearSession(bookId) {
    await this.updateState((state) => {
      if (state.sessions?.[bookId] === void 0) return state;
      const sessions = { ...state.sessions ?? {} };
      delete sessions[bookId];
      return { ...state, sessions };
    });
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
    const absolute = this.absolute(bookId, relative);
    const lockKey = `${bookId}\0${relative}`;
    return this.withLock(lockKey, async () => {
      const next = content.replace(/\r\n/g, "\n");
      await this.repo.ensureDir(join(this.bookDir(bookId), SETTING_DIR));
      await this.repo.writeText(absolute, next);
      await this.writeMeta(bookId, { ...meta, updatedAt: iso() });
      return { doc, path: relative, content: next, words: countWords(next) };
    });
  }
  /** Append to a setting document, creating its parent directory when needed. */
  async appendDoc(bookId, doc, text) {
    await this.ready();
    const meta = await this.requireMeta(bookId);
    const name = STATE_DOC_FILES[doc];
    if (!name) throw invalid(`unknown state document: ${String(doc)}`);
    const addition = text.trim();
    if (addition.length === 0) throw invalid("text is required to append");
    const relative = `${SETTING_DIR}/${name}`;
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
    const absolute = this.absolute(input.bookId, relative);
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
      await this.repo.ensureDir(join(absolute, ".."));
      await this.repo.writeText(absolute, serialized);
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
    const absolute = this.absolute(bookId, relative);
    if (await this.repo.stat(absolute) === null) {
      throw notFound(`lore entry not found: ${relative}`);
    }
    await this.repo.remove(absolute);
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
        found.push(...await this.walkLore(join(root, entry.name), relative));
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
    const blocks = [];
    let chapters = 0;
    let words = 0;
    for (const volume of tree.volumes) {
      if (scope === "volume" && input.volume && volume.id !== input.volume) continue;
      const volumes = [];
      for (const node of volume.chapters) {
        if (scope === "chapter" && input.chapterId && node.id !== input.chapterId) continue;
        if (scope === "volume" && input.volume && volume.id !== input.volume) continue;
        const content = await this.readChapter(input.bookId, node.id);
        volumes.push(`## ${node.title}

${content.content.trim()}`);
        chapters += 1;
        words += node.words;
      }
      if (volumes.length === 0) continue;
      const named = volume.title.trim().length > 0 && volume.title !== volume.id;
      const heading2 = volume.id.length === 0 ? volume.title : named ? `${volumeDisplayNumber(volume.id)} \xB7 ${volume.title}` : `\u7B2C${volumeDisplayNumber(volume.id)}\u5377`;
      blocks.push([`# ${heading2}`, "", volumes.join("\n\n")].join("\n"));
    }
    const heading = scope === "book" ? `# ${title}

` : `# ${title}

`;
    const name = scope === "book" ? title : scope === "chapter" ? "\u5355\u7AE0\u5BFC\u51FA" : "\u5355\u5377\u5BFC\u51FA";
    const format = input.format === "txt" || input.format === "epub" ? input.format : "md";
    if (format === "epub") {
      const collected = [];
      for (const volume of tree.volumes) {
        if (scope === "volume" && input.volume && volume.id !== input.volume) continue;
        for (const node of volume.chapters) {
          if (scope === "chapter" && input.chapterId && node.id !== input.chapterId) continue;
          const content = await this.readChapter(input.bookId, node.id);
          collected.push({
            title: node.title,
            markdown: content.content,
            volume: volume.title,
            chapterRel: node.id
          });
        }
      }
      const warnings = [];
      const entryOf = /* @__PURE__ */ new Map();
      const images = [];
      const readFor = /* @__PURE__ */ new Map();
      let imageBytes = 0;
      for (const chapter of collected) {
        const dir = chapter.chapterRel.replace(/[^/]+$/, "");
        for (const match of chapter.markdown.matchAll(IMAGE_REF)) {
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
            entryOf.set(`${chapter.chapterRel}\0${src}`, known);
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
          entryOf.set(`${chapter.chapterRel}\0${src}`, entry);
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
    const path = beatsPath(rel);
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
      const info = await this.repo.stat(join(dir, entry.name));
      if (!info || info.size === 0 || info.size > COVER_SOURCE_MAX_BYTES) continue;
      candidates.push({ name: entry.name, kind, mtimeMs: info.mtimeMs, size: info.size });
    }
    candidates.sort((left, right) => right.mtimeMs - left.mtimeMs);
    for (const candidate of candidates) {
      const absolute = join(dir, candidate.name);
      const url = candidate.kind === "svg" ? await this.coverSvgUrl(absolute) : await this.coverImageUrl(absolute, candidate.name);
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
  async coverSvgUrl(absolute) {
    const text = await this.repo.readText(absolute);
    if (!text) return null;
    const body = text.replace(/^\uFEFF/, "").trim();
    if (!body.startsWith("<svg")) return null;
    if (/<script|foreignObject|\son[a-z]+\s*=/i.test(body)) return null;
    const url = `data:image/svg+xml;utf8,${encodeURIComponent(body)}`;
    if (url.length > COVER_MAX_CHARS) return null;
    return url;
  }
  /** Raster drafts go over as base64; the client resizes before adopting. */
  async coverImageUrl(absolute, name) {
    const mime = MIME_BY_EXT[extname(name).toLowerCase()];
    if (!mime) return null;
    const bytes = await this.repo.readBytes(absolute);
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
    const rows = [];
    let planned = 0;
    let words = 0;
    for (const volume of tree.volumes) {
      for (const chapter of volume.chapters) {
        words += chapter.words;
        const path = beatsPath(chapter.id);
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
    await this.requireMeta(bookId);
    const root = join(this.bookDir(bookId), BEATS_DIR);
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
    const path = beatsPath(rel);
    const absolute = this.absolute(input.bookId, path);
    if (input.content.trim().length === 0) {
      await this.repo.remove(absolute);
      return { chapterId: rel, path, content: "", words: 0, exists: false };
    }
    await this.repo.ensureDir(join(this.bookDir(input.bookId), BEATS_DIR, ...path.split("/").slice(2, -1)));
    await this.repo.writeText(absolute, input.content);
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
      summary: (input.summary ?? "").slice(0, 2e3),
      tags: normalizeTags(input.tags),
      ...(() => {
        const cover = normalizeCover(input.cover);
        return cover ? { cover } : {};
      })(),
      coverColor: COVER_COLORS[order % COVER_COLORS.length] ?? COVER_COLORS[0],
      order,
      createdAt: now,
      updatedAt: now
    };
    await this.repo.ensureDir(join(dir, CHAPTERS_DIR, DEFAULT_VOLUME));
    await this.repo.ensureDir(join(dir, SETTING_DIR, "lore"));
    await this.repo.ensureDir(join(dir, PRIVATE_DIR));
    await this.repo.ensureDir(join(dir, COVERS_DIR));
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
    await this.updateState((state) => ({ ...state, lastBookId: id }));
    const tree = await this.readTree(id);
    return { book: meta, tree };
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
    await this.repo.ensureDir(join(dir, COVERS_DIR));
    await this.repo.writeText(join(dir, BOOK_META_FILE), `${JSON.stringify(meta, null, 2)}
`);
    await this.repo.writeText(join(dir, ".gitignore"), ".motai/\n*.tmp\n.DS_Store\n");
    const template = TEMPLATES[locale];
    await this.repo.writeText(
      join(dir, SETTING_DIR, "outline.md"),
      outlineFromImport(title, split.chapters, locale)
    );
    await this.repo.writeText(join(dir, SETTING_DIR, "progress.md"), template.progress);
    await this.repo.writeText(
      join(dir, SETTING_DIR, "character-states.md"),
      template.characterStates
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
          await this.repo.ensureDir(join(dir, CHAPTERS_DIR, volumeId));
        }
      }
      const number = (counters.get(volumeId) ?? 0) + 1;
      counters.set(volumeId, number);
      const rel = `${CHAPTERS_DIR}/${volumeId}/${chapterFileName(number, chapter.title)}`;
      const body = chapter.body.length > 0 ? `${chapter.body}
` : "";
      const absolute = this.absolute(id, rel);
      await this.repo.writeText(absolute, body);
      const stat4 = await this.repo.stat(absolute);
      stats[rel] = { words: chapter.words, mtimeMs: stat4?.mtimeMs ?? Date.now(), status: "draft" };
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
    const next = {
      ...meta,
      title: input.title === void 0 ? meta.title : input.title.trim() || meta.title,
      author: input.author === void 0 ? meta.author : input.author.trim(),
      summary: input.summary === void 0 ? meta.summary : input.summary.slice(0, 2e3),
      tags: input.tags === void 0 ? meta.tags ?? [] : normalizeTags(input.tags),
      updatedAt: iso()
    };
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
    const absolute = join(this.libraryRoot, dir);
    const info = await this.repo.stat(absolute);
    if (!info || info.type !== "directory") throw notFound(`no such directory: ${dir}`);
    const previous = await this.readMeta(dir);
    const now = iso();
    const order = previous?.order ?? (await this.allMetas()).reduce((max, meta2) => Math.max(max, meta2.order), 0) + 1;
    const title = previous?.title?.trim() || dir;
    const meta = {
      schemaVersion: 1,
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
    const template = TEMPLATES[/[\u4e00-\u9fff]/.test(title) ? "zh" : "en"];
    await this.repo.ensureDir(join(absolute, CHAPTERS_DIR, DEFAULT_VOLUME));
    await this.repo.ensureDir(join(absolute, SETTING_DIR, "lore"));
    await this.repo.ensureDir(join(absolute, PRIVATE_DIR));
    await this.repo.ensureDir(join(absolute, COVERS_DIR));
    await this.writeMeta(dir, meta);
    for (const [name, content] of [
      ["outline.md", template.outline],
      ["progress.md", template.progress],
      ["character-states.md", template.characterStates]
    ]) {
      const path = join(absolute, SETTING_DIR, name);
      if (await this.repo.stat(path) === null) {
        await this.repo.writeText(path, content);
      }
    }
    if (previous && previous.id !== dir) {
      await this.updateState((current) => {
        const oldId = previous.id;
        const bound = current.sessions[oldId];
        if (!bound) return current;
        const sessions = { ...current.sessions, [dir]: bound };
        delete sessions[oldId];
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
    const absolute = this.absolute(input.bookId, id);
    await this.repo.ensureDir(join(this.bookDir(input.bookId), CHAPTERS_DIR, volume));
    await this.repo.writeText(absolute, "");
    const stat4 = await this.repo.stat(absolute);
    await this.patchStats(input.bookId, id, {
      words: 0,
      mtimeMs: stat4?.mtimeMs ?? Date.now()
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
      const stat4 = await this.repo.stat(absolute);
      const words = countWords(input.content);
      await this.patchStats(input.bookId, rel, {
        words,
        mtimeMs: stat4?.mtimeMs ?? Date.now()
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
    const name = chapterFileName(parsed.number, input.title);
    const nextRel = rel.replace(/[^/]+$/, name);
    const absolute = this.absolute(input.bookId, rel);
    if (await this.repo.stat(absolute) === null) throw notFound(`chapter not found: ${rel}`);
    if (nextRel !== rel) {
      const target = this.absolute(input.bookId, nextRel);
      if (await this.repo.stat(target)) throw conflict(`chapter already exists: ${nextRel}`);
      await this.repo.rename(absolute, target);
      await this.moveBeats(input.bookId, rel, nextRel);
      await this.moveStats(input.bookId, rel, nextRel);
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
    await this.repo.ensureDir(join(this.bookDir(input.bookId), CHAPTERS_DIR, target));
    await this.repo.rename(this.absolute(input.bookId, rel), this.absolute(input.bookId, nextRel));
    await this.moveBeats(input.bookId, rel, nextRel);
    await this.moveStats(input.bookId, rel, nextRel);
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
      await this.repo.ensureDir(join(this.bookDir(input.bookId), CHAPTERS_DIR, target));
      let number = scanned.filter((chapter) => chapter.volumeId === target).reduce((max, chapter) => Math.max(max, chapter.number), 0);
      for (const chapter of inVolume) {
        number += 1;
        const rel = `${CHAPTERS_DIR}/${target}/${chapterFileName(number, chapter.title)}`;
        await this.repo.rename(this.absolute(input.bookId, chapter.id), this.absolute(input.bookId, rel));
        await this.moveBeats(input.bookId, chapter.id, rel);
        await this.moveStats(input.bookId, chapter.id, rel);
      }
      await this.renumberVolume(input.bookId, target);
    }
    await this.repo.remove(join(this.bookDir(input.bookId), CHAPTERS_DIR, volume));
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
      await this.repo.ensureDir(join(this.bookDir(input.bookId), CHAPTERS_DIR, target));
      const number = inTarget.reduce((max, chapter) => Math.max(max, chapter.number), 0) + 1;
      movedId = `${CHAPTERS_DIR}/${target}/${chapterFileName(number, source.title)}`;
      await this.repo.rename(this.absolute(input.bookId, rel), this.absolute(input.bookId, movedId));
      await this.moveBeats(input.bookId, rel, movedId);
      await this.moveStats(input.bookId, rel, movedId);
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
    const list = tree.volumes.filter((volume) => volume.id === mine.volumeId).flatMap((volume) => volume.chapters);
    const moved = list[target];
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
    }
    for (const plan of temps) {
      await this.repo.rename(this.absolute(bookId, plan.temp), this.absolute(bookId, plan.to));
      await this.moveBeats(bookId, plan.temp, plan.to);
      await this.moveStats(bookId, plan.temp, plan.to);
    }
    return plans.length;
  }
  async deleteChapter(input) {
    await this.ready();
    const rel = assertChapterPath(input.chapterId);
    const absolute = this.absolute(input.bookId, rel);
    if (await this.repo.stat(absolute) === null) throw notFound(`chapter not found: ${rel}`);
    await this.repo.remove(absolute);
    await this.repo.remove(this.absolute(input.bookId, beatsPath(rel))).catch(() => void 0);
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
    if (!bookIdPattern(bookId) && !isBookDirName(bookId)) {
      throw invalid(`invalid book id: ${bookId}`);
    }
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
    if (!isBookDirName(bookId)) return null;
    const raw = await this.repo.readText(join(this.libraryRoot, bookId, BOOK_META_FILE));
    if (raw === null) return null;
    try {
      const parsed = JSON.parse(raw);
      if (typeof parsed.title !== "string" || typeof parsed.id !== "string") return null;
      const tags = normalizeTags(parsed.tags);
      const cover = readCoverField(parsed.cover);
      return {
        schemaVersion: 1,
        id: parsed.id,
        title: parsed.title,
        author: typeof parsed.author === "string" ? parsed.author : "",
        summary: typeof parsed.summary === "string" ? parsed.summary : "",
        tags,
        ...cover ? { cover } : {},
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
      const stat4 = await this.repo.stat(absolute);
      if (!stat4) continue;
      const previous = stats[chapter.id];
      if (previous && previous.mtimeMs === stat4.mtimeMs) {
        next[chapter.id] = previous;
        continue;
      }
      const content = await this.repo.readText(absolute) ?? "";
      next[chapter.id] = {
        words: countWords(content),
        mtimeMs: stat4.mtimeMs,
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
  /**
   * Beats follow their chapter. Best-effort: a missing beats file is normal, and a
   * failed move must never fail the chapter move (the beats are a plan, the chapter
   * is the manuscript).
   */
  /** Mirror path without validating the file name: two-phase renumber uses temp names. */
  beatsFileOf(chapterRel) {
    return `${BEATS_DIR}/${chapterRel.slice(CHAPTERS_DIR.length + 1)}`;
  }
  async moveBeats(bookId, fromChapter, toChapter) {
    const fromRel = this.beatsFileOf(fromChapter);
    const toRel = this.beatsFileOf(toChapter);
    const from = this.absolute(bookId, fromRel);
    const to = this.absolute(bookId, toRel);
    if (await this.repo.stat(from) === null) return;
    try {
      await this.repo.ensureDir(join(this.bookDir(bookId), BEATS_DIR, ...toRel.split("/").slice(2, -1)));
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
var writeSerial = 0;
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
  async readBytes(path) {
    try {
      const bytes = await readFile(path);
      return new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    } catch (cause) {
      if (isMissing(cause)) return null;
      throw cause;
    }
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
    sessions,
    settings: parsed.settings && typeof parsed.settings === "object" ? parsed.settings : void 0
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
        `${JSON.stringify(
          {
            lastBookId: state.lastBookId,
            sessions: state.sessions ?? {},
            ...state.settings ? { settings: state.settings } : {}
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
import { homedir } from "node:os";
import { join as join3 } from "node:path";
function libraryRoot() {
  return process.env.MOTAI_LIBRARY?.trim() || join3(homedir(), "Documents", "MoTai");
}

// src/host/git.ts
import { execFile } from "node:child_process";
import { rm as rm2, stat as stat2 } from "node:fs/promises";
import { join as join4 } from "node:path";
import { promisify } from "node:util";
var run = promisify(execFile);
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
    const info = await stat2(join4(dir, ".git"));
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
    if (kind === "A" && rest[0]) await rm2(join4(dir, rest[0]), { force: true });
  }
  return commitSnapshot(dir, `restore ${target.short}`);
}

// src/host/upload.ts
import { appendFile, mkdir as mkdir2, readFile as readFile2, readdir as readdir2, rm as rm3, stat as stat3 } from "node:fs/promises";
import { join as join5 } from "node:path";
var UPLOAD_ID = /^[a-z0-9]{8,40}$/;
var UPLOAD_TTL_MS = 60 * 60 * 1e3;
function stagingDir(libraryRoot2) {
  return join5(libraryRoot2, PRIVATE_DIR, "uploads");
}
function stagingPath(libraryRoot2, uploadId) {
  const id = uploadId.trim().toLowerCase();
  if (!UPLOAD_ID.test(id)) throw invalid(`invalid uploadId: ${uploadId}`);
  return join5(stagingDir(libraryRoot2), `${id}.bin`);
}
async function sizeOf(path) {
  const info = await stat3(path).catch(() => null);
  return info && info.isFile() ? info.size : 0;
}
async function appendChunk(libraryRoot2, uploadId, index, bytes) {
  const path = stagingPath(libraryRoot2, uploadId);
  await mkdir2(stagingDir(libraryRoot2), { recursive: true });
  const current = await sizeOf(path);
  if (current + bytes.length > IMPORT_MAX_BYTES) {
    throw limitExceeded(`import is larger than ${IMPORT_MAX_BYTES} bytes`);
  }
  const expected = Math.floor(current / IMPORT_CHUNK_BYTES);
  if (index !== expected) {
    throw invalid(`chunk out of order: expected ${expected}, got ${index}`);
  }
  await appendFile(path, bytes);
  return { uploadId, size: current + bytes.length };
}
async function readStaged(libraryRoot2, uploadId) {
  const path = stagingPath(libraryRoot2, uploadId);
  const bytes = await readFile2(path).catch(() => null);
  if (bytes === null) {
    throw notFound(`upload not found: ${uploadId} (it may have expired)`);
  }
  return new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}
async function dropStaged(libraryRoot2, uploadId) {
  await rm3(stagingPath(libraryRoot2, uploadId), { force: true });
}
async function sweepStaged(libraryRoot2) {
  const dir = stagingDir(libraryRoot2);
  const names = await readdir2(dir).catch(() => []);
  const now = Date.now();
  let swept = 0;
  for (const name of names) {
    if (!name.endsWith(".bin")) continue;
    const path = join5(dir, name);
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
    const book = await deps.service.bookFromDir(cwd);
    return book?.id ?? null;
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
      const bookId = await bookOf(agent);
      if (!bookId) throw new Error("this session is not inside a book directory");
      const content = await deps.service.readChapter(bookId, proposal.details.chapterId);
      const expected = proposal.details.etag;
      if (expected && expected !== content.etag) {
        throw new Error("chapter changed since the card was proposed");
      }
    },
    async act(agent, proposal, verb) {
      if (verb !== "apply") return { status: "refused", reason: "unknown-verb" };
      const bookId = await bookOf(agent);
      if (!bookId) return { status: "refused", reason: "no-book" };
      const { chapterId, proposed, summary } = proposal.details;
      try {
        const saved = await deps.service.saveChapter({
          bookId,
          chapterId,
          content: proposed,
          force: true
        });
        const subject = summary && summary.length > 0 ? `\u63A5\u53D7\u6539\u5199\u5EFA\u8BAE\uFF1A${summary}` : "\u63A5\u53D7\u6539\u5199\u5EFA\u8BAE";
        try {
          await snapshot(deps.bookDir(bookId), subject);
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

// src/host/index.ts
var inject = ["connection"];
var VERSION = "0.23.0";
var API_PREFIX = "/api/motai";
var WRITER_PRESET = "motai-writer";
var VERBS = ["GET", "POST"];
var CAPABILITIES = [
  "storageDomain",
  "tools",
  "sessionController",
  "agentDefaultModel",
  "subprocess",
  "workspaceRegistry",
  "actionCards",
  "systemPrompt",
  "workspaceChanges"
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
function invalid2(message) {
  return new MotaiError("invalid_argument", message, 400);
}
async function readJson(request) {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > REQUEST_MAX_BYTES) {
    throw new MotaiError("limit_exceeded", "request body too large", 413);
  }
  const text = await request.text();
  if (text.length > REQUEST_MAX_BYTES) {
    throw new MotaiError("limit_exceeded", "request body too large", 413);
  }
  if (text.trim().length === 0) return {};
  let parsed;
  try {
    parsed = JSON.parse(text);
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
function query(url, key) {
  const value = url.searchParams.get(key);
  if (!value) throw invalid2(`${key} is required`);
  return value;
}
function localeOf(body) {
  return body.locale === "en" ? "en" : "zh";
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
  const library = libraryRoot();
  const service = new MotaiService(
    nodeBookRepo,
    createStatePort(nodeBookRepo, library),
    library
  );
  const hasService = (name) => {
    try {
      return typeof ctx.get === "function" ? Boolean(ctx.get(name)) : false;
    } catch {
      return false;
    }
  };
  const health = () => ({
    version: VERSION,
    api: { prefix: API_PREFIX, verbs: VERBS },
    capabilities: Object.fromEntries(
      CAPABILITIES.map((name) => [name, hasService(name)])
    ),
    libraryRoot: library,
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
  const bookDirOf = (bookId) => join6(library, bookId);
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
    const controller = sessionControllerOf();
    const fallback = await defaultSelection();
    let fromHost = null;
    let groups = [];
    let failures = [];
    if (controller?.modelCatalog) {
      try {
        const catalog = await controller.modelCatalog();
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
      unavailable: !controller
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
  const trySnapshot = async (bookId, subject) => {
    try {
      await commitSnapshot(bookDirOf(bookId), subject);
    } catch (cause) {
      console.warn(`[motai] snapshot failed for ${bookId}:`, cause instanceof Error ? cause.message : cause);
    }
  };
  const bindTurnSnapshots = () => {
    if (typeof ctx.on !== "function") return;
    ctx.on("agent/turn-stopping", async (payload) => {
      try {
        const cwd = payload?.agent?.session?.header?.cwd;
        if (typeof cwd !== "string" || cwd.length === 0) return;
        const book = await service.bookFromDir(cwd);
        if (!book) return;
        if (!(await service.readSettings()).snapshotPerTurn) return;
        const turn = typeof payload.turn === "number" ? payload.turn : 0;
        await trySnapshot(book.id, `\u7B2C ${turn} \u8F6E\uFF08Agent\uFF09`);
      } catch (cause) {
        console.warn("[motai] turn snapshot skipped:", cause instanceof Error ? cause.message : cause);
      }
    });
  };
  const ensureWorkspace = async (bookId) => {
    const registry = serviceOf("workspaceRegistry");
    if (!registry) {
      throw new MotaiError("unavailable", "workspaceRegistry is unavailable in this profile", 503);
    }
    const meta = await service.readBook(bookId);
    const dir = join6(library, bookId);
    const existing = await registry.resolveByPath(dir);
    const workspace = existing ?? await registry.create(dir, meta.title);
    const workspaceCreated = !existing;
    const session = await ensureSession(bookId);
    return { workspaceId: workspace.id, workspaceCreated, ...session };
  };
  const ensureSession = async (bookId) => {
    const controller = serviceOf("sessionController");
    if (!controller) {
      throw new MotaiError("unavailable", "sessionController is unavailable in this profile", 503);
    }
    await service.readBook(bookId);
    const stored = await service.sessionFor(bookId);
    if (stored) {
      await seedBookModel(bookId);
      return { sessionId: stored, sessionCreated: false };
    }
    const created = await controller.create({
      cwd: join6(library, bookId),
      agentPreset: WRITER_PRESET
    });
    await service.bindSession(bookId, created.sessionId);
    await seedBookModel(bookId);
    return { sessionId: created.sessionId, sessionCreated: true };
  };
  const codeOf = (cause) => {
    const code = cause?.code;
    return typeof code === "string" ? code : "";
  };
  const modeOf = (body) => {
    if (body.mode === "review") return "review";
    if (body.mode === "rewrite") return "rewrite";
    if (body.mode === "beats") return "beats";
    if (body.mode === "cover") return "cover";
    return "continue";
  };
  const MODE_LABEL = {
    continue: "\u63A5\u7740\u5F80\u4E0B\u5199\u8FD9\u4E00\u7AE0",
    review: "\u4E25\u683C\u5BA1\u8FD9\u4E00\u7AE0\uFF0C\u53EA\u7ED9\u95EE\u9898\u6E05\u5355",
    rewrite: "\u6539\u5199\u9009\u4E2D\u7684\u7247\u6BB5",
    beats: "\u5148\u628A\u8FD9\u4E00\u7AE0\u7684\u7EC6\u7EB2\u5199\u51FA\u6765",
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
      `1. \u6839\u5143\u7D20\u5199\u6210 \`<svg xmlns="http://www.w3.org/2000/svg" width="480" height="640" viewBox="0 0 480 640">\`\uFF0C\u53EA\u753B\u4E00\u4E2A\u6587\u4EF6\u3002`,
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
    const [outline, progress, lore] = await Promise.all([
      service.readDoc(input.bookId, "outline"),
      service.readDoc(input.bookId, "progress"),
      service.loreIndex(input.bookId, settings.contextBudgetBytes)
    ]);
    const trimTail = (text, maxChars) => {
      if (!text) return "";
      const body = text.trim();
      return body.length > maxChars ? `\u2026${body.slice(-maxChars)}` : body;
    };
    const beats = current ? await service.readBeats(input.bookId, current.id) : null;
    const lines = [
      `\u3010\u5199\u4F5C\u4EFB\u52A1\u3011${MODE_LABEL[input.mode]}`,
      "",
      `\u4E66\uFF1A\u300A${meta.title}\u300B`,
      current ? `\u5F53\u524D\u7AE0\uFF1A${current.id}\uFF08${current.title}\uFF0C${current.words} \u5B57\uFF0C${current.status === "done" ? "\u5DF2\u5B8C\u6210" : "\u8349\u7A3F"}\uFF09` : "\u5F53\u524D\u7AE0\uFF1A\u672A\u6307\u5B9A\uFF0C\u8BF7\u5148\u7528 motai_structure \u7684 tree \u786E\u8BA4\u8981\u5199\u54EA\u4E00\u7AE0",
      recent.length > 0 ? `\u524D\u6587\u7AE0\u8282\uFF1A
${recent.join("\n")}` : "",
      input.instruction?.trim() ? `\u4F5C\u8005\u8981\u6C42\uFF1A${input.instruction.trim()}` : "",
      input.selection?.trim() ? `\u9009\u4E2D\u7247\u6BB5\uFF08\u5C5E\u4E8E\u5F53\u524D\u7AE0\uFF09\uFF1A
<<<
${input.selection.trim()}
>>>` : "",
      outline?.content.trim() ? `\u5927\u7EB2\uFF08\u524D 4000 \u5B57\uFF09\uFF1A
${outline.content.trim().slice(0, 4e3)}` : "",
      beats?.exists ? `\u672C\u7AE0\u7EC6\u7EB2\uFF08${beats.path}\uFF0C\u5148\u6309\u5B83\u5199\uFF09\uFF1A
${beats.content.trim().slice(0, 4e3)}` : beats ? `\u672C\u7AE0\u7EC6\u7EB2\uFF1A\u8FD8\u6CA1\u6709\uFF0C\u9700\u8981\u65F6\u5199\u5230 ${beats.path}\uFF085\u20138 \u4E2A beat\uFF0C\u4E00\u4E2A beat \u4E00\u884C\uFF09` : "",
      progress?.content.trim() ? `\u6700\u8FD1\u8FDB\u5EA6\uFF1A
${trimTail(progress.content, 1200)}` : "",
      lore.trim().length > 0 ? `\u8D44\u6599\u7D22\u5F15\uFF08\u6309\u5206\u7EC4\uFF0C\u663E\u793A\u7EA7\u522B\u51B3\u5B9A\u8BE6\u7EC6\u5EA6\uFF1B\u9700\u8981\u7EC6\u8282\u8BF7 motai_lore read\uFF09\uFF1A
${lore}` : "",
      "",
      input.mode === "continue" ? "\u6574\u7AE0\u91CD\u5199\u6216\u5927\u6BB5\u6539\u52A8\u65F6\uFF1A\u5148\u52A0\u8F7D\u6280\u80FD motai-proposal\uFF0C\u518D\u8C03 propose_action\uFF08action \u4E3A motai/write-proposal\uFF0Cdetails.proposed \u653E\u6574\u7AE0\u65B0\u6B63\u6587\uFF09\uFF0C\u7136\u540E\u505C\u624B\u7B49\u4F5C\u8005\u70B9\u300C\u5E94\u7528\u300D\uFF1B\u5C0F\u4FEE\u5C0F\u8865\u76F4\u63A5\u7528\u6587\u4EF6\u5DE5\u5177\u6539\u3002" : "",
      input.mode === "rewrite" ? [
        "\u8FD9\u6B21\u53EA\u6539\u5199\u9009\u4E2D\u7684\u7247\u6BB5\uFF0C**\u4E0D\u8981\u52A8\u4EFB\u4F55\u6587\u4EF6**\uFF08\u4F5C\u8005\u4F1A\u5728\u6B63\u6587\u4E0A\u65B9\u770B\u5230\u300C\u6539\u5199\u524D / \u6539\u5199\u540E\u300D\uFF0C\u81EA\u5DF1\u51B3\u5B9A\u91C7\u7EB3\u8FD8\u662F\u653E\u5F03\uFF09\u3002",
        `\u628A\u6539\u5199\u7ED3\u679C\u7528\u4E24\u884C\u6807\u8BB0\u5305\u8D77\u6765\u539F\u6837\u8F93\u51FA\uFF1A\u5148\u5355\u72EC\u4E00\u884C ${REWRITE_OPEN}\uFF0C\u63A5\u7740\u5199\u6539\u5199\u540E\u7684\u6587\u5B57\uFF08\u4FDD\u7559\u539F\u6709\u5206\u6BB5\uFF09\uFF0C\u6700\u540E\u5355\u72EC\u4E00\u884C ${REWRITE_CLOSE}\u3002`,
        "\u6807\u8BB0\u4E4B\u5916\u6700\u591A\u4E00\u53E5\u8BDD\u8BF4\u660E\u6539\u4E86\u4EC0\u4E48\uFF1B\u4E0D\u8981\u8F93\u51FA\u6574\u7AE0\uFF0C\u4E5F\u4E0D\u8981\u89E3\u91CA\u5199\u4F5C\u601D\u8DEF\u3002"
      ].join("\n") : "",
      input.mode === "beats" ? `\u53EA\u505A\u7EC6\u7EB2\uFF1A\u628A 5\u20138 \u4E2A beat \u5199\u8FDB ${beats?.path ?? "setting/beats/<\u5377>/<\u7AE0\u6587\u4EF6\u540D>.md"}\uFF08\u6BCF\u884C \`- beat\uFF1A\u76EE\u6807 / \u51B2\u7A81 / \u8F6C\u6298 / \u7ED3\u5C3E\u94A9\u5B50\`\uFF09\uFF0C\u4E0D\u8981\u52A8\u6B63\u6587\uFF0C\u5199\u5B8C\u505C\u624B\u7B49\u4F5C\u8005\u786E\u8BA4\u3002` : input.mode === "rewrite" ? "\u53EA\u4EA4\u8FD9\u4E00\u4E2A\u7247\u6BB5\uFF1A\u4E0D\u5199\u6587\u4EF6\u3001\u4E0D\u8FFD\u52A0\u8FDB\u5EA6\u3001\u4E0D\u6539\u89D2\u8272\u72B6\u6001\u3002" : "\u6309 motai-workflow \u7684\u6B65\u9AA4\u505A\uFF1A\u5148\u7528 motai_context \u8BFB\u9700\u8981\u7684\u5927\u7EB2/\u8FDB\u5EA6/\u89D2\u8272\u72B6\u6001\uFF0C\u6B63\u6587\u7528\u6587\u4EF6\u5DE5\u5177\u76F4\u63A5\u6539\u5F53\u524D\u7AE0\u7684 .md\uFF0C",
      input.mode === "beats" || input.mode === "rewrite" ? "" : "\u6539\u5B8C\u7528 motai_context append \u5F80 progress \u8FFD\u52A0\u4E00\u884C\u8FDB\u5C55\uFF08\u4EBA\u7269\u6709\u53D8\u5316\u65F6\u4E5F\u8FFD\u52A0 characterStates\uFF09\uFF1B\u53EA\u52A8\u5F53\u524D\u7AE0\u3002"
    ];
    return lines.filter((line) => line !== "").join("\n");
  };
  const promptWriter = async (input) => {
    const controller = serviceOf("sessionController");
    if (!controller) {
      throw new MotaiError("unavailable", "sessionController is unavailable in this profile", 503);
    }
    const content = await buildWritePrompt(input);
    const explicit = input.sessionId?.trim();
    let sessionId = explicit ?? (await ensureSession(input.bookId)).sessionId;
    const requestId = `motai-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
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
          content: [{ type: "text", text: content }]
        },
        AbortSignal.timeout(15e3)
      );
    };
    try {
      await send(sessionId);
    } catch (cause) {
      if (codeOf(cause) !== "session/not-found") {
        const reason = cause instanceof Error ? cause.message : String(cause);
        throw new MotaiError("unavailable", `writing session refused the request: ${reason}`, 503);
      }
      await service.clearSession(input.bookId);
      sessionId = (await ensureSession(input.bookId)).sessionId;
      await send(sessionId);
    }
    return { sessionId, requestId, mode: input.mode };
  };
  const textOfMessage = (message) => {
    const content = message.content;
    if (typeof content === "string") return content;
    if (!Array.isArray(content)) return "";
    let text = "";
    for (const part of content) {
      if (part === null || typeof part !== "object") continue;
      const block = part;
      if (block.type === "text" && typeof block.text === "string") text += block.text;
    }
    return text;
  };
  const lastAnswer = (sessionId) => {
    const sessions = serviceOf("sessions");
    const session = sessions?.get?.(sessionId);
    const messages = typeof session?.deriveMessages === "function" ? session.deriveMessages() : [];
    for (let index = messages.length - 1; index >= 0; index -= 1) {
      const message = messages[index];
      if (message?.role !== "assistant") continue;
      const text = textOfMessage(message).trim();
      if (text.length === 0) continue;
      const bytes = new TextEncoder().encode(text);
      if (bytes.length <= RECEIPT_MAX_BYTES) return { text, truncated: false };
      return { text: new TextDecoder().decode(bytes.slice(0, RECEIPT_MAX_BYTES)), truncated: true };
    }
    return { text: "", truncated: false };
  };
  const routes = [
    route("GET", "/health", async () => health()),
    route("GET", "/state", async () => service.state()),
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
        ...defaultModel === void 0 ? {} : { defaultModel }
      });
      if (defaultModel !== void 0) await publishDefault(defaultModel);
      return saved;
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
        locale: localeOf(body)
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
      return appendChunk(
        library,
        uploadId,
        index,
        base64Bytes(body, "contentBase64", IMPORT_CHUNK_BYTES)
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
        ..."cover" in body ? { cover: body.cover } : {}
      });
    }),
    // Repair path for a directory that holds a manuscript but cannot be listed:
    // the folder was renamed, its book.json was edited into invalid JSON, or it is a
    // copy of a book. The directory name becomes the id; the manuscript is untouched.
    route("POST", "/book/adopt", async (request) => {
      const body = await readJson(request);
      return service.adoptBook(requiredString(body, "dir", 120));
    }),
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
    route("POST", "/session/open", async (request) => {
      const body = await readJson(request);
      return ensureWorkspace(requiredString(body, "bookId", 80));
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
    route("GET", "/lore/index", async (_request, url) => {
      const bookId = query(url, "bookId");
      return { index: await service.loreIndex(bookId), entries: (await service.listLore(bookId)).length };
    }),
    route("GET", "/doc", async (_request, url) => {
      const bookId = query(url, "bookId");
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
    route("POST", "/doc/save", async (request) => {
      const body = await readJson(request);
      const content = body.content;
      if (typeof content !== "string") throw invalid2("content must be a string");
      const written = await service.writeDoc(
        requiredString(body, "bookId", 80),
        docOf(body, "doc"),
        content
      );
      return { doc: written.doc, path: written.path, words: written.words };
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
        sessionId: optionalString(body, "sessionId", 120)
      });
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
      return { sessionId, ...lastAnswer(sessionId) };
    })
  ];
  bindTurnSnapshots();
  const cards = actionCardsOf((name) => typeof ctx.get === "function" ? ctx.get(name) : void 0);
  if (cards) {
    ctx.effect(() => {
      const dispose = registerWriteProposal({
        cards,
        service,
        bookDir: bookDirOf,
        snapshot: commitSnapshot
      });
      return () => dispose?.();
    });
  }
  ctx.effect(() => {
    const dispose = routes.map((entry) => ctx.connection.fetch.register(entry));
    return () => {
      for (const release of dispose) release();
    };
  });
}
export {
  apply,
  inject
};
