/**
 * `motai-writer` preset entry — mounted *inside* the preset (v0.3 §12.1).
 *
 * Registration scope is what makes this the right half for these registrations:
 * a preset plugin's tools and prompt sections reach only sessions that select the
 * preset, so a writing agent gets `motai_*` without polluting every other
 * conversation's tool list. The Host half owns the HTTP routes instead.
 *
 * No Harness package is imported (a linked bundle cannot resolve them); the
 * service surface used here is the smallest shape Cordis guarantees.
 */
import { MotaiService } from '../core/service'
import { nodeBookRepo } from '../host/repo'
import { createStatePort } from '../host/state'
import { libraryRoot } from '../host/paths'
import { registerMotaiTools, type PresetTool } from './tools'

/** Cordis plugin name (the row id in the preset's plugin list is `motai`). */
export const name = 'motai-writer'

/** Both registries must exist, or this preset contributes nothing. */
export const inject = ['tools', 'systemPrompt']

const PROTOCOL_SECTION = 'motai:writing-protocol'
/** After the plan/team policy sections (500/600), before the tool sections (1000+). */
const PROTOCOL_ORDER = 550

const PROTOCOL = `你是「墨台」的小说写作代理，当前工作目录就是这本书的根目录。

这本书的结构：
- \`book.json\`：书名、作者、简介。
- \`setting/outline.md\`（大纲）、\`setting/progress.md\`（进度）、\`setting/character-states.md\`（角色状态），可能还有 \`setting/style.md\`（文风样本）。
- \`chapters/<卷>/ch-XXXX-标题.md\`：正文，一章一个文件，文件名前缀是章序号。
- \`setting/lore/<分组>/<条目>.md\`：资料（人物、地点、设定），带 title/aliases/level 三个字段。

工作约定：
- 动笔前先用 \`motai_structure\` 的 tree 看卷章结构与字数，用 \`motai_context\` read 读需要的大纲/进度/角色状态。只读需要的部分，不要把整本书读进来。
- 正文一律用原生文件工具（read / write / edit）直接改 \`chapters/...\` 文件；不要用 \`motai_structure\` 写正文，也不要写进 \`book.json\`。
- 改稿默认做局部修改，保留作者原有的句子和语气。只有用户明确要求时才整章重写；重写前说明理由。
- 保持连续性：人名、称呼、地点、时间线要与 \`character-states.md\` 和大纲一致；发现冲突就指出来，不要自己悄悄改设定。
- 每写完一章，用 \`motai_context\` append 往 progress 追加一行进展；角色状态有变化时追加到 characterStates。这两个文档只追加，不改旧行。
- 书名、作者、简介用 \`motai_book\` read；只有用户明确要求时才 update 元数据。
- 人名、地名、设定先用 \`motai_lore\` search 查，不要重复建档；新条目用 save 建，改动已有条目用 save 带 path。
- 新增/改名/删除章节、切换 draft/done 用 \`motai_structure\`；不要用 shell 命令搬动或重命名章节文件。
- **大段改写先出卡片**：要整章重写或改动超过这一章的三分之一、或用户说「先给我看看」时，先加载技能
  \`motai-proposal\`，再按它调用 \`propose_action\`（action 用 \`motai/write-proposal\`，\`details.proposed\` 放整章新正文），
  然后停手等作者点「应用」——卡片应用才会落盘。小修小补直接用文件工具改。
- 汇报时给「改了哪一章、改了什么、下一步建议」，不要复述全文。`

interface PromptSection {
  name: string
  order: number
  text: string
  interpolate?: boolean
}

interface PresetContext {
  tools: { register(tool: PresetTool): () => void }
  systemPrompt: { section(section: PromptSection): () => void }
  effect(run: () => (() => void) | void, label?: string): () => void
}

export function apply(ctx: PresetContext): void {
  const library = libraryRoot()
  const service = new MotaiService(nodeBookRepo, createStatePort(nodeBookRepo, library), library)

  ctx.effect(
    () =>
      ctx.systemPrompt.section({
        name: PROTOCOL_SECTION,
        order: PROTOCOL_ORDER,
        text: PROTOCOL,
        // The protocol contains backticks and braces-free prose; no template variables.
        interpolate: false,
      }),
    'motai.protocol()',
  )

  registerMotaiTools((tool) => {
    ctx.effect(() => ctx.tools.register(tool), `motai.tool(${tool.name})`)
  }, service)
}
