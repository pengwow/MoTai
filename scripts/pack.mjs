#!/usr/bin/env node
/**
 * 打一个可分发的 dsh-motai 压缩包。
 *
 * 分发包只保留运行时要用的东西：正文代码 + 文档正文 + 文档真正引用的图。
 * `docs/` 下不在 `docs/assets` 的图片、所有子目录（specs / plans / styles-demo /
 * superpowers）都会从**打包副本**里删掉；删完之后，`docs/assets` 里那些已经没人引用的图
 * 也会一并删掉。所有这些只发生在打包副本里，git 仓库本身不动。
 *
 * 用法：
 *   node scripts/pack.mjs             # 两次确认后打包到 dist/
 *   node scripts/pack.mjs --dry-run   # 只打印会删什么、包有多大，不动手
 *
 * 打包源是 `git archive HEAD`：只打包已提交的内容，工作区的未提交改动不会进包。
 */
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtemp, readdir, readFile, rm, stat, mkdir } from 'node:fs/promises'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { createInterface } from 'node:readline/promises'

const ROOT = process.cwd()
const DRY_RUN = process.argv.includes('--dry-run')
const IMAGE = /\.(png|jpe?g|gif|webp|svg|avif|bmp|tiff?)$/i
/** `docs` 下唯一保留的图片目录。 */
const KEEP_DIR = 'docs/assets'

const sh = (command, args, options = {}) =>
  execFileSync(command, args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...options })

const fail = (message) => {
  console.error(`\n✗ ${message}`)
  process.exit(1)
}

const human = (bytes) => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${(bytes / 1024).toFixed(1)} KB`)

/** 收集目录下所有 markdown 里仍在引用的图片（绝对路径），用于保留判断。 */
const IMAGE_REF = [
  /!\[[^\]]*\]\(\s*<?([^)>\s]+)>?(?:\s+"[^"]*")?\s*\)/g,
  /(?<!!)\[[^\]]*\]\(\s*<?([^)>\s]+)>?(?:\s+"[^"]*")?\s*\)/g,
  /<img[^>]+src=["']([^"']+)["']/g,
]
async function referencedImages(dir, skip = []) {
  const kept = new Set()
  for (const file of await walk(dir)) {
    if (!file.endsWith('.md')) continue
    if (skip.some((entry) => file === entry || file.startsWith(entry + '/'))) continue
    const text = await readFile(file, 'utf8')
    for (const re of IMAGE_REF) {
      for (const match of text.matchAll(re)) {
        const ref = match[1].trim()
        if (/^(https?:|mailto:|data:|#)/.test(ref)) continue
        if (!IMAGE.test(ref.split('#')[0])) continue
        kept.add(join(dirname(file), decodeURIComponent(ref.split('#')[0])))
      }
    }
  }
  return kept
}

/** 递归列出目录下的文件，跳过 node_modules / .git。 */
async function walk(dir) {
  const out = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.git') continue
    const full = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...(await walk(full)))
    else if (entry.isFile()) out.push(full)
  }
  return out
}

/* ------------------------------- 预检 ---------------------------------- */

try {
  sh('git', ['rev-parse', '--show-toplevel'])
} catch {
  fail('当前目录不是 git 仓库')
}

const pkg = JSON.parse(await readFile(join(ROOT, 'package.json'), 'utf8'))
const head = sh('git', ['rev-parse', '--short', 'HEAD']).trim()
const branch = sh('git', ['rev-parse', '--abbrev-ref', 'HEAD']).trim()
const dirty = sh('git', ['status', '--porcelain']).trim().length > 0
const docsDir = join(ROOT, 'docs')
if (!fs.existsSync(docsDir)) fail('找不到 docs/ 目录')

/* ------------------------------ 打包副本 -------------------------------- */

const staging = await mkdtemp(join(tmpdir(), 'dsh-motai-pack-'))
const cleanup = async () => rm(staging, { recursive: true, force: true })
process.on('exit', () => {
  try {
    fs.rmSync(staging, { recursive: true, force: true })
  } catch {}
})

try {
  // git archive 只导出已提交内容，避免把工作区里没提交的实验文件打进包。
  sh('bash', ['-c', `git archive HEAD | tar -x -C "${staging}"`])

  const pkgDir = join(staging, 'package')
  if (fs.existsSync(pkgDir)) fail('git archive 解出了 package/ 前缀，脚本需要调整')

  /* ---------------------------- 清理计划 -------------------------------- */

  const docs = join(staging, 'docs')
  const keep = join(staging, KEEP_DIR)

  const images = (await walk(docs)).filter((file) => IMAGE.test(file) && !file.startsWith(keep + '/'))
  const dirs = (await readdir(docs, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory() && entry.name !== 'assets')
    .map((entry) => join(docs, entry.name))

  let freed = 0
  for (const file of images) freed += (await stat(file)).size
  const dirFileCount = []
  for (const dir of dirs) {
    const files = await walk(dir)
    let bytes = 0
    for (const file of files) bytes += (await stat(file)).size
    dirFileCount.push({ dir: relative(staging, dir), files: files.length, bytes })
  }

  const before = (await walk(staging)).length
  const keptAssets = (await walk(keep).catch(() => [])).length

  console.log(`源        : ${branch} @ ${head}${dirty ? '  ⚠️ 工作区有未提交改动，不会进包' : ''}`)
  console.log(`版本      : ${pkg.name} ${pkg.version}`)
  console.log(`打包副本  : ${staging}`)
  console.log('')
  console.log(`docs/assets 保留图片 : ${keptAssets} 张`)
  console.log(`将删除 docs 下其他图片 : ${images.length} 张，${human(freed)}`)
  for (const file of images.slice(0, 12)) console.log(`  - ${relative(staging, file)}`)
  if (images.length > 12) console.log(`  … 另外 ${images.length - 12} 张`)
  console.log(`将删除 docs 下子目录 : ${dirs.length} 个，共 ${dirFileCount.reduce((n, d) => n + d.files, 0)} 个文件，`
    + human(dirFileCount.reduce((n, d) => n + d.bytes, 0)))
  for (const entry of dirFileCount) console.log(`  - ${entry.dir}/  (${entry.files} 个文件)`)
  // 子目录删掉后，assets 里只剩仍被保留下来的文档引用到的图。
  const survivors = await referencedImages(join(staging, 'docs'), dirs)
  const assetFiles = await walk(keep).catch(() => [])
  const unusedAssets = assetFiles.filter((file) => !survivors.has(file))
  let unusedBytes = 0
  for (const file of unusedAssets) unusedBytes += (await stat(file)).size
  console.log(`将删除 docs/assets 里已无引用的图片 : ${unusedAssets.length} 张，${human(unusedBytes)}`)
  for (const file of unusedAssets.slice(0, 12)) console.log(`  - ${relative(staging, file)}`)
  if (unusedAssets.length > 12) console.log(`  … 另外 ${unusedAssets.length - 12} 张`)
  console.log('')
  console.log(`仓库本身不受影响：只清理打包副本，git 里的文档和图都还在。`)

  if (DRY_RUN) {
    await cleanup()
    console.log('\n--dry-run：什么都没删，也没打 zip。')
    process.exit(0)
  }

  /* ---------------------------- 两次确认 -------------------------------- */

  const rl = createInterface({ input: process.stdin, output: process.stdout })
  // 管道输入或 Ctrl-D 会先关掉 readline：按「取消」处理，不要抛 ERR_USE_AFTER_CLOSE。
  let closed = false
  rl.on('close', () => {
    closed = true
  })
  const ask = async (question) => {
    if (closed) return ''
    try {
      return (await rl.question(question)).trim()
    } catch {
      closed = true
      return ''
    }
  }

  const first = (await ask(`\n第 1 次确认：按上面的清单清理打包副本？[y/N] `)).toLowerCase()
  if (first !== 'y' && first !== 'yes') {
    rl.close()
    await cleanup()
    fail('已取消，什么都没动')
  }

  // 先清理，再算最终大小，第 2 次确认看到的是真实数字。
  // 先删文件再删目录：images 里有一部分就住在那几个要删的目录里。
  for (const file of images) await rm(file, { force: true })
  for (const dir of dirs) await rm(dir, { recursive: true, force: true })
  for (const file of unusedAssets) await rm(file, { force: true })

  const files = await walk(staging)
  let bytes = 0
  for (const file of files) bytes += (await stat(file)).size

  console.log(`\n清理完成：${before} → ${files.length} 个文件（${human(bytes)}）`)

  const second = await ask('第 2 次确认：现在就打成 zip？输入 yes 继续： ')
  rl.close()
  if (second !== 'yes') {
    await cleanup()
    fail('已取消，没有生成 zip')
  }

  /* ------------------------------- 打包 --------------------------------- */

  const distDir = join(ROOT, 'dist')
  await mkdir(distDir, { recursive: true })
  const zipPath = join(distDir, `${pkg.name}-${pkg.version}.zip`)
  await rm(zipPath, { force: true })

  sh('zip', ['-r', '-q', '-y', zipPath, '.'], { cwd: staging })

  const archive = await readFile(zipPath)
  const digest = createHash('sha256').update(archive).digest('hex')
  const size = (await stat(zipPath)).size

  console.log('')
  console.log(`✓ ${relative(ROOT, zipPath)}`)
  console.log(`  文件 ${files.length} 个 · 解压后 ${human(bytes)} · zip ${human(size)}`)
  console.log(`  sha256 ${digest}`)
  console.log(`  HEAD   ${head}`)
} finally {
  await cleanup()
}
