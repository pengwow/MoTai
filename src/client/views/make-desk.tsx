/**
 * 制作台（P0–P2）：页签行 · 统计行 · 左树 · 分镜表 · 右栏详情。
 *
 * 版式照设计稿 §6.2 的那张原型：顶行是「写作 / 制作」页签加当前形态的控件，第二行
 * 是进度统计，下面三栏。三种形态共用这一套骨架，差异全部收敛到 `profile` 声明的
 * 字段与列上——加第四种形态只需要 `profiles.ts` 里多一个对象。
 *
 * 这一版只做视频形态的"看懂 + 改得动"：表格里直接改景别/运镜/时长，右栏写正文、
 * 看资产与出片。派发与队列是 P2 的下一个提交，这里先给一个说明清楚的禁用按钮。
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
import { ModeTabs, type WorkMode } from './mode-tabs'
import { PROD_CSS, PROD_CSS_V2 } from './storyboard-css'

export interface MakeDeskProps {
  ctx: ClientContext
  bookId: string
  onMode: (mode: WorkMode) => void
  onError: (message: string) => void
}

interface Draft {
  title: string
  body: string
  etag?: string
}

function parentOf(path: string): string {
  return path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : ''
}

function shotNumber(path: string): string {
  const file = path.slice(path.lastIndexOf('/') + 1)
  const parts = file.split('-')
  return parts.length > 1 ? (parts[1] ?? '') : ''
}

/** `sh-001` / `p-003`：前缀来自形态，数字来自文件名。 */
function shotLabel(path: string, profile: Profile | null): string {
  const number = shotNumber(path)
  if (number.length === 0) return path.slice(path.lastIndexOf('/') + 1)
  return profile?.itemPrefix ? `${profile.itemPrefix}-${number}` : number
}

function firstLine(body: string): string {
  const line = body.split('\n').find((row) => row.trim().length > 0) ?? ''
  return line.trim()
}

function assetIdsOf(fields: Record<string, string>): string[] {
  return (fields.assets ?? '')
    .split(/[,，]/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
}

export function MakeDesk({ ctx, bookId, onMode, onError }: MakeDeskProps): React.JSX.Element {
  const t = useTranslate(ctx)
  const memory = React.useMemo(() => readMemory(), [])
  const restored = memory.bookId === bookId ? memory.productionId : undefined

  const [productions, setProductions] = React.useState<ProductionEntry[]>([])
  const [prodId, setProdId] = React.useState<string | null>(restored ?? null)
  const [items, setItems] = React.useState<ProdItem[]>([])
  const [stale, setStale] = React.useState<StaleReport | null>(null)
  const [selected, setSelected] = React.useState<string | null>(null)
  const [draft, setDraft] = React.useState<Draft | null>(null)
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
  /** 收起的分组（整条路径），点目录行切换。 */
  const [collapsed, setCollapsed] = React.useState<ReadonlySet<string>>(new Set())

  const production = productions.find((entry) => entry.id === prodId) ?? null
  const profile: Profile | null = production?.meta ? getProfile(production.meta.profile) : null
  const current = items.find((item) => item.path === selected) ?? null

  /* -------------------------------- loading -------------------------------- */

  const loadProductions = React.useCallback(async (): Promise<void> => {
    try {
      const list = await api.prodList(bookId)
      setProductions(list)
      setProdId((active) => {
        if (active && list.some((entry) => entry.id === active)) return active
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
        setSelected((active) =>
          active && nextItems.some((item) => item.path === active)
            ? active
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
    void loadAssets()
  }, [loadAssets])

  React.useEffect(() => {
    setDraft(current === null ? null : {
      title: current.title,
      body: current.body,
      ...(current.etag === undefined ? {} : { etag: current.etag }),
    })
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

  /** 表格里改一格：先本地生效，再落盘；失败时整表重读，避免界面和磁盘分家。 */
  const patchField = async (item: ProdItem, key: string, value: string): Promise<void> => {
    if (prodId === null) return
    const fields = { ...item.fields, [key]: value }
    setItems((prev) => prev.map((row) => (row.path === item.path ? { ...row, fields } : row)))
    try {
      const saved = await api.prodItemSave({
        bookId,
        productionId: prodId,
        path: item.path,
        fields,
      })
      setItems((prev) =>
        prev.map((row) =>
          row.path === item.path ? { ...row, fields, etag: saved.etag } : row,
        ),
      )
    } catch (cause) {
      onError(messageOf(cause))
      await loadItems(prodId)
    }
  }

  const saveDetail = async (): Promise<void> => {
    if (prodId === null || draft === null || current === null) return
    setBusy(true)
    try {
      const saved = await api.prodItemSave({
        bookId,
        productionId: prodId,
        path: current.path,
        title: draft.title,
        body: draft.body,
        ...(draft.etag === undefined ? {} : { etag: draft.etag }),
      })
      setItems((prev) =>
        prev.map((row) =>
          row.path === current.path
            ? { ...row, title: draft.title, body: draft.body, etag: saved.etag }
            : row,
        ),
      )
      setNotice(t('prodSaved'))
    } catch (cause) {
      onError(messageOf(cause))
    } finally {
      setBusy(false)
    }
  }

  const setStatus = async (status: 'draft' | 'approved'): Promise<void> => {
    if (prodId === null || current === null) return
    setBusy(true)
    try {
      const saved = await api.prodItemSave({
        bookId,
        productionId: prodId,
        path: current.path,
        status,
      })
      setItems((prev) =>
        prev.map((row) => (row.path === current.path ? { ...row, status, etag: saved.etag } : row)),
      )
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
    } catch (cause) {
      onError(messageOf(cause))
    } finally {
      setBusy(false)
    }
  }

  /* -------------------------------- render --------------------------------- */

  const hidden = React.useCallback(
    (path: string): boolean => {
      let dir = path
      while (dir.length > 0) {
        if (collapsed.has(dir)) return true
        dir = parentOf(dir)
      }
      return false
    },
    [collapsed],
  )

  const dirs = React.useMemo(() => {
    const set = new Set<string>()
    for (const item of items) {
      let dir = parentOf(item.path)
      while (dir.length > 0) {
        set.add(dir)
        dir = parentOf(dir)
      }
    }
    return [...set].sort()
  }, [items])

  const approved = items.filter((item) => item.status === 'approved').length
  const staleCount = stale === null ? 0 : items.filter((item) => stale.items[item.path] === true).length
  const totalSeconds = items.reduce((sum, item) => {
    const value = Number(item.fields.dur)
    return sum + (Number.isFinite(value) ? value : 0)
  }, 0)
  const columns = profile ? profile.fields.filter((field) => profile.columns.includes(field.key)) : []
  const counts = t('prodCounts')
    .replace('{total}', String(items.length))
    .replace('{approved}', String(approved))
    .replace('{stale}', String(staleCount))
    .replace('{seconds}', totalSeconds.toFixed(1))

  const renderRow = (item: ProdItem): React.JSX.Element => {
    const isStale = stale?.items[item.path] === true
    const dot = isStale ? 'warn' : item.status === 'approved' ? 'ok' : 'idle'
    return (
      <div
        key={item.path}
        className={`pr-tr${item.path === selected ? ' on' : ''}`}
        style={{ ['--pr-cols' as string]: String(Math.max(columns.length, 1)) }}
        onClick={() => setSelected(item.path)}
      >
        <span className="pr-no">{shotLabel(item.path, profile)}</span>
        {columns.map((field) => (
          <span key={field.key} onClick={(event) => event.stopPropagation()}>
            <CellInput
              field={field}
              value={item.fields[field.key] ?? ''}
              onCommit={(value) => void patchField(item, field.key, value)}
            />
          </span>
        ))}
        <span className="pr-shot">{firstLine(item.body) || item.title}</span>
        <span className={`pr-dot ${dot}`} />
      </div>
    )
  }

  return (
    <div className="pr-root">
      <style>{PROD_CSS + PROD_CSS_V2}</style>

      <ModeTabs mode="make" onMode={onMode}>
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
      </ModeTabs>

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
        <>
          <div className="pr-bar">
            <span className="pr-counts">{counts}</span>
            <span style={{ flex: 1 }} />
            <button className="pr-btn" onClick={() => setAssetsOpen(true)}>
              {t('prodAssets')}
            </button>
            <button className="pr-btn" onClick={() => void addItem('')}>
              ＋ {t('prodNewItem')}
            </button>
          </div>

          <div className="pr-cols">
            <div className="pr-tree">
              {dirs.map((dir) => {
                const depth = dir.split('/').length - 1
                if (hidden(parentOf(dir))) return null
                const folded = collapsed.has(dir)
                return (
                  <React.Fragment key={dir}>
                    <div
                      className="pr-dir"
                      style={{ paddingLeft: 6 + depth * 12 }}
                      title={dir}
                      onClick={() =>
                        setCollapsed((prev) => {
                          const next = new Set(prev)
                          if (next.has(dir)) next.delete(dir)
                          else next.add(dir)
                          return next
                        })
                      }
                    >
                      <span className="pr-caret">{folded ? '▸' : '▾'}</span>
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {dir.slice(dir.lastIndexOf('/') + 1)}
                      </span>
                      <button
                        className="pr-btn pr-plus"
                        title={t('prodNewItem')}
                        onClick={(event) => {
                          event.stopPropagation()
                          void addItem(dir)
                        }}
                      >
                        ＋
                      </button>
                    </div>
                    {items
                      .filter((item) => parentOf(item.path) === dir)
                      .filter(() => !folded)
                      .map((item) => {
                        const isStale = stale?.items[item.path] === true
                        const dot = isStale ? 'warn' : item.status === 'approved' ? 'ok' : 'idle'
                        return (
                          <button
                            key={item.path}
                            className={`pr-item${item.path === selected ? ' on' : ''}`}
                            style={{ paddingLeft: 6 + (depth + 1) * 12 }}
                            onClick={() => setSelected(item.path)}
                            title={item.title}
                          >
                            <span className={`pr-dot ${dot}`} />
                            <span
                              style={{
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {shotLabel(item.path, profile)}
                            </span>
                          </button>
                        )
                      })}
                  </React.Fragment>
                )
              })}
              {items
                .filter((item) => parentOf(item.path) === '')
                .map((item) => (
                  <button
                    key={item.path}
                    className={`pr-item${item.path === selected ? ' on' : ''}`}
                    onClick={() => setSelected(item.path)}
                    title={item.title}
                  >
                    <span
                      className={`pr-dot ${
                        stale?.items[item.path] === true
                          ? 'warn'
                          : item.status === 'approved'
                            ? 'ok'
                            : 'idle'
                      }`}
                    />
                    <span>{shotLabel(item.path, profile)}</span>
                  </button>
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
              {items.map(renderRow)}
            </div>

            <div className="pr-side">
              <div className="pr-body">
                {current === null || draft === null ? (
                  <div className="pr-note">{t('prodSelectOne')}</div>
                ) : (
                  <>
                    <div className="pr-head">
                      <span className="pr-head-no">{shotLabel(current.path, profile)}</span>
                      <input
                        className="pr-head-title"
                        value={draft.title}
                        onChange={(event) =>
                          setDraft({ ...draft, title: event.target.value })
                        }
                      />
                    </div>

                    <div className="pr-chips">
                      {profile?.fields
                        .filter((field) => field.kind !== 'assets' && itemValue(current, field))
                        .map((field) => (
                          <span key={field.key} className="pr-chip">
                            {itemValue(current, field)}
                          </span>
                        ))}
                      <span
                        className={`pr-chip pr-chip-state${
                          current.status === 'approved' ? ' on' : ''
                        }`}
                        role="button"
                        tabIndex={0}
                        onClick={() => void setStatus(current.status === 'approved' ? 'draft' : 'approved')}
                      >
                        {current.status === 'approved' ? t('prodApproved') : t('prodDraft')}
                      </span>
                    </div>

                    {stale?.items[current.path] === true ? (
                      <div className="pr-note pr-warn">{t('prodStaleItem')}</div>
                    ) : null}

                    <div className="pr-label">{t('prodFieldBody')}</div>
                    <textarea
                      value={draft.body}
                      onChange={(event) => setDraft({ ...draft, body: event.target.value })}
                      placeholder={t('prodBodyPlaceholder')}
                    />
                    <div className="pr-actions">
                      <button className="pr-btn pri" disabled={busy} onClick={() => void saveDetail()}>
                        {t('prodSave')}
                      </button>
                      <button className="pr-btn" disabled={busy} onClick={() => void move(-1)} title={t('prodUp')}>
                        ↑
                      </button>
                      <button className="pr-btn" disabled={busy} onClick={() => void move(1)} title={t('prodDown')}>
                        ↓
                      </button>
                      <button className="pr-btn" disabled={busy} onClick={() => void removeItem()}>
                        {t('prodDelete')}
                      </button>
                    </div>
                    {notice ? <div className="pr-note">{notice}</div> : null}

                    <div className="pr-label">{t('prodTabAssets')}</div>
                    <div className="pr-chips">
                      {assetIdsOf(current.fields).map((id) => (
                        <span key={id} className="pr-chip" title={id}>
                          @{assets.find((asset) => asset.id === id)?.title ?? id.slice(id.lastIndexOf('/') + 1)}
                        </span>
                      ))}
                      {assetIdsOf(current.fields).length === 0 ? (
                        <span className="pr-note">{t('prodNoAssets')}</span>
                      ) : null}
                    </div>

                    <div className="pr-label">{t('prodTabPrompt')}</div>
                    {prompt === null ? (
                      <div className="pr-note">{t('prodNoPrompt')}</div>
                    ) : (
                      <div className="pr-prompt">{prompt.text}</div>
                    )}

                    <div className="pr-label">{t('prodTabTakes')}</div>
                    {takes.length === 0 ? (
                      <div className="pr-note">{t('prodNoTakes')}</div>
                    ) : (
                      takes.map((take) => (
                        <div key={take.take} className="pr-card">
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

                    <div className="pr-actions">
                      <button
                        className="pr-btn pri pr-dispatch"
                        disabled
                        title={t('prodDispatchBlocked')}
                      >
                        ＋ {t('prodDispatch')}
                      </button>
                    </div>
                    <div className="pr-note">{t('prodDispatchBlocked')}</div>
                  </>
                )}
              </div>
            </div>
          </div>
        </>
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

function itemValue(item: ProdItem, field: ProfileField): string {
  return item.fields[field.key] ?? ''
}

/**
 * 表格里的一个格子：枚举是下拉，其余是输入框。
 *
 * 输入框在 `blur` 或回车时才提交——每敲一个字就发一次保存会把表格刷得很吵。
 */
function CellInput({
  field,
  value,
  onCommit,
}: {
  field: ProfileField
  value: string
  onCommit: (value: string) => void
}): React.JSX.Element {
  const [local, setLocal] = React.useState(value)
  React.useEffect(() => setLocal(value), [value])

  if (field.kind === 'enum') {
    return (
      <select
        className="pr-cell"
        value={value}
        onChange={(event) => onCommit(event.target.value)}
      >
        {(field.options ?? []).map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    )
  }

  return (
    <input
      className="pr-cell"
      value={local}
      onChange={(event) => setLocal(event.target.value)}
      onBlur={() => {
        if (local !== value) onCommit(local)
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') (event.target as HTMLInputElement).blur()
      }}
    />
  )
}
