/**
 * 短哈希：`sha1` 前 12 位。
 *
 * 只用来"认出同一份文本"，不是签名、不是安全边界，所以取前 12 位足够。
 * 单独成文件是为了让 `production.ts` 与 `source.ts` 都能引它而不互相引。
 */
import { createHash } from 'node:crypto'

export function sha8(text: string): string {
  return createHash('sha1').update(text).digest('hex').slice(0, 12)
}
