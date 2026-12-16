/**
 * 检查器（原型 §1 右栏）：预览 → 属性胶囊 → 正文 → 资产 → 提示词 → 出片 → 派发。
 *
 * 顺序就是工作流的顺序，而且**没有"字段"这一节**：短属性（枚举 / 数字）做成能直接改的
 * 胶囊，长属性（台词 / 音效这类文本）做成正文底下的一行。所以换一份形态，这一栏不会
 * 多长出几块面板，只是胶囊和行跟着变。
 */
import * as React from 'react'
import type {
  AssetCard,
  ItemSourceState,
  ProdItem,
  ProductionForm,
  PromptDoc,
  StaleReport,
  TakeMeta,
} from '../../core/types'
import { paragraphsOf } from '../../core/paragraphs'
import { api } from '../api'
import { useTranslate, type ClientContext, type Translate } from '../ctx'
import { assetIdsOf, frameOf, shotLabel, sourceLabel } from './prod-lib'
import { useHoverTip } from '../hover-tip'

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
  /** 删掉传进来的这一条（视图那边据此确认、删盘、重载）。 */
  onRemove: (item: ProdItem) => void
  /** 跳回写作面并定位到出处那一段（视图交给面板去切面）。 */
  onOpenSource: (target: SourceTarget) => void
}

/** 跳转目标：文档路径 + 段号 / 引文（引文用于段号对不上时回退搜索）。 */
export interface SourceTarget {
  path: string
  index?: number
  excerpt?: string
}

/** 短属性做成胶囊：枚举、数字；其余（文本 / 列表）留给正文底下的行。 */
function isChipField(kind: string): boolean {
  return kind === 'enum' || kind === 'number'
}

export function MakeInspector(props: MakeInspectorProps): React.JSX.Element {
  const { ctx, bookId, form, item, stale, prompt, takes, assets, busy, notice, drawer } = props
  const t = useTranslate(ctx)
  const tip = useHoverTip()
  const [draft, setDraft] = React.useState<InspectorDraft | null>(null)
  const [promptOpen, setPromptOpen] = React.useState(false)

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
    setPromptOpen(false)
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
  const chips = form.fields.filter((field) => isChipField(field.kind))
  const rows = form.fields.filter((field) => field.kind === 'text' || field.kind === 'list')
  const segments = prompt === null
    ? 0
    : prompt.text.split('\n').filter((line) => line.trim().length > 0).length

  const preview =
    form.medium === 'video' ? ''
    : form.medium === 'image' ? ' leaf'
    : form.medium === 'audio' ? ' wave'
    : ''

  return (
    <div className={`pr-insp${drawer ? ' drawer' : ''}`}>
      <div className="pr-insp-body">
        {drawer ? (
          <div className="pr-actions" style={{ marginTop: 0 }}>
            <button className="pr-btn gh sm" onClick={props.onClose}>
              {t('prodClose')}
            </button>
          </div>
        ) : null}

        {/* 纯文本没有画面：不摆空框，直接从标题开始。 */}
        {form.medium === 'text' ? null : (
          <div className={`pr-prev${preview}`}>
            {frame === null ? (
              <span className="pr-play">▶</span>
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
          className="pr-title"
          value={draft.title}
          onChange={(event) => setDraft({ ...draft, title: event.target.value })}
          aria-label={t('prodFieldTitle')}
        />

        <div className="pr-chips">
          {chips.map((field) => (
            <ChipField
              key={field.key}
              kind={field.kind}
              options={field.options}
              value={item.fields[field.key] ?? ''}
              onCommit={(value) => props.onPatchField(field.key, value)}
            />
          ))}
          <button
            className={`pr-chip asbtn${approved ? ' on' : ''}`}
            onClick={() => props.onStatus(approved ? 'draft' : 'approved')}
            disabled={busy}
          >
            {approved ? t('prodApproved') : t('prodDraft')}
          </button>
          {isStale ? <span className="pr-chip pr-warn">{t('prodStaleShort')}</span> : null}
        </div>

        <div className="pr-lbl">{t('prodFieldBody')}</div>
        <textarea
          className="pr-body"
          value={draft.body}
          onChange={(event) => setDraft({ ...draft, body: event.target.value })}
          placeholder={t('prodBodyPlaceholder')}
        />

        {rows.map((field) => (
          <FieldRow
            key={field.key}
            label={field.label}
            value={item.fields[field.key] ?? ''}
            onCommit={(value) => props.onPatchField(field.key, value)}
          />
        ))}

        <div className="pr-actions">
          <button className="pr-btn pri sm" disabled={busy} onClick={() => props.onSave(draft)}>
            {t('prodSave')}
          </button>
          <span style={{ display: 'inline-flex' }} {...tip.tip({ label: t('prodUp') })}>
            <button
              className="pr-btn gh sm"
              disabled={busy}
              style={busy ? { pointerEvents: 'none' } : undefined}
              onClick={() => props.onMove(-1)}
            >
              ↑
            </button>
          </span>
          <span style={{ display: 'inline-flex' }} {...tip.tip({ label: t('prodDown') })}>
            <button
              className="pr-btn gh sm"
              disabled={busy}
              style={busy ? { pointerEvents: 'none' } : undefined}
              onClick={() => props.onMove(1)}
            >
              ↓
            </button>
          </span>
          <span className="pr-grow" />
          <button className="pr-btn gh sm" disabled={busy} onClick={() => props.onRemove(item)}>
            {t('prodDelete')}
          </button>
        </div>
        {notice ? <div className="pr-note">{notice}</div> : null}

        <div className="pr-lbl">{t('prodTabAssets')}</div>
        <div className="pr-chips">
          {refs.map((id) => (
            <span key={id} className="pr-chip" {...tip.tip({ label: id, multiline: true })}>
              @{titleOf(id)}
            </span>
          ))}
          {refs.length === 0 ? <span className="pr-note">{t('prodNoAssets')}</span> : null}
        </div>

        <div className="pr-lbl">{t('prodSource')}</div>
        {item.source === undefined ? (
          <div className="pr-note">{t('prodNoSource')}</div>
        ) : (
          <SourceBlock
            key={item.path}
            bookId={bookId}
            t={t}
            item={item}
            state={stale?.sources[item.path]}
            onOpen={() =>
              props.onOpenSource({
                path: item.source as string,
                ...(item.sourcePara === undefined ? {} : { index: item.sourcePara }),
                ...(item.sourceExcerpt === undefined ? {} : { excerpt: item.sourceExcerpt }),
              })
            }
          />
        )}

        {form.executor === undefined ? (
          <div className="pr-note" style={{ marginTop: 8 }}>
            {t('prodNoExecutor')}
          </div>
        ) : (
          <>
            <div className="pr-lbl">{t('prodTabPrompt')}</div>
            {prompt === null ? (
              <div className="pr-note">{t('prodNoPrompt')}</div>
            ) : (
              <>
                <button className="pr-fold" onClick={() => setPromptOpen(!promptOpen)}>
                  <span>{t('prodPromptReady').replace('{n}', String(segments))}</span>
                  {stale?.prompts[item.path] === true ? (
                    <span className="pr-warn">{t('prodStaleShort')}</span>
                  ) : null}
                  <span className="pr-caret">{promptOpen ? '▾' : '▸'}</span>
                </button>
                {promptOpen ? <div className="pr-promptbox">{prompt.text}</div> : null}
              </>
            )}

            <div className="pr-lbl">{t('prodTabTakes')}</div>
            {takes.length === 0 ? (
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
                        {take.error
                          ? take.error.code
                          : `${(take.model ?? take.executor)}${
                              typeof take.ms === 'number' ? ` · ${Math.round(take.ms / 1000)}s` : ''
                            }`}
                        {typeof take.cost === 'number' ? ` · ￥${take.cost.toFixed(2)}` : ''}
                        {take.picked ? ` · ${t('prodTakePicked')}` : ''}
                        {take.placeholder ? ` · ${t('prodTakePlaceholder')}` : ''}
                      </span>
                    </span>
                    {bad ? <span className="pr-flag pr-warn">●</span> : null}
                  </div>
                )
              })
            )}

            <span
              style={{ display: 'inline-flex', width: '100%' }}
              {...tip.tip({ label: t('prodDispatchBlocked') })}
            >
              <button className="pr-btn pri pr-dispatch" disabled style={{ pointerEvents: 'none' }}>
                ＋ {t('prodDispatch')}
              </button>
            </span>
            <div className="pr-note" style={{ marginTop: 4 }}>
              {t('prodDispatchBlocked')}
            </div>
          </>
        )}
      </div>
      {tip.node}
    </div>
  )
}

/**
 * 出处：一句人话 + 建立时那段引文 + 「在写作面打开」。
 *
 * 界面上不出现哈希：作者要知道的是"原文那一段还在不在、变成什么样了"，
 * 不是指纹。被改过时多一个「看看现在那段」——点它才去读原文，一次、之后缓存，
 * 不为了一行字在每次选中条目时读整章。
 */
function SourceBlock({
  bookId,
  t,
  item,
  state,
  onOpen,
}: {
  bookId: string
  t: Translate
  item: ProdItem
  state: ItemSourceState | undefined
  onOpen: () => void
}): React.JSX.Element {
  // 报告还没到（`state` 没有）时不表态：宁可少一个词，也不谎称「未改动」。
  const kind = state?.kind
  const lost = kind === 'stale' || kind === 'missing'
  const current = state?.index ?? item.sourcePara
  const label =
    kind === undefined ? ''
    : kind === 'missing' ? t('prodSourceMissing')
    : kind === 'stale' ? t('prodSourceStale')
    : kind === 'edited' ? t('prodSourceEdited')
    : t('prodSourceFresh')
  const para =
    current === undefined
      ? ''
      : t(lost ? 'prodSourceParaOld' : 'prodSourcePara').replace('{n}', String(current))

  /** 「现在」那一段：点过一次就一直留着，切到别的条目再回来也不重复读。 */
  const [now, setNow] = React.useState<string | null>(null)
  const [reading, setReading] = React.useState(false)
  const [unread, setUnread] = React.useState(false)
  const tip = useHoverTip()
  React.useEffect(() => {
    setNow(null)
    setUnread(false)
  }, [item.path])

  const loadNow = async (): Promise<void> => {
    if (item.source === undefined || reading) return
    setReading(true)
    setUnread(false)
    try {
      const doc = await api.readChapter(bookId, item.source)
      const hit = paragraphsOf(doc.content).find((paragraph) => paragraph.index === current)
      setNow(hit === undefined ? '' : hit.text.slice(0, 60))
    } catch {
      // 出处不一定是章节（剧本、设定文档），写作面读不了它——说实话，不装成功。
      setUnread(true)
    } finally {
      setReading(false)
    }
  }

  return (
    <div className={`pr-source ${kind ?? ''}`}>
      <div className="pr-source-head">
        <span
          className="pr-source-doc"
          {...(item.source === undefined
            ? {}
            : tip.tip({ label: item.source, multiline: true }))}
        >
          {sourceLabel(item.source ?? '')}
        </span>
        {para.length > 0 ? <span className="pr-source-para">{para}</span> : null}
        {label.length === 0 ? null : <span className={`pr-source-kind ${kind}`}>{label}</span>}
        <span className="pr-grow" />
        <button className="pr-link" onClick={onOpen}>
          {t('prodOpenInWrite')} →
        </button>
      </div>
      {item.sourceExcerpt === undefined ? null : (
        <blockquote className="pr-quote">
          <span className="pr-quote-lb">{t('prodSourceBefore')}</span>
          {item.sourceExcerpt}
        </blockquote>
      )}
      {kind === 'edited' ? (
        <>
          {now === null ? (
            <button className="pr-link pr-now" onClick={() => void loadNow()} disabled={reading}>
              {reading ? t('prodLoading') : t('prodSourceShowNow')}
            </button>
          ) : now.length === 0 ? (
            <div className="pr-note">{t('prodSourceGone')}</div>
          ) : (
            <blockquote className="pr-quote">
              <span className="pr-quote-lb">{t('prodSourceNow')}</span>
              {now}
            </blockquote>
          )}
          {unread ? <div className="pr-note">{t('prodSourceNotChapter')}</div> : null}
          <div className="pr-note">{t('prodSourceEditedHint')}</div>
        </>
      ) : null}
      {tip.node}
    </div>
  )
}

/** 属性胶囊：枚举是下拉、数字是窄输入；都长得像胶囊，点进去才像控件。 */
function ChipField({
  kind,
  options,
  value,
  onCommit,
}: {
  kind: string
  options?: string[]
  value: string
  onCommit: (value: string) => void
}): React.JSX.Element {
  const [local, setLocal] = React.useState(value)
  React.useEffect(() => setLocal(value), [value])

  if (kind === 'enum') {
    return (
      <span className="pr-chip ed">
        <select value={value} onChange={(event) => onCommit(event.target.value)}>
          <option value="">—</option>
          {(options ?? []).map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      </span>
    )
  }

  return (
    <span className="pr-chip ed">
      <input
        type="number"
        value={local}
        onChange={(event) => setLocal(event.target.value)}
        onBlur={() => {
          if (local !== value) onCommit(local)
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') (event.target as HTMLInputElement).blur()
        }}
      />
    </span>
  )
}

/** 长属性（台词 / 音效）：正文底下一行，标签在左，失焦才提交。 */
function FieldRow({
  label,
  value,
  onCommit,
}: {
  label: string
  value: string
  onCommit: (value: string) => void
}): React.JSX.Element {
  const [local, setLocal] = React.useState(value)
  React.useEffect(() => setLocal(value), [value])

  return (
    <div className="pr-fieldrow">
      <span className="pr-lbl">{label}</span>
      <input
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
