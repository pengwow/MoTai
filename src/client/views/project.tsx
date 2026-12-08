/**
 * Project view: volume/chapter tree on the left, Markdown editor in the middle,
 * rendered preview on demand. Autosave is debounced and guarded by the chapter
 * `etag`; conflicts surface as an inline bar, never a modal over the editor.
 */
import * as React from 'react'
import MarkdownIt from 'markdown-it'
import type {
  BookTree,
  ChapterNode,
  SnapshotEntry,
  VolumeNode,
  WriteMode,
} from '../../core/types'
import { countWords } from '../../core/words'
import { api, messageOf, ApiError } from '../api'
import { useLocaleId, useTranslate, type ClientContext, type UiWorkspaceService } from '../ctx'
import { MarkdownEditor } from '../editor'

const md = new MarkdownIt({ html: false, linkify: true, breaks: true })

const page: React.CSSProperties = {
  display: 'flex',
  height: '100%',
  minHeight: 0,
  background: 'var(--dsw-alias-bg-base)',
  color: 'var(--dsw-alias-label-primary)',
}

const treePane: React.CSSProperties = {
  width: 236,
  flex: '0 0 auto',
  display: 'flex',
  flexDirection: 'column',
  gap: 10,
  padding: '14px 10px 14px 14px',
  borderRight: '1px solid var(--dsw-alias-border-l1)',
  overflowY: 'auto',
  background: 'var(--dsw-alias-bg-layer-1)',
}

const mainPane: React.CSSProperties = {
  flex: '1 1 auto',
  minWidth: 0,
  display: 'flex',
  flexDirection: 'column',
}

const toolbar: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  padding: '10px 16px',
  borderBottom: '1px solid var(--dsw-alias-border-l1)',
  flexWrap: 'wrap',
}

const bookTitle: React.CSSProperties = {
  margin: 0,
  fontSize: 15,
  fontWeight: 600,
  maxWidth: 320,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
}
const spacer: React.CSSProperties = { flex: '1 1 auto' }
const meta: React.CSSProperties = {
  fontSize: 12,
  color: 'var(--dsw-alias-label-tertiary)',
  display: 'flex',
  gap: 10,
  alignItems: 'center',
}

const button: React.CSSProperties = {
  padding: '4px 10px',
  borderRadius: 8,
  border: '1px solid var(--dsw-alias-border-l2)',
  background: 'transparent',
  color: 'var(--dsw-alias-label-primary)',
  fontSize: 12,
  cursor: 'pointer',
  font: 'inherit',
}
const primary: React.CSSProperties = {
  ...button,
  background: 'var(--dsw-alias-button-primary-fill)',
  color: 'var(--dsw-alias-label-on-color)',
  borderColor: 'transparent',
}
const linkButton: React.CSSProperties = {
  ...button,
  border: 'none',
  padding: '2px 4px',
  color: 'var(--dsw-alias-label-secondary)',
}
const volumeTitle: React.CSSProperties = {
  margin: '6px 0 2px',
  fontSize: 11,
  fontWeight: 600,
  letterSpacing: 0.4,
  color: 'var(--dsw-alias-label-tertiary)',
  textTransform: 'uppercase',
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
  gap: 6,
  padding: '5px 8px',
  borderRadius: 7,
  border: 'none',
  textAlign: 'left',
  fontSize: 13,
  font: 'inherit',
  cursor: 'pointer',
  color: active ? 'var(--dsw-alias-label-primary)' : 'var(--dsw-alias-label-secondary)',
  background: active ? 'var(--dsw-alias-bg-layer-3)' : 'transparent',
})
const chapterName: React.CSSProperties = {
  flex: '1 1 auto',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
}
const chapterWords: React.CSSProperties = {
  fontSize: 11,
  color: 'var(--dsw-alias-label-tertiary)',
  flex: '0 0 auto',
}
const versionPanel: React.CSSProperties = {
  borderBottom: '1px solid var(--dsw-alias-border-l1)',
  background: 'var(--dsw-alias-bg-layer-1)',
  padding: '8px 16px 10px',
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
  maxHeight: 220,
  overflowY: 'auto',
}
const versionRow: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  fontSize: 12,
  color: 'var(--dsw-alias-label-secondary)',
}
const versionTime: React.CSSProperties = {
  flex: '0 0 auto',
  color: 'var(--dsw-alias-label-tertiary)',
  fontVariantNumeric: 'tabular-nums',
}
const versionSubject: React.CSSProperties = {
  flex: '1 1 auto',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
}
const versionRef: React.CSSProperties = {
  flex: '0 0 auto',
  fontSize: 11,
  color: 'var(--dsw-alias-label-tertiary)',
}
const doneDot: React.CSSProperties = {
  width: 6,
  height: 6,
  borderRadius: 999,
  background: 'var(--dsw-alias-state-success)',
  flex: '0 0 auto',
}
const editorWrap: React.CSSProperties = { flex: '1 1 auto', minHeight: 0, overflow: 'hidden' }
const previewWrap: React.CSSProperties = {
  flex: '1 1 auto',
  minHeight: 0,
  overflowY: 'auto',
  padding: '28px 32px 45vh',
}
const banner = (tone: 'warn' | 'error'): React.CSSProperties => ({
  margin: '8px 16px 0',
  padding: '8px 12px',
  borderRadius: 8,
  fontSize: 12,
  border: '1px solid var(--dsw-alias-border-l1)',
  background: 'var(--dsw-alias-bg-layer-1)',
  color: tone === 'error' ? 'var(--dsw-alias-state-error)' : 'var(--dsw-alias-state-warn)',
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  flexWrap: 'wrap',
})

const PREVIEW_CSS = `
.motai-preview { max-width: 46rem; margin: 0 auto; font-family: ui-serif, "Songti SC", "Noto Serif CJK SC", Georgia, serif; line-height: 1.95; font-size: 15px; }
.motai-preview h1, .motai-preview h2, .motai-preview h3 { line-height: 1.4; margin: 1.4em 0 .6em; }
.motai-preview p { margin: .8em 0; }
.motai-preview blockquote { margin: .8em 0; padding-left: 12px; border-left: 3px solid var(--dsw-alias-border-l2); color: var(--dsw-alias-label-secondary); }
.motai-preview code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: .9em; padding: 1px 4px; border-radius: 4px; background: var(--dsw-alias-bg-layer-2); }
.motai-preview pre { padding: 12px; border-radius: 8px; background: var(--dsw-alias-bg-layer-2); overflow-x: auto; }
.motai-preview hr { border: none; border-top: 1px solid var(--dsw-alias-border-l1); margin: 1.6em 0; }
`

type SaveState = 'idle' | 'saving' | 'saved' | 'error' | 'conflict'

function findChapter(tree: BookTree, id: string): ChapterNode | undefined {
  for (const volume of tree.volumes) {
    const found = volume.chapters.find((chapter) => chapter.id === id)
    if (found) return found
  }
  return undefined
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
  onBack: () => void
  onError: (message: string) => void
}

export function Project({ ctx, bookId, onBack, onError }: ProjectProps) {
  const t = useTranslate(ctx)
  const locale = useLocaleId(ctx)
  const [tree, setTree] = React.useState<BookTree | null>(null)
  const [chapterId, setChapterId] = React.useState<string | null>(null)
  const [content, setContent] = React.useState('')
  const [etag, setEtag] = React.useState<string | null>(null)
  const [saveState, setSaveState] = React.useState<SaveState>('idle')
  const [preview, setPreview] = React.useState(false)
  const [confirmDelete, setConfirmDelete] = React.useState(false)
  const [sessionBusy, setSessionBusy] = React.useState(false)
  const [aiBusy, setAiBusy] = React.useState<WriteMode | null>(null)
  const [selection, setSelection] = React.useState('')
  const [versions, setVersions] = React.useState<SnapshotEntry[] | null>(null)
  const [versionBusy, setVersionBusy] = React.useState(false)
  const [showVersions, setShowVersions] = React.useState(false)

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
      return next
    } catch (cause) {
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

  // Debounced autosave; quiet during IME composition and while a conflict waits.
  React.useEffect(() => {
    if (!chapterId || !dirty.current || composing.current) return
    if (saveState === 'saving' || saveState === 'conflict') return
    const handle = window.setTimeout(() => {
      void save()
    }, 800)
    return () => window.clearTimeout(handle)
  }, [content, chapterId, saveState, save])

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault()
        void save()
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
  }, [save])

  const handleChange = (next: string): void => {
    dirty.current = true
    setContent(next)
    if (saveStateRef.current === 'saved') setSaveState('idle')
  }

  const switchChapter = async (next: string): Promise<void> => {
    if (next === chapterRef.current) return
    if (dirty.current && saveStateRef.current !== 'conflict') {
      await save()
    }
    dirty.current = false
    setChapterId(next)
    setConfirmDelete(false)
  }

  const addChapter = async (): Promise<void> => {
    if (!tree) return
    const volumes = tree.volumes.filter((volume) => volume.id !== '')
    const volume = volumes.at(-1)?.id
    try {
      const chapter = await api.createChapter({ bookId, volume, locale })
      await refreshTree()
      dirty.current = false
      setChapterId(chapter.id)
    } catch (cause) {
      onError(messageOf(cause))
    }
  }

  const renameChapter = async (): Promise<void> => {
    if (!chapterId || !tree) return
    const current = findChapter(tree, chapterId)
    if (!current) return
    const next = window.prompt(t('renamePrompt'), current.title)
    if (!next || !next.trim() || next.trim() === current.title) return
    try {
      const node = await api.renameChapter({ bookId, chapterId, title: next.trim() })
      await refreshTree()
      dirty.current = false
      setChapterId(node.id)
    } catch (cause) {
      onError(messageOf(cause))
    }
  }

  const deleteChapter = async (): Promise<void> => {
    if (!chapterId) return
    try {
      await api.deleteChapter({ bookId, chapterId })
      setConfirmDelete(false)
      dirty.current = false
      const next = await refreshTree()
      setChapterId(next ? firstChapter(next)?.id ?? null : null)
    } catch (cause) {
      onError(messageOf(cause))
    }
  }

  const toggleStatus = async (): Promise<void> => {
    if (!chapterId || !tree) return
    const current = findChapter(tree, chapterId)
    if (!current) return
    try {
      await api.setChapterStatus({
        bookId,
        chapterId,
        status: current.status === 'done' ? 'draft' : 'done',
      })
      await refreshTree()
    } catch (cause) {
      onError(messageOf(cause))
    }
  }

  /** Select the book's writing Session and return to the Conversation panel. */
  const revealSession = (sessionId: string): void => {
    const uiWorkspace = ctx.get<UiWorkspaceService>('uiWorkspace')
    if (!uiWorkspace) {
      onError(t('sessionUnavailable'))
      return
    }
    uiWorkspace.openSession(sessionId)
    ctx.layout.selectPanel(null)
  }

  const openSession = async (): Promise<void> => {
    setSessionBusy(true)
    try {
      const result = await api.openSession(bookId)
      revealSession(result.sessionId)
    } catch (cause) {
      onError(messageOf(cause))
    } finally {
      setSessionBusy(false)
    }
  }

  /**
   * Hand a writing request to the book's `motai-writer` session (§12.3). Pending
   * edits are flushed first so the agent reads the same text the author sees.
   */
  const requestWriting = async (mode: WriteMode): Promise<void> => {
    if (!chapterId) return
    setAiBusy(mode)
    try {
      await save(false)
      const instruction =
        mode === 'continue'
          ? '接着这一章的结尾往下写，保持人称与视角。'
          : mode === 'review'
            ? '按 motai-workflow 第 4 步严格审这一章，只输出问题清单，不要改文件。'
            : '按审稿意见改写选中的片段，只改这一段。'
      const result = await api.writeRequest({
        bookId,
        chapterId,
        mode,
        instruction,
        ...(mode === 'rewrite' && selection.trim().length > 0 ? { selection } : {}),
      })
      revealSession(result.sessionId)
    } catch (cause) {
      onError(messageOf(cause))
    } finally {
      setAiBusy(null)
    }
  }

  const loadVersions = async (): Promise<void> => {
    try {
      const result = await api.listVersions(bookId)
      setVersions(result.versions)
    } catch (cause) {
      onError(messageOf(cause))
    }
  }

  const toggleVersions = (): void => {
    setShowVersions((current) => {
      if (!current) void loadVersions()
      return !current
    })
  }

  const snapshotNow = async (): Promise<void> => {
    setVersionBusy(true)
    try {
      await save(false)
      await api.createVersion({ bookId, reason: '手动快照' })
      await loadVersions()
    } catch (cause) {
      onError(messageOf(cause))
    } finally {
      setVersionBusy(false)
    }
  }

  /** Rewind the manuscript to one snapshot; the Host commits the current state first. */
  const restoreVersion = async (ref: string): Promise<void> => {
    setVersionBusy(true)
    try {
      await save(false)
      await api.restoreVersion({ bookId, ref })
      await refreshTree()
      await reloadChapter()
      await loadVersions()
    } catch (cause) {
      onError(messageOf(cause))
    } finally {
      setVersionBusy(false)
    }
  }

  const reloadChapter = async (): Promise<void> => {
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
  }

  const overwriteChapter = async (): Promise<void> => {
    await save(true)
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

  return (
    <div style={page}>
      <aside style={treePane}>
        <button style={linkButton} onClick={onBack}>
          ← {t('backToShelf')}
        </button>
        {tree ? (
          <>
            {tree.volumes.map((volume) => (
              <section key={volume.id || 'ungrouped'}>
                <h3 style={volumeTitle}>{volumeLabel(volume)}</h3>
                <ul style={chapterList}>
                  {volume.chapters.map((chapter) => (
                    <li key={chapter.id}>
                      <button
                        style={chapterRow(chapter.id === chapterId)}
                        onClick={() => void switchChapter(chapter.id)}
                        title={chapter.title}
                      >
                        <span style={chapterName}>{chapter.title}</span>
                        {chapter.status === 'done' ? <span style={doneDot} /> : null}
                        <span style={chapterWords}>{chapter.words}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
            <button style={button} onClick={() => void addChapter()}>
              + {t('newChapter')}
            </button>
          </>
        ) : (
          <p style={meta}>{t('loading')}</p>
        )}
      </aside>

      <div style={mainPane}>
        <div style={toolbar}>
          <h2 style={bookTitle} title={tree?.book.title}>
            {tree?.book.title ?? t('loading')}
          </h2>
          <span style={meta}>
            <span>{statusText[saveState]}</span>
            <span>
              {words} {t('wordsUnit')}
            </span>
            {current ? (
              <span>
                {current.status === 'done' ? t('chapterDone') : t('chapterDraft')}
              </span>
            ) : null}
          </span>
          <span style={spacer} />
          {current ? (
            <>
              <button style={button} onClick={() => setPreview((value) => !value)}>
                {preview ? t('editorLabel') : t('previewLabel')}
              </button>
              <button style={button} onClick={() => void toggleStatus()}>
                {current.status === 'done' ? t('markDraft') : t('markDone')}
              </button>
              <button style={button} onClick={() => void renameChapter()}>
                {t('renameChapter')}
              </button>
              {confirmDelete ? (
                <button style={button} onClick={() => void deleteChapter()}>
                  {t('deleteChapterConfirm')}
                </button>
              ) : (
                <button style={button} onClick={() => setConfirmDelete(true)}>
                  {t('deleteChapter')}
                </button>
              )}
            </>
          ) : null}
          {current ? (
            <>
              <button
                style={button}
                disabled={aiBusy !== null}
                onClick={() => void requestWriting('continue')}
              >
                {aiBusy === 'continue' ? t('aiSending') : t('aiContinue')}
              </button>
              <button
                style={button}
                disabled={aiBusy !== null}
                onClick={() => void requestWriting('review')}
              >
                {aiBusy === 'review' ? t('aiSending') : t('aiReview')}
              </button>
              <button
                style={button}
                disabled={aiBusy !== null || selection.trim().length === 0}
                title={selection.trim().length === 0 ? t('aiRewriteHint') : undefined}
                onClick={() => void requestWriting('rewrite')}
              >
                {aiBusy === 'rewrite' ? t('aiSending') : t('aiRewrite')}
              </button>
            </>
          ) : null}
          <button style={button} onClick={toggleVersions}>
            {showVersions ? t('cancel') : t('versions')}
          </button>
          <button
            style={sessionBusy ? button : primary}
            disabled={sessionBusy}
            onClick={() => void openSession()}
          >
            {sessionBusy ? t('sessionOpening') : t('openSession')}
          </button>
        </div>

        {showVersions ? (
          <div style={versionPanel}>
            <div style={versionRow}>
              <span style={versionSubject}>{t('versionHint')}</span>
              <button style={button} disabled={versionBusy} onClick={() => void snapshotNow()}>
                {versionBusy ? t('restoring') : t('snapshotNow')}
              </button>
            </div>
            {versions === null ? (
              <div style={versionRow}>{t('loading')}</div>
            ) : versions.length === 0 ? (
              <div style={versionRow}>{t('versionEmpty')}</div>
            ) : (
              versions.map((version) => (
                <div key={version.ref} style={versionRow}>
                  <span style={versionTime}>
                    {new Date(version.time).toLocaleString(locale === 'en' ? 'en-US' : 'zh-CN')}
                  </span>
                  <span style={versionSubject} title={version.subject}>
                    {version.subject}
                  </span>
                  <code style={versionRef}>{version.short}</code>
                  <button
                    style={button}
                    disabled={versionBusy}
                    onClick={() => void restoreVersion(version.ref)}
                  >
                    {t('restore')}
                  </button>
                </div>
              ))
            )}
          </div>
        ) : null}

        {saveState === 'conflict' ? (
          <div style={banner('warn')}>
            <span>{t('conflictTitle')}</span>
            <button style={button} onClick={() => void reloadChapter()}>
              {t('conflictReload')}
            </button>
            <button style={button} onClick={() => void overwriteChapter()}>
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
            <style>{PREVIEW_CSS}</style>
            <div
              className="motai-preview"
              dangerouslySetInnerHTML={{ __html: md.render(content) }}
            />
          </div>
        ) : (
          <div style={editorWrap}>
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
              <div style={{ ...previewWrap, color: 'var(--dsw-alias-label-tertiary)' }}>
                {t('emptyShelf')}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
