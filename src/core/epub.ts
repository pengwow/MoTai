/**
 * EPUB export (v0.3 §7.5 extension: readers want a book, not a folder of .md).
 *
 * An EPUB is a ZIP with a fixed layout: an uncompressed `mimetype` entry first,
 * then `META-INF/container.xml`, then OPF/NCX plus one XHTML file per chapter. Node
 * ships no ZIP writer, and pulling a dependency into this bundle is not an option
 * (the Host half is bundled to a dependency-free ESM), so the writer below emits
 * stored (uncompressed) entries by hand — a novel is a few hundred KB, so the size
 * cost is irrelevant next to the dependency cost.
 */
import { countWords } from './words'

export interface EpubChapter {
  title: string
  markdown: string
  /** Volume heading this chapter belongs to; empty for the ungrouped root. */
  volume: string
}

export interface EpubInput {
  title: string
  author: string
  locale: 'zh' | 'en'
  chapters: EpubChapter[]
}

/* ---------------------------------- ZIP ----------------------------------- */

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

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff]! ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

function utf8(text: string): Uint8Array {
  return new TextEncoder().encode(text)
}

/** MS-DOS date/time pair for the ZIP local header. */
function dosStamp(date: Date): { time: number; day: number } {
  return {
    time: (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1),
    day: ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
  }
}

interface ZipEntry {
  name: string
  bytes: Uint8Array
}

/** Stored ZIP: no compression, so no deflate dependency and no writer bugs to chase. */
export function zipStored(entries: ZipEntry[], now: Date = new Date()): Uint8Array {
  const stamp = dosStamp(now)
  const locals: Uint8Array[] = []
  const centrals: Uint8Array[] = []
  let offset = 0
  for (const entry of entries) {
    const name = utf8(entry.name)
    const crc = crc32(entry.bytes)
    const local = new Uint8Array(30 + name.length + entry.bytes.length)
    const view = new DataView(local.buffer)
    view.setUint32(0, 0x04034b50, true)
    view.setUint16(4, 20, true) // version needed
    view.setUint16(6, 0x0800, true) // UTF-8 names
    view.setUint16(8, 0, true) // stored
    view.setUint16(10, stamp.time, true)
    view.setUint16(12, stamp.day, true)
    view.setUint32(14, crc, true)
    view.setUint32(18, entry.bytes.length, true)
    view.setUint32(22, entry.bytes.length, true)
    view.setUint16(26, name.length, true)
    view.setUint16(28, 0, true)
    local.set(name, 30)
    local.set(entry.bytes, 30 + name.length)
    locals.push(local)

    const central = new Uint8Array(46 + name.length)
    const centralView = new DataView(central.buffer)
    centralView.setUint32(0, 0x02014b50, true)
    centralView.setUint16(4, 20, true) // version made by
    centralView.setUint16(6, 20, true) // version needed
    centralView.setUint16(8, 0x0800, true)
    centralView.setUint16(10, 0, true)
    centralView.setUint16(12, stamp.time, true)
    centralView.setUint16(14, stamp.day, true)
    centralView.setUint32(16, crc, true)
    centralView.setUint32(20, entry.bytes.length, true)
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

/* ------------------------------- XHTML ------------------------------------ */

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** Just enough Markdown for prose: paragraphs, headings, bold/italic/code. */
function inline(text: string): string {
  return escapeXml(text)
    .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>')
    .replace(/`([^`\n]+)`/g, '<code>$1</code>')
}

export function markdownToXhtml(markdown: string): string {
  const blocks: string[] = []
  for (const raw of markdown.replace(/\r\n?/g, '\n').split(/\n{2,}/)) {
    const block = raw.trim()
    if (block.length === 0) continue
    const heading = /^(#{1,4})\s+(.*)$/.exec(block)
    if (heading) {
      const level = heading[1]!.length + 1
      blocks.push(`<h${level}>${inline(heading[2]!.trim())}</h${level}>`)
      continue
    }
    const lines = block.split('\n')
    if (lines.every((line) => /^\s*[-*]\s+/.test(line))) {
      const items = lines
        .map((line) => `<li>${inline(line.replace(/^\s*[-*]\s+/, '').trim())}</li>`)
        .join('')
      blocks.push(`<ul>${items}</ul>`)
      continue
    }
    blocks.push(`<p>${lines.map((line) => inline(line.trim())).join('<br/>')}</p>`)
  }
  return blocks.join('\n')
}

function xhtmlDocument(title: string, lang: string, body: string): string {
  return `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="${lang}">
<head><meta charset="utf-8"/><title>${escapeXml(title)}</title>
<link rel="stylesheet" type="text/css" href="style.css"/></head>
<body>${body}</body>
</html>
`
}

const STYLE = `body { font-family: serif; line-height: 1.75; margin: 5%; }
h2 { font-size: 1.3em; margin: 2em 0 0.6em; }
h3 { font-size: 1.1em; margin: 1.6em 0 0.5em; }
p { text-indent: 2em; margin: 0 0 0.8em; }
`

/** Build a complete EPUB (ZIP) for one book. */
export function buildEpub(input: EpubInput): { bytes: Uint8Array; words: number } {
  const lang = input.locale === 'en' ? 'en' : 'zh'
  const entries: ZipEntry[] = [
    // The mimetype entry must be first and stored, per the OCF spec.
    { name: 'mimetype', bytes: utf8('application/epub+zip') },
    {
      name: 'META-INF/container.xml',
      bytes: utf8(`<?xml version="1.0" encoding="utf-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>
`),
    },
    { name: 'OEBPS/style.css', bytes: utf8(STYLE) },
  ]

  const items: string[] = []
  const spine: string[] = []
  const navPoints: string[] = []
  let words = 0
  input.chapters.forEach((chapter, index) => {
    const file = `ch${String(index + 1).padStart(4, '0')}.xhtml`
    const id = `ch${index + 1}`
    const heading = chapter.title.trim().length > 0 ? chapter.title.trim() : `#${index + 1}`
    const body = `<h2>${escapeXml(heading)}</h2>\n${markdownToXhtml(chapter.markdown)}`
    entries.push({ name: `OEBPS/${file}`, bytes: utf8(xhtmlDocument(heading, lang, body)) })
    items.push(
      `<item id="${id}" href="${file}" media-type="application/xhtml+xml"/>`,
    )
    spine.push(`<itemref idref="${id}"/>`)
    navPoints.push(`<navPoint id="nav${index + 1}" playOrder="${index + 1}">
      <navLabel><text>${escapeXml(heading)}</text></navLabel>
      <content src="${file}"/>
    </navPoint>`)
    words += countWords(chapter.markdown)
  })

  const bookId = `urn:motai:${Date.now().toString(36)}`
  entries.push({
    name: 'OEBPS/content.opf',
    bytes: utf8(`<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="2.0" unique-identifier="bookid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>${escapeXml(input.title)}</dc:title>
    <dc:language>${lang}</dc:language>
    <dc:creator>${escapeXml(input.author || 'MoTai')}</dc:creator>
    <dc:identifier id="bookid">${bookId}</dc:identifier>
  </metadata>
  <manifest>
    <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
    <item id="css" href="style.css" media-type="text/css"/>
    ${items.join('\n    ')}
  </manifest>
  <spine toc="ncx">
    ${spine.join('\n    ')}
  </spine>
</package>
`),
  })

  entries.push({
    name: 'OEBPS/toc.ncx',
    bytes: utf8(`<?xml version="1.0" encoding="utf-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
  <head><meta name="dtb:uid" content="${bookId}"/></head>
  <docTitle><text>${escapeXml(input.title)}</text></docTitle>
  <navMap>
    ${navPoints.join('\n    ')}
  </navMap>
</ncx>
`),
  })

  return { bytes: zipStored(entries), words }
}
