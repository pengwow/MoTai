/**
 * 分镜墙（原型 §1）：按目录分组的卡片墙，一张卡就是一个序列单元。
 *
 * 卡片照原型那句"一张卡回答四个问题"：这是哪一镜（左上）、画面长什么样（缩略图）、
 * 还要不要改（琥珀描边 + 「过期」）、走到哪一步了（三段条）。
 *
 * 卡片长什么样只看形态的 `medium`：视频 16:9 画格、图像 3:4 页卡、音频波形、
 * 纯文本文字卡。加一种**形态**不用改这里，加一种**介质**才要。
 */
import * as React from 'react'
import type { ProdItem, ProductionForm, StaleReport } from '../../core/types'
import { api } from '../api'
import { useTranslate, type ClientContext } from '../ctx'
import { firstLine, frameOf, groupItems, shotLabel, stepsOf } from './prod-lib'
import { useHoverTip } from '../hover-tip'

export interface MakeWallProps {
  ctx: ClientContext
  bookId: string
  items: ProdItem[]
  form: ProductionForm
  stale: StaleReport | null
  /** 目录 → 场景名；没有就显示目录名。 */
  sceneTitles: Record<string, string>
  selected: string | null
  onSelect: (path: string) => void
  onAdd: (dir: string) => void
  /** 删一张卡：视图那边统一确认、删盘、重载。 */
  onRemove: (item: ProdItem) => void
}

/** 索引跳转用的锚点 id：目录里可能有 `/`，换成 `-`。 */
export function sceneAnchor(dir: string): string {
  return `mt-scene-${dir.replace(/[^\w-]+/g, '-') || 'root'}`
}

const VIDEO_EXT = /\.(mp4|webm|mov|mkv)$/i

export function MakeWall({
  ctx,
  bookId,
  items,
  form,
  stale,
  sceneTitles,
  selected,
  onSelect,
  onAdd,
  onRemove,
}: MakeWallProps): React.JSX.Element {
  const t = useTranslate(ctx)
  const groups = React.useMemo(() => groupItems(items), [items])
  let flat = 0

  return (
    <div className="pr-board">
      {/* 删掉最后一场之后也会走到这里：给一句话，不让人对着一片空白。 */}
      {groups.length === 0 ? (
        <div className="pr-empty pr-board-empty">
          <div className="pr-empty-t">{t('prodNoItems')}</div>
          <div className="pr-note">{t('prodNoItemsHint')}</div>
        </div>
      ) : null}
      {groups.map((group) => {
        const leaf = group.dir.slice(group.dir.lastIndexOf('/') + 1)
        const named = sceneTitles[group.dir]
        const title = group.dir.length === 0 ? t('prodRoot') : (named ?? leaf)
        const id = group.dir.length === 0 || named === undefined ? null : leaf
        const total = group.items.reduce((sum, item) => sum + secondsOf(item), 0)
        return (
          <React.Fragment key={group.dir || 'root'}>
            <div className="pr-scene" id={sceneAnchor(group.dir)} data-scene={group.dir}>
              <span className="pr-caret">▾</span>
              {id === null ? null : <span className="pr-scene-id">{id}</span>}
              <span>{title}</span>
              <span className="pr-sub">·</span>
              <span className="pr-sub">
                {t('prodUnitCount').replace('{n}', String(group.items.length)).replace('{unit}', form.unit)}
              </span>
              {total > 0 ? (
                <>
                  <span className="pr-sub">·</span>
                  <span className="pr-sub">{total.toFixed(1)}s</span>
                </>
              ) : null}
            </div>
            <div className="pr-wall">
              {group.items.map((item) => (
                <Card
                  key={item.path}
                  ctx={ctx}
                  bookId={bookId}
                  item={item}
                  form={form}
                  stale={stale}
                  variant={(flat += 1) % 3}
                  on={item.path === selected}
                  onSelect={onSelect}
                  onRemove={onRemove}
                />
              ))}
              <Vacant
                steps={form.executor ? 3 : 1}
                shape={form.medium}
                label={t('prodNewItem')}
                cap={t('prodNotStarted')}
                onClick={() => onAdd(group.dir)}
              />
            </div>
          </React.Fragment>
        )
      })}
    </div>
  )
}

function secondsOf(item: ProdItem): number {
  const raw = item.fields.dur ?? item.fields.duration ?? ''
  const value = Number(raw)
  return Number.isFinite(value) && value > 0 ? value : 0
}

function Card({
  ctx,
  bookId,
  item,
  form,
  stale,
  variant,
  on,
  onSelect,
  onRemove,
}: {
  ctx: ClientContext
  bookId: string
  item: ProdItem
  form: ProductionForm
  stale: StaleReport | null
  variant: number
  on: boolean
  onSelect: (path: string) => void
  onRemove: (item: ProdItem) => void
}): React.JSX.Element {
  const t = useTranslate(ctx)
  const tip = useHoverTip()
  const isStale = stale?.items[item.path] === true
  const steps = stepsOf(item, form, stale)
  const frame = frameOf(stale, item.path)
  const no = shotLabel(item.path, form)
  const dur = secondsOf(item)
  const line = firstLine(item.body)
  const variantClass = variant === 1 ? ' v1' : variant === 2 ? ' v2' : ''

  const thumb =
    form.medium === 'video' ? `pr-thumb${variantClass}`
    : form.medium === 'image' ? 'pr-thumb leaf'
    : form.medium === 'audio' ? 'pr-thumb wave'
    : 'pr-thumb textcard'

  return (
    <div
      className={`pr-card${on ? ' on' : ''}${isStale ? ' stale' : ''}`}
      data-item={item.path}
      onClick={() => onSelect(item.path)}
      {...tip.tip({ label: item.title, multiline: true })}
    >
      <div className={thumb}>
        {frame !== null && form.medium === 'video' && VIDEO_EXT.test(frame) ? (
          <video src={api.prodMediaUrl(bookId, frame)} muted playsInline preload="metadata" />
        ) : frame !== null && form.medium !== 'audio' ? (
          <img className="pr-frame" src={api.prodMediaUrl(bookId, frame)} alt={item.title} />
        ) : form.medium === 'text' ? (
          <span className="pr-typeline">{line || item.title}</span>
        ) : form.medium === 'audio' ? (
          <Wave />
        ) : (
          <span className="pr-ghost">{form.medium === 'video' ? '▶' : '▧'}</span>
        )}
        <span className="pr-no">{no}</span>
        {isStale ? <span className="pr-flag">{t('prodStaleShort')}</span> : null}
        {dur > 0 && form.medium !== 'text' ? <span className="pr-dur">{dur}s</span> : null}
      </div>
      <button
        className="pr-del"
        {...tip.tip({ label: t('prodDeleteTip') })}
        onMouseEnter={(event) => {
          // 卡片本身也有一张说明卡：停在删除键上时只该显示这一张。
          event.stopPropagation()
          tip.tip({ label: t('prodDeleteTip') }).onMouseEnter(event)
        }}
        onClick={(event) => {
          event.stopPropagation()
          onRemove(item)
        }}
      >
        ×
      </button>
      <div className={`pr-cap${line.length === 0 ? ' none' : ''}`}>
        {form.medium === 'text' ? item.title : (line || item.title)}
      </div>
      <div className="pr-steps">
        {steps.map((done, index) => (
          <i key={index} className={done ? 'on' : ''} />
        ))}
      </div>
      {tip.node}
    </div>
  )
}

/** 空镜不是另一个按钮，而是卡片里挖出来的一格。 */
function Vacant({
  steps,
  shape,
  label,
  cap,
  onClick,
}: {
  steps: number
  shape: ProductionForm['medium']
  label: string
  cap: string
  onClick: () => void
}): React.JSX.Element {
  const cls = shape === 'image' ? ' leaf' : shape === 'text' ? ' text' : ''
  const tip = useHoverTip()
  return (
    <div className="pr-card">
      <button className={`pr-vacant${cls}`} onClick={onClick} {...tip.tip({ label, multiline: true })}>
        <span className="pr-plus">＋</span>
      </button>
      <div className="pr-cap none">{cap}</div>
      <div className="pr-steps">
        {Array.from({ length: steps }, (_, index) => (
          <i key={index} className="none" />
        ))}
      </div>
      {tip.node}
    </div>
  )
}

/** 音频没有画面，用一排固定高度的竖条当占位（不做真波形分析）。 */
const WAVE = [40, 72, 55, 88, 30, 66, 44, 58, 22, 70, 36, 52, 64, 48, 78, 34, 60, 46, 26, 56]

function Wave(): React.JSX.Element {
  return (
    <span className="pr-wave">
      {WAVE.map((height, index) => (
        <i
          key={index}
          className={index % 5 === 1 ? 'hit' : ''}
          style={{ height: `${height}%` }}
        />
      ))}
    </span>
  )
}
