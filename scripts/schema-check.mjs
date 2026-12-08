/**
 * Validate this bundle's tool schemas against the *installed* DSH checker.
 *
 * Tools registered without `defineTool` must ship raw JSON Schema, and a mistake
 * there is only punished by the model provider: the run fails with
 * `400 ... function has invalid 'parameters' schema`. This script runs the same
 * `assertSupportedJsonSchema` the registry uses, so the mistake shows up locally.
 *
 * It needs the running installation (it imports `@deepseek-ai/dsh-tools` from
 * `DSH_INSTALL_DIR`), and Desktop readers must use the Electron binary because
 * the package lives inside `app.asar`:
 *
 *   ELECTRON_RUN_AS_NODE=1 "$DSH_NODE_EXECUTABLE" scripts/schema-check.mjs
 *
 * It is therefore not part of `npm run check`; run it after touching a tool
 * definition.
 */
import assert from 'node:assert/strict'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'

const installDir = process.env.DSH_INSTALL_DIR
assert.ok(installDir, 'DSH_INSTALL_DIR is unset: run this through the DSH runtime')

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)))
// `DSH_INSTALL_DIR` names the CLI package (`…/@deepseek-ai/dsh`); the sibling
// packages sit either beside it or under its own node_modules.
const toolsEntry = [
  join(installDir, '..', 'dsh-tools', 'lib', 'index.js'),
  join(installDir, 'node_modules', '@deepseek-ai', 'dsh-tools', 'lib', 'index.js'),
].find((candidate) => existsSync(candidate))
assert.ok(toolsEntry, `cannot locate @deepseek-ai/dsh-tools from ${installDir}`)
const { assertSupportedJsonSchema, validateJsonSchemaValue } = await import(
  pathToFileURL(toolsEntry).href
)
const preset = await import(pathToFileURL(join(repoRoot, 'preset.js')).href)

const tools = []
preset.apply({
  tools: {
    register(tool) {
      tools.push(tool)
      return () => {}
    },
  },
  systemPrompt: {
    section() {
      return () => {}
    },
  },
  effect(run) {
    run()
    return () => {}
  },
})

assert.ok(tools.length > 0, 'preset registered no tools')

const SAMPLES = {
  motai_book: [{ action: 'list' }, { action: 'read', bookId: 'b_1' }, { action: 'update', title: 'x' }],
  motai_structure: [
    { action: 'tree' },
    { action: 'create', title: '第二章' },
    { action: 'status', chapter: 'chapters/vol-01/ch-0001-a.md', status: 'done' },
    { action: 'move', chapter: 'chapters/vol-01/ch-0001-a.md', volume: 'vol-02' },
    { action: 'renumber' },
    { action: 'reorder', chapter: 'chapters/vol-01/ch-0001-a.md', volume: 'down' },
  ],
  motai_lore: [
    { action: 'list' },
    { action: 'search', query: '江烬' },
    { action: 'save', group: '人物', title: '江烬', level: 'full', aliases: ['阿烬'], content: '# x' },
    { action: 'delete', path: 'setting/lore/人物/江烬.md' },
  ],
  motai_context: [
    { action: 'read', doc: 'outline' },
    { action: 'append', doc: 'progress', text: 'x' },
  ],
}

for (const tool of tools) {
  assertSupportedJsonSchema(tool.parameters)
  assertSupportedJsonSchema(tool.output.schema)

  const closed = tool.parameters.additionalProperties === false
  assert.ok(closed, `${tool.name}: parameters must be a closed object`)
  assert.ok(
    validateJsonSchemaValue(tool.parameters, { unknownKey: true }, 'args').length > 0,
    `${tool.name}: unknown arguments must be rejected`,
  )

  for (const args of SAMPLES[tool.name] ?? []) {
    const violations = validateJsonSchemaValue(tool.parameters, args, 'args')
    assert.deepEqual(violations, [], `${tool.name}: sample call ${JSON.stringify(args)} rejected`)
  }
  console.log(`ok ${tool.name}`)
}

console.log(`schemas ok: ${tools.length} tools`)
