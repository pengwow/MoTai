/**
 * Settings → 书骨架: the document skeleton every NEW v2 book is created from.
 *
 * Two panes on one page. The list is grouped by layer and shows what a new book would
 * get, including the optional documents the author turned off (greyed out, with a
 * 「恢复」), because "off" is a state of the library, not a deletion. The document pane
 * reuses the rail's pair — read first, `编辑` swaps in the source — since the template
 * is Markdown in both places.
 *
 * The tier decides what may happen to a row. Contract paths are named by the writing
 * protocol, the skills and the analysis pass, so their text can change but they cannot
 * be removed (`deleteSkeletonDoc` refuses them too, not just this page). Nothing here
 * touches a book that already exists: the skeleton is read only when one is created.
 */
import * as React from 'react'
import type {
  BookListEntry,
  LayerView,
  SkeletonDocContent,
  SkeletonDocRef,
  SkeletonExtractMode,
  SkeletonExtractView,
  SkeletonTier,
  SkeletonView,
} from '../../core/types'
import { api, messageOf } from '../api'
import { useLocaleId, useTranslate, type ClientContext } from '../ctx'
import { useFocusTrap } from '../focus'
import { useHoverTip } from '../hover-tip'
import { CONTEXT_DOCS, contextOf, type ContextMode } from '../../core/context-map'
import {
  button,
  dialogCard,
  dialogOverlay,
  dialogTitle,
  hint,
  input,
  label,
  linkButton,
  metaText,
  pageTitle,
  primary,
  row,
  select,
  spacer,
  textarea,
  uiFont,
} from '../styles'
import { DocEditor, DocReader, DocStyles } from './doc-view'

export interface SkeletonPageProps {
  ctx: ClientContext
  /** Back to the settings page this is a sub-page of. */
  onBack: () => void
  onError: (message: string) => void
}

/**
 * Titles of the groups that are not document layers: the front page and the chapter
 * template. Document layers are named by the Host (`_layer.json` for the author's own),
 * so there is no fixed layer list here any more.
 */
const ROOT_GROUP_KEY: Record<string, string> = {
  readme: 'skeletonGroupReadme',
  chapters: 'skeletonGroupChapters',
}

const BUILTIN_GROUP_KEY: Record<string, string> = {
  world: 'skeletonGroupWorld',
  cast: 'skeletonGroupCast',
  plot: 'skeletonGroupPlot',
  state: 'skeletonGroupState',
}

/** The layer slug rule, checked next to the field so the reason is not a 400. */
const LAYER_SLUG = /^[a-z][a-z0-9-]{1,23}$/
const LAYER_RESERVED = ['world', 'cast', 'plot', 'state', 'chapters', 'setting']
const MAX_CUSTOM_LAYERS = 4

/** The layer table a Host that predates custom layers implies, so a page refresh stays usable. */
const FALLBACK_LAYERS: LayerView[] = ['world', 'cast', 'plot', 'state'].map((id) => ({
  id,
  title: null,
  hint: '',
  builtin: true,
}))

const TIER_TIP_KEY: Record<SkeletonTier, string> = {
  contract: 'skeletonTipContract',
  optional: 'skeletonTipOptional',
  custom: 'skeletonTipCustom',
}

const TIER_KEY: Record<SkeletonTier, string> = {
  contract: 'skeletonTierContract',
  optional: 'skeletonTierOptional',
  custom: 'skeletonTierCustom',
}

/**
 * A title as it can be shown: README's `{title}` is the new book's title, and showing
 * the raw token everywhere it derived a title from would read as a bug.
 */
function shownTitle(title: string, token: string): string {
  return title.replace('{title}', token)
}

const page: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 14,
  maxWidth: 820,
}
const card: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  padding: '4px 14px 10px',
  borderRadius: 12,
  border: '1px solid var(--mt-line)',
  background: 'var(--mt-surface)',
}
const mono: React.CSSProperties = {
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  fontSize: uiFont(11.5),
  color: 'var(--mt-text-3)',
  wordBreak: 'break-all',
}
const groupHead: React.CSSProperties = {
  display: 'flex',
  alignItems: 'baseline',
  gap: 8,
  padding: '10px 0 2px',
  fontSize: uiFont(11),
  letterSpacing: '0.14em',
  color: 'var(--mt-text-3)',
}
const docRowStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  borderTop: '1px solid var(--mt-line)',
  padding: '2px 0',
}
const docOpen: React.CSSProperties = {
  display: 'flex',
  alignItems: 'baseline',
  gap: 8,
  flex: '1 1 auto',
  minWidth: 0,
  padding: '7px 0',
  border: 'none',
  background: 'transparent',
  color: 'var(--mt-text)',
  fontSize: uiFont(13),
  textAlign: 'left',
  cursor: 'pointer',
}
const badge = (tier: SkeletonTier): React.CSSProperties => ({
  flex: '0 0 auto',
  padding: '1px 6px',
  borderRadius: 999,
  border: `1px solid ${tier === 'contract' ? 'var(--mt-accent)' : 'var(--mt-line)'}`,
  color: tier === 'contract' ? 'var(--mt-accent)' : 'var(--mt-text-3)',
  fontSize: uiFont(10.5),
  letterSpacing: '0.04em',
})

export function SkeletonPage({ ctx, onBack, onError }: SkeletonPageProps) {
  const t = useTranslate(ctx)
  const locale = useLocaleId(ctx)
  /** The list is named `listing` so the page can also hold the `SkeletonView` type. */
  const [listing, setListing] = React.useState<SkeletonView | null>(null)
  const [loadError, setLoadError] = React.useState<string | null>(null)
  const [doc, setDoc] = React.useState<SkeletonDocContent | null>(null)
  const [draft, setDraft] = React.useState('')
  const [editing, setEditing] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [notice, setNotice] = React.useState<string | null>(null)
  const [newLayer, setNewLayer] = React.useState<string>('world')
  const [extracting, setExtracting] = React.useState(false)
  const [confirm, setConfirm] = React.useState<'reset' | 'remove' | null>(null)
  /** `null` closed, `'create'` the new-layer dialog, an id the layer's settings. */
  const [layerDialog, setLayerDialog] = React.useState<'create' | string | null>(null)
  /** The 「说明：它怎么进写作会话」 dialog. */
  const [help, setHelp] = React.useState(false)
  const tip = useHoverTip()
  const [layerDelete, setLayerDelete] = React.useState<LayerView | null>(null)

  const loadList = React.useCallback(async (): Promise<void> => {
    try {
      setListing(await api.skeleton(locale))
      setLoadError(null)
    } catch (cause) {
      setLoadError(messageOf(cause))
    }
  }, [locale])

  React.useEffect(() => {
    void loadList()
  }, [loadList])

  // A deleted layer (or a skeleton that never had it) must not stay selected in the
  // 「新建文档」 picker: the Host would refuse the layer and the page would look broken.
  React.useEffect(() => {
    if (listing === null) return
    const rows = listing.layers ?? FALLBACK_LAYERS
    if (!rows.some((layer) => layer.id === newLayer)) {
      setNewLayer(rows[0]?.id ?? 'world')
    }
  }, [listing, newLayer])

  const openDoc = async (path: string): Promise<void> => {
    setBusy(true)
    setNotice(null)
    try {
      const next = await api.readSkeletonDoc(path, locale)
      setDoc(next)
      setDraft(next.content)
      setEditing(false)
    } catch (cause) {
      onError(messageOf(cause))
    } finally {
      setBusy(false)
    }
  }

  const dirty = doc !== null && draft !== doc.content

  const save = async (): Promise<void> => {
    if (doc === null) return
    setBusy(true)
    try {
      const next = await api.saveSkeletonDoc({ path: doc.path, content: draft, locale })
      setDoc(next)
      setDraft(next.content)
      setEditing(false)
      // The first save materializes the whole skeleton from the built-ins, so the
      // badge and every other row change with it: re-read rather than patch in place.
      setNotice(t('saveSaved'))
      await loadList()
    } catch (cause) {
      onError(messageOf(cause))
    } finally {
      setBusy(false)
    }
  }

  const restore = async (path: string): Promise<void> => {
    setBusy(true)
    try {
      const next = await api.restoreSkeletonDoc({ path, locale })
      if (doc !== null && doc.path === next.path) {
        setDoc(next)
        setDraft(next.content)
        setEditing(false)
      }
      setNotice(t('skeletonRestored'))
      await loadList()
    } catch (cause) {
      onError(messageOf(cause))
    } finally {
      setBusy(false)
    }
  }

  const remove = async (): Promise<void> => {
    if (doc === null) return
    setBusy(true)
    try {
      await api.deleteSkeletonDoc(doc.path)
      const optional = doc.tier === 'optional'
      setDoc(null)
      setDraft('')
      setEditing(false)
      setNotice(t(optional ? 'skeletonTurnedOff' : 'skeletonRemoved'))
      await loadList()
    } catch (cause) {
      onError(messageOf(cause))
    } finally {
      setBusy(false)
      setConfirm(null)
    }
  }

  const create = async (): Promise<void> => {
    setBusy(true)
    setNotice(null)
    try {
      const next = await api.createSkeletonDoc({ layer: newLayer, locale })
      setDoc(next)
      setDraft(next.content)
      setEditing(true)
      await loadList()
    } catch (cause) {
      onError(messageOf(cause))
    } finally {
      setBusy(false)
    }
  }

  const deleteLayer = async (): Promise<void> => {
    if (layerDelete === null) return
    setBusy(true)
    try {
      const next = await api.deleteSkeletonLayer({ id: layerDelete.id, locale })
      setListing(next)
      if (doc !== null && doc.path.startsWith(`${layerDelete.id}/`)) {
        setDoc(null)
        setDraft('')
        setEditing(false)
      }
      setLayerDelete(null)
      setNotice(t('skeletonLayerDeleted').replace('{id}', layerDelete.id))
      await loadList()
    } catch (cause) {
      onError(messageOf(cause))
    } finally {
      setBusy(false)
    }
  }

  const reset = async (): Promise<void> => {
    setBusy(true)
    try {
      await api.resetSkeleton()
      setDoc(null)
      setDraft('')
      setEditing(false)
      setNotice(t('skeletonResetDone'))
      await loadList()
    } catch (cause) {
      onError(messageOf(cause))
    } finally {
      setBusy(false)
      setConfirm(null)
    }
  }

  const back = (): void => {
    setDoc(null)
    setDraft('')
    setEditing(false)
    setNotice(null)
  }

  /**
   * Groups in display order: the navigation page, every layer the Host reports (built-in
   * four, then the author's own), the chapter template last. A custom layer with no
   * documents keeps its header, so an empty layer is a visible state rather than a layer
   * that silently vanished.
   */
  const layerRows: LayerView[] = listing?.layers ?? FALLBACK_LAYERS
  const groups: Array<{
    id: string
    label: string
    builtin: boolean
    hint: string
    docs: SkeletonDocRef[]
  }> = []
  if (listing !== null) {
    const docsOf = (id: string): SkeletonDocRef[] =>
      listing.docs.filter((entry) => entry.layer === id)
    if (docsOf('readme').length > 0) {
      groups.push({
        id: 'readme',
        label: t(ROOT_GROUP_KEY['readme'] ?? 'skeletonGroupReadme'),
        builtin: true,
        hint: '',
        docs: docsOf('readme'),
      })
    }
    for (const layer of layerRows) {
      groups.push({
        id: layer.id,
        label: layer.builtin
          ? t(BUILTIN_GROUP_KEY[layer.id] ?? layer.id)
          : (layer.title ?? layer.id),
        builtin: layer.builtin,
        hint: layer.hint,
        docs: docsOf(layer.id),
      })
    }
    if (docsOf('chapters').length > 0) {
      groups.push({
        id: 'chapters',
        label: t(ROOT_GROUP_KEY['chapters'] ?? 'skeletonGroupChapters'),
        builtin: true,
        hint: '',
        docs: docsOf('chapters'),
      })
    }
  }
  const editingLayer =
    layerDialog !== null && layerDialog !== 'create'
      ? (layerRows.find((layer) => layer.id === layerDialog) ?? null)
      : null
  const layerDialogOpen = layerDialog === 'create' || editingLayer !== null
  const customCount = layerRows.filter((layer) => !layer.builtin).length

  const source =
    listing === null
      ? '—'
      : listing.source === 'custom'
        ? t('skeletonSourceCustom')
        : t('skeletonSourceBuiltin')

  return (
    <div className="motai-page" style={page}>
      <DocStyles />
      <div style={{ ...row, alignItems: 'center' }}>
        <button style={linkButton} onClick={onBack}>
          ‹ {t('settingsTitle')}
        </button>
        <span style={spacer} />
        <span style={hint}>
          {source}
          {listing === null ? '' : ` · ${listing.docs.length} ${t('skeletonDocsUnit')}`}
        </span>
        {listing?.updatedAt ? (
          <span style={metaText}>{listing.updatedAt.slice(0, 10)}</span>
        ) : null}
      </div>
      <h1 className="motai-title" style={pageTitle}>
        {t('settingsSkeleton')}
      </h1>

      {loadError !== null ? (
        <div style={{ ...card, ...row, alignItems: 'center' }}>
          <span style={{ ...hint, color: 'var(--mt-error)' }}>{loadError}</span>
          <span style={spacer} />
          <button style={button} onClick={() => void loadList()}>
            {t('retry')}
          </button>
        </div>
      ) : doc !== null ? (
        <div style={{ ...card, padding: '10px 16px 16px', gap: 10 }}>
          <div style={{ ...row, alignItems: 'center' }}>
            <button
              style={linkButton}
              onClick={() => {
                setEditing(false)
                back()
              }}
            >
              ‹ {t('settingsSkeleton')}
            </button>
            <span style={spacer} />
            {dirty ? <span style={hint}>{t('docUnsaved')}</span> : null}
            {editing ? (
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
          <div style={{ ...row, alignItems: 'baseline', gap: 8 }}>
            <span style={{ fontSize: uiFont(14), fontWeight: 600 }}>
              {shownTitle(doc.title, t('skeletonTitleToken'))}
            </span>
            <span
              className={`motai-sk-tier motai-sk-tier-${doc.tier}`}
              style={badge(doc.tier)}
              {...tip.tip({ label: t(TIER_KEY[doc.tier]), hint: t(TIER_TIP_KEY[doc.tier]) })}
            >
              {t(TIER_KEY[doc.tier])}
            </span>
            <span style={mono}>{doc.path}</span>
          </div>
          <span style={hint}>
            {doc.tier === 'contract'
              ? t('skeletonTierHintContract')
              : doc.tier === 'optional'
                ? t('skeletonTierHintOptional')
                : t('skeletonTierHintCustom')}
            {doc.path === 'README.md' ? ` ${t('skeletonTitleTokenHint')}` : ''}
          </span>
          <span className="motai-sk-context" style={contextStrip}>
            <span style={contextLabel}>{t('skeletonContextLabel')}</span>
            <span>{contextLine(contextOf(doc.path), t)}</span>
          </span>
          {editing ? (
            <DocEditor
              value={draft}
              onChange={setDraft}
              onSave={() => void save()}
              onEscape={() => setEditing(false)}
            />
          ) : (
            <DocReader content={draft} autoLabel={t('docAutoLabel')} emptyText={t('docBlank')} t={t} />
          )}
          <div style={{ ...row, alignItems: 'center', flexWrap: 'wrap' }}>
            {doc.tier === 'custom' ? (
              <button
                style={{ ...linkButton, color: 'var(--mt-error)' }}
                disabled={busy}
                onClick={() => setConfirm('remove')}
              >
                {t('skeletonDelete')}
              </button>
            ) : (
              <span
                style={{ display: 'inline-flex' }}
                {...(doc.tier === 'contract'
                  ? tip.tip({ label: t('skeletonContractLocked'), multiline: true })
                  : {})}
              >
                <button
                  style={{
                    ...linkButton,
                    color: 'var(--mt-error)',
                    ...(doc.tier === 'contract' ? { pointerEvents: 'none' } : {}),
                  }}
                  disabled={busy || doc.tier === 'contract'}
                  onClick={() => setConfirm('remove')}
                >
                  {t('skeletonTurnOff')}
                </button>
              </span>
            )}
            {doc.tier !== 'custom' ? (
              <button style={linkButton} disabled={busy} onClick={() => void restore(doc.path)}>
                {t('skeletonRestoreBuiltin')}
              </button>
            ) : null}
            <span style={spacer} />
            {notice !== null ? <span style={hint}>{notice}</span> : null}
          </div>
        </div>
      ) : (
        <>
          <div style={{ ...hint, maxWidth: 720 }}>
            {t('skeletonHint')}{' '}
            <button
              className="motai-sk-help-open"
              style={linkButton}
              onClick={() => setHelp(true)}
            >
              <span className="motai-sk-help-mark" style={helpMark}>
                ?
              </span>
              {t('skeletonHelpOpen')}
            </button>
          </div>

          {/* Bulk actions sit above the list: with fourteen rows the footer copy was
              below the fold, and 「从书提取」 is the reason to open this page at all. */}
          <div style={{ ...row, alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={label}>{t('skeletonNewDoc')}</span>
            <select
              className="motai-sk-layer-picker"
              style={{ ...select, width: 128 }}
              value={newLayer}
              onChange={(event) => setNewLayer(event.currentTarget.value)}
            >
              {layerRows.map((layer) => (
                <option key={layer.id} value={layer.id}>
                  {layer.builtin
                    ? t(BUILTIN_GROUP_KEY[layer.id] ?? layer.id)
                    : (layer.title ?? layer.id)}
                </option>
              ))}
            </select>
            <button
              style={button}
              disabled={busy || listing === null}
              onClick={() => void create()}
            >
              {t('skeletonCreate')}
            </button>
            {(() => {
              const layerDisabled = busy || listing === null || customCount >= MAX_CUSTOM_LAYERS
              const layerLabel =
                customCount >= MAX_CUSTOM_LAYERS
                  ? t('skeletonLayerLimit').replace('{n}', String(MAX_CUSTOM_LAYERS))
                  : t('skeletonLayerNewHint')
              return (
                <span
                  style={{ display: 'inline-flex' }}
                  {...tip.tip({ label: layerLabel, multiline: true })}
                >
                  <button
                    className="motai-sk-new-layer"
                    style={{ ...button, ...(layerDisabled ? { pointerEvents: 'none' } : {}) }}
                    disabled={layerDisabled}
                    onClick={() => setLayerDialog('create')}
                  >
                    ＋ {t('skeletonLayerNew')}
                  </button>
                </span>
              )
            })()}
            <span style={{ flex: '0 0 26px' }} />
            <button
              style={linkButton}
              {...tip.tip({ label: t('skeletonExtractHint'), multiline: true })}
              onClick={() => setExtracting(true)}
            >
              {t('skeletonExtract')}
            </button>
            {listing?.source === 'custom' ? (
              <button style={linkButton} disabled={busy} onClick={() => setConfirm('reset')}>
                {t('skeletonReset')}
              </button>
            ) : null}
            <span style={spacer} />
            {notice !== null ? <span style={hint}>{notice}</span> : null}
          </div>

          <div style={card}>
            {listing === null ? (
              <span style={{ ...hint, padding: '10px 0' }}>{t('loading')}</span>
            ) : (
              groups.map((group) => (
                <React.Fragment key={group.id}>
                  <div className="motai-sk-group" style={groupHead}>
                    <span>{group.label}</span>
                    <span>{group.docs.length}</span>
                    {group.builtin ? null : (
                      <>
                        <span style={spacer} />
                        <span
                          style={{ display: 'inline-flex' }}
                          {...tip.tip({ label: t('skeletonLayerSettings') })}
                        >
                          <button
                            className="motai-sk-layer-actions"
                            style={{ ...linkButton, ...(busy ? { pointerEvents: 'none' } : {}) }}
                            disabled={busy}
                            onClick={() => setLayerDialog(group.id)}
                          >
                            ⋯
                          </button>
                        </span>
                      </>
                    )}
                  </div>
                  {group.hint.length > 0 ? (
                    <div className="motai-sk-layer-hint" style={{ ...hint, padding: '0 0 4px' }}>
                      {group.hint}
                    </div>
                  ) : null}
                  {group.docs.length === 0 ? (
                    <div className="motai-sk-empty" style={{ ...hint, padding: '2px 0 8px' }}>
                      {t('skeletonLayerEmpty')}
                    </div>
                  ) : (
                    group.docs.map((entry) => (
                      <div
                        key={entry.path}
                        className="motai-sk-row"
                        data-off={entry.enabled ? undefined : '1'}
                        style={entry.enabled ? docRowStyle : { ...docRowStyle, opacity: 0.5 }}
                      >
                        <button style={docOpen} onClick={() => void openDoc(entry.path)}>
                          <span>{shownTitle(entry.title, t('skeletonTitleToken'))}</span>
                          <span style={mono}>{entry.path}</span>
                        </button>
                        <span
                          className={`motai-sk-tier motai-sk-tier-${entry.tier}`}
                          style={badge(entry.tier)}
                          {...tip.tip({
                            label: t(TIER_KEY[entry.tier]),
                            hint: t(TIER_TIP_KEY[entry.tier]),
                          })}
                        >
                          {t(TIER_KEY[entry.tier])}
                        </span>
                        <span style={metaText}>
                          {entry.words}
                          {t('wordsUnit')}
                        </span>
                        {entry.enabled ? null : (
                          <button
                            style={linkButton}
                            disabled={busy}
                            onClick={() => void restore(entry.path)}
                          >
                            {t('skeletonRestore')}
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </React.Fragment>
              ))
            )}
          </div>
        </>
      )}

      {confirm === 'remove' && doc !== null ? (
        <ConfirmDialog
          ctx={ctx}
          title={doc.tier === 'custom' ? t('skeletonDeleteTitle') : t('skeletonTurnOffTitle')}
          body={doc.tier === 'custom' ? t('skeletonDeleteHint') : t('skeletonTurnOffHint')}
          subject={doc.title}
          confirm={doc.tier === 'custom' ? t('skeletonDelete') : t('skeletonTurnOff')}
          busy={busy}
          onCancel={() => setConfirm(null)}
          onConfirm={() => void remove()}
        />
      ) : null}

      {confirm === 'reset' ? (
        <ConfirmDialog
          ctx={ctx}
          title={t('skeletonResetTitle')}
          body={t('skeletonResetHint')}
          subject={t('skeletonResetSubject')}
          confirm={t('skeletonResetConfirm')}
          busy={busy}
          onCancel={() => setConfirm(null)}
          onConfirm={() => void reset()}
        />
      ) : null}

      {layerDialogOpen ? (
        <LayerDialog
          ctx={ctx}
          layer={
            editingLayer === null
              ? null
              : { id: editingLayer.id, title: editingLayer.title ?? editingLayer.id, hint: editingLayer.hint }
          }
          onClose={() => setLayerDialog(null)}
          onDone={(view, id, created) => {
            setLayerDialog(null)
            // Land on the new layer: its group is where the author adds documents.
            setNewLayer(id)
            setListing(view)
            setNotice(
              created
                ? t('skeletonLayerCreated').replace('{id}', id)
                : t('skeletonLayerUpdated').replace('{id}', id),
            )
            void loadList()
          }}
          {...(editingLayer === null
            ? {}
            : {
                onDelete: () => {
                  setLayerDelete(editingLayer)
                  setLayerDialog(null)
                },
              })}
          onError={onError}
        />
      ) : null}

      {layerDelete !== null ? (
        <ConfirmDialog
          ctx={ctx}
          title={t('skeletonLayerDeleteTitle')}
          body={t('skeletonLayerDeleteHint')}
          subject={layerDelete.id}
          confirm={t('skeletonLayerDelete')}
          busy={busy}
          onCancel={() => setLayerDelete(null)}
          onConfirm={() => void deleteLayer()}
        />
      ) : null}

      {extracting ? (
        <ExtractDialog
          ctx={ctx}
          onClose={() => setExtracting(false)}
          onApplied={() => {
            setExtracting(false)
            setNotice(t('skeletonExtractApplied'))
            void loadList()
          }}
          onError={onError}
        />
      ) : null}

      {help ? (
        <SkeletonHelpDialog
          ctx={ctx}
          docs={listing?.docs ?? []}
          onClose={() => setHelp(false)}
        />
      ) : null}

      {tip.node}
    </div>
  )
}

/* -------------------------------- dialogs -------------------------------- */

const dialogBody: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 10,
  width: 'min(520px, 100%)',
}

function ConfirmDialog({
  ctx,
  title,
  body,
  subject,
  confirm,
  busy,
  onCancel,
  onConfirm,
}: {
  ctx: ClientContext
  title: string
  body: string
  subject: string
  confirm: string
  busy: boolean
  onCancel: () => void
  onConfirm: () => void
}) {
  const t = useTranslate(ctx)
  const trapped = useFocusTrap<HTMLDivElement>(true, onCancel)
  return (
    <div
      style={dialogOverlay}
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) onCancel()
      }}
    >
      <div
        ref={trapped}
        style={{ ...dialogCard, ...dialogBody }}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <h2 style={dialogTitle}>{title}</h2>
        <span style={hint}>{body}</span>
        <span style={mono}>{subject}</span>
        <div style={row}>
          <span style={spacer} />
          <button style={button} disabled={busy} onClick={onCancel}>
            {t('cancel')}
          </button>
          <button style={primary} disabled={busy} onClick={onConfirm}>
            {busy ? t('loading') : confirm}
          </button>
        </div>
      </div>
    </div>
  )
}

/**
 * Extract a skeleton from an existing book: pick the book, pick how much of its text to
 * carry, look at the preview, then apply. The preview is the whole point — extraction
 * rewrites the library skeleton, so nothing is written until the list is on screen.
 */
function ExtractDialog({
  ctx,
  onClose,
  onApplied,
  onError,
}: {
  ctx: ClientContext
  onClose: () => void
  onApplied: () => void
  onError: (message: string) => void
}) {
  const t = useTranslate(ctx)
  const locale = useLocaleId(ctx)
  const [books, setBooks] = React.useState<BookListEntry[] | null>(null)
  const [bookId, setBookId] = React.useState('')
  const [mode, setMode] = React.useState<SkeletonExtractMode>('structure')
  const [preview, setPreview] = React.useState<SkeletonExtractView | null>(null)
  const [failure, setFailure] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)
  const trapped = useFocusTrap<HTMLDivElement>(true, onClose)

  React.useEffect(() => {
    let live = true
    void api
      .state()
      .then((state) => {
        if (!live) return
        setBooks(state.books)
        setBookId(state.lastBookId ?? state.books[0]?.id ?? '')
      })
      .catch((cause: unknown) => {
        if (!live) return
        setBooks([])
        setFailure(messageOf(cause))
      })
    return () => {
      live = false
    }
  }, [])

  const run = async (): Promise<void> => {
    if (bookId.length === 0) return
    setBusy(true)
    setFailure(null)
    try {
      setPreview(await api.extractSkeleton({ bookId, mode, locale }))
    } catch (cause) {
      setPreview(null)
      setFailure(messageOf(cause))
    } finally {
      setBusy(false)
    }
  }

  const apply = async (): Promise<void> => {
    if (preview === null) return
    setBusy(true)
    try {
      await api.applySkeleton({
        docs: preview.docs.map((entry) => ({ path: entry.path, content: entry.content })),
        locale,
      })
      onApplied()
    } catch (cause) {
      const message = messageOf(cause)
      setFailure(message)
      onError(message)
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
        style={{ ...dialogCard, width: 'min(620px, 100%)' }}
        role="dialog"
        aria-modal="true"
        aria-label={t('skeletonExtractTitle')}
      >
        <h2 style={dialogTitle}>{t('skeletonExtractTitle')}</h2>
        <span style={hint}>{t('skeletonExtractNote')}</span>
        <div style={{ ...row, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={label}>{t('skeletonExtractBook')}</span>
          <select
            style={{ ...select, maxWidth: 240 }}
            value={bookId}
            onChange={(event) => {
              setBookId(event.currentTarget.value)
              setPreview(null)
            }}
          >
            {books !== null && books.length === 0 ? (
              <option value="">{t('skeletonNoBooks')}</option>
            ) : null}
            {(books ?? []).map((book) => (
              <option key={book.id} value={book.id}>
                {book.title}
              </option>
            ))}
          </select>
          <span style={spacer} />
          <button style={button} disabled={busy || bookId.length === 0} onClick={() => void run()}>
            {busy && preview === null ? t('loading') : t('skeletonExtractRun')}
          </button>
        </div>

        <div style={{ ...row, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={label}>{t('skeletonExtractMode')}</span>
          <label style={{ ...hint, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <input
              type="radio"
              checked={mode === 'structure'}
              onChange={() => {
                setMode('structure')
                setPreview(null)
              }}
            />
            {t('skeletonExtractStructure')}
          </label>
          <label style={{ ...hint, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <input
              type="radio"
              checked={mode === 'content'}
              onChange={() => {
                setMode('content')
                setPreview(null)
              }}
            />
            {t('skeletonExtractContent')}
          </label>
        </div>
        <span style={hint}>
          {mode === 'structure' ? t('skeletonExtractStructureHint') : t('skeletonExtractContentHint')}
        </span>

        {failure !== null ? (
          <span style={{ ...hint, color: 'var(--mt-error)' }}>{failure}</span>
        ) : null}

        {preview !== null ? (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              maxHeight: 250,
              overflowY: 'auto',
              border: '1px solid var(--mt-line)',
              borderRadius: 10,
              padding: '2px 10px',
            }}
          >
            {preview.docs.length === 0 ? (
              <span style={{ ...hint, padding: '8px 0' }}>{t('skeletonExtractEmpty')}</span>
            ) : (
              preview.docs.map((entry) => (
                <div key={entry.path} style={docRowStyle}>
                  <span style={{ ...mono, flex: '1 1 auto', color: 'var(--mt-text-2)' }}>
                    {entry.path}
                  </span>
                  <span style={badge(entry.action === 'create' ? 'custom' : 'optional')}>
                    {t(entry.action === 'create' ? 'skeletonExtractCreate' : 'skeletonExtractUpdate')}
                  </span>
                  <span style={metaText}>
                    {entry.words}
                    {t('wordsUnit')}
                  </span>
                </div>
              ))
            )}
          </div>
        ) : null}

        <div style={row}>
          <span style={spacer} />
          <button style={button} disabled={busy} onClick={onClose}>
            {t('cancel')}
          </button>
          <button style={primary} disabled={busy || preview === null} onClick={() => void apply()}>
            {busy && preview !== null ? t('loading') : t('skeletonExtractApply')}
          </button>
        </div>
      </div>
    </div>
  )
}

/**
 * Create a layer, or rename one and reword its hint.
 *
 * Creating writes three things — the directory, its `_layer.json`, and one starter
 * document — because a layer with no Markdown is a directory nothing lists. Renaming only
 * touches the declaration: the directory name is the layer id, and every path a book or
 * the agent holds points at it.
 */
function LayerDialog({
  ctx,
  layer,
  onClose,
  onDone,
  onDelete,
  onError,
}: {
  ctx: ClientContext
  /** `null` creates; otherwise this layer's declaration is edited. */
  layer: { id: string; title: string; hint: string } | null
  onClose: () => void
  onDone: (view: SkeletonView, id: string, created: boolean) => void
  onDelete?: () => void
  onError: (message: string) => void
}) {
  const t = useTranslate(ctx)
  const locale = useLocaleId(ctx)
  const creating = layer === null
  const [id, setId] = React.useState(layer?.id ?? '')
  const [title, setTitle] = React.useState(layer?.title ?? '')
  const [purpose, setPurpose] = React.useState(layer?.hint ?? '')
  const [busy, setBusy] = React.useState(false)
  const [problem, setProblem] = React.useState<string | null>(null)
  const trapped = useFocusTrap<HTMLDivElement>(true, onClose)

  const submit = async (): Promise<void> => {
    const clean = id.trim()
    if (creating) {
      if (!LAYER_SLUG.test(clean)) {
        setProblem(t('skeletonLayerInvalidId'))
        return
      }
      if (LAYER_RESERVED.includes(clean)) {
        setProblem(t('skeletonLayerReserved'))
        return
      }
    }
    setBusy(true)
    setProblem(null)
    try {
      const next = creating
        ? await api.createSkeletonLayer({
            id: clean,
            title: title.trim().length > 0 ? title.trim() : clean,
            hint: purpose,
            locale,
          })
        : await api.updateSkeletonLayer({ id: layer.id, title, hint: purpose, locale })
      onDone(next, creating ? clean : layer.id, creating)
    } catch (cause) {
      setProblem(messageOf(cause))
      onError(messageOf(cause))
    } finally {
      setBusy(false)
    }
  }

  const heading = creating ? t('skeletonLayerNewTitle') : t('skeletonLayerEditTitle')

  return (
    <div
      style={dialogOverlay}
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) onClose()
      }}
    >
      <div
        ref={trapped}
        style={{ ...dialogCard, ...dialogBody }}
        role="dialog"
        aria-modal="true"
        aria-label={heading}
      >
        <h2 style={dialogTitle}>{heading}</h2>
        <span style={hint}>
          {creating ? t('skeletonLayerNewHint') : t('skeletonLayerEditHint')}
        </span>
        <label style={label}>{t('skeletonLayerDir')}</label>
        <input
          className="motai-layer-dir"
          style={{ ...input, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}
          value={id}
          disabled={!creating}
          placeholder="research"
          onChange={(event) => {
            setId(event.currentTarget.value.toLowerCase().trim())
            setProblem(null)
          }}
        />
        <span style={hint}>
          {creating ? t('skeletonLayerDirHint') : t('skeletonLayerDirFixed')}
        </span>
        <label style={label}>{t('skeletonLayerName')}</label>
        <input
          className="motai-layer-name"
          style={input}
          value={title}
          maxLength={24}
          placeholder={t('skeletonLayerNamePlaceholder')}
          onChange={(event) => setTitle(event.currentTarget.value)}
        />
        <label style={label}>{t('skeletonLayerPurpose')}</label>
        <textarea
          className="motai-layer-purpose"
          style={{ ...textarea, minHeight: 54 }}
          value={purpose}
          maxLength={120}
          placeholder={t('skeletonLayerPurposePlaceholder')}
          onChange={(event) => setPurpose(event.currentTarget.value)}
        />
        {problem !== null ? (
          <span style={{ ...hint, color: 'var(--mt-error)' }}>{problem}</span>
        ) : null}
        <div style={{ ...row, alignItems: 'center' }}>
          {onDelete !== undefined ? (
            <button
              className="motai-layer-delete"
              style={{ ...linkButton, color: 'var(--mt-error)' }}
              disabled={busy}
              onClick={onDelete}
            >
              {t('skeletonLayerDelete')}
            </button>
          ) : null}
          <span style={spacer} />
          <button style={button} disabled={busy} onClick={onClose}>
            {t('cancel')}
          </button>
          <button style={primary} disabled={busy} onClick={() => void submit()}>
            {busy ? t('loading') : creating ? t('skeletonLayerCreate') : t('save')}
          </button>
        </div>
      </div>
    </div>
  )
}

/* ------------------------------ the help card ----------------------------- */

/** 「写作时」那一行：详情页里紧跟着 tier 说明。 */
const contextStrip: React.CSSProperties = {
  display: 'flex',
  alignItems: 'baseline',
  gap: 8,
  padding: '6px 10px',
  borderRadius: 8,
  background: 'var(--mt-surface-2)',
  color: 'var(--mt-text-2)',
  fontSize: uiFont(11.5),
  lineHeight: 1.7,
}
const contextLabel: React.CSSProperties = {
  flex: '0 0 auto',
  color: 'var(--mt-text-3)',
  fontSize: uiFont(10.5),
  letterSpacing: '0.06em',
}
const helpMark: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: 14,
  height: 14,
  marginRight: 5,
  borderRadius: '50%',
  border: '1px solid var(--mt-accent-line)',
  color: 'var(--mt-accent)',
  fontSize: uiFont(9.5),
  lineHeight: 1,
  verticalAlign: '-1px',
}

/**
 * 「写作时」的句子：开头 / 结尾各带多少字，或者按需 / 不进。
 * 数字来自 `core/context-map.ts`，和 host 的 prompt 预算是同一组数。
 */
function contextLine(
  context: { mode: ContextMode; chars?: number },
  t: (key: string) => string,
): string {
  if (context.mode === 'head' || context.mode === 'tail') {
    const key = context.mode === 'head' ? 'skeletonContextHead' : 'skeletonContextTail'
    return t(key).replace('{n}', String(context.chars ?? 0))
  }
  return context.mode === 'none' ? t('skeletonContextNone') : t('skeletonContextDemand')
}

/** The 说明 dialog: what the skeleton is, what the three tiers mean, how docs reach the prompt. */
function SkeletonHelpDialog({
  ctx,
  docs,
  onClose,
}: {
  ctx: ClientContext
  /** The current listing, used only to name the documents the way the list does. */
  docs: readonly SkeletonDocRef[]
  onClose: () => void
}) {
  const t = useTranslate(ctx)
  const trapped = useFocusTrap<HTMLDivElement>(true, onClose)
  const titles = new Map(docs.map((entry) => [entry.path, entry.title]))
  const nameOf = (path: string): string => {
    const title = titles.get(path)
    if (title !== undefined) return title
    if (path === 'README.md') return t('skeletonHelpReadme')
    if (path === 'chapters/_template.md') return t('skeletonHelpChapters')
    return path
  }
  const entries = Object.entries(CONTEXT_DOCS).map(([path, context]) => ({ path, context }))
  const head = entries.filter((entry) => entry.context.mode === 'head')
  const tail = entries.filter((entry) => entry.context.mode === 'tail')
  const demand = entries.filter((entry) => entry.context.mode === 'on-demand')
  const none = entries.filter((entry) => entry.context.mode === 'none')
  const rowOf = (entry: { path: string; context: { mode: string; chars?: number } }): React.ReactElement => (
    <div key={entry.path} className="motai-sk-help-doc" style={helpDocRow}>
      <span style={helpDocName}>{nameOf(entry.path)}</span>
      <span style={{ ...mono, ...helpDocPath }}>{entry.path}</span>
      {entry.path === 'world/style.md' ? (
        <span style={{ ...helpStyleNote }}>{t('skeletonHelpStyleNote')}</span>
      ) : null}
      <span style={helpDocPos}>
        {entry.context.mode === 'head'
          ? t('skeletonHelpHead')
          : entry.context.mode === 'tail'
            ? t('skeletonHelpTail')
            : ''}
      </span>
    </div>
  )

  return (
    <div
      style={dialogOverlay}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        ref={trapped}
        className="motai-sk-help"
        style={{ ...dialogCard, width: 'min(580px, 100%)', minWidth: 0, gap: 14 }}
        role="dialog"
        aria-modal="true"
        aria-label={t('skeletonHelpTitle')}
      >
        <h2 style={dialogTitle}>{t('skeletonHelpTitle')}</h2>

        <div style={helpSection}>
          <div style={helpLabel}>{t('skeletonHelpWhat')}</div>
          <p style={helpBody}>{t('skeletonHelpWhatBody')}</p>
        </div>

        <div style={helpSection}>
          <div style={helpLabel}>{t('skeletonHelpTiers')}</div>
          <div style={helpTiers}>
            <span style={badge('contract')}>{t('skeletonTierContract')}</span>
            <span style={helpTierText}>{t('skeletonHelpContractBody')}</span>
            <span style={badge('optional')}>{t('skeletonTierOptional')}</span>
            <span style={helpTierText}>{t('skeletonHelpOptionalBody')}</span>
            <span style={badge('custom')}>{t('skeletonTierCustom')}</span>
            <span style={helpTierText}>{t('skeletonHelpCustomBody')}</span>
          </div>
          <p style={helpNote}>{t('skeletonHelpTierNote')}</p>
        </div>

        <div style={helpSection}>
          <div style={helpLabel}>{t('skeletonHelpContext')}</div>
          <div style={helpGroupHead}>
            <span style={helpChip('on')}>{t('skeletonHelpEvery')}</span>
            <span style={helpNote}>{t('skeletonHelpEveryHint')}</span>
          </div>
          <div className="motai-sk-help-grid" style={helpGrid}>
            <div>{head.map(rowOf)}</div>
            <div>{tail.map(rowOf)}</div>
          </div>

          <div style={{ ...helpGroupHead, marginTop: 10 }}>
            <span style={helpChip('demand')}>{t('skeletonHelpDemand')}</span>
            <span style={helpNote}>{t('skeletonHelpDemandHint')}</span>
          </div>
          <div>{demand.map(rowOf)}</div>
          <div style={helpDocRow}>
            <span style={helpDocName}>{t('skeletonHelpCustomLayer')}</span>
            <span style={helpDocPos} />
          </div>

          <div style={{ ...helpGroupHead, marginTop: 10 }}>
            <span style={helpChip('none')}>{t('skeletonHelpNone')}</span>
            <span style={helpNote}>{t('skeletonHelpNoneHint')}</span>
          </div>
          <div>{none.map(rowOf)}</div>
        </div>

        <p style={{ ...helpNote, margin: 0 }}>{t('skeletonHelpFootnote')}</p>

        <div style={row}>
          <span style={spacer} />
          <button className="motai-sk-help-close" style={primary} onClick={onClose}>
            {t('skeletonHelpClose')}
          </button>
        </div>
      </div>
    </div>
  )
}

const helpSection: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 6 }
const helpLabel: React.CSSProperties = {
  fontSize: uiFont(11),
  letterSpacing: '0.14em',
  color: 'var(--mt-text-3)',
}
const helpBody: React.CSSProperties = {
  margin: 0,
  fontSize: uiFont(12.5),
  lineHeight: 1.8,
  color: 'var(--mt-text-2)',
}
const helpNote: React.CSSProperties = {
  margin: 0,
  fontSize: uiFont(11.5),
  lineHeight: 1.7,
  color: 'var(--mt-text-3)',
}
const helpTiers: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'auto minmax(0, 1fr)',
  gap: '7px 10px',
  alignItems: 'start',
}
const helpTierText: React.CSSProperties = {
  fontSize: uiFont(12.5),
  lineHeight: 1.65,
  color: 'var(--mt-text-2)',
}
const helpGroupHead: React.CSSProperties = {
  display: 'flex',
  alignItems: 'baseline',
  gap: 8,
  flexWrap: 'wrap',
  marginBottom: 4,
}
// `auto-fit` so a narrow panel gets one column instead of two cramped ones.
const helpGrid: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
  gap: '0 18px',
}
const helpDocRow: React.CSSProperties = {
  display: 'flex',
  alignItems: 'baseline',
  gap: 6,
  padding: '4px 0',
  borderBottom: '1px dotted var(--mt-line)',
  fontSize: uiFont(12),
  minWidth: 0,
}
const helpDocName: React.CSSProperties = {
  flex: '0 0 auto',
  maxWidth: '100%',
}
/** The path is the one part that may be cut: a narrow panel keeps the title and position. */
const helpDocPath: React.CSSProperties = {
  flex: '1 1 auto',
  minWidth: 0,
  overflow: 'hidden',
  whiteSpace: 'nowrap',
  textOverflow: 'ellipsis',
  color: 'var(--mt-text-3)',
  fontSize: uiFont(11),
}
const helpDocPos: React.CSSProperties = {
  flex: '0 0 auto',
  marginLeft: 'auto',
  color: 'var(--mt-text-3)',
  fontSize: uiFont(11),
}
const helpStyleNote: React.CSSProperties = {
  flex: '0 0 auto',
  color: 'var(--mt-accent)',
  fontSize: uiFont(11),
}
const helpChip = (kind: 'on' | 'demand' | 'none'): React.CSSProperties =>
  kind === 'on'
    ? {
        padding: '1px 7px',
        borderRadius: 999,
        background: 'var(--mt-surface-2)',
        color: 'var(--mt-text-2)',
        fontSize: uiFont(10.5),
      }
    : {
        padding: '1px 7px',
        borderRadius: 999,
        border: `1px ${kind === 'none' ? 'dashed' : 'solid'} var(--mt-line-2)`,
        color: 'var(--mt-text-3)',
        fontSize: uiFont(10.5),
      }
