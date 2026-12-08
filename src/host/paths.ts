/**
 * Where the library lives on this machine.
 *
 * Both halves of the bundle (the `/api/motai/*` Host entry and the `motai-writer`
 * preset entry) open the same directory, so the default lives in exactly one
 * place. `MOTAI_LIBRARY` exists because the installed bundle has no `Config`
 * export (see the v0.3 spec §8.2).
 */
import { homedir } from 'node:os'
import { join } from 'node:path'

export function libraryRoot(): string {
  return process.env.MOTAI_LIBRARY?.trim() || join(homedir(), 'Documents', 'MoTai')
}
