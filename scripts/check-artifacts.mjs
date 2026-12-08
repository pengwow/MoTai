/**
 * Fails when the committed build artifacts are not the build of the current source.
 *
 * The bundle ships its runtime half as committed files (`index.js`, `preset.js`,
 * `client.js`): a git install copies the repository and runs no build script, so a
 * commit whose source moved but whose artifacts did not would hand every installer
 * the previous build. This check rebuilds the current `src/` in a scratch directory
 * (nothing in the worktree is rewritten) and compares the three outputs byte for
 * byte, so `npm run check` catches the stale-artifact commit instead of a user.
 */
import { cp, mkdtemp, readFile, rm, symlink } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/** Artifacts produced by `scripts/build.mjs`, in build order. */
const ARTIFACTS = ['index.js', 'preset.js', 'client.js']

/** Inputs the build reads from the repository root. */
const INPUTS = ['src', 'package.json', 'tsconfig.json', 'scripts/build.mjs']

const root = process.cwd()
const scratch = await mkdtemp(join(tmpdir(), 'motai-artifacts-'))

const hash = (buffer) => createHash('sha256').update(buffer).digest('hex')

try {
  for (const input of INPUTS) {
    const from = join(root, input)
    if (!existsSync(from)) throw new Error(`build input missing: ${input}`)
    await cp(from, join(scratch, input), { recursive: true })
  }

  // esbuild is a devDependency: the scratch build shares this checkout's install.
  if (existsSync(join(scratch, 'node_modules'))) {
    await rm(join(scratch, 'node_modules'), { recursive: true, force: true })
  }
  await symlink(join(root, 'node_modules'), join(scratch, 'node_modules'), 'dir')

  const exitCode = await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [join(scratch, 'scripts', 'build.mjs')], {
      cwd: scratch,
      stdio: ['ignore', 'ignore', 'pipe'],
    })
    let stderr = ''
    child.stderr.on('data', (chunk) => {
      stderr += chunk
    })
    child.on('error', reject)
    child.on('exit', (code) => {
      if (code !== 0) reject(new Error(`scratch build failed (exit ${code})\n${stderr}`))
      else resolve(0)
    })
  })
  void exitCode

  const stale = []
  for (const artifact of ARTIFACTS) {
    const built = await readFile(join(scratch, artifact))
    const shipped = await readFile(join(root, artifact))
    if (hash(built) !== hash(shipped)) {
      stale.push({ artifact, built: hash(built).slice(0, 12), shipped: hash(shipped).slice(0, 12) })
    }
  }

  if (stale.length > 0) {
    console.error('产物不是当前源码的构建结果——先 `npm run build`，再和源码一起提交：')
    for (const { artifact, built, shipped } of stale) {
      console.error(`  ${artifact.padEnd(11)} 磁盘上是 ${shipped}，源码构建出来是 ${built}`)
    }
    console.error('git 安装拉的是仓库里的产物、不跑构建；不补这一步，别人装到的就是上一版。')
    process.exit(1)
  }

  console.log(`artifact ok: ${ARTIFACTS.join(' / ')} 与当前 src/ 的构建结果一致`)
} finally {
  await rm(scratch, { recursive: true, force: true })
}
