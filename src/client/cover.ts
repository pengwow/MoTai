/**
 * Book covers, produced in the browser.
 *
 * Two sources, one type (`BookCover`):
 *
 * - **generated** — a small SVG composed here from the title (palette, frame,
 *   motif, seal). It is deterministic: the same title always yields the same
 *   cover, so nothing has to be stored to reproduce it, and it costs ~2 KB.
 * - **uploaded** — the writer's own image, downscaled and centre-cropped to
 *   600×800 JPEG before it leaves the page. A phone photo can be 5 MB; the cap the
 *   Host enforces on `book.json` is 220 KB, so the resize is not a nicety.
 *
 * A third source is on its way: the writing agent can be asked to design a cover
 * and save it under `.motai/covers/`. It comes back as an SVG file or an image,
 * and `coverFromDraft` turns either one into a `BookCover` the shelf can draw —
 * a raster draft goes through `uploadedCover`'s canvas pipeline, because the Host
 * refuses anything above 220 KB.
 */
import type { BookCover, CoverDraft } from '../core/types'
import { BOOK_PALETTES, hashText } from '../core/palette'
import {
  COVER_HEIGHT,
  COVER_UPLOAD_MAX_BYTES,
  COVER_WIDTH,
} from '../core/book-input'

export { COVER_HEIGHT, COVER_WIDTH }
/** The generated artwork is drawn on a 480×640 grid, then rendered at 600×800. */
const COVER_ART_WIDTH = 480
const COVER_ART_HEIGHT = 640
/** Leaves headroom under the Host's 220 KB ceiling once base64 inflation is counted. */
const UPLOAD_MAX_CHARS = 180_000

/** A user-facing reason an upload cannot become a cover. */
export class CoverUploadError extends Error {
  constructor(readonly reason: 'too-large' | 'too-small') {
    super(reason)
  }
}

interface Palette {
  from: string
  to: string
  ink: string
  accent: string
}

/** Six cloth-and-ink palettes, shared with the prompt that briefs the agent. */
const PALETTES: Palette[] = BOOK_PALETTES

export function paletteOf(title: string): Palette {
  return PALETTES[hashText(title) % PALETTES.length] ?? PALETTES[0]!
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** Break a CJK title into cover lines: short titles stay on one line. */
function wrapTitle(title: string): string[] {
  const clean = title.trim()
  if (clean.length === 0) return ['无题']
  const perLine = clean.length <= 4 ? clean.length : clean.length <= 9 ? 4 : 5
  const lines: string[] = []
  for (let index = 0; index < clean.length; index += perLine) {
    lines.push(clean.slice(index, index + perLine))
  }
  return lines.slice(0, 3)
}

/**
 * Compose a cover for `title`.
 *
 * @param title - book title, also the seed for the palette.
 * @param author - drawn small under the title; empty is fine.
 * @param variant - shuffled by the "换一个" button so the writer can browse.
 * @returns a `BookCover` carrying an inline SVG data URL.
 */
export function generatedCover(title: string, author: string, variant = 0): BookCover {
  const palette = PALETTES[(hashText(title) + variant) % PALETTES.length] ?? PALETTES[0]!
  // Rotate the motif so repeated presses of "换一个" change the composition, not
  // just the colour.
  const spin = ((hashText(title) + variant * 37) % 4) * 90
  const lines = wrapTitle(title)
  const lineHeight = 56
  const titleTop = COVER_ART_HEIGHT - 128 - (lines.length - 1) * lineHeight
  const titleText = lines
    .map(
      (line, index) =>
        `<text x="54" y="${titleTop + index * lineHeight}" fill="${palette.ink}" ` +
        `font-family="Songti SC, STSong, serif" font-size="48" letter-spacing="8">${escapeXml(line)}</text>`,
    )
    .join('')
  const titleHeight = lines.length * lineHeight
  const seal = escapeXml(title.trim().slice(0, 1) || '墨')
  const authorLine = author.trim()
    ? `<text x="56" y="${COVER_ART_HEIGHT - 50}" fill="${palette.ink}" opacity="0.7" ` +
      `font-family="Songti SC, STSong, serif" font-size="16" letter-spacing="3">${escapeXml(author.trim())}</text>`
    : ''

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${COVER_WIDTH}" height="${COVER_HEIGHT}" ` +
    `viewBox="0 0 ${COVER_ART_WIDTH} ${COVER_ART_HEIGHT}">` +
    `<defs>` +
    `<linearGradient id="g" x1="0" y1="0" x2="0.7" y2="1">` +
    `<stop offset="0" stop-color="${palette.from}"/><stop offset="1" stop-color="${palette.to}"/>` +
    `</linearGradient>` +
    `<radialGradient id="glow" cx="0.72" cy="0.24" r="0.6">` +
    `<stop offset="0" stop-color="${palette.ink}" stop-opacity="0.16"/>` +
    `<stop offset="1" stop-color="${palette.ink}" stop-opacity="0"/>` +
    `</radialGradient>` +
    `</defs>` +
    `<rect width="${COVER_ART_WIDTH}" height="${COVER_ART_HEIGHT}" fill="url(#g)"/>` +
    `<rect width="${COVER_ART_WIDTH}" height="${COVER_ART_HEIGHT}" fill="url(#glow)"/>` +
    // Rule marks near the head: the thing that makes it read as a title page.
    `<rect x="54" y="96" width="86" height="3" fill="${palette.accent}"/>` +
    `<rect x="54" y="112" width="40" height="1" fill="${palette.ink}" opacity="0.35"/>` +
    `<rect x="54" y="120" width="22" height="1" fill="${palette.ink}" opacity="0.22"/>` +
    `<g transform="rotate(${spin} ${COVER_ART_WIDTH / 2} ${COVER_ART_HEIGHT / 2})" opacity="0.5">` +
    `<circle cx="${COVER_ART_WIDTH * 0.74}" cy="${COVER_ART_HEIGHT * 0.26}" r="150" fill="none" ` +
    `stroke="${palette.ink}" stroke-opacity="0.22" stroke-width="1.2"/>` +
    `<circle cx="${COVER_ART_WIDTH * 0.74}" cy="${COVER_ART_HEIGHT * 0.26}" r="106" fill="none" ` +
    `stroke="${palette.ink}" stroke-opacity="0.14" stroke-width="0.8"/>` +
    `</g>` +
    `<rect x="24" y="24" width="${COVER_ART_WIDTH - 48}" height="${COVER_ART_HEIGHT - 48}" fill="none" ` +
    `stroke="${palette.ink}" stroke-opacity="0.28" stroke-width="1"/>` +
    // A short rule under the title block anchors it.
    `<rect x="54" y="${titleTop + titleHeight - 34}" width="64" height="1" fill="${palette.ink}" opacity="0.4"/>` +
    titleText +
    authorLine +
    `<rect x="${COVER_ART_WIDTH - 82}" y="${COVER_ART_HEIGHT - 86}" width="34" height="34" rx="4" ` +
    `fill="${palette.accent}" opacity="0.92"/>` +
    `<text x="${COVER_ART_WIDTH - 65}" y="${COVER_ART_HEIGHT - 62}" fill="#fff" font-size="17" ` +
    `text-anchor="middle" font-family="Songti SC, STSong, serif">${seal}</text>` +
    `</svg>`

  return { kind: 'svg', url: `data:image/svg+xml;utf8,${encodeURIComponent(svg)}` }
}

/**
 * The cover a book shows when it has no artwork of its own.
 *
 * Derived from the title, so a library full of new books still reads as a shelf
 * of books instead of a row of coloured rectangles. Cached because the shelf asks
 * on every render, and the string for a 3-line title is a few KB.
 */
const fallbacks = new Map<string, BookCover>()

export function defaultCover(title: string, author: string): BookCover {
  const key = `${title}\u0000${author}`
  const hit = fallbacks.get(key)
  if (hit) return hit
  const made = generatedCover(title, author)
  if (fallbacks.size > 200) fallbacks.clear()
  fallbacks.set(key, made)
  return made
}

function loadImage(source: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('image load failed'))
    image.src = source
  })
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(new Error('image read failed'))
    reader.readAsDataURL(file)
  })
}

/**
 * Centre-crop `source` to the cover aspect ratio and re-encode it as JPEG.
 *
 * Quality is stepped down until the data URL fits under the payload cap, so a
 * large noisy photo still lands inside `book.json`. SVG sources must not come
 * here — rasterising them would lose the crisp type for no reason.
 */
async function fitCover(source: string, requireFullSize = false): Promise<BookCover> {
  const image = await loadImage(source)
  if (
    requireFullSize &&
    (image.naturalWidth < COVER_WIDTH || image.naturalHeight < COVER_HEIGHT)
  ) {
    throw new CoverUploadError('too-small')
  }
  const canvas = document.createElement('canvas')
  canvas.width = COVER_WIDTH
  canvas.height = COVER_HEIGHT
  const context = canvas.getContext('2d')
  if (!context) throw new Error('canvas is unavailable')

  const scale = Math.max(COVER_WIDTH / image.width, COVER_HEIGHT / image.height)
  const width = image.width * scale
  const height = image.height * scale
  context.drawImage(image, (COVER_WIDTH - width) / 2, (COVER_HEIGHT - height) / 2, width, height)

  for (const quality of [0.82, 0.7, 0.58, 0.45]) {
    const url = canvas.toDataURL('image/jpeg', quality)
    if (url.length <= UPLOAD_MAX_CHARS) return { kind: 'image', url }
  }
  throw new Error('image is too large')
}

/** Centre-crop `file` to the cover aspect ratio and re-encode it as JPEG. */
export async function uploadedCover(file: File): Promise<BookCover> {
  if (file.size > COVER_UPLOAD_MAX_BYTES) throw new CoverUploadError('too-large')
  return fitCover(await readAsDataUrl(file), true)
}

/**
 * Turn the image model's answer into a cover.
 *
 * The vendor draws the artwork; the title and author are typeset here. Image
 * models routinely get Chinese glyphs wrong, and the book's own name is the one
 * thing every reader reads — so the prompt asks for art with a quiet lower third,
 * and this function puts the type back on top.
 *
 * @param source - the vendor's image as a data URL.
 * @param title - rendered as up to three lines at the foot of the cover.
 * @param author - a small line under the title; empty is fine.
 */
export async function aiCover(source: string, title: string, author: string): Promise<BookCover> {
  const image = await loadImage(source)
  const canvas = document.createElement('canvas')
  canvas.width = COVER_WIDTH
  canvas.height = COVER_HEIGHT
  const context = canvas.getContext('2d')
  if (!context) throw new Error('canvas is unavailable')

  const scale = Math.max(COVER_WIDTH / image.width, COVER_HEIGHT / image.height)
  const width = image.width * scale
  const height = image.height * scale
  context.drawImage(image, (COVER_WIDTH - width) / 2, (COVER_HEIGHT - height) / 2, width, height)

  // A scrim, not a panel: the art stays visible while the foot stays readable.
  const scrim = context.createLinearGradient(0, COVER_HEIGHT * 0.34, 0, COVER_HEIGHT)
  scrim.addColorStop(0, 'rgba(12, 10, 9, 0)')
  scrim.addColorStop(0.55, 'rgba(12, 10, 9, 0.46)')
  scrim.addColorStop(1, 'rgba(12, 10, 9, 0.86)')
  context.fillStyle = scrim
  context.fillRect(0, 0, COVER_WIDTH, COVER_HEIGHT)

  const lines = wrapTitle(title)
  const lineHeight = 56
  const titleTop = COVER_HEIGHT - 128 - (lines.length - 1) * lineHeight
  context.textBaseline = 'alphabetic'
  context.fillStyle = '#f5efe3'
  context.font = '48px "Songti SC", "STSong", "Noto Serif SC", serif'
  context.shadowColor = 'rgba(0, 0, 0, 0.45)'
  context.shadowBlur = 8
  lines.forEach((line, index) => {
    // Canvas has no tracking; the drawn covers use a wide one, so space it by hand.
    let x = 54
    for (const char of line) {
      context.fillText(char, x, titleTop + index * lineHeight)
      x += context.measureText(char).width + 8
    }
  })
  context.shadowBlur = 0

  // The same short rule the generated covers put above the title block.
  context.fillStyle = 'rgba(245, 239, 227, 0.5)'
  context.fillRect(54, titleTop - 34, 64, 1)

  if (author.trim().length > 0) {
    context.fillStyle = 'rgba(245, 239, 227, 0.72)'
    context.font = '16px "Songti SC", "STSong", "Noto Serif SC", serif'
    let x = 56
    for (const char of author.trim()) {
      context.fillText(char, x, COVER_HEIGHT - 50)
      x += context.measureText(char).width + 3
    }
  }

  // Cinnabar seal, like the covers composed here.
  context.fillStyle = '#a8452f'
  context.fillRect(COVER_WIDTH - 82, COVER_HEIGHT - 86, 34, 34)
  context.fillStyle = '#fff'
  context.font = '17px "Songti SC", "STSong", serif'
  context.textAlign = 'center'
  context.fillText(title.trim().slice(0, 1) || '墨', COVER_WIDTH - 65, COVER_HEIGHT - 62)
  context.textAlign = 'left'

  for (const quality of [0.82, 0.72, 0.6, 0.48]) {
    const url = canvas.toDataURL('image/jpeg', quality)
    if (url.length <= UPLOAD_MAX_CHARS) return { kind: 'image', url }
  }
  throw new Error('image is too large')
}

/**
 * Turn what the agent left in `.motai/covers/` into a cover we can store.
 *
 * An SVG is kept as-is (a few KB, scales, and keeps its type crisp); anything
 * else is loaded back through the canvas so we know it is under the cap before
 * it is written into `book.json`.
 */
export async function coverFromDraft(draft: CoverDraft): Promise<BookCover> {
  if (!draft.exists || !draft.url) throw new Error('no cover draft')
  return draft.kind === 'svg' ? { kind: 'svg', url: draft.url } : fitCover(draft.url)
}
