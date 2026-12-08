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

  shelfTitle: '书架',
  newBook: '新建书',
  bookTitleLabel: '书名',
  bookTitlePlaceholder: '例如：长夜将尽',
  authorLabel: '作者',
  authorPlaceholder: '可不填',
  createBook: '创建',
  cancel: '取消',
  emptyShelf: '书架还是空的',
  emptyShelfHint: '建一本书，就会在磁盘上得到一个目录：正文是 Markdown 文件，可以直接备份或同步。',
  chaptersUnit: '章',
  wordsUnit: '字',
  openBook: '打开',
  deleteBook: '删除',
  deleteBookConfirm: '确认删除这本书？目录会一起删除。',
  loading: '读取中…',
  errorPrefix: '出错了',
  retry: '重试',

  backToShelf: '书架',
  editorLabel: '正文',
  previewLabel: '预览',
  wordsLabel: '字数',
  newChapter: '新建章节',
  renameChapter: '重命名',
  deleteChapter: '删除章节',
  deleteChapterConfirm: '确认删除这一章？',
  chapterDone: '已完成',
  chapterDraft: '草稿',
  markDone: '标记完成',
  markDraft: '改回草稿',
  ungrouped: '未分卷',
  volumePrefix: '第',
  volumeSuffix: '卷',
  volumeWord: '卷',

  saveIdle: '未修改',
  saveSaving: '保存中…',
  saveSaved: '已保存',
  saveError: '保存失败',
  retrySave: '重试保存',
  conflictTitle: '正文已在别处更改',
  conflictReload: '重新加载',
  conflictOverwrite: '用我的覆盖',

  openSession: '打开写作会话',
  sessionOpening: '打开中…',
  sessionUnavailable: '当前 profile 不支持打开工作区',
  backToConsole: '回到会话',
  hostOffline: '宿主路由不可用',

  untitledChapter: '未命名章节',
  renamePrompt: '新的章节标题',
  bookMissing: '这本书的目录不见了',
}

export const en: Dict = {
  title: 'MoTai',
  subtitle: 'A novel-writing workbench',

  shelfTitle: 'Bookshelf',
  newBook: 'New book',
  bookTitleLabel: 'Title',
  bookTitlePlaceholder: 'e.g. The Long Night',
  authorLabel: 'Author',
  authorPlaceholder: 'Optional',
  createBook: 'Create',
  cancel: 'Cancel',
  emptyShelf: 'The bookshelf is empty',
  emptyShelfHint:
    'Create a book and you get a directory on disk: chapters are Markdown files you can back up or sync.',
  chaptersUnit: 'ch.',
  wordsUnit: 'words',
  openBook: 'Open',
  deleteBook: 'Delete',
  deleteBookConfirm: 'Delete this book? Its directory goes with it.',
  loading: 'Loading…',
  errorPrefix: 'Something went wrong',
  retry: 'Retry',

  backToShelf: 'Bookshelf',
  editorLabel: 'Text',
  previewLabel: 'Preview',
  wordsLabel: 'Words',
  newChapter: 'New chapter',
  renameChapter: 'Rename',
  deleteChapter: 'Delete chapter',
  deleteChapterConfirm: 'Delete this chapter?',
  chapterDone: 'Done',
  chapterDraft: 'Draft',
  markDone: 'Mark done',
  markDraft: 'Mark draft',
  ungrouped: 'Ungrouped',
  volumePrefix: '',
  volumeSuffix: '',
  volumeWord: 'Volume',

  saveIdle: 'No changes',
  saveSaving: 'Saving…',
  saveSaved: 'Saved',
  saveError: 'Save failed',
  retrySave: 'Retry save',
  conflictTitle: 'This chapter changed elsewhere',
  conflictReload: 'Reload',
  conflictOverwrite: 'Overwrite with mine',

  openSession: 'Open writing session',
  sessionOpening: 'Opening…',
  sessionUnavailable: 'This profile cannot open a workspace',
  backToConsole: 'Back to conversation',
  hostOffline: 'Host routes unavailable',

  untitledChapter: 'Untitled chapter',
  renamePrompt: 'New chapter title',
  bookMissing: 'This book directory is missing',
}

export const dict: Record<string, Dict> = { zh, en }
