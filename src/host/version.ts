/**
 * 插件版本：读的是**这份代码旁边的 package.json**，不是写死的字面量。
 *
 * 发版由 workflow 跑 `npm version <patch|minor|major>`：版本号只在 `package.json`
 * 里递增，然后才 `npm publish` 并推 tag。代码里再存一份常量，就一定会和装着的
 * 那份对不上（界面写 `v0.2.0`，包里已经是 `0.2.1`）。
 *
 * 每次问都重新读，**不在模块里缓存**：升级插件时 DSH 只替换 profile 里的文件，
 * 已经加载的宿主模块仍留在进程里（ESM 缓存不会因为文件换了就重新求值）。
 * 缓存一次的话，界面会一直报升级前的版本，直到整个应用重启——用户装完新版
 * 第一眼看到的还是旧号，这比多读一次文件的代价糟得多。
 *
 * 读不到（bundle 被拷到别处、裸测试环境）就返回空串，由界面决定不显示版本，
 * 而不是显示一个猜的版本。
 */
import { readFileSync } from 'node:fs'

const PATTERN = /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/

/** 正在运行的这份代码的版本；读不到时是空串。 */
export function installedVersion(): string {
  try {
    const body = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
      version?: unknown
    }
    if (typeof body.version === 'string' && PATTERN.test(body.version)) return body.version
  } catch {
    /* 没有 package.json（或不是合法 JSON）：按“未知”处理 */
  }
  return ''
}
