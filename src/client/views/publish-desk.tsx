/**
 * 发布台（Publish desk）: the chapter queue, the release plan and the platform
 * ledger for one book.
 *
 * A modal rather than a fourth pane: the plan is edited once a week, while the
 * queue is checked daily. Both belong to the book header's `⋯`, next to export.
 * The platform does the publishing; this view only makes the next upload obvious.
 */
import * as React from 'react'
import type {
  BookTree,
  PublishFlag,
  PublishPack,
  PublishPlan,
  PublishPlatformBook,
  PublishQueueItem,
  PublishRules,
  PublishState,
  PublishView,
} from '../../core/types'
import { api, messageOf } from '../api'
import { useLocaleId, type ClientContext } from '../ctx'
import { useFocusTrap } from '../focus'
import { PUBLISH_DESK_CSS } from '../publish-css'
import { dialogCard, dialogOverlay, hint, input, uiFont } from '../styles'

type Tab = 'queue' | 'plan' | 'ledger' | 'settings'
type Lang = 'zh' | 'en'

const pick = (lang: Lang, zh: string, en: string): string => (lang === 'en' ? en : zh)

const STATE_LABEL: Record<PublishState, [string, string]> = {
  ready: ['待发', 'Ready'],
  uploaded: ['已上传', 'Uploaded'],
  scheduled: ['已定时', 'Scheduled'],
  published: ['已发布', 'Published'],
  blocked: ['审核未过', 'Rejected'],
  skipped: ['已跳过', 'Skipped'],
}

const FLAG_LABEL: Record<PublishFlag, [string, string]> = {
  late: ['已过计划时间', 'Past its slot'],
  'awaiting-confirm': ['该确认已发了', 'Confirm it went live'],
  stale: ['本地稿已改，平台版本旧', 'Local text changed'],
  short: ['字数偏少', 'Short chapter'],
  'draft-again': ['正文改过，需确认', 'Edited after queuing'],
  'long-title': ['标题偏长', 'Long title'],
  'has-images': ['正文含图片', 'Contains images'],
  orphan: ['记录失联', 'Missing chapter'],
}

function stateLabel(lang: Lang, state: PublishState): string {
  const pair = STATE_LABEL[state]
  return pick(lang, pair[0], pair[1])
}

function when(iso: string | null): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (!Number.isFinite(date.getTime())) return '—'
  const pad = (value: number): string => `${value}`.padStart(2, '0')
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function localInput(iso: string): string {
  const date = new Date(iso)
  if (!Number.isFinite(date.getTime())) return ''
  const pad = (value: number): string => `${value}`.padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text)
    return
  } catch {
    const area = document.createElement('textarea')
    area.value = text
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    document.execCommand('copy')
    area.remove()
  }
}

function download(name: string, text: string): void {
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  anchor.click()
  URL.revokeObjectURL(url)
}

interface PublishDeskProps {
  ctx: ClientContext
  bookId: string
  tree: BookTree
  onClose: () => void
  /** Called after a write, so the tree and the header pill can catch up. */
  onChanged?: () => void
}

export function PublishDesk({ ctx, bookId, tree, onClose, onChanged }: PublishDeskProps) {
  const lang = useLocaleId(ctx)
  const trap = useFocusTrap<HTMLDivElement>(true, onClose)
  const [view, setView] = React.useState<PublishView | null>(null)
  const [tab, setTab] = React.useState<Tab>('queue')
  const [error, setError] = React.useState<string | null>(null)
  const [notice, setNotice] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)
  const [pack, setPack] = React.useState<PublishPack | null>(null)
  const [filter, setFilter] = React.useState<'all' | 'ready' | 'uploaded' | 'odd'>('all')
  const [ask, setAsk] = React.useState<null | {
    title: string
    label: string
    initial: string
    confirm: string
    run: (value: string) => void
  }>(null)

  const load = React.useCallback(async (): Promise<void> => {
    try {
      setView(await api.publish(bookId))
      setError(null)
    } catch (cause) {
      setError(messageOf(cause))
    }
  }, [bookId])

  React.useEffect(() => {
    void load()
  }, [load])

  const run = React.useCallback(
    async (work: () => Promise<PublishView>, done: string): Promise<void> => {
      setBusy(true)
      setError(null)
      try {
        setView(await work())
        setNotice(done)
        onChanged?.()
      } catch (cause) {
        setError(messageOf(cause))
      } finally {
        setBusy(false)
      }
    },
    [onChanged],
  )

  const copyChapter = React.useCallback(
    async (item: PublishQueueItem): Promise<void> => {
      try {
        const result = await api.buildPublishPack({ bookId, chapterIds: [item.chapterId] })
        const file = result.files[0]
        if (!file) throw new Error('empty pack')
        await copyText(file.body)
        setNotice(pick(lang, `已复制「${file.title}」正文`, `Copied “${file.title}”`))
      } catch (cause) {
        setError(messageOf(cause))
      }
    },
    [bookId, lang],
  )

  const openPack = React.useCallback(async (): Promise<void> => {
    setBusy(true)
    try {
      setPack(await api.buildPublishPack({ bookId }))
      setError(null)
    } catch (cause) {
      setError(messageOf(cause))
    } finally {
      setBusy(false)
    }
  }, [bookId])

  if (!view) {
    return (
      <div className="motai-publish pub-demo">
        <style>{PUBLISH_DESK_CSS}</style>
        <div className="pub-scrim">
          <div className="pub-card" style={dialogCard} ref={trap}>
            {error ? (
              <>
                <div className="pub-panel-h">{pick(lang, '发布台读不出来', 'Publish desk failed')}</div>
                <div style={{ color: 'var(--mt-error)', fontSize: uiFont(12) }}>{error}</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className="pub-btn primary" onClick={() => void load()}>
                    {pick(lang, '重试', 'Retry')}
                  </button>
                  <button className="pub-btn" onClick={onClose}>
                    {pick(lang, '关闭', 'Close')}
                  </button>
                </div>
              </>
            ) : (
              <div className="pub-panel-h">{pick(lang, '读取发布台账…', 'Loading…')}</div>
            )}
          </div>
        </div>
      </div>
    )
  }

  const next = view.queue.find((item) => item.state !== 'published') ?? null
  const dueCount = view.attention.due.length
  const readiness = view.readiness
  const reminder = view.reminder

  const filtered =
    filter === 'all'
      ? view.queue
      : filter === 'odd'
        ? view.queue.filter(
            (item) =>
              item.state === 'blocked' ||
              item.flags.some((flag) => flag === 'late' || flag === 'awaiting-confirm' || flag === 'stale'),
          )
        : view.queue.filter((item) => item.state === filter)

  const doneIds = tree.volumes
    .flatMap((volume) => volume.chapters)
    .filter((chapter) => chapter.status === 'done')
    .map((chapter) => chapter.id)
  const known = new Set([...view.queue.map((item) => item.chapterId), ...view.ledger.map((item) => item.chapterId)])
  const addable = doneIds.filter((id) => !known.has(id))

  return (
    <div className="motai-publish pub-demo">
      <style>{PUBLISH_DESK_CSS}</style>
      <div className="pub-scrim">
        <div className="pub-card" ref={trap}>
          <header className="pub-head">
            <div>
              <div className="pub-kicker">MOTAI · {pick(lang, '发布台', 'PUBLISH DESK')}</div>
              <h1 className="pub-title">{tree.book.title}</h1>
              <div className="pub-sub">
                <span>{tree.book.author || pick(lang, '未署名', 'Unnamed')}</span>
                <span className="pub-sep" />
                <span>{pick(lang, '番茄小说 · 连载中', 'Fanqie · Serial')}</span>
                <span className="pub-sep" />
                <span>
                  {tree.volumes.reduce((sum, volume) => sum + volume.chapters.length, 0)} {pick(lang, '章', 'chapters')}
                </span>
              </div>
            </div>
            <div className="pub-head-right">
              <span className="pub-pill">
                <i className="dot" style={{ width: 5, height: 5, borderRadius: '50%', background: 'currentColor' }} />
                {pick(lang, '存稿', 'Buffer')} {view.buffer.count} / {view.buffer.target}
              </span>
              <button className="pub-btn" disabled={busy} onClick={() => void openPack()}>
                {pick(lang, '发布包', 'Pack')}
              </button>
              <button className="pub-close" aria-label={pick(lang, '关闭', 'Close')} onClick={onClose}>×</button>
            </div>
          </header>

          <section className="pub-stats">
            <div className="pub-stat">
              <div className="pub-stat-k">{pick(lang, '下一章', 'NEXT')}</div>
              <div className="pub-stat-v">{next ? next.title : pick(lang, '暂无待发章节', 'Nothing queued')}</div>
              <div className={`pub-stat-m ${next?.flags.includes('late') ? 'warn' : ''}`}>
                {next ? `${when(next.plannedAt)} · ${next.flags.includes('late') ? pick(lang, '已逾期', 'late') : pick(lang, '计划发布', 'planned')}` : '—'}
              </div>
            </div>
            <div className="pub-stat">
              <div className="pub-stat-k">{pick(lang, '存稿缓冲', 'BUFFER')}</div>
              <div className="pub-stat-v">{view.buffer.count} <span className="pub-weak">/ {view.buffer.target} {pick(lang, '章', 'ch.')}</span></div>
              <div className="pub-bar"><i style={{ width: `${Math.min(100, Math.round((view.buffer.count / Math.max(1, view.buffer.target)) * 100))}%` }} /></div>
            </div>
            <div className="pub-stat">
              <div className="pub-stat-k">{pick(lang, '今日待传', 'DUE TODAY')}</div>
              <div className="pub-stat-v">{dueCount} {pick(lang, '章', 'ch.')}</div>
              <div className="pub-stat-m">{view.attention.due.slice(0, 3).map((id) => id.split('/').pop()).join('、') || '—'}</div>
            </div>
            <div className="pub-stat">
              <div className="pub-stat-k">{pick(lang, '平台', 'PLATFORM')}</div>
              <div className="pub-stat-v">{pick(lang, '番茄 · 连载', 'Fanqie · Serial')}</div>
              <div className="pub-stat-m ok">{pick(lang, '准备度', 'Ready')} {readiness.score} / {readiness.total}</div>
            </div>
          </section>

          {tab !== 'queue' ? (
            <div className="pub-alert">
              <i className="pub-alert-dot" />
              {view.attention.late.length + view.attention.stale.length + view.attention.blocked.length > 0
                ? pick(
                    lang,
                    `${view.attention.late.length} 章逾期 · ${view.attention.blocked.length} 章审核未过 · ${view.attention.stale.length} 章版本不一致`,
                    `${view.attention.late.length} late · ${view.attention.blocked.length} rejected · ${view.attention.stale.length} stale`,
                  )
                : pick(lang, '没有需要处理的事项', 'Nothing needs attention')}
              <span className="pub-spacer" />
              <button className="pub-link" onClick={() => setTab('queue')}>{pick(lang, '去队列', 'Open queue')}</button>
            </div>
          ) : null}

          {error ? (
            <div className="pub-alert" style={{ borderColor: 'var(--mt-error)', background: 'transparent', color: 'var(--mt-error)' }}>
              {error}
            </div>
          ) : null}
          {notice ? (
            <div className="pub-alert" style={{ borderColor: 'var(--mt-line-2)', background: 'var(--mt-surface-2)', color: 'var(--mt-text-2)' }}>
              {notice}
            </div>
          ) : null}

          <nav className="pub-tabs">
            <button className={`pub-tab ${tab === 'queue' ? 'active' : ''}`} onClick={() => setTab('queue')}>
              {pick(lang, '队列', 'Queue')}
              {view.attention.late.length + view.attention.blocked.length > 0 ? (
                <span className="pub-tab-badge hot">{view.attention.late.length + view.attention.blocked.length}</span>
              ) : null}
            </button>
            <button className={`pub-tab ${tab === 'plan' ? 'active' : ''}`} onClick={() => setTab('plan')}>
              {pick(lang, '计划', 'Plan')}
            </button>
            <button className={`pub-tab ${tab === 'ledger' ? 'active' : ''}`} onClick={() => setTab('ledger')}>
              {pick(lang, '台账', 'Ledger')}
              <span className="pub-tab-badge">{view.ledger.length}</span>
            </button>
            <button className={`pub-tab ${tab === 'settings' ? 'active' : ''}`} onClick={() => setTab('settings')}>
              {pick(lang, '设置', 'Setup')}
            </button>
          </nav>

          <div className="pub-body">
            {tab === 'queue' ? (
              <QueueTab
                lang={lang}
                view={view}
                filtered={filtered}
                filter={filter}
                busy={busy}
                addable={addable.length}
                onFilter={setFilter}
                onCopy={copyChapter}
                onAdd={() => {
                  if (addable.length === 0) return
                  void run(
                    () =>
                      api.addPublishQueue({
                        bookId,
                        chapterIds: addable,
                        expectedRevision: view.revision,
                      }),
                    pick(lang, `已加入 ${addable.length} 章`, `Queued ${addable.length}`),
                  )
                }}
                onState={(item, to) => {
                  if (to === 'blocked') {
                    setAsk({
                      title: pick(lang, '记录审核未过', 'Mark as rejected'),
                      label: pick(lang, '原因', 'Reason'),
                      initial: item.reason ?? '',
                      confirm: pick(lang, '记录', 'Save'),
                      run: (reason) => {
                        void run(
                          () =>
                            api.setPublishState({
                              bookId,
                              chapterId: item.chapterId,
                              to: 'blocked',
                              reason,
                              expectedRevision: view.revision,
                            }),
                          pick(lang, '已记录', 'Saved'),
                        )
                      },
                    })
                    return
                  }
                  const done =
                    to === 'uploaded'
                      ? pick(lang, '已记下：放进存稿箱', 'Marked uploaded')
                      : to === 'scheduled'
                        ? pick(lang, '已记下：定了时', 'Marked scheduled')
                        : to === 'published'
                          ? pick(lang, '已记下：发布', 'Marked published')
                          : pick(lang, '已更新', 'Updated')
                  void run(
                    () =>
                      api.setPublishState({
                        bookId,
                        chapterId: item.chapterId,
                        to,
                        expectedRevision: view.revision,
                      }),
                    done,
                  )
                }}
                onReflow={() => {
                  void (async () => {
                    setBusy(true)
                    setError(null)
                    try {
                      const result = await api.reflowPublish({ bookId, expectedRevision: view.revision })
                      setView(result.view)
                      setNotice(pick(lang, `重排了 ${result.moved} 章`, `Moved ${result.moved}`))
                      onChanged?.()
                    } catch (cause) {
                      setError(messageOf(cause))
                    } finally {
                      setBusy(false)
                    }
                  })()
                }}
                onPack={() => void openPack()}
              />
            ) : null}
            {tab === 'plan' ? (
              <PlanTab
                lang={lang}
                view={view}
                busy={busy}
                onSave={(plan) =>
                  void run(
                    () => api.savePublishPlan({ bookId, plan, expectedRevision: view.revision }),
                    pick(lang, '计划已保存', 'Plan saved'),
                  )
                }
                onReflow={() => {
                  void (async () => {
                    setBusy(true)
                    try {
                      const result = await api.reflowPublish({ bookId, expectedRevision: view.revision })
                      setView(result.view)
                      setNotice(pick(lang, `重排了 ${result.moved} 章`, `Moved ${result.moved}`))
                      onChanged?.()
                    } catch (cause) {
                      setError(messageOf(cause))
                    } finally {
                      setBusy(false)
                    }
                  })()
                }}
              />
            ) : null}
            {tab === 'ledger' ? <LedgerTab lang={lang} view={view} /> : null}
            {tab === 'settings' ? (
              <SettingsTab
                lang={lang}
                view={view}
                tree={tree}
                busy={busy}
                onSave={(platformBook, rules) =>
                  void run(
                    () =>
                      api.savePublishPlatform({
                        bookId,
                        platformBook,
                        rules,
                        expectedRevision: view.revision,
                      }),
                    pick(lang, '平台信息已保存', 'Platform saved'),
                  )
                }
                onReminder={(enabled) =>
                  void run(
                    () =>
                      api.setPublishReminder({
                        bookId,
                        enabled,
                        time: reminder.time,
                      }),
                    enabled ? pick(lang, '提醒已开启', 'Reminder on') : pick(lang, '提醒已关闭', 'Reminder off'),
                  )
                }
                onPack={() => void openPack()}
              />
            ) : null}
          </div>
        </div>
      </div>

      {pack ? (
        <div style={{ ...dialogOverlay, zIndex: 70 }} onClick={() => setPack(null)}>
          <div style={{ ...dialogCard, width: 'min(760px, 94vw)' }} onClick={(event) => event.stopPropagation()}>
            <div className="pub-panel-h">
              {pick(lang, '发布包', 'Publish pack')}
              <span className="pub-spacer" />
              <button className="pub-btn" onClick={() => setPack(null)}>{pick(lang, '关闭', 'Close')}</button>
            </div>
            <div style={{ ...hint, marginBottom: 8 }}>
              {pick(lang, `共 ${pack.files.length} 章 · ${pack.book.title}`, `${pack.files.length} chapters · ${pack.book.title}`)}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: '52vh', overflow: 'auto' }}>
              {pack.files.map((file) => (
                <div key={file.chapterId} style={{ border: '1px solid var(--mt-line)', borderRadius: 9, padding: '8px 10px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <b style={{ fontSize: uiFont(12.5) }}>{file.title}</b>
                    <span style={{ ...hint, marginLeft: 'auto' }}>{file.words} {pick(lang, '字', 'words')}</span>
                    <button className="pub-mini" onClick={() => void copyText(file.title)}>{pick(lang, '复制标题', 'Copy title')}</button>
                    <button className="pub-mini" onClick={() => void copyText(file.body)}>{pick(lang, '复制正文', 'Copy')}</button>
                  </div>
                  {file.warnings.length > 0 ? (
                    <div style={{ color: 'var(--mt-warn)', fontSize: uiFont(10.5), marginTop: 4 }}>{file.warnings.join(' · ')}</div>
                  ) : null}
                </div>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
              <button
                className="pub-btn primary"
                onClick={() =>
                  download(
                    `${pack.book.title}-${pick(lang, '待发', 'pack')}.txt`,
                    pack.files.map((file) => `${file.title}\n\n${file.body}`).join('\n\n\n'),
                  )
                }
              >
                {pick(lang, '下载合并 .txt', 'Download .txt')}
              </button>
              <button className="pub-btn" onClick={() => void copyText(pack.files.map((file) => `${file.title}\n\n${file.body}`).join('\n\n\n'))}>
                {pick(lang, '复制全部', 'Copy all')}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {ask ? (
        <div style={{ ...dialogOverlay, zIndex: 80 }}>
          <div style={{ ...dialogCard, width: 'min(420px, 92vw)' }}>
            <div className="pub-panel-h">{ask.title}</div>
            <label style={{ ...hint, display: 'block', marginBottom: 6 }}>{ask.label}</label>
            <AskInput
              initial={ask.initial}
              confirm={ask.confirm}
              cancel={pick(lang, '取消', 'Cancel')}
              onCancel={() => setAsk(null)}
              onConfirm={(value) => {
                const runAsk = ask.run
                setAsk(null)
                runAsk(value)
              }}
            />
          </div>
        </div>
      ) : null}

    </div>
  )
}

interface QueueTabProps {
  lang: Lang
  view: PublishView
  filtered: PublishQueueItem[]
  filter: 'all' | 'ready' | 'uploaded' | 'odd'
  busy: boolean
  addable: number
  onFilter: (filter: 'all' | 'ready' | 'uploaded' | 'odd') => void
  onCopy: (item: PublishQueueItem) => void
  onAdd: () => void
  onState: (item: PublishQueueItem, to: PublishState) => void
  onReflow: () => void
  onPack: () => void
}

function QueueTab({
  lang,
  view,
  filtered,
  filter,
  busy,
  addable,
  onFilter,
  onCopy,
  onAdd,
  onState,
  onReflow,
  onPack,
}: QueueTabProps) {
  return (
    <div className="pub-queue">
      <div className="pub-toolbar">
        <div className="pub-filters">
          {(
            [
              ['all', pick(lang, '全部', 'All')],
              ['ready', pick(lang, '待发', 'Ready')],
              ['uploaded', pick(lang, '已传', 'Uploaded')],
              ['odd', pick(lang, '异常', 'Odd')],
            ] as const
          ).map(([id, text]) => (
            <button key={id} className={`pub-filter ${filter === id ? 'active' : ''}`} onClick={() => onFilter(id)}>
              {text}
            </button>
          ))}
        </div>
        <span className="pub-note">
          {pick(lang, '按上传截止排序 · 异常置顶', 'By upload deadline · odd first')}
        </span>
        <span className="pub-spacer" />
        <button className="pub-btn" disabled={busy || addable === 0} onClick={onAdd}>
          {pick(lang, `加入已完成 ${addable} 章`, `Queue ${addable} done`)}
        </button>
        <button className="pub-btn" disabled={busy} onClick={onReflow}>
          {pick(lang, '重排', 'Reflow')}
        </button>
        <button className="pub-btn" disabled={busy} onClick={onPack}>
          {pick(lang, '导出发布包', 'Pack')}
        </button>
      </div>

      <div className="pub-table">
        <div className="pub-tr pub-th">
          <span>{pick(lang, '章节', 'CHAPTER')}</span>
          <span>{pick(lang, '字数', 'WORDS')}</span>
          <span>{pick(lang, '状态', 'STATE')}</span>
          <span>{pick(lang, '计划发布', 'PLANNED')}</span>
          <span>{pick(lang, '上传截止', 'UPLOAD BY')}</span>
          <span style={{ textAlign: 'right' }}>{pick(lang, '操作', 'ACTIONS')}</span>
        </div>
        <div className="pub-rows">
          {filtered.length === 0 ? (
            <div style={{ padding: '26px 18px', color: 'var(--mt-text-3)', fontSize: uiFont(12) }}>
              {pick(
                lang,
                '队列是空的。把已完成的章节加入队列，或在「计划」里设好节奏。',
                'The queue is empty. Add finished chapters, or set a cadence in Plan.',
              )}
            </div>
          ) : (
            filtered.map((item) => {
              const tone = item.flags.includes('stale')
                ? 'stale'
                : item.state === 'blocked'
                  ? 'bad'
                  : item.flags.some((flag) => flag === 'late' || flag === 'draft-again' || flag === 'awaiting-confirm')
                    ? 'attn'
                    : ''
              const notes = item.flags.map((flag) => pick(lang, FLAG_LABEL[flag][0], FLAG_LABEL[flag][1]))
              if (item.reason) notes.unshift(item.reason)
              return (
                <div key={item.chapterId} className={`pub-tr pub-row ${tone}`}>
                  <div className="pub-ch">
                    <div className="pub-ch-title">{item.title}</div>
                    <div className={`pub-ch-meta ${item.state === 'blocked' ? 'bad' : item.flags.includes('stale') ? 'stale' : notes.length > 0 ? 'warn' : ''}`}>
                      {notes.length > 0 ? notes.join(' · ') : pick(lang, '已入队', 'Queued')}
                    </div>
                  </div>
                  <div className="pub-num">{item.words.toLocaleString('zh-CN')}</div>
                  <div>
                    <span className={`pub-chip ${item.state}`}>
                      <i className="dot" />
                      {stateLabel(lang, item.state)}
                    </span>
                  </div>
                  <div className="pub-when">
                    <span>{when(item.plannedAt)}</span>
                    <small>{item.plannedAt ? pick(lang, '计划', 'planned') : '—'}</small>
                  </div>
                  <div className="pub-when">
                    <span>{when(item.uploadBy)}</span>
                    <small>{item.uploadBy ? pick(lang, '截止', 'deadline') : '—'}</small>
                  </div>
                  <div className="pub-actions">
                    {item.state === 'ready' ? (
                      <button className="pub-mini primary" disabled={busy} onClick={() => onState(item, 'uploaded')}>
                        {pick(lang, '标记已传', 'Uploaded')}
                      </button>
                    ) : null}
                    {item.state === 'uploaded' ? (
                      <>
                        <button className="pub-mini primary" disabled={busy} onClick={() => onState(item, 'scheduled')}>
                          {pick(lang, '标记已定时', 'Scheduled')}
                        </button>
                        <button className="pub-mini" disabled={busy} onClick={() => onState(item, 'published')}>
                          {pick(lang, '标记已发', 'Live')}
                        </button>
                      </>
                    ) : null}
                    {item.state === 'scheduled' ? (
                      <button className="pub-mini primary" disabled={busy} onClick={() => onState(item, 'published')}>
                        {pick(lang, '标记已发', 'Live')}
                      </button>
                    ) : null}
                    {item.state === 'blocked' ? (
                      <button className="pub-mini primary" disabled={busy} onClick={() => onState(item, 'ready')}>
                        {pick(lang, '改好重传', 'Retry')}
                      </button>
                    ) : null}
                    {item.state === 'uploaded' || item.state === 'scheduled' ? (
                      <button className="pub-mini bad" disabled={busy} onClick={() => onState(item, 'blocked')}>
                        {pick(lang, '未过', 'Rejected')}
                      </button>
                    ) : null}
                    {item.flags.includes('stale') ? (
                      <button className="pub-mini" disabled={busy} onClick={() => onState(item, 'ready')}>
                        {pick(lang, '重新上传', 'Re-upload')}
                      </button>
                    ) : null}
                    <button className="pub-mini" disabled={busy} onClick={() => onCopy(item)}>
                      {pick(lang, '复制正文', 'Copy')}
                    </button>
                  </div>
                </div>
              )
            })
          )}
        </div>
      </div>

      <div className="pub-foot">
        <span>
          {pick(lang, `队列 ${view.queue.length} 章`, `${view.queue.length} queued`)} ·{' '}
          {pick(lang, `已发 ${view.ledger.filter((item) => item.state === 'published' && !item.retired).length} 章`, `${view.ledger.filter((item) => item.state === 'published' && !item.retired).length} live`)}
        </span>
        <span className="pub-sep" />
        <span>{pick(lang, `缓冲约 ${view.buffer.days} 天`, `~${view.buffer.days} days of buffer`)}</span>
        <span className="pub-spacer" />
        <span className="pub-note">
          {pick(lang, '上传仍由你在番茄存稿箱完成', 'Uploading stays manual in Fanqie')}
        </span>
      </div>
    </div>
  )
}

interface PlanTabProps {
  lang: Lang
  view: PublishView
  busy: boolean
  onSave: (plan: PublishPlan) => void
  onReflow: () => void
}

function PlanTab({ lang, view, busy, onSave, onReflow }: PlanTabProps) {
  const [draft, setDraft] = React.useState<PublishPlan>(view.plan)
  React.useEffect(() => setDraft(view.plan), [view.revision])
  const timesText = draft.cadence.times.join(', ')
  const weekdaysText = draft.cadence.weekdays.join(', ')
  const perDay = draft.cadence.times.length * draft.cadence.chaptersPerSlot
  const weekly = perDay * (draft.cadence.weekdays.length > 0 ? draft.cadence.weekdays.length : 7)
  return (
    <div className="pub-plan">
      <div className="pub-plan-grid">
        <section className="pub-panel">
          <div className="pub-panel-h">
            {pick(lang, '发布节奏', 'Cadence')}
            <span className="pub-weak">
              {pick(lang, `每天 ${perDay} 章`, `${perDay} chapters/day`)}
            </span>
          </div>
          <div className="pub-field">
            <span className="pub-label">{pick(lang, '启用计划', 'Enabled')}</span>
            <span className="pub-value">
              <input
                type="checkbox"
                checked={draft.enabled}
                onChange={(event) => setDraft({ ...draft, enabled: event.target.checked })}
              />
            </span>
          </div>
          <div className="pub-field">
            <span className="pub-label">{pick(lang, '开始时间', 'Starts')}</span>
            <span className="pub-value">
              <input
                className="pub-rule-input"
                style={{ width: 168, textAlign: 'left' }}
                type="datetime-local"
                value={localInput(draft.startAt)}
                onChange={(event) => {
                  const at = new Date(event.target.value)
                  if (Number.isFinite(at.getTime())) setDraft({ ...draft, startAt: at.toISOString() })
                }}
              />
            </span>
          </div>
          <div className="pub-field">
            <span className="pub-label">{pick(lang, '发布时刻', 'Times')}</span>
            <span className="pub-value">
              <input
                className="pub-rule-input"
                style={{ width: 150, textAlign: 'left' }}
                value={timesText}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    cadence: {
                      ...draft.cadence,
                      times: event.target.value.split(/[,，\s]+/).filter(Boolean),
                    },
                  })
                }
              />
              <span className="pub-weak">HH:mm</span>
            </span>
          </div>
          <div className="pub-field">
            <span className="pub-label">{pick(lang, '每槽章数', 'Per slot')}</span>
            <span className="pub-value">
              <input
                className="pub-rule-input"
                type="number"
                min={1}
                max={10}
                value={draft.cadence.chaptersPerSlot}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    cadence: { ...draft.cadence, chaptersPerSlot: Number(event.target.value) || 1 },
                  })
                }
              />
              <span className="pub-weak">{pick(lang, '章 / 次', 'ch. / slot')}</span>
            </span>
          </div>
          <div className="pub-field">
            <span className="pub-label">{pick(lang, '每周几', 'Weekdays')}</span>
            <span className="pub-value">
              <input
                className="pub-rule-input"
                style={{ width: 120, textAlign: 'left' }}
                value={weekdaysText}
                placeholder="1,3,5"
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    cadence: {
                      ...draft.cadence,
                      weekdays: event.target.value
                        .split(/[,，\s]+/)
                        .map(Number)
                        .filter((value) => value >= 1 && value <= 7),
                    },
                  })
                }
              />
              <span className="pub-weak">{pick(lang, '空 = 每天', 'empty = daily')}</span>
            </span>
          </div>
          <div className="pub-field">
            <span className="pub-label">{pick(lang, '上传提前量', 'Upload lead')}</span>
            <span className="pub-value">
              <input
                className="pub-rule-input"
                type="number"
                min={0}
                max={168}
                value={draft.leadHours}
                onChange={(event) => setDraft({ ...draft, leadHours: Number(event.target.value) || 0 })}
              />
              <span className="pub-weak">{pick(lang, '小时', 'hours')}</span>
            </span>
          </div>
          <div className="pub-field">
            <span className="pub-label">{pick(lang, '存稿缓冲', 'Buffer')}</span>
            <span className="pub-value">
              {pick(lang, '目标', 'target')}
              <input
                className="pub-rule-input"
                type="number"
                min={0}
                max={100}
                value={draft.buffer.target}
                onChange={(event) =>
                  setDraft({ ...draft, buffer: { ...draft.buffer, target: Number(event.target.value) || 0 } })
                }
              />
              {pick(lang, '警戒', 'warn')}
              <input
                className="pub-rule-input"
                type="number"
                min={0}
                max={100}
                value={draft.buffer.warnBelow}
                onChange={(event) =>
                  setDraft({ ...draft, buffer: { ...draft.buffer, warnBelow: Number(event.target.value) || 0 } })
                }
              />
            </span>
          </div>
          <div className="pub-field">
            <span className="pub-label">{pick(lang, '例外日期', 'Exceptions')}</span>
            <span className="pub-value" style={{ flex: 1 }}>
              <textarea
                className="pub-rule-input"
                style={{ width: '100%', height: 46, textAlign: 'left', resize: 'vertical' }}
                value={draft.exceptions.join('\n')}
                placeholder="2027-02-01"
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    exceptions: event.target.value.split(/[\n,，\s]+/).filter(Boolean),
                  })
                }
              />
            </span>
          </div>
          <div className="pub-plan-note">
            <div className="pub-plan-note-row">
              <span>{pick(lang, '每周需要', 'Per week')}</span>
              <b>{weekly} {pick(lang, '章', 'ch.')}</b>
            </div>
            <div className="pub-plan-note-row">
              <span>{pick(lang, '当前存稿', 'Now buffered')}</span>
              <b>{view.buffer.count} {pick(lang, `章 · 约 ${view.buffer.days} 天`, `ch. · ~${view.buffer.days} days`)}</b>
            </div>
            <p>{pick(lang, '已上传 / 已定时的章节不会被重排移动；手动改过时间的章节也不会。', 'Uploaded / scheduled chapters never move. Pinned chapters keep their time.')}</p>
          </div>
        </section>

        <section className="pub-panel">
          <div className="pub-panel-h">
            {pick(lang, '接下来 6 章', 'Next 6 chapters')}
            <span className="pub-weak">{pick(lang, '按计划推算', 'from the plan')}</span>
          </div>
          <div className="pub-slots">
            {view.queue.slice(0, 6).map((item) => (
              <div className="pub-slot" key={item.chapterId}>
                <div className="pub-slot-when">
                  <div className="pub-slot-day">{when(item.plannedAt).split(' ')[0] ?? '—'}</div>
                  <div className="pub-slot-time">{when(item.plannedAt).split(' ')[1] ?? ''}</div>
                </div>
                <div className="pub-slot-items">
                  <div className="pub-slot-item">
                    <span>{item.title}</span>
                    <span className={`pub-chip ${item.state}`}>
                      <i className="dot" />
                      {stateLabel(lang, item.state)}
                    </span>
                  </div>
                  <div className="pub-weak" style={{ fontSize: uiFont(10.5) }}>
                    {pick(lang, '上传截止', 'upload by')} {when(item.uploadBy)}
                  </div>
                </div>
              </div>
            ))}
            {view.queue.length === 0 ? (
              <div style={{ color: 'var(--mt-text-3)', fontSize: uiFont(12), padding: '18px 0' }}>
                {pick(lang, '队列为空，先在队列页加入章节。', 'Queue is empty; add chapters first.')}
              </div>
            ) : null}
          </div>
        </section>
      </div>

      <div className="pub-plan-foot">
        <button className="pub-btn primary" disabled={busy} onClick={() => onSave(draft)}>
          {pick(lang, '保存计划', 'Save plan')}
        </button>
        <button className="pub-btn" disabled={busy} onClick={onReflow}>
          {pick(lang, '重排未发布章节', 'Reflow unpublished')}
        </button>
        <span className="pub-hint">
          {pick(lang, '重排只影响待发章节，不会动已上传 / 已定时的章节。', 'Reflow only touches ready chapters.')}
        </span>
      </div>
    </div>
  )
}

function LedgerTab({ lang, view }: { lang: Lang; view: PublishView }) {
  return (
    <div className="pub-ledger">
      <section className="pub-panel">
        <div className="pub-panel-h">
          {pick(lang, '全部记录', 'All records')}
          <span className="pub-weak">{pick(lang, '含已删除与失联', 'incl. deleted / missing')}</span>
        </div>
        <div className="pub-rec pub-rec-th">
          <span>{pick(lang, '章节', 'CHAPTER')}</span>
          <span>{pick(lang, '状态', 'STATE')}</span>
          <span>{pick(lang, '时间', 'WHEN')}</span>
        </div>
        {view.ledger.map((item) => (
          <div className="pub-rec" key={`${item.chapterId}-${item.retired ? 'r' : 'a'}`}>
            <span>
              {item.title}
              {item.retired ? <span style={{ color: 'var(--mt-text-3)', fontSize: uiFont(10) }}> · {pick(lang, '已删除', 'deleted')}</span> : null}
            </span>
            <span>
              <span className={`pub-chip ${item.state}`}>
                <i className="dot" />
                {stateLabel(lang, item.state)}
              </span>
            </span>
            <span className="pub-num">{when(item.publishedAt ?? item.plannedAt)}</span>
          </div>
        ))}
        {view.ledger.length === 0 ? (
          <div style={{ color: 'var(--mt-text-3)', fontSize: uiFont(12), padding: '18px 0' }}>
            {pick(lang, '还没有发布记录。', 'No publish records yet.')}
          </div>
        ) : null}
      </section>
      <section className="pub-panel">
        <div className="pub-panel-h">
          {pick(lang, '操作日志', 'Activity')}
          <span className="pub-weak">{pick(lang, '最近 200 条', 'last 200')}</span>
        </div>
        <div className="pub-log">
          {view.log.slice().reverse().map((entry) => (
            <div className="pub-log-row" key={`${entry.at}-${entry.action}-${entry.chapterId}`}>
              <time>{when(entry.at)}</time>
              <span>
                {entry.chapterId ? `${entry.chapterId.split('/').pop()} · ` : ''}
                {entry.action}
                {entry.detail ? ` · ${entry.detail}` : ''}
              </span>
            </div>
          ))}
          {view.log.length === 0 ? (
            <div style={{ color: 'var(--mt-text-3)', fontSize: uiFont(12) }}>{pick(lang, '还没有操作。', 'No activity yet.')}</div>
          ) : null}
        </div>
      </section>
    </div>
  )
}

interface SettingsTabProps {
  lang: Lang
  view: PublishView
  tree: BookTree
  busy: boolean
  onSave: (platformBook: PublishPlatformBook, rules: PublishRules) => void
  onReminder: (enabled: boolean) => void
  onPack: () => void
}

function SettingsTab({ lang, view, tree, busy, onSave, onReminder, onPack }: SettingsTabProps) {
  const [platformBook, setPlatformBook] = React.useState<PublishPlatformBook>(view.platformBook)
  const [rules, setRules] = React.useState<PublishRules>(view.rules)
  const [title, setTitle] = React.useState(view.platformBook.overrides.title ?? '')
  const [summary, setSummary] = React.useState(view.platformBook.overrides.summary ?? '')
  React.useEffect(() => {
    setPlatformBook(view.platformBook)
    setRules(view.rules)
    setTitle(view.platformBook.overrides.title ?? '')
    setSummary(view.platformBook.overrides.summary ?? '')
  }, [view.revision])

  const cover = tree.book.cover
  const downloadCover = (): void => {
    if (!cover) return
    const anchor = document.createElement('a')
    anchor.href = cover.url
    anchor.download = `${tree.book.title}-cover.${cover.kind === 'svg' ? 'svg' : 'jpg'}`
    anchor.click()
  }

  return (
    <div className="pub-settings">
      <section className="pub-panel">
        <div className="pub-panel-h">
          {pick(lang, '平台档案', 'Platform profile')}
          <span className="pub-weak">{pick(lang, '番茄小说', 'Fanqie')}</span>
        </div>
        <div className="pub-book-row">
          <div
            className="pub-cover"
            style={
              cover
                ? {
                    backgroundImage: `url("${cover.url}")`,
                    backgroundSize: 'cover',
                    backgroundPosition: 'center',
                  }
                : undefined
            }
          />
          <div>
            <div className="pub-book-name">{tree.book.title}</div>
            <div className="pub-book-meta">{tree.book.author || '—'} · {tree.book.schemaVersion === 2 ? pick(lang, '分层书', 'Layered book') : pick(lang, '老布局', 'Legacy layout')}</div>
            <div className="pub-book-meta">{pick(lang, '平台状态由你手填，墨台不抓页面', 'Status is manual; MoTai does not scrape')}</div>
          </div>
        </div>
        <div className="pub-field">
          <span className="pub-label">{pick(lang, '分类', 'Category')}</span>
          <span className="pub-value">
            <input
              className="pub-rule-input"
              style={{ width: 180, textAlign: 'left' }}
              value={platformBook.category}
              onChange={(event) => setPlatformBook({ ...platformBook, category: event.target.value })}
            />
          </span>
        </div>
        <div className="pub-field">
          <span className="pub-label">{pick(lang, '平台标签', 'Tags')}</span>
          <span className="pub-value">
            <input
              className="pub-rule-input"
              style={{ width: 220, textAlign: 'left' }}
              value={platformBook.platformTags.join(', ')}
              onChange={(event) =>
                setPlatformBook({
                  ...platformBook,
                  platformTags: event.target.value.split(/[,，\s]+/).filter(Boolean),
                })
              }
            />
          </span>
        </div>
        <div className="pub-field">
          <span className="pub-label">{pick(lang, '标题覆盖', 'Title override')}</span>
          <span className="pub-value">
            <input
              className="pub-rule-input"
              style={{ width: 220, textAlign: 'left' }}
              value={title}
              placeholder={tree.book.title}
              onChange={(event) => setTitle(event.target.value)}
            />
          </span>
        </div>
        <div className="pub-field">
          <span className="pub-label">{pick(lang, '简介覆盖', 'Summary override')}</span>
          <span className="pub-value">
            <input
              className="pub-rule-input"
              style={{ width: 220, textAlign: 'left' }}
              value={summary}
              placeholder={tree.book.summary}
              onChange={(event) => setSummary(event.target.value)}
            />
          </span>
        </div>
        <div className="pub-field">
          <span className="pub-label">{pick(lang, '平台链接', 'Platform URL')}</span>
          <span className="pub-value">
            <input
              className="pub-rule-input"
              style={{ width: 220, textAlign: 'left' }}
              value={platformBook.url ?? ''}
              placeholder="https://fanqienovel.com/page/…"
              onChange={(event) => setPlatformBook({ ...platformBook, url: event.target.value || null })}
            />
          </span>
        </div>
        <div className="pub-side-block">
          <div className="pub-panel-h">
            {pick(lang, '发布包', 'Publish pack')}
            <span className="pub-weak">{pick(lang, '纯文本 · 按章', 'plain text · per chapter')}</span>
          </div>
          <div style={{ display: 'flex', gap: 8, paddingTop: 8 }}>
            <button className="pub-btn primary" disabled={busy} onClick={onPack}>
              {pick(lang, '生成发布包', 'Build pack')}
            </button>
            <button className="pub-btn" disabled={!cover} onClick={downloadCover}>
              {pick(lang, '导出封面', 'Export cover')}
            </button>
            <button
              className="pub-btn"
              disabled={busy}
              onClick={() => {
                const next = {
                  ...platformBook,
                  overrides: { title: title.trim() || null, summary: summary.trim() || null },
                }
                onSave(next, rules)
              }}
            >
              {pick(lang, '保存平台信息', 'Save platform')}
            </button>
          </div>
        </div>
      </section>

      <div style={{ display: 'flex', minHeight: 0, flexDirection: 'column', gap: 14 }}>
        <section className="pub-panel">
          <div className="pub-panel-h">
            {pick(lang, '平台里程碑', 'Milestones')}
            <span className="pub-weak">
              {Object.values(platformBook.milestones).filter(Boolean).length} / 5
            </span>
          </div>
          {(
            [
              ['account', pick(lang, '账号注册', 'Account'), '2026-11-02'],
              ['verified', pick(lang, '实名认证', 'Verified'), '2026-11-03'],
              ['contracted', pick(lang, '签约', 'Contract'), '2026-11-20'],
              ['bookCreated', pick(lang, '已建书', 'Book created'), '2026-11-21'],
              ['listed', pick(lang, '已上架', 'Listed'), '2026-11-28'],
            ] as const
          ).map(([key, text]) => (
            <label className="pub-check" key={key}>
              <input
                type="checkbox"
                checked={platformBook.milestones[key]}
                onChange={(event) =>
                  setPlatformBook({
                    ...platformBook,
                    milestones: { ...platformBook.milestones, [key]: event.target.checked },
                  })
                }
              />
              <span>{text}</span>
            </label>
          ))}
        </section>

        <section className="pub-panel" style={{ flex: 1 }}>
          <div className="pub-panel-h">
            {pick(lang, '规则与提醒', 'Rules & reminder')}
            <span className="pub-weak">{pick(lang, '软提示，不拦截', 'soft checks')}</span>
          </div>
          {(
            [
              ['minWords', pick(lang, '建议每章字数', 'Min words')],
              ['titleMax', pick(lang, '标题上限', 'Title max')],
              ['summaryMax', pick(lang, '简介上限', 'Summary max')],
              ['tagsMax', pick(lang, '标签上限', 'Tags max')],
            ] as const
          ).map(([key, text]) => (
            <div className="pub-rule" key={key}>
              <span>{text}</span>
              <input
                className="pub-rule-input"
                type="number"
                value={rules[key]}
                onChange={(event) => setRules({ ...rules, [key]: Number(event.target.value) || 0 })}
              />
            </div>
          ))}
          <div className="pub-field" style={{ marginTop: 6 }}>
            <span className="pub-label">{pick(lang, '每日提醒', 'Daily reminder')}</span>
            <span className="pub-value">
              <span className="pub-weak">09:00 · DSH</span>
              <button
                className="pub-switch"
                aria-label={pick(lang, '每日提醒', 'Daily reminder')}
                disabled={!view.reminder.available || busy}
                onClick={() => onReminder(!view.reminder.enabled)}
                style={
                  view.reminder.enabled
                    ? { background: 'var(--mt-accent)', borderColor: 'transparent' }
                    : undefined
                }
              >
                <i
                  style={
                    view.reminder.enabled
                      ? { left: 16, background: 'var(--mt-on-accent)' }
                      : undefined
                  }
                />
              </button>
            </span>
          </div>
          <p className="pub-fineprint">
            {view.reminder.available
              ? pick(
                  lang,
                  '提醒默认关闭；开启后每天 09:00 由 DSH 自动化任务投递到写作会话，只提示，不改稿。',
                  'Off by default. When on, a DSH task nudges the writing session at 09:00; it never edits files.',
                )
              : pick(
                  lang,
                  '当前 profile 没有自动化任务服务；发布台其余功能不受影响。',
                  'No automation service in this profile; the rest of the desk still works.',
                )}
          </p>
        </section>
      </div>
    </div>
  )
}

function AskInput({
  initial,
  confirm,
  cancel,
  onConfirm,
  onCancel,
}: {
  initial: string
  confirm: string
  cancel: string
  onConfirm: (value: string) => void
  onCancel: () => void
}) {
  const [value, setValue] = React.useState(initial)
  return (
    <>
      <input
        autoFocus
        style={{ ...input, height: 30, width: '100%', marginBottom: 12 }}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') onConfirm(value)
          if (event.key === 'Escape') onCancel()
        }}
      />
      <div style={{ display: 'flex', gap: 8 }}>
        <button className="pub-btn primary" onClick={() => onConfirm(value)}>{confirm}</button>
        <button className="pub-btn" onClick={onCancel}>{cancel}</button>
      </div>
    </>
  )
}
