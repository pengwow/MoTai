import { build } from 'esbuild'
import { mkdtemp, mkdir, writeFile, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const out = await mkdtemp(join(tmpdir(), 'epub-probe-'))
await build({
  entryPoints: { service: 'src/core/service.ts', repo: 'src/host/repo.ts', epub: 'src/core/epub.ts' },
  outdir: out, bundle: true, format: 'esm', platform: 'node', target: ['node20'], logLevel: 'silent',
})
const { MotaiService } = await import(pathToFileURL(join(out, 'service.js')).href)
const { nodeBookRepo } = await import(pathToFileURL(join(out, 'repo.js')).href)
const root = join(out, 'lib')
const service = new MotaiService(nodeBookRepo, { async read() { return { lastBookId: null } }, async write() {} }, root)
const created = await service.createBook({ title: '长夜将尽', author: '墨客', locale: 'zh' })
const ch = created.tree.volumes[0].chapters[0].id
await service.saveChapter({ bookId: created.book.id, chapterId: ch, content: '他走进雨里。\n\n街灯很长，影子更长。\n\n**她说**：“你来了。”', force: true })
await service.createChapter({ bookId: created.book.id, title: '第二章 断桥' })
const tree = await service.readTree(created.book.id)
const second = tree.volumes[0].chapters[1].id
await service.saveChapter({ bookId: created.book.id, chapterId: second, content: '桥断了。\n\n# 不是标题的小节\n\n- 一\n- 二', force: true })
const exported = await service.exportBook({ bookId: created.book.id, scope: 'book', format: 'epub' })
const path = '/tmp/motai-probe.epub'
await writeFile(path, Buffer.from(exported.content, 'base64'))
console.log('wrote', path, 'chapters', exported.chapters, 'words', exported.words)
