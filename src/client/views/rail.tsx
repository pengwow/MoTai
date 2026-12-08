/**
 * The right rail: 资料 / 大纲 / 进度 / 角色 / 版本 (layout proposal v1).
 *
 * Everything that used to be a toolbar button lives here, so the chapter bar can
 * stay about the chapter and the top bar about the whole book. The rail does its
 * own fetching: each tab loads when opened, not on mount, because a book with a
 * large lore tree should not slow down opening a chapter.
 */
import * as React from 'react'
import type {
  BeatsContent,
  BeatsOverview,
  LoreContent,
  LoreEntry,
  LoreLevel,
  SnapshotEntry,
} from '../../core/types'
import { api, messageOf } from '../api'
import type { ClientContext, Translate } from '../ctx'
import { LoreImportDialog } from './lore-import'
import {
  button,
  column,
  hint,
  input,
  linkButton,
  primary,
  row,
  textarea,
} from '../styles'

export type RailTab =
  | 'lore'
  | 'outline'
  | 'beats'
  | 'progress'
  | 'characterStates'
  | 'versions'

export const RAIL_TABS: ReadonlyArray<{ id: RailTab; icon: string }> = [
  { id: 'lore', icon: '资' },
  { id: 'outline', icon: '纲' },
  { id: 'beats', icon: '细' },
  { id: 'progress', icon: '进' },
  { id: 'characterStates', icon: '角' },
  { id: 'versions', icon: '版' },
]

const panel: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  minHeight: 0,
  height: '100%',
}
const tabs: React.CSSProperties = {
  display: 'flex',
  gap: 2,
  padding: '8px 8px 0',
  borderBottom: '1px solid var(--mt-line)',
  flex: '0 0 auto',
  // Six two-character tabs in a 300px rail: scroll rather than wrap each label.
  overflowX: 'auto',
  scrollbarWidth: 'none',
}
const tabStyle = (active: boolean): React.CSSProperties => ({
  padding: '6px 8px',
  fontSize: 11.5,
  whiteSpace: 'nowrap',
  flex: '0 0 auto',
  borderRadius: '7px 7px 0 0',
  border: '1px solid transparent',
  borderBottom: 'none',
  cursor: 'pointer',
  background: active ? 'var(--mt-surface-2)' : 'transparent',
  color: active ? 'var(--mt-text)' : 'var(--mt-text-3)',
  borderColor: active ? 'var(--mt-line)' : 'transparent',
})
const body: React.CSSProperties = {
  flex: '1 1 auto',
  minHeight: 0,
  overflowY: 'auto',
  padding: 10,
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
}
const fieldInput: React.CSSProperties = { ...input, flex: '1 1 auto', minWidth: 0 }
const groupLabel: React.CSSProperties = {
  fontSize: 11,
  color: 'var(--mt-text-3)',
  marginTop: 4,
}
const entry = (active: boolean): React.CSSProperties => ({
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  padding: '6px 8px',
  borderRadius: 7,
  border: '1px solid var(--mt-line)',
  background: active ? 'var(--mt-surface-3)' : 'var(--mt-bg)',
  color: 'var(--mt-text)',
  fontSize: 12.5,
  cursor: 'pointer',
})
const badge: React.CSSProperties = {
  marginLeft: 'auto',
  fontSize: 10,
  color: 'var(--mt-text-3)',
  border: '1px solid var(--mt-line)',
  borderRadius: 999,
  padding: '0 6px',
}

const LEVELS: readonly LoreLevel[] = ['name', 'brief', 'full']

export interface RailProps {
  ctx: ClientContext
  t: Translate
  locale: 'zh' | 'en'
  bookId: string
  /** Chapter the editor is on, so the outline tab can show its beats. */
  chapterId: string | null
  tab: RailTab
  onTab: (tab: RailTab) => void
  onError: (message: string) => void
  /** Called after a change that the editor should observe (version restore, doc save). */
  onChanged: () => void
  /** Collapse the rail back to its bookmark strip. */
  onClose: () => void
  /** Jump the editor to a chapter (beats overview rows). */
  onOpenChapter: (chapterId: string) => void
}

export function MotaiRail({
  t,
  locale,
  bookId,
  chapterId,
  tab,
  onTab,
  onError,
  onChanged,
  onClose,
  onOpenChapter,
}: RailProps) {
  return (
    <div style={panel}>
      <div style={tabs}>
        {RAIL_TABS.map((item) => (
          <button key={item.id} style={tabStyle(tab === item.id)} onClick={() => onTab(item.id)}>
            {t(`rail_${item.id}`)}
          </button>
        ))}
        <button
          style={{ ...tabStyle(false), marginLeft: 'auto' }}
          title={t('railClose')}
          onClick={onClose}
        >
          ›
        </button>
      </div>
      <div style={body}>
        {tab === 'lore' ? (
          <LoreTab bookId={bookId} t={t} onError={onError} onChanged={onChanged} />
        ) : tab === 'beats' ? (
          <BeatsOverviewTab
            bookId={bookId}
            t={t}
            onOpenChapter={onOpenChapter}
            onError={onError}
          />
        ) : tab === 'versions' ? (
          <VersionsTab
            bookId={bookId}
            t={t}
            locale={locale}
            onError={onError}
            onChanged={onChanged}
          />
        ) : (
          <DocTab
            bookId={bookId}
            doc={tab}
            chapterId={chapterId}
            t={t}
            onError={onError}
            onChanged={onChanged}
          />
        )}
      </div>
    </div>
  )
}

/** A tab that failed to load shows the reason and a retry instead of a blank pane. */
function LoadError({
  t,
  message,
  onRetry,
}: {
  t: Translate
  message: string
  onRetry: () => void
}) {
  return (
    <div style={{ ...column, ...hint }}>
      <span>{t('loadFailed')}</span>
      <span style={{ wordBreak: 'break-word' }}>{message}</span>
      <button style={linkButton} onClick={onRetry}>
        {t('retry')}
      </button>
    </div>
  )
}

/* ---------------------------------- lore ---------------------------------- */

function LoreTab({
  bookId,
  t,
  onError,
  onChanged,
}: {
  bookId: string
  t: Translate
  onError: (message: string) => void
  onChanged: () => void
}) {
  const [entries, setEntries] = React.useState<LoreEntry[] | null>(null)
  const [query, setQuery] = React.useState('')
  const [open, setOpen] = React.useState<LoreContent | null>(null)
  const [group, setGroup] = React.useState(t('loreGroupDefault'))
  const [title, setTitle] = React.useState('')
  const [level, setLevel] = React.useState<LoreLevel>('brief')
  const [aliases, setAliases] = React.useState('')
  const [draft, setDraft] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [loadError, setLoadError] = React.useState<string | null>(null)
  const [importing, setImporting] = React.useState(false)

  const load = React.useCallback(async () => {
    try {
      setEntries(await api.listLore(bookId))
      setLoadError(null)
    } catch (cause) {
      setLoadError(messageOf(cause))
      onError(messageOf(cause))
    }
  }, [bookId, onError])

  React.useEffect(() => {
    void load()
  }, [load])

  const startCreate = (): void => {
    setOpen(null)
    setGroup(t('loreGroupDefault'))
    setTitle('')
    setLevel('brief')
    setAliases('')
    setDraft('')
  }

  const edit = async (item: LoreEntry): Promise<void> => {
    try {
      const full = await api.readLore(bookId, item.path)
      setOpen(full)
      setGroup(full.group.length > 0 ? full.group : t('loreGroupDefault'))
      setTitle(full.title)
      setLevel(full.level)
      setAliases(full.aliases.join('，'))
      setDraft(full.content)
    } catch (cause) {
      onError(messageOf(cause))
    }
  }

  const save = async (): Promise<void> => {
    if (title.trim().length === 0) return
    setBusy(true)
    try {
      await api.saveLore({
        bookId,
        ...(open ? { path: open.path } : {}),
        group: group.trim(),
        title: title.trim(),
        level,
        aliases: aliases.split(/[,，]/).map((part) => part.trim()).filter(Boolean),
        content: draft,
      })
      await load()
      onChanged()
      setOpen(null)
      setTitle('')
      setDraft('')
    } catch (cause) {
      onError(messageOf(cause))
    } finally {
      setBusy(false)
    }
  }

  const remove = async (): Promise<void> => {
    if (!open) return
    setBusy(true)
    try {
      await api.deleteLore({ bookId, path: open.path })
      await load()
      onChanged()
      setOpen(null)
    } catch (cause) {
      onError(messageOf(cause))
    } finally {
      setBusy(false)
    }
  }

  const visible = (entries ?? []).filter((item) => {
    const needle = query.trim().toLowerCase()
    if (needle.length === 0) return true
    return [item.title, item.name, ...item.aliases, item.summary]
      .join(' ')
      .toLowerCase()
      .includes(needle)
  })
  const groups = new Map<string, LoreEntry[]>()
  for (const item of visible) {
    const key = item.group.length > 0 ? item.group : t('ungrouped')
    groups.set(key, [...(groups.get(key) ?? []), item])
  }

  return (
    <>
      <div style={{ ...row, flexWrap: 'nowrap' }}>
        <input
          style={{ ...input, flex: '1 1 auto', minWidth: 0 }}
          value={query}
          placeholder={t('loreSearch')}
          onChange={(event) => setQuery(event.target.value)}
        />
        <button style={button} title={t('loreNew')} onClick={startCreate}>
          ＋
        </button>
        <button style={button} title={t('loreImport')} onClick={() => setImporting(true)}>
          ↥
        </button>
      </div>

      {title.length > 0 || open ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <input style={fieldInput} value={title} onChange={(event) => setTitle(event.target.value)} />
          <div style={row}>
            <input
              style={{ ...fieldInput, flex: '0 0 88px' }}
              value={group}
              list="motai-lore-groups"
              placeholder={t('loreGroup')}
              onChange={(event) => setGroup(event.target.value)}
            />
            <datalist id="motai-lore-groups">
              {[...new Set((entries ?? []).map((item) => item.group).filter(Boolean))].map(
                (name) => (
                  <option key={name} value={name} />
                ),
              )}
            </datalist>
            <select
              value={level}
              onChange={(event) => setLevel(event.target.value as LoreLevel)}
              style={{ ...fieldInput, flex: '0 0 88px' }}
            >
              {LEVELS.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
            <input
              style={input}
              value={aliases}
              placeholder={t('loreAliases')}
              onChange={(event) => setAliases(event.target.value)}
            />
          </div>
          <textarea
            style={textarea}
            value={draft}
            placeholder={t('loreBody')}
            onChange={(event) => setDraft(event.target.value)}
          />
          <div style={row}>
            <button style={primary} disabled={busy} onClick={() => void save()}>
              {t('save')}
            </button>
            {open ? (
              <button style={button} disabled={busy} onClick={() => void remove()}>
                {t('deleteEntry')}
              </button>
            ) : null}
            <button style={button} onClick={startCreate}>
              {t('cancel')}
            </button>
            <span style={{ ...hint, marginLeft: 'auto' }}>
              {open ? open.path : t('loreCreateHint')}
            </span>
          </div>
        </div>
      ) : (
        <>
          {loadError ? (
            <LoadError t={t} message={loadError} onRetry={() => void load()} />
          ) : entries === null ? (
            <div style={hint}>{t('loading')}</div>
          ) : visible.length === 0 ? (
            <div style={hint}>{t('loreEmpty')}</div>
          ) : (
            [...groups].map(([group, items]) => (
              <div key={group}>
                <div style={groupLabel}>{group}</div>
                {items.map((item) => (
                  <div
                    key={item.path}
                    style={entry(false)}
                    onClick={() => void edit(item)}
                    title={item.summary}
                  >
                    <span>{item.title}</span>
                    <span style={badge}>{item.level}</span>
                  </div>
                ))}
              </div>
            ))
          )}
          <div style={hint}>{t('loreHint')}</div>
        </>
      )}

      {importing ? (
        <LoreImportDialog
          bookId={bookId}
          t={t}
          defaultGroup={t('loreGroupDefault')}
          onClose={() => setImporting(false)}
          onError={onError}
          onImported={() => {
            void load()
            onChanged()
          }}
        />
      ) : null}
    </>
  )
}

/* ---------------------------------- docs ---------------------------------- */

function DocTab({
  bookId,
  doc,
  chapterId,
  t,
  onError,
  onChanged,
}: {
  bookId: string
  doc: 'outline' | 'progress' | 'characterStates'
  chapterId: string | null
  t: Translate
  onError: (message: string) => void
  onChanged: () => void
}) {
  const [content, setContent] = React.useState<string | null>(null)
  const [draft, setDraft] = React.useState('')
  const [addition, setAddition] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [loadError, setLoadError] = React.useState<string | null>(null)
  const appendOnly = doc !== 'outline'

  const load = React.useCallback(async () => {
    try {
      const result = await api.readDoc(bookId, doc)
      setContent(result.content)
      setDraft(result.content)
      setLoadError(null)
    } catch (cause) {
      setLoadError(messageOf(cause))
      onError(messageOf(cause))
    }
  }, [bookId, doc, onError])

  React.useEffect(() => {
    void load()
  }, [load])

  const save = async (): Promise<void> => {
    setBusy(true)
    try {
      await api.appendDoc({ bookId, doc, text: addition })
      setAddition('')
      await load()
      onChanged()
    } catch (cause) {
      onError(messageOf(cause))
    } finally {
      setBusy(false)
    }
  }

  const saveFull = async (): Promise<void> => {
    setBusy(true)
    try {
      await api.writeDoc({ bookId, doc, content: draft })
      await load()
      onChanged()
    } catch (cause) {
      onError(messageOf(cause))
    } finally {
      setBusy(false)
    }
  }

  if (loadError) return <LoadError t={t} message={loadError} onRetry={() => void load()} />
  if (content === null) return <div style={hint}>{t('loading')}</div>

  return (
    <>
      {appendOnly ? (
        <>
          <div style={{ ...hint, whiteSpace: 'pre-wrap', maxHeight: 220, overflowY: 'auto' }}>
            {content.trim().length > 0 ? content : t('docEmpty')}
          </div>
          <textarea
            style={{ ...textarea, minHeight: 80 }}
            value={addition}
            placeholder={t('docAppendPlaceholder')}
            onChange={(event) => setAddition(event.target.value)}
          />
          <div style={row}>
            <button
              style={primary}
              disabled={busy || addition.trim().length === 0}
              onClick={() => void save()}
            >
              {t('docAppend')}
            </button>
            <span style={hint}>{t('docAppendHint')}</span>
          </div>
        </>
      ) : (
        <>
          <textarea
            style={{ ...textarea, minHeight: 320 }}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
          <div style={row}>
            <button style={primary} disabled={busy} onClick={() => void saveFull()}>
              {t('save')}
            </button>
            <span style={hint}>{t('docEditHint')}</span>
          </div>
          <BeatsPane bookId={bookId} chapterId={chapterId} t={t} onError={onError} />
        </>
      )}
    </>
  )
}

/* ----------------------------- beats overview ----------------------------- */

/** Whole-book view: which chapters have a beat sheet, and what it starts with. */
function BeatsOverviewTab({
  bookId,
  t,
  onOpenChapter,
  onError,
}: {
  bookId: string
  t: Translate
  onOpenChapter: (chapterId: string) => void
  onError: (message: string) => void
}) {
  const [data, setData] = React.useState<BeatsOverview | null>(null)
  const [loadError, setLoadError] = React.useState<string | null>(null)
  const [query, setQuery] = React.useState('')

  const load = React.useCallback(async () => {
    try {
      setData(await api.beatsOverview(bookId))
      setLoadError(null)
    } catch (cause) {
      setLoadError(messageOf(cause))
      onError(messageOf(cause))
    }
  }, [bookId, onError])

  React.useEffect(() => {
    void load()
  }, [load])

  if (loadError) return <LoadError t={t} message={loadError} onRetry={() => void load()} />
  if (data === null) return <div style={hint}>{t('loading')}</div>
  if (data.chapters === 0) return <div style={hint}>{t('beatsOverviewEmpty')}</div>

  const needle = query.trim().toLowerCase()
  const rows = needle.length
    ? data.rows.filter(
        (row) =>
          row.title.toLowerCase().includes(needle) || row.excerpt.toLowerCase().includes(needle),
      )
    : data.rows

  return (
    <>
      <div style={row}>
        <input
          style={fieldInput}
          value={query}
          placeholder={t('loreSearch')}
          onChange={(event) => setQuery(event.target.value)}
        />
        <button style={button} onClick={() => void load()}>
          ↻
        </button>
      </div>
      <div style={{ ...hint, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <span style={{ fontWeight: 600, color: 'var(--mt-text)' }}>
          {t('beatsOverviewTitle')}
        </span>
        <span>
          {t('beatsOverviewCount')} {data.planned} / {data.chapters}
        </span>
      </div>
      <div style={{ ...column, gap: 2, marginTop: 2 }}>
        {rows.map((row) => (
          <button
            key={row.chapterId}
            style={{
              ...entry(false),
              display: 'flex',
              alignItems: 'baseline',
              gap: 8,
              textAlign: 'left',
            }}
            title={t('beatsOverviewJump')}
            onClick={() => onOpenChapter(row.chapterId)}
          >
            <span
              style={{
                flex: '1 1 auto',
                minWidth: 0,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {row.title}
            </span>
            <span style={row.beatsWords > 0 ? badge : { ...badge, opacity: 0.5 }}>
              {row.beatsWords > 0 ? row.beatsWords : '—'}
            </span>
          </button>
        ))}
        {rows.length === 0 ? <div style={hint}>{t('beatsOverviewMissing')}</div> : null}
      </div>
      <span style={hint}>{t('beatsHint')}</span>
    </>
  )
}

/* --------------------------------- beats ---------------------------------- */

/**
 * 本章细纲: the beat sheet the writing agent reads before it continues a chapter.
 * It lives on disk at `setting/beats/<volume>/<chapter>.md`, so it follows the
 * chapter when it is renamed or moved (the service moves the mirror).
 */
function BeatsPane({
  bookId,
  chapterId,
  t,
  onError,
}: {
  bookId: string
  chapterId: string | null
  t: Translate
  onError: (message: string) => void
}) {
  const [beats, setBeats] = React.useState<BeatsContent | null>(null)
  const [draft, setDraft] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [dirty, setDirty] = React.useState(false)
  const [loadError, setLoadError] = React.useState<string | null>(null)

  const load = React.useCallback(async () => {
    if (!chapterId) {
      setBeats(null)
      setDraft('')
      return
    }
    try {
      const result = await api.readBeats(bookId, chapterId)
      setBeats(result)
      setDraft(result.content)
      setDirty(false)
      setLoadError(null)
    } catch (cause) {
      setLoadError(messageOf(cause))
      onError(messageOf(cause))
    }
  }, [bookId, chapterId, onError])

  React.useEffect(() => {
    void load()
  }, [load])

  if (!chapterId) return <div style={hint}>{t('beatsNoChapter')}</div>
  if (loadError) return <LoadError t={t} message={loadError} onRetry={() => void load()} />

  const save = async (): Promise<void> => {
    setBusy(true)
    try {
      const result = await api.saveBeats({ bookId, chapterId, content: draft })
      setBeats(result)
      setDirty(false)
    } catch (cause) {
      onError(messageOf(cause))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div style={{ ...column, borderTop: '1px solid var(--mt-line)', paddingTop: 10 }}>
      <div style={row}>
        <span style={{ fontSize: 12.5, fontWeight: 600 }}>{t('beatsTitle')}</span>
        <span style={hint}>{beats?.exists ? beats.path : t('beatsEmpty')}</span>
        <span style={{ flex: '1 1 auto' }} />
        <button
          style={primary}
          disabled={busy || !dirty}
          onClick={() => void save()}
        >
          {busy ? t('loading') : t('save')}
        </button>
      </div>
      <textarea
        style={{ ...textarea, minHeight: 160 }}
        value={draft}
        placeholder={t('beatsPlaceholder')}
        onChange={(event) => {
          setDraft(event.target.value)
          setDirty(true)
        }}
      />
      <span style={hint}>{t('beatsHint')}</span>
    </div>
  )
}

/* -------------------------------- versions -------------------------------- */

function VersionsTab({
  bookId,
  t,
  locale,
  onError,
  onChanged,
}: {
  bookId: string
  t: Translate
  locale: 'zh' | 'en'
  onError: (message: string) => void
  onChanged: () => void
}) {
  const [versions, setVersions] = React.useState<SnapshotEntry[] | null>(null)
  const [busy, setBusy] = React.useState(false)
  const [loadError, setLoadError] = React.useState<string | null>(null)

  const load = React.useCallback(async () => {
    try {
      const result = await api.listVersions(bookId)
      setVersions(result.versions)
      setLoadError(null)
    } catch (cause) {
      setLoadError(messageOf(cause))
      onError(messageOf(cause))
    }
  }, [bookId, onError])

  React.useEffect(() => {
    void load()
  }, [load])

  const snapshot = async (): Promise<void> => {
    setBusy(true)
    try {
      await api.createVersion({ bookId, reason: t('snapshotReason') })
      await load()
    } catch (cause) {
      onError(messageOf(cause))
    } finally {
      setBusy(false)
    }
  }

  const restore = async (ref: string): Promise<void> => {
    setBusy(true)
    try {
      await api.restoreVersion({ bookId, ref })
      await load()
      onChanged()
    } catch (cause) {
      onError(messageOf(cause))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      {/* Button and its explanation stack: side by side they squeezed the label
          out of the button and turned the hint into a ragged column. */}
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 8 }}>
        <button style={button} disabled={busy} onClick={() => void snapshot()}>
          {t('snapshotNow')}
        </button>
        <span style={hint}>{t('versionHint')}</span>
      </div>
      {loadError ? (
        <LoadError t={t} message={loadError} onRetry={() => void load()} />
      ) : versions === null ? (
        <div style={hint}>{t('loading')}</div>
      ) : versions.length === 0 ? (
        <div style={hint}>{t('versionEmpty')}</div>
      ) : (
        versions.map((version) => (
          <div key={version.ref} style={{ ...entry(false), cursor: 'default' }}>
            <span style={{ fontSize: 11, color: 'var(--mt-text-3)' }}>
              {new Date(version.time).toLocaleString(locale === 'en' ? 'en-US' : 'zh-CN')}
            </span>
            <span
              style={{
                flex: '1 1 auto',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
              title={version.subject}
            >
              {version.subject}
            </span>
            <button style={button} disabled={busy} onClick={() => void restore(version.ref)}>
              {t('restore')}
            </button>
          </div>
        ))
      )}
    </>
  )
}
