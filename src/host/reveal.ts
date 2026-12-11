/**
 * 「在 Finder 中显示」——由宿主去开系统文件管理器。
 *
 * 面板是网页，不能直接开 Finder / 资源管理器，所以这件事落在 Host：按平台挑动词，
 * 把文件选中。macOS 用 `open -R`；Windows 是 `explorer /select,`；其它平台没有
 * 「选中某个文件」这种通用说法，就打开它所在的目录（xdg-open）。
 *
 * 打开文件管理器失败不弹错：作者点这一下是想省事，再弹一个对话框只会更烦。
 */
import { execFile } from 'node:child_process'
import { dirname } from 'node:path'

export interface RevealPlan {
  command: string
  args: string[]
}

/** What this platform would run, without running it (tests and the dry run use this). */
export function revealPlan(target: string, platform: NodeJS.Platform = process.platform): RevealPlan {
  if (platform === 'darwin') return { command: 'open', args: ['-R', target] }
  if (platform === 'win32') return { command: 'explorer', args: [`/select,${target}`] }
  return { command: 'xdg-open', args: [dirname(target)] }
}

/** Run the platform's reveal verb. Detached on purpose: the panel does not wait. */
export function revealInFileManager(target: string): RevealPlan {
  const plan = revealPlan(target)
  execFile(plan.command, plan.args, () => {
    // Nothing actionable here: a machine without a file manager simply does nothing.
  })
  return plan
}
