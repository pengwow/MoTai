/**
 * Project view (layout proposal v1): chapter tree on the left, the manuscript in
 * the middle with a writing composer pinned under it, and one right rail that
 * carries 资料 / 大纲 / 进度 / 角色 / 版本.
 *
 * Chapter-level actions live on the chapter row's `⋯` (hover) instead of the old
 * top-right toolbar, so the chapter bar stays about the chapter itself.
 */
import * as React from 'react'
import MarkdownIt from 'markdown-it'
import type {
  BookTree,
  ChapterNode,
  MotaiSettings,
  VolumeNode,
  WriteMode,
} from '../../core/types'
import { countWords } from '../../core/words'
import { api, messageOf, ApiError } from '../api'
import { useLocaleId, useTranslate, type ClientContext, type UiWorkspaceService } from '../ctx'
import { PromptDialog } from '../dialog'
import { useFocusTrap } from '../focus'
import {
  button,
  dashedButton,
  hint,
  linkButton,
  metaText,
  primary,
  spacer,
} from '../styles'
import { MarkdownEditor } from '../editor'
import { MotaiRail, RAIL_TABS, type RailTab } from './rail'

const md = new MarkdownIt({ html: false, linkify: true, breaks: true })

/**
 * True while the viewport matches `query`. The panel can be squeezed by the host
 * layout (a split console, a small window), so the project view watches its own
 * width instead of assuming a desktop-sized pane.
 */
function useMedia(query: string): boolean {
  const [matches, setMatches] = React.useState(false)
  React.useEffect(() => {
    const mql = window.matchMedia(query)
    const update = (): void => setMatches(mql.matches)
    update()
    mql.addEventListener('change', update)
    return () => mql.removeEventListener('change', update)
  }, [query])
  return matches
}

const page: React.CSSProperties = {
  display: 'flex',
  height: '100%',
  minHeight: 0,
  position: 'relative',
  background: 'var(--mt-bg)',
  color: 'var(--mt-text)',
}

const backdrop: React.CSSProperties = {
  position: 'absolute',
  inset: 0,
  zIndex: 30,
  background: 'rgba(0,0,0,0.28)',
}
const drawerTree: React.CSSProperties = {
  position: 'absolute',
  left: 0,
  top: 0,
  bottom: 0,
  zIndex: 31,
  width: 260,
  boxShadow: '0 0 24px rgba(0,0,0,0.2)',
}
const drawerRail: React.CSSProperties = {
  position: 'absolute',
  right: 0,
  top: 0,
  bottom: 0,
  zIndex: 31,
  width: 'min(340px, 92vw)',
  boxShadow: '0 0 24px rgba(0,0,0,0.2)',
}
const treePane: React.CSSProperties = {
  width: 'var(--mt-tree-w)',
  flex: '0 0 auto',
  display: 'flex',
  flexDirection: 'column',
  gap: 2,
  padding: '10px 8px',
  borderRight: '1px solid var(--mt-line)',
  overflowY: 'auto',
  background: 'var(--mt-tree-bg)',
}

const mainPane: React.CSSProperties = {
  flex: '1 1 auto',
  minWidth: 0,
  display: 'flex',
  flexDirection: 'column',
  position: 'relative',
  background: 'var(--mt-doc-bg)',
}

const chapterBar: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  height: 48,
  padding: '0 20px',
  borderBottom: '1px solid var(--mt-line)',
  flex: '0 0 auto',
}

const bookTitle: React.CSSProperties = {
  margin: 0,
  fontFamily: 'var(--mt-serif)',
  fontSize: 13.5,
  letterSpacing: '0.03em',
  fontWeight: 600,
  maxWidth: 260,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
}

const volumeTitle: React.CSSProperties = {
  margin: '8px 0 2px',
  fontSize: 10.5,
  fontWeight: 500,
  letterSpacing: '0.16em',
  color: 'var(--mt-text-3)',
  display: 'flex',
  alignItems: 'center',
  gap: 6,
}
const chapterList: React.CSSProperties = {
  listStyle: 'none',
  margin: 0,
  padding: 0,
  display: 'flex',
  flexDirection: 'column',
  gap: 1,
}
const chapterRow = (active: boolean): React.CSSProperties => ({
  width: '100%',
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  height: 29,
  padding: '0 9px',
  borderRadius: 6,
  border: 'none',
  textAlign: 'left',
  fontSize: 12.5,
  font: 'inherit',
  position: 'relative',
  cursor: 'pointer',
  color: active ? 'var(--mt-text)' : 'var(--mt-text-2)',
  background: active ? 'var(--mt-surface-3)' : 'transparent',
})

/** The seal-coloured mark that tells you which chapter you are in. */
const chapterActiveBar: React.CSSProperties = {
  position: 'absolute',
  left: 0,
  top: 7,
  bottom: 7,
  width: 2,
  borderRadius: 2,
  background: 'var(--mt-accent)',
}
const chapterName: React.CSSProperties = {
  flex: '1 1 auto',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
}
const chapterWords: React.CSSProperties = {
  fontSize: 11,
  color: 'var(--mt-text-3)',
  flex: '0 0 auto',
}
const doneDot: React.CSSProperties = {
  width: 6,
  height: 6,
  borderRadius: 999,
  background: 'var(--mt-ok)',
  flex: '0 0 auto',
}
const rowMenu: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 2,
  margin: '2px 0 6px 22px',
  padding: 4,
  borderRadius: 8,
  border: '1px solid var(--mt-line-2)',
  background: 'var(--mt-bg)',
}
const railPane: React.CSSProperties = {
  width: 300,
  flex: '0 0 auto',
  borderLeft: '1px solid var(--mt-line)',
  minHeight: 0,
  background: 'var(--mt-bg)',
}
const railStrip: React.CSSProperties = {
  width: 46,
  flex: '0 0 auto',
  borderLeft: '1px solid var(--mt-line)',
  background: 'var(--mt-tree-bg)',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: 18,
  padding: '16px 0',
}
const stripButton = (active: boolean): React.CSSProperties => ({
  width: 26,
  height: 26,
  borderRadius: 8,
  border: active ? '1px solid var(--mt-line-2)' : '1px solid transparent',
  background: active ? 'var(--mt-bg)' : 'transparent',
  color: active ? 'var(--mt-text)' : 'var(--mt-text-3)',
  fontSize: 11.5,
  cursor: 'pointer',
  font: 'inherit',
})
const editorWrap: React.CSSProperties = { flex: '1 1 auto', minHeight: 0, overflow: 'hidden' }
const previewWrap: React.CSSProperties = {
  flex: '1 1 auto',
  minHeight: 0,
  overflowY: 'auto',
  padding: '52px 32px 45vh',
}
const composer: React.CSSProperties = {
  position: 'absolute',
  left: '50%',
  transform: 'translateX(-50%)',
  bottom: 18,
  width: 'min(636px, calc(100% - 56px))',
  maxHeight: '52%',
  overflowY: 'auto',
  display: 'flex',
  flexDirection: 'column',
  gap: 9,
  padding: '11px 13px',
  borderRadius: 14,
  border: '1px solid var(--mt-line-2)',
  background: 'var(--mt-surface)',
  boxShadow: 'var(--mt-shadow-lift)',
}
const composerInput: React.CSSProperties = {
  border: 'none',
  outline: 'none',
  background: 'transparent',
  color: 'var(--mt-text)',
  fontSize: 12.5,
  font: 'inherit',
  width: '100%',
}
const composerRow: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }
const pill: React.CSSProperties = {
  height: 25,
  padding: '0 9px',
  display: 'inline-flex',
  alignItems: 'center',
  gap: 5,
  borderRadius: 6,
  border: '1px solid var(--mt-line-2)',
  background: 'var(--mt-surface)',
  color: 'var(--mt-text-2)',
  fontSize: 11.5,
  cursor: 'pointer',
  font: 'inherit',
}
const banner = (tone: 'warn' | 'error'): React.CSSProperties => ({
  margin: '8px 16px 0',
  padding: '8px 12px',
  borderRadius: 8,
  fontSize: 12,
  border: '1px solid var(--mt-line)',
  background: 'var(--mt-surface)',
  color: tone === 'error' ? 'var(--mt-error)' : 'var(--mt-warn)',
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  flexWrap: 'wrap',
})

const PREVIEW_CSS = `
.motai-composer:focus-within { border-color: var(--mt-line-3); box-shadow: var(--mt-shadow-lift); }
.motai-composer input:focus-visible { outline: none; }
.motai-composer input::placeholder { color: var(--mt-text-3); }

/* Typography lives in .motai-prose (theme.ts); this only styles markdown bits. */
.motai-preview h1, .motai-preview h2, .motai-preview h3 { margin: 1.4em 0 .6em; }
.motai-preview > h1:first-child, .motai-preview > h2:first-child { margin-top: 0; }
.motai-preview blockquote { margin: .8em 0; padding-left: 12px; border-left: 3px solid var(--mt-line-2); color: var(--mt-text-2); }
.motai-preview code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: .9em; padding: 1px 4px; border-radius: 4px; background: var(--mt-surface-2); }
.motai-preview pre { padding: 12px; border-radius: 8px; background: var(--mt-surface-2); overflow-x: auto; }
.motai-preview hr { border: none; border-top: 1px solid var(--mt-line); margin: 1.6em 0; }
.motai-row .motai-row-more { opacity: 0; transition: opacity .12s ease; }
.motai-row:hover .motai-row-more, .motai-row-more:focus-visible { opacity: 1; }
.motai-row { display: flex; align-items: center; gap: 2px; }
`

type SaveState = 'idle' | 'saving' | 'saved' | 'error' | 'conflict'

function findChapter(tree: BookTree, id: string): ChapterNode | undefined {
  for (const volume of tree.volumes) {
    const found = volume.chapters.find((chapter) => chapter.id === id)
    if (found) return found
  }
  return undefined
}

/** The volume a delete should merge into: the named volume right before `volume`. */
function previousVolume(tree: BookTree, volume: string): string | null {
  const named = tree.volumes.filter((item) => item.id !== '')
  const index = named.findIndex((item) => item.id === volume)
  if (index <= 0) return null
  return named[index - 1]?.id ?? null
}

function firstChapter(tree: BookTree): ChapterNode | undefined {
  for (const volume of tree.volumes) {
    if (volume.chapters[0]) return volume.chapters[0]
  }
  return undefined
}

export interface ProjectProps {
  ctx: ClientContext
  bookId: string
  /** Library-wide preferences (autosave debounce, export format). */
  settings: MotaiSettings | null
  onBack: () => void
  onError: (message: string) => void
}

export function Project({ ctx, bookId, settings, onBack, onError }: ProjectProps) {
  const t = useTranslate(ctx)
  const locale = useLocaleId(ctx)
  const [tree, setTree] = React.useState<BookTree | null>(null)
  const [chapterId, setChapterId] = React.useState<string | null>(null)
  const [content, setContent] = React.useState('')
  const [etag, setEtag] = React.useState<string | null>(null)
  const [saveState, setSaveState] = React.useState<SaveState>('idle')
  const [preview, setPreview] = React.useState(false)
  /** Mirrors `preview` for the window-level shortcut handler, which is bound once. */
  const previewRef = React.useRef(false)
  React.useEffect(() => {
    previewRef.current = preview
  }, [preview])
  const [sessionBusy, setSessionBusy] = React.useState(false)
  const [aiBusy, setAiBusy] = React.useState<WriteMode | null>(null)
  const [selection, setSelection] = React.useState('')
  const [instruction, setInstruction] = React.useState('')
  const [railOpen, setRailOpen] = React.useState(false)
  const [railTab, setRailTab] = React.useState<RailTab>('lore')
  const narrow = useMedia('(max-width: 900px)')
  const narrowRail = useMedia('(max-width: 1080px)')
  const [treeOpen, setTreeOpen] = React.useState(false)
  const treeDrawer = useFocusTrap<HTMLElement>(narrow && treeOpen, () => setTreeOpen(false))
  const railDrawer = useFocusTrap<HTMLElement>(railOpen && narrowRail, () => setRailOpen(false))
  /** The tree route failed: show a retry instead of a permanent "loading" line. */
  const [loadFailed, setLoadFailed] = React.useState(false)
  /** `window.prompt` does not exist in the Electron renderer, so ask in-panel. */
  const [menuVolume, setMenuVolume] = React.useState<string | null>(null)
  const [confirmVolume, setConfirmVolume] = React.useState<string | null>(null)
  /** Drag & drop: the chapter being dragged and the row it would land on. */
  const dragging = React.useRef<string | null>(null)
  const [dropHint, setDropHint] = React.useState<{ chapterId?: string; volume: string; after: boolean } | null>(null)
  const [asking, setAsking] = React.useState<null | {
    title: string
    label?: string
    initial: string
    confirm: string
    run: (value: string) => void
  }>(null)
  const [menuChapter, setMenuChapter] = React.useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = React.useState(false)
  const [exportMenu, setExportMenu] = React.useState(false)

  const dirty = React.useRef(false)
  const composing = React.useRef(false)
  const contentRef = React.useRef(content)
  contentRef.current = content
  const etagRef = React.useRef(etag)
  etagRef.current = etag
  const chapterRef = React.useRef(chapterId)
  chapterRef.current = chapterId
  const saveStateRef = React.useRef(saveState)
  saveStateRef.current = saveState

  const refreshTree = React.useCallback(async (): Promise<BookTree | null> => {
    try {
      const next = await api.tree(bookId)
      setTree(next)
      setLoadFailed(false)
      return next
    } catch (cause) {
      setLoadFailed(true)
      onError(messageOf(cause))
      return null
    }
  }, [bookId, onError])

  const openBook = React.useCallback(async () => {
    try {
      const next = await api.openBook(bookId)
      setTree(next)
      const first = firstChapter(next)
      const previous = chapterRef.current
      setChapterId(previous && findChapter(next, previous) ? previous : first?.id ?? null)
    } catch (cause) {
      onError(messageOf(cause))
    }
  }, [bookId, onError])

  React.useEffect(() => {
    void openBook()
  }, [openBook])

  React.useEffect(() => {
    if (!chapterId) {
      setContent('')
      setEtag(null)
      return
    }
    let cancelled = false
    void (async () => {
      try {
        const data = await api.readChapter(bookId, chapterId)
        if (cancelled) return
        dirty.current = false
        setContent(data.content)
        setEtag(data.etag)
        setSaveState('idle')
        setSelection('')
      } catch (cause) {
        if (!cancelled) onError(messageOf(cause))
      }
    })()
    return () => {
      cancelled = true
    }
  }, [bookId, chapterId, onError])

  const save = React.useCallback(
    async (force = false): Promise<void> => {
      const id = chapterRef.current
      if (!id) return
      setSaveState('saving')
      try {
        const result = await api.saveChapter({
          bookId,
          chapterId: id,
          content: contentRef.current,
          etag: etagRef.current,
          force,
        })
        dirty.current = false
        setEtag(result.etag)
        etagRef.current = result.etag
        setSaveState('saved')
      } catch (cause) {
        if (cause instanceof ApiError && cause.isConflict) {
          setSaveState('conflict')
          return
        }
        setSaveState('error')
      }
    },
    [bookId],
  )

  const reloadChapter = React.useCallback(async (): Promise<void> => {
    const id = chapterRef.current
    if (!id) return
    try {
      const data = await api.readChapter(bookId, id)
      dirty.current = false
      setContent(data.content)
      setEtag(data.etag)
      setSaveState('idle')
    } catch (cause) {
      onError(messageOf(cause))
    }
  }, [bookId, onError])

  /** Hand a writing request to the book's session; the composer text comes along. */
  const requestWriting = React.useCallback(
    async (mode: WriteMode): Promise<void> => {
      if (!chapterRef.current) return
      setAiBusy(mode)
      try {
        await save(false)
        const base =
          mode === 'continue'
            ? '接着这一章的结尾往下写，保持人称与视角。'
            : mode === 'review'
              ? '按 motai-workflow 第 4 步严格审这一章，只输出问题清单，不要改文件。'
              : mode === 'beats'
                ? '先给这一章拟细纲：5–8 个 beat，写进本章的细纲文件，不要动正文。'
                : '按审稿意见改写选中的片段，只改这一段。'
        const extra = instruction.trim()
        const result = await api.writeRequest({
          bookId,
          chapterId: chapterRef.current,
          mode,
          instruction: extra.length > 0 ? `${base}\n${extra}` : base,
          ...(mode === 'rewrite' && selection.trim().length > 0 ? { selection } : {}),
        })
        setInstruction('')
        const uiWorkspace = ctx.get<UiWorkspaceService>('uiWorkspace')
        if (!uiWorkspace) {
          onError(t('sessionUnavailable'))
          return
        }
        uiWorkspace.openSession(result.sessionId)
        ctx.layout.selectPanel(null)
      } catch (cause) {
        onError(messageOf(cause))
      } finally {
        setAiBusy(null)
      }
    },
    [bookId, ctx, instruction, onError, save, selection, t],
  )

  // Debounced autosave; quiet during IME composition and while a conflict waits.
  React.useEffect(() => {
    if (!chapterId || !dirty.current || composing.current) return
    if (saveState === 'saving' || saveState === 'conflict') return
    const handle = window.setTimeout(() => {
      void save()
    }, settings?.autosaveMs ?? 800)
    return () => window.clearTimeout(handle)
  }, [content, chapterId, saveState, save, settings?.autosaveMs])

  // Escape is the panic key for every popover in this view (row menu, export menu,
  // and the armed "delete chapter" state), so a stray menu never traps the caret.
  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      setMenuChapter(null)
      setExportMenu(false)
      setConfirmDelete(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault()
        void save()
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'j') {
        const target = event.target as HTMLElement | null
        const typing =
          target != null &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.isContentEditable)
        // ⌘J inside the rail's lore/beats boxes would post a request, wipe the
        // composer and close the panel — never do that while the caret is there.
        if (typing || previewRef.current) return
        event.preventDefault()
        void requestWriting('continue')
      }
    }
    const onBeforeUnload = (event: BeforeUnloadEvent): void => {
      if (!dirty.current) return
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('beforeunload', onBeforeUnload)
    }
  }, [requestWriting, save])

  const handleChange = (next: string): void => {
    dirty.current = true
    setContent(next)
    if (saveStateRef.current === 'saved') setSaveState('idle')
  }

  const switchChapter = async (next: string): Promise<void> => {
    // Picking a chapter closes the narrow-screen drawer even when it is the same one.
    setTreeOpen(false)
    if (next === chapterRef.current) return
    if (dirty.current && saveStateRef.current !== 'conflict') await save()
    dirty.current = false
    setChapterId(next)
    setMenuChapter(null)
    setConfirmDelete(false)
  }

  const addChapter = async (volumeId?: string): Promise<void> => {
    if (!tree) return
    const volumes = tree.volumes.filter((volume) => volume.id !== '')
    const volume = volumeId ?? volumes.at(-1)?.id
    try {
      const chapter = await api.createChapter({ bookId, volume, locale })
      await refreshTree()
      dirty.current = false
      setChapterId(chapter.id)
    } catch (cause) {
      onError(messageOf(cause))
    }
  }

  const applyRename = async (id: string, title: string, previous: string): Promise<void> => {
    if (title === previous) return
    try {
      const renamed = await api.renameChapter({ bookId, chapterId: id, title })
      await refreshTree()
      dirty.current = false
      // The file was renamed with the title, so the old id no longer exists.
      setChapterId(renamed.id)
    } catch (cause) {
      onError(messageOf(cause))
    }
  }

  const renameChapter = (id: string): void => {
    if (!tree) return
    const target = findChapter(tree, id)
    if (!target) return
    setMenuChapter(null)
    setAsking({
      title: t('renamePrompt'),
      label: t('renameChapterHint'),
      initial: target.title,
      confirm: t('save'),
      run: (value) => void applyRename(id, value, target.title),
    })
  }

  const deleteChapter = async (id: string): Promise<void> => {
    try {
      await api.deleteChapter({ bookId, chapterId: id })
      setConfirmDelete(false)
      setMenuChapter(null)
      dirty.current = false
      const next = await refreshTree()
      setChapterId(next ? firstChapter(next)?.id ?? null : null)
    } catch (cause) {
      onError(messageOf(cause))
    }
  }

  const toggleStatus = async (id: string): Promise<void> => {
    if (!tree) return
    const target = findChapter(tree, id)
    if (!target) return
    try {
      await api.setChapterStatus({
        bookId,
        chapterId: id,
        status: target.status === 'done' ? 'draft' : 'done',
      })
      await refreshTree()
    } catch (cause) {
      onError(messageOf(cause))
    }
  }

  const applyMove = async (id: string, volume: string): Promise<void> => {
    try {
      await api.moveChapter({ bookId, chapterId: id, volume })
      await refreshTree()
    } catch (cause) {
      onError(messageOf(cause))
    }
  }

  const moveChapter = (id: string): void => {
    if (!tree) return
    setMenuChapter(null)
    const current = findChapter(tree, id)
    const volumes = tree.volumes.filter((volume) => volume.id !== '')
    const initial =
      volumes.find((volume) => volume.id !== current?.id.split('/')[1])?.id ??
      volumes[0]?.id ??
      'vol-01'
    setAsking({
      title: t('movePrompt'),
      label: `${t('movePromptHint')} ${volumes.map((volume) => volume.id).join(' / ')}`,
      initial,
      confirm: t('save'),
      run: (value) => void applyMove(id, value),
    })
  }

  const reorderChapter = async (id: string, delta: -1 | 1): Promise<void> => {
    try {
      await api.reorderChapter({ bookId, chapterId: id, delta })
      await refreshTree()
      setMenuChapter(null)
    } catch (cause) {
      onError(messageOf(cause))
    }
  }

  const applyVolume = async (volume: string): Promise<void> => {
    try {
      const chapter = await api.createChapter({ bookId, volume, locale })
      await refreshTree()
      setChapterId(chapter.id)
    } catch (cause) {
      onError(messageOf(cause))
    }
  }

  const addVolume = (): void => {
    if (!tree) return
    const used = new Set(tree.volumes.map((volume) => volume.id))
    let index = tree.volumes.length + 1
    while (used.has(`vol-${String(index).padStart(2, '0')}`)) index += 1
    setAsking({
      title: t('newVolume'),
      label: t('newVolumeHint'),
      initial: `vol-${String(index).padStart(2, '0')}`,
      confirm: t('createBook'),
      run: (value) => void applyVolume(value),
    })
  }

  const applyVolumeRename = async (volume: string, title: string): Promise<void> => {
    try {
      await api.renameVolume({ bookId, volume, title })
      await refreshTree()
    } catch (cause) {
      onError(messageOf(cause))
    }
  }

  const renameVolume = (volume: VolumeNode): void => {
    setMenuVolume(null)
    setAsking({
      title: t('renameVolume'),
      label: `${t('volumeNamePrompt')} · ${volume.id}`,
      initial: volume.title === volume.id ? '' : volume.title,
      confirm: t('save'),
      run: (value) => void applyVolumeRename(volume.id, value),
    })
  }

  const removeVolume = async (volume: string, mergeInto?: string): Promise<void> => {
    setConfirmVolume(null)
    setMenuVolume(null)
    try {
      await api.deleteVolume({ bookId, volume, ...(mergeInto ? { mergeInto } : {}) })
      const next = await refreshTree()
      if (next && !findChapter(next, chapterRef.current ?? '')) {
        setChapterId(firstChapter(next)?.id ?? null)
      }
    } catch (cause) {
      onError(messageOf(cause))
    }
  }

  /** Drop a chapter at `index` inside `volume` (the drag & drop write path). */
  const placeChapter = async (chapterId: string, volume: string, index: number): Promise<void> => {
    try {
      // Dragging renames files; flush the editor first so unsaved prose is not stranded.
      if (dirty.current && saveStateRef.current !== 'conflict') await save()
      const placed = await api.moveChapterTo({ bookId, chapterId, volume, index })
      setTree(placed.tree)
      // Renumbering renamed the file: follow the chapter instead of snapping to chapter 1.
      if (chapterRef.current === chapterId) setChapterId(placed.chapterId)
    } catch (cause) {
      onError(messageOf(cause))
    }
  }

  const dropOnChapter = async (volume: VolumeNode, targetId: string, after: boolean): Promise<void> => {
    const moved = dragging.current
    setDropHint(null)
    dragging.current = null
    if (!moved) return
    const visible = volume.chapters
    let index = visible.findIndex((chapter) => chapter.id === targetId) + (after ? 1 : 0)
    const from = visible.findIndex((chapter) => chapter.id === moved)
    if (from >= 0 && from < index) index -= 1
    if (from >= 0 && from === index) return
    await placeChapter(moved, volume.id, index)
  }

  const dropOnVolume = async (volume: VolumeNode): Promise<void> => {
    const moved = dragging.current
    setDropHint(null)
    dragging.current = null
    if (!moved) return
    const from = volume.chapters.findIndex((chapter) => chapter.id === moved)
    const index = from >= 0 ? volume.chapters.length - 1 : volume.chapters.length
    await placeChapter(moved, volume.id, index)
  }

  const exportBook = async (
    scope: 'book' | 'volume' | 'chapter' = 'book',
    format?: 'md' | 'txt' | 'epub',
  ): Promise<void> => {
    setExportMenu(false)
    try {
      await save(false)
      const volume = tree?.volumes.find((item) =>
        item.chapters.some((chapter) => chapter.id === chapterRef.current),
      )?.id
      const result = await api.exportBook({
        bookId,
        scope,
        format: format ?? settings?.defaultExportFormat ?? 'md',
        ...(scope === 'volume' && volume ? { volume } : {}),
        ...(scope === 'chapter' && chapterRef.current ? { chapterId: chapterRef.current } : {}),
      })
      // EPUB is binary: the Host hands it back base64 so the whole export stays JSON.
      const payload =
        result.encoding === 'base64'
          ? Uint8Array.from(atob(result.content), (char) => char.charCodeAt(0))
          : result.content
      const type =
        result.encoding === 'base64'
          ? 'application/epub+zip'
          : 'text/markdown;charset=utf-8'
      const blob = new Blob([payload], { type })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = result.filename
      anchor.click()
      URL.revokeObjectURL(url)
    } catch (cause) {
      onError(messageOf(cause))
    }
  }

  const openWritingSession = (): Promise<void> =>
    openSessionById(bookId, ctx, onError, t, setSessionBusy)

  const openRail = (tab: RailTab): void => {
    setRailTab(tab)
    setRailOpen(true)
    // Two drawers cannot own the focus trap at once, so opening one closes the other.
    setTreeOpen(false)
  }

  const volumeLabel = (volume: VolumeNode): string => {
    if (volume.id === '') return t('ungrouped')
    const number = /^vol-(\S+)$/.exec(volume.id)?.[1] ?? volume.id
    if (locale === 'en') return `${t('volumeWord')} ${number}`
    return `${t('volumePrefix')}${number}${t('volumeSuffix')}`
  }

  const current = tree && chapterId ? findChapter(tree, chapterId) : undefined
  const words = countWords(content)
  const statusText: Record<SaveState, string> = {
    idle: t('saveIdle'),
    saving: t('saveSaving'),
    saved: t('saveSaved'),
    error: t('saveError'),
    conflict: t('conflictTitle'),
  }

  const chapterMenu = (id: string): React.ReactElement => (
    <div style={rowMenu}>
      <button style={button} onClick={() => void renameChapter(id)}>
        {t('renameChapter')}
      </button>
      <button style={button} onClick={() => void toggleStatus(id)}>
        {findChapter(tree as BookTree, id)?.status === 'done' ? t('markDraft') : t('markDone')}
      </button>
      <button style={button} onClick={() => void reorderChapter(id, -1)}>
        ↑ {t('moveUp')}
      </button>
      <button style={button} onClick={() => void reorderChapter(id, 1)}>
        ↓ {t('moveDown')}
      </button>
      <button style={button} onClick={() => void moveChapter(id)}>
        {t('moveChapter')}
      </button>
      {confirmDelete && menuChapter === id ? (
        <button style={button} onClick={() => void deleteChapter(id)}>
          {t('deleteChapterConfirm')}
        </button>
      ) : (
        <button style={button} onClick={() => setConfirmDelete(true)}>
          {t('deleteChapter')}
        </button>
      )}
    </div>
  )

  const treeBody = (
    <>
        <button style={linkButton} onClick={onBack}>
          ← {t('backToShelf')}
        </button>
        {tree ? (
          <>
            <div style={{ padding: '4px 6px 8px' }}>
              <div style={{ fontSize: 13.5, fontWeight: 600 }}>{tree.book.title}</div>
              <div style={{ ...hint, marginTop: 2 }}>
                {tree.volumes.reduce((sum, volume) => sum + volume.chapters.length, 0)}{' '}
                {t('chaptersUnit')} · {tree.words} {t('wordsUnit')}
              </div>
            </div>
            {tree.volumes.map((volume) => (
              <section key={volume.id || 'ungrouped'}>
                <h3
                  style={volumeTitle}
                  onDragOver={(event) => {
                    if (!dragging.current) return
                    event.preventDefault()
                    setDropHint({ volume: volume.id, after: true })
                  }}
                  onDrop={() => void dropOnVolume(volume)}
                >
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {volume.title === volume.id ? volumeLabel(volume) : volume.title}
                  </span>
                  <button
                    style={{ ...linkButton, padding: '0 4px' }}
                    title={t('newChapter')}
                    onClick={() => void addChapter(volume.id)}
                  >
                    ＋
                  </button>
                  {volume.id !== '' ? (
                    <button
                      style={{ ...linkButton, padding: '0 4px', marginLeft: 'auto' }}
                      aria-label={t('more')}
                      aria-expanded={menuVolume === volume.id}
                      onClick={() => {
                        setMenuVolume(menuVolume === volume.id ? null : volume.id)
                        setConfirmVolume(null)
                      }}
                    >
                      ⋯
                    </button>
                  ) : null}
                </h3>
                {menuVolume === volume.id ? (
                  <div style={rowMenu}>
                    <button style={button} onClick={() => renameVolume(volume)}>
                      {t('renameVolume')}
                    </button>
                    {previousVolume(tree, volume.id) ? (
                      <button
                        style={button}
                        onClick={() =>
                          void removeVolume(
                            volume.id,
                            previousVolume(tree, volume.id) as string,
                          )
                        }
                      >
                        {t('mergeVolume')}
                      </button>
                    ) : null}
                    {confirmVolume === volume.id ? (
                      <button style={button} onClick={() => void removeVolume(volume.id)}>
                        {t('deleteVolumeConfirm')}
                      </button>
                    ) : (
                      <button
                        style={button}
                        title={volume.chapters.length > 0 ? t('volumeNotEmpty') : undefined}
                        onClick={() => setConfirmVolume(volume.id)}
                      >
                        {t('deleteVolume')}
                      </button>
                    )}
                  </div>
                ) : null}
                <ul style={chapterList} title={t('dragHint')}>
                  {volume.chapters.map((chapter) => (
                    <li
                      key={chapter.id}
                      className="motai-row"
                      draggable
                      onDragStart={(event) => {
                        dragging.current = chapter.id
                        setDropHint(null)
                        event.dataTransfer.effectAllowed = 'move'
                        event.dataTransfer.setData('text/plain', chapter.id)
                      }}
                      onDragEnd={() => {
                        dragging.current = null
                        setDropHint(null)
                      }}
                      onDragOver={(event) => {
                        if (!dragging.current) return
                        event.preventDefault()
                        const rect = event.currentTarget.getBoundingClientRect()
                        const after = event.clientY > rect.top + rect.height / 2
                        setDropHint({ chapterId: chapter.id, volume: volume.id, after })
                      }}
                      onDrop={(event) => {
                        event.preventDefault()
                        event.stopPropagation()
                        const rect = event.currentTarget.getBoundingClientRect()
                        const after = event.clientY > rect.top + rect.height / 2
                        void dropOnChapter(volume, chapter.id, after)
                      }}
                      style={
                        dropHint && dropHint.chapterId === chapter.id
                          ? {
                              borderTop: dropHint.after ? 'none' : '2px solid var(--mt-line-3)',
                              borderBottom: dropHint.after ? '2px solid var(--mt-line-3)' : 'none',
                              borderRadius: 4,
                            }
                          : undefined
                      }
                    >
                      <button
                        style={chapterRow(chapter.id === chapterId)}
                        onClick={() => void switchChapter(chapter.id)}
                        title={chapter.title}
                      >
                        {chapter.id === chapterId ? <span style={chapterActiveBar} /> : null}
                        <span style={chapterName}>{chapter.title}</span>
                        {chapter.status === 'done' ? <span style={doneDot} /> : null}
                        <span style={chapterWords}>{chapter.words || ''}</span>
                      </button>
                      <button
                        className="motai-row-more"
                        style={{ ...linkButton, padding: '2px 4px' }}
                        aria-label={t('more')}
                        aria-expanded={menuChapter === chapter.id}
                        onClick={() => {
                          setMenuChapter(menuChapter === chapter.id ? null : chapter.id)
                          // A fresh menu must not inherit the previous "delete armed" state.
                          setConfirmDelete(false)
                        }}
                      >
                        ⋯
                      </button>
                    </li>
                  ))}
                </ul>
                {menuChapter && volume.chapters.some((chapter) => chapter.id === menuChapter)
                  ? chapterMenu(menuChapter)
                  : null}
              </section>
            ))}
            <div style={{ display: 'flex', gap: 4, marginTop: 8 }}>
              <button
                style={{ ...dashedButton, flex: '1 1 0' }}
                onClick={() => void addChapter()}
              >
                + {t('newChapter')}
              </button>
              <button style={dashedButton} title={t('newVolume')} onClick={() => void addVolume()}>
                ＋{t('volumeWord')}
              </button>
            </div>
          </>
        ) : loadFailed ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={metaText}>{t('loadFailed')}</span>
            <button style={linkButton} onClick={() => void refreshTree()}>
              {t('retry')}
            </button>
          </div>
        ) : (
          <p style={metaText}>{t('loading')}</p>
        )}
        <span style={spacer} />
        <div style={{ display: 'flex', gap: 4, paddingTop: 8 }}>
          <button style={linkButton} onClick={() => openRail('outline')}>
            {t('rail_outline')}
          </button>
          <button style={linkButton} onClick={() => openRail('progress')}>
            {t('rail_progress')}
          </button>
          <button style={linkButton} onClick={() => openRail('characterStates')}>
            {t('rail_characterStates')}
          </button>
        </div>
    </>
  )

  const railBody = (
            <MotaiRail
              ctx={ctx}
              t={t}
              locale={locale}
              bookId={bookId}
              chapterId={chapterId}
              tab={railTab}
              onTab={setRailTab}
              onError={onError}
              onChanged={() => void reloadChapter()}
              onClose={() => setRailOpen(false)}
              onOpenChapter={(id) => void switchChapter(id)}
            />
  )

  return (
    <div style={page}>
      <style>{PREVIEW_CSS}</style>
      {narrow ? null : <aside style={treePane}>{treeBody}</aside>}
      {narrow && treeOpen ? (
        <>
          <div style={backdrop} onClick={() => setTreeOpen(false)} />
          <aside ref={treeDrawer} style={{ ...treePane, ...drawerTree }}>
            {treeBody}
          </aside>
        </>
      ) : null}

      <div style={mainPane}>
        <div style={chapterBar}>
          {narrow ? (
            <button
              style={linkButton}
              title={t('treeToggle')}
              onClick={() => {
                setRailOpen(false)
                setTreeOpen(true)
              }}
            >
              ☰
            </button>
          ) : null}
          <h2 style={bookTitle} title={current?.title}>
            {current ? current.title : t('untitledChapter')}
          </h2>
          <span style={metaText}>
            <span>{statusText[saveState]}</span>
            <span>
              {words} {t('wordsUnit')}
            </span>
            {current ? (
              <span>{current.status === 'done' ? t('chapterDone') : t('chapterDraft')}</span>
            ) : null}
          </span>
          <span style={spacer} />
          <button style={button} onClick={() => setPreview((value) => !value)}>
            {preview ? t('editorLabel') : t('previewLabel')}
          </button>
          <span style={{ position: 'relative' }}>
            <button style={button} onClick={() => setExportMenu((open) => !open)}>
              {t('exportBook')} ▾
            </button>
            {exportMenu ? (
              <div
                style={{
                  position: 'absolute',
                  right: 0,
                  top: 30,
                  zIndex: 5,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 2,
                  padding: 4,
                  borderRadius: 8,
                  border: '1px solid var(--mt-line-2)',
                  background: 'var(--mt-bg)',
                  boxShadow: '0 8px 20px rgba(0,0,0,0.12)',
                }}
              >
                <button style={button} onClick={() => void exportBook('book')}>
                  {t('exportWhole')}
                </button>
                <button style={button} onClick={() => void exportBook('volume')}>
                  {t('exportVolume')}
                </button>
                <button style={button} onClick={() => void exportBook('chapter')}>
                  {t('exportChapter')}
                </button>
                <button style={button} onClick={() => void exportBook('book', 'epub')}>
                  {t('exportEpub')}
                </button>
              </div>
            ) : null}
          </span>
          <button
            style={button}
            disabled={sessionBusy}
            onClick={() => void openWritingSession()}
          >
            {sessionBusy ? t('sessionOpening') : t('openSession')}
          </button>
        </div>

        {saveState === 'conflict' ? (
          <div style={banner('warn')}>
            <span>{t('conflictTitle')}</span>
            <button style={button} onClick={() => void reloadChapter()}>
              {t('conflictReload')}
            </button>
            <button style={button} onClick={() => void save(true)}>
              {t('conflictOverwrite')}
            </button>
          </div>
        ) : null}

        {saveState === 'error' ? (
          <div style={banner('error')}>
            <span>{t('saveError')}</span>
            <button style={button} onClick={() => void save()}>
              {t('retrySave')}
            </button>
          </div>
        ) : null}

        {preview ? (
          <div style={previewWrap}>
            <div
              className="motai-preview motai-prose"
              dangerouslySetInnerHTML={{ __html: md.render(content) }}
            />
          </div>
        ) : (
          <div style={{ ...editorWrap, paddingBottom: 110 }}>
            {chapterId ? (
              <MarkdownEditor
                value={content}
                placeholderText={t('untitledChapter')}
                onChange={handleChange}
                onSelectionChange={setSelection}
                onCompositionChange={(composingNow) => {
                  composing.current = composingNow
                }}
              />
            ) : (
              <div
                style={{
                  ...previewWrap,
                  color: 'var(--mt-text-3)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <span>{t('noChapter')}</span>
                <button style={primary} onClick={() => void addChapter()}>
                  ＋ {t('newChapter')}
                </button>
              </div>
            )}
          </div>
        )}

        {chapterId && !preview ? (
          <div className="motai-composer" style={composer}>
            <input
              style={composerInput}
              value={instruction}
              placeholder={t('composerPlaceholder')}
              onChange={(event) => setInstruction(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                  void requestWriting('continue')
                }
              }}
            />
            <div style={composerRow}>
              <button
                style={pill}
                disabled={aiBusy !== null}
                onClick={() => void requestWriting('continue')}
              >
                ⏎ {aiBusy === 'continue' ? t('aiSending') : t('aiContinue')}
              </button>
              <button
                style={pill}
                disabled={aiBusy !== null}
                onClick={() => void requestWriting('review')}
              >
                {aiBusy === 'review' ? t('aiSending') : t('aiReview')}
              </button>
              <button
                style={pill}
                disabled={aiBusy !== null}
                onClick={() => void requestWriting('beats')}
              >
                {aiBusy === 'beats' ? t('aiSending') : t('aiBeats')}
              </button>
              <button
                style={pill}
                disabled={aiBusy !== null || selection.trim().length === 0}
                title={selection.trim().length === 0 ? t('aiRewriteHint') : undefined}
                onClick={() => void requestWriting('rewrite')}
              >
                {aiBusy === 'rewrite' ? t('aiSending') : t('aiRewrite')}
              </button>
              <span style={{ ...hint, marginLeft: 'auto' }}>⌘J {t('aiContinue')} · ⌘S {t('save')}</span>
            </div>
          </div>
        ) : null}
      </div>

      {railOpen && !narrowRail ? (
        <aside style={railPane}>
{railBody}
        </aside>
      ) : railOpen ? null : (
        <aside style={railStrip}>
          {RAIL_TABS.map((item) => (
            <button
              key={item.id}
              style={stripButton(railTab === item.id)}
              title={t(`rail_${item.id}`)}
              onClick={() => openRail(item.id)}
            >
              {item.icon}
            </button>
          ))}
          <span style={spacer} />
          <button
            style={stripButton(false)}
            title={t('railExpand')}
            onClick={() => setRailOpen(true)}
          >
            ›
          </button>
        </aside>
      )}

      {railOpen && narrowRail ? (
        <>
          <div style={backdrop} onClick={() => setRailOpen(false)} />
          <aside ref={railDrawer} style={{ ...railPane, ...drawerRail }}>
            {railBody}
          </aside>
        </>
      ) : null}

      {asking ? (
        <PromptDialog
          title={asking.title}
          label={asking.label}
          initial={asking.initial}
          confirmLabel={asking.confirm}
          cancelLabel={t('cancel')}
          onConfirm={(value) => {
            const run = asking.run
            setAsking(null)
            run(value)
          }}
          onCancel={() => setAsking(null)}
        />
      ) : null}
    </div>
  )
}

/** Open (or reuse) the book's writing session and return to the conversation. */
async function openSessionById(
  bookId: string,
  ctx: ClientContext,
  onError: (message: string) => void,
  t: (key: string) => string,
  setBusy: (busy: boolean) => void,
): Promise<void> {
  setBusy(true)
  try {
    const result = await api.openSession(bookId)
    const uiWorkspace = ctx.get<UiWorkspaceService>('uiWorkspace')
    if (!uiWorkspace) {
      onError(t('sessionUnavailable'))
      return
    }
    uiWorkspace.openSession(result.sessionId)
    ctx.layout.selectPanel(null)
  } catch (cause) {
    onError(messageOf(cause))
  } finally {
    setBusy(false)
  }
}
