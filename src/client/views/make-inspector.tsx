/**
 * 检查器（设计稿 §6.4）：右栏那一条，从预览到出片自上而下。
 *
 * 分段顺序是固定的工作流顺序：这一条长什么样 → 怎么拍（字段）→ 写什么（正文）
 * → 提示词 → 出片。字段一段完全是形态数据驱动的循环，认不出多余形态。
 */
import * as React from 'react'
import type {
  AssetCard,
  ProdItem,
  ProductionForm,
  PromptDoc,
  StaleReport,
  TakeMeta,
} from '../../core/types'
import { api } from '../api'
import { useTranslate, type ClientContext } from '../ctx'
import { assetIdsOf, frameOf, shotLabel } from './prod-lib'

export interface InspectorDraft {
  title: string
  body: string
  etag?: string
}

export interface MakeInspectorProps {
  ctx: ClientContext
  bookId: string
  form: ProductionForm
  item: ProdItem | null
  stale: StaleReport | null
  prompt: PromptDoc | null
  takes: TakeMeta[]
  assets: AssetCard[]
  busy: boolean
  notice: string | null
  drawer: boolean
  onClose: () => void
  onSave: (draft: InspectorDraft) => void
  onPatchField: (key: string, value: string) => void
  onStatus: (status: 'draft' | 'approved') => void
  onMove: (delta: number) => void
  onRemove: () => void
}

export function MakeInspector(props: MakeInspectorProps): React.JSX.Element {
  const { ctx, bookId, form, item, stale, prompt, takes, assets, busy, notice, drawer } = props
  const t = useTranslate(ctx)
  const [draft, setDraft] = React.useState<InspectorDraft | null>(null)

  React.useEffect(() => {
    setDraft(
      item === null
        ? null
        : {
            title: item.title,
            body: item.body,
            ...(item.etag === undefined ? {} : { etag: item.etag }),
          },
    )
  }, [item?.path, item?.etag])

  if (item === null || draft === null) {
    return (
      <div className={`pr-insp${drawer ? ' drawer' : ''}`}>
        <div className="pr-insp-body">
          <div className="pr-note">{t('prodSelectOne')}</div>
        </div>
      </div>
    )
  }

  const frame = frameOf(stale, item.path)
  const isStale = stale?.items[item.path] === true
  const approved = item.status === 'approved'
  const refs = assetIdsOf(item.fields)
  const titleOf = (id: string): string =>
    assets.find((asset) => asset.id === id)?.title ?? id.slice(id.lastIndexOf('/') + 1)

  const preview =
    form.medium === 'video' ? ''
    : form.medium === 'image' ? ' leaf'
    : form.medium === 'audio' ? ' wave'
    : ''

  return (
    <div className={`pr-insp${drawer ? ' drawer' : ''}`}>
      <div className="pr-insp-body">
        {drawer ? (
          <div className="pr-actions" style={{ marginTop: 0, marginBottom: 8 }}>
            <button className="pr-btn" onClick={props.onClose}>
              {t('prodClose')}
            </button>
          </div>
        ) : null}

        {/* 纯文本没有画面：不摆一个空框，直接从标题开始。 */}
        {form.medium === 'text' ? null : (
          <div className={`pr-prev${preview}`}>
            {frame === null ? (
              <span>{t('prodNoFrame')}</span>
            ) : form.medium === 'video' ? (
              <video src={api.prodMediaUrl(bookId, frame)} controls preload="metadata" />
            ) : form.medium === 'audio' ? (
              <audio src={api.prodMediaUrl(bookId, frame)} controls />
            ) : (
              <img src={api.prodMediaUrl(bookId, frame)} alt={item.title} />
            )}
            <span className="pr-no">{shotLabel(item.path, form)}</span>
          </div>
        )}

        <input
          style={{ marginTop: 8 }}
          value={draft.title}
          onChange={(event) => setDraft({ ...draft, title: event.target.value })}
          aria-label={t('prodFieldTitle')}
        />

        <div className="pr-chips">
          <button
            className={`pr-chip asbtn${approved ? ' on' : ''}`}
            onClick={() => props.onStatus(approved ? 'draft' : 'approved')}
            disabled={busy}
          >
            {approved ? t('prodApproved') : t('prodDraft')}
          </button>
          {isStale ? <span className="pr-chip pr-warn">{t('prodStaleItem')}</span> : null}
        </div>

        <div className="pr-label">{t('prodFields')}</div>
        {form.fields
          .filter((field) => field.kind !== 'assets')
          .map((field) => (
            <FieldRow
              key={field.key}
              label={field.label}
              kind={field.kind}
              options={field.options}
              value={item.fields[field.key] ?? ''}
              onCommit={(value) => props.onPatchField(field.key, value)}
            />
          ))}
        {form.fields.length === 0 ? <div className="pr-note">{t('prodNoFields')}</div> : null}

        <div className="pr-label">{t('prodFieldBody')}</div>
        <textarea
          value={draft.body}
          onChange={(event) => setDraft({ ...draft, body: event.target.value })}
          placeholder={t('prodBodyPlaceholder')}
        />

        <div className="pr-actions">
          <button
            className="pr-btn pri"
            disabled={busy}
            onClick={() => props.onSave(draft)}
          >
            {t('prodSave')}
          </button>
          <button className="pr-btn" disabled={busy} onClick={() => props.onMove(-1)} title={t('prodUp')}>
            ↑
          </button>
          <button className="pr-btn" disabled={busy} onClick={() => props.onMove(1)} title={t('prodDown')}>
            ↓
          </button>
          <button className="pr-btn" disabled={busy} onClick={props.onRemove}>
            {t('prodDelete')}
          </button>
        </div>
        {notice ? <div className="pr-note">{notice}</div> : null}

        <div className="pr-label">{t('prodTabAssets')}</div>
        <div className="pr-chips">
          {refs.map((id) => (
            <span key={id} className="pr-chip" title={id}>
              @{titleOf(id)}
            </span>
          ))}
          {refs.length === 0 ? <span className="pr-note">{t('prodNoAssets')}</span> : null}
        </div>

        {!form.executor ? <div className="pr-note">{t('prodNoExecutor')}</div> : null}

        {form.executor ? <div className="pr-label">{t('prodTabPrompt')}</div> : null}
        {!form.executor ? null : prompt === null ? (
          <div className="pr-note">{t('prodNoPrompt')}</div>
        ) : (
          <>
            <div className="pr-promptbox">{prompt.text}</div>
            {stale?.prompts[item.path] === true ? (
              <div className="pr-note pr-warn">{t('prodStalePrompt')}</div>
            ) : null}
          </>
        )}

        {form.executor ? <div className="pr-label">{t('prodTabTakes')}</div> : null}
        {!form.executor ? null : takes.length === 0 ? (
          <div className="pr-note">{t('prodNoTakes')}</div>
        ) : (
          takes.map((take) => {
            const bad = stale?.takes[`${item.path}/${take.take}`] === true
            return (
              <div key={take.take} className="pr-take">
                <span className="pr-takeimg" />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span className="pr-take-t">{take.take}</span>
                  <span className="pr-note" style={{ display: 'block' }}>
                    {take.error ? take.error.code : (take.model ?? take.executor)}
                    {typeof take.ms === 'number' ? ` · ${Math.round(take.ms / 1000)}s` : ''}
                    {take.placeholder ? ` · ${t('prodTakePlaceholder')}` : ''}
                  </span>
                </span>
                {take.picked ? <span className="pr-chip on">{t('prodTakePicked')}</span> : null}
                {bad ? <span className="pr-flag">●</span> : null}
              </div>
            )
          })
        )}

        {form.executor ? (
          <>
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
        ) : null}
      </div>
    </div>
  )
}

/** 一个形态字段：枚举是下拉，数字是数字框，其余是文本框；失焦才提交。 */
function FieldRow({
  label,
  kind,
  options,
  value,
  onCommit,
}: {
  label: string
  kind: string
  options?: string[]
  value: string
  onCommit: (value: string) => void
}): React.JSX.Element {
  const [local, setLocal] = React.useState(value)
  React.useEffect(() => setLocal(value), [value])

  if (kind === 'enum') {
    return (
      <div className="pr-field">
        <span className="pr-field-l">{label}</span>
        <select value={value} onChange={(event) => onCommit(event.target.value)}>
          <option value="">—</option>
          {(options ?? []).map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      </div>
    )
  }

  return (
    <div className="pr-field">
      <span className="pr-field-l">{label}</span>
      <input
        type={kind === 'number' ? 'number' : 'text'}
        value={local}
        onChange={(event) => setLocal(event.target.value)}
        onBlur={() => {
          if (local !== value) onCommit(local)
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') (event.target as HTMLInputElement).blur()
        }}
      />
    </div>
  )
}
