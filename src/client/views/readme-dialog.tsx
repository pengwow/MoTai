/**
 * 工程导航（`README.md`）弹层。
 *
 * 分层书的第一页不属于任何一层：它写的是"这套目录怎么分工、先读哪些、每章要更新
 * 哪些"。右栏的页签是"某一层的文件列表"，把导航页塞进去会让它混进某一层，
 * 所以它跟着书名行 `⋯ →「工程导航…」` 走。
 *
 * 与文档页同样的规矩：默认读到渲染好的 Markdown，「编辑」才给原文，`⌘S` 保存、
 * `Esc` 退出编辑。改动写进书目录里的同一个 `README.md`，没有第二份状态。
 */
import * as React from 'react'
import { api, messageOf } from '../api'
import type { Translate } from '../ctx'
import { useFocusTrap } from '../focus'
import {
  button,
  dialogCard,
  dialogOverlay,
  dialogTitle,
  hint,
  linkButton,
  primary,
  row,
  spacer,
} from '../styles'
import { DocEditor, DocReader, DocStyles } from './doc-view'

export interface ReadmeDialogProps {
  bookId: string
  t: Translate
  onClose: () => void
  onError: (message: string) => void
}

const card: React.CSSProperties = {
  ...dialogCard,
  width: 'min(720px, 100%)',
  // The document scrolls inside the card; the card itself must not.
  overflow: 'hidden',
  minHeight: 0,
}
const body: React.CSSProperties = { display: 'flex', flexDirection: 'column', minHeight: 0, gap: 10 }

export function ReadmeDialog({ bookId, t, onClose, onError }: ReadmeDialogProps) {
  const [content, setContent] = React.useState<string | null>(null)
  const [draft, setDraft] = React.useState('')
  const [editing, setEditing] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [loadError, setLoadError] = React.useState<string | null>(null)
  const trapped = useFocusTrap<HTMLDivElement>(true, onClose)

  React.useEffect(() => {
    let live = true
    void api
      .readReadme(bookId)
      .then((result) => {
        if (!live) return
        setContent(result.content)
        setDraft(result.content)
      })
      .catch((cause: unknown) => {
        if (!live) return
        const message = messageOf(cause)
        setLoadError(message)
        onError(message)
      })
    return () => {
      live = false
    }
  }, [bookId, onError])

  const dirty = content !== null && draft !== content

  const save = async (): Promise<void> => {
    setBusy(true)
    try {
      const written = await api.saveReadme({ bookId, content: draft })
      setContent(written.content)
      setDraft(written.content)
      setEditing(false)
    } catch (cause) {
      onError(messageOf(cause))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      style={dialogOverlay}
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) onClose()
      }}
    >
      <div
        ref={trapped}
        style={card}
        role="dialog"
        aria-modal="true"
        aria-label={t('bookReadme')}
      >
        <DocStyles />
        <div style={{ ...row, alignItems: 'center' }}>
          <h2 style={dialogTitle}>{t('bookReadme')}</h2>
          <span style={spacer} />
          {dirty ? <span style={hint}>{t('docUnsaved')}</span> : null}
          {content === null ? null : editing ? (
            <>
              <button style={linkButton} disabled={busy} onClick={() => setEditing(false)}>
                {t('docPreview')}
              </button>
              <button
                style={busy || !dirty ? { ...primary, opacity: 0.45 } : primary}
                disabled={busy || !dirty}
                onClick={() => void save()}
              >
                {t('save')}
              </button>
            </>
          ) : (
            <button style={button} disabled={busy} onClick={() => setEditing(true)}>
              {t('docEdit')}
            </button>
          )}
        </div>
        <span style={hint}>{t('bookReadmeHint')}</span>
        {loadError !== null ? (
          <span style={{ ...hint, color: 'var(--mt-error)' }}>{loadError}</span>
        ) : content === null ? (
          <span style={hint}>{t('loading')}</span>
        ) : (
          <div style={body}>
            {editing ? (
              <DocEditor
                value={draft}
                onChange={setDraft}
                onSave={() => void save()}
                onEscape={() => setEditing(false)}
              />
            ) : (
              <DocReader
                content={draft}
                autoLabel={t('docAutoLabel')}
                emptyText={t('docBlank')}
                t={t}
              />
            )}
          </div>
        )}
      </div>
    </div>
  )
}
