/**
 * 制作台：页签行 · 统计行 · 左索引 · 分镜墙 · 检查器。
 *
 * 版式照原型 `make-desk-detail.html`：页签行只放工程下拉与「＋ 新建制作」，统计行
 * 一行小字加两个 ghost 按钮，下面三栏——左栏只是跳转索引，墙是主体，右栏是检查器。
 *
 * 本文件里**没有**任何形态分支：名字、单位、介质、字段全来自 `production.meta.form`。
 * 代码只认识四个介质（决定卡片长什么样）与五个字段类型（决定用什么控件）。
 */
import * as React from 'react'
import type {
  AssetCard,
  ProdItem,
  ProductionEntry,
  ProductionForm,
  PromptDoc,
  StaleReport,
  TakeMeta,
} from '../../core/types'
import { FORM_PRESETS, blankForm } from '../../core/forms'
import { api, messageOf } from '../api'
import { useTranslate, type ClientContext } from '../ctx'
import { readMemory, remember } from '../memo'
import { ModeTabs, type WorkMode } from './mode-tabs'
import { MakeInspector, type InspectorDraft, type SourceTarget } from './make-inspector'
import { MakeWall, sceneAnchor } from './make-wall'
import { groupItems, parentOf } from './prod-lib'
import { PROD_CSS } from './storyboard-css'
import { useHoverTip } from '../hover-tip'

export interface MakeDeskProps {
  ctx: ClientContext
  bookId: string
  onMode: (mode: WorkMode) => void
  onError: (message: string) => void
  /** 检查器里的「在写作面打开」：面板切回写作面并把这一段亮出来。 */
  onOpenSource: (target: SourceTarget) => void
}

export function MakeDesk({
  ctx,
  bookId,
  onMode,
  onError,
  onOpenSource,
}: MakeDeskProps): React.JSX.Element {
  const t = useTranslate(ctx)
  const tip = useHoverTip()
  const memory = React.useMemo(() => readMemory(), [])
  const restored = memory.bookId === bookId ? memory.productionId : undefined

  const [productions, setProductions] = React.useState<ProductionEntry[]>([])
  const [prodId, setProdId] = React.useState<string | null>(restored ?? null)
  const [items, setItems] = React.useState<ProdItem[]>([])
  const [stale, setStale] = React.useState<StaleReport | null>(null)
  const [selected, setSelected] = React.useState<string | null>(null)
  const [assets, setAssets] = React.useState<AssetCard[]>([])
  const [prompt, setPrompt] = React.useState<PromptDoc | null>(null)
  const [takes, setTakes] = React.useState<TakeMeta[]>([])
  const [busy, setBusy] = React.useState(false)
  const [notice, setNotice] = React.useState<string | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [creating, setCreating] = React.useState(false)
  const [assetsOpen, setAssetsOpen] = React.useState(false)
  const [narrow, setNarrow] = React.useState(false)
  const [indexOpen, setIndexOpen] = React.useState(false)

  /* 新建弹层：选预设，或自己填一份形态。 */
  const [newTitle, setNewTitle] = React.useState('')
  const [newPreset, setNewPreset] = React.useState<string>('video-drama')
  const [draftForm, setDraftForm] = React.useState<ProductionForm>(() => blankForm())
  const [fieldsText, setFieldsText] = React.useState('画面=text\n景别=enum:特写,近景,中景')

  const production = productions.find((entry) => entry.id === prodId) ?? null
  const form: ProductionForm | null = production?.meta?.form ?? null
  const current = items.find((item) => item.path === selected) ?? null

  React.useEffect(() => {
    const onResize = (): void => setNarrow(window.innerWidth < 1080)
    onResize()
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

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
          active && nextItems.some((item) => item.path === active) ? active : null,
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

  /** 把「一行一个字段」的文本读成形态字段；读不出来返回 null，界面提示不创建。 */
  const parseFields = React.useCallback((): { fields: ProductionForm['fields']; card: string[] } | null => {
    const fields: ProductionForm['fields'] = []
    const card: string[] = []
    let index = 0
    for (const raw of fieldsText.split('\n')) {
      const line = raw.trim()
      if (line.length === 0) continue
      const eq = line.indexOf('=')
      if (eq <= 0) return null
      const label = line.slice(0, eq).trim()
      const spec = line.slice(eq + 1).trim()
      if (label.length === 0 || spec.length === 0) return null
      const colon = spec.indexOf(':')
      const kindRaw = colon === -1 ? spec : spec.slice(0, colon)
      const optionText = colon === -1 ? '' : spec.slice(colon + 1)
      const kindMap: Record<string, 'text' | 'number' | 'enum' | 'assets' | 'list'> = {
        text: 'text', 文本: 'text',
        number: 'number', 数字: 'number',
        enum: 'enum', 枚举: 'enum',
        assets: 'assets', 资产: 'assets',
        list: 'list', 列表: 'list',
      }
      const kind = kindMap[kindRaw]
      if (kind === undefined) return null
      index += 1
      const key = kind === 'assets' ? 'assets' : `f${index}`
      if (kind === 'enum') {
        const options = optionText.split(/[,，/]/).map((part) => part.trim()).filter((part) => part.length > 0)
        if (options.length === 0) return null
        fields.push({ key, label, kind, options })
      } else {
        fields.push({ key, label, kind })
      }
      if (kind !== 'assets' && card.length < 2) card.push(key)
    }
    return { fields, card }
  }, [fieldsText])

  const createProduction = async (): Promise<void> => {
    const title = newTitle.trim()
    if (title.length === 0) return
    setBusy(true)
    try {
      let meta: { id: string }
      if (newPreset === 'custom') {
        const parsed = parseFields()
        if (parsed === null) {
          onError(t('prodFormBad'))
          return
        }
        meta = await api.prodCreate({
          bookId,
          title,
          form: { ...draftForm, fields: parsed.fields, card: parsed.card },
        })
      } else {
        meta = await api.prodCreate({ bookId, title, preset: newPreset })
      }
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

  const openCreate = (preset?: string): void => {
    if (preset !== undefined) setNewPreset(preset)
    setCreating(true)
  }

  /** 改一个字段：先本地生效，再落盘；失败时整表重读。 */
  const patchField = async (key: string, value: string): Promise<void> => {
    if (prodId === null || current === null) return
    const fields = { ...current.fields, [key]: value }
    setItems((prev) => prev.map((row) => (row.path === current.path ? { ...row, fields } : row)))
    try {
      const saved = await api.prodItemSave({
        bookId,
        productionId: prodId,
        path: current.path,
        fields,
      })
      setItems((prev) =>
        prev.map((row) => (row.path === current.path ? { ...row, fields, etag: saved.etag } : row)),
      )
    } catch (cause) {
      onError(messageOf(cause))
      await loadItems(prodId)
    }
  }

  const saveDetail = async (draft: InspectorDraft): Promise<void> => {
    if (prodId === null || current === null) return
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
      void loadItems(prodId)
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
      void loadItems(prodId)
    } catch (cause) {
      onError(messageOf(cause))
    } finally {
      setBusy(false)
    }
  }

  const addItem = async (dir: string): Promise<void> => {
    if (prodId === null) return
    setBusy(true)
    try {
      const item = await api.prodItemCreate({
        bookId,
        productionId: prodId,
        parent: dir,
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

  /** 加一场：按现有目录推下一个 `sc-NN`，条目跟着建一条，省得先建空目录。 */
  const addScene = async (): Promise<void> => {
    const used = new Set(
      items.map((item) => item.path.split('/')[0] ?? '').filter((part) => /^sc-\d+$/.test(part)),
    )
    let index = used.size + 1
    let dir = `sc-${String(index).padStart(2, '0')}`
    while (used.has(dir)) {
      index += 1
      dir = `sc-${String(index).padStart(2, '0')}`
    }
    await addItem(dir)
  }

  /** 删一条：检查器、卡片 `×` 都走这里。 */
  const removeItem = async (path: string): Promise<void> => {
    if (prodId === null) return
    if (!window.confirm(t('prodDeleteConfirm'))) return
    setBusy(true)
    try {
      await api.prodItemDelete({ bookId, productionId: prodId, path })
      if (selected === path) setSelected(null)
      await loadItems(prodId)
    } catch (cause) {
      onError(messageOf(cause))
    } finally {
      setBusy(false)
    }
  }

  /**
   * 删一整场。先数清里面几条再问——确认框里写着数字，删起来才不心虚。
   * 删完把选中落在这场的清掉，否则检查器会指着一条已经不存在的条目。
   */
  const removeScene = async (dir: string, count: number): Promise<void> => {
    if (prodId === null) return
    const name = sceneLabel(dir, sceneTitles, t)
    const line =
      count === 0
        ? t('prodSceneDeleteEmptyConfirm').replace('{name}', name)
        : t('prodSceneDeleteConfirm').replace('{name}', name).replace('{n}', String(count))
    if (!window.confirm(line)) return
    setBusy(true)
    try {
      await api.prodSceneDelete({ bookId, productionId: prodId, dir })
      if (selected !== null && parentOf(selected) === dir) setSelected(null)
      setNotice(null)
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

  const jump = (dir: string): void => {
    const node = document.getElementById(sceneAnchor(dir))
    node?.scrollIntoView({ block: 'start', behavior: 'smooth' })
    if (narrow) setIndexOpen(false)
  }

  /* -------------------------------- render --------------------------------- */

  const groups = React.useMemo(() => groupItems(items), [items])
  const sceneTitles = production?.meta?.sceneTitles ?? {}

  const approved = items.filter((item) => item.status === 'approved').length
  const staleCount =
    stale === null ? 0 : items.filter((item) => stale.items[item.path] === true).length
  const takeCount =
    stale === null ? 0 : items.filter((item) => stale.coverage[item.path]?.picked === true).length
  const totalSeconds = items.reduce((sum, item) => {
    const value = Number(item.fields.dur ?? item.fields.duration ?? '')
    return sum + (Number.isFinite(value) && value > 0 ? value : 0)
  }, 0)

  const stats =
    form === null
      ? ''
      : t('prodStats')
          .replace('{total}', String(items.length))
          .replace('{unit}', form.unit)
          .replace('{approved}', String(approved))
          .replace('{takes}', String(takeCount))
          .replace('{stale}', String(staleCount)) +
        (totalSeconds > 0 ? ` · ${t('prodTotal').replace('{seconds}', totalSeconds.toFixed(1))}` : '')

  const activeScene = current === null ? null : parentOf(current.path)
  const sceneTitleOf = (dir: string): string =>
    dir.length === 0
      ? t('prodRoot')
      : (sceneTitles[dir] ?? dir.slice(dir.lastIndexOf('/') + 1))

  /* 索引按「集」分组：路径第一段是 ep-XX 就归到那一集。 */
  const indexGroups = React.useMemo(() => {
    const order: string[] = []
    const map = new Map<string, ReturnType<typeof groupItems>>()
    for (const group of groups) {
      const ep = group.dir.includes('/') ? group.dir.split('/')[0]! : ''
      const bucket = map.get(ep)
      if (bucket) bucket.push(group)
      else {
        map.set(ep, [group])
        order.push(ep)
      }
    }
    return order.map((ep) => ({ ep, groups: map.get(ep) ?? [] }))
  }, [groups])

  return (
    <div className="pr-root">
      <style>{PROD_CSS}</style>

      <ModeTabs mode="make" onMode={onMode} t={t}>
        <select
          className="pr-sel"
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
        <button className="pr-btn gh" onClick={() => openCreate()}>
          ＋ {t('prodNew')}
        </button>
      </ModeTabs>

      {loading ? <div className="pr-empty">{t('prodLoading')}</div> : null}

      {!loading && prodId === null ? (
        <div className="pr-empty">
          <div className="pr-empty-t">{t('prodEmpty')}</div>
          <div className="pr-note">{t('prodEmptyHint')}</div>
          <div className="pr-starts">
            {FORM_PRESETS.map((preset) => (
              <button
                key={preset.id}
                className="pr-start"
                onClick={() => openCreate(preset.id)}
              >
                <div className="pr-start-t">{startTitle(t, preset.id)}</div>
                <div className="pr-start-d">{startDesc(t, preset.id)}</div>
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {!loading && prodId !== null && form === null ? (
        <div className="pr-empty">
          <div className="pr-warn">{t('prodUnreadableForm')}</div>
          <div className="pr-note" style={{ marginTop: 6 }}>
            {production?.warning ?? ''}
          </div>
        </div>
      ) : null}

      {prodId !== null && form !== null ? (
        <>
          <div className="pr-stats">
            <span>{stats}</span>
            <span style={{ flex: 1 }} />
            {narrow ? (
              <button className="pr-btn gh sm" onClick={() => setIndexOpen(!indexOpen)}>
                ☰ {t('prodScenes')}
              </button>
            ) : null}
            <button className="pr-btn gh sm" onClick={() => setAssetsOpen(true)}>
              {t('prodAssets')}
            </button>
          </div>

          <div className="pr-split">
            {narrow && !indexOpen ? null : (
              <div className="pr-index">
                {indexGroups.map((group) => (
                  <React.Fragment key={group.ep || 'root'}>
                    {group.ep.length > 0 ? (
                      <div className="pr-ep">{sceneTitleOf(group.ep)}</div>
                    ) : null}
                    {group.groups.map((scene) => (
                      <div key={scene.dir || 'root'} className="pr-row">
                        <button
                          className={`pr-jump${scene.dir === activeScene ? ' on' : ''}`}
                          onClick={() => jump(scene.dir)}
                          {...tip.tip({ label: scene.dir || t('prodRoot'), multiline: true })}
                        >
                          <span className="pr-caret">
                            {scene.dir === activeScene ? '▾' : '▸'}
                          </span>
                          <span
                            style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                          >
                            {sceneLabel(scene.dir, sceneTitles, t)}
                          </span>
                          <span className="pr-count">{scene.items.length}</span>
                        </button>
                        <button
                          className="pr-add"
                          {...tip.tip({ label: t('prodNewItemHere') })}
                          onClick={() => void addItem(scene.dir)}
                        >
                          ＋
                        </button>
                        <button
                          className="pr-rm"
                          {...tip.tip({ label: t('prodSceneDeleteTip') })}
                          onClick={() => void removeScene(scene.dir, scene.items.length)}
                        >
                          －
                        </button>
                      </div>
                    ))}
                  </React.Fragment>
                ))}
                <div className="pr-index-foot">
                  <button
                    className="pr-btn gh sm"
                    onClick={() => void addScene()}
                    style={{ width: '100%' }}
                  >
                    ＋ {t('prodNewScene')}
                  </button>
                </div>
              </div>
            )}

            <MakeWall
              ctx={ctx}
              bookId={bookId}
              items={items}
              form={form}
              stale={stale}
              sceneTitles={sceneTitles}
              selected={selected}
              onSelect={setSelected}
              onAdd={(dir) => void addItem(dir)}
              onRemove={(item) => void removeItem(item.path)}
            />

            <MakeInspector
              ctx={ctx}
              bookId={bookId}
              form={form}
              item={current}
              stale={stale}
              prompt={prompt}
              takes={takes}
              assets={assets}
              busy={busy}
              notice={notice}
              drawer={narrow && current !== null}
              onClose={() => setSelected(null)}
              onSave={(draft) => void saveDetail(draft)}
              onPatchField={(key, value) => void patchField(key, value)}
              onStatus={(status) => void setStatus(status)}
              onMove={(delta) => void move(delta)}
              onRemove={(item) => void removeItem(item.path)}
              onOpenSource={onOpenSource}
            />
          </div>
        </>
      ) : null}

      {creating ? (
        <div className="pr-sheet" onClick={() => setCreating(false)}>
          <div className="pr-panel" onClick={(event) => event.stopPropagation()}>
            <div className="pr-lbl" style={{ marginTop: 0 }}>
              {t('prodTitleLabel')}
            </div>
            <input
              autoFocus
              value={newTitle}
              onChange={(event) => setNewTitle(event.target.value)}
              placeholder={t('prodTitlePlaceholder')}
            />

            <div className="pr-lbl">{t('prodFormLabel')}</div>
            <div className="pr-note" style={{ marginBottom: 8 }}>
              {t('prodFormHint')}
            </div>
            <div className="pr-presets">
              {FORM_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  className={`pr-preset${newPreset === preset.id ? ' on' : ''}`}
                  onClick={() => setNewPreset(preset.id)}
                >
                  <div className="pr-preset-t">{startTitle(t, preset.id)}</div>
                  <div className="pr-preset-d">
                    {t('prodPresetDesc')
                      .replace('{unit}', preset.form.unit)
                      .replace('{medium}', t(mediumKey(preset.form.medium)))
                      .replace('{fields}', String(preset.form.fields.length))}
                  </div>
                </button>
              ))}
              <button
                className={`pr-preset${newPreset === 'custom' ? ' on' : ''}`}
                onClick={() => setNewPreset('custom')}
              >
                <div className="pr-preset-t">{t('prodFormCustom')}</div>
                <div className="pr-preset-d">{t('prodFormCustomDesc')}</div>
              </button>
            </div>

            {newPreset === 'custom' ? (
              <>
                <div className="pr-form-row">
                  <label>
                    <span className="pr-lbl">{t('prodFormName')}</span>
                    <input
                      value={draftForm.name}
                      onChange={(event) => setDraftForm({ ...draftForm, name: event.target.value })}
                    />
                  </label>
                  <label>
                    <span className="pr-lbl">{t('prodFormUnit')}</span>
                    <input
                      value={draftForm.unit}
                      onChange={(event) => setDraftForm({ ...draftForm, unit: event.target.value })}
                    />
                  </label>
                  <label>
                    <span className="pr-lbl">{t('prodFormPrefix')}</span>
                    <input
                      value={draftForm.prefix ?? ''}
                      placeholder="sh"
                      onChange={(event) =>
                        setDraftForm({ ...draftForm, prefix: event.target.value.trim() || null })
                      }
                    />
                  </label>
                  <label>
                    <span className="pr-lbl">{t('prodFormMedium')}</span>
                    <select
                      value={draftForm.medium}
                      onChange={(event) =>
                        setDraftForm({
                          ...draftForm,
                          medium: event.target.value as ProductionForm['medium'],
                        })
                      }
                    >
                      <option value="text">{t('prodMediumText')}</option>
                      <option value="image">{t('prodMediumImage')}</option>
                      <option value="audio">{t('prodMediumAudio')}</option>
                      <option value="video">{t('prodMediumVideo')}</option>
                    </select>
                  </label>
                </div>
                <div className="pr-lbl">{t('prodFormFields')}</div>
                <div className="pr-note" style={{ marginBottom: 6 }}>
                  {t('prodFormFieldsHint')}
                </div>
                <textarea
                  value={fieldsText}
                  onChange={(event) => setFieldsText(event.target.value)}
                />
              </>
            ) : null}

            <div className="pr-actions">
              <button className="pr-btn pri" disabled={busy} onClick={() => void createProduction()}>
                {t('prodCreate')}
              </button>
              <button className="pr-btn gh" onClick={() => setCreating(false)}>
                {t('cancel')}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {assetsOpen ? (
        <div className="pr-sheet" onClick={() => setAssetsOpen(false)}>
          <div className="pr-panel" onClick={(event) => event.stopPropagation()}>
            <div className="pr-lbl" style={{ marginTop: 0 }}>
              {t('prodAssets')}
            </div>
            <div className="pr-note" style={{ marginBottom: 10 }}>
              {t('prodAssetsHint')}
            </div>
            {assets.length === 0 ? (
              <div className="pr-note">{t('prodAssetsEmpty')}</div>
            ) : (
              <div className="pr-grid">
                {assets.map((asset) => (
                  <div key={asset.id} className="pr-asset">
                    <div className="pr-thumb2" />
                    <div className="pr-asset-t">{asset.title}</div>
                    <div className="pr-asset-d">
                      {t('prodUsage').replace('{n}', String(asset.usage ?? 0))}
                      {asset.status !== 'ready' ? ` · ${t('prodAssetIncomplete')}` : ''}
                    </div>
                  </div>
                ))}
              </div>
            )}
            <div className="pr-actions">
              <button className="pr-btn gh" onClick={() => setAssetsOpen(false)}>
                {t('prodClose')}
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {tip.node}
    </div>
  )
}

type Translate = (key: string) => string

function sceneLabel(dir: string, titles: Record<string, string>, t: Translate): string {
  if (dir.length === 0) return t('prodRoot')
  const leaf = dir.slice(dir.lastIndexOf('/') + 1)
  const named = titles[dir]
  return named === undefined ? leaf : `${leaf} ${named}`
}

function startTitle(t: Translate, id: string): string {
  return t(
    id === 'video-drama'
      ? 'prodProfileVideo'
      : id === 'audiobook'
        ? 'prodProfileAudiobook'
        : id === 'picturebook'
          ? 'prodProfilePicturebook'
          : 'prodProfilePlain',
  )
}

function startDesc(t: Translate, id: string): string {
  return t(
    id === 'video-drama'
      ? 'prodStartVideo'
      : id === 'audiobook'
        ? 'prodStartAudio'
        : id === 'picturebook'
          ? 'prodStartImage'
          : 'prodStartText',
  )
}

function mediumKey(medium: ProductionForm['medium']): string {
  return medium === 'text'
    ? 'prodMediumText'
    : medium === 'image'
      ? 'prodMediumImage'
      : medium === 'audio'
        ? 'prodMediumAudio'
        : 'prodMediumVideo'
}
