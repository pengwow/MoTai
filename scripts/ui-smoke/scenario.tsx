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
import { calls, releaseAnswer } from '../design-shots/api-stub'

const CASE = (window as unknown as { __UI_CASE__?: string }).__UI_CASE__ ?? 'shelf'
const params = new URLSearchParams(
  (window as unknown as { __HARNESS_QUERY__?: string }).__HARNESS_QUERY__ ?? '',
)
if (params.get('dark') === '1') document.body.setAttribute('data-ds-dark-theme', '')

/** The reload flow writes this before reloading; the second load must keep the prefs. */
const RELOAD_MARK = 'motai.ui-smoke.reload'
const reloadPhase = (): string | null => {
  try {
    return localStorage.getItem(RELOAD_MARK)
  } catch {
    return null
  }
}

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

/** esbuild define 注入的 package.json 版本（见 scripts/ui-smoke/run.mjs）。 */
declare const __MOTAI_VERSION__: string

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

const rootNode = (): HTMLElement => document.querySelector('.motai-root') as HTMLElement

/** Page-level sideways scroll is the failure; a control that scrolls on purpose is not. */
function expectNoOverflow(where: string, node: HTMLElement = rootNode()): void {
  expect(`${where} 不横向滚动`, node.scrollWidth <= node.clientWidth + 1, `${node.scrollWidth}/${node.clientWidth}`)
}

/**
 * Buttons whose label needs more width than the control gives it.
 *
 * Horizontal only: a native button centres a taller line box instead of cutting it,
 * so `scrollHeight` there is noise.
 */
function clippedButtons(): string[] {
  return Array.from(document.querySelectorAll<HTMLElement>('.motai-root button'))
    .filter((node) => node.offsetParent !== null && node.scrollWidth > node.clientWidth + 1)
    .map((node) => `${(node.textContent ?? '').trim().slice(0, 8)}:${node.clientWidth}/${node.scrollWidth}`)
}

function buttons(): HTMLButtonElement[] {
  return Array.from(document.querySelectorAll('button'))
}

function byText(label: string): HTMLButtonElement | undefined {
  return buttons().find((node) => (node.textContent ?? '').replace(/\s+/g, ' ').includes(label))
}

function byExact(label: string): HTMLButtonElement | undefined {
  return buttons().find((node) => (node.textContent ?? '').replace(/\s+/g, ' ').trim() === label)
}

/**
 * The right rail's own buttons.
 *
 * Scoped on purpose: 「预览」 exists twice — the manuscript preview in the top bar and
 * the document pane's way back to reading — and only the rail one is meant here.
 */
const railButtons = (): HTMLButtonElement[] =>
  Array.from(document.querySelectorAll<HTMLButtonElement>('.motai-rail button'))

function railExact(label: string): HTMLButtonElement | undefined {
  return railButtons().find((node) => (node.textContent ?? '').replace(/\s+/g, ' ').trim() === label)
}

async function pressRail(label: string): Promise<void> {
  await until(() => {
    const node = railExact(label)
    return node !== undefined && !node.disabled
  }, `右栏可点击的「${label}」`)
  railExact(label)?.click()
}

/** One button inside a named segmented group, i.e. 通用's 界面字体 / 阅读字体 rows. */
function inGroup(group: string, label: string): HTMLButtonElement | undefined {
  return Array.from(
    document.querySelectorAll<HTMLButtonElement>(`[role="group"][aria-label="${group}"] button`),
  ).find((node) => (node.textContent ?? '').replace(/\s+/g, ' ').trim() === label)
}

async function pressIn(group: string, label: string): Promise<void> {
  await until(() => {
    const node = inGroup(group, label)
    return node !== undefined && !node.disabled
  }, `${group} 里的「${label}」`)
  inGroup(group, label)?.click()
}

/**
 * 输入栏静默时只留一行：续写 / 写下一章在行内，审稿与拟细纲在展开态。
 * 需要后者时先点输入框，和作者的手一样。
 */
async function openComposer(): Promise<void> {
  const input = document.querySelector<HTMLInputElement>('.motai-composer input')
  input?.focus()
  await sleep(30)
}

/** Click a control by its label, waiting until React has enabled it. */
async function press(label: string, exact = false): Promise<void> {
  await until(() => {
    const node = exact ? byExact(label) : byText(label)
    return node !== undefined && !node.disabled
  }, `可点击的「${label}」`)
  ;(exact ? byExact(label) : byText(label))?.click()
}

/**
 * 章首定稿印：现在它是全页唯一的状态开关。
 *
 * 目录行只在定稿时写「定稿 ✓」；草稿行不再有徽章，也不再有一个单独的圆环。
 * 所以要改状态就点这枚印：草稿 → 定稿直接写，定稿 → 草稿先过确认框。
 */
function chapterSeal(): HTMLButtonElement | undefined {
  return document.querySelector<HTMLButtonElement>('.motai-chapter-seal') ?? undefined
}

/** 行上只读状态：定稿行写「定稿 ✓」，草稿行什么都不写。 */
function rowState(): string {
  return (
    document
      .querySelector('.motai-row[data-active="1"] .motai-chapter-state')
      ?.textContent?.trim() ?? ''
  )
}

/**
 * 定稿章默认只读：点「继续编辑」、确认，退回草稿后才可编辑。
 *
 * 只读是这一版的行为——正文点不进去，上方写明后果；测试里凡是「在定稿章上动手」
 * 的地方都要先过这一道门。
 */
async function unlockSettled(): Promise<void> {
  const editing = (): string | null =>
    document.querySelector('.cm-content')?.getAttribute('contenteditable') ?? null
  if (editing() !== 'false') return
  await until(() => chapterSeal()?.getAttribute('aria-label') === '继续编辑', '章首定稿印')
  chapterSeal()?.click()
  await until(() => document.querySelector('[role="dialog"]') !== null, '继续编辑的确认框')
  await pressDialog('继续编辑')
  await until(() => editing() === 'true', '确认后恢复可编辑')
}

/** 草稿 → 定稿：点一下章首草稿印，不弹确认框。 */
async function settleChapter(): Promise<void> {
  await until(() => chapterSeal()?.getAttribute('aria-label') === '标记完成', '章首草稿印')
  chapterSeal()?.click()
  await until(() => chapterSeal()?.getAttribute('aria-label') === '继续编辑', '章首定稿印')
}

/** A button inside the topmost `[role="dialog"]`, so a page control with the same label cannot win. */
const dialogButtons = (): HTMLButtonElement[] =>
  Array.from(document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button'))

function dialogExact(label: string): HTMLButtonElement | undefined {
  return dialogButtons().find((node) => (node.textContent ?? '').replace(/\s+/g, ' ').trim() === label)
}

async function pressDialog(label: string): Promise<void> {
  await until(() => {
    const node = dialogExact(label)
    return node !== undefined && !node.disabled
  }, `对话框里的「${label}」`)
  dialogExact(label)?.click()
}

/** Set a controlled input/textarea the way a person would: value setter + `input` event. */
function setInput(selector: string, value: string): void {
  const node = document.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector)
  if (node === null) throw new Failure(`找不到输入框 ${selector}`)
  const proto =
    node instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set
  setter?.call(node, value)
  node.dispatchEvent(new Event('input', { bubbles: true }))
}

/** Same for a `<select>`: React listens for `change`. */
function setSelect(selector: string, value: string): void {
  const node = document.querySelector<HTMLSelectElement>(selector)
  if (node === null) throw new Failure(`找不到选择框 ${selector}`)
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set
  setter?.call(node, value)
  node.dispatchEvent(new Event('change', { bubbles: true }))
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
    // 网格是等面板宽度稳下来才画的（否则一进来第一帧会把一本书拉成整屏）。
    // 卡在 DOM 里不等于看得见，所以这里等它真的露出来。
    const bookGrid = (): HTMLElement | null =>
      document.querySelector<HTMLElement>('.motai-book')?.parentElement ?? null
    await until(() => bookGrid()?.style.visibility !== 'hidden', '书架网格露面')
    expect('书架网格很快就画出来，不是一直藏着的空壳', bookGrid()?.style.visibility !== 'hidden')
    expect('书架列出 3 本书', true)
    expect('继续写卡片指向最近一章', text().includes('继续写') && text().includes('第一盏灯'))
    const coverBox = document.querySelector('.motai-book img')?.getBoundingClientRect()
    expect(
      '书架封面保持 600×800 的 3:4 比例',
      coverBox !== undefined && Math.abs(coverBox.width / coverBox.height - 0.75) < 0.01,
      coverBox === undefined ? 'missing' : `${Math.round(coverBox.width)}×${Math.round(coverBox.height)}`,
    )
    await until(() => {
      const image = document.querySelector('.motai-book img') as HTMLImageElement | null
      return image !== null && image.complete && image.naturalWidth > 0
    }, '书架封面解码')
    const coverImage = document.querySelector('.motai-book img') as HTMLImageElement | null
    expect(
      '生成的封面按 600×800 输出',
      coverImage !== null && coverImage.naturalWidth === 600 && coverImage.naturalHeight === 800,
      coverImage === null ? 'missing' : `${coverImage.naturalWidth}×${coverImage.naturalHeight}`,
    )
    const cardBox = (document.querySelector('.motai-book') as HTMLElement).getBoundingClientRect()
    expect(
      '书架卡片收在 220–300px，不再撑成一整屏',
      cardBox.width >= 220 && cardBox.width <= 300,
      `${Math.round(cardBox.width)}px`,
    )
    const cardOpen = Array.from(document.querySelectorAll('.motai-book button')).map(
      (node) => (node.textContent || '').trim(),
    )
    expect('书卡按钮写「打开 →」而不是「继续写」', cardOpen.filter((label) => label === '打开 →').length === 3)
    expect('书卡按钮不再出现「继续写」', !cardOpen.includes('继续写'))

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

    // 「待处理」底部的入口把作者送到待定稿最多的那本书。
    const triageGo = document.querySelector<HTMLButtonElement>('.motai-triage-go')
    expect(
      '待处理卡底部有「去处理 →」入口',
      triageGo !== null && (triageGo.textContent ?? '').replace(/\s+/g, ' ').trim() === '去处理 →',
      triageGo?.textContent ?? 'missing',
    )
    triageGo?.click()
    await until(
      () => document.querySelectorAll('.cm-line').length > 3 && text().includes('← 书架'),
      '去处理后打开书稿',
    )
    expect('去处理打开待定稿最多的《长夜灯行》', text().includes('长夜灯行'))
  },


  /** 制作台：切到制作面、墙上出现卡片、点开一张、看资产引用、切回写作。 */
  make: async () => {
    await until(() => document.querySelector('.pr-root') !== null, '制作台')
    expect('记忆里的制作面照旧打开', true)

    await until(() => document.querySelectorAll('.pr-card[data-item]').length === 3, '三张卡')
    expect('墙上列出 3 张卡', true)
    expect(
      '过期的卡有标记',
      document.querySelectorAll('.pr-card.stale').length >= 1,
      `${document.querySelectorAll('.pr-card.stale').length} 张琥珀边`,
    )
    expect(
      '每张卡有三段进度',
      document.querySelectorAll('.pr-card')[0]?.querySelectorAll('.pr-steps i').length === 3,
    )

    document.querySelectorAll<HTMLElement>('.pr-card[data-item]')[0]?.click()
    await until(() => {
      const input = document.querySelector<HTMLInputElement>('.pr-insp input[aria-label="标题"]')
      return input !== null && input.value.includes('破庙')
    }, '第一条的标题')
    expect('点开一张卡会带出它的字段', true)

    await until(() => text().includes('@江烬'), '资产引用')
    expect('检查器列出资产引用', true)

    ;(document.querySelector('[data-mode="write"]') as HTMLElement).click()
    await until(() => document.querySelector('.pr-root') === null, '回到写作面')
    expect('切回写作面', true)
  },


  /** 制作台版式：页签行、统计行、三栏、右栏三段落，都停在制作面上看。 */
  makeDesk: async () => {
    await until(() => document.querySelector('.pr-root') !== null, '制作台')
    await until(() => document.querySelectorAll('.pr-card[data-item]').length === 3, '三张卡')
    expect('制作面有页签行', document.querySelectorAll('[data-mode]').length === 2)
    expect('统计行写着共几镜', text().includes('共 3 镜'), text().slice(0, 120))

    // 卡片与删除角标各有一张自绘卡：停在删除键上不能被整张卡的标题盖掉。
    const makeTip = (): string => (document.querySelector('.motai-tip')?.textContent ?? '').trim()
    const firstCard = document.querySelector<HTMLElement>('.pr-card[data-item]')
    expect('分镜卡片不再带原生 title', document.querySelector('.pr-card[title]') === null)
    firstCard?.querySelector<HTMLElement>('.pr-cap')?.dispatchEvent(
      new MouseEvent('mouseover', { bubbles: true }),
    )
    await until(() => makeTip() === '破庙·雨', '卡片标题的悬浮说明')
    firstCard?.querySelector<HTMLElement>('.pr-del')?.dispatchEvent(
      new MouseEvent('mouseover', { bubbles: true }),
    )
    await until(() => makeTip() === '删除这一条', '卡片删除键的悬浮说明')
    expect('停在删除键上只显示删除说明', makeTip() === '删除这一条', makeTip())
    firstCard?.querySelector<HTMLElement>('.pr-del')?.dispatchEvent(
      new MouseEvent('mouseout', { bubbles: true, relatedTarget: firstCard }),
    )
    await until(() => document.querySelector('.motai-tip') === null, '移开删除键后说明收起')
    expect('统计行写着共几镜（卡片悬停后还在）', text().includes('共 3 镜'))
    expect('左索引按场分组', document.querySelectorAll('.pr-jump').length >= 1)
    expect(
      '新建动作收进左索引',
      document.querySelector('.pr-index-foot') !== null &&
        Array.from(document.querySelectorAll('.pr-stats button')).every(
          (node) => !(node.textContent ?? '').includes('新场'),
        ),
      '统计行只剩资产库',
    )
    expect(
      '每一场都能就地加一条',
      document.querySelectorAll('.pr-row .pr-add').length ===
        document.querySelectorAll('.pr-jump').length,
    )
    expect(
      '墙按场分组并带场名',
      document.querySelectorAll('.pr-scene').length === 1 && text().includes('破庙'),
    )
    expect('没选卡时右栏给提示', document.querySelector('.pr-insp .pr-note') !== null)
    document.querySelectorAll<HTMLElement>('.pr-card[data-item]')[0]?.click()
    await until(
      () => document.querySelectorAll('.pr-insp .pr-chip.ed').length > 0,
      '检查器的属性胶囊',
    )
    expect(
      '短属性做成可改的胶囊',
      document.querySelectorAll('.pr-insp .pr-chip.ed').length === 3,
      `${document.querySelectorAll('.pr-insp .pr-chip.ed').length} 个（景别 / 运镜 / 时长）`,
    )
    expect(
      '长属性落成正文底下的一行',
      document.querySelectorAll('.pr-insp .pr-fieldrow').length === 1,
      `${document.querySelectorAll('.pr-insp .pr-fieldrow').length} 行（台词）`,
    )
    expect('工程下拉是自绘的', document.querySelector('.pr-root select.pr-sel') !== null)
    expect(
      '右栏三段：资产 / 提示词 / 出片',
      text().includes('资产') && text().includes('提示词') && text().includes('出片'),
    )
    expect('派发按钮先置灰', Boolean((document.querySelector('.pr-dispatch') as HTMLButtonElement | null)?.disabled))
    const dispatchButton = document.querySelector<HTMLButtonElement>('.pr-dispatch')
    expect(
      '置灰的派发按钮把悬停交给外层',
      dispatchButton !== null && getComputedStyle(dispatchButton).pointerEvents === 'none',
    )
    expect(
      '派发按钮仍然整行宽',
      dispatchButton !== null &&
        dispatchButton.parentElement !== null &&
        Math.abs(
          dispatchButton.getBoundingClientRect().width -
            dispatchButton.parentElement.getBoundingClientRect().width,
        ) < 1,
      `${dispatchButton?.getBoundingClientRect().width} / ${dispatchButton?.parentElement?.getBoundingClientRect().width}`,
    )
    dispatchButton?.parentElement?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
    await until(() => makeTip().includes('派发要等执行器接入'), '置灰派发按钮的悬浮说明')
    dispatchButton?.parentElement?.dispatchEvent(
      new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body }),
    )
    await until(() => document.querySelector('.motai-tip') === null, '移开派发按钮后说明收起')

    // 出处三种样子：原文没动过 / 原文那段被改过 / 手建的没有出处。
    document.querySelectorAll<HTMLElement>('.pr-card[data-item]')[0]?.click()
    await until(() => document.querySelector('.pr-source') !== null, '出处一节')
    expect(
      '没改过的出处说「未改动」',
      document.querySelector('.pr-source-kind.fresh') !== null && text().includes('未改动'),
    )
    expect(
      '出处带文档名与段号',
      text().includes('第一盏灯') && text().includes('第 2 段'),
      text().slice(0, 200),
    )
    expect(
      '出处显示建立时的引文',
      text().includes('建立时') && text().includes('数铜板'),
      `${document.querySelector('.pr-quote')?.textContent ?? '没有引文块'} / ${text().includes('建立时')}`,
    )

    document.querySelectorAll<HTMLElement>('.pr-card[data-item]')[1]?.click()
    await until(() => document.querySelector('.pr-source-kind.edited') !== null, '被改过的出处')
    expect(
      '被改过的出处说「这一段被改过」并说明不自动改',
      text().includes('这一段被改过') && text().includes('由你决定'),
    )

    // 「现在」那段按需读：点一下才去读原文，读到之后两行对照摆在一起。
    expect('没点之前不读原文', document.querySelectorAll('.pr-quote').length === 1)
    document.querySelector<HTMLElement>('.pr-now')?.click()
    await until(() => document.querySelectorAll('.pr-quote').length === 2, '现在那段')
    expect(
      '展开的是现在那段，不是引文的复制',
      text().includes('现在') && text().includes('砂纸'),
      text().slice(0, 200),
    )

    document.querySelectorAll<HTMLElement>('.pr-card[data-item]')[2]?.click()
    await until(() => document.querySelector('.pr-source-kind.stale') !== null, '失效的出处')
    expect(
      '找不到那段时说「找不到这一段了」并保留原段号',
      text().includes('找不到这一段了') && text().includes('第 6 段（原）'),
      text().slice(0, 200),
    )

    // ＋ 在哪，－ / × 就在哪：删除入口与新建入口一一对应。
    expect(
      '每张卡都有删除角标',
      document.querySelectorAll('.pr-card[data-item] .pr-del').length ===
        document.querySelectorAll('.pr-card[data-item]').length,
    )
    expect(
      '每一场都有删除行尾',
      document.querySelectorAll('.pr-row .pr-rm').length ===
        document.querySelectorAll('.pr-row .pr-jump').length,
    )

    // 真点一下：确认框先说清楚，请求带对路径。Chromium 的确认框会卡住用例，换成记账的。
    const asked: string[] = []
    window.confirm = ((message?: string) => {
      asked.push(String(message))
      return true
    }) as typeof window.confirm

    document.querySelector<HTMLElement>('.pr-card[data-item] .pr-del')?.click()
    await until(() => calls.prodItemDelete.length === 1, '删一条的请求')
    expect(
      '卡片上的 × 删的就是那一张',
      calls.prodItemDelete[0]?.path === 'ep-01/sc-01/sh-001-破庙·雨',
      String(calls.prodItemDelete[0]?.path),
    )

    // 等墙刷新完再删整场：确认框里的条数读的是刷新后的场。
    await until(() => document.querySelectorAll('.pr-card[data-item]').length === 2, '删一张后剩两张')
    document.querySelector<HTMLElement>('.pr-row .pr-rm')?.click()
    await until(() => calls.prodSceneDelete.length === 1, '删整场的请求')
    expect('删整场时确认框写明里面几条', /2 条/.test(asked[1] ?? ''), asked[1] ?? '没有确认文案')
    expect('删整场请求带着场名', calls.prodSceneDelete[0]?.dir === 'ep-01/sc-01', String(calls.prodSceneDelete[0]?.dir))

    // 删完最后一场：索引空、墙给一句话，而不是一片白。
    await until(() => document.querySelector('.pr-board-empty') !== null, '删空后的墙')
    expect('删空之后墙上有说明', text().includes('还没有条目'))
    expect(
      '删空之后索引只剩「新场」',
      document.querySelectorAll('.pr-row').length === 0 &&
        (document.querySelector('.pr-index-foot')?.textContent ?? '').includes('新场'),
    )
  },

  /** 形态即数据：同一个界面切到「纯文本」形态，没有画面、没有出片，只有一段进度。 */
  makeText: async () => {
    await until(() => document.querySelectorAll('.pr-card[data-item]').length === 3, '短剧版的三张卡')

    const picker = document.querySelector<HTMLSelectElement>('.pr-root select')
    if (picker === null) throw new Failure('找不到工程选择器')
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set
    setter?.call(picker, 'text-01')
    picker.dispatchEvent(new Event('change', { bubbles: true }))

    await until(() => document.querySelectorAll('.pr-card[data-item]').length === 2, '纯文本版的两张卡')
    expect('换形态后条目跟着换', text().includes('归途') && text().includes('夜宿'))
    expect(
      '纯文本画成文字卡',
      document.querySelectorAll('.pr-thumb.textcard').length === 2,
      `${document.querySelectorAll('.pr-thumb.textcard').length} 张文字卡`,
    )
    expect(
      '没有执行器的形态只有一段进度',
      Array.from(document.querySelectorAll('.pr-card[data-item]')).every(
        (card) => card.querySelectorAll('.pr-steps i').length === 1,
      ),
    )
    expect('统计行按形态的单位说话', text().includes('共 2 段'), text().slice(0, 120))
    expect(
      '没有前缀的形态用纯数字编号',
      document.querySelector('.pr-card .pr-no')?.textContent === '001',
      document.querySelector('.pr-card .pr-no')?.textContent ?? 'null',
    )

    document.querySelectorAll<HTMLElement>('.pr-card[data-item]')[0]?.click()
    await until(() => {
      const input = document.querySelector<HTMLInputElement>('.pr-insp input[aria-label="标题"]')
      return input !== null && input.value === '归途'
    }, '纯文本的标题进检查器')
    await until(() => document.querySelector('.pr-insp .pr-field') === null, '纯文本没有字段')
    expect('没有字段就不渲染字段行', true)
    expect(
      '手建的条目说实话：没有出处',
      document.querySelector('.pr-source') === null && text().includes('没有出处'),
    )
    expect(
      '纯文本没有派发按钮',
      document.querySelector('.pr-dispatch') === null && text().includes('没有提示词和出片'),
      `${document.querySelectorAll('.pr-dispatch').length} 个派发按钮 / ${text().includes('没有提示词和出片')} 提示 / ${text().includes('这个形态')}`,
    )
  },

  /** 出处跳转：从制作面点「在写作面打开」，落到原文那一篇上。 */
  makeJump: async () => {
    await until(() => document.querySelectorAll('.pr-card[data-item]').length === 3, '三张卡')
    document.querySelectorAll<HTMLElement>('.pr-card[data-item]')[0]?.click()
    await until(() => document.querySelector('.pr-link') !== null, '出处里的打开按钮')
    document.querySelector<HTMLElement>('.pr-link')?.click()

    await until(() => document.querySelector('.cm-content') !== null, '写作面的编辑器')
    expect(
      '跳过去读的就是出处那篇文档',
      calls.readChapter.includes('chapters/vol-01/ch-0002-第一盏灯.md'),
      calls.readChapter.join(','),
    )
    expect('制作面已经让位给写作面', document.querySelector('.pr-root') === null)
    expect(
      '跳过去把光标落在编辑器里',
      document.activeElement?.classList.contains('cm-content') === true,
      document.activeElement?.className ?? '没有焦点',
    )
    expect('找不到段落时才提示，命中了不提示', !text().includes('这一段已经找不到了'))

  },

  /**
   * 出处早就失效的那一条：跳转要落在文档上，并且明确说「这一段找不到了」。
   *
   * 单独一个流程：制作面现在只能从记忆恢复（页签禁用），一个流程里回不去第二次。
   */
  makeJumpStale: async () => {
    await until(() => document.querySelectorAll('.pr-card[data-item]').length === 3, '三张卡')
    document.querySelectorAll<HTMLElement>('.pr-card[data-item]')[2]?.click()
    await until(() => document.querySelector('.pr-source-kind.stale') !== null, '失效的出处')
    document.querySelector<HTMLElement>('.pr-link')?.click()
    await until(() => text().includes('这一段已经找不到了'), '失效段落的提示')
    expect('失效段落给一句话，不装作定位成功', document.querySelector('.pr-root') === null)
  },

  /** 窄屏：检查器变抽屉、左索引收成按钮（原型 §5）。 */
  makeDrawer: async () => {
    await until(() => document.querySelectorAll('.pr-card[data-item]').length === 3, '三张卡')
    expect('窄屏时左索引收起', document.querySelector('.pr-index') === null)
    const toggle = Array.from(document.querySelectorAll<HTMLButtonElement>('.pr-stats button')).find(
      (node) => node.textContent?.includes('场'),
    )
    if (toggle === undefined) throw new Failure('找不到「场」按钮')
    toggle.click()
    await until(() => document.querySelector('.pr-index') !== null, '左索引展开')
    expect('点「场」能展开索引', true)

    document.querySelectorAll<HTMLElement>('.pr-card[data-item]')[0]?.click()
    await until(() => document.querySelector('.pr-insp.drawer') !== null, '检查器抽屉')
    expect('窄屏时检查器是抽屉', document.querySelectorAll('.pr-insp.drawer').length === 1)

    const close = document.querySelector<HTMLButtonElement>('.pr-insp.drawer .pr-btn')
    if (close === null) throw new Failure('抽屉没有关闭按钮')
    close.click()
    await until(() => document.querySelector('.pr-insp.drawer') === null, '抽屉关闭')
    expect('抽屉能关掉', true)

    // 留在抽屉打开的状态：截图跑这一屏时看到的才是窄屏的真实样子。
    document.querySelectorAll<HTMLElement>('.pr-card[data-item]')[0]?.click()
    await until(() => document.querySelector('.pr-insp.drawer') !== null, '抽屉再打开')
  },

  /** 新建弹层：四个预设 + 自定义，选自定义才出现「行尾写字段」的输入。 */
  makeNew: async () => {
    await until(() => document.querySelector('.pr-root') !== null, '制作台')

    const open = Array.from(document.querySelectorAll<HTMLButtonElement>('.pr-root button')).find(
      (node) => node.textContent?.includes('新建制作'),
    )
    if (open === undefined) throw new Failure('找不到「新建制作」')
    open.click()
    await until(() => document.querySelector('.pr-sheet') !== null, '新建弹层')

    expect(
      '弹层列出四个预设加自定义',
      document.querySelectorAll('.pr-preset').length === 5,
      `${document.querySelectorAll('.pr-preset').length} 个`,
    )
    expect('自定义一开始不出字段输入', document.querySelector('.pr-sheet textarea') === null)

    const custom = Array.from(document.querySelectorAll<HTMLButtonElement>('.pr-preset')).find(
      (node) => node.textContent?.includes('自定义'),
    )
    if (custom === undefined) throw new Failure('找不到「自定义」')
    custom.click()
    await until(() => document.querySelector('.pr-sheet textarea') !== null, '自定义字段输入')
    expect('选自定义能填介质与字段', document.querySelectorAll('.pr-sheet select').length === 1)
    expect('自定义的字段提示写着格式', text().includes('标签=类型'))
  },

  /** The publish desk: the header pill, the modal, and every tab's fixture data. */
  publish: async () => {
    await openFirstBook()

    // The pill only appears once the desk has a queue, so this also proves the
    // project view fetched the view without blocking the editor.
    await until(() => byExact('存稿 1/6') !== undefined, '书头存稿 pill')
    expect('书头显示存稿缓冲', true)

    ;(document.querySelector('.motai-menu-trigger') as HTMLElement).click()
    await until(() => byExact('发布台…') !== undefined, '发布台菜单项')
    await press('发布台…', true)
    await until(() => document.querySelector('.pub-card') !== null, '发布台')
    expect('⋯ 菜单能打开发布台', true)

    await until(() => document.querySelectorAll('.pub-row').length === 3, '三行存稿队列')
    expect('队列列出待发章节', text().includes('无籍') && text().includes('第一盏灯'))
    expect('异常行带导出提示', text().includes('已过计划时间') && text().includes('本地稿已改'))
    expect('统计条显示存稿缓冲', text().includes('存稿 1 / 6'))

    await press('计划', true)
    await until(() => text().includes('每周需要'), '计划页')
    expect('计划页按节奏算出每周章数', text().includes('每周需要') && text().includes('28 章'))

    await press('台账')
    await until(() => text().includes('操作日志'), '台账页')
    expect('台账保留已删除记录', text().includes('序章') && text().includes('已删除'))

    await press('设置', true)
    await until(() => text().includes('平台档案'), '设置页')
    const category = Array.from(document.querySelectorAll<HTMLInputElement>('.pub-rule-input')).some(
      (node) => node.value === '悬疑 · 古代',
    )
    expect('设置页列出平台档案', text().includes('番茄小说') && category)
    expect('里程碑显示 4/5', text().includes('4 / 5'))
    expect('提醒开关可用', document.querySelector('.pub-switch')?.hasAttribute('disabled') === false)

    ;(document.querySelector('.pub-close') as HTMLButtonElement).click()
    await until(() => document.querySelector('.pub-card') === null, '发布台关闭')
    expect('关闭发布台回到项目页', byExact('存稿 1/6') !== undefined)
  },

  /** A layered (v2) book: the six layers, the docs pane and the state refresh. */
  layers: async () => {
    await openFirstBook()

    // The strip is the closed rail: its labels are the layout's tab set.
    for (const tab of ['设定', '人物', '情节', '细纲', '状态', '版本']) {
      expect(`书是 v2 布局，页签有「${tab}」`, byExact(tab) !== undefined)
    }
    expect('v1 的「资料」页签不出现', byExact('资料') === undefined)
    expect('自定义层也有页签', byExact('研究') !== undefined)

    // A custom layer is a normal tab: a document list, no 识别 (that pass owns the
    // built-in five), no 「刷新本章」 (that is state only).
    await press('研究', true)
    await until(() => byExact('＋ 新建') !== undefined, '自定义层的文档列表')
    const railTab = Array.from(document.querySelectorAll<HTMLElement>('.motai-rail-tab')).find(
      (node) => (node.textContent ?? '').trim() === '设定',
    )
    expect('右栏页签写着层名', railTab !== undefined)
    expect('右栏页签不再留原生 title', railTab?.getAttribute('title') === null)
    railTab?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
    await until(
      () => (document.querySelector('.motai-tip')?.textContent ?? '').trim() === '设定',
      '右栏页签的悬浮说明',
    )
    railTab?.dispatchEvent(
      new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body }),
    )
    await until(() => document.querySelector('.motai-tip') === null, '页签说明收起')

    expect('自定义层页列出它的文档', text().includes('研究'))
    expect('自定义层没有「识别」', railExact('识别') === undefined)
    expect('自定义层没有「刷新本章」', railExact('刷新本章') === undefined)
    await press('＋ 新建', true)
    await until(() => calls.createBookDoc.length === 1, '自定义层的新建请求')
    expect('新建投递到自定义层', calls.createBookDoc[0]?.layer === 'research')
    await until(() => text().includes('‹ 研究'), '自定义层文档页的返回')
    expect('文档页用层自己的名字', text().includes('‹ 研究'))

    await press('设定', true)
    await until(() => text().includes('世界观规则'), '设定层的文档列表')
    expect('设定页列出 world/ 的文档', text().includes('线索账本') && text().includes('永安公寓'))
    expect('默认文档标着「默认」', text().includes('默认'))

    // Two levels, and two modes: the document opens rendered, the source is one click away.
    await press('世界观规则')
    await until(() => text().includes('‹ 设定'), '文档页的返回')
    const doc = (): HTMLElement | null => document.querySelector('.motai-doc')
    await until(() => doc() !== null, '文档的阅读视图')
    expect('点一行进阅读页', (doc()?.textContent ?? '').includes('每一盏灯都要有人守'))
    expect('阅读页不再显示 Markdown 标题标记', !(doc()?.textContent ?? '').includes('# 世界观规则'))
    expect('引用块渲染成提示条', doc()?.querySelector('blockquote') !== null)
    expect('阅读页不给保存按钮', railExact('保存') === undefined)

    await pressRail('编辑')
    await until(() => document.querySelector('.motai-doc-editor .cm-content') !== null, '编辑态')
    expect('编辑态显示 Markdown 原文', text().includes('# 世界观规则'))
    expect('干净的文档不给保存按钮机会', railExact('保存')?.disabled === true)
    await pressRail('预览')
    await until(() => doc() !== null, '回到阅读页')
    expect('预览回到阅读页', railExact('保存') === undefined)

    await press('‹ 设定')
    await until(() => byExact('＋ 新建') !== undefined, '列表页的新建按钮')
    expect('返回列表后还能看到文档行', text().includes('时间线'))

    // 新建: numbered file, skeleton, editor opens on it.
    await press('＋ 新建')
    await until(() => calls.createBookDoc.length === 2, '新建文档请求')
    expect('新建投递到 world 层', calls.createBookDoc[1]?.layer === 'world')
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

    // Tables: three columns stay a table, four become one card per row.
    await press('人物索引')
    await until(() => document.querySelector('.motai-doc-scroll table') !== null, '三列表格')
    expect('三列表格保持表格', document.querySelector('.motai-doc-card') === null)
    expect('表格行读得出内容', text().includes('记得所有不该记得的事'))
    await press('‹ 人物')

    await press('情节', true)
    await until(() => text().includes('情节线状态机'), '情节层文档')
    await press('情节线状态机')
    await until(() => document.querySelector('.motai-doc-cards') !== null, '四列表压成条目')
    expect('四列表格压成条目卡', document.querySelector('.motai-doc-card-title') !== null)
    expect('宽表格不再横向滚动', document.querySelector('.motai-doc-scroll') === null)
    expect('单元格带上列名', text().includes('收束条件') && text().includes('幕后主使现身'))
    expect('AI 区有独立标识', document.querySelector('.motai-doc-auto-label') !== null)
    expect('AI 区的标记行不露出来', !text().includes('motai:auto:begin'))

    // 章号锚点：资料里存的是 ch-0002，读出来是「第 2 章」；点它切章，资料页不关。
    const cites = (): HTMLElement[] =>
      Array.from(document.querySelectorAll<HTMLElement>('.motai-doc a.motai-ch-ref'))
    expect('锚点渲染成「第 1 章」', cites().some((node) => node.textContent === '第 1 章'))
    expect('不再露出原始章号', !text().includes('[ch-0001]'))
    expect('当前章有标记', cites().some((node) => node.getAttribute('data-current') === '1'))
    const firstCite = cites().find((node) => node.textContent === '第 1 章')
    expect('锚点不再靠原生 title（那要等一秒）', firstCite?.getAttribute('title') === null)
    firstCite?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
    await until(() => document.querySelector('.motai-ch-tip') !== null, '悬浮卡立即出现')
    expect(
      '悬浮卡写着章节名与字数',
      (document.querySelector('.motai-ch-tip')?.textContent ?? '').includes('无籍') &&
        (document.querySelector('.motai-ch-tip')?.textContent ?? '').includes('字'),
    )
    const tipRect = document.querySelector('.motai-ch-tip')?.getBoundingClientRect()
    const citeRect = firstCite?.getBoundingClientRect()
    expect(
      '悬浮卡画在章节号正上方',
      tipRect !== undefined && citeRect !== undefined && tipRect.bottom <= citeRect.top,
    )
    expect(
      '悬浮卡没有越出窗口',
      tipRect !== undefined && tipRect.left >= 0 && tipRect.right <= window.innerWidth,
    )
    firstCite?.dispatchEvent(
      new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body }),
    )
    await until(() => document.querySelector('.motai-ch-tip') === null, '移开就收起')
    const secondCite = cites().find((node) => node.textContent === '第 2 章')
    expect('第二条锚点指向第 2 章', secondCite !== undefined)
    secondCite?.click()
    await until(
      () =>
        Array.from(document.querySelectorAll('h2')).some(
          (node) => (node.textContent ?? '').trim() === '第一盏灯',
        ),
      '点锚点切到第 2 章',
    )
    expect('切章后资料页还开着', text().includes('情节线状态机'))
    await until(
      () =>
        cites().some(
          (node) => node.textContent === '第 2 章' && node.getAttribute('data-current') === '1',
        ),
      '当前章标记跟着走',
    )
    await press('‹ 情节')

    await press('状态', true)
    await until(() => text().includes('刷新本章'), '状态页的刷新按钮')
    await press('刷新本章', true)
    await until(() => calls.writeRequest.length === 1, '状态刷新请求')
    expect('刷新状态投递为 state 模式', calls.writeRequest[0]?.mode === 'state')

    // 文风纪律住进设定层：不再独占一格，就是 world/ 里的一份文档。
    await press('设定', true)
    await until(() => text().includes('文风纪律'), '设定页列出文风纪律')
    expect('设定页同时有世界规则与文风纪律', text().includes('世界观规则') && text().includes('文风纪律'))
    await pressRail('文风纪律')
    await until(() => document.querySelector('.motai-doc') !== null, '文风文档页')
    expect('文风文档渲染出禁用词与视角', text().includes('禁用') && text().includes('视角'))
    await press('‹ 设定')

    // 工程导航：README 不在任何一层，收在书名行的 ⋯ 里。
    ;(document.querySelector('.motai-menu-trigger') as HTMLElement).click()
    await until(() => byExact('工程导航…') !== undefined, '书名行菜单里的工程导航')
    await press('工程导航…', true)
    await until(
      () => (document.querySelector('[role="dialog"]')?.textContent ?? '').includes('五层'),
      '工程导航弹层',
    )
    const readmeDialog = (): HTMLElement | null =>
      document.querySelector('[role="dialog"] .motai-doc')
    expect('导航页按 Markdown 渲染', readmeDialog()?.querySelector('blockquote') !== null)
    expect('导航页不是原文', !(readmeDialog()?.textContent ?? '').includes('## 五层'))
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await until(() => document.querySelector('[role="dialog"]') === null, '工程导航关闭')
    expect('Esc 关掉导航页', true)
  },

  /**
   * Pane widths: drag, clamp, reset, keyboard, and the squeeze order.
   *
   * The drag is driven with real `PointerEvent`s on the handle plus `window`, which is
   * exactly how the component listens — no synthetic shortcut, so a broken listener
   * fails here instead of in the app.
   */
  resize: async () => {
    await openFirstBook()

    const paneWidth = (selector: string): number =>
      Math.round(document.querySelector(selector)?.getBoundingClientRect().width ?? 0)
    const stored = (): Record<string, unknown> => {
      try {
        return JSON.parse(localStorage.getItem('motai.memory.v1') ?? '{}') as Record<string, unknown>
      } catch {
        return {}
      }
    }
    const handles = (): HTMLElement[] =>
      Array.from(document.querySelectorAll<HTMLElement>('.motai-resizer'))
    const drag = async (handle: HTMLElement, dx: number): Promise<void> => {
      handle.dispatchEvent(
        new PointerEvent('pointerdown', { bubbles: true, clientX: 700, clientY: 400, button: 0 }),
      )
      await sleep(30)
      window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 700 + dx }))
      await sleep(30)
      window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: 700 + dx }))
      await sleep(30)
    }
    const row = (): number => Math.round((document.querySelector('.motai-root') as HTMLElement).getBoundingClientRect().width)

    expect('目录默认 234px', paneWidth('.motai-pane-tree') === 234)
    expect('右栏收起时只有一条拖拽条', handles().length === 1)

    // Drag right: the tree widens and the width is remembered.
    await drag(handles()[0]!, 100)
    await until(() => paneWidth('.motai-pane-tree') === 334, '目录拖到 334')
    expect('拖动后目录变宽', true)
    expect('松手后记住宽度', stored().treeWidth === 334)

    // Drag far past the maximum: it stops at 420, and the stored value stops there too.
    await drag(handles()[0]!, 5000)
    await until(() => paneWidth('.motai-pane-tree') === 420, '目录停在最大 420')
    expect('目录不会超过 420', stored().treeWidth === 420)

    // Double-click: back to the default.
    handles()[0]!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    await until(() => paneWidth('.motai-pane-tree') === 234, '双击复位 234')
    expect('双击复位并落盘', stored().treeWidth === 234)

    // Keyboard: Shift+ArrowRight is one large step.
    handles()[0]!.focus()
    handles()[0]!.dispatchEvent(
      new KeyboardEvent('keydown', { bubbles: true, key: 'ArrowRight', shiftKey: true }),
    )
    await until(() => paneWidth('.motai-pane-tree') === 298, '键盘 +64')
    expect('键盘调宽 64px 并落盘', stored().treeWidth === 298)

    // The rail: open it, then drag its divider left (the rail grows).
    await press('设定', true)
    await until(() => document.querySelector('.motai-pane-rail') !== null, '右栏内联')
    await until(() => handles().length === 2, '右栏的拖拽条')
    expect('右栏默认 300px', paneWidth('.motai-pane-rail') === 300)

    await drag(handles()[1]!, -60)
    await until(() => paneWidth('.motai-pane-rail') === 360, '右栏拖到 360')
    expect('右栏拖动后变宽', stored().railWidth === 360)
    expect('拖右栏不动目录', paneWidth('.motai-pane-tree') === 298)

    // Both at their maximums: the manuscript keeps its floor.
    await drag(handles()[1]!, -5000)
    await until(() => paneWidth('.motai-pane-rail') === 640, '右栏停在最大 640')
    expect(
      '右栏拉满后正文仍有 420',
      paneWidth('.motai-pane-tree') + paneWidth('.motai-pane-rail') <= row() - 420 + 1,
    )
    await drag(handles()[0]!, 5000)
    expect(
      '目录拉满后正文仍有 420',
      paneWidth('.motai-pane-tree') + paneWidth('.motai-pane-rail') <= row() - 420 + 1,
    )

    handles()[1]!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    await until(() => paneWidth('.motai-pane-rail') === 300, '右栏双击复位')
    expect('右栏复位落盘', stored().railWidth === 300)

    // Six tabs: they fit at the 300px default *and* at the 260px floor, and the
    // collapse button sits outside the scroller so a wider tab set could never push
    // it out of reach (it used to ride along inside the same scroller).
    const strip = (): HTMLElement | null => document.querySelector('.motai-rail-tabs')
    const collapse = (): HTMLElement | null => document.querySelector('.motai-rail-collapse')
    const railEdge = (): number => {
      const pane = document.querySelector('.motai-pane-rail')
      return pane === null ? 0 : Math.round(pane.getBoundingClientRect().right)
    }
    const fits = (): boolean => {
      const node = strip()
      return node !== null && node.scrollWidth <= node.clientWidth + 1
    }
    expect('右栏列满七格', (strip()?.querySelectorAll('button').length ?? 0) === 7)
    expect('默认 300px 下七格不溢出', fits(), `${strip()?.scrollWidth}/${strip()?.clientWidth}`)

    await drag(handles()[1]!, 5000)
    await until(() => paneWidth('.motai-pane-rail') === 260, '右栏缩到最小 260')
    // Seven tabs no longer fit the 260px floor: the strip scrolls, by design, and the
    // pinning of the collapse button is what this asserts (it used to ride inside).
    expect(
      '260px 下七格改为横向滚动',
      !fits(),
      `${strip()?.scrollWidth}/${strip()?.clientWidth}`,
    )
    expect(
      '260px 下折叠按钮仍留在右栏里',
      collapse() !== null && Math.round(collapse()!.getBoundingClientRect().right) <= railEdge() + 1,
    )
    // The last tab is reachable at the floor width.
    await press('版本', true)
    await until(
      () => (document.querySelector('.motai-rail-tabs')?.querySelector('[data-active="1"]')?.textContent ?? '').trim() === '版本',
      '最后一格可点',
    )
    expect('260px 下最后一格点得到', true)
  },

  /**
   * 右栏的两种形态：折叠成书脊、展开成横排。
   *
   * 同一个页签换个形态不能换个颜色（原来展开是深字、折叠才是 accent），折叠态也
   * 必须有一个写着字的「展开」按钮——陌生人第一眼要能找到回来的路。
   */
  railStrip: async () => {
    await openFirstBook()
    const expandButton = document.querySelector<HTMLElement>('[data-rail-expand]')
    expect('折叠态有「展开右栏」按钮', expandButton !== null)
    const expandStyle = getComputedStyle(expandButton as HTMLElement)
    expect(
      '展开按钮有边框，不是一条看不见的缝',
      expandStyle.borderTopStyle === 'solid' && parseFloat(expandStyle.borderTopWidth) >= 1,
      `${expandStyle.borderTopStyle} ${expandStyle.borderTopWidth}`,
    )
    expect(
      '展开按钮写着字',
      (expandButton?.textContent ?? '').includes('展开'),
      expandButton?.textContent ?? '',
    )

    const stripTab = document.querySelector('.motai-rail-strip-tab[data-active="1"]') as HTMLElement
    expect('书脊里有选中的页签', stripTab !== null)
    // 书脊一展开就从 DOM 里撤掉了；computed style 是活对象，取完数字要先存下来。
    const stripStyle = getComputedStyle(stripTab)
    const stripColor = stripStyle.color
    const stripBg = stripStyle.backgroundColor
    const probe = document.createElement('span')
    probe.style.color = 'var(--mt-accent)'
    document.querySelector('.motai-root')?.appendChild(probe)
    const accent = getComputedStyle(probe).color
    probe.remove()
    expect('书脊里选中用 accent 字色', stripColor === accent, `${stripColor} / ${accent}`)

    // 悬浮说明：这块按钮点一下就把自己从页面上撤掉了，卡片必须跟着走。
    // 曾经 pointerdown 收掉了、浏览器的 focus 又把它弹回来，而按钮已经不在，mouseleave 永远不会来。
    expandButton?.dispatchEvent(
      new MouseEvent('mouseover', { bubbles: true, relatedTarget: document.body }),
    )
    await until(() => document.querySelector('.motai-tip') !== null, '「展开右栏」的悬浮说明')
    expandButton?.click()
    await until(() => document.querySelector('.motai-rail-tabs') !== null, '右栏展开')
    await until(() => document.querySelector('.motai-tip') === null, '点开后说明自己消失')
    expect('点开后悬浮说明不会卡在屏幕上', document.querySelector('.motai-tip') === null)
    const railTab = document.querySelector('.motai-rail-tab[data-active="1"]') as HTMLElement
    expect('展开态也有选中的页签', railTab !== null)
    const tabStyle = getComputedStyle(railTab)
    expect(
      '同一个页签展开后字色不变',
      tabStyle.color === stripColor,
      `${tabStyle.color} / ${stripColor}`,
    )
    expect(
      '同一个页签展开后底色不变',
      tabStyle.backgroundColor === stripBg,
      `${tabStyle.backgroundColor} / ${stripBg}`,
    )
    expect(
      '展开后还停在同一页',
      (railTab.textContent ?? '').trim() === (stripTab.textContent ?? '').trim(),
      `${railTab.textContent} / ${stripTab.textContent}`,
    )

    const collapse = document.querySelector('.motai-rail-collapse') as HTMLElement
    const collapseStyle = getComputedStyle(collapse)
    const tabBox = railTab.getBoundingClientRect()
    const collapseBox = collapse.getBoundingClientRect()
    expect(
      '收起按钮也带边框',
      collapseStyle.borderTopStyle === 'solid',
      collapseStyle.borderTopStyle,
    )
    expect(
      '收起按钮与页签垂直居中',
      Math.abs((tabBox.top + tabBox.bottom) / 2 - (collapseBox.top + collapseBox.bottom) / 2) <= 1,
      `${tabBox.top}/${collapseBox.top}`,
    )
    expect(
      '收起按钮有足够的可点面积',
      collapseBox.width >= 26 && collapseBox.height >= 26,
      `${collapseBox.width}×${collapseBox.height}`,
    )
    expect(
      '收起按钮不是透明底',
      collapseStyle.backgroundColor !== 'rgba(0, 0, 0, 0)',
      collapseStyle.backgroundColor,
    )
    collapse.click()
    await until(() => document.querySelector('.motai-rail-strip') !== null, '收回书脊')
    expect('收起后回到书脊', document.querySelector('[data-rail-expand]') !== null)
  },

  /** The recognition pass: dialog → running pane, on the cast tab. */
  analysis: async () => {
    await openFirstBook()
    await press('人物', true)
    await until(() => byExact('识别') !== undefined, '人物层的识别按钮')
    expect('页签报出已识别多少章', text().includes('已识别 13/25 章'))

    await press('识别', true)
    await until(() => text().includes('识别这一层'), '识别对话框')
    expect('对话框给范围与深度', text().includes('全部卷') && text().includes('精读'))
    await press('开始识别', true)
    await until(() => calls.startAnalysis.length === 1, '识别请求')
    expect('识别按层投递', calls.startAnalysis[0]?.layer === 'cast')

    // The pane must say what the Agent is doing, not where a card count is.
    await until(() => text().includes('正在写 cast/char-0010.md'), '运行中的当前动作')
    expect(
      '四步都在台面上',
      text().includes('读正文') && text().includes('底稿') && text().includes('装配') && text().includes('汇报'),
    )
    expect('读正文用的是本轮读数', text().includes('读正文 20/20'))
    expect('不再报旧的假分数', !text().includes('识别中 7/20') && !text().includes('正在读：ch-0008'))
    expect('最后一句来自 Agent', text().includes('章节底稿已完成'))
    expect('有动静与停止', text().includes('前有动静') && byExact('停止') !== undefined)
  },

  /** A finished run: the result list, the block diff and applying the selection. */
  analysisResult: async () => {
    await openFirstBook()
    await press('人物', true)
    await until(() => text().includes('识别结果'), '识别结果页')
    expect('结果页列出两个暂存文件', text().includes('cast/index.md') && text().includes('cast/char-0001.md'))
    expect('结果页报出读了 20 章', text().includes('读了 20 章'))

    await press('看对照', true)
    await until(() => text().includes('江烬'), '自动区的行级对照')
    expect('对照只显示自动区内容', text().includes('（空骨架）') === false)

    await press('应用所选（2）', true)
    await until(() => calls.applyAnalysis.length === 1, '应用请求')
    expect('应用提交两个文件', (calls.applyAnalysis[0]?.paths as string[]).length === 2)
    await until(() => byExact('＋ 新建') !== undefined, '回到文档列表')
    expect('应用后回到列表', text().includes('人物索引'))
  },

  /**
   * 章行 ⋯ 的十项动作：上移 / 下移 / 移动到卷 / 引用到会话 / 导出 / 复制路径 /
   * 复制相对路径 / 在文件管理器中显示 / 重命名 / 删除，每一项都带图标。
   *
   * 复制用页面里的假剪贴板收结果（无头 Chrome 没有系统剪贴板权限）；「显示」
   * 走宿主的 reveal，假传输只记调用。
   */
  chapterMenu: async () => {
    await openFirstBook()
    await unlockSettled()
    let copied = ''
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (value: string) => { copied = value } },
    })
    const row = document.querySelector<HTMLElement>('.motai-row[data-active="1"]')
    const more = row?.querySelector<HTMLElement>('.motai-row-more') ?? null
    expect('章行上有 ⋯', more !== null)
    const openMenu = async (): Promise<HTMLButtonElement[]> => {
      more?.click()
      await until(() => document.querySelector('.motai-menu') !== null, '章行菜单')
      return Array.from(document.querySelectorAll<HTMLButtonElement>('.motai-menu button'))
    }
    const clickItem = (label: string): void => {
      Array.from(document.querySelectorAll<HTMLButtonElement>('.motai-menu button'))
        .find((node) => (node.textContent ?? '').includes(label))
        ?.click()
    }

    const items = await openMenu()
    const labels = items.map((node) => (node.textContent ?? '').replace(/\s+/g, ' ').trim())
    expect(
      '菜单是那十项、顺序也对',
      labels.join('|') ===
        ['重命名', '上移', '下移', '移动到卷', '引用到会话', '导出', '复制路径', '复制相对路径', '在 Finder 中显示', '删除章节'].join('|'),
      labels.join(' / '),
    )
    expect(
      '每一项都带图标',
      items.length === 10 && items.every((node) => node.querySelector('svg') !== null),
      String(items.filter((node) => node.querySelector('svg') === null).length),
    )

    clickItem('复制相对路径')
    await until(() => copied.length > 0, '复制相对路径')
    const relative = copied
    expect('相对路径就是章在书里的位置', /^chapters\//.test(relative), relative)
    expect('复制后有提示', text().includes('已复制相对路径'))

    copied = ''
    await openMenu()
    clickItem('复制路径')
    await until(() => copied.length > 0, '复制路径')
    expect('绝对路径从根开始，指向同一个文件', copied.startsWith('/') && copied.endsWith(relative), copied)

    // 导出：导的是这一章，不是正在读的那一章（这里是同一章，但 chId 必须显式传）
    await openMenu()
    clickItem('导出')
    await until(() => calls.exportBook.length === 1, '导出这一章')
    const exported = calls.exportBook[0] as Record<string, unknown>
    expect(
      '导出针对这一章',
      exported.scope === 'chapter' && exported.chapterId === relative,
      JSON.stringify({ scope: exported.scope, chapterId: exported.chapterId }),
    )

    await openMenu()
    clickItem('在 Finder 中显示')
    await until(() => calls.reveal.length === 1, '在 Finder 中显示')
    expect(
      '「显示」把这一章交给宿主',
      (calls.reveal[0] as { path?: string }).path === relative,
      String((calls.reveal[0] as { path?: string }).path),
    )

    // 引用到会话只放进输入栏：不投递、不跑 Agent，等作者写完要求按发送。
    const sentBefore = calls.writeRequest.length
    await openMenu()
    clickItem('引用到会话')
    await until(() => document.querySelectorAll('.motai-quotes-row').length === 1, '引用进输入栏')
    expect('引用没有立刻发出去', calls.writeRequest.length === sentBefore, String(calls.writeRequest.length))
    expect('提示说明还要自己按发送', text().includes('写完要求'))

    await setInput('.motai-composer input', '看看这一章的节奏')
    await press('发送')
    await until(() => calls.writeRequest.length === sentBefore + 1, '发送带着引用')
    const sent = calls.writeRequest[calls.writeRequest.length - 1] as Record<string, unknown>
    const quotes = (sent.quotes ?? []) as Array<{ chapterId: string; text: string }>
    expect(
      '引用随这一条一起发出',
      quotes.length === 1 && quotes[0]?.chapterId === relative && (quotes[0]?.text ?? '').length > 0,
      JSON.stringify(quotes.map((quote) => quote.chapterId)),
    )
  },

  /** Agent hand-off: 续写 / 审稿 / 拟细纲 all deliver without leaving the page. */
  write: async () => {
    await openFirstBook()

    // 顶栏版本号显示的是「正在跑的这份代码」的 package.json 版本（宿主读它旁边的文件），
    // 不再是代码里写死的常量——发版 workflow 递增版本后，界面不用跟着改代码。
    const versionChip = document.querySelector('[data-motai-version]') as HTMLElement | null
    expect(
      '顶栏版本号等于 package.json 的版本',
      versionChip?.textContent?.includes(`v${__MOTAI_VERSION__}`) === true,
      `${versionChip?.textContent ?? 'missing'} / ${__MOTAI_VERSION__}`,
    )

    // 顶部的「制作」还没做完：页签禁用，悬浮和点击都要说明白，而且点了不切面。
    const makeTab = document.querySelector('[data-mode="make"]') as HTMLElement | null
    expect(
      '「制作」页签是禁用的',
      makeTab !== null && makeTab.getAttribute('aria-disabled') === 'true',
      makeTab?.getAttribute('aria-disabled') ?? 'missing',
    )
    makeTab?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, relatedTarget: document.body }))
    await until(() => document.querySelector('.motai-mode-hint') !== null, '制作页签的悬浮说明')
    expect(
      '悬浮说明写着「功能未完成」',
      (document.querySelector('.motai-mode-hint')?.textContent ?? '').includes('功能未完成'),
      document.querySelector('.motai-mode-hint')?.textContent ?? '',
    )
    makeTab?.click()
    await sleep(120)
    expect(
      '点「制作」不切面，仍在写作面',
      document.querySelector('.pr-root') === null && document.querySelector('.cm-content') !== null,
    )
    expect(
      '点完也留着说明',
      document.querySelector('.motai-mode-hint') !== null,
      String(document.querySelector('.motai-mode-hint') !== null),
    )

    // Action placement is part of the design: export ships the manuscript, so it
    // lives in the chapter tree; a chapter's own state is marked from its bar.
    // 预览是图标按钮：只有 aria-label，没有文字。
    // 输入栏绝对定位在正文栏底部：正文栏一旦按内容高度长，它就掉到屏幕外。
    const composer = document.querySelector('.motai-composer') as HTMLElement | null
    const composerBox = composer?.getBoundingClientRect()
    expect('输入栏在页面上', composer !== null)
    expect(
      '输入栏落在窗口里（不会被正文顶出屏幕）',
      composerBox !== undefined && composerBox.bottom <= window.innerHeight + 1 && composerBox.top >= 0,
      composerBox === undefined ? 'missing' : `${Math.round(composerBox.top)}–${Math.round(composerBox.bottom)} / ${window.innerHeight}`,
    )
    const preview = buttons().find((node) => node.getAttribute('aria-label') === '预览')
    const bar = preview?.parentElement
    expect('预览按钮是图标（没有文字）', (preview?.textContent ?? '').trim() === '')
    expect('预览按钮有名字', preview?.getAttribute('aria-label') === '预览')
    preview?.click()
    await until(() => document.querySelector('.motai-preview') !== null, '切到预览')
    const back = buttons().find((node) => node.getAttribute('aria-label') === '回到正文')
    expect('预览态按钮改为「回到正文」', back !== undefined)
    expect('预览态按钮带 aria-pressed', back?.getAttribute('aria-pressed') === 'true')
    back?.click()
    await until(() => document.querySelector('.motai-preview') === null, '回到正文')
    expect('再点回到正文', true)
    // 图标按钮没有文字，悬浮就得立刻说清楚它是干嘛的——原生 title 要等一秒。
    const search = buttons().find((node) => node.getAttribute('aria-label') === '搜索本书')
    expect('搜索按钮也没有原生 title', search?.getAttribute('title') === null)
    expect('预览按钮把说明交给自绘卡', preview?.getAttribute('title') === null)
    preview?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
    await until(() => document.querySelector('.motai-tip') !== null, '图标按钮的悬浮说明')
    const tipText = (): string => (document.querySelector('.motai-tip')?.textContent ?? '').trim()
    expect('说明写着「预览」和它干什么', tipText().includes('预览') && tipText().includes('并排'))
    const iconTip = document.querySelector('.motai-tip')?.getBoundingClientRect()
    const iconButton = preview?.getBoundingClientRect()
    expect(
      '说明画在按钮下方',
      iconTip !== undefined && iconButton !== undefined && iconTip.top >= iconButton.bottom,
    )
    expect(
      '说明没有越出窗口',
      iconTip !== undefined && iconTip.left >= 0 && iconTip.right <= window.innerWidth,
    )
    preview?.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body }))
    await until(() => document.querySelector('.motai-tip') === null, '移开就收起')
    // 按下就说明看懂了：卡片先收，免得盖住刚打开的东西。
    search?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
    await until(() => document.querySelector('.motai-tip') !== null, '搜索按钮的说明')
    expect('搜索按钮的说明带快捷键', tipText().includes('搜索本书') && tipText().includes('⌘⇧F'))
    search?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    await until(() => document.querySelector('.motai-tip') === null, '按下就收起说明')
    // 导出收在书名那一行的 ⋯ 里（和卷行的 ⋯ 同一列），点开才看得到那四项。
    const bookExport = Array.from(document.querySelectorAll('aside button')).find(
      (node) => node.getAttribute('aria-label') === '导出',
    ) as HTMLElement | undefined
    const settledInBar = Array.from(bar?.querySelectorAll('button') ?? []).some((node) =>
      ['标记完成', '改回草稿'].includes((node.textContent ?? '').trim()))
    expect('导出在左侧章节栏的 ⋯ 里', bookExport !== undefined)
    expect('这个 ⋯ 只有省略号，不占一整行按钮', (bookExport?.textContent ?? '').trim() === '⋯')

    // 导出只有这一个入口，而目录栏是可滚动的：2600 章的书滚起来有七万多个像素，
    // 书头一旦跟着滚走，导出就等于不存在。所以书头必须 sticky 在栏顶。
    const railHead = (bookExport?.closest('[data-motai-rail-head]') as HTMLElement | null) ?? null
    const rail = (railHead?.closest('aside') as HTMLElement | null) ?? null
    expect('导出收在目录栏顶部的书头里', railHead !== null && rail !== null)
    expect(
      '书头是 sticky 的',
      railHead !== null && getComputedStyle(railHead).position === 'sticky',
    )
    if (railHead !== null && rail !== null) {
      const railTop = Math.round(rail.getBoundingClientRect().top)
      const before = Math.round(railHead.getBoundingClientRect().top)
      const natural = rail.style.height
      rail.style.height = '140px'
      rail.scrollTop = 400
      await sleep(80)
      const scrolled = rail.scrollTop
      const after = Math.round(railHead.getBoundingClientRect().top)
      const stillVisible = bookExport.getBoundingClientRect().bottom > 0
      rail.style.height = natural
      rail.scrollTop = 0
      await sleep(80)
      expect('目录滚得动（测试前提）', scrolled > 0, String(scrolled))
      expect('目录滚动后书头贴着栏顶', after >= railTop - 1 && after <= railTop + 12, `${railTop} / ${before} → ${after}`)
      expect('目录滚动后导出 ⋯ 仍看得见', stillVisible)
    }
    bookExport?.click()
    // 浮层菜单要查 DOM：它有 position: absolute，`innerText` 不会把它算进页面文字。
    const menuItems = (): string[] =>
      Array.from(document.querySelectorAll('.motai-menu button'))
        .map((node) => (node.textContent ?? '').trim())
    await until(() => menuItems().includes('导出整书'), '导出菜单')
    expect('点 ⋯ 弹出导出菜单', true)
    expect(
      '菜单里有整书 / 本卷 / 本章 / EPUB',
      ['导出整书', '导出本卷', '导出本章', '整书 EPUB'].every((label) => menuItems().includes(label)),
    )
    bookExport?.click()
    await until(() => menuItems().length === 0, '导出菜单收起')
    expect('再点一次收起', true)
    // 状态收敛：章首一枚印，目录行只有定稿时的一行小字。
    expect('章头不再有「标记完成」按钮', settledInBar === false)
    expect('章头有定稿印', chapterSeal() !== undefined)
    expect('定稿印写着它做什么', chapterSeal()?.getAttribute('aria-label') === '继续编辑')
    expect('目录行上写着这一章的状态', rowState() === '定稿 ✓')
    // 两行卡片：第二行放字数 / 状态，⋯ 在第一行右端；草稿行没有徽章。
    const activeRow = document.querySelector('.motai-row[data-active="1"]')
    const rowMore = activeRow?.querySelector<HTMLElement>('.motai-row-more') ?? null
    const rowPill = activeRow?.querySelector<HTMLElement>('.motai-chapter-state') ?? null
    expect('行上有 ⋯ 与状态徽章', rowMore !== null && rowPill !== null)
    expect(
      '这两样不靠悬停才出现',
      rowMore !== null && rowPill !== null &&
        getComputedStyle(rowMore).opacity === '1' &&
        getComputedStyle(rowPill).opacity === '1',
    )
    const nameBox = activeRow?.querySelector('.motai-chapter-title')?.getBoundingClientRect()
    const pillBox = rowPill?.getBoundingClientRect()
    expect(
      '状态徽章在章名下面一行',
      nameBox !== undefined && pillBox !== undefined && pillBox.top >= nameBox.bottom - 1,
      nameBox === undefined || pillBox === undefined ? 'missing' : `${Math.round(nameBox.bottom)} / ${Math.round(pillBox.top)}`,
    )
    // ⋯ 的菜单要贴着这一行弹出来：原来它按文档流排在整卷章节之后，点一下屏里
    // 什么都不动（菜单在列表末尾）。菜单触发器也不再挂悬浮卡——那张卡正落在菜单
    // 该出现的位置，看着像「点了没反应」。
    expect('⋯ 没有悬浮卡（那里要弹菜单）', document.querySelector('.motai-tip') === null)
    rowMore?.click()
    await until(() => document.querySelector('.motai-menu') !== null, '章行菜单')
    const menuBox = document.querySelector('.motai-menu')?.getBoundingClientRect()
    const rowBox = activeRow?.getBoundingClientRect()
    expect(
      '章行菜单贴着这一行',
      menuBox !== undefined && rowBox !== undefined &&
        menuBox.top >= rowBox.top && menuBox.top <= rowBox.bottom + 40,
      menuBox === undefined || rowBox === undefined ? 'missing' : `${Math.round(menuBox.top)} / ${Math.round(rowBox.top)}–${Math.round(rowBox.bottom)}`,
    )
    rowMore?.click()
    await until(() => document.querySelector('.motai-menu') === null, '章行菜单收起')
    expect(
      '导出不再占正文上边',
      !Array.from(bar?.querySelectorAll('button') ?? []).some((node) =>
        (node.textContent ?? '').includes('导出')),
    )

    // 定稿章的「续写」叫「写下一章」：这一版已经交付，再写就写下一章去。
    expect('定稿章的按钮写着写下一章', byText('写下一章') !== undefined)
    expect('定稿章不再叫续写', byText('续写') === undefined)
    await unlockSettled()
    await until(() => byText('续写') !== undefined, '改回草稿后的续写按钮')
    expect('草稿行不再写状态', rowState() === '')
    expect('草稿章的按钮还是续写', true)

    await press('续写')
    await until(() => calls.writeRequest.length === 1, '续写请求')
    const first = calls.writeRequest[0] as Record<string, unknown>
    expect('续写投递到本书的会话', first.mode === 'continue' && first.bookId === 'b_0001')
    expect('续写请求带着当前章', String(first.chapterId).includes('ch-0001'))
    expect(
      '续写提示词说明了要做什么',
      String(first.instruction).includes('接着这一章的结尾往下写'),
    )
    // 回执标题写着属于哪一次动作：在跑时是「在跑 · 续写」，答完是「会话回执 · 续写」。
    await until(() => text().includes('会话回执 · 续写'), '续写回执行')
    expect('回执写明属于哪一次动作', true)
    // The answer comes back in place: no jump to the conversation.
    await until(() => text().includes('节奏可以'), '会话回执正文')
    expect('会话回答以内联回执显示', true)
    expect('投递后仍停留在本章', document.querySelectorAll('.cm-line').length > 3)

    await press('审稿')
    await until(() => text().includes('会话回执 · 审稿'), '审稿回执行')
    expect('审稿投递', calls.writeRequest[1]?.mode === 'review')
    expect(
      '审稿提示词要求只输出问题清单',
      String(calls.writeRequest[1]?.instruction).includes('只输出问题清单'),
    )

    await press('拟细纲')
    await until(() => text().includes('会话回执 · 拟细纲'), '细纲回执行')
    expect('拟细纲投递', calls.writeRequest[2]?.mode === 'beats')
    expect('三次投递按顺序到达', calls.writeRequest.length === 3)
  },

  /** Selection rewrite: the review card decides, and 采纳 is what writes. */
  rewrite: async () => {
    await openFirstBook()
    await unlockSettled()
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
    await until(() => document.querySelector('.motai-sel-tools') !== null, '选区浮条')
    const bar = document.querySelector('.motai-sel-tools') as HTMLElement
    expect('选中后在选区旁出现浮条', true)
    expect('浮条上是编辑 / 引用两个动作', (bar.textContent ?? '').includes('编辑') && (bar.textContent ?? '').includes('引用'))
    // 两个动作（编辑 / 引用）必须一行放下：宽度按估的固定值算时，按钮会被压窄、
    // 标签折成两行，字号越大越明显。
    const barButtons = Array.from(bar.querySelectorAll('button')).map((node) =>
      Math.round(node.getBoundingClientRect().height),
    )
    expect('浮条就是编辑 / 引用两个动作', barButtons.length === 2, String(barButtons.length))
    expect(
      '按钮文字不换行（高度一致且是一行）',
      new Set(barButtons).size === 1 && barButtons[0] <= 40,
      barButtons.join('/'),
    )
    const barBox = bar.getBoundingClientRect()
    const shellBox = (bar.parentElement as HTMLElement).getBoundingClientRect()
    expect(
      '浮条没有越出正文栏',
      barBox.right <= shellBox.right + 1 && barBox.left >= shellBox.left - 1,
      `${Math.round(barBox.left)}–${Math.round(barBox.right)} / ${Math.round(shellBox.left)}–${Math.round(shellBox.right)}`,
    )

    await press('编辑')
    await until(() => document.querySelector('.motai-sel-tools.edit input') !== null, '就地编辑卡')
    expect('点编辑就地给出指令框', true)
    // 焦点去了指令框，原生选区就没了：选中的那一段要靠编辑器自己的装饰继续亮着。
    expect(
      '指令框打开时选中的那一段还亮着',
      document.querySelectorAll('.cm-content .motai-hold').length > 0,
    )
    const cardInput = document.querySelector('.motai-sel-tools.edit input') as HTMLInputElement
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    setValue?.call(cardInput, '让这段更冷一点，别点破')
    cardInput.dispatchEvent(new Event('input', { bubbles: true }))
    cardInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    await until(() => calls.writeRequest.length === 1, '就地指令发出去')
    const request = calls.writeRequest[0] as Record<string, unknown>
    expect('就地指令走改写通道', request.mode === 'rewrite')
    expect('请求带着就地写的指令', String(request.instruction).includes('别点破'))
    expect('请求带着选中的原文', String(request.selection).length > 0)
    await until(() => document.querySelector('.motai-review') !== null, '改写建议卡片')
    expect('出现改写建议卡片', text().includes('改写建议'))
    // 结果出来、卡片摆着的时候，选中的那一段也还亮着：作者在决定它。
    expect('卡片摆着时选中的那段还亮着', document.querySelector('.cm-content .motai-hold') !== null)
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

    // 先把正文滚到别处（长章节的真实处境），采纳之后必须回到替换的那一段。
    const scrollBody = document.querySelector('.cm-scroller') as HTMLElement
    const maxScroll = Math.max(0, scrollBody.scrollHeight - scrollBody.clientHeight)
    scrollBody.scrollTop = maxScroll
    await sleep(60)
    await press('采纳并保存')
    await until(
      () => calls.saveChapter.some((call) => call.content.includes('雨停了七天')),
      '采纳后写盘',
    )
    const saved = calls.saveChapter.find((call) => call.content.includes('雨停了七天'))
    expect('采纳写入当前章', String(saved?.chapterId).includes('ch-0001'))

    // 采纳后：选中刚换上去的那一段，并把它带回视野里（之前会跳回章首）。
    await until(
      () => (document.querySelector('.cm-editor')?.getAttribute('data-motai-sel') ?? '0-0') !== '0-0',
      '替换后的选区',
    )
    const span = (document.querySelector('.cm-editor')?.getAttribute('data-motai-sel') ?? '0-0')
      .split('-')
      .map((part) => Number(part))
    expect(
      '采纳后选中了刚替换的那一段',
      span.length === 2 && (span[1] ?? 0) - (span[0] ?? 0) > 10,
      String(span.join('-')),
    )
    // CodeMirror 在下一拍测量时才真正滚动，所以等它把选区带回视野。
    const selectionVisible = (): boolean => {
      const box = document.querySelector('.cm-selectionBackground')?.getBoundingClientRect()
      const view = scrollBody.getBoundingClientRect()
      return box !== undefined && box.bottom >= view.top - 1 && box.top <= view.bottom + 1
    }
    await until(
      selectionVisible,
      `替换的那一段回到视野（scrollTop=${Math.round(scrollBody.scrollTop)} sel=${document.querySelector('.cm-editor')?.getAttribute('data-motai-sel')}）`,
    )
    expect('替换的那一段在视野里（不是跳回章首）', true)
    await until(() => text().includes('已采纳'), '采纳提示')
    expect('采纳后提示已保存并打快照', true)
    await until(() => document.querySelector('.motai-review') === null, '改写卡片收起')
    expect('采纳后改写卡片收起', true)
    // 正文变了就不该还挂着「完成」：目录行上的圆环自动变回空圈。
    await until(() => chapterSeal()?.getAttribute('aria-label') === '标记完成', '采纳后这一章退回草稿')
    expect('采纳改写后这一章自动退回草稿', rowState() === '')
  },

  /**
   * 暗色主题下的就地指令卡。
   *
   * 输入框的底色曾经写死成米白：浅色主题里好看，暗色主题里就是一块亮条，字和底
   * 几乎同色。这里量的是浏览器算出来的真实颜色，不是样式表里写了什么。
   */
  editDark: async () => {
    await openFirstBook()
    await unlockSettled()
    const editor = document.querySelector('.cm-content') as HTMLElement
    editor.focus()
    const key = (name: string, shift = false): void => {
      editor.dispatchEvent(
        new KeyboardEvent('keydown', { key: name, shiftKey: shift, bubbles: true, cancelable: true }),
      )
    }
    key('Home')
    key('Home', true)
    for (let index = 0; index < 16; index += 1) key('ArrowRight', true)
    await until(() => document.querySelector('.motai-sel-tools') !== null, '选区浮条')
    await press('编辑')
    await until(() => document.querySelector('.motai-sel-tools.edit input') !== null, '就地指令框')

    const input = document.querySelector('.motai-sel-tools.edit input') as HTMLInputElement
    const channels = (color: string): [number, number, number] => {
      const match = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(color)
      return match === null ? [0, 0, 0] : [Number(match[1]), Number(match[2]), Number(match[3])]
    }
    const luminance = (color: string): number => {
      const [r, g, b] = channels(color).map((value) => {
        const c = value / 255
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
      })
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    const contrast = (a: string, b: string): number => {
      const la = luminance(a)
      const lb = luminance(b)
      return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
    }

    const inputStyle = getComputedStyle(input)
    const background = inputStyle.backgroundColor
    const card = getComputedStyle(input.closest('.motai-sel-tools') as HTMLElement)
    expect('暗色下指令框是暗底', luminance(background) < 0.08, `${background} · L=${luminance(background).toFixed(3)}`)
    expect(
      '指令框和卡片同属一个深色系',
      luminance(background) <= luminance(card.backgroundColor) + 0.08,
      `${background} / 卡片 ${card.backgroundColor}`,
    )
    expect(
      '指令框里的字对比度够读',
      contrast(inputStyle.color, background) >= 4.5,
      `${inputStyle.color} on ${background} = ${contrast(inputStyle.color, background).toFixed(2)}`,
    )
    expect(
      '占位字在暗色下也看得见',
      contrast(getComputedStyle(input, '::placeholder').color, background) >= 2.2,
      `${getComputedStyle(input, '::placeholder').color} on ${background}`,
    )
    // 浅色主题同一块不该跟着变暗：这是“跟着主题走”，不是“一律刷黑”。
    document.body.removeAttribute('data-ds-dark-theme')
    await sleep(60)
    const light = getComputedStyle(input).backgroundColor
    expect('切回浅色主题，输入框回到浅底', luminance(light) > 0.6, `${light} · L=${luminance(light).toFixed(3)}`)
  },

  /**
   * 切去别的界面再回来，桌面上的东西要原样还在。
   *
   * 宿主切工作区会把面板整个卸载，回来时是一棵新的 React 树。这里用「回书架再进书」
   * 模拟同一次卸载/挂载：正在跑的改写、输入栏里打了一半的要求、选中的那一段，
   * 都要原封不动地回来。
   */
  deskRestore: async () => {
    await openFirstBook()
    await unlockSettled()
    const editor = document.querySelector('.cm-content') as HTMLElement
    editor.focus()
    const key = (name: string, shift = false): void => {
      editor.dispatchEvent(
        new KeyboardEvent('keydown', { key: name, shiftKey: shift, bubbles: true, cancelable: true }),
      )
    }
    key('Home')
    key('Home', true)
    for (let index = 0; index < 16; index += 1) key('ArrowRight', true)
    await until(() => document.querySelector('.motai-sel-tools') !== null, '选区浮条')
    await press('编辑')
    await until(() => document.querySelector('.motai-sel-tools.edit input') !== null, '就地指令框')
    const cardInput = document.querySelector('.motai-sel-tools.edit input') as HTMLInputElement
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    setValue?.call(cardInput, '让这段更冷一点')
    cardInput.dispatchEvent(new Event('input', { bubbles: true }))
    cardInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    await until(() => calls.writeRequest.length === 1, '改写请求投出去')

    // 请求在跑：这一句要一直亮着，这是作者正在等结果的那一段。
    expect('请求在跑时选中还亮着', document.querySelector('.cm-content .motai-hold') !== null)

    // 输入栏里打一半的要求，也要跟着一起被记住。
    setInput('.motai-composer input', '写要求：这一段再冷一点，别点破')
    await sleep(120)

    // 卸载一次再回来。
    await press('← 书架', true)
    await until(() => document.querySelectorAll('.motai-book').length === 3, '回到书架')
    await openFirstBook()

    expect(
      '回来后那条改写还在跑',
      text().includes('在跑') && text().includes('改写选中片段'),
      text().slice(0, 160),
    )
    const draft = document.querySelector('.motai-composer input') as HTMLInputElement | null
    expect(
      '输入栏里打了一半的要求还在',
      draft !== null && draft.value.includes('别点破'),
      draft?.value ?? '没有输入栏',
    )
    expect('选中的那一段还亮着', document.querySelector('.cm-content .motai-hold') !== null)

    // 放行：轮询在挂载后接着跑，前后对比卡片照常弹出来。
    releaseAnswer()
    await until(() => document.querySelector('.motai-review') !== null, '挂载后续上的回执')
    expect('回来之后答案照样落到卡片上', text().includes('改写建议'))
    expect(
      '卡片里的原文还是刚才选中的那句',
      (document.querySelector('.motai-review-col.before .motai-review-text')?.textContent ?? '').length > 0,
    )
  },

  /**
   * 引用：选中的原文进输入栏当上下文，✕ 能删，发送时随请求一起走。
   *
   * 引用不是改写对象——它跟着下一次动作交给会话，所以测试盯着 payload 里的 quotes，
   * 而不是正文有没有被改。
   */
  quote: async () => {
    await openFirstBook()
    // 引用进的是输入栏；这一章默认定稿态，先改回草稿，续写才写进本章。
    await unlockSettled()
    await until(() => byText('续写') !== undefined, '草稿章的续写按钮')
    const editor = document.querySelector('.cm-content') as HTMLElement
    editor.focus()
    const key = (name: string, shift = false, meta = false): void => {
      editor.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: name,
          shiftKey: shift,
          metaKey: meta,
          bubbles: true,
          cancelable: true,
        }),
      )
    }
    /** 从文档开头数起，兜住 skip 个字符后选 take 个：两次调用一定是同一段文字。 */
    const selectRange = async (skip: number, take: number): Promise<void> => {
      key('Home', false, true)
      for (let index = 0; index < skip; index += 1) key('ArrowRight')
      for (let index = 0; index < take; index += 1) key('ArrowRight', true)
      await until(() => document.querySelector('.motai-sel-tools') !== null, '选区浮条')
    }

    await selectRange(12, 12)
    // 选中后只有一层底色：保住的那一段由 .motai-hold 画，原生选区高亮必须停笔，
    // 否则两层叠起来会有深浅两条边（浅的那条还多出半个字宽）。
    const content = document.querySelector('.cm-content') as HTMLElement
    expect('选区有“保住”的标记', content.classList.contains('motai-holding'))
    const painted = getComputedStyle(content, '::selection').backgroundColor
    expect(
      '原生选区高亮已停笔（只剩一层底色）',
      painted === 'rgba(0, 0, 0, 0)' || painted === 'transparent',
      painted,
    )
    expect('保住的底色还在', document.querySelectorAll('.cm-content .motai-hold').length === 1)

    await press('引用')
    await until(() => document.querySelectorAll('.motai-quotes-row').length === 1, '引用条')
    expect('点引用把原文放进输入栏', true)
    expect('输入栏标着已引用 1 段', text().includes('已引用 1 段'))

    // 同一段再引一次不该出现两条。
    await selectRange(12, 12)
    await press('引用')
    await until(() => document.querySelectorAll('.motai-quotes-row').length === 1, '去重后的引用条')
    expect('同一段重复引用只算一条', true)

    await press('续写')
    await until(() => calls.writeRequest.length === 1, '带引用的续写请求')
    const first = calls.writeRequest[0] as Record<string, unknown>
    const quoted = first.quotes as Array<{ chapterId: string; text: string }> | undefined
    expect('请求带着引用片段', Array.isArray(quoted) && quoted.length === 1)
    expect('引用的章节对得上', String(quoted?.[0]?.chapterId).includes('ch-0001'))
    expect('引用的原文就是选中的那段', String(quoted?.[0]?.text).includes('雨'))

    // 引用是给“这一次动作”的上下文：发出去了就清空，免得下一次点击悄悄带上旧引用。
    await until(() => document.querySelectorAll('.motai-quotes-row').length === 0, '发送后引用条清空')
    expect('发送后引用条清空', true)

    // 换两段再各引一条，然后 ✕ 掉第一条。
    await selectRange(30, 6)
    await press('引用')
    await until(() => document.querySelectorAll('.motai-quotes-row').length === 1, '再引一段')
    await selectRange(44, 6)
    await press('引用')
    await until(() => document.querySelectorAll('.motai-quotes-row').length === 2, '两条引用')
    expect('可以再引一段', true)
    ;(document.querySelector('.motai-quotes-x') as HTMLButtonElement).click()
    await until(() => document.querySelectorAll('.motai-quotes-row').length === 1, '删掉一条引用')
    expect('✕ 删掉那一条', true)
  },

  /**
   * 发送：输入框里的字就是任务本身，而不是挂在「续写」后面的附注。
   *
   * 这一条盯着三件事：空输入不发送、回车等于发送、请求走 instruct 而不是 continue
   * （提示词里不能再出现「接着这一章的结尾往下写」，否则「优化」会被读成「往下写」）。
   */
  send: async () => {
    await openFirstBook()
    await unlockSettled()
    await until(() => byText('续写') !== undefined, '草稿章的续写按钮')

    const input = document.querySelector('.motai-composer input') as HTMLInputElement
    const send = buttons().find((node) => (node.textContent ?? '').trim() === '发送')
    expect('输入框旁边有发送按钮', send !== undefined)
    expect('没打字时发送是灰的', send?.disabled === true, String(send?.disabled))

    // 回车在空输入框里什么都不做。
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    await sleep(60)
    expect('空输入框回车不发送', calls.writeRequest.length === 0)

    setInput('.motai-composer input', '优化')
    await until(() => (buttons().find((node) => (node.textContent ?? '').trim() === '发送')?.disabled === false), '打了字之后发送可用')
    expect('打了字，发送变亮', true)

    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    await until(() => calls.writeRequest.length === 1, '回车发出的请求')
    const sent = calls.writeRequest[0] as Record<string, unknown>
    expect('发送走 instruct，不是续写', sent.mode === 'instruct')
    expect('作者的话就是任务', String(sent.instruction).includes('优化'))
    expect(
      '发送不夹带“接着往下写”',
      !String(sent.instruction).includes('接着这一章的结尾往下写'),
    )
    await until(() => text().includes('会话回执 · 按我的要求'), '发送回执行')
    expect('回执写明是按我的要求', true)
    await until(() => (document.querySelector('.motai-composer input') as HTMLInputElement).value === '', '发完清空输入框')
    expect('发完清空输入框', true)
  },

  /**
   * 会话被别的事情占着（比如有人在会话里聊天）：提示词进了会话的 inbox，
   * 这时不能挂着「在跑」骗人，要写成「等待中（会话在忙别的）」。
   */
  held: async () => {
    await openFirstBook()
    await unlockSettled()
    await until(() => byText('续写') !== undefined, '草稿章')
    await openComposer()
    await press('审稿')
    await until(() => calls.writeRequest.length === 1, '投出去')
    await until(() => text().includes('等待中 · 审稿'), '会话把它排在别人后面')
    expect('被别的事情挡着时不写「在跑」', text().includes('会话在忙别的'))
    releaseAnswer()
    await until(() => text().includes('会话回执 · 审稿'), '放行后拿到回执')
    expect('轮到自己后照常收回执', true)
  },

  /**
   * 队列：一个会话串行跑，排队必须看得见。
   *
   * 修的就是「点审稿却看到改写」：以前第二条提示词悄悄排进会话，回执取的是
   * 「最后一条回答」，于是新动作继承了上一条的答案。现在面板自己排队，一次只投
   * 一条，回执按 requestId 认领。
   */
  queue: async () => {
    await openFirstBook()
    await unlockSettled()
    await until(() => byText('续写') !== undefined, '草稿章')

    await openComposer()
    await press('审稿')
    await until(() => calls.writeRequest.length === 1, '第一条投出去')
    await until(() => text().includes('在跑 · 审稿'), '在跑的是审稿')
    expect('第一条在跑，标着名字', true)

    await press('拟细纲')
    await until(() => text().includes('等待中 · 拟细纲'), '第二条进队列')
    expect('第二条没有立刻投递', calls.writeRequest.length === 1, String(calls.writeRequest.length))
    expect('队列条说明什么时候发', text().includes('上一条答完就发'))

    // 还没投出去，可以撤下。
    ;(document.querySelector('.motai-queue-x') as HTMLButtonElement).click()
    await until(() => !text().includes('等待中 · 拟细纲'), '撤下后队列清空')
    expect('撤下后不补投', calls.writeRequest.length === 1)

    // 再排一条，然后放行第一条的答案。
    await press('拟细纲')
    await until(() => text().includes('等待中 · 拟细纲'), '重新排上')
    releaseAnswer()
    await until(() => text().includes('会话回执 · 审稿'), '第一条的回执')
    expect('回执只属于审稿这一条', !text().includes('会话回执 · 拟细纲'))
    await until(() => calls.writeRequest.length === 2, '第一条答完才投第二条')
    expect('第二条接着投出去', calls.writeRequest[1]?.mode === 'beats')
    releaseAnswer()
    await until(() => text().includes('会话回执 · 拟细纲'), '第二条的回执')
    expect('第二条的回执也只属于它自己', true)
  },

  /**
   * 书内搜索：⌘⇧F 打开、按章分组、回车跳到命中处、跳完收成细条。
   *
   * 重点不是「搜到了」，而是「跳准了」：列表里的第 2 处要落到第 2 处，
   * 跳完正文里那一段带高亮，细条上写着 2 / 3。
   */
  search: async () => {
    await openFirstBook()
    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'f', metaKey: true, shiftKey: true, bubbles: true, cancelable: true }),
    )
    await until(() => document.querySelector('.motai-search') !== null, '搜索面板')
    expect('⌘⇧F 打开全书搜索', true)

    setInput('.motai-search-query', '铜板')
    await until(() => calls.search.length === 1, '搜了一次')
    expect('查询投到 /search', String(calls.search[0]?.q) === '铜板')
    expect('默认只搜正文', calls.search[0]?.scope === 'body')
    await until(() => document.querySelectorAll('.motai-search-hit').length === 3, '三条命中')

    // ↓ 走一处，↵ 跳过去：第 2 条在下一章。
    const field = document.querySelector('.motai-search-query') as HTMLInputElement
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }))
    await sleep(80)
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    await until(() => document.querySelector('.motai-search.bar') !== null, '跳完收成细条')
    expect('跳过去之后面板收成一条细条', true)
    await until(() => text().includes('2 / 3'), '细条上写着位置')
    expect('细条写着第 2 / 3 处', true)
    await until(() => document.querySelectorAll('.cm-content .motai-match').length >= 1, '本章其余命中高亮')
    expect('正文里其余命中也标出来了', true)

    // 「全部」把列表叫回来，Esc 连高亮一起收掉。
    ;(document.querySelector('.motai-search-all') as HTMLButtonElement).click()
    await until(() => document.querySelector('.motai-search-list') !== null, '列表回来')
    expect('细条上的「全部」能回列表', true)
    ;(document.querySelector('.motai-search-query') as HTMLInputElement).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    )
    await until(() => document.querySelector('.motai-search') === null, 'Esc 关掉搜索')
    await until(() => document.querySelectorAll('.cm-content .motai-match').length === 0, '高亮撤掉')
    expect('关掉搜索后正文高亮一起撤掉', true)
  },

  /**
   * 写下一章：定稿章不再被续写追加，而是切到（必要时新建）下一章再写。
   *
   * 原来的坑：定稿章点续写，正文被追加 → 自动退回草稿，等于「完成」被按钮自己推翻。
   */
  next: async () => {
    await openFirstBook()
    await until(() => byText('写下一章') !== undefined, '定稿章的写下一章')
    expect('定稿章不给续写入口', byText('续写') === undefined)

    // 后面已经有没写完的章：切过去接着写，不新建文件。
    await press('写下一章')
    await until(() => calls.writeRequest.length === 1, '写下一章的请求')
    const asked = calls.writeRequest[0] as Record<string, unknown>
    expect('请求是续写', asked.mode === 'continue')
    expect('续写落到后面那一章，而不是刚才的定稿章', String(asked.chapterId).includes('ch-0002'))
    expect('后面已有草稿章时不新建文件', calls.createChapter.length === 0)
    await until(() => byText('续写') !== undefined, '切过去的那一章是草稿')
    expect('切过去的那一章是草稿，按钮回到续写', true)

    // 后面全定稿了：在卷末新建一章再写。
    const rowOf = (title: string): HTMLElement | undefined =>
      Array.from(document.querySelectorAll('.motai-row button')).find((node) =>
        (node.textContent ?? '').includes(title)) as HTMLElement | undefined
    rowOf('夜瘾')?.click()
    await until(() => text().includes('夜瘾'), '切到最后一章')
    await until(() => chapterSeal()?.getAttribute('aria-label') === '标记完成', '最后一章是草稿')
    await settleChapter()
    await until(() => byText('写下一章') !== undefined, '最后一章定稿')
    await press('写下一章')
    await until(() => calls.createChapter.length === 1, '新建一章')
    const created = calls.createChapter[0] as Record<string, unknown>
    expect('新建的章落在当前卷', String(created.volume).includes('vol-01'))
    await until(() => calls.writeRequest.length === 2, '新章上的续写请求')
    const second = calls.writeRequest[1] as Record<string, unknown>
    expect('续写发到新建的那一章', String(second.chapterId).includes('ch-0004'))
    await until(() => text().includes('已新建一章，正在写它'), '新建章的回执')
    expect('回执说明新建了一章', true)
  },

  /**
   * 「完成」= 这一版正文定稿，不是锁：可以随时改回草稿，标完成时要说清楚规则，
   * 否则正文一改、绿点自己掉了，看着像是标记丢了。
   */
  settle: async () => {
    await openFirstBook()
    await until(() => chapterSeal()?.getAttribute('aria-label') === '继续编辑', '这一章的完成态')
    expect('目录行上写着定稿', rowState() === '定稿 ✓')
    expect('章首定稿印按着完成态', chapterSeal()?.getAttribute('aria-pressed') === 'true')
    expect('目录行属性也写着完成', document.querySelector('.motai-row[data-active="1"]')?.getAttribute('data-status') === 'done')
    expect('章末出现定稿小注', document.querySelector('.motai-colophon-label')?.textContent === '定稿')

    await unlockSettled()
    await until(() => chapterSeal()?.getAttribute('aria-label') === '标记完成', '改回草稿后的草稿印')
    expect('草稿行不再有状态徽章', rowState() === '')
    expect('草稿章末不再有定稿小注', document.querySelector('.motai-colophon') === null)

    await settleChapter()
    await until(() => chapterSeal()?.getAttribute('aria-label') === '继续编辑', '回到完成态')
    await until(() => text().includes('已定稿：之后正文一改就自动退回草稿'), '定稿说明')
    expect('标完成时说明「正文一改就退回草稿」', true)

    // 定稿章默认是只读的：正文点不进去，上方写明要「继续编辑」，确认后退回草稿。
    const editable = (): string | null =>
      document.querySelector('.cm-content')?.getAttribute('contenteditable') ?? null
    expect('定稿章正文不可编辑', editable() === 'false', String(editable()))
    const seal = chapterSeal()
    seal?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
    await until(() => document.querySelector('.motai-tip') !== null, '定稿标的悬浮说明')
    expect(
      '章头那枚定稿标带着说明',
      (document.querySelector('.motai-tip')?.textContent ?? '').includes('已标记完成'),
    )
    seal?.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body }))
    await until(() => document.querySelector('.motai-tip') === null, '移开定稿标后说明收起')

    // 章末小注是第二个入口：点「继续编辑」也走同一张确认框。
    const colophonAction = document.querySelector<HTMLButtonElement>('.motai-colophon-action')
    expect('章末小注带着继续编辑', colophonAction?.textContent === '继续编辑')
    colophonAction?.click()
    await until(() => document.querySelector('[role="dialog"]') !== null, '章末小注的确认框')
    await pressDialog('取消')
    await until(() => document.querySelector('[role="dialog"]') === null, '取消章末小注')
    expect('取消后仍是定稿', chapterSeal()?.getAttribute('aria-pressed') === 'true')

    chapterSeal()?.click()
    await until(() => document.querySelector('[role="dialog"]') !== null, '继续编辑的确认框')
    expect('确认框写清后果', text().includes('退回草稿'))
    await pressDialog('继续编辑')
    await until(() => chapterSeal()?.getAttribute('aria-label') === '标记完成', '确认后退回草稿')
    expect('确认后可以编辑', editable() === 'true', String(editable()))
    expect('退回草稿也说了', text().includes('已退回草稿，可以编辑了'))

    // 「发送」走同一道门：定稿章里的要求先确认，确认后才发出去。
    await settleChapter()
    await setInput('.motai-composer input', '看看这一段的节奏')
    await press('发送')
    await until(() => document.querySelector('[role="dialog"]') !== null, '发送前的确认')
    expect('定稿章的要求没有直接发出', calls.writeRequest.length === 0, String(calls.writeRequest.length))
    await pressDialog('继续编辑')
    await until(() => calls.writeRequest.length === 1, '确认后才发出去')
    expect('确认后这一章退回草稿', rowState() === '')
  },

  /**
   * The Agent writes the open chapter (the panel's poll adopts the file): a settled
   * chapter must reopen, and the receipt has to say so instead of a bare "已同步".
   */
  sync: async () => {
    await openFirstBook()
    await until(() => chapterSeal()?.getAttribute('aria-label') === '继续编辑', '进来时这一章是完成态')
    // 定稿章不会被「续写」追加（那会写下一章），要改它得按作者的要求明说。
    await setInput('.motai-composer input', '把结尾再压低一点')
    await press('发送')
    // 定稿章的新规矩：先把这一章退回草稿，确认后才把要求投出去。
    await until(() => document.querySelector('[role="dialog"]') !== null, '定稿章的确认框')
    expect('定稿章的要求没有偷偷发出去', calls.writeRequest.length === 0)
    await pressDialog('继续编辑')
    await until(() => calls.writeRequest.length === 1, '确认后才投递')
    // 作者已经亲手把这一章退回草稿，所以回执不再需要写「退回草稿」——会话改完的
    // 正文照常被采纳，状态仍是草稿。
    await until(() => text().includes('她把灯芯剪短了一寸'), '会话改的正文被采纳')
    expect('确认后退回草稿、会话改的正文照常采纳', rowState() === '')
    await until(() => chapterSeal()?.getAttribute('aria-label') === '标记完成', '草稿印仍是草稿')
    expect('没有倒退成"哪本书"的错误', !text().includes('加载失败'))
  },

  /**
   * Library operations from Settings: change the root, export a package, import a
   * backup with one conflict replaced. The transport is fake; every assertion is
   * against the dialog the real component rendered.
   */
  library: async () => {
    await until(() => document.querySelectorAll('.motai-book').length === 3, '书架')
    await press('设置')
    await until(() => text().includes('书库根目录'), '设置页的书库一节')
    expect('设置页显示当前书库', text().includes('/Users/liupeng/Documents/MoTai'))
    expect('显示来源', text().includes('自定义位置'))
    expect('有更改、导出、导入三个出口', ['更改', '导出书库', '导入书库'].every((label) => byText(label) !== undefined))

    // Change root through the native picker and the debounced check.
    await press('更改')
    await until(() => document.querySelector('[role="dialog"]') !== null, '更改书库弹窗')
    await pressDialog('浏览…')
    await until(() => byExact('更改书库') !== undefined && byExact('更改书库')?.disabled === false, '检查完成')
    expect('空目录的检查结论', text().includes('空文件夹'))
    await pressDialog('更改书库')
    await until(() => calls.librarySwitch.length === 1, '切换书库请求')
    expect('切换请求带确认与创建标记', calls.librarySwitch[0]?.confirm === false)
    await until(() => document.querySelector('[role="dialog"]') === null, '切换后弹窗关闭')
    expect('设置页跟进新根目录', text().includes('/tmp/MoTai-2'))

    // Export through the folder picker.
    await press('导出书库')
    await until(() => document.querySelector('[role="dialog"]') !== null, '导出弹窗')
    await pressDialog('选择文件夹…')
    await until(
      () => (document.querySelector('[role="dialog"] input') as HTMLInputElement | null)?.value === '/tmp/MoTai-2',
      '导出目录已填入',
    )
    await pressDialog('导出')
    await until(() => calls.libraryExport.length === 1, '导出请求')
    await until(() => text().includes('已导出'), '导出完成')
    expect('导出显示实际路径', text().includes('/tmp/MoTai-2/MoTai-'))
    await pressDialog('关闭')

    // Import: one new book is selected by default, the conflicting one needs a
    // replace checkbox before it can be submitted.
    await press('导入书库')
    await until(() => document.querySelector('[role="dialog"]') !== null, '导入弹窗')
    const input = document.querySelector<HTMLInputElement>('input[type="file"][accept*="zip"]')
    expect('导入弹窗有 zip 文件输入', input !== null)
    const file = new File([new Uint8Array([80, 75, 3, 4])], 'backup.zip', { type: 'application/zip' })
    const transfer = new DataTransfer()
    transfer.items.add(file)
    if (input) {
      input.files = transfer.files
      input.dispatchEvent(new Event('change', { bubbles: true }))
    }
    await until(() => document.querySelectorAll('.motai-lib-import-row').length === 3, '预览表')
    expect('新书默认勾选', (document.querySelector('.motai-lib-import-row[data-book-id="b_new"] input') as HTMLInputElement | null)?.checked === true)
    expect('冲突书默认不勾选', (document.querySelector('.motai-lib-import-row[data-book-id="b_old"] input') as HTMLInputElement | null)?.checked === false)
    expect('忙书不可选', (document.querySelector('.motai-lib-import-row[data-book-id="b_busy"] input') as HTMLInputElement | null)?.disabled === true)

    const oldRow = document.querySelector<HTMLElement>('.motai-lib-import-row[data-book-id="b_old"]')
    oldRow?.querySelector<HTMLInputElement>('input[type="checkbox"]')?.click()
    await until(() => oldRow?.querySelectorAll('input[type="checkbox"]').length === 2, '冲突行的替换勾选')
    oldRow?.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')[1]?.click()
    await pressDialog('导入选中的书')
    await until(() => calls.libraryImport.length === 1, '导入请求')
    expect('导入只提交勾选的书', (calls.libraryImport[0].import as string[]).sort().join(',') === 'b_new,b_old')
    expect('替换集合包含冲突书', (calls.libraryImport[0].replace as string[]).includes('b_old'))
    await until(() => text().includes('导入结果'), '导入结果')
    expect('显示回收站路径', text().includes('/tmp/MoTai-trash/'))
    await pressDialog('刷新书架')
    await until(() => document.querySelector('[role="dialog"]') === null, '结果后关闭')
    await press('← 书架', true)
    await until(() => document.querySelectorAll('.motai-book').length === 3, '回到书架')
    expect('书库操作后能回到书架', true)
  },

  /** Settings round trip: open from the shelf, save, and come back. */
  settings: async () => {
    await until(() => document.querySelectorAll('.motai-book').length === 3, '书架')
    await press('设置')
    await until(() => document.querySelector('.motai-settings-grid') !== null, '设置页')
    expect('从书架进入设置', true)
    expect('设置页有返回书架的入口', byExact('← 书架') !== undefined)

    // Wide panel: the cards use the whole page in two columns instead of a narrow strip.
    const rect = (selector: string): DOMRect | null =>
      document.querySelector(selector)?.getBoundingClientRect() ?? null
    const general = rect('.motai-settings-general')
    const model = rect('.motai-settings-model')
    const grid = document.querySelector('.motai-settings-grid') as HTMLElement | null
    expect('通用与模型设置并排', general !== null && model !== null && Math.abs(general.top - model.top) <= 2)
    expect('两栏一左一右', general !== null && model !== null && model.left >= general.right - 0.5)
    expect('设置内容用上页面宽度', grid !== null && grid.clientWidth > 900, `${grid?.clientWidth ?? 0}`)
    expect('恢复默认之类的控件仍可见', byExact('恢复默认') !== undefined)

    // 版本卡里的两个外链入口：各一枚图标、指向公开地址、新页签打开，不摆一长串 URL。
    const repo = document.querySelector<HTMLAnchorElement>('a.motai-pkg-link[aria-label="Git 源码"]')
    expect('设置页有 Git 源码入口', repo !== null)
    expect('源码入口指向仓库', repo?.href === 'https://github.com/pengwow/MoTai', repo?.href)
    expect('源码入口在新页签打开', repo?.target === '_blank', repo?.target)
    expect(
      '源码入口只显示图标',
      (repo?.textContent ?? '').trim().length === 0 && repo?.querySelector('svg') !== null,
    )
    expect('源码入口有可读的名字', repo?.getAttribute('aria-label') === 'Git 源码')
    repo?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
    await until(() => document.querySelector('.motai-tip') !== null, '源码按钮的悬浮说明')
    expect(
      '悬浮说明说清是 GitHub',
      (document.querySelector('.motai-tip')?.textContent ?? '').includes('Git 源码') &&
        (document.querySelector('.motai-tip')?.textContent ?? '').includes('GitHub'),
    )
    repo?.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }))

    // 源码旁边还有 npm 入口：包发布在 npm 上，读者不必去仓库里翻安装方式。
    const npm = document.querySelector<HTMLAnchorElement>('a.motai-pkg-link[aria-label="npm 包"]')
    expect('设置页有 npm 入口', npm !== null)
    expect('npm 入口指向包页面', npm?.href === 'https://www.npmjs.com/package/dsh-motai', npm?.href)
    expect('npm 入口在新页签打开', npm?.target === '_blank', npm?.target)
    expect(
      'npm 入口只显示图标',
      npm?.querySelector('svg') !== null && !(npm?.textContent ?? '').includes('http'),
    )
    expect(
      '两个外链入口并排',
      repo !== null && npm !== null && Math.abs(repo.getBoundingClientRect().top - npm.getBoundingClientRect().top) <= 1,
    )
    npm?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
    await until(
      () => (document.querySelector('.motai-tip')?.textContent ?? '').includes('npm 包'),
      'npm 按钮的悬浮说明',
    )
    expect(
      '悬浮说明说清是 npm',
      (document.querySelector('.motai-tip')?.textContent ?? '').includes('npm 包') &&
        (document.querySelector('.motai-tip')?.textContent ?? '').includes('npm 包页面'),
    )
    npm?.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }))

    // 设置页没有「保存设置」按钮，也没有「已保存」之类的提示：改完自己存。
    expect('没有保存按钮', byExact('保存设置') === undefined)
    const modelText = (): string => document.querySelector('.motai-settings-model')?.textContent ?? ''
    expect(
      '没有保存状态提示',
      !modelText().includes('改动自动保存') &&
        !modelText().includes('保存中') &&
        !modelText().includes('已保存'),
      modelText().slice(-30),
    )
    const autosaveBox = document.querySelectorAll<HTMLInputElement>('.motai-settings-model input')[0]
    expect('自动保存间隔就在设置里', autosaveBox !== undefined && autosaveBox.value === '800')
    autosaveBox?.focus()
    setInput('.motai-settings-model input', '900')
    autosaveBox?.blur()
    await until(
      () => calls.saveSettings.some((item) => item.autosaveMs === 900),
      '改完自动保存',
    )
    expect('改完自动保存', true)
    await until(
      () => (document.querySelectorAll<HTMLInputElement>('.motai-settings-model input')[0]?.value ?? '') === '900',
      '保存后输入框保留新值',
    )
    expect('保存后输入框保留新值', true)

    // 下拉、勾选这些控件不用等失焦：改完停一下就存。
    const perTurn = document.querySelector<HTMLInputElement>(
      '.motai-settings-model input[type="checkbox"]',
    )
    const perTurnBefore = perTurn?.checked
    perTurn?.click()
    await until(
      () => calls.saveSettings.some((item) => item.snapshotPerTurn === !perTurnBefore),
      '勾选后自动保存',
    )
    expect('勾选后自动保存', perTurn?.checked === !perTurnBefore)

    // 离开再回来，存下的值还在（不是只在内存里改了个 state）。
    await press('← 书架', true)
    await until(() => document.querySelectorAll('.motai-book').length === 3, '回到书架')
    await press('设置')
    await until(() => document.querySelector('.motai-settings-grid') !== null, '再次进入设置')
    await until(
      () => (document.querySelectorAll<HTMLInputElement>('.motai-settings-model input')[0]?.value ?? '') === '900',
      '回到设置页仍是 900',
    )
    expect('自动保存的值离开再回来还在', true)

    await press('← 书架', true)
    await until(() => document.querySelectorAll('.motai-book').length === 3, '回到书架')
    expect('设置页返回书架', true)
  },

  /**
   * 通用 survives a refresh: change the type controls, reload the page for real, and
   * assert the panel comes back with the stored preference already applied — this is
   * the "换浏览器/重启后还在" promise, which no single-page flow can check.
   */
  appearanceReload: async () => {
    await until(() => document.querySelectorAll('.motai-book').length === 3, '书架')
    const rootVar = (name: string): string => rootNode().style.getPropertyValue(name).trim()

    if (reloadPhase() === '1') {
      expect('刷新后根字号还是 17px', getComputedStyle(rootNode()).fontSize === '17px', getComputedStyle(rootNode()).fontSize)
      expect('刷新后界面字体还是宋体', rootVar('--mt-ui-font').includes('Songti'), rootVar('--mt-ui-font'))
      expect('刷新后阅读字体还是楷体', rootVar('--mt-reading-font').includes('Kaiti'), rootVar('--mt-reading-font'))
      expect('刷新后阅读字号还是 22', rootVar('--mt-body') === '22px', rootVar('--mt-body'))
      await press('设置')
      await until(() => document.querySelector('.motai-settings-grid') !== null, '设置页')
      expect('刷新后设置页仍标着特大', inGroup('界面文字', '特大')?.getAttribute('aria-pressed') === 'true')
      expect(
        '刷新后滑杆还停在 22',
        (document.querySelector('.motai-appearance-range input') as HTMLInputElement).value === '22',
      )
      try {
        localStorage.removeItem(RELOAD_MARK)
      } catch {
        // The marker only matters to this flow.
      }
      expect('外观偏好刷新后还在', true)
      return
    }

    await press('设置')
    await until(() => document.querySelector('.motai-settings-grid') !== null, '设置页')
    await pressIn('界面文字', '特大')
    await pressIn('界面字体', '宋体')
    await pressIn('阅读字体', '楷体')
    setInput('.motai-appearance-range input', '22')
    await until(() => rootVar('--mt-ui-size') === '17px', '根字号 17px')
    try {
      localStorage.setItem(RELOAD_MARK, '1')
    } catch {
      // Without a marker the second load starts clean and the flow fails loudly below.
    }
    window.location.reload()
  },

  /**
   * 通用 at 特大 (17px): every UI face is now a multiple of the root size, so the
   * pages a writer actually uses have to survive the largest step without clipping
   * a button label or scrolling sideways.
   */
  xlarge: async () => {
    await until(() => document.querySelectorAll('.motai-book').length === 3, '书架')
    expect('特大档根字号 17px', getComputedStyle(rootNode()).fontSize === '17px', getComputedStyle(rootNode()).fontSize)
    expectNoOverflow('书架')
    expect('书架按钮文字没被裁', clippedButtons().length === 0, clippedButtons().join(' / '))

    await openFirstBook()
    expectNoOverflow('项目页')
    expect('项目页按钮文字没被裁', clippedButtons().length === 0, clippedButtons().join(' / '))

    ;(document.querySelector('.motai-menu-trigger') as HTMLElement).click()
    await until(() => byExact('发布台…') !== undefined, '发布台菜单项')
    await press('发布台…', true)
    await until(() => document.querySelectorAll('.pub-row').length === 3, '发布台加载完')
    expectNoOverflow('发布台', document.querySelector('.pub-card') as HTMLElement)
    expect('发布台按钮文字没被裁', clippedButtons().length === 0, clippedButtons().join(' / '))
    ;(document.querySelector('.pub-close') as HTMLButtonElement).click()
    await until(() => document.querySelector('.pub-card') === null, '关闭发布台')

    await press('← 书架', true)
    await until(() => document.querySelectorAll('.motai-book').length === 3, '回书架')
    await press('设置')
    await until(() => document.querySelector('.motai-settings-grid') !== null, '设置页')
    expectNoOverflow('设置页')
    expect('设置页按钮文字没被裁', clippedButtons().length === 0, clippedButtons().join(' / '))
    const rows = document.querySelectorAll('.motai-appearance-seg')
    expect('分段控件还在', rows.length >= 5, `${rows.length}`)
    await press('← 书架', true)
    await until(() => document.querySelectorAll('.motai-book').length === 3, '离开设置')
    expect('特大档能走完书架、项目页、发布台、设置', true)
  },

  /**
   * 特大 on the layered book, whose rail is the densest chrome in the panel: the
   * analysis result is the widest document surface, and its row-level compare is the
   * widest state of that surface.
   */
  xlargeLayers: async () => {
    await openFirstBook()
    expectNoOverflow('分层项目页')
    expect('分层项目页按钮文字没被裁', clippedButtons().length === 0, clippedButtons().join(' / '))
    for (const tab of ['设定', '人物', '情节', '细纲', '状态', '版本']) {
      expect(`特大档的页签还在「${tab}」`, byExact(tab) !== undefined)
    }

    await press('人物', true)
    await until(() => text().includes('识别结果'), '识别结果页')
    expect('侧栏页签条换成横排', document.querySelectorAll('.motai-rail-tabs button').length >= 6)
    expectNoOverflow('识别结果页', document.querySelector('.motai-rail') as HTMLElement)
    expect('识别结果页按钮文字没被裁', clippedButtons().length === 0, clippedButtons().join(' / '))

    await press('看对照', true)
    await until(() => text().includes('江烬'), '行级对照')
    expectNoOverflow('行级对照')
    expect('行级对照按钮文字没被裁', clippedButtons().length === 0, clippedButtons().join(' / '))
  },

  /**
   * Settings → 通用: the device-local typography controls.
   *
   * The point of the flow is that a preference *reaches the page*: UI size is a root
   * font-size multiplier, reading settings are CSS variables on the panel root, the
   * reading ones also have to reach the editor, everything persists to localStorage,
   * and 恢复默认 puts both the page and the stored value back.
   */
  appearance: async () => {
    await until(() => document.querySelectorAll('.motai-book').length === 3, '书架')
    /** 书架上第一本书现在多宽：卡片大小是网格给的一格，量它才知道设置有没有生效。 */
    const shelfCard = (): number =>
      document.querySelector<HTMLElement>('.motai-book')?.getBoundingClientRect().width ?? 0
    const defaultCard = shelfCard()
    expect('书架上的书本来就有固定大小', defaultCard > 100, `${defaultCard.toFixed(1)}px`)
    await press('设置')
    await until(() => text().includes('这些只影响这台机器上的墨台界面'), '通用设置')
    expect('设置页最上面是通用', byExact('恢复默认') !== undefined)

    const root = (): HTMLElement => document.querySelector('.motai-root') as HTMLElement
    const cssVar = (name: string): string => root().style.getPropertyValue(name).trim()
    const sample = (): HTMLElement =>
      document.querySelector('.motai-appearance-sample .motai-prose') as HTMLElement
    /** 示例里那张「纸」：宽度就是版心，量它才知道设置有没有落到示例上。 */
    const page = (): HTMLElement =>
      document.querySelector('.motai-appearance-page') as HTMLElement
    const pageSize = (): { w: number; h: number } => {
      const rect = page().getBoundingClientRect()
      return { w: rect.width, h: rect.height }
    }
    /** 示例里**看起来**多大：计算字号 × 纸的缩放比（纸可能被 zoom 缩过）。 */
    const paintedFont = (): number => {
      const paper = page()
      const zoom = paper.getBoundingClientRect().width / paper.offsetWidth
      return parseFloat(getComputedStyle(sample()).fontSize) * zoom
    }
    const stored = (): Record<string, unknown> =>
      JSON.parse(localStorage.getItem('motai.appearance.v1') ?? '{}') as Record<string, unknown>

    expect('默认界面字号 14px', cssVar('--mt-ui-size') === '14px', cssVar('--mt-ui-size'))
    expect('默认正文 17.5px', cssVar('--mt-body') === '17.5px', cssVar('--mt-body'))
    expect('默认版心 34.5em', cssVar('--mt-measure') === '34.5em', cssVar('--mt-measure'))
    expect('默认行高 2.05', cssVar('--mt-lh') === '2.05', cssVar('--mt-lh'))
    expect('默认书架大小 100%', cssVar('--mt-shelf-scale') === '1', cssVar('--mt-shelf-scale'))

    // 界面字号：只放大界面，正文不动。
    await pressIn('界面文字', '特大')
    await until(() => cssVar('--mt-ui-size') === '17px', '根字号跟着变')
    expect('根元素字号就是界面字号', getComputedStyle(root()).fontSize === '17px', getComputedStyle(root()).fontSize)
    expect('正文不随界面字号变', cssVar('--mt-body') === '17.5px', cssVar('--mt-body'))
    const heading = Array.from(document.querySelectorAll('.motai-root span')).find(
      (node) => (node.textContent ?? '').trim() === '通用',
    ) as HTMLElement | undefined
    expect(
      '界面字号落到标题上',
      heading !== undefined && getComputedStyle(heading).fontSize === '17px',
      heading === undefined ? '没有标题' : getComputedStyle(heading).fontSize,
    )
    // 选中的那一档必须看得出来：底下的 `button` 自带内联底色，只写 CSS 规则会被压住。
    const onChip = inGroup('界面文字', '特大')
    const offChip = inGroup('界面文字', '小')
    const onPaint = onChip === undefined ? null : getComputedStyle(onChip)
    const offPaint = offChip === undefined ? null : getComputedStyle(offChip)
    expect(
      '选中的档位有可见底色',
      onPaint !== null && offPaint !== null && onPaint.backgroundColor !== offPaint.backgroundColor,
      `${onPaint?.backgroundColor} / ${offPaint?.backgroundColor}`,
    )
    expect(
      '选中档位的字色也换掉',
      onPaint !== null && offPaint !== null && onPaint.color !== offPaint.color,
      `${onPaint?.color} / ${offPaint?.color}`,
    )
    expect('特大不撑破页面', root().scrollWidth <= root().clientWidth + 1, `${root().scrollWidth}/${root().clientWidth}`)
    expect(
      '特大不产生横向滚动',
      document.documentElement.scrollWidth <= window.innerWidth,
      `${document.documentElement.scrollWidth}/${window.innerWidth}`,
    )

    // 书架卡片大小：一根独立滑杆，直接改根上的倍数，书架上每一格跟着这一格走。
    expect('通用里有书架大小的滑杆', document.querySelector('.motai-shelf-range input') !== null)
    expect(
      '滑杆一开始停在 100%',
      (document.querySelector('.motai-shelf-range input') as HTMLInputElement).value === '100',
      (document.querySelector('.motai-shelf-range input') as HTMLInputElement)?.value,
    )
    setInput('.motai-shelf-range input', '160')
    await until(() => cssVar('--mt-shelf-scale') === '1.6', '书架放大到 160%')
    expect('旁边写着百分比', text().includes('160%'))

    // 界面字体：根元素换字体栈。
    await pressIn('界面字体', '宋体')
    await until(() => cssVar('--mt-ui-font').includes('Songti'), '界面字体换成宋体')
    expect(
      '界面字体真的作用在根上',
      getComputedStyle(root()).fontFamily.includes('Songti'),
      getComputedStyle(root()).fontFamily,
    )

    // 阅读字体 / 字号 / 行高 / 版心：示例段落就是阅读样式本身。
    await pressIn('阅读字体', '楷体')
    await until(() => getComputedStyle(sample()).fontFamily.includes('Kaiti'), '示例换成楷体')
    expect('阅读字体只影响阅读样式', !getComputedStyle(root()).fontFamily.includes('Kaiti'))
    setInput('.motai-appearance-range input', '22')
    await until(() => cssVar('--mt-body') === '22px', '正文变成 22px')
    expect('字号数字跟着输入', text().includes('22.0 px'))
    const sampleSize = getComputedStyle(sample()).fontSize
    expect('示例段落用阅读字号', sampleSize === '22px', sampleSize)
    await pressIn('阅读行高', '宽松')
    await until(() => cssVar('--mt-lh') === '2.3', '行高变宽松')
    expect(
      '示例行高真的变大',
      Math.abs(parseFloat(getComputedStyle(sample()).lineHeight) - 22 * 2.3) < 0.5,
      getComputedStyle(sample()).lineHeight,
    )
    await pressIn('版心宽度', '宽')
    await until(() => cssVar('--mt-measure') === '40em', '版心变宽')
    expect(
      '示例纸宽按 40em × 默认字号算',
      Math.abs(parseFloat(getComputedStyle(page()).width) - 17.5 * 40) < 1,
      getComputedStyle(page()).width,
    )
    // 示例按真实字号排，屏幕上看到的字必须和书里一样大（缩放比为 1 时）。
    expect(
      '示例与正文同字号',
      Math.abs(paintedFont() - 22) < 0.2,
      `${paintedFont().toFixed(2)} / 22`,
    )
    // 示例跨两栏放：半栏塞不下一张 700px 的纸，字就只好跟着缩小。
    const previewCard = document.querySelector('.motai-settings-preview') as HTMLElement | null
    const generalCard = document.querySelector('.motai-settings-general') as HTMLElement | null
    expect('示例自占整页宽的一行', previewCard !== null && generalCard !== null)
    expect(
      '示例那一行比半栏宽',
      previewCard !== null && generalCard !== null &&
        previewCard.clientWidth > generalCard.clientWidth + 100,
      `${previewCard?.clientWidth ?? 0} / ${generalCard?.clientWidth ?? 0}`,
    )
    const zoomOf = (): number => page().getBoundingClientRect().width / page().offsetWidth
    expect('放得下时示例不缩放', Math.abs(zoomOf() - 1) < 0.01, zoomOf().toFixed(3))
    const sampleWidth = (): number => sample().getBoundingClientRect().width
    const wideWidth = sampleWidth()
    await pressIn('版心宽度', '窄')
    await until(() => cssVar('--mt-measure') === '31em', '版心变窄')
    const narrowWidth = sampleWidth()
    expect(
      '切到窄档，示例真的变窄（比例约 31/40）',
      Math.abs(narrowWidth / wideWidth - 31 / 40) < 0.03 && narrowWidth < wideWidth - 20,
      `${narrowWidth} / ${wideWidth}`,
    )
    await pressIn('版心宽度', '宽')
    await until(() => cssVar('--mt-measure') === '40em', '版心切回宽')

    // 字号、行高、缩进也必须落到示例上。以前缩放比是「栏宽 ÷（40em × 当前字号）」，
    // 字号一变缩放比就反向变，两者相乘相消：拖字号示例纹丝不动。现在纸宽只跟版心走，
    // 拖字号时**框不动、字变大**。
    const at22 = { w: pageSize().w, font: paintedFont() }
    setInput('.motai-appearance-range input', '15')
    await until(() => cssVar('--mt-body') === '15px', '正文变成 15px')
    const at15 = { w: pageSize().w, font: paintedFont() }
    expect(
      '拖小字号，示例框的大小不动',
      Math.abs(at15.w - at22.w) < 1,
      `${at15.w.toFixed(1)} / ${at22.w.toFixed(1)}`,
    )
    expect(
      '拖小字号，示例里的字跟着变小（15px 就是 15px）',
      Math.abs(at15.font - 15) < 0.2 && Math.abs(at22.font - 22) < 0.2,
      `${at15.font.toFixed(2)} / ${at22.font.toFixed(2)}`,
    )
    setInput('.motai-appearance-range input', '22')
    await until(() => cssVar('--mt-body') === '22px', '正文回到 22px')
    expect(
      '拖回大字号，字和框都回原位',
      Math.abs(pageSize().w - at22.w) < 1 && Math.abs(paintedFont() - at22.font) < 0.2,
      `${pageSize().w.toFixed(1)} / ${paintedFont().toFixed(1)}`,
    )

    await pressIn('阅读行高', '紧凑')
    await until(() => cssVar('--mt-lh') === '1.8', '行高变紧凑')
    const tight = pageSize().h
    await pressIn('阅读行高', '宽松')
    await until(() => cssVar('--mt-lh') === '2.3', '行高变宽松')
    const loose = pageSize().h
    expect('行高宽松时示例真的变高', loose > tight * 1.1, `${tight.toFixed(1)} -> ${loose.toFixed(1)}`)

    const paragraph = sample().querySelector('p') as HTMLElement
    expect(
      '示例首行缩进两个字号',
      getComputedStyle(paragraph).textIndent === '44px',
      getComputedStyle(paragraph).textIndent,
    )
    const indentBox = document.querySelector<HTMLInputElement>(
      'input[aria-label="自动首行缩进"]',
    )
    indentBox?.click()
    await until(() => cssVar('--mt-indent') === '0', '关掉首行缩进')
    expect(
      '关掉缩进，示例的行首真的顶格',
      getComputedStyle(paragraph).textIndent === '0px',
      getComputedStyle(paragraph).textIndent,
    )
    indentBox?.click()
    await until(() => cssVar('--mt-indent') === '2em', '打开首行缩进')

    // 界面字体 / 界面字号只动界面，不该动阅读示例（示例跟的是阅读设置）。
    const beforeUi = { w: pageSize().w, font: getComputedStyle(sample()).fontFamily }
    await pressIn('界面文字', '小')
    await until(() => cssVar('--mt-ui-size') === '13px', '界面字号变小')
    expect(
      '界面字号不改阅读示例',
      Math.abs(pageSize().w - beforeUi.w) < 1 && getComputedStyle(sample()).fontFamily === beforeUi.font,
      `${pageSize().w.toFixed(1)} / ${beforeUi.w.toFixed(1)}`,
    )
    await pressIn('界面文字', '特大')
    await until(() => cssVar('--mt-ui-size') === '17px', '界面字号回到特大')
    await pressIn('界面字体', '系统默认')
    await until(() => cssVar('--mt-ui-font').includes('system-ui'), '界面字体换成系统默认')
    expect(
      '界面字体不改阅读示例',
      getComputedStyle(sample()).fontFamily === beforeUi.font,
      getComputedStyle(sample()).fontFamily,
    )
    await pressIn('界面字体', '宋体')
    await until(() => cssVar('--mt-ui-font').includes('Songti'), '界面字体回到宋体')

    // 换过档的按钮不能留下浏览器默认的黑边：和其它分段按钮比边框颜色。
    const measureChip = inGroup('版心宽度', '窄')
    const lineChip = inGroup('阅读行高', '紧凑')
    const measurePaint = measureChip === undefined ? null : getComputedStyle(measureChip)
    const linePaint = lineChip === undefined ? null : getComputedStyle(lineChip)
    expect(
      '版心按钮的边框和其它分段按钮一致',
      measurePaint !== null && linePaint !== null &&
        measurePaint.borderTopColor === linePaint.borderTopColor &&
        measurePaint.borderTopStyle === linePaint.borderTopStyle &&
        measurePaint.borderTopWidth === linePaint.borderTopWidth,
      `${measurePaint?.borderTopColor} / ${linePaint?.borderTopColor}`,
    )
    const onMeasure = inGroup('版心宽度', '宽')
    expect(
      '选中的版心按钮没有边框色',
      onMeasure !== undefined && getComputedStyle(onMeasure).borderTopColor === 'rgba(0, 0, 0, 0)',
      onMeasure === undefined ? 'missing' : getComputedStyle(onMeasure).borderTopColor,
    )

    // 控件本身是受控的：按钮的按下态和滑杆的值都跟着状态走。
    expect('选中档位标成按下', inGroup('界面文字', '特大')?.getAttribute('aria-pressed') === 'true')
    expect(
      '滑杆停在选中的字号上',
      (document.querySelector('.motai-appearance-range input') as HTMLInputElement).value === '22',
    )

    // 没有保存按钮：改完就已经落盘。
    const saved = stored()
    expect('改动自动写入本地', saved.uiSize === 'xlarge' && saved.readingFont === 'kai', JSON.stringify(saved))
    expect('字号和行高也写进去', saved.readingSize === 22 && saved.readingLineHeight === 'loose' && saved.readingMeasure === 'wide')
    expect('书架大小也写进本地', saved.shelfScale === 160, JSON.stringify(saved.shelfScale))

    // 阅读设置也要落到编辑器，跟预览同一个变量。
    await press('← 书架', true)
    await until(() => document.querySelectorAll('.motai-book').length === 3, '回到书架')
    const wideCard = shelfCard()
    expect(
      '书架上的书真的跟着放大',
      wideCard > defaultCard * 1.4,
      `${defaultCard.toFixed(1)} -> ${wideCard.toFixed(1)}`,
    )
    // 单本有上限：面板再宽、档位再大，也不会把一本书拉成整屏（300px × 1.6）。
    expect(
      '放大到 160% 也不超过单本上限',
      wideCard <= 300 * 1.6 + 1,
      `${wideCard.toFixed(1)}px`,
    )
    await openFirstBook()
    const editorFont = getComputedStyle(document.querySelector('.cm-content') as HTMLElement)
    expect('编辑器用阅读字体', editorFont.fontFamily.includes('Kaiti'), editorFont.fontFamily)
    expect('编辑器用阅读字号', editorFont.fontSize === '22px', editorFont.fontSize)

    // 恢复默认：页面和存储一起回去，书库设置不受影响。
    await press('← 书架', true)
    await until(() => document.querySelectorAll('.motai-book').length === 3, '书架')
    await press('设置')
    await until(() => byExact('恢复默认') !== undefined, '回到通用设置')
    await press('恢复默认', true)
    await until(() => cssVar('--mt-ui-size') === '14px', '界面字号回到默认')
    expect('阅读字号回到 17.5', cssVar('--mt-body') === '17.5px', cssVar('--mt-body'))
    expect('版心回到 34.5em', cssVar('--mt-measure') === '34.5em', cssVar('--mt-measure'))
    expect('书架大小回到 100%', cssVar('--mt-shelf-scale') === '1', cssVar('--mt-shelf-scale'))
    const reset = stored()
    expect('恢复默认也写回本地', reset.uiSize === 'standard' && reset.readingSize === 17.5 && reset.readingFont === 'song', JSON.stringify(reset))
    expect(
      '恢复默认不动书库设置',
      Array.from(document.querySelectorAll('input')).some((node) => node.value === '800'),
    )
    expect('恢复默认后按钮回到标准', inGroup('界面文字', '标准')?.getAttribute('aria-pressed') === 'true')
    await press('← 书架', true)
    await until(() => document.querySelectorAll('.motai-book').length === 3, '回书架')
    expect(
      '恢复默认后书回到原来的大小',
      Math.abs(shelfCard() - defaultCard) < 1.5,
      `${shelfCard().toFixed(1)} / ${defaultCard.toFixed(1)}`,
    )
    expect('通用设置页能正常离开', true)
  },

  /**
   * 章头那排图标：搜索 / 预览 / 保存 / 源码 / ⚙。字排（字体、字号、行距、版心、缩进）
   * 全在齿轮那张浮层里，写的是同一份本机偏好，所以这里只看 DOM 的结果——CSS 变量、
   * localStorage、真实渲染出来的缩进——不看组件内部状态。
   */
  editorSettings: async () => {
    await openFirstBook()
    const cssVar = (name: string): string =>
      (document.querySelector('.motai-root') as HTMLElement).style.getPropertyValue(name).trim()
    const stored = (): Record<string, unknown> =>
      JSON.parse(localStorage.getItem('motai.appearance.v1') ?? '{}') as Record<string, unknown>
    const barButton = (label: string): HTMLButtonElement | undefined =>
      buttons().find((node) => node.getAttribute('aria-label') === label)
    const inPanel = (label: string): HTMLButtonElement | undefined =>
      Array.from(document.querySelectorAll<HTMLButtonElement>('.motai-typo-panel button')).find(
        (node) => (node.textContent ?? '').replace(/\s+/g, ' ').trim() === label,
      )

    const saveButton = barButton('保存')
    const sourceButton = barButton('源码')
    const gearButton = barButton('编辑器设置')
    expect(
      '章头有 保存 / 源码 / 齿轮 三枚图标按钮',
      saveButton !== undefined && sourceButton !== undefined && gearButton !== undefined,
    )
    expect(
      '章头不再单独挂字号按钮（字号行距并进齿轮）',
      barButton('字号与行距') === undefined,
    )
    expect(
      '图标按钮靠 aria-label 说事，不占文字宽度',
      [saveButton, sourceButton, gearButton].every((node) => (node?.textContent ?? '').trim() === ''),
    )

    // 悬浮说明不能再顶出窗口：这句说明是三行字，`nowrap` 会直接溢出到屏外。
    sourceButton?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
    await until(() => document.querySelector('.motai-tip') !== null, '源码按钮的悬浮说明')
    const tip = document.querySelector('.motai-tip') as HTMLElement
    const tipRect = tip.getBoundingClientRect()
    expect(
      '说明的右边缘不越出窗口',
      tipRect.right <= window.innerWidth - 7,
      `${Math.round(tipRect.right)} / ${window.innerWidth}`,
    )
    expect(
      '说明的左边缘也不越出窗口',
      tipRect.left >= 7,
      String(Math.round(tipRect.left)),
    )
    expect('长说明换行，而不是一条长条', tipRect.height > 26, String(Math.round(tipRect.height)))
    // `nowrap` 的说明会顶出卡片（卡片有 maxWidth，字却画到盒子外面），只量外框看不出来。
    expect(
      '说明的字都在卡片里（没有横向溢出）',
      tip.scrollWidth <= tip.clientWidth + 1,
      `${tip.clientWidth}/${tip.scrollWidth}`,
    )
    sourceButton?.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body }))
    await until(() => document.querySelector('.motai-tip') === null, '移开就收起')

    // 齿轮：字号 + 行距 + 字体 + 版心 + 缩进，全在这一张里。
    gearButton?.click()
    await until(() => document.querySelector('.motai-typo-panel select') !== null, '齿轮浮层')
    expect('齿轮浮层打开', true)
    const chips = Array.from(document.querySelectorAll<HTMLElement>('.motai-typo-panel .motai-typo-size'))
    expect('字号是七档', chips.length === 7, String(chips.length))
    expect(
      '当前档标成按下',
      chips.find((node) => node.getAttribute('aria-pressed') === 'true')?.getAttribute('aria-label') === '17.5px',
      String(chips.find((node) => node.getAttribute('aria-pressed') === 'true')?.getAttribute('aria-label')),
    )
    const onChip = chips.find((node) => node.getAttribute('aria-pressed') === 'true') as HTMLElement
    const offChip = chips[0]
    const onStyle = getComputedStyle(onChip)
    const offStyle = getComputedStyle(offChip)
    expect(
      '按下的那档有 accent 边框，不是和别的一样的灰砖',
      onStyle.borderTopColor !== offStyle.borderTopColor,
      `${onStyle.borderTopColor} / ${offStyle.borderTopColor}`,
    )
    expect(
      '按下的那档换了底色',
      onStyle.backgroundColor !== offStyle.backgroundColor,
      `${onStyle.backgroundColor} / ${offStyle.backgroundColor}`,
    )
    expect(
      '头顶直接写着当前字号',
      (document.querySelector('.motai-typo-panel [data-motai-size]')?.textContent ?? '') === '17.5 px',
      document.querySelector('.motai-typo-panel [data-motai-size]')?.textContent ?? '',
    )
    document.body.setAttribute('data-ds-dark-theme', '')
    await sleep(80)
    const darkOn = getComputedStyle(onChip)
    const darkOff = getComputedStyle(offChip)
    expect(
      '暗色下按下的那档也认得出来',
      darkOn.borderTopColor !== darkOff.borderTopColor && darkOn.color !== darkOff.color,
      `${darkOn.borderTopColor} / ${darkOff.borderTopColor}`,
    )
    document.body.removeAttribute('data-ds-dark-theme')
    await sleep(80)

    chips[chips.length - 1]?.click()
    await until(() => cssVar('--mt-body') === '24px', '字号变成 24')
    expect('字号即点即用，并写进本地', stored().readingSize === 24)
    expect(
      '换档后头顶的数字跟着走',
      (document.querySelector('.motai-typo-panel [data-motai-size]')?.textContent ?? '') === '24 px',
      document.querySelector('.motai-typo-panel [data-motai-size]')?.textContent ?? '',
    )
    expect(
      '换档后按下的是新那档',
      chips[chips.length - 1]?.getAttribute('aria-pressed') === 'true' &&
        onChip.getAttribute('aria-pressed') === 'false',
    )
    expect(
      '偏离默认时多一枚「默认」快捷回退',
      inPanel('默认') !== undefined,
    )
    setInput('.motai-typo-panel .motai-typo-range', '2')
    await until(() => cssVar('--mt-lh') === '2.3', '行距变宽松')
    expect(
      '浮层里显示真实行距数值',
      (document.querySelector('.motai-typo-panel')?.textContent ?? '').includes('2.3'),
      document.querySelector('.motai-typo-panel')?.textContent ?? '',
    )
    expectNoOverflow('齿轮浮层', document.querySelector('.motai-typo-panel') as HTMLElement)

    setSelect('.motai-typo-panel select', 'kai')
    await until(() => cssVar('--mt-reading-font').includes('Kaiti'), '阅读字体换楷体')
    expect('字体写进本地', stored().readingFont === 'kai')
    inPanel('宽')?.click()
    await until(() => cssVar('--mt-measure') === '40em', '版心变宽')
    expect('版心写进本地', stored().readingMeasure === 'wide')
    // 版心三枚小格也是「换上再换回」：换回来的一枚不能留下 UA 的描边。
    inPanel('标准')?.click()
    await sleep(60)
    const restedWide = inPanel('宽') as HTMLElement
    const restedNarrow = inPanel('窄') as HTMLElement
    expect(
      '版心换回来后边框和没按过的那枚一样',
      getComputedStyle(restedWide).borderTopColor === getComputedStyle(restedNarrow).borderTopColor &&
        getComputedStyle(restedWide).boxShadow === 'none',
      `${getComputedStyle(restedWide).borderTopColor} / 窄 ${getComputedStyle(restedNarrow).borderTopColor} · ${getComputedStyle(restedWide).boxShadow}`,
    )

    const toggle = document.querySelector('.motai-typo-panel [role="switch"]') as HTMLElement | null
    expect('浮层里有首行缩进开关', toggle !== null)
    toggle?.click()
    await until(() => cssVar('--mt-indent') === '0', '缩进关掉')
    expect('开关的状态跟着关', toggle?.getAttribute('aria-checked') === 'false')
    expect('缩进也写进本地', stored().readingIndent === false)

    inPanel('关闭')?.click()
    await until(() => document.querySelector('.motai-typo-panel') === null, '收起浮层')
    expect('「关闭」真的收起浮层', true)

    // 缩进只影响显示：预览段落顶格，正文文件没被动过。
    barButton('预览')?.click()
    await until(() => document.querySelector('.motai-preview p') !== null, '预览')
    const indent = getComputedStyle(document.querySelector('.motai-preview p') as HTMLElement).textIndent
    expect('关掉缩进后预览正文顶格', indent === '0px' || indent === '0', indent)
    barButton('回到正文')?.click()
    await until(() => document.querySelector('.motai-preview') === null, '回到正文')

    // 源码视图：左边原文（等宽 + 行号），右边整章预览；按钮按下去有按下态。
    const idleSource = getComputedStyle(sourceButton as HTMLElement).backgroundColor
    barButton('源码')?.click()
    await until(() => document.querySelector('.cm-editor.motai-source') !== null, '源码外观')
    expect('源码外观有行号', document.querySelector('.motai-source .cm-lineNumbers') !== null)
    const scroller = getComputedStyle(document.querySelector('.cm-scroller') as HTMLElement)
    expect('源码外观是等宽字体', /mono/i.test(scroller.fontFamily), scroller.fontFamily)
    expect(
      '源码外观不横向溢出',
      (document.querySelector('.motai-source .cm-scroller') as HTMLElement).scrollWidth
        <= (document.querySelector('.motai-source .cm-scroller') as HTMLElement).clientWidth + 1,
    )
    const pressed = barButton('源码') as HTMLElement
    expect('按下去之后按钮标成按下', pressed.getAttribute('aria-pressed') === 'true')
    expect(
      '按下去之后按钮有可见底色',
      getComputedStyle(pressed).backgroundColor !== idleSource,
      `${getComputedStyle(pressed).backgroundColor} / ${idleSource}`,
    )
    // 右侧是代码编辑器那种迷你地图：整章缩成一小列字，不是排版预览。
    const map = document.querySelector('[data-motai-minimap]') as HTMLElement | null
    expect('源码右边有迷你地图', map !== null)
    const mapBox = map?.getBoundingClientRect()
    const editorBox = (document.querySelector('.cm-editor') as HTMLElement).getBoundingClientRect()
    expect(
      '地图在编辑器的右边，不压着正文',
      mapBox !== undefined && mapBox.left >= editorBox.right - 1,
      mapBox === undefined ? 'missing' : `${Math.round(mapBox.left)} / ${Math.round(editorBox.right)}`,
    )
    expect('地图是窄窄一条', mapBox !== undefined && mapBox.width <= 120, String(Math.round(mapBox?.width ?? 0)))
    expect(
      '地图里排着整章的字',
      (map?.querySelectorAll('div > div').length ?? 0) > 5,
      String(map?.querySelectorAll('div > div').length ?? 0),
    )
    const window0 = document.querySelector('[data-motai-minimap-view]') as HTMLElement | null
    expect('地图上有当前视窗的框', window0 !== null)
    const top0 = window0?.getBoundingClientRect().top ?? 0
    const viewTop = (): number =>
      (document.querySelector('[data-motai-minimap-view]') as HTMLElement).getBoundingClientRect().top
    const scrollBody = document.querySelector('.motai-source .cm-scroller') as HTMLElement
    const maxScroll = Math.max(0, scrollBody.scrollHeight - scrollBody.clientHeight)
    expect('这一章比屏幕高（测试前提）', maxScroll > 40, String(Math.round(maxScroll)))

    // 滚正文：地图上的窗口跟着走。滚回顶部，窗口也回顶部。
    // 编辑器刚挂载时 CodeMirror 会自己量一遍尺寸，可能把首次赋值的滚动位置抹掉，
    // 所以这里重试几拍，而不是赌一次赋值就生效。
    await until(() => {
      scrollBody.scrollTop = Math.round(maxScroll * 0.6)
      scrollBody.dispatchEvent(new Event('scroll'))
      return scrollBody.scrollTop > 20
    }, '正文滚得动')
    await sleep(120)
    expect(
      '正文滚动时地图窗口跟着走',
      viewTop() > top0 + 2,
      `${Math.round(top0)} → ${Math.round(viewTop())} · real=${Math.round(scrollBody.scrollTop)}`,
    )
    scrollBody.scrollTop = 0
    scrollBody.dispatchEvent(new Event('scroll'))
    await sleep(120)
    expect('滚回顶部窗口也回顶部', viewTop() <= top0 + 2, String(Math.round(viewTop())))

    // 点地图下半部分：编辑器要跟着跳到后面去，框也往下走。
    const clickMap = (): void => {
      const element = document.querySelector('[data-motai-minimap]') as HTMLElement | null
      const rect = element?.getBoundingClientRect()
      if (element === null || rect === undefined) return
      element.dispatchEvent(
        new PointerEvent('pointerdown', {
          bubbles: true,
          clientX: rect.left + rect.width / 2,
          clientY: rect.top + rect.height * 0.85,
          pointerId: 1,
        }),
      )
    }
    const scrollBefore = scrollBody.scrollTop
    for (let attempt = 0; attempt < 5; attempt += 1) {
      if (Math.abs(scrollBody.scrollTop - scrollBefore) > 20) break
      clickMap()
      await sleep(100)
    }
    expect(
      '点地图能跳正文',
      Math.abs(scrollBody.scrollTop - scrollBefore) > 20,
      `before=${Math.round(scrollBefore)} after=${Math.round(scrollBody.scrollTop)}`,
    )
    expect(
      '视窗框跟着往下走',
      viewTop() > top0 + 2,
      `${Math.round(top0)} → ${Math.round(viewTop())}`,
    )
    barButton('源码')?.click()
    await until(() => document.querySelector('[data-motai-minimap]') === null, '退出源码视图')
    expect('再点一次收起地图，回到正文外观', document.querySelector('.cm-editor.motai-source') === null)
    // 取消按下态之后不能留下浏览器默认的一圈白边/黑边：混用 border 简写与 border-color 时，
    // React 撤掉 longhand 会把简写里的颜色一起抹掉，边框退回 UA 的 ButtonBorder。
    const restedSource = getComputedStyle(barButton('源码') as HTMLElement)
    const restedSibling = getComputedStyle(barButton('保存') as HTMLElement)
    expect(
      '取消源码后按钮的边框和别的图标按钮一样',
      restedSource.borderTopColor === restedSibling.borderTopColor &&
        restedSource.borderTopStyle === restedSibling.borderTopStyle,
      `${restedSource.borderTopColor} / 保存 ${restedSibling.borderTopColor}`,
    )
    expect(
      '取消源码后没有残留的描边',
      restedSource.boxShadow === 'none' && restedSource.outlineStyle === 'none',
      `${restedSource.boxShadow} · ${restedSource.outlineStyle}`,
    )

    // 手动保存：平时自动保存，这一枚是给「现在就要落盘」的人。
    const saves = calls.saveChapter.length
    barButton('保存')?.click()
    await until(() => calls.saveChapter.length > saves, '手动保存')
    expect('保存按钮真的发了一次存盘', true)

    // 恢复默认：一次把字体 / 字号 / 行距 / 版心 / 缩进带回默认，不留半套。
    barButton('编辑器设置')?.click()
    await until(() => document.querySelector('.motai-typo-panel select') !== null, '再开齿轮浮层')
    inPanel('恢复默认')?.click()
    await until(() => cssVar('--mt-body') === '17.5px' && cssVar('--mt-indent') === '2em', '恢复默认')
    expect(
      '字体、版心、行距一起回默认',
      cssVar('--mt-reading-font').includes('Songti')
        && cssVar('--mt-measure') === '34.5em'
        && cssVar('--mt-lh') === '2.05',
      `${cssVar('--mt-measure')} / ${cssVar('--mt-lh')}`,
    )
    const reset = stored()
    expect(
      '恢复默认也写回本地',
      reset.readingSize === 17.5 && reset.readingIndent === true && reset.readingFont === 'song',
      JSON.stringify(reset),
    )
    inPanel('关闭')?.click()
    await until(() => document.querySelector('.motai-typo-panel') === null, '收起齿轮浮层')
    expect('默认回到标准字号', document.querySelector('.motai-root') !== null)
  },

  /**
   * Toolbar icon buttons must not keep the host's black focus frame: plain :focus is
   * cleared, keyboard focus paints the panel's accent ring, pointer clicks paint none.
   */
  focusRing: async () => {
    await openFirstBook()
    const button = document.querySelector<HTMLButtonElement>('button[aria-label="源码"]')
    expect('章头有源码按钮', button !== null)
    const paint = (): CSSStyleDeclaration => getComputedStyle(button as HTMLButtonElement)
    const html = document.documentElement

    html.setAttribute('data-input-modality', 'keyboard')
    button?.focus()
    expect(
      '键盘焦点画主题色圆环',
      paint().outlineStyle === 'solid' && paint().outlineColor === 'rgb(168, 69, 47)',
      `${paint().outlineStyle} ${paint().outlineColor}`,
    )
    html.setAttribute('data-input-modality', 'pointer')
    expect('指针操作不画焦点环', paint().outlineStyle === 'none', paint().outlineStyle)
    html.removeAttribute('data-input-modality')
    button?.blur()
    expect('焦点环只在需要时出现', true)
  },

  /**
   * 900px panel: the two-column grid must fall back to one column in DOM order, and
   * the full-width card must not start scrolling sideways.
   */
  settingsNarrow: async () => {
    await until(() => document.querySelectorAll('.motai-book').length === 3, '书架')
    await press('设置')
    await until(() => document.querySelector('.motai-settings-grid') !== null, '设置页')

    const rect = (selector: string): DOMRect | null =>
      document.querySelector(selector)?.getBoundingClientRect() ?? null
    const general = rect('.motai-settings-general')
    const model = rect('.motai-settings-model')
    expect('窄屏仍是同一张设置页', byExact('恢复默认') !== undefined)
    expect('窄屏改回单栏', general !== null && model !== null && model.top >= general.bottom - 0.5)
    expect('窄屏两卡同宽', general !== null && model !== null && Math.abs(general.width - model.width) <= 1)
    expectNoOverflow('窄屏设置页')
    const fields = Array.from(document.querySelectorAll<HTMLElement>('.motai-settings-grid .motai-set-field'))
    expect(
      '窄屏字段行不溢出',
      fields.every((node) => node.scrollWidth <= node.clientWidth + 1),
      `${fields.filter((node) => node.scrollWidth > node.clientWidth + 1).length}`,
    )
  },

  /**
   * 写作目标不再常驻设置页：今日字数旁的齿轮打开弹窗，校验、保存、取消都走这里。
   */
  goalsDialog: async () => {
    await until(() => document.querySelectorAll('.motai-book').length === 3, '书架')
    await press('设置')
    await until(() => document.querySelector('.motai-settings-grid') !== null, '设置页')
    const rect = (selector: string): DOMRect | null =>
      document.querySelector(selector)?.getBoundingClientRect() ?? null
    const shelf = rect('.motai-settings-shelf')
    const preview = rect('.motai-settings-preview')
    expect('示例卡在书架首页显示之上', shelf !== null && preview !== null && preview.bottom <= shelf.top + 0.5)
    expect('写作目标默认不占一张设置卡', document.querySelector('.motai-settings-goals') === null)
    expect('设置页默认看不到目标输入', document.querySelector('#motai-goal-daily') === null)
    const gear = document.querySelector<HTMLButtonElement>('.motai-shelf-mod-gear')
    expect('今日字数后面有齿轮', gear !== null && gear.getAttribute('aria-label') === '写作目标')
    expect('只有今日字数带齿轮', document.querySelectorAll('.motai-shelf-mod-gear').length === 1)

    gear?.click()
    await until(() => document.querySelector('[role="dialog"]') !== null, '写作目标弹窗')
    const dialog = (): HTMLElement | null => document.querySelector('[role="dialog"]')
    expect('齿轮打开的是写作目标弹窗', (dialog()?.textContent ?? '').includes('每日目标') && (dialog()?.textContent ?? '').includes('每周目标'))
    expect('弹窗默认聚焦每日目标', document.activeElement?.id === 'motai-goal-daily')

    const savesBefore = calls.saveSettings.length
    setInput('#motai-goal-daily', 'abc')
    await pressDialog('保存')
    await until(() => dialog()?.querySelector('[role="alert"]') !== null, '非法目标的提示')
    expect(
      '非法目标留在弹窗里提示，不写设置',
      (dialog()?.querySelector('[role="alert"]')?.textContent ?? '').includes('目标请填 0 或正整数') &&
        calls.saveSettings.length === savesBefore,
    )

    setInput('#motai-goal-daily', '2000')
    setInput('#motai-goal-weekly', '12000')
    await until(() => dialogExact('保存')?.disabled === false, '填好后可保存')
    await pressDialog('保存')
    await until(
      () =>
        calls.saveSettings.some(
          (item) => item.dailyGoal === 2000 && item.weeklyGoal === 12000,
        ),
      '目标写入设置',
    )
    await until(() => document.querySelector('[role="dialog"]') === null, '保存后收起弹窗')
    expect('保存后弹窗关闭', true)

    // 再开一次：回填刚存的值；改了不保存就取消，下次打开仍是已保存的值。
    gear?.click()
    await until(() => document.querySelector('[role="dialog"]') !== null, '再次打开写作目标弹窗')
    const dailyNow = document.querySelector<HTMLInputElement>('#motai-goal-daily')
    expect('弹窗回填已保存的每日目标', dailyNow?.value === '2000', dailyNow?.value)
    setInput('#motai-goal-daily', '3000')
    await pressDialog('取消')
    await until(() => document.querySelector('[role="dialog"]') === null, '取消关闭弹窗')
    gear?.click()
    await until(() => document.querySelector('[role="dialog"]') !== null, '取消后再次打开')
    expect(
      '取消不保存改动',
      document.querySelector<HTMLInputElement>('#motai-goal-daily')?.value === '2000',
      document.querySelector<HTMLInputElement>('#motai-goal-daily')?.value,
    )
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await until(() => document.querySelector('[role="dialog"]') === null, 'Esc 关闭弹窗')
    expect('Esc 可以关闭弹窗', true)

    // 设了目标后书架才显示目标与进度。
    await press('← 书架', true)
    await until(() => document.querySelectorAll('.motai-book').length === 3, '回到书架')
    await until(() => text().includes('目标 2,000 字'), '书架显示每日目标')
    expect('设了目标后书架显示进度与还差多少', text().includes('还差 750 字'), text().match(/还差[^·\n]*/)?.[0])
  },

  /**
   * 书架页第二批自绘提示：目标说明、进度算式、继续写摘要、书卡进度、最近改动、
   * 近七日柱与本周目标，全部走公共 useHoverTip / useDayHoverTip，不留原生 title。
   */
  shelfTooltips: async () => {
    await until(() => document.querySelectorAll('.motai-book').length === 3, '书架')
    expect('书架页已没有浏览器原生 title', document.querySelectorAll('.motai-page [title]').length === 0)
    const tip = (): HTMLElement | null => document.querySelector('.motai-tip')
    const hover = (selector: string): void => {
      const node = document.querySelector<HTMLElement>(selector)
      node?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
    }
    const unhover = (selector: string): void => {
      const node = document.querySelector<HTMLElement>(selector)
      node?.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }))
    }

    hover('.motai-stat-eyebrow span')
    await until(() => tip() !== null, '目标说明自绘卡')
    expect(
      '目标说明立即显示目标数值与提示',
      (tip()?.textContent ?? '').includes('目标 2,000 字') &&
        (tip()?.textContent ?? '').includes('每日目标来自'),
      tip()?.textContent ?? '',
    )
    expect(
      '目标说明用的是公共浅色卡',
      getComputedStyle(tip() as HTMLElement).position === 'fixed' &&
        tip()?.getAttribute('role') === 'tooltip',
    )
    unhover('.motai-stat-eyebrow span')
    await until(() => tip() === null, '目标说明收起')

    hover('.motai-stat-bar')
    await until(() => (tip()?.textContent ?? '').includes('1,250 ÷ 2,000 = 63%'), '进度算式自绘卡')
    expect('进度条悬停显示算式而不是原生 title', true)
    unhover('.motai-stat-bar')

    hover('.motai-hero-quote')
    await until(() => (tip()?.textContent ?? '').includes('守灯人江烬'), '继续写摘要自绘卡')
    expect(
      '继续写摘要显示书名和完整摘要',
      (tip()?.textContent ?? '').includes('长夜灯行') &&
        (tip()?.textContent ?? '').includes('守灯人江烬'),
      tip()?.textContent ?? '',
    )
    unhover('.motai-hero-quote')

    const unplanned = Array.from(
      document.querySelectorAll<HTMLElement>('.motai-book-progress'),
    ).find((node) => (node.textContent ?? '').includes('已写'))
    unplanned?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
    await until(() => (tip()?.textContent ?? '').includes('未设计划章数'), '书卡进度提示自绘卡')
    expect('没设计划章数的书卡进度给出自绘说明', true)
    unplanned?.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }))

    const recent = document.querySelector<HTMLElement>('.motai-recent-row')
    hover('.motai-recent-row')
    await until(() => (tip()?.textContent ?? '').includes(' · '), '最近改动自绘卡')
    expect(
      '最近改动显示「书名 · 章节」完整标题',
      (tip()?.textContent ?? '').includes(' · ') && (tip()?.textContent ?? '').length > 3,
      tip()?.textContent ?? '',
    )
    unhover('.motai-recent-row')
    expect('最近改动按钮存在', recent !== undefined)

    hover('.motai-week-goal')
    await until(() => (tip()?.textContent ?? '').includes('4,470 ÷ 12,000 = 37%'), '本周目标算式自绘卡')
    expect('本周目标悬停显示算式', true)
    unhover('.motai-week-goal')
    await until(() => tip() === null, '本周目标说明收起')

    // 近七日的柱子复用同一张日期卡：和其他提示卡共用 .motai-tip 的样式。
    const bar = document.querySelector<HTMLElement>('.motai-week-bars [data-day]')
    expect('近七日柱子带日期数据', bar !== undefined)
    bar?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
    await until(
      () => (document.querySelector('.motai-tip-label')?.textContent ?? '').includes('年'),
      '近七日柱子日期卡',
    )
    expect(
      '近七日柱子显示日期 + 星期 · 字数',
      /^\d{4} 年 \d{1,2} 月 \d{1,2} 日/.test(
        document.querySelector('.motai-tip-label')?.textContent ?? '',
      ) &&
        (document.querySelector('.motai-tip-hint')?.textContent ?? '').includes('周') &&
        (document.querySelector('.motai-tip-hint')?.textContent ?? '').includes('字'),
      document.querySelector('.motai-tip')?.textContent ?? '',
    )
    bar?.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }))
    await until(() => document.querySelector('.motai-tip') === null, '近七日柱子卡收起')
  },

  /**
   * 连续写作的七个圆点：和热力图共用同一张自绘悬停卡，不再用浏览器 title。
   */
  streakTooltip: async () => {
    await until(() => document.querySelectorAll('.motai-book').length === 3, '书架')
    const days = (): HTMLElement[] =>
      Array.from(document.querySelectorAll<HTMLElement>('.motai-streak-day'))
    await until(() => days().length === 7, '连续写作七天')
    expect('连续写作七天不带浏览器原生 title', days().every((node) => !node.hasAttribute('title')))
    expect(
      '连续写作圆点带日期与字数数据',
      days().every((node) => (node.dataset.day ?? '').length === 10 && node.dataset.words !== undefined),
    )
    const tip = (): HTMLElement | null => document.querySelector('.motai-tip')
    const hover = (node: HTMLElement | undefined): void => {
      node?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
    }
    const zero = days().find((node) => node.dataset.words === '0')
    const written = days().find((node) => Number(node.dataset.words ?? '0') > 0)
    expect('七天里有写字与没写字的日子', zero !== undefined && written !== undefined)
    hover(written)
    await until(() => tip() !== null, '连续写作悬停卡')
    const words = Number(written?.dataset.words ?? '0').toLocaleString('en-US')
    expect(
      '连续写作提示卡：日期 + 星期 · 字数',
      /^\d{4} 年 \d{1,2} 月 \d{1,2} 日/.test(
        tip()?.querySelector('.motai-tip-label')?.textContent ?? '',
      ) &&
        (tip()?.querySelector('.motai-tip-hint')?.textContent ?? '').includes('周') &&
        (tip()?.querySelector('.motai-tip-hint')?.textContent ?? '').includes(`· ${words} 字`),
      tip()?.textContent ?? '',
    )
    const style = getComputedStyle(tip() as HTMLElement)
    const probe = document.createElement('span')
    probe.style.backgroundColor = 'var(--mt-surface)'
    probe.style.borderColor = 'var(--mt-line-2)'
    document.querySelector('.motai-root')?.appendChild(probe)
    const surface = getComputedStyle(probe).backgroundColor
    const line = getComputedStyle(probe).borderTopColor
    probe.remove()
    expect(
      '连续写作和其他悬停卡共用同一张主题卡片',
      tip()?.className === 'motai-tip' &&
        style.backgroundColor === surface &&
        style.borderTopColor === line &&
        style.borderTopStyle === 'solid' &&
        style.position === 'fixed' &&
        style.pointerEvents === 'none',
      `${style.backgroundColor} / ${surface} / ${style.borderTopColor} / ${line}`,
    )
    hover(zero)
    await until(() => (tip()?.textContent ?? '').includes('没写'), '连续写作没写字的日子')
    expect('连续写作里没写字的日子显示没写', true)
    zero?.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }))
    await until(() => tip() === null, '移开圆点提示卡收起')
    expect('移开连续写作圆点提示卡立刻收起', true)
  },

  /**
   * 活跃度热力图的悬停卡：即时出现、与其他悬停卡同一套样式、日期 + 星期与字数，移动/移开/未来格行为。
   */
  heatTooltip: async () => {
    await until(() => document.querySelectorAll('.motai-act-cells i').length === 371, '整年活跃度格子')
    // 活动卡在书架下方，先像人一样滚到视口里再悬停，位置断言才有意义。
    document.querySelector('.motai-activity')?.scrollIntoView({ block: 'center' })
    await new Promise((resolve) => window.setTimeout(resolve, 120))
    const cells = Array.from(document.querySelectorAll<HTMLElement>('.motai-act-cells i'))
    expect('热力格子不再挂浏览器原生 title', cells.every((node) => !node.hasAttribute('title')))
    const tip = (): HTMLElement | null => document.querySelector('.motai-tip')
    const hover = (node: HTMLElement | undefined): void => {
      node?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
    }
    const first = cells.find((node) => Number(node.dataset.words ?? '0') > 0)
    expect('有带字数的可悬停格子', first !== undefined)
    hover(first)
    await until(() => tip() !== null, '字数提示卡')
    const firstText = tip()?.textContent ?? ''
    const firstWords = Number(first?.dataset.words ?? '0').toLocaleString('en-US')
    expect(
      '提示卡两行：日期 + 星期 · 字数',
      /^\d{4} 年 \d{1,2} 月 \d{1,2} 日/.test(
        tip()?.querySelector('.motai-tip-label')?.textContent ?? '',
      ) &&
        (tip()?.querySelector('.motai-tip-hint')?.textContent ?? '').includes('周') &&
        (tip()?.querySelector('.motai-tip-hint')?.textContent ?? '').includes(`· ${firstWords} 字`) &&
        !firstText.includes('估算'),
      firstText,
    )
    const style = getComputedStyle(tip() as HTMLElement)
    const probe = document.createElement('span')
    probe.style.backgroundColor = 'var(--mt-surface)'
    probe.style.borderColor = 'var(--mt-line-2)'
    document.querySelector('.motai-root')?.appendChild(probe)
    const surface = getComputedStyle(probe).backgroundColor
    const line = getComputedStyle(probe).borderTopColor
    probe.remove()
    expect(
      '提示卡和其他悬停卡共用同一张主题卡片',
      tip()?.className === 'motai-tip' &&
        style.backgroundColor === surface &&
        style.borderTopColor === line &&
        style.borderTopStyle === 'solid' &&
        style.position === 'fixed' &&
        style.pointerEvents === 'none',
      `${style.backgroundColor} / ${surface} / ${style.borderTopColor} / ${line}`,
    )
    expect(
      '提示卡有可见边框，明暗主题下边界都清楚',
      style.borderTopStyle === 'solid' &&
        parseFloat(style.borderTopWidth) >= 1 &&
        style.borderTopColor !== 'rgba(0, 0, 0, 0)',
      `${style.borderTopStyle} / ${style.borderTopWidth} / ${style.borderTopColor}`,
    )
    const tipRect = (tip() as HTMLElement).getBoundingClientRect()
    const cellRect = (first as HTMLElement).getBoundingClientRect()
    expect(
      '提示卡浮在格子上方或下方并留在视口内',
      tipRect.left >= 7 &&
        tipRect.right <= window.innerWidth - 7 &&
        tipRect.bottom <= window.innerHeight &&
        (tipRect.bottom <= cellRect.top + 1 || tipRect.top >= cellRect.bottom - 1),
      `${Math.round(tipRect.left)},${Math.round(tipRect.top)}`,
    )

    const second = cells.find(
      (node) => node !== first && Number(node.dataset.words ?? '0') > 0,
    )
    hover(second)
    await until(
      () => (tip()?.textContent ?? '').includes(Number(second?.dataset.words ?? '0').toLocaleString('en-US')),
      '移到另一格内容跟着变',
    )
    expect('格子之间移动提示卡直接更新', true)

    const blank = cells.find(
      (node) => node.dataset.known === '1' && node.dataset.words === '0',
    )
    hover(blank)
    await until(() => (tip()?.textContent ?? '').includes('没写'), '账本内没写的日子')
    expect('账本开始后没写字的日子显示“没写”', true)

    const future = cells.find((node) => node.dataset.day === undefined)
    expect('未来格子没有悬停数据', future !== undefined)
    blank?.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: future ?? null }))
    hover(future)
    await new Promise((resolve) => window.setTimeout(resolve, 80))
    expect('未来格子不显示提示，移过去旧提示也收起', future !== undefined && tip() === null, tip()?.textContent ?? '')
    hover(first)
    await until(() => tip() !== null, '再次悬停出现提示卡')
    first?.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }))
    await until(() => tip() === null, '移开后提示卡收起')
    expect('移开格子提示卡立刻收起', true)
  },

  /**
   * 没有每日字数账本的新库 / 旧库：活跃度地图仍画出整年的空格子，而不是只剩一句空文案。
   */
  activityEmpty: async () => {
    await until(() => document.querySelectorAll('.motai-book').length === 3, '书架')
    await until(() => document.querySelector('.motai-activity') !== null, '写作活跃度卡')
    const section = document.querySelector('.motai-activity') as HTMLElement
    expect('空账本也显示活跃度地图', section.querySelector('.motai-act-body') !== null)
    const cells = Array.from(section.querySelectorAll<HTMLElement>('.motai-act-cells i'))
    expect('初始地图画出整年格子', cells.length === 371, `${cells.length}`)
    expect(
      '热力格子不再挂浏览器原生 title',
      cells.every((node) => !node.hasAttribute('title')),
    )
    const past = cells.find((node) => node.dataset.day !== undefined)
    expect('初始地图有可悬停的过去日子', past !== undefined)
    past?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
    await until(() => document.querySelector('.motai-tip') !== null, '空账本提示卡')
    expect(
      '初始格子不冒充“没写”，过去的日子标为还没有记录',
      (document.querySelector('.motai-tip')?.textContent ?? '').includes('还没有记录') &&
        (document.querySelector('.motai-tip-label')?.textContent ?? '').includes('年'),
      document.querySelector('.motai-tip')?.textContent ?? '',
    )
    past?.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }))
    await until(() => document.querySelector('.motai-tip') === null, '移开后提示卡收起')
    const streakDay = document.querySelector<HTMLElement>('.motai-streak-day')
    streakDay?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
    await until(() => document.querySelector('.motai-tip') !== null, '空账本连续写作提示卡')
    expect(
      '空账本时连续写作圆点也标为还没有记录，而不是没写',
      (document.querySelector('.motai-tip')?.textContent ?? '').includes('还没有记录'),
      document.querySelector('.motai-tip')?.textContent ?? '',
    )
    streakDay?.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }))
    expect(
      '初始统计是零',
      JSON.stringify(
        Array.from(section.querySelectorAll('.motai-act-stats b')).map((node) => (node.textContent ?? '').trim()),
      ) === JSON.stringify(['0', '0', '0']),
    )
    expect(
      '地图下方保留“不会补出以前数字”的说明',
      (section.querySelector('.motai-act-empty')?.textContent ?? '').includes('不会补出数字'),
    )
  },

  /**
   * 书卡上的连载状态与章节进度：真实字段、设置开关、编辑表单的校验与保存。
   */
  bookStatusProgress: async () => {
    await until(() => document.querySelectorAll('.motai-book').length === 3, '书架')
    const texts = (selector: string): string[] =>
      Array.from(document.querySelectorAll(selector)).map((node) => (node.textContent ?? '').trim())
    expect(
      '有草稿的书卡右上角标出待定稿数，没有草稿的不标',
      JSON.stringify(texts('.motai-book-drafts')) === JSON.stringify(['2 待定稿', '1 待定稿']),
      texts('.motai-book-drafts').join(','),
    )
    const firstBook = document.querySelector<HTMLElement>('.motai-book')
    const firstDrafts = firstBook?.querySelector<HTMLElement>('.motai-book-drafts')
    const firstCover = firstBook?.querySelector<HTMLElement>('img')?.getBoundingClientRect()
    const firstDraftsBox = firstDrafts?.getBoundingClientRect()
    expect(
      '待定稿角标压在封面右上角',
      firstCover !== undefined &&
        firstDraftsBox !== undefined &&
        firstDraftsBox.top - firstCover.top < 30 &&
        firstCover.right - firstDraftsBox.right < 20 &&
        firstDraftsBox.left > firstCover.left + firstCover.width / 2 &&
        firstDraftsBox.top >= firstCover.top,
      `${firstDraftsBox?.top}/${firstCover?.top} · ${firstDraftsBox?.right}/${firstCover?.right}`,
    )
    const firstMoreBox = firstBook?.querySelector<HTMLElement>('.motai-more')?.getBoundingClientRect()
    expect(
      '⋯ 菜单让出位置，不压住待定稿角标',
      firstMoreBox !== undefined &&
        firstDraftsBox !== undefined &&
        firstMoreBox.right <= firstDraftsBox.left + 0.5,
      `${firstMoreBox?.right} / ${firstDraftsBox?.left}`,
    )
    expect('待定稿角标不带浏览器原生 title', firstDrafts?.getAttribute('title') === null)
    firstDrafts?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
    await until(
      () => (document.querySelector('.motai-tip')?.textContent ?? '').includes('还没标为「定稿」的章节'),
      '待定稿角标的悬浮说明',
    )
    expect(
      '待定稿角标悬停显示待定稿数与解释',
      (document.querySelector('.motai-tip-label')?.textContent ?? '').trim() === '2 待定稿' &&
        (document.querySelector('.motai-tip-hint')?.textContent ?? '').includes('还没标为「定稿」'),
      document.querySelector('.motai-tip')?.textContent ?? '',
    )
    firstDrafts?.dispatchEvent(
      new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body }),
    )
    await until(() => document.querySelector('.motai-tip') === null, '移开待定稿角标后说明收起')
    const triageGo = document.querySelector<HTMLButtonElement>('.motai-triage-go')
    const triageCard = triageGo?.closest<HTMLElement>('.motai-stat')
    const triageGoBox = triageGo?.getBoundingClientRect()
    const triageCardBox = triageCard?.getBoundingClientRect()
    const triageSubBox = triageCard?.querySelector<HTMLElement>('.motai-stat-sub')?.getBoundingClientRect()
    expect(
      '待处理卡有「去处理 →」入口，落在卡片底部',
      triageGo !== undefined &&
        triageGo !== null &&
        triageCardBox !== undefined &&
        triageGoBox !== undefined &&
        triageSubBox !== undefined &&
        triageGoBox.top >= triageSubBox.bottom &&
        triageCardBox.bottom - triageGoBox.bottom < 24,
      `${triageGoBox?.top}/${triageSubBox?.bottom} · ${triageGoBox?.bottom}/${triageCardBox?.bottom}`,
    )
    expect(
      '封面显示连载 / 完结 / 暂停角标',
      JSON.stringify(texts('.motai-book-badge')) === JSON.stringify(['连载', '完结', '暂停']),
      texts('.motai-book-badge').join(','),
    )
    expect(
      '书卡底部显示章节进度文案',
      JSON.stringify(texts('.motai-book-progress .label')) ===
        JSON.stringify(['第 2 / 28 章', '已完结 · 18 章', '已写 0 章']),
      texts('.motai-book-progress .label').join(','),
    )
    const widths = Array.from(
      document.querySelectorAll<HTMLElement>('.motai-book-progress .track i'),
    ).map((node) => node.style.width)
    expect(
      '有计划的画进度条、完结满格、没计划的不画空条',
      JSON.stringify(widths) === JSON.stringify(['7%', '100%']),
      widths.join(','),
    )

    await press('设置')
    await until(() => document.querySelector('.motai-settings-grid') !== null, '设置页')
    const statusToggle = document.querySelector<HTMLInputElement>('#motai-shelf-mod-status')
    const progressToggle = document.querySelector<HTMLInputElement>('#motai-shelf-mod-progress')
    expect(
      '设置页有连载状态与章节进度两个开关',
      statusToggle?.checked === true && progressToggle?.checked === true,
    )
    const savedModules = (key: 'status' | 'progress' | 'triage'): boolean =>
      calls.saveSettings.some((item) => {
        const modules = item.shelfModules as Record<string, unknown> | undefined
        return modules?.[key] === false
      })
    statusToggle?.click()
    await until(() => savedModules('status'), '关掉连载状态')
    await until(() => statusToggle?.disabled === false, '连载状态开关保存完成')
    await press('← 书架', true)
    await until(() => document.querySelectorAll('.motai-book').length === 3, '回书架看角标开关')
    expect(
      '关掉连载状态后角标消失、进度仍在',
      document.querySelectorAll('.motai-book-badge').length === 0 &&
        document.querySelectorAll('.motai-book-progress').length === 3,
    )

    await press('设置')
    await until(
      () => document.querySelector<HTMLInputElement>('#motai-shelf-mod-progress')?.disabled === false,
      '再次进入设置',
    )
    document.querySelector<HTMLInputElement>('#motai-shelf-mod-progress')?.click()
    await until(() => savedModules('progress'), '关掉章节进度')
    await until(
      () => document.querySelector<HTMLInputElement>('#motai-shelf-mod-progress')?.disabled === false,
      '章节进度开关保存完成',
    )
    await press('← 书架', true)
    await until(() => document.querySelectorAll('.motai-book').length === 3, '回书架看进度开关')
    expect(
      '两个开关都关掉后，书卡不再显示这两块',
      document.querySelectorAll('.motai-book-badge').length === 0 &&
        document.querySelectorAll('.motai-book-progress').length === 0 &&
        document.querySelectorAll('.motai-book').length === 3,
    )
    expect(
      '待处理还开着时，待定稿角标仍留在书卡上',
      document.querySelectorAll('.motai-book-drafts').length === 2,
    )

    // 待定稿角标归「待处理」模块管：关掉这一块，角标也一起消失。
    await press('设置')
    await until(
      () => document.querySelector<HTMLInputElement>('#motai-shelf-mod-triage')?.disabled === false,
      '再次进入设置看待处理开关',
    )
    document.querySelector<HTMLInputElement>('#motai-shelf-mod-triage')?.click()
    await until(() => savedModules('triage'), '关掉待处理')
    await until(
      () => document.querySelector<HTMLInputElement>('#motai-shelf-mod-triage')?.disabled === false,
      '待处理开关保存完成',
    )
    await press('← 书架', true)
    await until(() => document.querySelectorAll('.motai-book').length === 3, '回书架看待处理开关')
    expect(
      '关掉待处理以后，书卡上的待定稿角标也消失',
      document.querySelectorAll('.motai-book-drafts').length === 0,
    )
    expect(
      '关掉待处理以后，「去处理」入口也一起隐藏',
      document.querySelector('.motai-triage-go') === null,
    )

    // 编辑书稿：连载状态三选一、计划章数可空；非法计划章数被内联提示拦住。
    ;(document.querySelector('.motai-more') as HTMLElement).click()
    await until(() => document.querySelectorAll('.motai-menu button').length > 0, '书卡菜单')
    const edit = Array.from(document.querySelectorAll('.motai-menu button')).find(
      (node) => (node.textContent ?? '').trim() === '编辑',
    ) as HTMLButtonElement | undefined
    edit?.click()
    await until(() => document.querySelector('[role="dialog"]') !== null, '编辑书稿弹窗')
    const group = (): HTMLElement | null =>
      document.querySelector('[role="group"][aria-label="连载状态"]')
    expect(
      '编辑书稿有连载 / 完结 / 暂停三选一',
      group()?.querySelectorAll('button').length === 3 &&
        group()?.querySelector('button[aria-pressed="true"]')?.textContent?.trim() === '连载',
    )
    const plannedInput = (): HTMLInputElement | null =>
      document.querySelector('[role="dialog"] input[aria-label="计划章数"]')
    expect('计划章数回填已保存的值', plannedInput()?.value === '28', plannedInput()?.value)

    setInput('[role="dialog"] input[aria-label="计划章数"]', 'abc')
    await pressDialog('保存')
    await until(() => document.querySelector('[role="dialog"] [role="alert"]') !== null, '计划章数校验')
    expect(
      '非法计划章数被拦住并留在表单里',
      (document.querySelector('[role="dialog"] [role="alert"]')?.textContent ?? '').includes(
        '计划章数请填 1–9999',
      ) && calls.updateBook.length === 0,
    )

    setInput('[role="dialog"] input[aria-label="计划章数"]', '30')
    const completedButton = Array.from(group()?.querySelectorAll('button') ?? []).find(
      (node) => (node.textContent ?? '').trim() === '完结',
    ) as HTMLButtonElement | undefined
    completedButton?.click()
    await pressDialog('保存')
    await until(() => calls.updateBook.length === 1, '保存书稿状态与计划')
    const sent = calls.updateBook[0] ?? {}
    expect(
      '保存提交了状态与计划章数',
      sent.serialStatus === 'completed' && sent.plannedChapters === 30,
      `${String(sent.serialStatus)} / ${String(sent.plannedChapters)}`,
    )
    await until(() => document.querySelector('[role="dialog"]') === null, '编辑弹窗关闭')

    // 再打开一次：新值已经写回（假传输与真实路由同形），说明不是只改了表单局部状态。
    ;(document.querySelector('.motai-more') as HTMLElement).click()
    await until(() => document.querySelectorAll('.motai-menu button').length > 0, '再次打开书卡菜单')
    const editAgain = Array.from(document.querySelectorAll('.motai-menu button')).find(
      (node) => (node.textContent ?? '').trim() === '编辑',
    ) as HTMLButtonElement | undefined
    editAgain?.click()
    await until(() => document.querySelector('[role="dialog"]') !== null, '再次打开编辑弹窗')
    expect(
      '保存后再打开仍是完结与 30 章',
      group()?.querySelector('button[aria-pressed="true"]')?.textContent?.trim() === '完结' &&
        plannedInput()?.value === '30',
      `${group()?.querySelector('button[aria-pressed="true"]')?.textContent?.trim()} / ${plannedInput()?.value}`,
    )
    await pressDialog('取消')
    await until(() => document.querySelector('[role="dialog"]') === null, '取消编辑')
  },

  /** AI cover is released for hand validation: editing a book enables the control. */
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
    const ai = byText('AI 生成封面')
    expect('表单里有 AI 封面按钮', ai !== undefined)
    expect('AI 封面按钮可点', ai !== undefined && !ai.disabled)
    expect('表单不再说明暂停', !text().includes('AI 封面暂时停用'))
    expect('表单说明了 AI 封面的去向', text().includes('用设置里的图片模型画插画'))
    const note = document.querySelector(
      'input[placeholder="想画成什么样（可选）"]',
    ) as HTMLInputElement | null
    expect('封面说明输入框可用', note !== null && !note.disabled)

    // 600×800 upload: the browser crops and re-encodes before anything reaches book.json.
    const canvas = document.createElement('canvas')
    canvas.width = 600
    canvas.height = 800
    const context = canvas.getContext('2d')
    context!.fillStyle = '#405060'
    context!.fillRect(0, 0, 600, 800)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
    expect('测试图可以生成', blob !== null)
    const fileInput = document.querySelector(
      '[role="dialog"] input[type="file"]',
    ) as HTMLInputElement
    const transfer = new DataTransfer()
    transfer.items.add(new File([blob!], 'cover.png', { type: 'image/png' }))
    fileInput.files = transfer.files
    fileInput.dispatchEvent(new Event('change', { bubbles: true }))
    await until(() => {
      const image = document.querySelector('[role="dialog"] img') as HTMLImageElement | null
      return image !== null && image.complete && image.naturalWidth === 600 && image.naturalHeight === 800
    }, '600×800 封面预览')
    expect('上传封面输出 600×800', true)

    const huge = new DataTransfer()
    huge.items.add(new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'huge.png', { type: 'image/png' }))
    fileInput.files = huge.files
    fileInput.dispatchEvent(new Event('change', { bubbles: true }))
    await until(() => text().includes('封面不能超过 5MB'), '5MB 封面提示')
    expect('超过 5MB 的封面被拦下', true)

    setInput('input[placeholder="例如：长夜将尽"]', '坏@书名')
    await pressDialog('保存')
    await until(() => text().includes('书名含有不支持的字符'), '非法书名提示')
    expect('非法书名不提交', document.querySelector('[role="dialog"]') !== null)

    setInput('[role="dialog"] textarea', '字'.repeat(600))
    await sleep(30)
    const summary = document.querySelector('[role="dialog"] textarea') as HTMLTextAreaElement
    expect('简介最多 500 字', summary.value.length === 500, `${summary.value.length}`)
    expect('简介计数显示 500 / 500', text().includes('500 / 500'))

    // 「AI 生成封面」走一遍真链路（假的是供应商那一侧）：请求、裁切、排版、预览。
    setInput('[role="dialog"] textarea', '旧港口的雨夜，一个数铜板的少年。')
    ;(byText('AI 生成封面') as HTMLButtonElement | undefined)?.click()
    await until(() => byText('再生成一张') !== undefined, 'AI 封面完成')
    const drawn = document.querySelector('[role="dialog"] img') as HTMLImageElement | null
    expect(
      'AI 封面排成 600×800',
      drawn !== null && drawn.naturalWidth === 600 && drawn.naturalHeight === 800,
      drawn === null ? 'missing' : `${drawn.naturalWidth}×${drawn.naturalHeight}`,
    )
    expect('AI 封面说明已生成', text().includes('已生成，保存后生效'))
  },

  /** 开书引导：五步填完、按类型填入建议、创建后状态条出现。 */
  guide: async () => {
    await until(() => document.querySelectorAll('.motai-book').length === 3, '书架')
    await press('新建书')
    await until(() => byExact('引导创建') !== undefined, '新建书对话框')
    await press('引导创建')
    await until(() => text().includes('第 1 / 5 步'), '五步向导')
    expect('新建书默认直接创建，切到引导后有步骤条', text().includes('基本信息'))

    setInput('input[placeholder="例如：长夜将尽"]', '引导测试书')
    await press('下一步')
    await until(() => text().includes('第 2 / 5 步'), '定位步骤')
    await press('仙侠', true)
    await press('下一步')
    await until(() => text().includes('第 3 / 5 步'), '故事与主角')
    await press('下一步')
    await until(() => text().includes('第 4 / 5 步'), '世界观')
    await press('按类型填入建议')
    await until(
      () =>
        Array.from(document.querySelectorAll('textarea')).some((node) =>
          (node.value ?? '').includes('灵气'),
        ),
      '按类型建议填进世界观',
    )
    expect('按类型填入建议只填文字，不阻塞下一步', true)
    await press('下一步')
    await until(() => text().includes('第 5 / 5 步'), '大纲与确认')
    expect('确认页摘要带着类型与世界观', text().includes('仙侠') && text().includes('灵气'))
    await press('创建并开始')
    await until(() => calls.startGuide.length === 1, '开书任务投递')
    const created = calls.createBook[0] as { guide?: { genre?: string; skipped?: string[] } }
    expect('创建请求带着引导设定', created?.guide?.genre === '仙侠')
    expect(
      '没有勾跳过时 skipped 为空',
      Array.isArray(created?.guide?.skipped) && created.guide.skipped.length === 0,
    )
    expect('开书任务指向新书', calls.startGuide[0] === 'b_new')
    await until(() => text().includes('开书引导'), '开书状态条')
    expect('书页上出现开书引导状态条', true)
  },

  /** 定位整步交给 Agent：不用选类型也能下一步，创建时 skipped 带走。 */
  guideSkip: async () => {
    await until(() => document.querySelectorAll('.motai-book').length === 3, '书架')
    await press('新建书')
    await until(() => byExact('引导创建') !== undefined, '新建书对话框')
    await press('引导创建')
    await until(() => text().includes('第 1 / 5 步'), '五步向导')
    setInput('input[placeholder="例如：长夜将尽"]', '跳过定位的书')
    await press('下一步')
    await until(() => text().includes('第 2 / 5 步'), '定位步骤')
    const skip = document.querySelector<HTMLInputElement>('input[type="checkbox"]')
    expect('定位步骤有「交给 Agent」勾选', skip !== null)
    skip?.click()
    await sleep(30)
    expect('勾上后不选类型也能继续', byExact('下一步')?.disabled === false)
    await press('下一步')
    await until(() => text().includes('第 3 / 5 步'), '故事与主角')
    await press('下一步')
    await until(() => text().includes('第 4 / 5 步'), '世界观')
    await press('下一步')
    await until(() => text().includes('第 5 / 5 步'), '大纲与确认')
    expect('确认页把跳过的定位写成「交给 Agent」', text().includes('交给 Agent'))
    await press('创建并开始')
    await until(() => calls.startGuide.length === 1, '开书任务投递')
    const created = calls.createBook[0] as { guide?: { genre?: string; skipped?: string[] } }
    expect('空类型只在跳过定位时合法', created?.guide?.genre === '')
    expect('skipped 带着 position', JSON.stringify(created?.guide?.skipped) === '["position"]')
  },

  /** 类型留空时直接下一步：自动交出定位，勾选框同步勾上，可返回取消。 */
  guideHandOff: async () => {
    await until(() => document.querySelectorAll('.motai-book').length === 3, '书架')
    await press('新建书')
    await until(() => byExact('引导创建') !== undefined, '新建书对话框')
    await press('引导创建')
    await until(() => text().includes('第 1 / 5 步'), '五步向导')
    setInput('input[placeholder="例如：长夜将尽"]', '自动交出的书')
    await press('下一步')
    await until(() => text().includes('第 2 / 5 步'), '定位步骤')
    // 不选类型、不勾选，直接下一步。
    await press('下一步')
    await until(() => text().includes('已把定位交给 Agent'), '自动交出定位的提示')
    expect('步骤条标出定位已交给 Agent', text().includes('2. 定位 · 交给 Agent'))
    await press('上一步')
    await until(() => text().includes('第 2 / 5 步'), '回到定位')
    const skip = document.querySelector<HTMLInputElement>('input[type="checkbox"]')
    expect('自动交回后勾选框已勾上', skip?.checked === true)
    expect('自动交回后定位字段停用', document.querySelector('fieldset')?.disabled === true)
    await press('下一步')
    await until(() => text().includes('第 3 / 5 步'), '故事与主角')
    await press('下一步')
    await until(() => text().includes('第 4 / 5 步'), '世界观')
    await press('下一步')
    await until(() => text().includes('第 5 / 5 步'), '大纲与确认')
    expect('摘要保留已选场景并标出交给 Agent', text().includes('长篇网文') && text().includes('交给 Agent'))
    await press('创建并开始')
    await until(() => calls.startGuide.length === 1, '开书任务投递')
    const created = calls.createBook[0] as { guide?: { genre?: string; skipped?: string[] } }
    expect(
      '空类型与 skipped=position 一起带给 Host',
      created?.guide?.genre === '' && JSON.stringify(created?.guide?.skipped) === '["position"]',
    )
  },

  /** 创建请求失败时，原因要留在弹窗里；面板的红色 banner 在弹窗后面看不见。 */
  createFail: async () => {
    await until(() => document.querySelectorAll('.motai-book').length === 3, '书架')
    await press('新建书')
    await until(() => byExact('直接创建') !== undefined, '新建书对话框')
    setInput('input[placeholder="例如：长夜将尽"]', '创建失败的书')
    await press('创建', true)
    await until(() => calls.createBook.length === 1, '创建请求')
    await until(() => text().includes('没有保存成功'), '弹窗里的创建错误')
    expect('创建失败时弹窗不关闭', byExact('创建') !== undefined)
    expect('错误原因在弹窗里可见', text().includes('guide: genre is required'))
  },

  /**
   * A fresh profile has no models. The empty menu's「去设置」has to actually
   * leave the manuscript: the model popover is portalled, so clicking it must
   * not collapse the composer and unmount the button on mousedown.
   */
  modelEmpty: async () => {
    await openFirstBook()
    await openComposer()
    await until(() => document.querySelector('.motai-model-capsule') !== null, '模型胶囊')
    ;(document.querySelector('.motai-model-capsule') as HTMLButtonElement).click()
    await until(() => document.querySelector('.motai-model-menu') !== null, '模型菜单')
    expect(
      '空模型菜单说明原因',
      (document.querySelector('.motai-model-menu')?.textContent ?? '').includes('还没有可用的模型'),
    )
    // Move focus the way a real click does: the portal is outside the composer,
    // so a careless blur handler would collapse it before the click lands.
    const goSettings = byExact('去设置 →')
    goSettings?.focus()
    await sleep(30)
    goSettings?.click()
    await until(() => document.querySelector('.motai-settings-shell') !== null, '设置页')
    expect('空模型菜单的「去设置」能离开正文进入设置', true)
  },

  /**
   * Settings → 书骨架: the library skeleton. Three tiers on one list, one template edited
   * and saved, a document added, a skeleton extracted from a book, and the built-ins
   * back at the end — the whole lifecycle the page exists for.
   */
  skeleton: async () => {
    await until(() => document.querySelectorAll('.motai-book').length === 3, '书架')
    await press('设置')
    await until(() => byExact('维护书骨架') !== undefined, '设置里的书骨架入口')
    await press('维护书骨架')
    await until(() => document.querySelectorAll('.motai-sk-row').length > 0, '书骨架页')

    const rows = (): number => document.querySelectorAll('.motai-sk-row').length
    expect('入口在设置里，打开就是骨架列表', text().includes('内置骨架'))
    expect('列出内置的 14 份和自定义层的 1 份', rows() === 15, `${rows()} 行`)
    const contracts = document.querySelectorAll('.motai-sk-tier-contract').length
    expect('契约文档 10 份', contracts === 10, `${contracts} 份`)
    expect(
      '分组按层排',
      ['导航', '设定', '人物', '情节', '状态', '章节', '研究'].every((group) =>
        text().includes(group),
      ),
    )

    // 说明入口：一份讲「它在创作里干什么、怎么进写作会话」的弹层。
    // 徽章只有两个字，作者看不出契约和可选差在哪，也不该靠猜。
    const helpOpen = document.querySelector<HTMLElement>('.motai-sk-help-open')
    expect('列表上方有说明入口', helpOpen !== undefined)
    expect('入口一句话说清讲的是什么', (helpOpen?.textContent ?? '').includes('怎么进写作会话'))
    helpOpen?.click()
    await until(() => document.querySelector('.motai-sk-help') !== null, '说明弹层')
    const helpText = (): string => document.querySelector('.motai-sk-help')?.textContent ?? ''
    expect(
      '弹层先说它是什么、只在建书时读一次',
      helpText().includes('它是什么') && helpText().includes('建书那一刻'),
    )
    expect('弹层按三个标注解释', helpText().includes('三个标注'))
    expect(
      '标注说的是协议按名依赖，不是进不进上下文',
      helpText().includes('不能停用或删除') && helpText().includes('不是它进不进上下文'),
    )
    expect(
      '弹层分出每轮都带 / 按需读 / 不进上下文三种去向',
      ['每轮都带', '按需读', '不进上下文'].every((word) => helpText().includes(word)),
    )
    expect(
      '可选文档也标出它每轮都带',
      helpText().includes('文风纪律') && helpText().includes('可选 · 每轮'),
    )
    expect(
      '章节模板单独列出，标着不进上下文',
      helpText().includes('chapters/_template.md') && helpText().includes('建章时'),
    )
    await pressDialog('知道了')
    await until(() => document.querySelector('.motai-sk-help') === null, '说明弹层关掉')
    expect('关掉弹层回到列表', document.querySelector('.motai-sk-help') === null)

    // 徽章本身也带一句话：hover 就知道这一档是什么约束。
    const contractBadge = document.querySelector<HTMLElement>('.motai-sk-tier-contract')
    contractBadge?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
    await until(() => document.querySelector('.motai-tip') !== null, '契约徽章的悬浮说明')
    const tierTip = (): string => (document.querySelector('.motai-tip')?.textContent ?? '').trim()
    expect('契约徽章说明为什么不能停用', tierTip().includes('契约') && tierTip().includes('不能停用或删除'))
    contractBadge?.dispatchEvent(
      new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body }),
    )
    await until(() => document.querySelector('.motai-tip') === null, '移开就收起说明')

    // 打开 README：先读渲染，再切到源码。
    const readmeRow = Array.from(document.querySelectorAll<HTMLElement>('.motai-sk-row')).find(
      (node) => (node.textContent ?? '').includes('README.md'),
    )
    expect('README 在列表里', readmeRow !== undefined)
    readmeRow?.querySelector('button')?.click()
    await until(() => document.querySelector('.motai-doc') !== null, '骨架文档的阅读页')
    expect(
      '点一行进阅读页',
      (document.querySelector('.motai-doc')?.textContent ?? '').includes('工程导航'),
    )
    expect('文档页标着这是契约文档', text().includes('契约'))
    const strip = (): string => document.querySelector('.motai-sk-context')?.textContent ?? ''
    expect('文档页写明它写作时怎么进上下文', strip().includes('写作时') && strip().includes('1600'))
    expect('并说明更远的内容按需读全文', strip().includes('motai_context read'))

    // 契约文档只能改正文：停用按钮在，但不可点。
    const turnOff = byExact('停用')
    expect('契约文档不给停用', turnOff !== undefined && turnOff.disabled)
    expect(
      '停用按钮置灰时把悬停交给外层',
      turnOff !== undefined && getComputedStyle(turnOff).pointerEvents === 'none',
    )
    turnOff?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
    await until(() => document.querySelector('.motai-tip') !== null, '停用按钮的悬浮说明')
    expect(
      '置灰的停用按钮也能看到原因',
      (document.querySelector('.motai-tip')?.textContent ?? '').includes('契约文档不能停用'),
    )
    turnOff?.dispatchEvent(
      new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body }),
    )
    await until(() => document.querySelector('.motai-tip') === null, '移开停用按钮后收起')

    await press('编辑', true)
    await until(() => document.querySelector('.motai-doc-editor .cm-content') !== null, '编辑态')
    expect('编辑态给出源码', text().includes('# {title} · 工程导航'))
    expect('没改动时不给保存', byExact('保存')?.disabled === true)

    // 改一个字就能保存：脏状态才允许写盘，避免空点一次覆盖模板。
    const editor = document.querySelector('.motai-doc-editor .cm-content') as HTMLElement
    editor.focus()
    document.execCommand('insertText', false, '【自定义】')
    await until(() => byExact('保存')?.disabled === false, '改动后可保存', 5000)
    await press('保存', true)
    await until(() => calls.saveSkeletonDoc.length === 1, '保存骨架的请求')
    expect('保存写的是 README', calls.saveSkeletonDoc[0]?.path === 'README.md')
    await until(() => text().includes('自定义骨架'), '保存后换成自定义骨架')

    // 新建一份自定义文档：自动编号，直接进编辑页。
    await press('‹ 书骨架', true)
    await until(() => rows() === 15, '回到列表')
    await press('新建', true)
    await until(() => calls.createSkeletonDoc.length === 1, '新建文档请求')
    expect('新建落在 world 层', calls.createSkeletonDoc[0]?.layer === 'world')
    await until(() => text().includes('你自己加的文档'), '新建后进编辑页')
    await press('‹ 书骨架', true)
    await until(() => rows() === 16, '自定义文档进列表')
    // Two custom-tier rows now: the layer's own document and the world note.
    expect('新文档标着自定义级别', document.querySelectorAll('.motai-sk-tier-custom').length === 2)

    // ＋ 新建层：目录 + 名称 + 用途，落成一个新组（带它的起始文档）。
    await press('＋ 新建层')
    await until(() => document.querySelector('.motai-layer-dir') !== null, '新建层对话框')
    setInput('.motai-layer-dir', 'scenes')
    setInput('.motai-layer-name', '场次')
    setInput('.motai-layer-purpose', '分镜与场次表')
    await pressDialog('新建')
    await until(() => text().includes('已新建层 scenes'), '新建层的反馈')
    expect('新组带着用途出现在列表', text().includes('分镜与场次表'))
    expect('新建层后多一份起始文档', rows() === 17, `${rows()} 行`)

    // 层选择器里出现它，新建的文档也落在这一层。
    setSelect('.motai-sk-layer-picker', 'scenes')
    await press('新建', true)
    await until(() => calls.createSkeletonDoc.length === 2, '自定义层的新建请求')
    expect('新建文档落在自定义层', calls.createSkeletonDoc[1]?.layer === 'scenes')
    await press('‹ 书骨架', true)
    await until(() => rows() === 18, '自定义层的文档进列表')

    // 从一本书提取：先看预览，再整份替换。
    await press('从书提取')
    await until(() => text().includes('从一本书提取骨架'), '提取对话框')
    await press('提取', true)
    await until(() => text().includes('world/note-09.md'), '提取预览')
    expect('预览标出新增与覆盖', text().includes('新增') && text().includes('覆盖'))
    await press('用作骨架', true)
    await until(() => calls.applySkeleton.length === 1, '应用骨架请求')
    expect('应用写的是三份文档', calls.applySkeleton[0]?.count === 3)
    await until(() => text().includes('已换成这本书的骨架'), '应用反馈')

    // 恢复内置：文档集一起回到 14 份。
    await press('恢复内置骨架')
    await until(() => text().includes('恢复内置骨架？'), '恢复内置的确认')
    await press('恢复内置', true)
    await until(() => text().includes('内置骨架'), '回到内置')
    await until(() => rows() === 14, '文档集回到 14 份')
    expect('恢复内置把文档集也带回来', rows() === 14)

    await press('‹ 设置', true)
    await until(() => document.querySelector('.motai-settings-grid') !== null, '回到设置页')
    expect('从书骨架能回到设置', true)
  },

  /** AI 生成: draft → preview → apply, the custom layer, and the bar after leaving. */
  docgen: async () => {
    await openFirstBook()
    await press('设定', true)
    await until(() => text().includes('世界观规则'), '设定层的文档列表')
    await press('世界观规则')
    await until(() => document.querySelector('.motai-doc') !== null, '文档阅读页')
    expect('阅读页没有生成入口', railExact('AI 生成') === undefined)

    await pressRail('编辑')
    await until(() => byExact('AI 生成') !== undefined, '编辑工具栏的生成入口')
    await pressRail('AI 生成')
    await until(() => document.querySelector('[role="dialog"]') !== null, '生成对话框')
    expect('对话框标出要生成哪份文档', text().includes('《世界观规则》') && text().includes('world/rules.md'))
    expect('对话框说明会参考哪些材料', text().includes('会参考'))
    setInput('[role="dialog"] textarea', '补三条代价规则，每条一句话')
    await pressDialog('生成')
    await until(() => calls.startDocGeneration.length === 1, '生成请求')
    const first = calls.startDocGeneration[0] as Record<string, unknown>
    expect('默认动作是续写', first.action === 'append')
    expect('需求随请求带上', first.instruction === '补三条代价规则，每条一句话')
    expect('目标就是打开的文档', first.path === 'world/rules.md')

    await until(() => text().includes('正在生成草稿'), '运行中的面板')
    expect('运行中说明应用前不改原文', text().includes('应用前不会改动'))
    await until(() => text().includes('追加到末尾'), '草稿预览', 20000)
    expect('预览标出草稿与来源', text().includes('草稿 · 世界观规则'))
    expect('续写预览给出追加说明', text().includes('以下内容将追加到末尾'))
    expect('预览渲染生成正文', text().includes('守灯人：少一段记忆'))

    await pressRail('看对照')
    await until(() => document.querySelector('.motai-rail pre') !== null, '行级对照')
    expect(
      '对照同时有原文与草稿的行',
      (document.querySelectorAll('.motai-rail pre div').length ?? 0) > 3,
    )
    await pressRail('看预览')
    await until(() => document.querySelector('.motai-rail pre') === null, '回到预览')
    expect('预览能切回来', text().includes('以下内容将追加到末尾'))

    await pressRail('追加到末尾')
    await until(() => calls.applyDocGeneration.length === 1, '应用请求')
    expect('应用不绕过冲突检查', (calls.applyDocGeneration[0] as Record<string, unknown>).force === undefined)
    // Wait for the reading page itself: the preview pane also renders the draft body.
    await until(() => text().includes('已应用生成草稿'), '应用完成')
    expect('应用后回到阅读页', document.querySelector('.motai-doc') !== null)
    expect(
      '应用后正文带上生成内容',
      (document.querySelector('.motai-doc')?.textContent ?? '').includes('守灯人：少一段记忆'),
    )
    expect('草稿条不再挂着', !text().includes('有一份未应用的生成草稿'))

    // 自定义层不是特例：它的文档同样有入口，路径也带着自己的层。
    await press('‹ 设定')
    await until(() => byExact('研究') !== undefined, '回列表')
    await press('研究', true)
    await until(() => byExact('＋ 新建') !== undefined, '研究层的文档列表')
    // The tab and the document share a name: the row is the one in the pane,
    // not the tab button in the rail header.
    const researchRow = Array.from(
      document.querySelectorAll<HTMLElement>('.motai-rail button'),
    ).find(
      (node) =>
        !node.classList.contains('motai-rail-tab') && (node.textContent ?? '').trim() === '研究',
    )
    expect('研究层里列出它的文档', researchRow !== undefined)
    researchRow?.click()
    await until(() => document.querySelector('.motai-doc') !== null, '研究文档的阅读页')
    await pressRail('编辑')
    await until(() => byExact('AI 生成') !== undefined, '自定义层的生成入口')
    await pressRail('AI 生成')
    await until(() => document.querySelector('[role="dialog"]') !== null, '自定义层的生成对话框')
    expect('自定义层文档也能生成', text().includes('research/index.md'))
    expect('自定义层的用途进参考说明', text().includes('会参考'))
    await pressDialog('取消')
    await until(() => document.querySelector('[role="dialog"]') === null, '关掉对话框')

    // 离开页面草稿不丢：阅读页给出「未应用草稿」条，能从那里回到预览并放弃。
    await press('‹ 研究')
    await until(() => byExact('＋ 新建') !== undefined, '回到研究层列表')
    await press('设定', true)
    await until(() => text().includes('世界观规则'), '回到设定层')
    await press('世界观规则')
    await until(() => document.querySelector('.motai-doc') !== null, '再次打开文档')
    await pressRail('编辑')
    await until(() => byExact('AI 生成') !== undefined, '再次打开生成入口')
    await pressRail('AI 生成')
    await until(() => document.querySelector('[role="dialog"]') !== null, '第二次生成对话框')
    await pressDialog('生成')
    await until(() => calls.startDocGeneration.length === 2, '第二次生成请求')
    await until(() => text().includes('正在生成草稿') || text().includes('追加到末尾'), '生成开始')
    await pressRail('‹ 设定')
    await until(() => byExact('预览') !== undefined, '回到文档视图')
    await pressRail('预览')
    await until(() => text().includes('有一份未应用的生成草稿'), '阅读页的草稿条', 15000)
    expect('草稿条给出「查看」与「放弃」', railExact('查看') !== undefined && railExact('放弃') !== undefined)
    await pressRail('查看')
    await until(() => text().includes('草稿 · 世界观规则'), '从草稿条回到预览')
    expect('恢复的预览带生成正文', text().includes('守灯人：少一段记忆'))
    await pressRail('放弃')
    await until(() => calls.discardDocGeneration.length === 1, '放弃请求')
    await until(() => text().includes('已丢弃这份生成草稿'), '放弃后的反馈')
    expect('放弃后回到阅读页', document.querySelector('.motai-doc') !== null)
    expect('草稿条消失', !text().includes('有一份未应用的生成草稿'))
  },

  /** 冲突：草稿生成期间原文被改，应用要先警告，`仍然应用` 才写盘。 */
  docgenConflict: async () => {
    await openFirstBook()
    await press('设定', true)
    await until(() => text().includes('世界观规则'), '设定层的文档列表')
    await press('世界观规则')
    await until(() => document.querySelector('.motai-doc') !== null, '文档阅读页')
    await pressRail('编辑')
    await until(() => byExact('AI 生成') !== undefined, '生成入口')
    await pressRail('AI 生成')
    await until(() => document.querySelector('[role="dialog"]') !== null, '生成对话框')
    await pressDialog('生成')
    await until(() => calls.startDocGeneration.length === 1, '生成请求')
    await until(() => text().includes('追加到末尾'), '草稿预览', 20000)

    await pressRail('追加到末尾')
    await until(() => text().includes('生成期间这份文档改过'), '冲突提示')
    expect('冲突时先不写盘', calls.applyDocGeneration.length === 1)
    expect('冲突提示带上字数变化', text().includes('→'))
    expect('冲突时草稿预览还在', text().includes('草稿 · 世界观规则'))

    await pressRail('仍然应用')
    await until(() => calls.applyDocGeneration.length === 2, '强制应用请求')
    expect('仍然应用带上 force', (calls.applyDocGeneration[1] as Record<string, unknown>).force === true)
    await until(() => text().includes('已应用生成草稿'), '强制应用完成')
    expect('强制应用后冲突条消失', !text().includes('生成期间这份文档改过'))
    expect(
      '强制应用后正文带上草稿',
      (document.querySelector('.motai-doc')?.textContent ?? '').includes('守灯人：少一段记忆'),
    )
  },

  /**
   * 会话的选择题：`ask_user_question` 把写作会话停住，面板把同一道题摆在输入栏上。
   * 答题只需要一次点击 + 一次「回答」，人不必离开本章。
   */
  pending: async () => {
    await openFirstBook()
    await until(() => document.querySelector('.motai-pending') !== null, '输入栏上的问题卡')
    expect('问题卡写明是会话在等', text().includes('会话在等你'))
    expect('题目原文进卡片', text().includes('档案室的灯'))
    expect('选项在卡片里', byExact('让他看见') !== undefined)
    expect('卡片给出「去会话」', byText('去会话') !== undefined)

    await press('让他看见')
    await press('回答', true)
    await until(() => calls.answerQuestion.length === 1, '回答投给会话')
    const sent = calls.answerQuestion[0] as {
      sessionId?: string
      callId?: string
      answers?: Array<{ id: string; selected: string[] }>
    }
    expect('回答带上是哪个会话', sent.sessionId === 's1')
    expect('回答落在原来的调用上', sent.callId === 'call-pending-1')
    expect(
      '回答就是点中的那一项',
      (sent.answers ?? [])[0]?.id === 'q1' && (sent.answers ?? [])[0]?.selected.join(',') === '让他看见',
    )
    await until(() => document.querySelector('.motai-pending') === null, '卡片消失')
    expect('答完还留在本章正文里', document.querySelectorAll('.cm-line').length > 3)
  },

  /**
   * 右栏现场：离开工作区再回来，右栏还开着，读的还是原来那份资料。
   *
   * `main()` 在挂载前把上次的样子写进 `motai.memory.v1`，所以这是真的「回来」，
   * 不是点出来的。
   */
  restore: async () => {
    await until(() => document.querySelectorAll('.cm-line').length > 3, '恢复的项目页')
    expect('直接回到上次那本书', text().includes('← 书架'))
    await until(() => document.querySelector('.motai-rail') !== null, '右栏还开着')
    await until(() => document.querySelector('.motai-doc') !== null, '上次那份文档')
    expect('恢复的是原来那篇', text().includes('陆沉'))
    // 卡片头部的 front matter 在阅读视图里是「层级 / 别名」，不是 `tier:` / `aliases:`。
    const meta = document.querySelector('.motai-doc-meta') as HTMLElement | null
    expect('人物卡片的层级与别名有自己的一行', meta !== null)
    expect(
      '层级和别名用中文,不是 YAML 的键',
      (meta?.textContent ?? '').includes('层级') && (meta?.textContent ?? '').includes('别名'),
      meta?.textContent ?? '',
    )
    expect('别名的方括号换成了列表分隔', (meta?.textContent ?? '').includes('阿沉、陈画师'), meta?.textContent ?? '')
    expect(
      '阅读视图里不再出现 tier: / aliases:',
      !(document.querySelector('.motai-doc')?.textContent ?? '').includes('tier:'),
    )
    expect('右栏没有被收成抽屉', document.querySelector('.motai-rail')?.closest('[role="dialog"]') === null)
    let memo: Record<string, unknown> = {}
    try {
      memo = JSON.parse(localStorage.getItem('motai.memory.v1') ?? '{}')
    } catch {
      memo = {}
    }
    expect('右栏的开合写回记忆', memo.railOpen === true)
    expect('开着的那篇也写回记忆', (memo.railDoc as { path?: string } | undefined)?.path === 'cast/lu-chen.md')
  },

  /**
   * 目录折叠：整列能收成一条书脊，每卷能单独收起。
   *
   * 两处都断言「收起来以后还能找到回来的路」：书脊本身是按钮、卷头留着章数，
   * 这正是折叠最容易弄丢的两个地方。
   */
  treeFold: async () => {
    await openFirstBook()
    const chapterRows = (): number => document.querySelectorAll('.motai-pane-tree li').length
    expect('目录一开始展开着三章', chapterRows() === 3)

    // 目录整列的拖动说明 vs. 每一章的标题：内外两层各有自绘卡，内层要压过外层。
    const treeTip = (): string => (document.querySelector('.motai-tip')?.textContent ?? '').trim()
    const chapters = document.querySelector<HTMLElement>('.motai-chapters')
    expect('章节列表不再带原生 title', chapters?.getAttribute('title') === null)
    chapters?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
    await until(() => treeTip() === '拖动章节可调整顺序', '章节列表的拖动说明')
    chapters?.dispatchEvent(
      new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body }),
    )
    await until(() => document.querySelector('.motai-tip') === null, '拖动说明收起')
    const chapterButton = chapters?.querySelector<HTMLElement>('.motai-row > button')
    const chapterLabel = (
      chapterButton?.querySelector('.motai-chapter-title')?.textContent ?? ''
    ).trim()
    expect('章节行按钮有标题文字', chapterLabel.length > 0)
    chapterButton?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
    await until(() => treeTip() === chapterLabel, '章节行的标题说明')
    expect('停在章节上只显示章节标题', treeTip() === chapterLabel, treeTip())
    chapterButton?.dispatchEvent(
      new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body }),
    )
    await until(() => document.querySelector('.motai-tip') === null, '章节标题说明收起')

    const foldTree = async (): Promise<void> => {
      await until(
        () => document.querySelector('button[aria-label="折叠目录"]') !== null,
        '收回目录的按钮',
      )
      ;(document.querySelector('button[aria-label="折叠目录"]') as HTMLButtonElement).click()
    }
    const foldLabel = (): string =>
      document.querySelector('button[aria-label="折叠目录"]')?.textContent ?? ''
    expect('折叠入口写着「折叠目录」', foldLabel().includes('折叠目录'))
    await foldTree()
    await until(() => document.querySelector('.motai-tree-spine') !== null, '目录收成书脊')
    expect('收起后章节列表不在了', chapterRows() === 0)
    const spine = document.querySelector<HTMLButtonElement>('.motai-tree-spine button')
    expect('书脊上有展开按钮', spine !== undefined)
    expect('按钮写着「展开目录」', (spine?.getAttribute('aria-label') ?? '') === '展开目录')
    expect('书脊写着「展开目录」', (document.querySelector('.motai-tree-spine')?.textContent ?? '').includes('展开目录'))
    spine?.click()
    await until(() => document.querySelector('.motai-tree-spine') === null, '目录展开回来')
    expect('展开后章节回来', chapterRows() === 3)

    const foldOf = (label: string): HTMLButtonElement | undefined =>
      Array.from(document.querySelectorAll<HTMLButtonElement>('.motai-pane-tree h3 button')).find(
        (node) => node.getAttribute('aria-label') === label,
      )
    expect('卷头有「收起本卷」', foldOf('收起本卷') !== undefined)
    expect(
      '折叠控件写着「收起」',
      (foldOf('收起本卷')?.textContent ?? '').includes('收起'),
    )
    foldOf('收起本卷')?.click()
    await until(() => foldOf('展开本卷') !== undefined, '第一卷收起')
    expect('收起后它的章节不显示', chapterRows() === 0)
    expect(
      '收起后控件写着「展开」',
      (foldOf('展开本卷')?.textContent ?? '').includes('展开'),
    )
    expect(
      '收起后卷头写着这一卷几章',
      Array.from(document.querySelectorAll('.motai-pane-tree h3')).some((node) =>
        (node.textContent ?? '').includes('3 章'),
      ),
    )
    expect(
      '当前章在这一卷，收起也看得出来',
      Array.from(document.querySelectorAll('.motai-pane-tree h3')).some((node) =>
        (node.textContent ?? '').includes('●'),
      ),
    )
    foldOf('展开本卷')?.click()
    await until(() => chapterRows() === 3, '第一卷展开回来')

    // 两个状态都跟着面板记忆走，不随挂载丢掉。
    foldOf('收起本卷')?.click()
    await until(() => foldOf('展开本卷') !== undefined, '再次收起')
    await foldTree()
    await until(() => document.querySelector('.motai-tree-spine') !== null, '再次收成书脊')
    const readMemo = (): Record<string, unknown> => {
      try {
        return JSON.parse(localStorage.getItem('motai.memory.v1') ?? '{}') as Record<string, unknown>
      } catch {
        return {}
      }
    }
    await until(() => readMemo().treeCollapsed === true, '整列折叠写回记忆')
    await until(() => {
      const folded = readMemo().foldedVolumes as { ids?: string[] } | undefined
      return folded?.ids?.includes('vol-01') === true
    }, '卷的折叠写回记忆')
    expect('两个折叠状态都记住了', true)
  },

  /**
   * 特大字号下的书脊：竖排标签必须是一列。
   *
   * A bigger UI font once pushed 目录 into two right-to-left columns, so the spine
   * read as horizontal "录 目" spilling out of its button. The fix is `nowrap` plus a
   * button that grows with its content; both are visible in the label's box.
   */
  xlargeTreeFold: async () => {
    await openFirstBook()
    expect(
      '特大档的目录头按钮没被挤扁',
      clippedButtons().length === 0,
      clippedButtons().join(' / '),
    )
    ;(document.querySelector('button[aria-label="折叠目录"]') as HTMLButtonElement).click()
    await until(() => document.querySelector('.motai-tree-spine') !== null, '特大档的书脊')
    const label = document.querySelector<HTMLElement>('[data-tree-spine-label]')
    expect('书脊上写着「目录」', label !== null)
    if (label === null) return
    expect('目录是竖排', getComputedStyle(label).writingMode === 'vertical-rl')
    const box = label.getBoundingClientRect()
    expect('竖排标签只占一列（没有断成两列）', box.height > box.width * 1.5, `${box.width}×${box.height}`)
    expect('竖排标签没被按钮裁掉', label.scrollHeight <= label.clientHeight + 1)
    expect('书脊还是 40px 宽', document.querySelector<HTMLElement>('.motai-tree-spine')?.getBoundingClientRect().width === 40)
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
  get: (name: string) =>
    name === 'uiWorkspace'
      ? { pickDirectory: async () => '/tmp/MoTai-2' }
      : undefined,
  effect: (run: () => void) => {
    run()
    return () => undefined
  },
} as unknown as ClientContext

async function main(): Promise<void> {
  // Second load of the reload flow: the stored preference is the thing under test.
  const reload = CASE === 'appearanceReload' && reloadPhase() === '1'
  try {
    localStorage.removeItem('motai.memory.v1')
    if (!reload) localStorage.removeItem('motai.appearance.v1')
    // 制作面已从界面上禁用（页签只给「功能未完成」）：这些流程从记忆里的制作面起步，
    // 依然把制作台本身测完，只是不再走那个页签。
    if (CASE.startsWith('make')) {
      localStorage.setItem(
        'motai.memory.v1',
        JSON.stringify({ screen: 'project', bookId: 'b_0001', mode: 'make' }),
      )
    }
    // The restore flow starts from a desk that was left with its rail open on a doc.
    if (CASE === 'restore') {
      localStorage.setItem(
        'motai.memory.v1',
        JSON.stringify({
          screen: 'project',
          bookId: 'b_0001',
          chapterId: 'chapters/vol-01/ch-0001-无籍.md',
          railTab: 'cast',
          railOpen: true,
          railDoc: { path: 'cast/lu-chen.md' },
        }),
      )
    }
    // The xlarge flows start from a seeded 特大 preference; every other flow starts clean.
    if (CASE.startsWith('xlarge')) localStorage.setItem('motai.appearance.v1', JSON.stringify({ uiSize: 'xlarge' }))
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
