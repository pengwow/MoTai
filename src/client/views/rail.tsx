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
  DocGenAction,
  DocGenLatest,
  LayerView,
  LoreContent,
  LoreEntry,
  LoreLevel,
  SnapshotEntry,
} from '../../core/types'
import { api, ApiError, messageOf } from '../api'
import type { ChapterAnchors } from '../doc-render'
import type { ClientContext, Translate } from '../ctx'
import { AnalysisDialog, AnalysisPane, useAnalysisRun } from './analysis'
import { isAnalysisLayer } from '../../core/analysis'
import { countWords } from '../../core/words'
import type { AnalysisLayer, PendingAnswerItem, PendingView } from '../../core/types'
import { DocEditor, DocReader, DocStyles, LineDiff } from './doc-view'
import { LoreImportDialog } from './lore-import'
import { useFocusTrap } from '../focus'
import { useHoverTip } from '../hover-tip'
import {
  button,
  column,
  dialogCard,
  dialogOverlay,
  dialogTitle,
  hint,
  input,
  label,
  linkButton,
  primary,
  row,
  spacer,
  textarea,
  uiFont,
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
/**
 * 布局留在内联，颜色/悬浮/字重交给 `.motai-rail-tab`（见 project.tsx 的 RAIL_TABS_CSS）：
 * 展开态和折叠成书脊的页签必须是同一副选中样子。
 */
const tabStyle: React.CSSProperties = {
  // 4px sides keeps six two-character tabs inside the 260px minimum rail (≈210 of
  // 233), and leaves the labels untouched.
  padding: '6px 4px',
  fontSize: uiFont(11.5),
  whiteSpace: 'nowrap',
  flex: '0 0 auto',
  // A custom layer names itself, and its title may be longer than a two-character
  // built-in label: the strip stays one line and the name is clipped, not wrapped.
  maxWidth: 96,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  borderRadius: 7,
  border: 'none',
  cursor: 'pointer',
}
const railCollapse: React.CSSProperties = {
  flex: '0 0 auto',
  width: 26,
  height: 26,
  // 页签是 flex-end 对齐的；按钮比页签矮，跟着底对齐会整体沉下去。单独居中，
  // 让雪佛龙的视觉中心和页签文字在同一水平线上。
  alignSelf: 'center',
  margin: '0 0 0 6px',
  padding: 0,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  // 与页面同色的底 + 一根浅线在奶油纸上几乎消失。抬高一级底色、加深边框，
  // 静止时也是一颗看得见的按钮，而不是页签尽头的一道边。
  border: '1px solid var(--mt-line-3)',
  borderRadius: 7,
  background: 'var(--mt-surface-2)',
  color: 'var(--mt-text-2)',
  fontSize: uiFont(15),
  lineHeight: 1,
  fontWeight: 600,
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
  fontSize: uiFont(11),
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
  fontSize: uiFont(12.5),
  cursor: 'pointer',
})
const badge: React.CSSProperties = {
  marginLeft: 'auto',
  fontSize: uiFont(10),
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
  /** Jump the editor to a chapter (beats overview rows, `[ch-0007]` citations). */
  onOpenChapter: (chapterId: string) => void
  /** Resolve the chapter numbers documents cite; omitted keeps them as written. */
  chapters?: ChapterAnchors
  /** 1 = a `setting/` book, 2 = a layered book; picks the tab set. */
  layout: 1 | 2
  /** The book's document layers (v2 only): built-in four, then the author's. */
  layers: readonly LayerView[]
  /** v2 only: ask the writing session to bring the five state files up to date. */
  onRefreshState?: () => void
  /** A document the search asked to see; `key` makes a repeat of the same path act. */
  pendingDoc?: { path: string; key: number } | null
  /** Report which document is open, so the panel can bring it back after a remount. */
  onOpenDoc?: (doc: { path: string } | null) => void
  /** The analysis session's pending question, when it is blocked on one. */
  pendingAnalysis?: PendingView | null
  onAnswerPending?: (view: PendingView, answers: PendingAnswerItem[]) => void
  pendingAnswerBusy?: boolean
  pendingAnswerError?: string | null
  onJumpSession?: (sessionId: string) => void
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
  chapters,
  layout,
  layers,
  onRefreshState,
  pendingDoc,
  onOpenDoc,
  pendingAnalysis,
  onAnswerPending,
  pendingAnswerBusy,
  pendingAnswerError,
  onJumpSession,
}: RailProps) {
  const tip = useHoverTip()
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
              className="motai-rail-tab"
              data-active={tab === item.id ? '1' : '0'}
              style={tabStyle}
              {...tip.tip({ label: labelOf(item.id), multiline: true })}
              onClick={() => onTab(item.id)}
            >
              {labelOf(item.id)}
            </button>
          ))}
        </div>
        <button
          className="motai-rail-collapse"
          style={railCollapse}
          {...tip.tip({ label: t('railClose') })}
          aria-label={t('railClose')}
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
            {...(pendingDoc ? { pendingDoc } : {})}
            onOpenDoc={onOpenDoc}
            onOpenChapter={onOpenChapter}
            {...(chapters === undefined ? {} : { chapters })}
            pendingAnalysis={pendingAnalysis}
            onAnswerPending={onAnswerPending}
            pendingAnswerBusy={pendingAnswerBusy}
            pendingAnswerError={pendingAnswerError}
            onJumpSession={onJumpSession}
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
      {tip.node}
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
  const tip = useHoverTip()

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
        <button style={button} {...tip.tip({ label: t('loreNew') })} onClick={startCreate}>
          ＋
        </button>
        <button
          style={button}
          {...tip.tip({ label: t('loreImport') })}
          onClick={() => setImporting(true)}
        >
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
                    {...(item.summary.length > 0
                      ? tip.tip({ label: item.summary, multiline: true })
                      : {})}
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
      {tip.node}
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
  pendingDoc,
  onOpenDoc,
  onOpenChapter,
  chapters,
  pendingAnalysis,
  onAnswerPending,
  pendingAnswerBusy,
  pendingAnswerError,
  onJumpSession,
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
  /** A search hit in this layer: open that document once. */
  pendingDoc?: { path: string; key: number }
  /** Report the open document (or its closing) so the panel can remember it. */
  onOpenDoc?: (doc: { path: string } | null) => void
  /** A `[ch-0007]` citation in the document: jump the editor to that chapter. */
  onOpenChapter?: (chapterId: string) => void
  chapters?: ChapterAnchors
  /** The analysis session's pending question, when it is blocked on one. */
  pendingAnalysis?: PendingView | null
  onAnswerPending?: (view: PendingView, answers: PendingAnswerItem[]) => void
  pendingAnswerBusy?: boolean
  pendingAnswerError?: string | null
  onJumpSession?: (sessionId: string) => void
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
  // Document generation: a dialog, one running job, one draft, and the newest
  // unapplied draft that may be waiting on disk for this document.
  const [genDialog, setGenDialog] = React.useState(false)
  const [genJob, setGenJob] = React.useState<{
    requestId: string
    action: DocGenAction
    instruction: string
    startedAt: number
  } | null>(null)
  const [genDraft, setGenDraft] = React.useState<{
    requestId: string
    action: DocGenAction
    content: string
    words: number
    baseWords: number
  } | null>(null)
  const [genDiff, setGenDiff] = React.useState(false)
  const [genConflict, setGenConflict] = React.useState<{ before: number; now: number } | null>(null)
  const [genStalled, setGenStalled] = React.useState<string | null>(null)
  const [genNotice, setGenNotice] = React.useState<string | null>(null)
  const [genInstruction, setGenInstruction] = React.useState('')
  const [elapsedSec, setElapsedSec] = React.useState(0)
  const [pendingDraft, setPendingDraft] = React.useState<DocGenLatest | null>(null)
  // The hook polls the one run the Host has; for a custom layer its `layer` never
  // matches, so it reports no run and nothing below renders it.
  const analysis = useAnalysisRun(bookId, layer as AnalysisLayer, onError)
  const tip = useHoverTip()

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
        onOpenDoc?.({ path: doc.path })
      } catch (cause) {
        onError(messageOf(cause))
      } finally {
        setBusy(false)
      }
    },
    [bookId, onError],
  )

  // A search hit asked for this document: open it once per `key`, after the list
  // knows about it. A path outside this layer is another tab's business.
  React.useEffect(() => {
    if (pendingDoc === undefined || !pendingDoc.path.startsWith(`${layer}/`)) return
    let alive = true
    void (async () => {
      try {
        const view = await api.listDocs(bookId)
        if (!alive) return
        const found = view.layers.find((entry) => layerIdOf(entry) === layer)?.docs ?? []
        const ref = found.find((doc) => doc.path === pendingDoc.path)
        if (ref !== undefined) await open(ref)
      } catch (cause) {
        onError(messageOf(cause))
      }
    })()
    return () => {
      alive = false
    }
  }, [bookId, layer, onError, open, pendingDoc])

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
      if (openDoc !== null && keyOf(openDoc) === keyOf(doc)) {
        setOpenDoc(null)
        onOpenDoc?.(null)
      }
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

  /* --------------------------- document generation -------------------------- */

  const startGeneration = async (
    action: DocGenAction,
    instruction: string,
    saveFirst: boolean,
  ): Promise<void> => {
    if (openDoc === null) return
    setBusy(true)
    try {
      if (saveFirst) {
        await api.saveBookDoc({
          bookId,
          content: draft,
          ...(openDoc.slot !== undefined ? { slot: openDoc.slot } : { path: openDoc.path }),
        })
        setSaved(draft)
        await loadList()
        onChanged()
      }
      const started = await api.startDocGeneration({
        bookId,
        path: openDoc.path,
        action,
        ...(instruction.length > 0 ? { instruction } : {}),
      })
      setGenDialog(false)
      setGenDraft(null)
      setGenConflict(null)
      setGenDiff(false)
      setGenStalled(null)
      setGenNotice(null)
      setPendingDraft(null)
      setGenInstruction(instruction)
      setElapsedSec(0)
      setGenJob({ requestId: started.requestId, action, instruction, startedAt: Date.now() })
    } catch (cause) {
      onError(messageOf(cause))
    } finally {
      setBusy(false)
    }
  }

  const discardGeneration = async (requestId: string): Promise<void> => {
    setBusy(true)
    try {
      await api.discardDocGeneration({ bookId, requestId })
      setGenDraft(null)
      setGenConflict(null)
      setGenDiff(false)
      setPendingDraft(null)
      setGenNotice(t('docGenDiscarded'))
    } catch (cause) {
      onError(messageOf(cause))
    } finally {
      setBusy(false)
    }
  }

  const applyGeneration = async (force = false): Promise<void> => {
    if (genDraft === null) return
    setBusy(true)
    try {
      const applied = await api.applyDocGeneration({
        bookId,
        requestId: genDraft.requestId,
        ...(force ? { force: true } : {}),
      })
      setGenDraft(null)
      setGenConflict(null)
      setGenDiff(false)
      setPendingDraft(null)
      setEditing(false)
      setDraft(applied.content)
      setSaved(applied.content)
      setGenNotice(t('docGenApplied'))
      await loadList()
      onChanged()
    } catch (cause) {
      if (cause instanceof ApiError && cause.isConflict) {
        const details = cause.details as { baseWords?: number; words?: number } | undefined
        setGenConflict({
          before: details?.baseWords ?? genDraft.baseWords,
          now: details?.words ?? 0,
        })
      } else {
        onError(messageOf(cause))
      }
    } finally {
      setBusy(false)
    }
  }

  const openPendingDraft = async (): Promise<void> => {
    if (pendingDraft === null) return
    setBusy(true)
    try {
      const status = await api.docGenerationStatus({
        bookId,
        requestId: pendingDraft.requestId,
      })
      if (status.state !== 'ready') {
        onError(t('docGenPendingFailed'))
        return
      }
      setGenDraft({
        requestId: status.requestId,
        action: status.action,
        content: status.content,
        words: status.words,
        baseWords: status.baseWords,
      })
      setGenDiff(false)
      setGenConflict(null)
    } catch (cause) {
      onError(messageOf(cause))
    } finally {
      setBusy(false)
    }
  }

  // Poll the running draft. The session keeps working if the author leaves; the
  // draft is on disk either way, so this only drives the pane in front of them.
  React.useEffect(() => {
    if (genJob === null) return
    let alive = true
    const poll = async (): Promise<void> => {
      try {
        const status = await api.docGenerationStatus({
          bookId,
          requestId: genJob.requestId,
        })
        if (!alive) return
        if (status.state === 'ready') {
          setGenDraft({
            requestId: status.requestId,
            action: status.action,
            content: status.content,
            words: status.words,
            baseWords: status.baseWords,
          })
          setGenDiff(false)
          setGenConflict(null)
          setGenStalled(null)
          setGenJob(null)
        } else if (status.state === 'stalled') {
          setGenStalled(status.answer.length > 0 ? status.answer : null)
        }
      } catch (cause) {
        if (alive) {
          setGenJob(null)
          onError(messageOf(cause))
        }
      }
    }
    void poll()
    const handle = window.setInterval(() => void poll(), 1500)
    return () => {
      alive = false
      window.clearInterval(handle)
    }
  }, [bookId, genJob, onError])

  React.useEffect(() => {
    if (genJob === null) return
    const handle = window.setInterval(
      () => setElapsedSec(Math.floor((Date.now() - genJob.startedAt) / 1000)),
      1000,
    )
    return () => window.clearInterval(handle)
  }, [genJob])

  // A draft that survived a reload or a tab switch: reading mode offers the bar.
  React.useEffect(() => {
    if (openDoc === null || editing || genJob !== null || genDraft !== null) return
    let alive = true
    void api
      .latestDocGeneration(bookId, openDoc.path)
      .then((found) => {
        if (alive) setPendingDraft(found)
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [bookId, openDoc, editing, genJob, genDraft])

  if (analysis.status !== null) {
    return (
      <AnalysisPane
        bookId={bookId}
        layer={layer as AnalysisLayer}
        t={t}
        status={analysis.status}
        pending={pendingAnalysis ?? null}
        onAnswerPending={onAnswerPending}
        answerBusy={pendingAnswerBusy === true}
        answerError={pendingAnswerError ?? null}
        onJumpSession={onJumpSession}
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

  /* --------------------------- generation panes --------------------------- */

  const genActionLabel = (action: DocGenAction): string =>
    action === 'append' ? t('docGenAppend') : t('docGenReplace')
  const genElapsed = `${String(Math.floor(elapsedSec / 60)).padStart(2, '0')}:${String(
    elapsedSec % 60,
  ).padStart(2, '0')}`
  const genComposed =
    genDraft === null
      ? ''
      : genDraft.action === 'append'
        ? `${saved.replace(/\s+$/u, '')}${saved.trim().length > 0 ? '\n\n' : ''}${genDraft.content}\n`
        : `${genDraft.content}\n`
  const genDialogNode =
    genDialog && openDoc !== null ? (
      <DocGenDialog
        t={t}
        docTitle={openDoc.title}
        path={openDoc.path}
        words={countWords(saved)}
        defaultAction={saved.trim().length === 0 ? 'replace' : 'append'}
        hasDraft={pendingDraft !== null || genDraft !== null}
        instruction={genInstruction}
        busy={busy}
        dirty={dirty}
        onClose={() => setGenDialog(false)}
        onStart={(action, instruction, saveFirst) =>
          void startGeneration(action, instruction, saveFirst)
        }
      />
    ) : null

  if (genJob !== null && openDoc !== null) {
    return (
      <>
        <DocStyles />
        <div style={{ ...row, alignItems: 'center' }}>
          <button style={linkButton} onClick={() => setGenJob(null)}>
            ‹ {layerTitle}
          </button>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingTop: 4 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
            <span style={{ fontFamily: 'var(--mt-serif)', fontSize: uiFont(15), fontWeight: 600 }}>
              {t('docGenRunning')}
            </span>
            <span style={hint}>{openDoc.title}</span>
          </div>
          <div style={{ height: 3, borderRadius: 2, background: 'var(--mt-line)', overflow: 'hidden' }}>
            <i
              style={{
                display: 'block',
                width: '38%',
                height: '100%',
                background: 'var(--mt-accent)',
                opacity: 0.7,
              }}
            />
          </div>
          <span style={hint}>
            {t('docGenElapsed')
              .replace('{time}', genElapsed)
              .replace('{action}', genActionLabel(genJob.action))}
          </span>
          <span style={label}>{t('docGenInstruction')}</span>
          <div
            style={{
              border: '1px solid var(--mt-line)',
              borderRadius: 9,
              background: 'var(--mt-surface)',
              padding: '8px 10px',
              fontFamily: 'var(--mt-serif)',
              fontSize: uiFont(12.5),
              lineHeight: 1.8,
              color: 'var(--mt-text-2)',
            }}
          >
            {genJob.instruction.length > 0 ? genJob.instruction : t('docGenNoInstruction')}
          </div>
          {genStalled !== null ? (
            <>
              <span style={{ ...hint, color: 'var(--mt-warn)' }}>{t('docGenStalled')}</span>
              {genStalled.length > 0 ? <span style={hint}>{genStalled}</span> : null}
              <div style={row}>
                <button
                  style={button}
                  disabled={busy}
                  onClick={() => {
                    setGenJob(null)
                    setGenStalled(null)
                    setGenDialog(true)
                  }}
                >
                  {t('docGenRetry')}
                </button>
                <button
                  style={linkButton}
                  disabled={busy}
                  onClick={() => {
                    setGenJob(null)
                    void discardGeneration(genJob.requestId)
                  }}
                >
                  {t('docGenDiscard')}
                </button>
              </div>
            </>
          ) : (
            <span style={hint}>{t('docGenRunningHint').replace('{path}', openDoc.path)}</span>
          )}
        </div>
        {genDialogNode}
      </>
    )
  }

  if (genDraft !== null && openDoc !== null) {
    return (
      <>
        <DocStyles />
        <div style={{ ...row, alignItems: 'center' }}>
          <button
            style={linkButton}
            onClick={() => {
              setGenDraft(null)
              setGenDiff(false)
              setGenConflict(null)
            }}
          >
            ‹ {layerTitle}
          </button>
        </div>
        {genConflict !== null ? (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              flexWrap: 'wrap',
              padding: '7px 9px',
              border: '1px solid var(--mt-warn-line)',
              background: 'var(--mt-warn-bg)',
              borderRadius: 8,
              fontSize: uiFont(11.5),
              color: 'var(--mt-warn)',
            }}
          >
            <span>
              {t('docGenConflict')
                .replace('{before}', String(genConflict.before))
                .replace('{now}', String(genConflict.now))}
            </span>
            <span style={spacer} />
            <button style={button} disabled={busy} onClick={() => void applyGeneration(true)}>
              {t('docGenForce')}
            </button>
          </div>
        ) : null}
        <div style={{ ...row, alignItems: 'baseline' }}>
          <b style={{ fontSize: uiFont(12.5) }}>
            {t('docGenDraft').replace('{title}', openDoc.title)}
          </b>
          <span
            style={{
              fontSize: uiFont(10),
              letterSpacing: '0.04em',
              border: '1px solid var(--mt-accent-line)',
              borderRadius: 999,
              padding: '1px 6px',
              color: 'var(--mt-accent)',
            }}
          >
            {genActionLabel(genDraft.action)}
          </span>
        </div>
        <div style={row}>
          <span style={hint}>
            {t('docGenBasedOn')
              .replace('{words}', String(genDraft.words))
              .replace('{base}', String(genDraft.baseWords))}
          </span>
          <span style={spacer} />
          <button style={linkButton} disabled={busy} onClick={() => setGenDiff((value) => !value)}>
            {genDiff ? t('docGenPreview') : t('docGenDiff')}
          </button>
        </div>
        {genDiff ? (
          <div style={{ flex: '1 1 auto', minHeight: 0, overflow: 'auto' }}>
            <LineDiff before={saved} after={genComposed} maxHeight={520} />
          </div>
        ) : (
          <>
            {genDraft.action === 'append' ? (
              <span style={hint}>{t('docGenAppendNote')}</span>
            ) : null}
            <DocReader
              content={genDraft.content}
              autoLabel={t('docAutoLabel')}
              emptyText={t('docBlank')}
              t={t}
              {...(chapters === undefined ? {} : { chapters })}
              {...(onOpenChapter === undefined ? {} : { onOpenChapter })}
            />
          </>
        )}
        <div style={row}>
          <button
            style={{ ...linkButton, color: 'var(--mt-error)' }}
            disabled={busy}
            onClick={() => void discardGeneration(genDraft.requestId)}
          >
            {t('docGenDiscard')}
          </button>
          <span style={spacer} />
          <button style={button} disabled={busy} onClick={() => setGenDialog(true)}>
            {t('docGenRegenerate')}
          </button>
          <button
            style={primary}
            disabled={busy || genConflict !== null}
            onClick={() => void applyGeneration()}
          >
            {genDraft.action === 'append' ? t('docGenApplyAppend') : t('docGenApplyReplace')}
          </button>
        </div>
        {genDialogNode}
      </>
    )
  }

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
            {...tip.tip({ label: `${openDoc.title} · ${openDoc.path}`, multiline: true })}
            onClick={() => {
              setEditing(false)
              setOpenDoc(null)
              onOpenDoc?.(null)
            }}
          >
            ‹ {layerTitle}
          </button>
          <span style={{ flex: '1 1 auto' }} />
          {genNotice !== null ? <span style={hint}>{genNotice}</span> : null}
          {dirty ? <span style={hint}>{t('docUnsaved')}</span> : null}
          {editing ? (
            <>
              <span
                style={{ display: 'inline-flex' }}
                {...tip.tip({ label: t('docPreviewHint'), multiline: true })}
              >
                <button
                  style={{ ...linkButton, ...(busy ? { pointerEvents: 'none' } : {}) }}
                  disabled={busy}
                  onClick={() => setEditing(false)}
                >
                  {t('docPreview')}
                </button>
              </span>
              <button
                // A dead button that still looks pressed-red invites the click; the
                // rest of the app has no disabled style, so this pane carries its own.
                style={busy || !dirty ? { ...primary, opacity: 0.45 } : primary}
                disabled={busy || !dirty}
                onClick={() => void save()}
              >
                {t('save')}
              </button>
              <button style={button} disabled={busy} onClick={() => setGenDialog(true)}>
                {t('docGen')}
              </button>
            </>
          ) : (
            <button style={button} disabled={busy} onClick={() => setEditing(true)}>
              {t('docEdit')}
            </button>
          )}
        </div>
        {!editing && pendingDraft !== null ? (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '6px 8px',
              border: '1px solid var(--mt-line)',
              borderRadius: 8,
              background: 'var(--mt-surface-2)',
              fontSize: uiFont(11.5),
              color: 'var(--mt-text-2)',
            }}
          >
            <span>{t('docGenPending')}</span>
            <span style={spacer} />
            <button style={linkButton} disabled={busy} onClick={() => void openPendingDraft()}>
              {t('docGenView')}
            </button>
            <button
              style={linkButton}
              disabled={busy}
              onClick={() => void discardGeneration(pendingDraft.requestId)}
            >
              {t('docGenDiscard')}
            </button>
          </div>
        ) : null}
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
            {...(chapters === undefined ? {} : { chapters })}
            {...(onOpenChapter === undefined ? {} : { onOpenChapter })}
          />
        )}
        {editing ? <span style={hint}>{t('docLayerEditHint')}</span> : null}
        {genDialogNode}
        {tip.node}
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
          {...tip.tip({ label: doc.path, multiline: true })}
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
            {...tip.tip({ label: t('docDelete') })}
            onClick={() => setPendingDelete(doc)}
          >
            ⋯
          </button>
        )}
      </div>
    )
  }

  const nothingYet = docs.length === 0
  const analysisDisabled =
    busy || coverage === null || coverage.pending === 0 || analysis.any !== null
  const analysisLabel =
    analysis.any !== null && analysis.any.layer !== layer
      ? t('analysisBusyOther').replace('{layer}', t(`rail_${analysis.any.layer}`))
      : coverage === null || coverage.total === 0
        ? t('analysisNoChapters')
        : coverage.pending === 0
          ? t('analysisDone')
          : t('analysisRunHint')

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
          <button
            style={button}
            {...tip.tip({ label: t('stateRefreshHint'), multiline: true })}
            onClick={onRefreshState}
          >
            {t('stateRefresh')}
          </button>
        ) : null}
        {canAnalyze ? (
          <span
            style={{ display: 'inline-flex' }}
            {...tip.tip({ label: analysisLabel, multiline: true })}
          >
            <button
              style={{ ...button, ...(analysisDisabled ? { pointerEvents: 'none' } : {}) }}
              disabled={analysisDisabled}
              onClick={() => setAnalysisOpen(true)}
            >
              {t('analysisRun')}
            </button>
          </span>
        ) : null}
        <span style={{ display: 'inline-flex' }} {...tip.tip({ label: t('docNewHint'), multiline: true })}>
          <button
            style={{ ...button, ...(busy ? { pointerEvents: 'none' } : {}) }}
            disabled={busy}
            onClick={() => void create()}
          >
            ＋ {t('docNew')}
          </button>
        </span>
      </div>

      {pendingDelete !== null ? (
        <div style={{ ...entry(true), flexDirection: 'column', alignItems: 'flex-start', gap: 6 }}>
          <span style={{ fontSize: uiFont(12) }}>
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

      {genDialogNode}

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
      {tip.node}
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
  const tip = useHoverTip()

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
  const analysisDisabled = coverage === null || coverage.pending === 0 || analysis.any !== null
  const analysisLabel =
    analysis.any !== null && analysis.any.layer !== 'beats'
      ? t('analysisBusyOther').replace('{layer}', t(`rail_${analysis.any.layer}`))
      : coverage === null || coverage.total === 0
        ? t('analysisNoChapters')
        : coverage.pending === 0
          ? t('analysisDone')
          : t('analysisRunHint')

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
        <span
          style={{ display: 'inline-flex' }}
          {...tip.tip({ label: analysisLabel, multiline: true })}
        >
          <button
            style={{ ...button, ...(analysisDisabled ? { pointerEvents: 'none' } : {}) }}
            disabled={analysisDisabled}
            onClick={() => setAnalysisOpen(true)}
          >
            {t('analysisRun')}
          </button>
        </span>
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
            {...tip.tip({ label: t('beatsOverviewJump'), multiline: true })}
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
      {tip.node}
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
        <span style={{ fontSize: uiFont(12.5), fontWeight: 600 }}>{t('beatsTitle')}</span>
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
  const tip = useHoverTip()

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
            <span style={{ fontSize: uiFont(11), color: 'var(--mt-text-3)' }}>
              {new Date(version.time).toLocaleString(locale === 'en' ? 'en-US' : 'zh-CN')}
            </span>
            <span
              style={{
                flex: '1 1 auto',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
              {...tip.tip({ label: version.subject, multiline: true })}
            >
              {version.subject}
            </span>
            <button style={button} disabled={busy} onClick={() => void restore(version.ref)}>
              {t('restore')}
            </button>
          </div>
        ))
      )}
      {tip.node}
    </>
  )
}

/* ---------------------------- generation dialog --------------------------- */

/**
 * The one place a generation starts.
 *
 * Action and requirement only; the reference list is fixed and shown so the author
 * knows what the draft will be based on. "Save and generate" is the primary label
 * while the editor has unsaved text: the draft's base has to be the saved document.
 */
function DocGenDialog({
  t,
  docTitle,
  path,
  words,
  defaultAction,
  hasDraft,
  instruction,
  busy,
  dirty,
  onClose,
  onStart,
}: {
  t: Translate
  docTitle: string
  path: string
  words: number
  defaultAction: DocGenAction
  hasDraft: boolean
  instruction: string
  busy: boolean
  dirty: boolean
  onClose: () => void
  onStart: (action: DocGenAction, instruction: string, saveFirst: boolean) => void
}) {
  const [action, setAction] = React.useState<DocGenAction>(defaultAction)
  const [requirement, setRequirement] = React.useState(instruction)
  const trapped = useFocusTrap<HTMLDivElement>(true, () => {
    if (!busy) onClose()
  })
  const segment = (value: DocGenAction, labelText: string): React.ReactElement => (
    <button
      style={
        action === value
          ? {
              ...button,
              background: 'var(--mt-surface-2)',
              border: '1px solid var(--mt-line-3)',
              color: 'var(--mt-text)',
            }
          : button
      }
      disabled={busy}
      onClick={() => setAction(value)}
    >
      {labelText}
    </button>
  )
  return (
    <div
      style={dialogOverlay}
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) onClose()
      }}
    >
      <div
        ref={trapped}
        style={{ ...dialogCard, width: 'min(552px, 100%)' }}
        role="dialog"
        aria-modal="true"
        aria-label={t('docGenTitle')}
      >
        <h2 style={dialogTitle}>{t('docGenTitle')}</h2>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontSize: uiFont(12.5), color: 'var(--mt-text-2)' }}>《{docTitle}》</span>
          <span style={{ fontFamily: 'var(--mt-mono)', fontSize: uiFont(11), color: 'var(--mt-text-3)' }}>
            {path}
          </span>
        </div>
        <span style={label}>{t('docGenAction')}</span>
        <div style={{ display: 'flex', gap: 6 }}>
          {segment('replace', t('docGenReplace'))}
          {segment('append', t('docGenAppend'))}
        </div>
        <span style={label}>{t('docGenInstruction')}</span>
        <textarea
          style={{ ...textarea, minHeight: 92 }}
          maxLength={500}
          value={requirement}
          placeholder={t('docGenPlaceholder')}
          onChange={(event) => setRequirement(event.currentTarget.value)}
        />
        <span style={hint}>{t('docGenRefs').replace('{words}', String(words))}</span>
        {hasDraft ? <span style={hint}>{t('docGenHasDraft')}</span> : null}
        <div style={row}>
          <span style={spacer} />
          <button style={button} disabled={busy} onClick={onClose}>
            {t('cancel')}
          </button>
          <button
            style={primary}
            disabled={busy}
            onClick={() => onStart(action, requirement.trim(), dirty)}
          >
            {busy ? t('loading') : dirty ? t('docGenSaveFirst') : t('docGenStart')}
          </button>
        </div>
      </div>
    </div>
  )
}
