/**
 * 分镜墙（设计稿 §6.3）：按目录分组的卡片墙，一张卡就是一个序列单元。
 *
 * 卡片长什么样由形态的 `medium` 决定——视频是 16:9 画格、图像是 3:4、音频是波形、
 * 纯文本是一张文字卡。所以"加一种形态"不用改这里，只有新的**介质**才需要动代码。
 */
import * as React from 'react'
import type { ProdItem, ProductionForm, StaleReport } from '../../core/types'
import { api } from '../api'
import { useTranslate, type ClientContext } from '../ctx'
import { cardCaption, firstLine, frameOf, groupItems, shotLabel, stepsOf } from './prod-lib'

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
  onOpenScene?: (dir: string) => void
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
  onOpenScene,
}: MakeWallProps): React.JSX.Element {
  const t = useTranslate(ctx)
  const groups = React.useMemo(() => groupItems(items), [items])

  if (items.length === 0) {
    return (
      <div className="pr-board">
        <div className="pr-empty">
          <div>{t('prodNoItems')}</div>
          <div className="pr-note" style={{ marginTop: 6 }}>
            {t('prodNoItemsHint')}
          </div>
          <div style={{ marginTop: 10 }}>
            <button className="pr-btn pri" onClick={() => onAdd('')}>
              ＋ {t('prodNewItem')}
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="pr-board">
      {groups.map((group) => {
        const title = group.dir.length === 0
          ? t('prodRoot')
          : (sceneTitles[group.dir] ?? group.dir.slice(group.dir.lastIndexOf('/') + 1))
        return (
          <React.Fragment key={group.dir || 'root'}>
            <div className="pr-scene" id={sceneAnchor(group.dir)} data-scene={group.dir}>
              <span>{title}</span>
              <span className="pr-scene-n">
                {t('prodUnitCount')
                  .replace('{n}', String(group.items.length))
                  .replace('{unit}', form.unit)}
              </span>
              {onOpenScene ? (
                <button
                  className="pr-btn pr-plus"
                  title={t('prodNewItem')}
                  onClick={() => onOpenScene(group.dir)}
                >
                  ＋
                </button>
              ) : null}
              <span style={{ flex: 1 }} />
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
                  on={item.path === selected}
                  onSelect={onSelect}
                />
              ))}
              <button
                className={`pr-vacant${form.medium === 'image' ? ' leaf' : ''}`}
                onClick={() => onAdd(group.dir)}
                title={t('prodNewItem')}
              >
                <span>＋</span>
                <span>{t('prodNewItem')}</span>
              </button>
            </div>
          </React.Fragment>
        )
      })}
    </div>
  )
}

function Card({
  ctx,
  bookId,
  item,
  form,
  stale,
  on,
  onSelect,
}: {
  ctx: ClientContext
  bookId: string
  item: ProdItem
  form: ProductionForm
  stale: StaleReport | null
  on: boolean
  onSelect: (path: string) => void
}): React.JSX.Element {
  const t = useTranslate(ctx)
  const isStale = stale?.items[item.path] === true
  const steps = stepsOf(item, form, stale)
  const frame = frameOf(stale, item.path)
  const caption = cardCaption(item, form)
  const no = shotLabel(item.path, form)
  const dur = item.fields.dur ?? item.fields.duration ?? ''

  const thumb =
    form.medium === 'video' ? 'pr-thumb'
    : form.medium === 'image' ? 'pr-thumb leaf'
    : form.medium === 'audio' ? 'pr-thumb wave'
    : 'pr-thumb textcard'

  return (
    <div
      className={`pr-card${on ? ' on' : ''}${isStale ? ' stale' : ''}`}
      onClick={() => onSelect(item.path)}
      title={item.title}
    >
      <div className={thumb}>
        {frame !== null ? (
          VIDEO_EXT.test(frame) ? (
            <video src={api.prodMediaUrl(bookId, frame)} muted playsInline preload="metadata" />
          ) : form.medium === 'audio' ? (
            <Wave />
          ) : (
            <img className="pr-frame" src={api.prodMediaUrl(bookId, frame)} alt={item.title} />
          )
        ) : form.medium === 'text' ? (
          <span className="pr-typeline">{firstLine(item.body) || item.title}</span>
        ) : form.medium === 'audio' ? (
          <Wave />
        ) : (
          <span className="pr-typeline">{t('prodNoFrame')}</span>
        )}
        <span className="pr-no">{no}</span>
        {isStale ? <span className="pr-flag">●</span> : null}
        {dur.length > 0 ? <span className="pr-dur">{dur}s</span> : null}
      </div>
      <div className="pr-cap">{caption}</div>
      <div className="pr-steps">
        {steps.map((done, index) => (
          <i key={index} className={done ? 'on' : ''} />
        ))}
      </div>
    </div>
  )
}

/** 音频没有画面，用一排固定高度的竖条当占位（不做真波形分析）。 */
const WAVE = [6, 12, 8, 16, 20, 11, 17, 9, 21, 13, 7, 15, 19, 10, 14, 8, 18, 12, 6, 16]

function Wave(): React.JSX.Element {
  return (
    <span className="pr-wave">
      {WAVE.map((height, index) => (
        <i key={index} style={{ height }} />
      ))}
    </span>
  )
}
