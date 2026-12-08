/**
 * UI smoke: drives the REAL panel through the flows that used to be clicked by
 * hand before a release.
 *
 * The transport is the only fake (`../design-shots/api-stub`); every assertion
 * runs against the DOM the components actually committed. Results are written to
 * `<pre id="ui-result">` as base64 JSON so `run.mjs` can read them out of
 * `--dump-dom` without fighting HTML escaping.
 *
 * Each case gets a fresh page (fresh module state, fresh stub counters), so a
 * failure in one flow cannot poison the next.
 */
import { createRoot } from 'react-dom/client'
import { zh } from '../../src/client/i18n'
import { MotaiPanel } from '../../src/client/panel'
import type { ClientContext } from '../../src/client/ctx'
import { calls } from '../design-shots/api-stub'

const CASE = (window as unknown as { __UI_CASE__?: string }).__UI_CASE__ ?? 'shelf'
const params = new URLSearchParams(
  (window as unknown as { __HARNESS_QUERY__?: string }).__HARNESS_QUERY__ ?? '',
)
if (params.get('dark') === '1') document.body.setAttribute('data-ds-dark-theme', '')

interface Result {
  name: string
  ok: boolean
  detail?: string
}

const results: Result[] = []
const sink =
  document.getElementById('ui-result') ?? Object.assign(document.createElement('pre'), { id: 'ui-result' })

/** Base64 keeps the payload free of `<`, `&` and quotes that `--dump-dom` escapes. */
function encode(value: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(value))
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

function report(done: boolean): void {
  sink.textContent = encode({ case: CASE, done, results })
}

class Failure extends Error {
  /** True when the assertion itself was already recorded (so the case does not repeat it). */
  recorded: boolean
  constructor(message: string, recorded = false) {
    super(message)
    this.recorded = recorded
  }
}

function expect(name: string, ok: boolean, detail?: string): void {
  results.push({ name, ok, ...(detail === undefined ? {} : { detail }) })
  report(false)
  if (!ok) throw new Failure(detail === undefined ? name : `${name} — ${detail}`, true)
}

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => window.setTimeout(resolve, ms))

/** Poll the DOM until the condition holds; virtual time makes this cheap. */
async function until(check: () => boolean, what: string, ms = 12000): Promise<void> {
  const deadline = Date.now() + ms
  while (Date.now() < deadline) {
    if (check()) return
    await sleep(40)
  }
  throw new Failure(`等待超时：${what}`)
}

const root = (): HTMLElement | null => document.querySelector('.motai-root')
const text = (): string => root()?.innerText ?? ''

function buttons(): HTMLButtonElement[] {
  return Array.from(document.querySelectorAll('button'))
}

function byText(label: string): HTMLButtonElement | undefined {
  return buttons().find((node) => (node.textContent ?? '').replace(/\s+/g, ' ').includes(label))
}

function byExact(label: string): HTMLButtonElement | undefined {
  return buttons().find((node) => (node.textContent ?? '').replace(/\s+/g, ' ').trim() === label)
}

/** Click a control by its label, waiting until React has enabled it. */
async function press(label: string, exact = false): Promise<void> {
  await until(() => {
    const node = exact ? byExact(label) : byText(label)
    return node !== undefined && !node.disabled
  }, `可点击的「${label}」`)
  ;(exact ? byExact(label) : byText(label))?.click()
}

/** A book card opens the project view, whose editor has to have text in it. */
async function openFirstBook(): Promise<void> {
  await until(() => document.querySelectorAll('.motai-book').length > 0, '书架卡片')
  ;(document.querySelector('.motai-book') as HTMLElement).click()
  await until(() => document.querySelectorAll('.cm-line').length > 3, '编辑器正文')
  expect('点书架卡片进入项目页', text().includes('← 书架'))
}

type Case = () => Promise<void>

const cases: Record<string, Case> = {
  /** The shelf itself: listing, the ⋯ menu, click-away, open and back. */
  shelf: async () => {
    await until(() => document.querySelectorAll('.motai-book').length === 3, '三张书卡')
    expect('书架列出 3 本书', true)
    expect('继续写卡片指向最近一章', text().includes('继续写') && text().includes('第一盏灯'))

    ;(document.querySelector('.motai-more') as HTMLElement).click()
    await until(() => document.querySelector('.motai-menu') !== null, '卡片菜单')
    expect('⋯ 菜单可以打开', true)

    // The bug this guards: a mis-click used to leave the menu stuck open.
    document
      .querySelector('.motai-page')
      ?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    await until(() => document.querySelector('.motai-menu') === null, '菜单被点击关闭')
    expect('点页面空白处收起菜单', true)

    await openFirstBook()
    await press('← 书架', true)
    await until(() => document.querySelectorAll('.motai-book').length === 3, '回到书架')
    expect('从项目页返回书架', true)
  },

  /** A layered (v2) book: the six layers, the docs pane and the state refresh. */
  layers: async () => {
    await openFirstBook()

    // The strip is the closed rail: its labels are the layout's tab set.
    for (const tab of ['设定', '人物', '情节', '细纲', '状态', '版本']) {
      expect(`书是 v2 布局，页签有「${tab}」`, byExact(tab) !== undefined)
    }
    expect('v1 的「资料」页签不出现', byExact('资料') === undefined)

    await press('设定', true)
    await until(() => text().includes('世界观规则'), '设定层的文档列表')
    expect('设定页列出 world/ 的文档', text().includes('线索账本') && text().includes('永安公寓'))
    expect('默认文档标着「默认」', text().includes('默认'))

    // Two levels: the list first, the editor only after picking a document.
    await press('世界观规则')
    await until(() => text().includes('‹ 设定'), '编辑页的返回')
    const editor = (): HTMLTextAreaElement | undefined =>
      Array.from(document.querySelectorAll('textarea')).find((node) =>
        node.value.includes('这一层是真相'),
      )
    await until(() => editor() !== undefined, '选中文档的正文')
    expect('点一行进入编辑页并读出正文', (editor()?.value ?? '').includes('每一盏灯都要有人守'))
    expect('干净的文档不给保存按钮机会', byExact('保存')?.disabled === true)

    await press('‹ 设定')
    await until(() => byExact('＋ 新建') !== undefined, '列表页的新建按钮')
    expect('返回列表后还能看到文档行', text().includes('时间线'))

    // 新建: numbered file, skeleton, editor opens on it.
    await press('＋ 新建')
    await until(() => calls.createBookDoc.length === 1, '新建文档请求')
    expect('新建投递到 world 层', calls.createBookDoc[0]?.layer === 'world')
    await until(() => text().includes('新单元'), '新文档出现在编辑页')
    expect('新建后直接进编辑页', text().includes('‹ 设定'))

    // 删除 with confirmation, then restore from the missing row.
    await press('‹ 设定')
    await until(() => text().includes('线索账本'), '回到列表')
    const rowOf = (title: string): HTMLElement | undefined =>
      Array.from(document.querySelectorAll('.motai-root div')).find(
        (node) => node.textContent?.trim().startsWith(title) && node.querySelector('button'),
      )
    const target = rowOf('世界观规则')
    const dots = target?.querySelectorAll('button')
    ;(dots?.[dots.length - 1] as HTMLElement | undefined)?.click()
    await until(() => text().includes('删除《世界观规则》'), '删除确认')
    expect('删除要先确认', calls.deleteBookDoc.length === 0)
    await press('删除')
    await until(() => calls.deleteBookDoc.length === 1, '删除请求')
    expect('删除按 slot 提交', (calls.deleteBookDoc[0] as Record<string, unknown>).slot === 'world.rules')
    await until(() => text().includes('未创建'), '被删的默认文档行')
    expect('删掉的默认文档留一行「未创建」', text().includes('恢复'))
    await press('恢复')
    await until(() => calls.restoreBookDoc.length === 1, '恢复请求')
    expect('恢复按 slot 提交', (calls.restoreBookDoc[0] as Record<string, unknown>).slot === 'world.rules')

    // 人物 groups cards by tier; 状态 keeps the refresh button.
    await press('人物', true)
    await until(() => text().includes('未分层') || text().includes('S 级'), '人物分组')
    expect('人物页按 tier 分组', text().includes('S 级') && text().includes('A 级'))
    await press('状态', true)
    await until(() => text().includes('让墨台刷新状态'), '状态页的刷新按钮')
    await press('让墨台刷新状态', true)
    await until(() => calls.writeRequest.length === 1, '状态刷新请求')
    expect('刷新状态投递为 state 模式', calls.writeRequest[0]?.mode === 'state')
  },

  /** Agent hand-off: 续写 / 审稿 / 拟细纲 all deliver without leaving the page. */
  write: async () => {
    await openFirstBook()

    await press('续写')
    await until(() => calls.writeRequest.length === 1, '续写请求')
    const first = calls.writeRequest[0] as Record<string, unknown>
    expect('续写投递到本书的会话', first.mode === 'continue' && first.bookId === 'b_0001')
    expect('续写请求带着当前章', String(first.chapterId).includes('ch-0001'))
    expect(
      '续写提示词说明了要做什么',
      String(first.instruction).includes('接着这一章的结尾往下写'),
    )
    await until(() => text().includes('已投递给写作会话 · 续写'), '续写回执行')
    expect('回执写明投递给写作会话', true)
    // The answer comes back in place: no jump to the conversation.
    await until(() => text().includes('节奏可以'), '会话回执正文')
    expect('会话回答以内联回执显示', true)
    expect('投递后仍停留在本章', document.querySelectorAll('.cm-line').length > 3)

    await press('审稿')
    await until(() => text().includes('已投递给写作会话 · 审稿'), '审稿回执行')
    expect('审稿投递', calls.writeRequest[1]?.mode === 'review')
    expect(
      '审稿提示词要求只输出问题清单',
      String(calls.writeRequest[1]?.instruction).includes('只输出问题清单'),
    )

    await press('拟细纲')
    await until(() => text().includes('已投递给写作会话 · 拟细纲'), '细纲回执行')
    expect('拟细纲投递', calls.writeRequest[2]?.mode === 'beats')
    expect('三次投递按顺序到达', calls.writeRequest.length === 3)
  },

  /** Selection rewrite: the review card decides, and 采纳 is what writes. */
  rewrite: async () => {
    await openFirstBook()
    const editor = document.querySelector('.cm-content') as HTMLElement
    editor.focus()
    const key = (name: string, shift = false): void => {
      editor.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: name,
          shiftKey: shift,
          bubbles: true,
          cancelable: true,
        }),
      )
    }
    key('Home')
    key('Home', true)
    for (let index = 0; index < 16; index += 1) key('ArrowRight', true)
    await until(() => {
      const node = byText('改写选区')
      return node !== undefined && !node.disabled
    }, '选中后「改写选区」可用')
    expect('选中正文后「改写选区」可点', true)

    await press('改写选区')
    await until(() => document.querySelector('.motai-review') !== null, '改写建议卡片')
    expect('出现改写建议卡片', text().includes('改写建议'))
    expect('卡片有改写前 / 改写后两栏', text().includes('改写前') && text().includes('改写后'))
    const before = (
      document.querySelector('.motai-review-col.before .motai-review-text')?.textContent ?? ''
    ).trim()
    const after = (
      document.querySelector('.motai-review-col.after .motai-review-text')?.textContent ?? ''
    ).trim()
    expect('卡片给出改写前的原文', before.length > 0, before.slice(0, 24))
    expect('卡片给出改写后的新文', after.includes('雨停了七天'), after.slice(0, 24))
    expect('回答没被当成文件改动直接落盘', !calls.saveChapter.some((call) => call.content.includes('雨停了七天')))

    await press('采纳并保存')
    await until(
      () => calls.saveChapter.some((call) => call.content.includes('雨停了七天')),
      '采纳后写盘',
    )
    const saved = calls.saveChapter.find((call) => call.content.includes('雨停了七天'))
    expect('采纳写入当前章', String(saved?.chapterId).includes('ch-0001'))
    await until(() => text().includes('已采纳'), '采纳提示')
    expect('采纳后提示已保存并打快照', true)
    await until(() => document.querySelector('.motai-review') === null, '改写卡片收起')
    expect('采纳后改写卡片收起', true)
  },

  /** Settings round trip: open from the shelf, save, and come back. */
  settings: async () => {
    await until(() => document.querySelectorAll('.motai-book').length === 3, '书架')
    await press('设置')
    await until(() => text().includes('保存设置'), '设置页')
    expect('从书架进入设置', true)
    expect('设置页有返回书架的入口', byExact('← 书架') !== undefined)

    await press('保存设置')
    await until(() => text().includes('已保存'), '保存反馈')
    expect('保存设置给出反馈', true)

    await press('← 书架', true)
    await until(() => document.querySelectorAll('.motai-book').length === 3, '回到书架')
    expect('设置页返回书架', true)
  },

  /**
   * AI cover is paused behind `AI_COVER_READY = false`: the control has to be
   * visibly disabled *and* say why, instead of silently doing nothing.
   */
  cover: async () => {
    await until(() => document.querySelectorAll('.motai-book').length === 3, '书架')
    ;(document.querySelector('.motai-more') as HTMLElement).click()
    await until(() => document.querySelectorAll('.motai-menu button').length > 0, '卡片菜单')
    const edit = Array.from(document.querySelectorAll('.motai-menu button')).find(
      (node) => (node.textContent ?? '').trim() === '编辑',
    ) as HTMLButtonElement | undefined
    expect('⋯ 菜单里有「编辑」', edit !== undefined)
    edit?.click()

    await until(() => text().includes('AI 封面'), '书表单')
    const ai = byText('让 AI 画封面')
    expect('表单里有 AI 封面按钮', ai !== undefined)
    expect('AI 封面按钮暂时不可点', ai !== undefined && ai.disabled)
    expect('表单说明了暂停的原因', text().includes('AI 封面暂时停用'))
    const note = document.querySelector(
      'input[placeholder="想画成什么样（可选）"]',
    ) as HTMLInputElement | null
    expect('封面说明输入框也停用', note !== null && note.disabled)
  },

  /** First run: an empty library explains itself instead of showing an empty grid. */
  empty: async () => {
    await until(() => document.querySelector('.motai-onboard') !== null, '首次上手卡片')
    expect('空书架显示上手卡片', true)
    expect('上手卡片从「第一步」讲起', text().includes('第一步'))
    expect('空书架没有书卡', document.querySelectorAll('.motai-book').length === 0)
    const creates = buttons().filter((node) => (node.textContent ?? '').includes('新建书'))
    expect('空书架只留一个「新建书」入口', creates.length === 1, `${creates.length} 个`)
  },

  /** Repair strip: debug folders that hold a manuscript are offered back. */
  broken: async () => {
    await until(() => document.querySelectorAll('.motai-broken-row').length === 3, '待修目录')
    expect('列出 3 个打不开的书目录', true)
    expect(
      '每行说明原因',
      text().includes('没有 book.json') && text().includes('目录被改名了'),
    )

    const row = document.querySelectorAll('.motai-broken-row')[0] as HTMLElement
    const repair = Array.from(row.querySelectorAll('button')).find((node) =>
      (node.textContent ?? '').includes('接回书架'),
    ) as HTMLButtonElement | undefined
    expect('打不开的目录给出「接回书架」', repair !== undefined)
    repair?.click()

    await until(() => calls.adopt.length === 1, '接回请求')
    expect('接回的是点中的那个目录', calls.adopt[0] === '旧稿子')
    await until(() => document.querySelectorAll('.motai-broken-row').length === 2, '行数减少')
    expect('接回后该目录不再是待修', true)
  },
}

function translate(key: string): string {
  return zh[key] ?? key
}

const ctx = {
  locale: {
    register: () => () => undefined,
    bind: () => translate,
    subscribe: () => () => undefined,
    getLocale: () => ({ id: 'zh' }),
  },
  slots: { inject: () => () => undefined, register: () => () => undefined },
  layout: { selectPanel: () => undefined },
  get: () => undefined,
  effect: (run: () => void) => {
    run()
    return () => undefined
  },
} as unknown as ClientContext

async function main(): Promise<void> {
  try {
    localStorage.removeItem('motai.memory.v1')
  } catch {
    // A smoke page does not need storage at all.
  }
  if (!sink.parentElement) document.body.appendChild(sink)
  sink.setAttribute('data-done', '0')

  const host = document.getElementById('root')
  if (!host) {
    expect('挂载点存在', false, '#root')
    return
  }
  createRoot(host).render(<MotaiPanel ctx={ctx} />)
  report(false)

  const job = cases[CASE]
  if (!job) {
    expect('smoke case 已定义', false, CASE)
    return
  }
  try {
    await job()
  } catch (cause) {
    // A failed `expect` is already in `results`; a timeout or throw is not.
    if (!(cause instanceof Failure && cause.recorded)) {
      results.push({
        name: `case ${CASE}`,
        ok: false,
        detail: cause instanceof Error ? cause.message : String(cause),
      })
      report(false)
    }
  }
  const failed = results.some((item) => !item.ok)
  sink.setAttribute('data-done', '1')
  sink.textContent = encode({ case: CASE, done: true, failed, results })
}

void main()
