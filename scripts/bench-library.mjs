/**
 * How the shelf behaves on a library that has grown up.
 *
 * `state()` is one request, and the panel hits it every time it goes back to the
 * shelf: it scans every chapter of every book to produce the list, the "recent"
 * strip and the seven-day chart. This script writes a realistic library straight to
 * disk (no service calls, so the setup itself is not measured), then times the reads
 * and the one write that happens constantly while typing.
 *
 * Usage: node scripts/bench-library.mjs [books] [chaptersPerBook]
 * Result is printed as median of a few runs, in ms.
 */
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'esbuild'

const here = dirname(fileURLToPath(import.meta.url))
const repoRoot = join(here, '..')
const outdir = join(repoRoot, '.tmp', 'bench')
const books = Number(process.argv[2] ?? 10)
const perBook = Number(process.argv[3] ?? 100)

await build({
  entryPoints: {
    service: join(repoRoot, 'src/core/service.ts'),
    repo: join(repoRoot, 'src/host/repo.ts'),
  },
  outdir,
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: ['node20'],
  logLevel: 'silent',
})
const stamp = `?t=${Date.now()}`
const { MotaiService } = await import(pathToFileURL(join(outdir, 'service.js')).href + stamp)
const { nodeBookRepo } = await import(pathToFileURL(join(outdir, 'repo.js')).href + stamp)

const library = await mkdtemp(join(tmpdir(), 'motai-bench-'))
let state = { lastBookId: null, sessions: {} }
const service = new MotaiService(
  nodeBookRepo,
  {
    async read() {
      return { ...state, sessions: { ...state.sessions } }
    },
    async write(next) {
      state = { ...next, sessions: { ...next.sessions } }
    },
  },
  library,
)

// One paragraph of real-looking prose, repeated to ~1200 characters a chapter.
const paragraph = '灰雨下了七天，江烬指甲缝里的黑泥洗不干净了。七区的雨不是水，墙缝里渗下的灯灰掺着油渣，落在脸上，一抹一道薄锈。'
const chapterBody = `# 第 1 章\n\n${paragraph.repeat(12)}\n`

const started = Date.now()
for (let b = 1; b <= books; b += 1) {
  const id = `b_bench${String(b).padStart(3, '0')}`
  const dir = join(library, id)
  await mkdir(join(dir, 'chapters', 'vol-01'), { recursive: true })
  await mkdir(join(dir, 'setting', 'lore'), { recursive: true })
  await mkdir(join(dir, '.motai'), { recursive: true })
  const now = new Date().toISOString()
  await writeFile(
    join(dir, 'book.json'),
    JSON.stringify(
      {
        schemaVersion: 1,
        id,
        title: `第 ${b} 本测试书`,
        author: '压测',
        summary: '',
        tags: ['压测'],
        coverColor: '#2b3350',
        order: b,
        createdAt: now,
        updatedAt: now,
      },
      null,
      2,
    ),
  )
  for (let c = 1; c <= perBook; c += 1) {
    const name = `ch-${String(c).padStart(4, '0')}-第${c}章.md`
    const absolute = join(dir, 'chapters', 'vol-01', name)
    await writeFile(absolute, chapterBody)
  }
}
const setupMs = Date.now() - started

/** Median of a few runs, in ms. */
async function time(label, runs, run) {
  const samples = []
  for (let index = 0; index < runs; index += 1) {
    const start = process.hrtime.bigint()
    await run()
    samples.push(Number(process.hrtime.bigint() - start) / 1e6)
  }
  samples.sort((a, b) => a - b)
  const median = samples[Math.floor(samples.length / 2)]
  console.log(`${label.padEnd(34)} ${median.toFixed(0).padStart(6)} ms   ${samples.map((s) => s.toFixed(0)).join(' / ')}`)
  return median
}

const total = books * perBook
console.log(`library: ${books} books × ${perBook} chapters = ${total} chapters (written in ${setupMs} ms)\n`)

await time('state() — cold (builds stats)', 1, () => service.state())
const warmState = await time('state() — warm', 3, () => service.state())
const firstBook = (await service.listBooks())[0]
await time('readTree(one book)', 3, () => service.readTree(firstBook.id))
const tree = await service.readTree(firstBook.id)
const chapter = tree.volumes[0].chapters[0]
// Each save needs the current etag: a second write with a stale one is a 409 by
// design, which would measure the conflict path instead of the save path.
let saved = await service.readChapter(firstBook.id, chapter.id)
await time('saveChapter (1200 chars)', 3, async () => {
  saved = await service.saveChapter({
    bookId: firstBook.id,
    chapterId: chapter.id,
    content: `${saved.content}\n新增一段。\n`,
    etag: saved.etag,
  })
})

const stats = JSON.parse(await readFile(join(library, firstBook.id, '.motai', 'stats.json'), 'utf8'))
console.log(`\nstats.json entries in one book: ${Object.keys(stats.chapters ?? stats).length}`)
console.log(`warm state() per chapter: ${(warmState / total).toFixed(2)} ms`)

await rm(library, { recursive: true, force: true })
