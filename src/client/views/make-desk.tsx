/**
 * 制作台（P0–P2）：左树 · 中间序列 · 右详情。
 *
 * 三种形态共用这一套骨架，差异全部收敛到 `profile` 声明的字段与列上——加第四种
 * 形态只需要 `profiles.ts` 里多一个对象，这里不用改。
 *
 * 这一版只做视频形态的"看懂 + 改得动"：表格式浏览、条目编辑、资产库只读、出片列表。
 * 派发与队列是 P2 的下一个提交。
 */
import * as React from 'react'
import type {
  AssetCard,
  ProdItem,
  ProductionEntry,
  PromptDoc,
  StaleReport,
  TakeMeta,
} from '../../core/types'
import { getProfile, type Profile, type ProfileField } from '../../core/profiles'
import { api, messageOf } from '../api'
import { useTranslate, type ClientContext } from '../ctx'
import { readMemory, remember } from '../memo'
import { PROD_CSS } from './storyboard-css'

export interface MakeDeskProps {
  ctx: ClientContext
  bookId: string
  onError: (message: string) => void
}

type Tab = 'edit' | 'assets' | 'prompt' | 'takes'

interface Draft {
  title: string
  fields: Record<string, string>
  body: string
  status: 'draft' | 'approved'
  etag?: string
}

function draftOf(item: ProdItem): Draft {
  return {
    title: item.title,
    fields: { ...item.fields },
    body: item.body,
    status: item.status,
    ...(item.etag === undefined ? {} : { etag: item.etag }),
  }
}

function parentOf(path: string): string {
  return path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : ''
}

function shotNumber(path: string): string {
  const file = path.slice(path.lastIndexOf('/') + 1)
  const parts = file.split('-')
  return parts.length > 1 ? parts[1] ?? '' : ''
}

function firstLine(body: string): string {
  const line = body.split('\n').find((row) => row.trim().length > 0) ?? ''
  return line.trim().slice(0, 80)
}

export function MakeDesk({ ctx, bookId, onError }: MakeDeskProps): React.JSX.Element {
  const t = useTranslate(ctx)
  const memory = React.useMemo(() => readMemory(), [])
  const restored = memory.bookId === bookId ? memory.productionId : undefined

  const [productions, setProductions] = React.useState<ProductionEntry[]>([])
  const [prodId, setProdId] = React.useState<string | null>(restored ?? null)
  const [items, setItems] = React.useState<ProdItem[]>([])
  const [stale, setStale] = React.useState<StaleReport | null>(null)
  const [selected, setSelected] = React.useState<string | null>(null)
  const [draft, setDraft] = React.useState<Draft | null>(null)
  const [tab, setTab] = React.useState<Tab>('edit')
  const [assets, setAssets] = React.useState<AssetCard[]>([])
  const [prompt, setPrompt] = React.useState<PromptDoc | null>(null)
  const [takes, setTakes] = React.useState<TakeMeta[]>([])
  const [busy, setBusy] = React.useState(false)
  const [notice, setNotice] = React.useState<string | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [creating, setCreating] = React.useState(false)
  const [newTitle, setNewTitle] = React.useState('')
  const [newProfile, setNewProfile] = React.useState<string>('video')
  const [assetsOpen, setAssetsOpen] = React.useState(false)

  const production = productions.find((entry) => entry.id === prodId) ?? null
  const profile: Profile | null = production?.meta ? getProfile(production.meta.profile) : null

  /* -------------------------------- loading -------------------------------- */

  const loadProductions = React.useCallback(async (): Promise<void> => {
    try {
      const list = await api.prodList(bookId)
      setProductions(list)
      setProdId((current) => {
        if (current && list.some((entry) => entry.id === current)) return current
        return list.find((entry) => entry.meta)?.id ?? null
      })
    } catch (cause) {
      onError(messageOf(cause))
    } finally {
      setLoading(false)
    }
  }, [bookId, onError])

  const loadItems = React.useCallback(
    async (id: string): Promise<void> => {
      try {
        const [nextItems, nextStale] = await Promise.all([
          api.prodItems(bookId, id),
          api.prodStale(bookId, id).catch(() => null),
        ])
        setItems(nextItems)
        setStale(nextStale)
        setSelected((current) =>
          current && nextItems.some((item) => item.path === current)
            ? current
            : (nextItems[0]?.path ?? null),
        )
      } catch (cause) {
        onError(messageOf(cause))
      }
    },
    [bookId, onError],
  )

  React.useEffect(() => {
    void loadProductions()
  }, [loadProductions])

  React.useEffect(() => {
    if (prodId === null) {
      setItems([])
      setSelected(null)
      return
    }
    remember({ productionId: prodId })
    void loadItems(prodId)
  }, [prodId, loadItems])

  const loadAssets = React.useCallback(async (): Promise<void> => {
    try {
      setAssets(await api.prodAssets(bookId))
    } catch (cause) {
      onError(messageOf(cause))
    }
  }, [bookId, onError])

  React.useEffect(() => {
    if (assetsOpen) void loadAssets()
  }, [assetsOpen, loadAssets])

  /* 选中的条目：草稿、渲染单、出片一起换。 */
  const current = items.find((item) => item.path === selected) ?? null
  React.useEffect(() => {
    setDraft(current ? draftOf(current) : null)
  }, [current?.path, current?.etag])

  React.useEffect(() => {
    if (prodId === null || selected === null) {
      setPrompt(null)
      setTakes([])
      return
    }
    let alive = true
    void api
      .prodPrompt(bookId, prodId, selected)
      .then((next) => {
        if (alive) setPrompt(next)
      })
      .catch(() => setPrompt(null))
    void api
      .prodTakes(bookId, prodId, selected)
      .then((next) => {
        if (alive) setTakes(next)
      })
      .catch(() => setTakes([]))
    return () => {
      alive = false
    }
  }, [bookId, prodId, selected])

  /* -------------------------------- actions -------------------------------- */

  const createProduction = async (): Promise<void> => {
    const title = newTitle.trim()
    if (title.length === 0) return
    setBusy(true)
    try {
      const meta = await api.prodCreate({ bookId, title, profile: newProfile })
      setCreating(false)
      setNewTitle('')
      await loadProductions()
      setProdId(meta.id)
    } catch (cause) {
      onError(messageOf(cause))
    } finally {
      setBusy(false)
    }
  }

  const save = async (): Promise<void> => {
    if (prodId === null || draft === null || current === null) return
    setBusy(true)
    try {
      await api.prodItemSave({
        bookId,
        productionId: prodId,
        path: current.path,
        title: draft.title,
        fields: draft.fields,
        body: draft.body,
        status: draft.status,
        ...(draft.etag === undefined ? {} : { etag: draft.etag }),
      })
      setNotice(t('prodSaved'))
      await loadItems(prodId)
    } catch (cause) {
      onError(messageOf(cause))
    } finally {
      setBusy(false)
    }
  }

  const addItem = async (parent: string): Promise<void> => {
    if (prodId === null) return
    setBusy(true)
    try {
      const item = await api.prodItemCreate({
        bookId,
        productionId: prodId,
        parent,
        title: t('prodUntitled'),
      })
      await loadItems(prodId)
      setSelected(item.path)
    } catch (cause) {
      onError(messageOf(cause))
    } finally {
      setBusy(false)
    }
  }

  const removeItem = async (): Promise<void> => {
    if (prodId === null || current === null) return
    if (!window.confirm(t('prodDeleteConfirm'))) return
    setBusy(true)
    try {
      await api.prodItemDelete({ bookId, productionId: prodId, path: current.path })
      await loadItems(prodId)
    } catch (cause) {
      onError(messageOf(cause))
    } finally {
      setBusy(false)
    }
  }

  const move = async (delta: number): Promise<void> => {
    if (prodId === null || current === null) return
    const siblings = items.filter((item) => parentOf(item.path) === parentOf(current.path))
    const position = siblings.findIndex((item) => item.path === current.path)
    const to = position + delta + 1
    if (to < 1 || to > siblings.length) return
    setBusy(true)
    try {
      await api.prodItemMove({ bookId, productionId: prodId, path: current.path, to })
      await loadItems(prodId)
      setSelected(
        siblings
          .map((item, index) => (index === position ? siblings[position + delta] : item))
          .find((item) => item !== undefined)?.path ?? current.path,
      )
    } catch (cause) {
      onError(messageOf(cause))
    } finally {
      setBusy(false)
    }
  }

  const editField = (field: ProfileField, value: string): void => {
    setDraft((currentDraft) =>
      currentDraft === null
        ? currentDraft
        : { ...currentDraft, fields: { ...currentDraft.fields, [field.key]: value } },
    )
  }

  /* -------------------------------- render --------------------------------- */

  const groups = React.useMemo(() => {
    const map = new Map<string, ProdItem[]>()
    for (const item of items) {
      const dir = parentOf(item.path) || '.'
      const list = map.get(dir) ?? []
      list.push(item)
      map.set(dir, list)
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b))
  }, [items])

  const approved = items.filter((item) => item.status === 'approved').length
  const staleCount = stale === null ? 0 : Object.values(stale.items).filter(Boolean).length
  const columns = profile ? profile.fields.filter((field) => profile.columns.includes(field.key)) : []
  const counts = t('prodCounts')
    .replace('{total}', String(items.length))
    .replace('{approved}', String(approved))
    .replace('{stale}', String(staleCount))

  return (
    <div className="pr-root">
      <style>{PROD_CSS}</style>

      <div className="pr-bar">
        <select
          value={prodId ?? ''}
          onChange={(event) => setProdId(event.target.value || null)}
          aria-label={t('prodSelect')}
        >
          {productions.length === 0 ? <option value="">{t('prodEmpty')}</option> : null}
          {productions.map((entry) => (
            <option key={entry.id} value={entry.id}>
              {entry.meta?.title ?? `${entry.id}（${t('prodUnreadable')}）`}
            </option>
          ))}
        </select>
        <button className="pr-btn" onClick={() => setCreating(true)}>
          ＋ {t('prodNew')}
        </button>
        {profile ? <span className="pr-counts">{counts}</span> : null}
        <span style={{ flex: 1 }} />
        <button className="pr-btn" onClick={() => setAssetsOpen(true)}>
          {t('prodAssets')}
        </button>
      </div>

      {loading ? <div className="pr-empty">{t('prodLoading')}</div> : null}

      {!loading && prodId === null ? (
        <div className="pr-empty">
          <div>{t('prodEmpty')}</div>
          <div className="pr-note" style={{ marginTop: 6 }}>
            {t('prodEmptyHint')}
          </div>
        </div>
      ) : null}

      {prodId !== null ? (
        <div className="pr-cols">
          <div className="pr-tree">
            {groups.map(([dir, groupItems]) => (
              <React.Fragment key={dir}>
                <div className="pr-dir">
                  {dir === '.' ? t('prodRoot') : dir}
                  <button
                    className="pr-btn"
                    style={{ float: 'right', padding: '0 6px', marginTop: -2 }}
                    title={t('prodNewItem')}
                    onClick={() => void addItem(dir === '.' ? '' : dir)}
                  >
                    ＋
                  </button>
                </div>
                {groupItems.map((item) => {
                  const isStale = stale?.items[item.path] === true
                  const dot = isStale ? 'warn' : item.status === 'approved' ? 'ok' : 'idle'
                  return (
                    <button
                      key={item.path}
                      className={`pr-item${item.path === selected ? ' on' : ''}`}
                      onClick={() => setSelected(item.path)}
                    >
                      <span className={`pr-dot ${dot}`} />
                      <span
                        style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                      >
                        {shotNumber(item.path) || '—'} {item.title}
                      </span>
                    </button>
                  )
                })}
              </React.Fragment>
            ))}
            {items.length === 0 ? (
              <div className="pr-empty">
                {t('prodNoItems')}
                <div style={{ marginTop: 8 }}>
                  <button className="pr-btn" onClick={() => void addItem('')}>
                    ＋ {t('prodNewItem')}
                  </button>
                </div>
              </div>
            ) : null}
          </div>

          <div className="pr-mid">
            <div
              className="pr-thead"
              style={{ ['--pr-cols' as string]: String(Math.max(columns.length, 1)) }}
            >
              <span>{t('prodColNo')}</span>
              {columns.map((field) => (
                <span key={field.key}>{field.label}</span>
              ))}
              <span>{t('prodColFrame')}</span>
              <span />
            </div>
            {items.map((item) => {
              const isStale = stale?.items[item.path] === true
              const dot = isStale ? 'warn' : item.status === 'approved' ? 'ok' : 'idle'
              return (
                <div
                  key={item.path}
                  className={`pr-tr${item.path === selected ? ' on' : ''}`}
                  style={{ ['--pr-cols' as string]: String(Math.max(columns.length, 1)) }}
                  onClick={() => setSelected(item.path)}
                >
                  <span className="pr-no">{shotNumber(item.path)}</span>
                  {columns.map((field) => (
                    <span key={field.key}>{item.fields[field.key] ?? ''}</span>
                  ))}
                  <span className="pr-shot">{firstLine(item.body) || item.title}</span>
                  <span className={`pr-dot ${dot}`} />
                </div>
              )
            })}
          </div>

          <div className="pr-side">
            <div className="pr-tabs">
              {(['edit', 'assets', 'prompt', 'takes'] as const).map((key) => (
                <button
                  key={key}
                  className={tab === key ? 'on' : ''}
                  onClick={() => setTab(key)}
                >
                  {t(
                    key === 'edit'
                      ? 'prodTabEdit'
                      : key === 'assets'
                        ? 'prodTabAssets'
                        : key === 'prompt'
                          ? 'prodTabPrompt'
                          : 'prodTabTakes',
                  )}
                </button>
              ))}
            </div>

            <div className="pr-body">
              {draft === null ? (
                <div className="pr-note">{t('prodSelectOne')}</div>
              ) : tab === 'edit' ? (
                <>
                  {stale?.items[current?.path ?? ''] === true ? (
                    <div className="pr-note pr-warn" style={{ marginBottom: 8 }}>
                      {t('prodStaleItem')}
                    </div>
                  ) : null}
                  <div className="pr-label">{t('prodFieldTitle')}</div>
                  <input
                    value={draft.title}
                    onChange={(event) =>
                      setDraft((next) =>
                        next === null ? next : { ...next, title: event.target.value },
                      )
                    }
                  />
                  {profile?.fields.map((field) => (
                    <React.Fragment key={field.key}>
                      <div className="pr-label">{field.label}</div>
                      {field.kind === 'enum' ? (
                        <select
                          value={draft.fields[field.key] ?? ''}
                          onChange={(event) => editField(field, event.target.value)}
                        >
                          {(field.options ?? []).map((option) => (
                            <option key={option} value={option}>
                              {option}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          value={draft.fields[field.key] ?? ''}
                          onChange={(event) => editField(field, event.target.value)}
                        />
                      )}
                    </React.Fragment>
                  ))}
                  <div className="pr-label">{t('prodFieldBody')}</div>
                  <textarea
                    value={draft.body}
                    onChange={(event) =>
                      setDraft((next) =>
                        next === null ? next : { ...next, body: event.target.value },
                      )
                    }
                  />
                  <div className="pr-actions">
                    <button className="pr-btn pri" disabled={busy} onClick={() => void save()}>
                      {t('prodSave')}
                    </button>
                    <button
                      className="pr-btn"
                      disabled={busy}
                      onClick={() =>
                        setDraft((next) =>
                          next === null
                            ? next
                            : { ...next, status: next.status === 'approved' ? 'draft' : 'approved' },
                        )
                      }
                    >
                      {draft.status === 'approved' ? t('prodStatusDraft') : t('prodStatusApproved')}
                    </button>
                    <button className="pr-btn" disabled={busy} onClick={() => void move(-1)}>
                      ↑
                    </button>
                    <button className="pr-btn" disabled={busy} onClick={() => void move(1)}>
                      ↓
                    </button>
                    <button className="pr-btn" disabled={busy} onClick={() => void removeItem()}>
                      {t('prodDelete')}
                    </button>
                  </div>
                  {notice ? <div className="pr-note" style={{ marginTop: 6 }}>{notice}</div> : null}
                </>
              ) : tab === 'assets' ? (
                <>
                  <div className="pr-label">{t('prodTabAssets')}</div>
                  <div className="pr-chips">
                    {(current?.fields.assets ?? '')
                      .split(/[,，]/)
                      .map((part) => part.trim())
                      .filter((part) => part.length > 0)
                      .map((id) => (
                        <span key={id} className="pr-chip">
                          @{id}
                        </span>
                      ))}
                  </div>
                  {(current?.fields.assets ?? '').trim().length === 0 ? (
                    <div className="pr-note">{t('prodNoAssets')}</div>
                  ) : null}
                </>
              ) : tab === 'prompt' ? (
                <>
                  <div className="pr-label">{t('prodTabPrompt')}</div>
                  {prompt === null ? (
                    <div className="pr-note">{t('prodNoPrompt')}</div>
                  ) : (
                    <textarea readOnly value={prompt.text} style={{ minHeight: 180 }} />
                  )}
                  {stale?.prompts[current?.path ?? ''] === true ? (
                    <div className="pr-note pr-warn" style={{ marginTop: 6 }}>
                      {t('prodStalePrompt')}
                    </div>
                  ) : null}
                </>
              ) : (
                <>
                  <div className="pr-label">{t('prodTabTakes')}</div>
                  {takes.length === 0 ? (
                    <div className="pr-note">{t('prodNoTakes')}</div>
                  ) : (
                    takes.map((take) => (
                      <div key={take.take} className="pr-card" style={{ marginBottom: 6 }}>
                        <div className="pr-name">
                          {take.take} · {take.model ?? take.executor}
                        </div>
                        <div className="pr-sub">
                          {take.error ? take.error.code : `${Math.round((take.ms ?? 0) / 1000)}s`}
                          {typeof take.cost === 'number' ? ` · ￥${take.cost.toFixed(2)}` : ''}
                        </div>
                      </div>
                    ))
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      ) : null}

      {creating ? (
        <div className="pr-sheet" onClick={() => setCreating(false)}>
          <div className="pr-panel" onClick={(event) => event.stopPropagation()}>
            <div className="pr-label">{t('prodTitleLabel')}</div>
            <input
              autoFocus
              value={newTitle}
              onChange={(event) => setNewTitle(event.target.value)}
              placeholder={t('prodTitlePlaceholder')}
            />
            <div className="pr-label">{t('prodProfileLabel')}</div>
            <select value={newProfile} onChange={(event) => setNewProfile(event.target.value)}>
              <option value="video">{t('prodProfileVideo')}</option>
              <option value="audiobook">{t('prodProfileAudiobook')}</option>
              <option value="picturebook">{t('prodProfilePicturebook')}</option>
            </select>
            <div className="pr-actions">
              <button className="pr-btn pri" disabled={busy} onClick={() => void createProduction()}>
                {t('prodCreate')}
              </button>
              <button className="pr-btn" onClick={() => setCreating(false)}>
                {t('cancel')}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {assetsOpen ? (
        <div className="pr-sheet" onClick={() => setAssetsOpen(false)}>
          <div className="pr-panel" onClick={(event) => event.stopPropagation()}>
            <div className="pr-label">{t('prodAssets')}</div>
            <div className="pr-note" style={{ marginBottom: 10 }}>
              {t('prodAssetsHint')}
            </div>
            {assets.length === 0 ? (
              <div className="pr-note">{t('prodAssetsEmpty')}</div>
            ) : (
              <div className="pr-grid">
                {assets.map((asset) => (
                  <div key={asset.id} className="pr-card">
                    <div className="pr-thumb" />
                    <div className="pr-name">{asset.title}</div>
                    <div className="pr-sub">
                      {t('prodUsage').replace('{n}', String(asset.usage ?? 0))}
                      {asset.status !== 'ready' ? ` · ${t('prodAssetIncomplete')}` : ''}
                    </div>
                  </div>
                ))}
              </div>
            )}
            <div className="pr-actions">
              <button className="pr-btn" onClick={() => setAssetsOpen(false)}>
                {t('prodClose')}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
