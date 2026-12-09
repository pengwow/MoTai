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
  AnalysisCoverage,
  BeatsContent,
  BeatsOverview,
  BookDocRef,
  LayerView,
  LoreContent,
  LoreEntry,
  LoreLevel,
  SnapshotEntry,
} from '../../core/types'
import { api, messageOf } from '../api'
import type { ClientContext, Translate } from '../ctx'
import { AnalysisDialog, AnalysisPane, useAnalysisRun } from './analysis'
import { isAnalysisLayer } from '../../core/analysis'
import type { AnalysisLayer } from '../../core/types'
import { DocEditor, DocReader, DocStyles } from './doc-view'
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

/**
 * A rail tab id: a fixed pane (`lore`, `outline`, …) or the id of one of the book's
 * document layers — which may be a layer the author created, so this stays `string`.
 */
export type RailTab = string

/** The document layers every v2 book has, whether or not the Host reports a table yet. */
const BUILTIN_DOC_LAYERS = ['world', 'cast', 'plot', 'state']

/** v1 books: the tabs before the layered layout existed. */
export const RAIL_TABS: ReadonlyArray<{ id: RailTab; icon: string }> = [
  { id: 'lore', icon: '资' },
  { id: 'outline', icon: '纲' },
  { id: 'beats', icon: '细' },
  { id: 'progress', icon: '进' },
  { id: 'characterStates', icon: '角' },
  { id: 'versions', icon: '版' },
]

/** v2 books: config sheets, people, plot, beats, live state, versions. */
export const RAIL_TABS_V2: ReadonlyArray<{ id: RailTab; icon: string }> = [
  { id: 'world', icon: '设' },
  { id: 'cast', icon: '人' },
  { id: 'plot', icon: '节' },
  { id: 'beats', icon: '细' },
  { id: 'state', icon: '态' },
  { id: 'versions', icon: '版' },
]

/**
 * The tabs a book shows: the fixed panes plus one per document layer.
 *
 * A v2 book's layer tabs come from the Host (`/book/layers`), so a layer the author
 * created is a tab here without any Client change. Custom layers sit after the four
 * built-ins and before 版本, the pane that is about the whole book.
 *
 * `world` also holds the style sheet (`world/style.md`): a style discipline is part of
 * the reference layer, not a layer of its own — one page does not need a tab.
 */
export function railTabsFor(
  layout: 1 | 2,
  layers: readonly LayerView[] = [],
): ReadonlyArray<{ id: RailTab; icon: string }> {
  if (layout !== 2) return RAIL_TABS
  const custom = layers.filter((layer) => !layer.builtin)
  if (custom.length === 0) return RAIL_TABS_V2
  const versions = RAIL_TABS_V2[RAIL_TABS_V2.length - 1]!
  return [
    ...RAIL_TABS_V2.slice(0, -1),
    ...custom.map((layer) => ({ id: layer.id, icon: [...(layer.title ?? layer.id)][0] ?? '·' })),
    versions,
  ]
}

const panel: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  minHeight: 0,
  height: '100%',
}
/**
 * The tab strip is a scroller with the collapse button pinned outside it.
 *
 * Seven two-character tabs at the old padding needed ~330px against a 300px rail,
 * and the button used to ride along inside the same scroller — so at a narrow width
 * it scrolled out of reach and the last tab was clipped with no visible scrollbar.
 * The scroll area still scrolls; the button never moves.
 */
const tabsBar: React.CSSProperties = {
  display: 'flex',
  alignItems: 'flex-end',
  padding: '6px 4px 0 8px',
  borderBottom: '1px solid var(--mt-line)',
  flex: '0 0 auto',
}
const tabScroll: React.CSSProperties = {
  display: 'flex',
  gap: 2,
  flex: '1 1 auto',
  minWidth: 0,
  overflowX: 'auto',
  scrollbarWidth: 'none',
}
const tabStyle = (active: boolean): React.CSSProperties => ({
  // 4px sides keeps six two-character tabs inside the 260px minimum rail (≈210 of
  // 233), and leaves the labels untouched.
  padding: '6px 4px',
  fontSize: 11.5,
  whiteSpace: 'nowrap',
  flex: '0 0 auto',
  // A custom layer names itself, and its title may be longer than a two-character
  // built-in label: the strip stays one line and the name is clipped, not wrapped.
  maxWidth: 96,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  borderRadius: '7px 7px 0 0',
  border: '1px solid transparent',
  borderBottom: 'none',
  cursor: 'pointer',
  background: active ? 'var(--mt-surface-2)' : 'transparent',
  color: active ? 'var(--mt-text)' : 'var(--mt-text-3)',
  borderColor: active ? 'var(--mt-line)' : 'transparent',
})
const railCollapse: React.CSSProperties = {
  flex: '0 0 auto',
  width: 22,
  height: 22,
  margin: '0 0 2px 4px',
  padding: 0,
  border: 'none',
  borderRadius: 6,
  background: 'transparent',
  color: 'var(--mt-text-3)',
  fontSize: 13,
  lineHeight: '20px',
  cursor: 'pointer',
}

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
  /** 1 = a `setting/` book, 2 = a layered book; picks the tab set. */
  layout: 1 | 2
  /** The book's document layers (v2 only): built-in four, then the author's. */
  layers: readonly LayerView[]
  /** v2 only: ask the writing session to bring the five state files up to date. */
  onRefreshState?: () => void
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
  layout,
  layers,
  onRefreshState,
}: RailProps) {
  const tabs = railTabsFor(layout, layers)
  /** A custom layer is labelled by its declaration; a built-in one by the UI language. */
  const labelOf = (id: string): string => {
    const custom = layers.find((layer) => !layer.builtin && layer.id === id)
    return custom ? (custom.title ?? custom.id) : t(`rail_${id}`)
  }
  const docLayerOf = (id: string): string | undefined =>
    layers.length > 0
      ? layers.find((layer) => layer.id === id)?.id
      : // An older Host may not serve `/book/layers` yet: the four built-ins still have
        // to open their document pane, so they are the fallback set.
        BUILTIN_DOC_LAYERS.includes(id)
        ? id
        : undefined
  const scrollRef = React.useRef<HTMLDivElement | null>(null)
  // Bring the active tab into view: the strip scrolls if a future tab set outgrows the
  // rail, and a scrollbar here is hidden by design.
  React.useEffect(() => {
    scrollRef.current
      ?.querySelector<HTMLElement>('[data-active="1"]')
      ?.scrollIntoView({ inline: 'nearest', block: 'nearest' })
  }, [tab])
  return (
    <div className="motai-rail" style={panel}>
      <div style={tabsBar}>
        <div
          ref={scrollRef}
          className="motai-rail-tabs"
          style={tabScroll}
        >
          {tabs.map((item) => (
            <button
              key={item.id}
              data-active={tab === item.id ? '1' : '0'}
              style={tabStyle(tab === item.id)}
              title={labelOf(item.id)}
              onClick={() => onTab(item.id)}
            >
              {labelOf(item.id)}
            </button>
          ))}
        </div>
        <button
          className="motai-rail-collapse"
          style={railCollapse}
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
        ) : docLayerOf(tab) !== undefined ? (
          <DocsTab
            // Remount per layer: the pane keeps its own selection and textarea, and
            // reusing the instance would flash the previous layer's documents.
            key={tab}
            bookId={bookId}
            layer={tab}
            layerTitle={labelOf(tab)}
            canAnalyze={isAnalysisLayer(tab)}
            t={t}
            onError={onError}
            onChanged={onChanged}
            {...(tab === 'state' && onRefreshState ? { onRefreshState } : {})}
          />
        ) : (
          <DocTab
            bookId={bookId}
            doc={tab as 'outline' | 'progress' | 'characterStates'}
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

/** Cast tiers, strongest first; cards without a tier come last. */
const TIERS = ['S', 'A', 'B', 'C'] as const

/**
 * One v2 layer: a list of its documents, and — once you pick one — an editor that
 * takes the whole pane.
 *
 * Each tab is a directory on disk, so the list is a file browser with one job per
 * layer: `world` grows arc sheets, `cast` grows cards, the rest grow notes. Titles
 * come from the first heading, which is why the editor, not a rename dialog, is
 * where a document gets its name.
 */
/**
 * Layer id of a docs-view row.
 *
 * Current Hosts send `id`; a Host that has not been restarted since the custom-layer
 * change sends `layer`. Reading both keeps a refreshed page usable until it is.
 */
function layerIdOf(entry: { id?: string; layer?: string }): string {
  return entry.id ?? entry.layer ?? ''
}

function DocsTab({
  bookId,
  layer,
  layerTitle,
  canAnalyze,
  t,
  onError,
  onChanged,
  onRefreshState,
}: {
  bookId: string
  layer: string
  /** What the tab is called in this language (a custom layer names itself). */
  layerTitle: string
  /** The AI 识别 pass only owns the five built-in layers: no coverage, no button here. */
  canAnalyze: boolean
  t: Translate
  onError: (message: string) => void
  onChanged: () => void
  onRefreshState?: () => void
}) {
  const [docs, setDocs] = React.useState<BookDocRef[] | null>(null)
  const [openDoc, setOpenDoc] = React.useState<BookDocRef | null>(null)
  const [draft, setDraft] = React.useState('')
  const [saved, setSaved] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [pendingDelete, setPendingDelete] = React.useState<BookDocRef | null>(null)
  // Read first: the source is one click away, but it is not the default view.
  const [editing, setEditing] = React.useState(false)
  const [loadError, setLoadError] = React.useState<string | null>(null)
  const [coverage, setCoverage] = React.useState<AnalysisCoverage | null>(null)
  const [analysisOpen, setAnalysisOpen] = React.useState(false)
  // The hook polls the one run the Host has; for a custom layer its `layer` never
  // matches, so it reports no run and nothing below renders it.
  const analysis = useAnalysisRun(bookId, layer as AnalysisLayer, onError)

  const keyOf = (doc: BookDocRef): string => doc.slot ?? doc.path
  const dirty = draft !== saved

  const loadCoverage = React.useCallback(async (): Promise<void> => {
    if (!canAnalyze) return
    try {
      const view = await api.analysisCoverage(bookId)
      setCoverage(view.layers.find((entry) => entry.layer === layer) ?? null)
    } catch {
      // The header line is optional context: a failed read leaves it out rather
      // than failing the whole tab.
    }
  }, [bookId, layer, canAnalyze])

  React.useEffect(() => {
    void loadCoverage()
  }, [loadCoverage])

  const loadList = React.useCallback(async (): Promise<void> => {
    try {
      const view = await api.listDocs(bookId)
      const found = view.layers.find((entry) => layerIdOf(entry) === layer)?.docs ?? []
      setDocs(found)
      // Keep the open document in sync with the list (its title may have changed).
      setOpenDoc((current) =>
        current === null
          ? null
          : (found.find((doc) => keyOf(doc) === keyOf(current)) ?? null),
      )
      setLoadError(null)
    } catch (cause) {
      setLoadError(messageOf(cause))
      onError(messageOf(cause))
    }
  }, [bookId, layer, onError])

  React.useEffect(() => {
    void loadList()
  }, [loadList])

  const open = React.useCallback(
    async (doc: BookDocRef): Promise<void> => {
      setBusy(true)
      try {
        const result = await api.readBookDoc({
          bookId,
          ...(doc.slot !== undefined ? { slot: doc.slot } : { path: doc.path }),
        })
        setOpenDoc(doc)
        setDraft(result.content)
        setSaved(result.content)
        setEditing(false)
      } catch (cause) {
        onError(messageOf(cause))
      } finally {
        setBusy(false)
      }
    },
    [bookId, onError],
  )

  const save = React.useCallback(async (): Promise<void> => {
    if (openDoc === null) return
    setBusy(true)
    try {
      await api.saveBookDoc({
        bookId,
        content: draft,
        ...(openDoc.slot !== undefined ? { slot: openDoc.slot } : { path: openDoc.path }),
      })
      setSaved(draft)
      await loadList()
      onChanged()
    } catch (cause) {
      onError(messageOf(cause))
    } finally {
      setBusy(false)
    }
  }, [bookId, draft, onChanged, onError, openDoc, loadList])

  const create = async (): Promise<void> => {
    setBusy(true)
    try {
      const made = await api.createBookDoc({ bookId, layer })
      await loadList()
      setOpenDoc(made.ref)
      setDraft(made.content)
      setSaved(made.content)
      setEditing(true)
      onChanged()
    } catch (cause) {
      onError(messageOf(cause))
    } finally {
      setBusy(false)
    }
  }

  const remove = async (doc: BookDocRef): Promise<void> => {
    setBusy(true)
    try {
      await api.deleteBookDoc({
        bookId,
        ...(doc.slot !== undefined ? { slot: doc.slot } : { path: doc.path }),
      })
      if (openDoc !== null && keyOf(openDoc) === keyOf(doc)) setOpenDoc(null)
      setPendingDelete(null)
      await loadList()
      onChanged()
    } catch (cause) {
      onError(messageOf(cause))
    } finally {
      setBusy(false)
    }
  }

  const restore = async (doc: BookDocRef): Promise<void> => {
    if (doc.slot === undefined) return
    setBusy(true)
    try {
      await api.restoreBookDoc({ bookId, slot: doc.slot })
      await loadList()
      onChanged()
    } catch (cause) {
      onError(messageOf(cause))
    } finally {
      setBusy(false)
    }
  }

  if (analysis.status !== null) {
    return (
      <AnalysisPane
        bookId={bookId}
        layer={layer as AnalysisLayer}
        t={t}
        status={analysis.status}
        onExit={() => analysis.clear()}
        onDone={() => {
          analysis.clear()
          // The run directory is gone now: re-read the Host so the 「识别」 buttons
          // are usable again without a reload.
          void analysis.refresh()
          void loadList()
          void loadCoverage()
          onChanged()
        }}
        onError={onError}
        onRefresh={() => void analysis.refresh()}
      />
    )
  }

  if (loadError) return <LoadError t={t} message={loadError} onRetry={() => void loadList()} />
  if (docs === null) return <div style={hint}>{t('loading')}</div>

  /* ------------------------------ document ------------------------------- */
  if (openDoc !== null) {
    return (
      <>
        <DocStyles />
        <div style={{ ...row, alignItems: 'center' }}>
          <button
            style={linkButton}
            // The heading below already names the document, so the header carries no
            // second title; the name and the path are one hover away.
            title={`${openDoc.title} · ${openDoc.path}`}
            onClick={() => {
              setEditing(false)
              setOpenDoc(null)
            }}
          >
            ‹ {layerTitle}
          </button>
          <span style={{ flex: '1 1 auto' }} />
          {dirty ? <span style={hint}>{t('docUnsaved')}</span> : null}
          {editing ? (
            <>
              <button
                style={linkButton}
                disabled={busy}
                title={t('docPreviewHint')}
                onClick={() => setEditing(false)}
              >
                {t('docPreview')}
              </button>
              <button
                // A dead button that still looks pressed-red invites the click; the
                // rest of the app has no disabled style, so this pane carries its own.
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
          />
        )}
        {editing ? <span style={hint}>{t('docLayerEditHint')}</span> : null}
      </>
    )
  }

  /* -------------------------------- list ---------------------------------- */
  const seedDocs = docs.filter((doc) => doc.slot !== undefined)
  const userDocs = docs.filter((doc) => doc.slot === undefined)
  const tierGroups =
    layer === 'cast'
      ? [
          ...TIERS.map((tier) => ({
            title: t('docTier').replace('{tier}', tier),
            docs: userDocs.filter((doc) => doc.tier === tier),
          })),
          {
            title: t('docUntiered'),
            docs: userDocs.filter((doc) => doc.tier === undefined),
          },
        ].filter((group) => group.docs.length > 0)
      : [{ title: '', docs: userDocs }]

  const docRow = (doc: BookDocRef): React.ReactElement => {
    const missing = !doc.exists
    return (
      <div key={keyOf(doc)} style={{ ...entry(false), cursor: missing ? 'default' : 'pointer' }}>
        <button
          style={{ ...linkButton, flex: '1 1 auto', minWidth: 0, textAlign: 'left', color: 'inherit' }}
          title={doc.path}
          onClick={() => {
            if (!missing) void open(doc)
          }}
        >
          <span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {doc.title}
          </span>
        </button>
        {doc.tier !== undefined ? <span style={badge}>{doc.tier}</span> : null}
        {doc.slot !== undefined && !missing ? (
          <span style={{ ...badge, marginLeft: 0 }}>{t('docSeed')}</span>
        ) : null}
        {missing ? <span style={{ ...badge, marginLeft: 0 }}>{t('docMissing')}</span> : null}
        {missing ? (
          <button style={button} disabled={busy} onClick={() => void restore(doc)}>
            {t('docRestore')}
          </button>
        ) : (
          <button
            style={{ ...linkButton, flex: '0 0 auto' }}
            title={t('docDelete')}
            onClick={() => setPendingDelete(doc)}
          >
            ⋯
          </button>
        )}
      </div>
    )
  }

  const nothingYet = docs.length === 0

  return (
    <>
      <div style={{ ...row, alignItems: 'center' }}>
        <span style={hint}>{t('docsCount').replace('{n}', String(docs.length))}</span>
        {canAnalyze && coverage !== null && coverage.total > 0 ? (
          <span style={hint}>
            {t('analysisCoverage')
              .replace('{covered}', String(coverage.covered))
              .replace('{total}', String(coverage.total))}
          </span>
        ) : null}
        <span style={{ flex: '1 1 auto' }} />
        {onRefreshState ? (
          <button style={button} title={t('stateRefreshHint')} onClick={onRefreshState}>
            {t('stateRefresh')}
          </button>
        ) : null}
        {canAnalyze ? (
          <button
            style={button}
            disabled={busy || coverage === null || coverage.pending === 0 || analysis.any !== null}
            title={
              analysis.any !== null && analysis.any.layer !== layer
                  ? t('analysisBusyOther').replace('{layer}', t(`rail_${analysis.any.layer}`))
                  : coverage === null || coverage.total === 0
                    ? t('analysisNoChapters')
                    : coverage.pending === 0
                      ? t('analysisDone')
                      : t('analysisRunHint')
              }
            onClick={() => setAnalysisOpen(true)}
          >
            {t('analysisRun')}
          </button>
        ) : null}
        <button style={button} disabled={busy} title={t('docNewHint')} onClick={() => void create()}>
          ＋ {t('docNew')}
        </button>
      </div>

      {pendingDelete !== null ? (
        <div style={{ ...entry(true), flexDirection: 'column', alignItems: 'flex-start', gap: 6 }}>
          <span style={{ fontSize: 12 }}>
            {t('docDeleteAsk').replace('{title}', pendingDelete.title)}
          </span>
          <div style={{ ...row, gap: 6 }}>
            <button style={primary} disabled={busy} onClick={() => void remove(pendingDelete)}>
              {t('docDelete')}
            </button>
            <button style={button} disabled={busy} onClick={() => setPendingDelete(null)}>
              {t('cancel')}
            </button>
          </div>
        </div>
      ) : null}

      {nothingYet ? (
        <div style={{ ...hint, padding: '8px 0', display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span>{t('docsEmpty')}</span>
          {canAnalyze && coverage !== null && coverage.pending > 0 ? (
            <button style={button} onClick={() => setAnalysisOpen(true)}>
              {t('analysisEmptyCta')}
            </button>
          ) : null}
        </div>
      ) : (
        <>
          {seedDocs.map(docRow)}
          {tierGroups.map((group) => (
            <div key={group.title || 'user'} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {group.title.length > 0 ? <div style={groupLabel}>{group.title}</div> : null}
              {group.docs.map(docRow)}
            </div>
          ))}
        </>
      )}
      <span style={hint}>{t('docLayerEditHint')}</span>

      {canAnalyze && analysisOpen ? (
        <AnalysisDialog
          bookId={bookId}
          layer={layer as AnalysisLayer}
          t={t}
          pending={coverage?.pending ?? 0}
          onClose={() => setAnalysisOpen(false)}
          onStarted={() => {
            setAnalysisOpen(false)
            void analysis.refresh()
          }}
          onError={onError}
        />
      ) : null}
    </>
  )
}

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
  const [coverage, setCoverage] = React.useState<AnalysisCoverage | null>(null)
  const [analysisOpen, setAnalysisOpen] = React.useState(false)
  const analysis = useAnalysisRun(bookId, 'beats', onError)

  const loadCoverage = React.useCallback(async (): Promise<void> => {
    try {
      const view = await api.analysisCoverage(bookId)
      setCoverage(view.layers.find((entry) => entry.layer === 'beats') ?? null)
    } catch {
      // Optional header text; the tab works without it.
    }
  }, [bookId])

  React.useEffect(() => {
    void loadCoverage()
  }, [loadCoverage])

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

  if (analysis.status !== null) {
    return (
      <AnalysisPane
        bookId={bookId}
        layer="beats"
        t={t}
        status={analysis.status}
        onExit={() => analysis.clear()}
        onDone={() => {
          analysis.clear()
          void analysis.refresh()
          void load()
          void loadCoverage()
        }}
        onError={onError}
        onRefresh={() => void analysis.refresh()}
      />
    )
  }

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
        <button
          style={button}
          disabled={coverage === null || coverage.pending === 0 || analysis.any !== null}
          title={
            analysis.any !== null && analysis.any.layer !== 'beats'
              ? t('analysisBusyOther').replace('{layer}', t(`rail_${analysis.any.layer}`))
              : coverage === null || coverage.total === 0
                ? t('analysisNoChapters')
                : coverage.pending === 0
                  ? t('analysisDone')
                  : t('analysisRunHint')
          }
          onClick={() => setAnalysisOpen(true)}
        >
          {t('analysisRun')}
        </button>
      </div>
      <div style={{ ...hint, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <span style={{ fontWeight: 600, color: 'var(--mt-text)' }}>
          {t('beatsOverviewTitle')}
        </span>
        <span>
          {t('beatsOverviewCount')} {data.planned} / {data.chapters}
        </span>
        {coverage !== null ? (
          <span>
            {t('analysisCoverage')
              .replace('{covered}', String(coverage.covered))
              .replace('{total}', String(coverage.total))}
          </span>
        ) : null}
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

      {analysisOpen ? (
        <AnalysisDialog
          bookId={bookId}
          layer="beats"
          t={t}
          pending={coverage?.pending ?? 0}
          onClose={() => setAnalysisOpen(false)}
          onStarted={() => {
            setAnalysisOpen(false)
            void analysis.refresh()
          }}
          onError={onError}
        />
      ) : null}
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
