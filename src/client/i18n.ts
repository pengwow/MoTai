/**
 * UI copy for the Client half.
 *
 * `locale/*.json` carries only display metadata (`meta.title`,
 * `meta.description`, `meta.detail`); every visible string lives here and is
 * registered through `ctx.locale.register('motai', …)`. Both `zh` and `en` are
 * required baseline locales; display is single-language.
 */
export type Dict = Record<string, string>

export const zh: Dict = {
  title: '墨台',
  subtitle: '小说写作工作台',
  intro:
    '这是 v0.3 的 bundle 骨架：面板、主题、语言与宿主路由已经接上，书架、章节编辑器与写作工具在后续里程碑落地。',
  skeletonBadge: '骨架版本',
  spikesTitle: 'M0 前置验证',
  spikesHint: '本面板能渲染即说明 S1、S2 通过；S3 由宿主路由自检确认。',
  s1: 'S1 客户端产物',
  s2: 'S2 面板联动',
  s3: 'S3 /api/motai 路由',
  s4: 'S4 触发写作',
  s5: 'S5 文件链路',
  s6: 'S6 上下文注入',
  statusOk: '通过',
  statusPending: '待验证',
  statusUnverified: '未验证',
  capsTitle: '宿主能力',
  capsHint: '这些服务决定 M1–M3 的实现路径；缺失项会在对应里程碑前处理。',
  capsLoading: '正在读取…',
  bookshelfTitle: '书架',
  bookshelfEmpty: '书架还是空的。新建书、卷/章与编辑器随 M1 一起到来。',
  newBook: '新建书',
  recheck: '重新自检',
  checking: '自检中…',
  backToConsole: '回到会话',
  healthFailed: '宿主路由自检失败',
  versionLabel: '版本',
  apiLabel: '接口',
}

export const en: Dict = {
  title: 'MoTai',
  subtitle: 'A novel-writing workbench',
  intro:
    'This is the v0.3 bundle skeleton: panel, theme, locale and host routes are wired. Bookshelf, chapter editor and writing tools arrive in later milestones.',
  skeletonBadge: 'Skeleton',
  spikesTitle: 'M0 verification spikes',
  spikesHint:
    'If this panel renders, S1 and S2 pass. S3 is confirmed by the host route self-check.',
  s1: 'S1 client artifact',
  s2: 'S2 panel wiring',
  s3: 'S3 /api/motai routes',
  s4: 'S4 prompt delivery',
  s5: 'S5 file chain',
  s6: 'S6 context injection',
  statusOk: 'Pass',
  statusPending: 'Pending',
  statusUnverified: 'Unverified',
  capsTitle: 'Host services',
  capsHint:
    'These services decide the M1–M3 implementation path; missing ones are handled before their milestone.',
  capsLoading: 'Reading…',
  bookshelfTitle: 'Bookshelf',
  bookshelfEmpty:
    'The bookshelf is empty. Books, volumes, chapters and the editor arrive in M1.',
  newBook: 'New book',
  recheck: 'Run self-check',
  checking: 'Checking…',
  backToConsole: 'Back to conversation',
  healthFailed: 'Host route self-check failed',
  versionLabel: 'Version',
  apiLabel: 'API',
}

export const dict: Record<string, Dict> = { zh, en }
