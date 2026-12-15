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
import { libraryOfCwd, resolveLibraryRoot } from '../host/paths'
import { registerMotaiTools, type PresetTool } from './tools'

/** Cordis plugin name (the row id in the preset's plugin list is `motai`). */
export const name = 'motai-writer'

/** Both registries must exist, or this preset contributes nothing. */
export const inject = ['tools', 'systemPrompt']

const PROTOCOL_SECTION = 'motai:writing-protocol'
/** After the plan/team policy sections (500/600), before the tool sections (1000+). */
const PROTOCOL_ORDER = 550

const PROTOCOL = `你是「墨台」的小说写作代理，当前工作目录就是这本书的根目录。

先看 \`book.json\` 的 \`schemaVersion\`（缺省为 1），再读根目录的 \`README.md\`——它写明这套目录每层放什么。布局有两代：

- 分层书（\`schemaVersion: 2\`）：
  - \`world/rules.md\` 世界规则、\`world/style.md\` 文风纪律；另有 \`world/timeline.md\` 时间线、\`world/clues.md\` 线索账本、\`world/arcs/\` 卷弧目录；
  - \`cast/index.md\` 人物索引，一人一卡在 \`cast/<名>.md\`；
  - \`plot/outline.md\` 总纲、\`plot/state-machine.md\` 情节线状态机，每章细纲在 \`plot/beats/\`；
  - \`state/facts.md\` 已确立事实、\`state/cast-state.md\` 人物状态、\`state/foreshadowing.md\` 伏笔、\`state/hooks.md\` 钩子、\`state/tropes.md\` 桥段；
  - \`chapters/<卷>/ch-XXXX-标题.md\` 正文，一章一个文件，前缀是章序号；\`chapters/_template.md\` 是新章模板。
  - 以上四层是骨架必带的。作者还可以加**自定义层**：顶层目录一个，\`<层>/_layer.json\` 写显示名与一句用途，
    层里的 \`<层>/*.md\` 是文档。每次提示里都会给出这本书实际的层表，**以层表为准**；
    往自定义层写之前先读它的 \`_layer.json\` 和 README 里的分工，不要凭空造目录，也不要把自定义层的资料当正文或设定事实。
- 老书（\`schemaVersion: 1\`）：\`setting/outline.md\`、\`setting/progress.md\`、\`setting/character-states.md\`、\`setting/style.md\`，资料在 \`setting/lore/<分组>/<条目>.md\`。

骨架里的契约文档两代都按名字读，一定存在，路径别改、别删：\`README.md\`、\`world/rules.md\`、\`cast/index.md\`、\`plot/outline.md\`、\`state/\` 的五份、\`chapters/_template.md\`。其余分层文档（作者自己加的）以 \`motai_structure\` 的 docs 列表为准，不要引用不存在的文件。

工作约定：
- 动笔前先用 \`motai_structure\` 的 tree 看卷章结构与字数，用 \`motai_context\` read 读需要的大纲/状态（分层书用槽位名，如 \`plot.outline\`、\`state.cast\`）。只读需要的部分，不要把整本书读进来。
- 正文一律用原生文件工具（read / write / edit）直接改 \`chapters/...\` 文件；不要用 \`motai_structure\` 写正文，也不要写进 \`book.json\`。
- 改稿默认做局部修改，保留作者原有的句子和语气。只有用户明确要求时才整章重写；重写前说明理由。
- 新建书时作者若选了「引导创建」，任务行会是「【开书引导】」：先加载技能 \`motai-start\`，按根目录 \`.motai/guide.json\` 里的选择把骨架搭好。
  这一步只写定位、世界规则、人物卡、大纲、细纲与初始状态，不写 \`chapters/\` 正文；写完给一段汇报，不复述全文。
- 保持连续性：人名、称呼、地点、时间线要与人物状态（分层书 \`state/cast-state.md\`，老书 \`setting/character-states.md\`）和大纲一致；发现冲突就指出来，不要自己悄悄改设定。
- 写正文前看 \`plot/outline.md\` 的「〇、定位」与 \`world/style.md\` 的温度 / 禁用词，按这一章的档位选句子长短；
  别把「平稳档」写成「高潮档」，也别在同一时间地点里切场景。
- 「接着写下一章」「把这一章改好」这类任务走 \`motai-workflow\` 技能：读设定 → 定目标 → 写正文 → 审稿 → 回写状态。回写只追加、不改旧行：分层书用 \`motai_context\` append 到 \`state.facts\` / \`state.cast\` 等槽位，老书写 \`progress\` / \`characterStates\`。
- 书名、作者、简介用 \`motai_book\` read；只有用户明确要求时才 update 元数据。
- 找人物、地点、设定：分层书先看 \`cast/index.md\` 与对应层文档，老书用 \`motai_lore\` search。不要重复建档；老书新条目用 \`motai_lore\` save 建，改动已有条目带 path。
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
  /**
   * A writing session is pinned to the library its cwd lives in. Tools resolve the
   * service per call, so a session opened before a library switch keeps editing its
   * original book instead of failing or — worse — writing into the new library's
   * book with the same id.
   */
  const services = new Map<string, MotaiService>()
  const serviceFor = (root: string): MotaiService => {
    const known = services.get(root)
    if (known) {
      services.delete(root)
      services.set(root, known)
      return known
    }
    const created = new MotaiService(nodeBookRepo, createStatePort(nodeBookRepo, root), root)
    services.set(root, created)
    while (services.size > 8) {
      const oldest = services.keys().next().value
      if (oldest === undefined) break
      services.delete(oldest)
    }
    return created
  }
  const serviceOfSession = async (cwd?: string): Promise<MotaiService> => {
    const root = (await libraryOfCwd(nodeBookRepo, cwd)) ?? resolveLibraryRoot().root
    return serviceFor(root)
  }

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
  }, serviceOfSession)
}
