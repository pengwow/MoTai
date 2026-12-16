/**
 * Stand-in for `src/client/api.ts` inside the render harness.
 *
 * The harness exists to screenshot the REAL components (not a mock-up), so the
 * only thing faked is the transport: every call resolves with canned data shaped
 * like the host's responses.
 */

/** 由 esbuild define 注入（两个 harness 都从 package.json 取），截图里的版本号不会写错。 */
declare const __MOTAI_VERSION__: string
import { generatedCover } from '../../src/client/cover'
import { summarizeWriting } from '../../src/core/ledger'
import { titleFromContent } from '../../src/core/docs'
import { searchDocs, type SearchDoc, type SearchScope } from '../../src/core/search'
import {
  SKELETON_CONTRACT_PATHS,
  SKELETON_OPTIONAL_PATHS,
  nextSkeletonPath,
  skeletonLayerOf,
  skeletonTier,
  sortSkeletonPaths,
} from '../../src/core/skeleton'
import {
  BUILTIN_SKELETON_PATHS,
  SKELETON_TITLE_TOKEN,
  newDocSkeleton,
  seedDocContent,
} from '../../src/core/templates'
import type {
  BeatsContent,
  BookListEntry,
  BookTree,
  BrokenBook,
  ChapterContent,
  ChapterNode,
  ChapterStatus,
  CoverDraft,
  ImageModelView,
  ImageProviderPreset,
  LoreContent,
  LoreEntry,
  MotaiState,
  MotaiSettings,
  PendingAnswerItem,
  PendingView,
  PublishPlan,
  PublishView,
  SnapshotEntry,
} from '../../src/core/types'

/** `ai=done` in the shot's query: the agent has already saved a cover. */
const params = new URLSearchParams(
  (window as unknown as { __HARNESS_QUERY__?: string }).__HARNESS_QUERY__ ?? '',
)

/** Mirrors the real Client's ApiError, so `instanceof` and `isConflict` work. */
export class ApiError extends Error {
  readonly code: string
  readonly status: number
  readonly details: unknown

  constructor(code: string, message: string, status: number, details?: unknown) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.status = status
    this.details = details
  }

  get isConflict(): boolean {
    return this.code === 'conflict'
  }
}

export const settings: MotaiSettings = {
  autosaveMs: 800,
  contextBudgetBytes: 16 * 1024,
  defaultExportFormat: 'md',
  snapshotPerTurn: true,
  defaultModel: { provider: 'p_deep', model: 'm_think' },
  // `goals=1` in the shot's query fills both goals so the goal-aware shelf is exercised too.
  dailyGoal: params.get('goals') === '1' ? 2000 : 0,
  weeklyGoal: params.get('goals') === '1' ? 12000 : 0,
  shelfModules: { today: true, streak: true, triage: true, hero: true, activity: true, recent: true, week: true, status: true, progress: true },
}

/** One routable provider, one local one, and one that failed to list. */
const catalog = {
  default: { provider: 'p_deep', model: 'm_think' },
  book: { provider: 'p_deep', model: 'm_think', reasoningEffort: 'low' },
  effective: { provider: 'p_deep', model: 'm_think', reasoningEffort: 'low' },
  groups: [
    {
      id: 'p_deep',
      name: 'DeepSeek',
      models: [
        { id: 'm_big', name: 'DeepSeek V3.2', description: '128k' },
        {
          id: 'm_think',
          name: 'DeepSeek R1',
          reasoning: {
            efforts: [
              { id: 'low', name: '低' },
              { id: 'mid', name: '中' },
              { id: 'high', name: '高' },
            ],
            defaultEffort: 'mid',
          },
        },
      ],
    },
    { id: 'p_local', name: '本地', models: [{ id: 'm_coder', name: 'ollama · deepseek-coder', description: '32k' }] },
  ],
  failures: [{ id: 'p_fail', name: '备用供应商', message: '密钥无效' }],
  unavailable: false,
}
/** `nomodels=1`: a fresh install where no provider is configured yet. */
const emptyCatalog = {
  default: null,
  book: null,
  effective: null,
  groups: [] as [],
  failures: [] as [],
  unavailable: false,
}

const now = Date.now()

const book = (
  id: string,
  title: string,
  author: string,
  color: string,
  chapters: number,
  words: number,
  extra: {
    tags?: string[]
    coverUrl?: string
    summary?: string
    serialStatus?: BookListEntry['serialStatus']
    plannedChapters?: number
  } = {},
) => ({
  id,
  title,
  author,
  summary: extra.summary ?? '',
  tags: extra.tags ?? [],
  coverColor: color,
  ...(extra.coverUrl ? { coverUrl: extra.coverUrl } : {}),
  chapterCount: chapters,
  words,
  updatedAt: new Date(now - 1000 * 60 * 12).toISOString(),
  serialStatus: extra.serialStatus ?? 'serial',
  ...(extra.plannedChapters ? { plannedChapters: extra.plannedChapters } : {}),
})

const day = (offset: number): string => {
  const date = new Date(now)
  date.setDate(date.getDate() - offset)
  const month = `${date.getMonth() + 1}`.padStart(2, '0')
  const dayOfMonth = `${date.getDate()}`.padStart(2, '0')
  return `${date.getFullYear()}-${month}-${dayOfMonth}`
}

/** Daily word ledger sample: wrote on most of the last week, skipped a day, plus some older history. */
const seedLedger = (): Record<string, number> => {
  const ledger: Record<string, number> = {}
  const entries: Array<[number, number]> = [
    [0, 1250], [1, 820], [2, 2400], [4, 1600], [5, 430], [6, 1980],
    [8, 700], [9, 3100], [12, 1200], [15, 560], [23, 890], [30, 1500],
    [45, 2000], [60, 1100], [90, 2200], [140, 600], [200, 1800], [260, 950], [300, 1300],
  ]
  for (const [offset, words] of entries) ledger[day(offset)] = words
  return ledger
}

const recent = [
  {
    bookId: 'b_0001',
    bookTitle: '长夜灯行',
    coverColor: '#6f5a76',
    chapterId: 'chapters/vol-01/ch-0002-第一盏灯.md',
    chapterTitle: '第一盏灯',
    chapterNumber: 2,
    volumeTitle: '第一卷 灯芯',
    words: 4012,
    at: new Date(now - 12 * 60_000).toISOString(),
  },
  {
    bookId: 'b_0002',
    bookTitle: '望春台',
    coverColor: '#5f7a68',
    chapterId: 'chapters/vol-01/ch-0018-春宴散.md',
    chapterTitle: '春宴散',
    chapterNumber: 18,
    volumeTitle: '第二卷 上城',
    words: 6880,
    at: new Date(now - 26 * 3600_000).toISOString(),
  },
  {
    bookId: 'b_0001',
    bookTitle: '长夜灯行',
    coverColor: '#6f5a76',
    chapterId: 'chapters/vol-01/ch-0001-无籍.md',
    chapterTitle: '无籍',
    chapterNumber: 1,
    volumeTitle: '第一卷 灯芯',
    words: 3388,
    at: new Date(now - 30 * 3600_000).toISOString(),
  },
  {
    bookId: 'b_0002',
    bookTitle: '望春台',
    coverColor: '#5f7a68',
    chapterId: 'chapters/vol-01/ch-0017-柳浪.md',
    chapterTitle: '柳浪',
    chapterNumber: 17,
    volumeTitle: '第二卷 上城',
    words: 5204,
    at: new Date(now - 3 * 86400_000).toISOString(),
  },
  {
    bookId: 'b_0002',
    bookTitle: '望春台',
    coverColor: '#5f7a68',
    chapterId: 'chapters/vol-01/ch-0016-灯影.md',
    chapterTitle: '灯影',
    chapterNumber: 16,
    volumeTitle: '第二卷 上城',
    words: 4915,
    at: new Date(now - 4 * 86400_000).toISOString(),
  },
]

export const state: MotaiState = {
  schemaVersion: '3',
  lastBookId: 'b_0001',
  settings,
  recent,
  activity: {
    days: [6, 5, 4, 3, 2, 1, 0].map(day),
    counts: [2, 4, 1, 3, 0, 2, 3],
  },
  // `ledger=none`: a fresh install / old library with no daily word ledger yet.
  writing: summarizeWriting(params.get('ledger') === 'none' ? {} : seedLedger(), new Date(now)),
  triage: {
    drafts: 3,
    books: [
      { bookId: 'b_0001', title: '长夜灯行', drafts: 2 },
      { bookId: 'b_0002', title: '望春台', drafts: 1 },
    ],
  },
  books: [
    book('b_0001', '长夜灯行', '无籍客', '#6f5a76', 2, 7400, {
      tags: ['悬疑', '民国', '长篇'],
      summary: '守灯人江烬数了七年铜板，直到巷口那盏灯在第七个夜里灭了一回。',
      coverUrl: generatedCover('长夜灯行', '无籍客').url,
      plannedChapters: 28,
    }),
    book('b_0002', '望春台', '无籍客', '#5f7a68', 18, 92000, {
      tags: ['古装', '群像'],
      coverUrl: generatedCover('望春台', '无籍客').url,
      serialStatus: 'completed',
    }),
    book('b_0003', '旧港的灯', '无籍客', '#8a5f4a', 0, 0, { tags: ['都市'], serialStatus: 'paused' }),
  ],
}

const chapter = (id: string, title: string, number: number, words: number, status: 'draft' | 'done') => ({
  id,
  title,
  number,
  words,
  status,
})

/** `layout=2` renders the same book as a layered (v2) one, so the new tabs get shots. */
const layered = params.get('layout') === '2'

export const tree: BookTree = {
  book: {
    schemaVersion: layered ? 2 : 1,
    id: 'b_0001',
    title: '长夜灯行',
    author: '无籍客',
    summary: '',
    coverColor: '#6f5a76',
    order: 0,
    createdAt: new Date(now - 86400_000).toISOString(),
    updatedAt: new Date(now).toISOString(),
    volumeTitles: { 'vol-01': '第一卷 灯芯', 'vol-02': '第二卷 上城' },
  },
  words: 7400,
  volumes: [
    {
      id: 'vol-01',
      title: '第一卷 灯芯',
      chapters: [
        chapter('chapters/vol-01/ch-0001-无籍.md', '无籍', 1, 3388, 'done'),
        chapter('chapters/vol-01/ch-0002-第一盏灯.md', '第一盏灯', 2, 4012, 'draft'),
        chapter('chapters/vol-01/ch-0003-夜瘾.md', '夜瘾', 3, 0, 'draft'),
      ],
    },
    { id: 'vol-02', title: '第二卷 上城', chapters: [] },
  ],
}

const chapterText = [
  '# 第二章 第一盏灯',
  '',
  '雨停的时候，江烬正蹲在灯柱底下数铜板。他数到第七个，指腹摸到一枚豁了口子的，便把它翻过来对着天看——缺口里没有光，只有一层薄灰。',
  '',
  '“又是豁的。”老瞎子在他背后开口，声音像砂纸擦过木头，“你爹当年也这么数，数到第七个就停，说剩下的留着买灯油。”',
  '',
  '江烬没接话。他把铜板一枚枚码回掌心，指节抵着掌纹，像在按住什么东西不让它跳出来。',
  '',
  '巷口那盏天灯忽地一暗，又亮起来。亮得比方才更白，白得把青石板照出骨头的颜色。江烬抬头去看，眼里映着那一豆火，忽然觉得后颈发凉。',
  '',
  '老瞎子伸手按住他的肩：“别看了。灯会数到第七盏就有人来。”',
].join('\n')

const content: ChapterContent = {
  id: 'chapters/vol-01/ch-0002-第一盏灯.md',
  title: '第一盏灯',
  content: chapterText,
  etag: 'e1',
  words: 4012,
}

/** `dense=1`: a longer chapter list, so the tree design demos show real density. */
if (params.get('dense') === '1') {
  const extra = [
    ['灯市', 3180, 'draft'],
    ['旧信', 4020, 'done'],
    ['渡口', 2210, 'draft'],
    ['铜镜', 5100, 'done'],
    ['夜船', 2760, 'draft'],
    ['纸灰', 3310, 'draft'],
    ['春祭', 4480, 'done'],
    ['断桥', 1900, 'draft'],
    ['冷灶', 3620, 'draft'],
  ] as const
  const target = [0, 0, 1, 0, 1, 0, 0, 1, 0]
  for (const [index, [title, words, status]] of extra.entries()) {
    const volume = tree.volumes[target[index] ?? 0] ?? tree.volumes[0]!
    const number = volume.chapters.length + 1
    volume.chapters.push({
      id: `chapters/${volume.id || 'vol-01'}/ch-${String(number).padStart(4, '0')}-${title}.md`,
      title,
      number,
      words,
      status,
    })
  }
  tree.words = tree.volumes.reduce(
    (sum, volume) => sum + volume.chapters.reduce((inner, chapter) => inner + chapter.words, 0),
    0,
  )
}

const entry = (
  path: string,
  name: string,
  group: string,
  level: 'name' | 'brief' | 'full',
  words: number,
  summary: string,
): LoreEntry => ({ path, group, name, title: name, level, aliases: [], words, summary })

const lore: LoreEntry[] = [
  entry('setting/lore/人物/江烬.md', '江烬', '人物', 'brief', 120, '守灯人，数铜板总要数到七。'),
  entry('setting/lore/人物/老瞎子.md', '老瞎子', '人物', 'full', 260, '巷子里的说书人。'),
  entry('setting/lore/地点/黑巷七区.md', '黑巷七区', '地点', 'name', 40, ''),
]

const versions: SnapshotEntry[] = [
  {
    ref: 'a1b2c3d4e5f60718293a',
    short: 'a1b2c3d',
    time: new Date(now - 3600_000).toISOString(),
    subject: '第 12 轮（Agent）',
  },
  {
    ref: 'd4e5f60718293a4b5c6d',
    short: 'd4e5f60',
    time: new Date(now - 7200_000).toISOString(),
    subject: '第 11 轮（Agent）',
  },
]

/**
 * 图片模型的替身。
 *
 * `image=none` 是没有配过的那间书库；`image=bad` 是密钥被服务商拒了；
 * 其余情况都是可用的一份配置。截图与 UI 冒烟都从这里取，所以两种状态都能演。
 */
const IMAGE_PRESETS: ImageProviderPreset[] = [
  {
    id: 'openai',
    name: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-image-1',
    priceNote: '按张计费',
    async: false,
  },
  {
    id: 'siliconflow',
    name: '硅基流动',
    baseUrl: 'https://api.siliconflow.cn/v1',
    model: 'Kwai-Kolors/Kolors',
    priceNote: '按张计费',
    async: false,
  },
  {
    id: 'ark',
    name: '火山方舟',
    baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
    model: 'doubao-seedream-4-0-250828',
    priceNote: '按张计费',
    async: true,
  },
  {
    id: 'dashscope',
    name: '阿里百炼',
    baseUrl: 'https://dashscope.aliyuncs.com/api/v1',
    model: 'wanx2.1-t2i-plus',
    priceNote: '按张计费',
    async: true,
  },
  {
    id: 'zhipu',
    name: '智谱 BigModel',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    model: 'cogview-3-flash',
    priceNote: '按张计费',
    async: false,
  },
  {
    id: 'custom',
    name: '自定义',
    baseUrl: '',
    model: '',
    priceNote: '按服务商',
    async: false,
  },
]

const imageMode = params.get('image') ?? 'ready'
let imageHasKey = imageMode !== 'none'
let imageSettings = {
  provider: 'openai' as const,
  baseUrl: 'https://api.openai.com/v1',
  model: 'gpt-image-1',
  lastCheck:
    imageMode === 'none'
      ? null
      : imageMode === 'bad'
        ? { at: new Date().toISOString(), ok: false, message: '密钥无效（HTTP 401）' }
        : { at: new Date().toISOString(), ok: true, message: '地址与密钥可用（这一步没有出图，不计费）' },
}

/**
 * 假的「模型画的图」：真 canvas、真 JPEG，好让裁切与排版走真实路径。
 *
 * 供应商那一侧是唯一假的地方，所以这里画一张确定的夜色，而不是真的调模型。
 */
let artCache: string | null = null
function demoArt(): string {
  if (artCache !== null) return artCache
  const canvas = document.createElement('canvas')
  canvas.width = 768
  canvas.height = 1152
  const context = canvas.getContext('2d')
  if (!context) return ''
  const { width, height } = canvas
  const sky = context.createLinearGradient(0, 0, 0, height)
  sky.addColorStop(0, '#1b2231')
  sky.addColorStop(0.6, '#111722')
  sky.addColorStop(1, '#070a0e')
  context.fillStyle = sky
  context.fillRect(0, 0, width, height)
  const moonX = width * 0.68
  const moonY = height * 0.22
  const halo = context.createRadialGradient(moonX, moonY, 8, moonX, moonY, 170)
  halo.addColorStop(0, 'rgba(232,222,196,0.34)')
  halo.addColorStop(1, 'rgba(232,222,196,0)')
  context.fillStyle = halo
  context.fillRect(0, 0, width, height)
  context.fillStyle = '#e6dcc2'
  context.beginPath()
  context.arc(moonX, moonY, 42, 0, Math.PI * 2)
  context.fill()
  context.fillStyle = '#0b1017'
  let x = -20
  let seed = 9176
  const random = (): number => {
    seed = (seed * 1103515245 + 12345) % 2147483648
    return seed / 2147483648
  }
  while (x < width + 20) {
    const w = 56 + random() * 96
    const h = 80 + random() * 170
    context.fillRect(x, height * 0.9 - h, w, h)
    x += w + 6
  }
  const haze = context.createLinearGradient(0, height * 0.6, 0, height)
  haze.addColorStop(0, 'rgba(150,170,190,0)')
  haze.addColorStop(1, 'rgba(46,60,78,0.5)')
  context.fillStyle = haze
  context.fillRect(0, 0, width, height)
  artCache = canvas.toDataURL('image/jpeg', 0.86)
  return artCache
}

/** Everything the panel asked the Host to do, in order, for the UI smoke. */
export const calls: {
  writeRequest: Array<Record<string, unknown>>
  reveal: Array<Record<string, unknown>>
  exportBook: Array<Record<string, unknown>>
  saveChapter: Array<{ bookId: string; chapterId: string; content: string }>
  adopt: string[]
  saveBookDoc: Array<Record<string, unknown>>
  createBookDoc: Array<Record<string, unknown>>
  deleteBookDoc: Array<Record<string, unknown>>
  restoreBookDoc: Array<Record<string, unknown>>
  startAnalysis: Array<Record<string, unknown>>
  applyAnalysis: Array<Record<string, unknown>>
  saveReadme: Array<Record<string, unknown>>
  saveSkeletonDoc: Array<Record<string, unknown>>
  createSkeletonDoc: Array<Record<string, unknown>>
  applySkeleton: Array<Record<string, unknown>>
  librarySwitch: Array<Record<string, unknown>>
  libraryExport: string[]
  libraryImport: Array<Record<string, unknown>>
  createChapter: Array<Record<string, unknown>>
  startDocGeneration: Array<Record<string, unknown>>
  applyDocGeneration: Array<Record<string, unknown>>
  discardDocGeneration: Array<Record<string, unknown>>
  search: Array<Record<string, unknown>>
  answerQuestion: Array<Record<string, unknown>>
  prodItemDelete: Array<Record<string, unknown>>
  prodSceneDelete: Array<Record<string, unknown>>
  prodItemCreate: Array<Record<string, unknown>>
  readChapter: string[]
  saveSettings: Array<Record<string, unknown>>
  createBook: Array<Record<string, unknown>>
  updateBook: Array<Record<string, unknown>>
  startGuide: string[]
} = {
  writeRequest: [],
  reveal: [],
  exportBook: [],
  saveChapter: [],
  adopt: [],
  saveBookDoc: [],
  createBookDoc: [],
  deleteBookDoc: [],
  restoreBookDoc: [],
  startAnalysis: [],
  applyAnalysis: [],
  saveReadme: [],
  saveSkeletonDoc: [],
  createSkeletonDoc: [],
  applySkeleton: [],
  librarySwitch: [],
  libraryExport: [],
  libraryImport: [],
  createChapter: [],
  startDocGeneration: [],
  applyDocGeneration: [],
  discardDocGeneration: [],
  search: [],
  answerQuestion: [],
  prodItemDelete: [],
  prodSceneDelete: [],
  prodItemCreate: [],
  readChapter: [],
  saveSettings: [],
  createBook: [],
  updateBook: [],
  startGuide: [],
}

/** Last write mode asked for; the fake session answers accordingly. */
let lastMode = 'continue'
/** Mode of each request id, so an answer can match its own action. */
const modeOfRequest = new Map<string, string>()
/** `hold=1`: answers wait until the case calls `releaseAnswer()`. */
const holdAnswers = params.get('hold') === '1'
const answered = new Set<string>()
/** `busy=1`: the session reports the pending request as still queued (a chat turn holds it). */
const busyHeld = params.get('busy') === '1'
/** `createfail=1`: createBook rejects, to exercise the in-dialog error line. */
const createFails = params.get('createfail') === '1'
/** The oldest request the fake session has taken but not answered. */
function pendingId(): string | undefined {
  for (let index = 1; index <= calls.writeRequest.length; index += 1) {
    const id = `req-${index}`
    if (!answered.has(id)) return id
  }
  return undefined
}

/** Test hook: let the session answer the oldest pending request. */
export function releaseAnswer(): string | undefined {
  const id = pendingId()
  if (id !== undefined) answered.add(id)
  return id
}

/** Test hook: the id of the oldest pending request. */
export function waitingRequest(): string | undefined {
  return pendingId()
}

/**
 * `sync=1`: the fake Agent leaves a changed chapter behind when it is asked to
 * continue, so the poll adopts the file and the panel can show what that does to a
 * settled chapter (`sync` ui-smoke case).
 */
const agentWrites = params.get('sync') === '1'

/** Folders the repair strip offers; `adoptBook` takes one off the list. */
let broken: BrokenBook[] = [
  { dir: '旧稿子', reason: 'missing-meta', chapterCount: 12 },
  { dir: '改过名的', reason: 'id-mismatch', id: 'b_00k9x2zq', title: '长夜灯行', chapterCount: 38 },
  { dir: '副本', reason: 'duplicate-id', id: 'b_0001', title: '望春台', chapterCount: 4 },
]

/**
 * Settings → 书骨架: a mutable copy of the built-in skeleton, so the panel's edit,
 * create, extract and reset flows round-trip the way they do against real files.
 */
const skeletonFiles = new Map<string, string>()
for (const path of BUILTIN_SKELETON_PATHS) {
  const seed = seedDocContent(path, 'zh', SKELETON_TITLE_TOKEN)
  if (seed !== undefined) skeletonFiles.set(path, seed)
}
let skeletonSource: 'builtin' | 'custom' = 'builtin'

/**
 * Declarations of the author's own layers (`<id>/_layer.json`), kept beside the files
 * because the declaration is metadata rather than a document the panel opens.
 */
const layerDeclarations = new Map<string, { title: string; hint: string }>()
const BUILTIN_LAYER_IDS = ['world', 'cast', 'plot', 'state'] as const

function declareLayer(id: string, title: string, hint: string): void {
  layerDeclarations.set(id, { title, hint })
  skeletonFiles.set(`${id}/_layer.json`, `${JSON.stringify({ title, hint }, null, 2)}\n`)
}

/** The layer table the Host reports: built-in four first, then the author's own. */
function layerListStub() {
  return [
    ...BUILTIN_LAYER_IDS.map((id) => ({ id, title: null as string | null, hint: '', builtin: true })),
    ...[...layerDeclarations.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([id, meta]) => ({ id, title: meta.title, hint: meta.hint, builtin: false })),
  ]
}

/**
 * One author-created layer in the skeleton and in the book, so the rail screenshot and
 * the ui-smoke case both show what a seventh tab looks like without a real Host.
 */
declareLayer('research', '研究', '现实考据与原型，写作时按需查')
skeletonFiles.set('research/index.md', '# 研究\n\n> 现实考据与原型，写作时按需查\n\n## 用途\n\n- （考据）\n')
skeletonSource = 'custom'

function skeletonOf(path: string) {
  const content = skeletonFiles.get(path) ?? seedDocContent(path, 'zh', SKELETON_TITLE_TOKEN) ?? ''
  const tier = skeletonTier(path)
  return {
    path,
    layer: skeletonLayerOf(path, layerListStub().map((layer) => layer.id)),
    tier,
    title: titleFromContent(path, content),
    content,
    words: content.length,
    // A turned-off optional document is still listed, with its built-in text readable.
    enabled: skeletonFiles.has(path) || tier === 'contract',
  }
}

function skeletonViewStub() {
  const paths = sortSkeletonPaths([
    ...new Set([...SKELETON_CONTRACT_PATHS, ...SKELETON_OPTIONAL_PATHS, ...skeletonFiles.keys()]),
  ]).filter((path) => !path.endsWith('/_layer.json'))
  return {
    source: skeletonSource,
    updatedAt: skeletonSource === 'custom' ? new Date().toISOString() : null,
    layers: layerListStub(),
    docs: paths.map((path) => {
      const { content, ...ref } = skeletonOf(path)
      return ref
    }),
  }
}

/**
 * The chapter as it currently is on "disk". `saveChapter` moves it, so the
 * panel's post-save read-back (the agent's file-adoption poll) sees its own
 * write instead of the fixture.
 */
let liveText = content.content
let liveEtag = 'e1'

/** The neighbouring chapter, quoted inside a hit so the jump has somewhere to go. */
const secondChapter = tree.volumes[0].chapters[1]!
const secondText = `${secondChapter.title}\n\n灯市收摊前，她把最后三枚铜板压在灯座下，算是替无籍留了一条后路。\n`
const firstChapter = tree.volumes[0].chapters[0]!
/** A document body that shares the manuscript's vocabulary, so a doc hit reads real. */
const rulesText = `# 世界观规则\n\n灯油按盏计价。灯市收摊前，一枚铜板换一勺灯油，账记在守灯人的木牌上。\n\n铜板不足时，可以替灯主守一夜灯抵账。\n`

/** Set once the editor asks for a cover — until then there is nothing to fetch. */
let coverAsked = false
/** Stands in for the SVG the agent would write; same shape, same size class. */
const aiCover = generatedCover('长夜灯行', '沈砚', 2).url

/** One document row of the layered view; `slot` is absent for arcs and cards. */
type StubDoc = {
  layer: string
  path: string
  title: string
  slot?: string
  tier?: 'S' | 'A' | 'B' | 'C'
  exists: boolean
}

function doc(
  layer: StubDoc['layer'],
  slot: string | undefined,
  path: string,
  title: string,
  tier?: 'S' | 'A' | 'B' | 'C',
): StubDoc {
  return {
    layer,
    path,
    title,
    exists: true,
    ...(slot === undefined ? {} : { slot }),
    ...(tier === undefined ? {} : { tier }),
  }
}

/** The layered book's files: mutable so 新建 / 删除 / 恢复 round-trip in the harness. */
const layeredDocs: StubDoc[] = [
  doc('world', 'world.rules', 'world/rules.md', '世界观规则'),
  doc('world', 'world.timeline', 'world/timeline.md', '真相时间线'),
  doc('world', 'world.clues', 'world/clues.md', '线索账本'),
  doc('world', 'world.style', 'world/style.md', '文风纪律'),
  doc('world', undefined, 'world/arcs/arc-01.md', '永安公寓'),
  doc('world', undefined, 'world/arcs/arc-02.md', '第十三中学'),
  doc('cast', 'cast.index', 'cast/index.md', '人物索引'),
  doc('cast', undefined, 'cast/lu-chen.md', '陆沉', 'S'),
  doc('cast', undefined, 'cast/cheng-lin.md', '程凛', 'S'),
  doc('cast', undefined, 'cast/lin-shuo.md', '林朔', 'A'),
  doc('plot', 'plot.outline', 'plot/outline.md', '总纲'),
  doc('plot', 'plot.machine', 'plot/state-machine.md', '情节线状态机'),
  doc('state', 'state.facts', 'state/facts.md', '已确立事实'),
  doc('state', 'state.cast', 'state/cast-state.md', '人物状态'),
  doc('state', 'state.foreshadowing', 'state/foreshadowing.md', '伏笔清单'),
  doc('state', 'state.hooks', 'state/hooks.md', '钩子清单'),
  doc('state', 'state.tropes', 'state/tropes.md', '桥段记录'),
  doc('research', undefined, 'research/index.md', '研究'),
]

const DOC_SLOT_PATHS: Record<string, string> = {
  'world.rules': 'world/rules.md',
  'world.timeline': 'world/timeline.md',
  'world.clues': 'world/clues.md',
  'cast.index': 'cast/index.md',
  'plot.outline': 'plot/outline.md',
  'plot.machine': 'plot/state-machine.md',
  'state.facts': 'state/facts.md',
  'state.cast': 'state/cast-state.md',
  'state.foreshadowing': 'state/foreshadowing.md',
  'state.hooks': 'state/hooks.md',
  'state.tropes': 'state/tropes.md',
  'world.style': 'world/style.md',
}

function docPathOf(slot: string): string {
  return DOC_SLOT_PATHS[slot] ?? `${slot.replace('.', '/')}.md`
}

/** The book's navigation page; mutable so the dialog's edit round-trip is visible. */
let readmeText = `# 长夜灯行 · 工程导航

> 这本书的目录就是工作台：五层各管一类东西。

## 五层

- world/ 真相层
- cast/ 人物
- plot/ 情节
- state/ 活文件
- chapters/ 正文
- world/style.md 文风纪律
`

/** Canned document bodies, so the editor shows real text instead of a blank box. */
const docContent: Record<string, string> = {
  'world/rules.md': `# 世界观规则

> 这一层是真相：读者暂时看不到，Agent 写的时候必须遵守。

## 一、世界基本法则

- 每一盏灯都要有人守；灯灭则街区失名。
- 名字一旦被写下，就不能再改。

## 二、力量来源与代价

- 借灯的人，先交出自己的一段记忆。
`,
  'cast/lu-chen.md': `---
tier: S
aliases: [阿沉, 陈画师]
---

# 陆沉

> 一人一卡。tier 写 S/A/B/C（缺省算未分层），别名写进 aliases。

## 五维

- 欲望：把名字找回来
- 恐惧：再被写下一遍
- 能力：读灯
- 关系：与无籍同门
- 秘密：他点过第一盏灯

## 出场与弧线

- 首次出场：第一章
- 这一部里要完成的转变：从守灯人变成点灯人
`,
  'research/index.md': `# 研究

> 现实考据与原型，写作时按需查；不进每章上下文。

## 用途

- 灯市的原型：旧时夜市与守夜人。
- 名字与失忆：民间"叫魂"传说的变体。
`,
  'state/facts.md': `# 已确立事实

> 锁死。每加一条都要带章号锚点；要改必须写"改于 ch-00xx：……"。

- [ch-0001] 无籍的左手有一道旧疤，是七岁那年的灯油烫的。
- [ch-0002] 第一盏灯是由守灯人点燃的，不是在灯市买的。
`,
  'plot/state-machine.md': `# 情节线状态机

> 每条线各跑一个五阶段循环：蓄势 → 触发 → 升级 → 高潮 → 收束。Agent 每章动笔前看各线在第几段。

## 一、各线现状

| 线 | 当前阶段 | 下一步 | 收束条件 |
| --- | --- | --- | --- |
| 主线 | 蓄势 | 第一章的触发事件 | 幕后主使现身 |
| 感情线 | 未确立 | 等第一场对手戏 | 两人和解 |

<!-- motai:auto:begin -->
- [ch-0001] 只有前言，没有一条线换过阶段。
- [ch-0002] 第一盏灯点起来，灯市上多了一个生面孔。
<!-- motai:auto:end -->
`,
  'world/style.md': `# 文风纪律

> 硬约束：这一页写的是这本书"怎么写"，不是"写什么"。

## 禁用

- 不写"仿佛""不禁"这类 AI 腔的连接词。
- 不用感叹号收尾：情绪靠动作，不靠标点。

## 视角

- 第三人称限知，只跟无籍；别人的心理只能从他看见的动作推。
`,
  'cast/index.md': `# 人物索引

| 层级 | 人物 | 一句话 |
| --- | --- | --- |
| S | 陆沉 | 主角，记得所有不该记得的事 |
| S | 程凛 | 反派，管着上城的灯 |
| A | 林朔 | 队友，嘴快 |
`,
}

/**
 * Chapter status is a property of the text, not a permission: the fixture's first
 * chapter is settled, and any write to it reopens it as a draft — the same rule the
 * Host applies, so the panel's badge, rail dot and receipts can be driven in a test.
 */
const SETTLED_CHAPTER = 'chapters/vol-01/ch-0001-无籍.md'
/** 每章的定稿状态：定稿是这一版正文的属性，测试要能改任何一章，不只第一张。 */
const statusOf = new Map<string, ChapterStatus>([[SETTLED_CHAPTER, 'done']])
/** Chapters the panel created through the API, appended to the last volume. */
const createdChapters: ChapterNode[] = []
const liveTree = (): BookTree => {
  const last = tree.volumes.length - 1
  return {
    ...tree,
    volumes: tree.volumes.map((volume, index) => ({
      ...volume,
      chapters: [
        ...volume.chapters.map((chapter) => ({ ...chapter, status: statusOf.get(chapter.id) ?? chapter.status })),
        ...(index === last ? createdChapters : []),
      ],
    })),
  }
}

/** `analysisReady=1`: a finished run with two staged documents, for the apply flow. */
const analysisReady = params.get('analysisReady') === '1'
/** `analysisStale=1`: the running pane after 90 silent seconds, for the amber hint. */
const analysisStale = params.get('analysisStale') === '1'

/**
 * `pending=writing`: the writing Session is stopped on `ask_user_question`.
 * `pending=analysis`: the recognition run is, so the rail's running pane shows it.
 */
const pendingParam = params.get('pending') ?? ''
const askedAt = new Date(now - 42_000).toISOString()

/** The one question the fake Host reports; answering it clears the strip. */
let writingQuestion: PendingView | null =
  pendingParam === 'writing'
    ? {
        sessionId: 's1',
        kind: 'question',
        callId: 'call-pending-1',
        askedAt,
        questions: [
          {
            id: 'q1',
            header: '第 19 章',
            question: '档案室的灯，这章就让陆沉看见吗？',
            detail: '看见就把悬念提前；先不看见，留给下一章揭。',
            options: [
              { label: '让他看见', description: '这章结尾就进档案室' },
              { label: '先不看见', description: '只留一句提示' },
            ],
          },
        ],
      }
    : null

let analysisQuestion: PendingView | null =
  pendingParam === 'analysis'
    ? {
        sessionId: 's1',
        kind: 'question',
        callId: 'call-pending-2',
        askedAt,
        questions: [
          {
            id: 'q1',
            header: '装配前',
            question: '程凛要并进「守灯人」一条，还是单开一条？',
            options: [
              { label: '并进去', description: '跟着守灯人的线走' },
              { label: '单开一条' },
            ],
          },
        ],
      }
    : null

/** The one analysis run the fake Host reports; `null` runId means "nothing open". */
let analysisRun = {
  runId: null as string | null,
  sessionId: 's1',
  layer: null as 'world' | 'cast' | 'plot' | 'beats' | 'state' | null,
  depth: 'standard' as 'standard' | 'deep',
  phase: 'extract' as 'extract' | 'assemble' | 'done',
  state: 'idle' as 'idle' | 'running' | 'ready' | 'interrupted' | 'cancelled',
  scope: { chapters: 0, words: 0 },
  done: 0,
  staged: [] as Array<{ path: string; kind: string; added: number; removed: number }>,
  report: null as string | null,
  reportTruncated: false,
  createdAt: null as string | null,
  live: null as null | {
    updatedAt: string | null
    streamingAt: string | null
    reads: number
    readNow: string | null
    cards: number
    staged: number
    writingNow: string | null
    line: string | null
    report: boolean
  },
}

if (analysisReady) {
  analysisRun = {
    ...analysisRun,
    runId: 'run-1',
    layer: 'cast',
    phase: 'done',
    state: 'ready',
    scope: { chapters: 20, words: 42000 },
    done: 20,
    staged: [
      { path: 'cast/index.md', kind: 'update', added: 6, removed: 1 },
      { path: 'cast/char-0001.md', kind: 'create', added: 9, removed: 0 },
    ],
    report: '## 本次结论\n- 新增 14 条，更新 2 个文件',
    createdAt: new Date().toISOString(),
  }
}

/**
 * The publish desk's fixture.
 *
 * Kept beside the tree so the queue refers to real chapter paths: the desk reads
 * `tree.book` for the cover/title and marks missing chapter paths as orphans.
 */
const publishClock = Date.now()
const publishAt = (hours: number): string => new Date(publishClock + hours * 3_600_000).toISOString()
const publishDay = (days: number, hour: number): string => {
  const date = new Date(publishClock + days * 86_400_000)
  date.setHours(hour, 0, 0, 0)
  return date.toISOString()
}
const publishPlan: PublishPlan = {
  enabled: true,
  timezone: 'Asia/Shanghai',
  startAt: publishDay(1, 12),
  cadence: { times: ['12:00', '20:00'], chaptersPerSlot: 2, weekdays: [] },
  leadHours: 24,
  buffer: { target: 6, warnBelow: 3 },
  exceptions: [],
}
const publishViewData: PublishView = {
  revision: 7,
  plan: publishPlan,
  platformBook: {
    category: '悬疑 · 古代',
    platformTags: ['守灯人', '群像', '慢热'],
    overrides: { title: null, summary: null },
    url: 'https://fanqienovel.com/page/000000',
    milestones: { account: true, verified: true, contracted: true, bookCreated: true, listed: false },
  },
  rules: { minWords: 2000, titleMax: 30, summaryMax: 500, tagsMax: 5, allowImages: false },
  queue: [
    {
      chapterId: 'chapters/vol-01/ch-0001-无籍.md',
      title: '无籍',
      words: 3388,
      state: 'ready',
      plannedAt: publishAt(2),
      uploadBy: publishAt(-22),
      note: '',
      reason: null,
      flags: ['late'],
    },
    {
      chapterId: 'chapters/vol-01/ch-0002-第一盏灯.md',
      title: '第一盏灯',
      words: 4012,
      state: 'uploaded',
      plannedAt: publishDay(1, 12),
      uploadBy: publishDay(0, 12),
      note: '',
      reason: null,
      flags: ['stale'],
    },
    {
      chapterId: 'chapters/vol-01/ch-0003-夜瘾.md',
      title: '夜瘾',
      words: 2890,
      state: 'scheduled',
      plannedAt: publishAt(-3),
      uploadBy: publishAt(-27),
      note: '',
      reason: null,
      flags: ['awaiting-confirm'],
    },
  ],
  ledger: [
    {
      chapterId: 'chapters/vol-01/ch-0001-无籍.md',
      title: '无籍',
      state: 'ready',
      plannedAt: publishAt(2),
      uploadedAt: null,
      scheduledAt: null,
      publishedAt: null,
      platformUrl: null,
      retired: false,
      flags: ['late'],
    },
    {
      chapterId: 'chapters/vol-01/ch-0002-第一盏灯.md',
      title: '第一盏灯',
      state: 'uploaded',
      plannedAt: publishDay(1, 12),
      uploadedAt: publishDay(0, 12),
      scheduledAt: null,
      publishedAt: null,
      platformUrl: null,
      retired: false,
      flags: ['stale'],
    },
    {
      chapterId: 'chapters/vol-01/ch-0003-夜瘾.md',
      title: '夜瘾',
      state: 'scheduled',
      plannedAt: publishAt(-3),
      uploadedAt: publishAt(-27),
      scheduledAt: publishAt(-26),
      publishedAt: null,
      platformUrl: null,
      retired: false,
      flags: ['awaiting-confirm'],
    },
    {
      chapterId: 'chapters/vol-02/ch-0001-序章.md',
      title: '序章',
      state: 'published',
      plannedAt: publishDay(-4, 12),
      uploadedAt: publishDay(-5, 12),
      scheduledAt: publishDay(-4, 20),
      publishedAt: publishDay(-4, 12),
      platformUrl: 'https://fanqienovel.com/page/000000/1',
      retired: true,
      flags: ['orphan'],
    },
  ],
  log: [
    { at: publishAt(-1), chapterId: 'chapters/vol-01/ch-0002-第一盏灯.md', action: 'uploaded', detail: '' },
    { at: publishAt(-2), chapterId: 'chapters/vol-01/ch-0001-无籍.md', action: 'planned', detail: '' },
  ],
  buffer: { count: 1, target: 6, warnBelow: 3, days: 0.5 },
  attention: {
    due: ['chapters/vol-01/ch-0001-无籍.md'],
    today: [],
    late: ['chapters/vol-01/ch-0001-无籍.md'],
    awaiting: ['chapters/vol-01/ch-0003-夜瘾.md'],
    stale: ['chapters/vol-01/ch-0002-第一盏灯.md'],
    blocked: [],
    orphan: [],
  },
  readiness: { score: 5, total: 7, missing: ['summary', 'cover'] },
  reminder: { available: true, enabled: false, time: '09:00', scheduleId: null },
}

let libraryRoot = '/Users/liupeng/Documents/MoTai'

const base = {
  health: async () => ({
    version: typeof __MOTAI_VERSION__ === 'string' ? __MOTAI_VERSION__ : '',
    libraryRoot,
    libraryRootSource: 'config',
    libraryRootEditable: true,
    libraryRootDefault: '/Users/liupeng/Documents/MoTai',
    libraryExists: true,
    platform: 'darwin',
    capabilities: {},
  }),
  libraryCheck: async (path: string) => ({
    path,
    editable: true,
    absolute: path.startsWith('/'),
    unsafe: false,
    insideCurrent: false,
    containsCurrent: false,
    sameRoot: path === libraryRoot,
    exists: true,
    isDirectory: true,
    isEmpty: true,
    isLibrary: false,
    parentExists: true,
    writable: true,
    bookCount: 0,
    entryCount: 0,
    needsConfirm: false,
    canUse: true,
  }),
  switchLibrary: async (input: { path: string; confirm?: boolean; create?: boolean }) => {
    calls.librarySwitch.push(input)
    libraryRoot = input.path
    return {
      health: await base.health(),
      state,
      seeded: { settings: true, skeleton: true },
      warnings: [],
    }
  },
  exportLibrary: async (destDir: string) => {
    calls.libraryExport.push(destDir)
    return {
      path: `${destDir}/MoTai-2026-12-09.zip`,
      bytes: 20480,
      books: 3,
      warnings: [],
      activeSessions: 0,
    }
  },
  libraryImportPreview: async () => ({
    formatVersion: 1,
    createdAt: '2026-12-09T10:00:00.000Z',
    appVersion: typeof __MOTAI_VERSION__ === 'string' ? __MOTAI_VERSION__ : '',
    libraryName: 'MoTai',
    totalBytes: 40960,
    totalBooks: 3,
    skeleton: 'install' as const,
    warnings: [],
    books: [
      {
        id: 'b_new',
        title: '导入的新书',
        author: '墨客',
        chapters: 3,
        words: 1200,
        bytes: 9000,
        conflict: false,
        busy: false,
      },
      {
        id: 'b_old',
        title: '已有的书',
        author: '',
        chapters: 2,
        words: 800,
        bytes: 7000,
        conflict: true,
        busy: false,
        existingTitle: '已有的书',
      },
      {
        id: 'b_busy',
        title: '正在写的书',
        author: '',
        chapters: 1,
        words: 300,
        bytes: 3000,
        conflict: true,
        busy: true,
        existingTitle: '正在写的书',
      },
    ],
  }),
  libraryImportCommit: async (input: {
    uploadId: string
    import: string[]
    replace?: string[]
  }) => {
    calls.libraryImport.push(input)
    const replace = input.replace ?? []
    const failed = input.import
      .filter((id) => id === 'b_old' && !replace.includes(id))
      .map((id) => ({ id, code: 'book_conflict' as const, message: 'a book with this id already exists' }))
    const imported = input.import.filter((id) => id === 'b_new' || !failed.some((f) => f.id === id))
    return {
      imported,
      replaced: replace.filter((id) => id === 'b_old'),
      skipped: [],
      failed,
      skeleton: 'installed' as const,
      ...(replace.includes('b_old') ? { trashDir: '/tmp/MoTai-trash/20261209-100000-abcd' } : {}),
    }
  },
  // `empty=1`: a library nobody has written in yet — the first screen a new user
  // sees, which the shelf's layout has to survive without any content at all.
  state: async () =>
    params.get('empty') === '1'
      ? {
          ...state,
          lastBookId: null,
          books: [],
          recent: [],
          activity: { days: state.activity.days, counts: state.activity.days.map(() => 0) },
          broken: [],
        }
      : params.get('broken') === '1'
        ? {
            ...state,
            broken: [...broken],
          }
        : state,

  /* ------------------------------ make desk ------------------------------ */
  prodList: async () => [prodProduction, prodTextProduction],
  prodMeta: async () => prodProduction,
  prodCreate: async (input: { title: string; preset?: string; form?: typeof prodForm }) => ({
    ...prodProduction.meta,
    id: 'video-02',
    title: input.title,
    form: input.form ?? prodForm,
  }),
  prodItems: async (_bookId: string, productionId?: string) =>
    productionId === 'text-01' ? prodTextItems : liveItems(),
  prodItem: async (_bookId: string, _prodId: string, path: string) =>
    prodItems.find((item) => item.path === path) ?? null,
  prodItemCreate: async (input: {
    parent: string
    title: string
    from?: { path: string; text: string; para?: number }
  }) => {
    calls.prodItemCreate.push({ ...input })
    const prefix = input.parent.length > 0 ? `${input.parent}/` : ''
    const serial = String(
      liveItems().filter((item) => item.path.startsWith(prefix)).length + 1,
    ).padStart(3, '0')
    const path = `${prefix}sh-${serial}-${input.title}`
    const item = prodItem(path, input.title, '', '', 'draft')
    if (input.from !== undefined) {
      Object.assign(item, {
        source: input.from.path,
        sourceHash: 'from0000from',
        sourcePara: input.from.para ?? 1,
        sourceExcerpt: input.from.text.replace(/\s+/g, ' ').trim().slice(0, 40),
      })
      sourcesOf[path] = {
        kind: 'fresh' as const,
        index: input.from.para ?? 1,
      }
    }
    setLiveItems([...liveItems(), item])
    return item
  },
  prodItemSave: async (input: { path: string; fields?: Record<string, string>; body?: string; title?: string }) => {
    const found = prodItems.find((item) => item.path === input.path) ?? prodItems[0]!
    return {
      item: {
        ...found,
        ...(input.title === undefined ? {} : { title: input.title }),
        ...(input.fields === undefined ? {} : { fields: input.fields }),
        ...(input.body === undefined ? {} : { body: input.body }),
      },
      etag: 'saved',
    }
  },
  prodItemMove: async () => prodItems,
  prodItemDelete: async (input: { path: string }) => {
    calls.prodItemDelete.push({ path: input.path })
    // Deletes really delete: the reload after one has to show one card fewer.
    const all = liveItems().filter((item) => item.path !== input.path)
    setLiveItems(all)
    return { deleted: true }
  },
  prodSceneDelete: async (input: { dir: string }) => {
    calls.prodSceneDelete.push({ dir: input.dir })
    const prefix = `${input.dir}/`
    const all = liveItems()
    const kept = all.filter((item) => !item.path.startsWith(prefix))
    setLiveItems(kept)
    return { removed: all.length - kept.length }
  },
  prodAssets: async () => prodAssets,
  prodStale: async (_bookId: string, productionId?: string) =>
    productionId === 'text-01'
      ? { items: {}, prompts: {}, takes: {}, coverage: { '001-归途': { prompt: false, takes: 0, picked: false } } }
      : { ...prodStaleFixture, sources: { ...prodStaleFixture.sources, ...sourcesOf } },
  prodPrompt: async (_bookId: string, _prodId: string, path: string) =>
    path.includes('sh-001') ? prodPromptFixture : null,
  prodTakes: async (_bookId: string, _prodId: string, path: string) =>
    path.includes('sh-001') ? prodTakesFixture : [],

  publish: async () => publishViewData,
  savePublishPlan: async (input: { plan: PublishPlan }) => ({
    ...publishViewData,
    revision: publishViewData.revision + 1,
    plan: input.plan,
  }),
  savePublishPlatform: async () => ({ ...publishViewData, revision: publishViewData.revision + 1 }),
  setPublishState: async (input: { chapterId: string; to: PublishView['queue'][number]['state'] }) => ({
    ...publishViewData,
    revision: publishViewData.revision + 1,
    queue: publishViewData.queue.map((item) =>
      item.chapterId === input.chapterId ? { ...item, state: input.to } : item,
    ),
  }),
  setPublishChapterPlan: async () => ({ ...publishViewData, revision: publishViewData.revision + 1 }),
  addPublishQueue: async () => ({ ...publishViewData, revision: publishViewData.revision + 1 }),
  reflowPublish: async () => ({
    view: { ...publishViewData, revision: publishViewData.revision + 1 },
    previous: {},
    moved: 0,
  }),
  buildPublishPack: async (input?: { chapterIds?: string[] }) => {
    const chosen = input?.chapterIds?.length
      ? publishViewData.queue.filter((item) => input.chapterIds?.includes(item.chapterId))
      : publishViewData.queue.filter((item) => item.state === 'ready')
    return {
      book: {
        title: tree.book.title,
        author: tree.book.author,
        summary: '守灯人替这座城看住最后一盏灯。',
        category: publishViewData.platformBook.category,
        tags: publishViewData.platformBook.platformTags,
      },
      files: chosen.map((item) => ({
        chapterId: item.chapterId,
        title: item.title,
        body: `${item.title}\n\n雨停的时候，江烬正蹲在灯柱底下数铜板。`,
        words: item.words,
        warnings: [],
      })),
      warnings: [],
      generatedAt: new Date().toISOString(),
    }
  },
  setPublishReminder: async (input: { enabled: boolean }) => ({
    ...publishViewData,
    revision: publishViewData.revision + 1,
    reminder: { ...publishViewData.reminder, enabled: input.enabled },
  }),
  /**
   * A search over the fake manuscript, run through the real matcher so the
   * snippets, offsets and caps are the ones the product would produce: two hits
   * in the open chapter, one in the next chapter (the jump has to switch), and
   * one document (the jump has to open the rail).
   */
  search: async (input: { q?: string; scope?: string; caseSensitive?: boolean }) => {
    calls.search.push(input)
    const scope = (input.scope as SearchScope | 'all' | undefined) ?? 'body'
    const docs: SearchDoc[] = [
      { scope: 'body', id: firstChapter.id, title: firstChapter.title, group: '第一卷 灯芯', text: liveText },
      { scope: 'body', id: secondChapter.id, title: secondChapter.title, group: '第一卷 灯芯', text: secondText },
      { scope: 'docs', id: 'world/rules.md', title: '世界观规则', group: '设定', layer: 'world', text: rulesText },
    ].filter((doc) => scope === 'all' || doc.scope === scope)
    const result = searchDocs(docs, {
      query: input.q ?? '',
      caseSensitive: input.caseSensitive === true,
    })
    return { ...result, chapters: 3, scannedDocs: 1 }
  },
  tree: async () => liveTree(),
  openBook: async () => liveTree(),
  /** UI smoke only: a new book is enough to open; the stub ignores its id. */
  createBook: async (input: Record<string, unknown>) => {
    calls.createBook.push(input)
    if (createFails) throw new ApiError('invalid', 'guide: genre is required', 400)
    return {
      book: { ...tree.book, id: 'b_new', title: String(input.title ?? '新书') },
      tree: liveTree(),
    }
  },
  updateBook: async (input: Record<string, unknown>) => {
    calls.updateBook.push({ ...input })
    const target = state.books.find((item) => item.id === input.bookId)
    if (target) {
      if (typeof input.title === 'string') target.title = input.title
      if (typeof input.author === 'string') target.author = input.author
      if (typeof input.summary === 'string') target.summary = input.summary
      if (Array.isArray(input.tags)) target.tags = input.tags as string[]
      if (input.serialStatus === 'serial' || input.serialStatus === 'completed' || input.serialStatus === 'paused') {
        target.serialStatus = input.serialStatus
      }
      if (input.plannedChapters === null) delete target.plannedChapters
      else if (typeof input.plannedChapters === 'number') target.plannedChapters = input.plannedChapters
    }
    return target ? { ...tree.book, ...target } : tree.book
  },
  startGuide: async (bookId: string) => {
    calls.startGuide.push(bookId)
    return { sessionId: 's1', requestId: 'guide-1' }
  },
  readChapter: async (_bookId: string, chapterId?: string): Promise<ChapterContent> => {
    calls.readChapter.push(chapterId ?? content.id)
    return { ...content, content: liveText, etag: liveEtag }
  },
  saveChapter: async (input: { bookId: string; chapterId: string; content: string }) => {
    calls.saveChapter.push(input)
    const changed = input.content !== liveText
    liveText = input.content
    liveEtag = `e${calls.saveChapter.length + 1}`
    // 正文变了就退回草稿；空存（内容没动）不该把「完成」弄掉。
    if (changed) statusOf.set(input.chapterId, 'draft')
    return {
      etag: liveEtag,
      words: content.words,
      updatedAt: new Date().toISOString(),
      status: statusOf.get(input.chapterId) ?? 'draft',
    }
  },
  setChapterStatus: async (input: { chapterId: string; status: ChapterStatus }) => {
    statusOf.set(input.chapterId, input.status)
    return { status: input.status }
  },
  adoptBook: async (dir: string) => {
    calls.adopt.push(dir)
    broken = broken.filter((item) => item.dir !== dir)
    return { book: book(dir, dir, '', '#2b3350', 1, 100), tree }
  },
  saveSettings: async (next: MotaiSettings) => {
    // 和真宿主一样落盘：离开设置页再回来要能读到刚存的值。
    Object.assign(settings, next)
    calls.saveSettings.push({ ...next })
    return settings
  },
  listLore: async () => lore,
  searchLore: async () => lore,
  readLore: async (): Promise<LoreContent> => ({ ...lore[0], content: '江烬，十九岁。' }),
  readDoc: async () => ({ content: '' }),
  readBeats: async (): Promise<BeatsContent> => ({
    chapterId: content.id,
    path: 'setting/beats/vol-01/ch-0002-第一盏灯.md',
    content: '',
    words: 0,
    exists: false,
  }),
  listVersions: async () => versions,
  exportBook: async (input: Record<string, unknown>) => {
    calls.exportBook.push(input)
    return { filename: '无籍.md', content: '# 无籍\n\n正文。', encoding: 'text', chapters: 1, words: 2 }
  },
  bookPath: async (input: { bookId: string; path: string }) => ({
    relative: input.path,
    absolute: `${libraryRoot}/${input.bookId}/${input.path}`,
  }),
  reveal: async (input: { bookId: string; path: string }) => {
    calls.reveal.push(input)
    return {
      platform: 'darwin',
      revealed: true,
      target: `${libraryRoot}/${input.bookId}/${input.path}`,
    }
  },
  writeRequest: async (input: Record<string, unknown>) => {
    calls.writeRequest.push(input)
    lastMode = typeof input.mode === 'string' ? input.mode : 'continue'
    // The cover flow shares this channel; the draft only appears once it is asked for.
    if (lastMode === 'cover') coverAsked = true
    // The Agent's turn ends by writing the chapter: new text, new etag, draft status.
    if (agentWrites && (lastMode === 'continue' || lastMode === 'instruct')) {
      liveText = `${liveText}\n\n她把灯芯剪短了一寸。`
      liveEtag = 'e-agent'
      if (typeof input.chapterId === 'string') statusOf.set(input.chapterId, 'draft')
    }
    // One id per request: the panel now asks for the answer *of a request*, so a
    // fixed id would let one prompt's reply answer another's.
    const requestId = `req-${calls.writeRequest.length}`
    modeOfRequest.set(requestId, lastMode)
    return { sessionId: 's1', requestId, mode: lastMode }
  },
  /**
   * The answer a real session would eventually give: a review paragraph for review
   * modes, and a marked fragment for a selection rewrite (which is what the panel
   * turns into the before/after bar).
   *
   * `hold=1` keeps the answers back until the case releases them one at a time,
   * which is how the panel's own queue is exercised.
   */
  sessionReceipt: async (_bookId: string, requestId?: string) => {
    const mode = requestId === undefined ? lastMode : modeOfRequest.get(requestId) ?? 'continue'
    if (holdAnswers && requestId !== undefined && !answered.has(requestId)) {
      return { sessionId: 's1', truncated: false, text: '', accepted: true }
    }
    return {
      sessionId: 's1',
      truncated: false,
      accepted: true,
      text:
        mode === 'rewrite'
          ? '<<<改写\n雨停了七天，江烬指缝里的黑泥仍旧洗不干净。\n>>>'
          : '节奏可以，但第七段的信息给得太满；建议把「十七斤灯渣」挪到下一段再用。',
    }
  },
  /** Passive session state; `busy=1` makes even a fresh request look queued. */
  sessionState: async () => ({
    sessionId: 's1',
    running: pendingId() !== undefined,
    queue: pendingId() === undefined
      ? []
      : [{ requestId: busyHeld ? pendingId()! : null, placement: 'queued' }],
    pendingInput: [],
  }),
  /**
   * Mirrors the real seam: the agent leaves a file, the editor polls for it.
   * Without `ai=done` the answer stays "nothing yet", which is what the waiting
   * screenshot has to show.
   */
  imageModel: async (): Promise<ImageModelView> => ({
    settings: imageSettings,
    hasKey: imageHasKey,
    presets: IMAGE_PRESETS,
  }),
  saveImageModel: async (input: Record<string, unknown>): Promise<ImageModelView> => {
    const { apiKey, ...rest } = input as Record<string, unknown> & { apiKey?: string }
    imageSettings = { ...imageSettings, ...(rest as Partial<typeof imageSettings>) }
    if (typeof apiKey === 'string' && apiKey.length > 0) imageHasKey = true
    return { settings: imageSettings, hasKey: imageHasKey, presets: IMAGE_PRESETS }
  },
  testImageModel: async (): Promise<{ ok: boolean; message: string; ms: number }> => {
    await new Promise((resolve) => window.setTimeout(resolve, 200))
    return imageMode === 'bad'
      ? { ok: false, message: '密钥无效（HTTP 401）', ms: 210 }
      : { ok: true, message: '地址与密钥可用（这一步没有出图，不计费）', ms: 240 }
  },
  /** `aiphase=waiting` never resolves: the waiting screenshot needs it in flight. */
  generateCoverImage: async (): Promise<{ image: string }> => {
    if (params.get('aiphase') === 'waiting') return new Promise(() => undefined)
    await new Promise((resolve) => window.setTimeout(resolve, 350))
    if (imageMode === 'bad') throw new ApiError('生成失败：密钥无效（HTTP 401）')
    return { image: demoArt() }
  },
  coverDraft: async (): Promise<CoverDraft> => {
    if (!coverAsked || params.get('ai') !== 'done') return { exists: false }
    return {
      exists: true,
      path: '.motai/covers/cover.svg',
      kind: 'svg',
      url: aiCover,
      bytes: 2600,
      updatedAt: new Date().toISOString(),
    }
  },
  openSession: async () => ({ sessionId: 's1' }),
  models: async () => (params.get('nomodels') === '1' ? emptyCatalog : catalog),
  // v2 layers: the panel lists these and edits one at a time. The array is mutable
  // so create / delete / restore round-trip in the UI smoke like they do on disk.
  listDocs: async () => ({
    layout: layered ? 2 : 1,
    layers: layered
      ? layerListStub().map((layer) => ({
          ...layer,
          docs: layeredDocs.filter((doc) => doc.layer === layer.id),
        }))
      : [],
  }),
  /** The rail's tab list: same layer table, no document bodies. */
  bookLayers: async () => ({ layers: layered ? layerListStub() : [] }),
  readBookDoc: async (input: { slot?: string; path?: string }) => {
    const path = input.slot === undefined ? (input.path ?? '') : docPathOf(input.slot)
    const body = docContent[path] ?? `# ${path}\n\n（空骨架）\n`
    return { ref: { layer: 'world', path, title: '', exists: true }, found: true, content: body, words: 0 }
  },
  saveBookDoc: async (input: { slot?: string; path?: string; content: string }) => {
    calls.saveBookDoc.push(input)
    const path = input.slot === undefined ? (input.path ?? '') : docPathOf(input.slot)
    docContent[path] = input.content
    return { ref: { layer: 'world', path, title: '', exists: true }, path, words: 0 }
  },
  createBookDoc: async (input: { layer: string }) => {
    calls.createBookDoc.push(input)
    const layer = input.layer
    const prefix = layer === 'world' ? 'arc' : layer === 'cast' ? 'char' : 'note'
    const folder = layer === 'world' ? 'world/arcs' : layer
    const taken = layeredDocs.filter((doc) => doc.path.startsWith(`${folder}/${prefix}-`)).length
    const width = layer === 'cast' ? 4 : 2
    const path = `${folder}/${prefix}-${String(taken + 1).padStart(width, '0')}.md`
    const created = {
      layer,
      path,
      title: layer === 'cast' ? '新人物' : layer === 'world' ? '新单元' : '新文档',
      ...(layer === 'cast' ? { tier: 'B' as const } : {}),
      exists: true,
    }
    layeredDocs.push(created)
    docContent[path] = `# ${created.title}\n\n（空骨架）\n`
    return { ref: created, content: docContent[path], words: 0 }
  },
  deleteBookDoc: async (input: { slot?: string; path?: string }) => {
    calls.deleteBookDoc.push(input)
    const path = input.slot === undefined ? (input.path ?? '') : docPathOf(input.slot)
    const hit = layeredDocs.find((doc) => doc.path === path)
    if (hit) {
      hit.exists = false
      delete docContent[path]
    }
    return { deleted: true as const, path }
  },
  restoreBookDoc: async (input: { slot: string }) => {
    calls.restoreBookDoc.push(input)
    const path = docPathOf(input.slot)
    const hit = layeredDocs.find((doc) => doc.path === path)
    if (hit) hit.exists = true
    const body = docContent[path] ?? `# 已恢复\n`
    return { ref: hit ?? { layer: 'world' as const, path, title: '', exists: true }, content: body, words: 0 }
  },
  /**
   * The recognition pass: one mutable run, so the dialog → running pane flow can be
   * driven without a real Host. `layers` reports 13/25 covered, 12 pending.
   */
  analysisCoverage: async () => ({
    layers: (['world', 'cast', 'plot', 'beats', 'state'] as const).map((layer) => ({
      layer,
      covered: layer === 'beats' ? 3 : 13,
      pending: layer === 'beats' ? 22 : 12,
      total: 25,
      updatedAt: null,
    })),
  }),
  analysisStatus: async () => analysisRun,
  /** What each of the book's two Sessions is blocked on; empty unless `pending=` asks. */
  pendingOf: async () => ({ writing: writingQuestion, analysis: analysisQuestion }),
  answerQuestion: async (input: {
    bookId: string
    sessionId: string
    callId: string
    answers: PendingAnswerItem[]
  }) => {
    calls.answerQuestion.push(input)
    if (writingQuestion?.callId === input.callId) writingQuestion = null
    if (analysisQuestion?.callId === input.callId) analysisQuestion = null
    return { accepted: true, queued: false }
  },
  analysisReceipt: async () => ({ sessionId: 's1', text: '', truncated: false }),
  startAnalysis: async (input: Record<string, unknown>) => {
    calls.startAnalysis.push(input)
    analysisRun = {
      ...analysisRun,
      runId: 'run-1',
      layer: typeof input.layer === 'string' ? input.layer : 'cast',
      depth: input.depth === 'deep' ? 'deep' : 'standard',
      state: 'running',
      phase: 'extract',
      done: 20,
      scope: { chapters: 20, words: 42000 },
      createdAt: new Date(Date.now() - 136_000).toISOString(),
      live: {
        updatedAt: new Date(Date.now() - (analysisStale ? 180_000 : 8000)).toISOString(),
        streamingAt: null,
        reads: 20,
        readNow: '第19章 此情此景，吟诗一首',
        cards: 20,
        staged: 9,
        writingNow: analysisStale ? null : 'cast/char-0010.md',
        line: '章节底稿已完成。现在开始组装人物卡的暂存副本。',
        report: false,
      },
    }
    return { runId: 'run-1', sessionId: 's1' }
  },
  continueAnalysis: async () => ({ runId: 'run-1' }),
  cancelAnalysis: async () => {
    analysisRun = { ...analysisRun, state: 'cancelled' }
    return { cancelled: true }
  },
  readStaged: async (input: { path: string }) => ({
    path: input.path,
    target: '# 人物索引\n\n（空骨架）\n',
    staged: '# 人物索引\n\n<!-- motai:auto:begin -->\n| 江烬 | 主角 | A |\n<!-- motai:auto:end -->\n',
    exists: true,
  }),
  applyAnalysis: async (input: Record<string, unknown>) => {
    calls.applyAnalysis.push(input)
    analysisRun = { ...analysisRun, runId: null, state: 'idle', staged: [] }
    return { applied: 1, skipped: 0, commit: 'abc1234' }
  },
  discardAnalysis: async () => {
    analysisRun = { ...analysisRun, runId: null, state: 'idle', staged: [] }
    return { discarded: true }
  },
  readReadme: async () => ({ content: readmeText, words: readmeText.length, exists: true }),
  saveReadme: async (input: { content: string }) => {
    calls.saveReadme.push(input)
    readmeText = input.content
    return { content: readmeText, words: readmeText.length }
  },
  skeleton: async () => skeletonViewStub(),
  readSkeletonDoc: async (path: string) => skeletonOf(path),
  saveSkeletonDoc: async (input: { path: string; content: string }) => {
    calls.saveSkeletonDoc.push(input)
    skeletonSource = 'custom'
    skeletonFiles.set(input.path, input.content)
    return skeletonOf(input.path)
  },
  createSkeletonDoc: async (input: { layer: string }) => {
    calls.createSkeletonDoc.push(input)
    const layer = input.layer as 'world' | 'cast' | 'plot' | 'state'
    const path = nextSkeletonPath(layer, [...skeletonFiles.keys()])
    skeletonSource = 'custom'
    skeletonFiles.set(path, newDocSkeleton(layer, 'zh'))
    return skeletonOf(path)
  },
  deleteSkeletonDoc: async (path: string) => {
    skeletonFiles.delete(path)
    return { deleted: true as const, path }
  },
  restoreSkeletonDoc: async (input: { path: string }) => {
    const seed = seedDocContent(input.path, 'zh', SKELETON_TITLE_TOKEN)
    if (seed !== undefined) {
      skeletonSource = 'custom'
      skeletonFiles.set(input.path, seed)
    }
    return skeletonOf(input.path)
  },
  resetSkeleton: async () => {
    skeletonFiles.clear()
    layerDeclarations.clear()
    for (const path of BUILTIN_SKELETON_PATHS) {
      const seed = seedDocContent(path, 'zh', SKELETON_TITLE_TOKEN)
      if (seed !== undefined) skeletonFiles.set(path, seed)
    }
    skeletonSource = 'builtin'
    return { reset: true as const }
  },
  createSkeletonLayer: async (input: { id: string; title?: string; hint?: string }) => {
    declareLayer(input.id, (input.title ?? '').trim() || input.id, input.hint ?? '')
    skeletonFiles.set(
      `${input.id}/index.md`,
      `# ${(input.title ?? '').trim() || input.id}\n\n## 用途\n\n- （这一层放什么）\n`,
    )
    skeletonSource = 'custom'
    return skeletonViewStub()
  },
  updateSkeletonLayer: async (input: { id: string; title?: string; hint?: string }) => {
    const current = layerDeclarations.get(input.id) ?? { title: input.id, hint: '' }
    declareLayer(input.id, input.title ?? current.title, input.hint ?? current.hint)
    return skeletonViewStub()
  },
  deleteSkeletonLayer: async (input: { id: string }) => {
    layerDeclarations.delete(input.id)
    for (const path of [...skeletonFiles.keys()]) {
      if (path.startsWith(`${input.id}/`)) skeletonFiles.delete(path)
    }
    return skeletonViewStub()
  },
  /**
   * Two documents the book already has and one it wrote itself: enough for the
   * preview to show both actions, and for `apply` to prove it replaces the set.
   */
  extractSkeleton: async (input: { bookId: string; mode: 'structure' | 'content' }) => {
    const docs = [
      { path: 'README.md', content: '# 旧日灯塔 · 工程导航\n\n（结构）\n' },
      { path: 'world/rules.md', content: '# 世界规则\n\n## 代价\n' },
      { path: 'world/note-09.md', content: '# 摘记\n' },
    ]
    return {
      bookId: input.bookId,
      bookTitle: '长夜将尽',
      mode: input.mode,
      docs: docs.map((entry) => ({
        path: entry.path,
        title: titleFromContent(entry.path, entry.content),
        content: entry.content,
        words: entry.content.length,
        action: skeletonFiles.has(entry.path) ? ('update' as const) : ('create' as const),
      })),
    }
  },
  applySkeleton: async (input: { docs: ReadonlyArray<{ path: string; content: string }> }) => {
    calls.applySkeleton.push({ count: input.docs.length })
    skeletonFiles.clear()
    layerDeclarations.clear()
    for (const entry of input.docs) {
      skeletonFiles.set(entry.path, entry.content)
      const match = /^([^/]+)\/_layer\.json$/.exec(entry.path)
      if (match?.[1] !== undefined) {
        try {
          const parsed = JSON.parse(entry.content) as { title?: string; hint?: string }
          layerDeclarations.set(match[1], {
            title: typeof parsed.title === 'string' ? parsed.title : match[1],
            hint: typeof parsed.hint === 'string' ? parsed.hint : '',
          })
        } catch {
          // A broken declaration falls back to the directory name, as the Host does.
        }
      }
    }
    skeletonSource = 'custom'
    return skeletonViewStub()
  },
  startDocGeneration: async (input: {
    bookId: string
    path: string
    action: 'replace' | 'append'
    instruction?: string
  }) => {
    calls.startDocGeneration.push(input)
    docGenSeq += 1
    const requestId = `docgen-${String(docGenSeq).padStart(8, '0')}`
    docDrafts.set(requestId, {
      path: input.path,
      action: input.action,
      base: docContent[input.path] ?? '',
      baseWords: 305,
      content: draftContentFor(input.path, input.action),
      createdAt: new Date().toISOString(),
      polls: 0,
      ready: false,
    })
    return { requestId, sessionId: 's_docgen', action: input.action, base: 'stub', baseWords: 305 }
  },
  docGenerationStatus: async (input: { bookId: string; requestId: string }) => {
    const draft = docDrafts.get(input.requestId)
    if (!draft) throw new ApiError('not_found', 'no draft', 404)
    draft.polls += 1
    const stalled = params.get('docgen') === 'stall'
    const ready = !stalled && draft.polls >= 2
    draft.ready = ready
    return {
      requestId: input.requestId,
      state: ready ? ('ready' as const) : stalled ? ('stalled' as const) : ('running' as const),
      action: draft.action,
      path: draft.path,
      words: ready ? draft.content.length : 0,
      createdAt: draft.createdAt,
      answer: stalled ? '会话没有写出草稿。' : '',
      baseWords: draft.baseWords,
      content: ready ? draft.content : '',
    }
  },
  applyDocGeneration: async (input: { bookId: string; requestId: string; force?: boolean }) => {
    calls.applyDocGeneration.push(input)
    const draft = docDrafts.get(input.requestId)
    if (!draft) throw new ApiError('not_found', 'no draft', 404)
    if (params.get('docgen') === 'conflict' && input.force !== true) {
      throw new ApiError('conflict', 'the document changed while the draft was generated', 409, {
        baseWords: draft.baseWords,
        words: 322,
      })
    }
    const current = docContent[draft.path] ?? ''
    const next =
      draft.action === 'append'
        ? `${current.replace(/\s+$/u, '')}\n\n${draft.content}\n`
        : `${draft.content}\n`
    docContent[draft.path] = next
    docDrafts.delete(input.requestId)
    return { path: draft.path, content: next, words: next.length }
  },
  discardDocGeneration: async (input: { bookId: string; requestId: string }) => {
    calls.discardDocGeneration.push(input)
    docDrafts.delete(input.requestId)
    return { discarded: true as const }
  },
  latestDocGeneration: async (_bookId: string, path: string) => {
    // A draft counts as soon as it has words: the real Host decides by the file on
    // disk, not by whether this page happens to be polling.
    const found = [...docDrafts.entries()].find(
      ([, draft]) => draft.path === path && draft.content.trim().length > 0,
    )
    return found === undefined
      ? null
      : {
          requestId: found[0],
          action: found[1].action,
          createdAt: found[1].createdAt,
          words: found[1].content.length,
        }
  },
  pinModel: async () => catalog,
  createChapter: async (input: Record<string, unknown>) => {
    const made = chapter('chapters/vol-02/ch-0004-新章.md', '新建章节', 4, 0, 'draft')
    calls.createChapter.push(input)
    createdChapters.push(made)
    return made
  },
}

/* ---------------------------- document generation --------------------------- */

/**
 * One canned draft per request. `status` reports `running` for the first poll and
 * `ready` afterwards, so progress → preview is exercised; `docgen=stall` and
 * `docgen=conflict` drive the two failure branches.
 */
interface StubDraft {
  path: string
  action: 'replace' | 'append'
  base: string
  baseWords: number
  content: string
  createdAt: string
  polls: number
  ready: boolean
}

const docDrafts = new Map<string, StubDraft>()
let docGenSeq = 0

function draftContentFor(path: string, action: 'replace' | 'append'): string {
  const title = /^#\s+(.+)$/m.exec(docContent[path] ?? '')?.[1] ?? '生成的内容'
  if (action === 'append') {
    return `## 附：代价速查

- 守灯人：少一段记忆。
- 改名者：旧名会回来。
`
  }
  return `# ${title}

> 由 AI 生成，等待应用。

## 一、三条硬规则

1. 同一条街的灯不能同时点着。
2. 名字一旦写下就不能改。
3. 灯油只能用无籍者的记忆换。

## 二、各自的代价

- 守灯人：每守一夜少一段记忆。
- 改名者：旧名会以「另一个自己」的形式回来。
`
}

/** Any api method the harness did not enumerate resolves to a benign success. */

/* ------------------------------ make desk (P0–P2) ------------------------------ */

/** 一条故事线：三个镜头，第一镜已采纳、第三镜过期。 */
/** 形态是数据：这份快照存在 `production.json` 里，界面只按它渲染。 */
const prodForm = {
  name: '短剧版',
  unit: '镜',
  prefix: 'sh',
  medium: 'video' as const,
  fields: [
    { key: 'size', label: '景别', kind: 'enum' as const, options: ['特写', '近景', '中景', '全景', '远景'] },
    { key: 'move', label: '运镜', kind: 'enum' as const, options: ['固定', '推', '拉', '摇', '移'] },
    { key: 'dur', label: '时长', kind: 'number' as const },
    { key: 'dialogue', label: '台词', kind: 'text' as const },
    { key: 'assets', label: '资产', kind: 'assets' as const },
  ],
  card: ['size', 'dur'],
  executor: { stage: 'video' as const, outputExt: ['mp4', 'mov'] },
}

const prodProduction = {
  id: 'video-01',
  meta: {
    schemaVersion: 1 as const,
    id: 'video-01',
    title: '短剧版',
    form: prodForm,
    sceneTitles: { 'ep-01': '第 1 集', 'ep-01/sc-01': '破庙' },
    createdAt: '2026-12-11T05:20:00.000Z',
  },
}

const prodStaleFixture = {
  items: { 'ep-01/sc-01/sh-003-雨幕': true },
  prompts: {},
  takes: {},
  // 前两条有出处：一条原文没动过，一条原文那段被改过；第三条是手建的。
  sources: {
    'ep-01/sc-01/sh-001-破庙·雨': { kind: 'fresh' as const, index: 2 },
    'ep-01/sc-01/sh-002-抬眼': { kind: 'edited' as const, index: 3 },
    'ep-01/sc-01/sh-003-雨幕': { kind: 'stale' as const },
  },
  coverage: {
    'ep-01/sc-01/sh-001-破庙·雨': { prompt: true, takes: 1, picked: true },
    'ep-01/sc-01/sh-002-抬眼': { prompt: true, takes: 1, picked: false },
    'ep-01/sc-01/sh-003-雨幕': { prompt: false, takes: 0, picked: false },
  },
}

const prodPromptFixture = {
  text: '[整体设定] 破庙、雨夜、油灯将尽。\n[这一镜] 江烬半跪蒲团，雨声压过来。',
  stage: 'video' as const,
  sourceHash: 'aaaa1111',
  params: { duration: '3.5' },
  refs: ['cast/jiang-jin | 主角形象 | assets/media/jiang-jin.png'],
  stale: false,
  path: 'ep-01/sc-01/sh-001-破庙·雨',
}

const prodTakesFixture = [
  {
    take: 'tk-01',
    item: 'ep-01/sc-01/sh-001-破庙·雨',
    stage: 'video' as const,
    executor: 'motai-demo',
    model: 'demo-0',
    params: {},
    promptHash: 'aaaa1111',
    output: 'tk-01.mp4',
    ms: 8400,
    error: null,
    picked: true,
    createdAt: '2026-12-11T05:30:00.000Z',
  },
]

function prodItem(path: string, title: string, body: string, dur: string, status: 'draft' | 'approved') {
  return {
    path,
    title,
    fields: { size: '特写', move: '固定', dur, dialogue: '', sfx: '', assets: 'cast/jiang-jin' },
    body,
    status,
    etag: `e${path.length}`,
  }
}

const prodItems = [
  prodItem('ep-01/sc-01/sh-001-破庙·雨', '破庙·雨', '破庙内。江烬半跪在蒲团上。\n', '3.5', 'approved'),
  prodItem('ep-01/sc-01/sh-002-抬眼', '抬眼', '江烬抬眼，看向门外。\n', '2.0', 'approved'),
  prodItem('ep-01/sc-01/sh-003-雨幕', '雨幕', '破庙外雨幕压下来。\n', '4.0', 'draft'),
]

// 出处四字段：stub 里手写，和宿主从原文算出来的一样用法。
Object.assign(prodItems[0]!, {
  source: 'chapters/vol-01/ch-0002-第一盏灯.md',
  sourceHash: 'aaaa1111bbbb',
  sourcePara: 2,
  sourceExcerpt: '雨停的时候，江烬正蹲在灯柱底下数铜板。',
})
Object.assign(prodItems[1]!, {
  source: 'chapters/vol-01/ch-0002-第一盏灯.md',
  sourceHash: 'cccc2222dddd',
  sourcePara: 3,
  sourceExcerpt: '“又是豁的。”老瞎子在他背后开口',
})
// 第三条的原文那段已经没了：出处还在，但定位会落空。
Object.assign(prodItems[2]!, {
  source: 'chapters/vol-01/ch-0002-第一盏灯.md',
  sourceHash: 'eeee3333ffff',
  sourcePara: 6,
  sourceExcerpt: '他把灯芯挑亮，屋里便再没有暗处。',
})

/**
 * The item list is mutable once a case deletes something: the desk reloads after
 * every delete, and a reload has to reflect it or the empty state is unreachable.
 */
let liveProdItems: typeof prodItems | null = null
/** 新建条目带进来的出处状态；只增不减，页面每次都是新的。 */
const sourcesOf: Record<string, { kind: 'fresh'; index: number }> = {}

function liveItems(): typeof prodItems {
  return liveProdItems ?? prodItems
}
function setLiveItems(items: typeof prodItems): void {
  liveProdItems = items
}

/** 第二个工程用「纯文本」形态：同一套界面，没有画面也没有出片。 */
const prodTextForm = {
  name: '纯文本',
  unit: '段',
  prefix: null,
  medium: 'text' as const,
  fields: [],
  card: [],
}

const prodTextProduction = {
  id: 'text-01',
  meta: {
    schemaVersion: 1 as const,
    id: 'text-01',
    title: '纯文本版',
    form: prodTextForm,
    createdAt: '2026-12-11T05:40:00.000Z',
  },
}

const prodTextItems = [
  {
    path: '001-归途',
    title: '归途',
    fields: {},
    body: '马车出了城，雨还没停。\n他掀开帘子看了一眼。\n',
    status: 'approved' as const,
    etag: 'et1',
  },
  {
    path: '002-夜宿',
    title: '夜宿',
    fields: {},
    body: '客栈的灯只剩一盏。\n',
    status: 'draft' as const,
    etag: 'et2',
  },
]

const prodAssets = [
  {
    id: 'cast/jiang-jin',
    type: 'cast' as const,
    title: '江烬',
    refs: [],
    license: '自绘',
    status: 'ready' as const,
    body: '窄脸。\n',
    usage: 3,
  },
  {
    id: 'prop/bronze-tag',
    type: 'prop' as const,
    title: '铜牌',
    refs: ['assets/media/bronze.png'],
    license: '',
    status: 'incomplete' as const,
    body: '\n',
    usage: 1,
  },
]

export const api = new Proxy(base as Record<string, unknown>, {
  get(target, key: string) {
    if (key in target) return target[key]
    return async () => ({ ok: true })
  },
})

export function messageOf(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}
