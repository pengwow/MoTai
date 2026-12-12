/**
 * 插件版本：读的是**这份代码旁边的 package.json**，不是写死的字面量。
 *
 * 发版由 workflow 跑 `npm version <patch|minor|major>`：版本号只在 `package.json`
 * 里递增，然后才 `npm publish` 并推 tag。代码里再存一份常量，就一定会和装着的
 * 那份对不上（界面写 `v0.2.0`，包里已经是 `0.2.1`）。所以这里不写字面量，加载时读一次：
 *
 * - 宿主产物是 ESM（`scripts/build.mjs` 的 `format: 'esm'`），`import.meta.url`
 *   指向装好的 `index.js`，同目录的 `package.json` 随 npm tarball 一起发布；
 * - 读不到（bundle 被拷到别处、裸测试环境）就返回空串，由界面决定不显示版本，
 *   而不是显示一个猜的版本。
 */
import { readFileSync } from 'node:fs'

/** `undefined` = 还没读过；`null` = 读过了但拿不到。 */
let cached: string | null | undefined

/** 正在运行的这份代码的版本；读不到时是空串。 */
export function installedVersion(): string {
  if (cached !== undefined) return cached ?? ''
  cached = null
  try {
    const body = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
      version?: unknown
    }
    if (typeof body.version === 'string' && /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(body.version)) {
      cached = body.version
    }
  } catch {
    /* 没有 package.json（或不是合法 JSON）：留给调用方按“未知”处理 */
  }
  return cached ?? ''
}
