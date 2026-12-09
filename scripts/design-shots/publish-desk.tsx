/**
 * Publish desk prototype (design shot only).
 *
 * This is the visual proposal for `docs/specs/2026-12-09-motai-publish-design.md`.
 * It is NOT wired into the panel yet: the harness mounts it over the real project
 * view so the shot shows the actual app behind the modal, the real theme tokens
 * and the real type scale. Nothing here imports a host API.
 */
import { useState } from 'react'
import { MT_THEME_CSS } from '../../src/client/theme'

export type Tab = 'plan' | 'queue' | 'ledger' | 'settings'
type State = 'ready' | 'uploaded' | 'scheduled' | 'published' | 'blocked' | 'stale' | 'skipped'

const STATE: Record<State, { label: string; cls: string }> = {
  ready: { label: '待发', cls: 'ready' },
  uploaded: { label: '已上传', cls: 'uploaded' },
  scheduled: { label: '已定时', cls: 'scheduled' },
  published: { label: '已发布', cls: 'published' },
  blocked: { label: '审核未过', cls: 'blocked' },
  stale: { label: '版本不一致', cls: 'stale' },
  skipped: { label: '已跳过', cls: 'ready' },
}

interface Row {
  no: number
  title: string
  words: number
  state: State
  plan: string
  planHint: string
  deadline: string
  deadlineHint: string
  note?: string
  tone?: 'attn' | 'bad' | 'stale'
  actions: Array<{ label: string; primary?: boolean }>
}

const ROWS: Row[] = [
  {
    no: 16,
    title: '旧约',
    words: 3842,
    state: 'ready',
    plan: '12-09 12:00',
    planHint: '今天 · 已过',
    deadline: '12-08 12:00',
    deadlineHint: '已逾期',
    note: '已逾期 1 小时 40 分',
    tone: 'attn',
    actions: [{ label: '标记已传', primary: true }, { label: '复制正文' }],
  },
  {
    no: 17,
    title: '雪落',
    words: 4210,
    state: 'ready',
    plan: '12-10 12:00',
    planHint: '明天',
    deadline: '12-09 12:00',
    deadlineHint: '已到截止',
    note: '今天 12:00 前要进存稿箱',
    tone: 'attn',
    actions: [{ label: '标记已传', primary: true }, { label: '复制正文' }],
  },
  {
    no: 18,
    title: '余烬',
    words: 3760,
    state: 'blocked',
    plan: '12-10 20:00',
    planHint: '明天',
    deadline: '12-09 20:00',
    deadlineHint: '今晚',
    note: '审核未过：第 3 段含平台限制词',
    tone: 'bad',
    actions: [{ label: '看原因' }, { label: '重传' }],
  },
  {
    no: 12,
    title: '夜航',
    words: 4508,
    state: 'scheduled',
    plan: '12-09 20:00',
    planHint: '今晚',
    deadline: '12-08 20:00',
    deadlineHint: '已传',
    actions: [{ label: '标记已发', primary: true }],
  },
  {
    no: 13,
    title: '空渡',
    words: 3996,
    state: 'scheduled',
    plan: '12-10 12:00',
    planHint: '明天',
    deadline: '12-09 12:00',
    deadlineHint: '今天',
    actions: [{ label: '标记已发' }],
  },
  {
    no: 14,
    title: '归潮',
    words: 4120,
    state: 'uploaded',
    plan: '12-10 20:00',
    planHint: '明天',
    deadline: '12-09 20:00',
    deadlineHint: '今晚',
    note: '已进存稿箱，还没设定时',
    actions: [{ label: '标记已定时', primary: true }],
  },
  {
    no: 15,
    title: '断桥',
    words: 3680,
    state: 'uploaded',
    plan: '12-11 12:00',
    planHint: '后天',
    deadline: '12-10 12:00',
    deadlineHint: '明天',
    actions: [{ label: '标记已定时' }],
  },
  {
    no: 19,
    title: '长明',
    words: 4020,
    state: 'stale',
    plan: '12-11 12:00',
    planHint: '后天',
    deadline: '12-10 12:00',
    deadlineHint: '明天',
    note: '本地稿已改，平台版本旧',
    tone: 'stale',
    actions: [{ label: '重新上传' }, { label: '接受本地' }],
  },
]

const SLOTS = [
  {
    day: '今天',
    time: '20:00',
    items: [
      { title: '第 12 章 夜航', state: 'scheduled' as State },
    ],
  },
  {
    day: '明天',
    time: '12:00',
    items: [
      { title: '第 13 章 空渡', state: 'scheduled' as State },
      { title: '第 17 章 雪落', state: 'ready' as State },
    ],
  },
  {
    day: '明天',
    time: '20:00',
    items: [
      { title: '第 14 章 归潮', state: 'uploaded' as State },
      { title: '第 18 章 余烬', state: 'blocked' as State },
    ],
  },
  {
    day: '12-11',
    time: '12:00',
    items: [
      { title: '第 15 章 断桥', state: 'uploaded' as State },
      { title: '第 19 章 长明', state: 'stale' as State },
    ],
  },
  {
    day: '12-11',
    time: '20:00',
    items: [{ title: '第 21 章 雪夜', state: 'ready' as State }],
  },
  {
    day: '12-12',
    time: '12:00',
    items: [{ title: '第 22 章 灯尽', state: 'ready' as State }],
  },
]

const LOG = [
  { at: '12:10', text: '第 14 章 归潮 标记为「已上传」' },
  { at: '12:08', text: '第 12 章 夜航 设定时 12-09 20:00' },
  { at: '11:42', text: '第 19 章 长明 正文修改，出现版本不一致' },
  { at: '10:15', text: '第 18 章 余烬 审核未过，原因已记录' },
  { at: '09:30', text: '计划保存：每日 12:00 / 20:00，每槽 2 章' },
]

const CSS = `
.pub-demo {
  --pub-uploaded: #4f7186;
  --pub-scheduled: #96681d;
  --pub-published: #4b7a5e;
  --pub-blocked: #b0342a;
  --pub-stale: #a85f27;
  min-height: 100%;
}
body[data-ds-dark-theme] .pub-demo {
  --pub-uploaded: #8fb4c7;
  --pub-scheduled: #d3a95f;
  --pub-published: #82b294;
  --pub-blocked: #e08074;
  --pub-stale: #d99a63;
}

.pub-scrim {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(38, 28, 16, 0.36);
  backdrop-filter: blur(2.5px) saturate(0.92);
}
body[data-ds-dark-theme] .pub-scrim {
  background: rgba(0, 0, 0, 0.56);
}

.pub-card {
  width: min(1120px, 94vw);
  height: min(820px, 92vh);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--mt-line-2);
  border-radius: 16px;
  background: var(--mt-surface);
  box-shadow: 0 32px 90px rgba(40, 28, 14, 0.32);
}
body[data-ds-dark-theme] .pub-card {
  box-shadow: 0 32px 90px rgba(0, 0, 0, 0.62);
}

.pub-head {
  display: flex;
  align-items: flex-start;
  gap: 16px;
  padding: 20px 24px 0;
}
.pub-kicker {
  font-size: 10.5px;
  font-weight: 650;
  letter-spacing: 0.18em;
  color: var(--mt-text-3);
}
.pub-title {
  margin: 4px 0 2px;
  font-family: var(--mt-serif);
  font-size: 24px;
  font-weight: 600;
  letter-spacing: 0.04em;
}
.pub-sub {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12.5px;
  color: var(--mt-text-2);
}
.pub-sep {
  width: 1px;
  height: 10px;
  background: var(--mt-line-3);
}
.pub-head-right {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 8px;
}
.pub-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 27px;
  padding: 0 10px;
  border: 1px solid var(--mt-warn-line);
  border-radius: 999px;
  background: var(--mt-warn-bg);
  color: var(--mt-warn);
  font-size: 11.5px;
  font-weight: 600;
  white-space: nowrap;
}
.pub-close {
  width: 28px;
  height: 28px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--mt-text-3);
  font: inherit;
  font-size: 18px;
  line-height: 1;
}

.pub-stats {
  display: grid;
  grid-template-columns: 1.45fr 1fr 1fr 1.05fr;
  gap: 10px;
  padding: 15px 24px 0;
}
.pub-stat {
  min-width: 0;
  padding: 9px 12px 10px;
  border: 1px solid var(--mt-line);
  border-radius: 10px;
  background: var(--mt-surface-2);
}
.pub-stat-k {
  font-size: 10px;
  letter-spacing: 0.12em;
  color: var(--mt-text-3);
}
.pub-stat-v {
  margin-top: 3px;
  overflow: hidden;
  font-size: 14px;
  font-weight: 650;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.pub-stat-v.weak {
  color: var(--mt-text-2);
  font-weight: 500;
}
.pub-stat-m {
  margin-top: 2px;
  overflow: hidden;
  font-size: 10.5px;
  color: var(--mt-text-2);
  white-space: nowrap;
  text-overflow: ellipsis;
}
.pub-stat-m.warn { color: var(--mt-warn); }
.pub-stat-m.ok { color: var(--mt-ok); }
.pub-weak { color: var(--mt-text-3); font-size: 11px; font-weight: 500; }
.pub-bar {
  height: 3px;
  margin-top: 7px;
  overflow: hidden;
  border-radius: 2px;
  background: var(--mt-line-2);
}
.pub-bar > i {
  display: block;
  height: 100%;
  border-radius: 2px;
  background: var(--mt-warn);
}

.pub-alert {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 11px 24px 0;
  padding: 7px 11px;
  border: 1px solid var(--mt-warn-line);
  border-radius: 9px;
  background: var(--mt-warn-bg);
  color: var(--mt-warn);
  font-size: 11.5px;
}
.pub-alert-dot {
  width: 6px;
  height: 6px;
  flex: 0 0 auto;
  border-radius: 50%;
  background: currentColor;
}
.pub-link {
  border: 0;
  background: transparent;
  color: var(--mt-accent);
  font: inherit;
  font-size: 11.5px;
  padding: 0;
  white-space: nowrap;
}

.pub-tabs {
  display: flex;
  gap: 2px;
  margin-top: 13px;
  padding: 0 24px;
  border-bottom: 1px solid var(--mt-line);
}
.pub-tab {
  position: relative;
  display: flex;
  align-items: center;
  gap: 6px;
  height: 36px;
  padding: 0 12px;
  border: 0;
  background: transparent;
  color: var(--mt-text-3);
  font: inherit;
  font-size: 13px;
}
.pub-tab.active { color: var(--mt-text); font-weight: 600; }
.pub-tab.active::after {
  content: '';
  position: absolute;
  right: 10px;
  bottom: -1px;
  left: 10px;
  height: 2px;
  border-radius: 2px;
  background: var(--mt-accent);
}
.pub-tab-badge {
  display: flex;
  min-width: 16px;
  height: 16px;
  align-items: center;
  justify-content: center;
  padding: 0 5px;
  border-radius: 8px;
  background: var(--mt-surface-3);
  color: var(--mt-text-2);
  font-size: 10px;
}
.pub-tab-badge.hot { background: var(--mt-warn-bg); color: var(--mt-warn); }

.pub-body { display: flex; flex: 1; min-height: 0; flex-direction: column; }

/* queue */
.pub-queue {
  display: flex;
  flex: 1;
  min-height: 0;
  flex-direction: column;
  gap: 10px;
  padding: 14px 24px 16px;
}
.pub-toolbar { display: flex; align-items: center; gap: 8px; }
.pub-filters {
  display: flex;
  gap: 3px;
  padding: 3px;
  border: 1px solid var(--mt-line);
  border-radius: 9px;
  background: var(--mt-surface-2);
}
.pub-filter {
  height: 24px;
  padding: 0 9px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--mt-text-3);
  font: inherit;
  font-size: 11.5px;
}
.pub-filter.active {
  background: var(--mt-surface);
  color: var(--mt-text);
  box-shadow: var(--mt-shadow);
}
.pub-note { margin-left: 2px; font-size: 11px; color: var(--mt-text-3); }
.pub-spacer { flex: 1 1 auto; }
.pub-btn {
  height: 28px;
  padding: 0 11px;
  border: 1px solid var(--mt-line-2);
  border-radius: 8px;
  background: var(--mt-surface);
  color: var(--mt-text-2);
  font: inherit;
  font-size: 12px;
  white-space: nowrap;
}
.pub-btn.primary {
  border-color: transparent;
  background: var(--mt-accent);
  color: var(--mt-on-accent);
}

.pub-table {
  display: flex;
  flex: 1;
  min-height: 0;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--mt-line);
  border-radius: 12px;
  background: var(--mt-surface);
}
.pub-tr {
  display: grid;
  grid-template-columns: 1.6fr 0.55fr 0.95fr 1fr 1fr 1.5fr;
  align-items: center;
  gap: 8px;
  padding: 0 14px;
}
.pub-th {
  height: 32px;
  border-bottom: 1px solid var(--mt-line);
  background: var(--mt-surface-2);
  color: var(--mt-text-3);
  font-size: 10px;
  letter-spacing: 0.1em;
}
.pub-rows { flex: 1; min-height: 0; overflow: hidden; }
.pub-row {
  min-height: 57px;
  border-bottom: 1px solid var(--mt-line);
  font-size: 12.5px;
}
.pub-row:last-child { border-bottom: 0; }
.pub-row.attn { background: linear-gradient(90deg, rgba(150, 104, 29, 0.08), transparent 58%); }
.pub-row.bad { background: linear-gradient(90deg, rgba(176, 52, 42, 0.06), transparent 58%); }
.pub-row.stale { background: linear-gradient(90deg, rgba(168, 95, 39, 0.08), transparent 58%); }
body[data-ds-dark-theme] .pub-row.attn { background: linear-gradient(90deg, rgba(211, 169, 95, 0.1), transparent 58%); }
body[data-ds-dark-theme] .pub-row.bad { background: linear-gradient(90deg, rgba(224, 128, 116, 0.09), transparent 58%); }
body[data-ds-dark-theme] .pub-row.stale { background: linear-gradient(90deg, rgba(217, 154, 99, 0.1), transparent 58%); }

.pub-ch { min-width: 0; }
.pub-ch-title {
  overflow: hidden;
  font-weight: 600;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.pub-ch-meta {
  margin-top: 1px;
  overflow: hidden;
  color: var(--mt-text-3);
  font-size: 10.5px;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.pub-ch-meta.warn { color: var(--mt-warn); }
.pub-ch-meta.bad { color: var(--mt-error); }
.pub-ch-meta.stale { color: var(--pub-stale); }
.pub-num { color: var(--mt-text-2); font-family: var(--mt-mono); font-size: 11px; }
.pub-when { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.pub-when > span { font-size: 12px; }
.pub-when > small { color: var(--mt-text-3); font-size: 10.5px; }

.pub-chip {
  display: inline-flex;
  height: 21px;
  align-items: center;
  gap: 5px;
  padding: 0 7px;
  border: 1px solid var(--mt-line-2);
  border-radius: 999px;
  background: var(--mt-surface);
  color: var(--mt-text-2);
  font-size: 10.5px;
  white-space: nowrap;
}
.pub-chip .dot { width: 5px; height: 5px; border-radius: 50%; background: currentColor; }
.pub-chip.uploaded { border-color: color-mix(in srgb, var(--pub-uploaded) 36%, transparent); background: color-mix(in srgb, var(--pub-uploaded) 9%, transparent); color: var(--pub-uploaded); }
.pub-chip.scheduled { border-color: color-mix(in srgb, var(--pub-scheduled) 36%, transparent); background: color-mix(in srgb, var(--pub-scheduled) 9%, transparent); color: var(--pub-scheduled); }
.pub-chip.published { border-color: color-mix(in srgb, var(--pub-published) 36%, transparent); background: color-mix(in srgb, var(--pub-published) 9%, transparent); color: var(--pub-published); }
.pub-chip.blocked { border-color: color-mix(in srgb, var(--pub-blocked) 38%, transparent); background: color-mix(in srgb, var(--pub-blocked) 9%, transparent); color: var(--pub-blocked); }
.pub-chip.stale { border-color: color-mix(in srgb, var(--pub-stale) 38%, transparent); background: color-mix(in srgb, var(--pub-stale) 9%, transparent); color: var(--pub-stale); }
.pub-chip.ready { color: var(--mt-text-2); }

.pub-actions { display: flex; justify-content: flex-end; gap: 6px; }
.pub-mini {
  height: 24px;
  padding: 0 8px;
  border: 1px solid var(--mt-line-2);
  border-radius: 7px;
  background: var(--mt-surface);
  color: var(--mt-text-2);
  font: inherit;
  font-size: 11px;
  white-space: nowrap;
}
.pub-mini.primary {
  border-color: transparent;
  background: var(--mt-accent);
  color: var(--mt-on-accent);
}
.pub-foot {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--mt-text-3);
  font-size: 11px;
}

/* plan */
.pub-plan {
  display: flex;
  flex: 1;
  min-height: 0;
  flex-direction: column;
  gap: 12px;
  padding: 14px 24px 16px;
}
.pub-plan-grid {
  display: grid;
  flex: 1;
  min-height: 0;
  grid-template-columns: 1.06fr 0.94fr;
  gap: 14px;
}
.pub-panel {
  display: flex;
  min-height: 0;
  flex-direction: column;
  overflow: hidden;
  padding: 14px 16px;
  border: 1px solid var(--mt-line);
  border-radius: 12px;
  background: var(--mt-surface);
}
.pub-panel-h {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 4px;
  font-size: 12px;
  font-weight: 650;
  letter-spacing: 0.04em;
}
.pub-panel-h .pub-weak { margin-left: auto; font-weight: 400; }
.pub-field {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 9px 0;
  border-bottom: 1px dashed var(--mt-line);
}
.pub-field:last-child { border-bottom: 0; }
.pub-label { color: var(--mt-text-2); font-size: 12px; }
.pub-value {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 5px;
  color: var(--mt-text);
  font-size: 12.5px;
}
.pub-seg {
  display: flex;
  gap: 2px;
  padding: 2px;
  border: 1px solid var(--mt-line);
  border-radius: 7px;
  background: var(--mt-surface-2);
}
.pub-seg > span {
  height: 20px;
  padding: 0 8px;
  border-radius: 5px;
  color: var(--mt-text-3);
  font-size: 11px;
  line-height: 20px;
}
.pub-seg > span.on { background: var(--mt-surface); color: var(--mt-text); box-shadow: var(--mt-shadow); }
.pub-tag {
  display: inline-flex;
  height: 22px;
  align-items: center;
  padding: 0 7px;
  border: 1px solid var(--mt-line-2);
  border-radius: 6px;
  background: var(--mt-surface-2);
  font-family: var(--mt-mono);
  font-size: 11px;
}
.pub-tag.plus { border-style: dashed; color: var(--mt-text-3); font-family: var(--mt-sans); }
.pub-stepper {
  display: inline-flex;
  height: 22px;
  align-items: center;
  overflow: hidden;
  border: 1px solid var(--mt-line-2);
  border-radius: 6px;
  background: var(--mt-surface-2);
}
.pub-stepper > span { width: 22px; text-align: center; color: var(--mt-text-3); }
.pub-stepper > b { padding: 0 6px; font-weight: 600; }

.pub-slots { display: flex; flex-direction: column; }
.pub-slot {
  display: flex;
  gap: 12px;
  padding: 8px 0;
  border-bottom: 1px dashed var(--mt-line);
}
.pub-slot:last-child { border-bottom: 0; }
.pub-slot-when { width: 66px; flex: 0 0 auto; }
.pub-slot-day { color: var(--mt-text-3); font-size: 10.5px; }
.pub-slot-time { font-family: var(--mt-mono); font-size: 13px; font-weight: 600; }
.pub-slot-items { display: flex; min-width: 0; flex-direction: column; gap: 4px; }
.pub-slot-item { display: flex; align-items: center; gap: 6px; font-size: 11.5px; }
.pub-slot-item .pub-chip { height: 19px; padding: 0 6px; font-size: 10px; }
.pub-plan-foot { display: flex; align-items: center; gap: 8px; }
.pub-hint { color: var(--mt-text-3); font-size: 11px; }
.pub-plan-note {
  display: flex;
  flex-direction: column;
  gap: 5px;
  margin-top: auto;
  padding-top: 12px;
  border-top: 1px solid var(--mt-line);
  color: var(--mt-text-2);
  font-size: 11.5px;
}
.pub-plan-note-row { display: flex; justify-content: space-between; gap: 12px; }
.pub-plan-note-row b { color: var(--mt-text); font-weight: 600; }
.pub-plan-note p { margin: 3px 0 0; color: var(--mt-text-3); font-size: 10.5px; line-height: 1.65; }
.pub-side-block {
  margin-top: auto;
  padding-top: 12px;
  border-top: 1px solid var(--mt-line);
}
.pub-side-block .pub-panel-h { margin-bottom: 2px; }
.pub-fineprint { margin: 8px 0 0; color: var(--mt-text-3); font-size: 10.5px; line-height: 1.65; }

/* settings */
.pub-settings {
  display: grid;
  flex: 1;
  min-height: 0;
  grid-template-columns: 1.08fr 0.92fr;
  gap: 14px;
  padding: 14px 24px 16px;
}
.pub-cover {
  width: 54px;
  height: 72px;
  flex: 0 0 auto;
  border-radius: 7px;
  background:
    radial-gradient(90% 70% at 30% 20%, rgba(255, 244, 214, 0.35), transparent 70%),
    linear-gradient(155deg, #6f5a76, #2e2733);
  box-shadow: inset 0 0 0 1px rgba(255, 248, 230, 0.18);
}
.pub-book-row { display: flex; gap: 12px; align-items: center; padding: 4px 0 10px; }
.pub-book-name { font-family: var(--mt-serif); font-size: 16px; font-weight: 600; }
.pub-book-meta { margin-top: 2px; color: var(--mt-text-3); font-size: 11px; }
.pub-check {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 0;
  border-bottom: 1px dashed var(--mt-line);
  font-size: 12px;
}
.pub-check:last-child { border-bottom: 0; }
.pub-check-mark {
  display: flex;
  width: 16px;
  height: 16px;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  background: color-mix(in srgb, var(--mt-ok) 14%, transparent);
  color: var(--mt-ok);
  font-size: 10px;
}
.pub-check time { margin-left: auto; color: var(--mt-text-3); font-size: 10.5px; }
.pub-switch {
  position: relative;
  width: 32px;
  height: 18px;
  padding: 0;
  border: 1px solid var(--mt-line-2);
  border-radius: 999px;
  background: var(--mt-surface-3);
}
.pub-switch > i {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: var(--mt-text-3);
}
.pub-rule {
  display: grid;
  grid-template-columns: 1fr 72px;
  align-items: center;
  gap: 10px;
  padding: 7px 0;
  border-bottom: 1px dashed var(--mt-line);
  font-size: 12px;
}
.pub-rule:last-child { border-bottom: 0; }
.pub-rule-input {
  height: 24px;
  padding: 0 8px;
  border: 1px solid var(--mt-line-2);
  border-radius: 6px;
  background: var(--mt-surface-2);
  color: var(--mt-text);
  font-family: var(--mt-mono);
  font-size: 11px;
  text-align: right;
}

/* ledger */
.pub-ledger {
  display: grid;
  flex: 1;
  min-height: 0;
  grid-template-columns: 1.35fr 0.65fr;
  gap: 14px;
  padding: 14px 24px 16px;
}
.pub-rec {
  display: grid;
  grid-template-columns: 1.4fr 0.8fr 0.9fr;
  align-items: center;
  gap: 8px;
  padding: 6px 0;
  border-bottom: 1px dashed var(--mt-line);
  font-size: 12px;
}
.pub-rec:last-child { border-bottom: 0; }
.pub-log { display: flex; flex-direction: column; gap: 6px; }
.pub-rec-th { padding-top: 4px; padding-bottom: 6px; border-bottom: 1px solid var(--mt-line); color: var(--mt-text-3); font-size: 10px; letter-spacing: 0.1em; }
.pub-ledger-foot { margin-top: auto; padding-top: 8px; color: var(--mt-text-3); font-size: 10.5px; }
.pub-log-row { display: flex; gap: 8px; font-size: 11.5px; color: var(--mt-text-2); }
.pub-log-row time { color: var(--mt-text-3); font-family: var(--mt-mono); font-size: 10.5px; }
`

export function PublishDeskDemo({ initialTab = 'queue' }: { initialTab?: Tab }) {
  const [tab, setTab] = useState<Tab>(initialTab)
  return (
    <div className="motai-root pub-demo">
      <style>{`${MT_THEME_CSS}\n${CSS}`}</style>
      <div className="pub-scrim">
        <div className="pub-card">
          <header className="pub-head">
            <div>
              <div className="pub-kicker">MOTAI · 发布台</div>
              <h1 className="pub-title">长夜灯行</h1>
              <div className="pub-sub">
                <span>沈砚</span>
                <span className="pub-sep" />
                <span>番茄小说 · 连载中</span>
                <span className="pub-sep" />
                <span>第 19 章 / 共 24 章</span>
              </div>
            </div>
            <div className="pub-head-right">
              <span className="pub-pill"><i className="dot" style={{ width: 5, height: 5, borderRadius: '50%', background: 'currentColor' }} />存稿 5 / 6</span>
              <button className="pub-btn">发布包</button>
              <button className="pub-close" aria-label="关闭">×</button>
            </div>
          </header>

          <section className="pub-stats">
            <div className="pub-stat">
              <div className="pub-stat-k">下一章</div>
              <div className="pub-stat-v">第 16 章 旧约</div>
              <div className="pub-stat-m warn">原定 12-09 12:00 · 已逾期</div>
            </div>
            <div className="pub-stat">
              <div className="pub-stat-k">存稿缓冲</div>
              <div className="pub-stat-v">5 <span className="pub-weak">/ 6 章</span></div>
              <div className="pub-bar"><i style={{ width: '83%' }} /></div>
            </div>
            <div className="pub-stat">
              <div className="pub-stat-k">今日待传</div>
              <div className="pub-stat-v">3 章</div>
              <div className="pub-stat-m">第 16、17、18 章</div>
            </div>
            <div className="pub-stat">
              <div className="pub-stat-k">平台</div>
              <div className="pub-stat-v">番茄 · 已签约</div>
              <div className="pub-stat-m ok">准备度 7 / 7</div>
            </div>
          </section>

          {tab !== 'queue' ? (
            <div className="pub-alert">
              <i className="pub-alert-dot" />
              3 项需要处理：第 16 章逾期、第 18 章审核未过、第 19 章本地稿已改
              <span className="pub-spacer" />
              <button className="pub-link">去队列</button>
            </div>
          ) : null}

          <nav className="pub-tabs">
            <button className={`pub-tab ${tab === 'plan' ? 'active' : ''}`} onClick={() => setTab('plan')}>计划</button>
            <button className={`pub-tab ${tab === 'queue' ? 'active' : ''}`} onClick={() => setTab('queue')}>
              队列<span className="pub-tab-badge hot">3</span>
            </button>
            <button className={`pub-tab ${tab === 'ledger' ? 'active' : ''}`} onClick={() => setTab('ledger')}>
              台账<span className="pub-tab-badge">24</span>
            </button>
            <button className={`pub-tab ${tab === 'settings' ? 'active' : ''}`} onClick={() => setTab('settings')}>设置</button>
          </nav>

          <div className="pub-body">
            {tab === 'queue' ? <QueueView /> : null}
            {tab === 'plan' ? <PlanView /> : null}
            {tab === 'settings' ? <SettingsView /> : null}
            {tab === 'ledger' ? <LedgerView /> : null}
          </div>
        </div>
      </div>
    </div>
  )
}

function QueueView() {
  return (
    <div className="pub-queue">
      <div className="pub-toolbar">
        <div className="pub-filters">
          <span className="pub-filter active">全部</span>
          <span className="pub-filter">待发</span>
          <span className="pub-filter">已传</span>
          <span className="pub-filter">异常 3</span>
        </div>
        <span className="pub-note">按上传截止排序 · 异常置顶</span>
        <span className="pub-spacer" />
        <button className="pub-btn">批量标记已传</button>
        <button className="pub-btn">导出发布包</button>
      </div>

      <div className="pub-table">
        <div className="pub-tr pub-th">
          <span>章节</span>
          <span>字数</span>
          <span>状态</span>
          <span>计划发布</span>
          <span>上传截止</span>
          <span style={{ textAlign: 'right' }}>操作</span>
        </div>
        <div className="pub-rows">
          {ROWS.map((row) => (
            <div key={row.no} className={`pub-tr pub-row ${row.tone ?? ''}`}>
              <div className="pub-ch">
                <div className="pub-ch-title">第 {row.no} 章 · {row.title}</div>
                <div className={`pub-ch-meta ${row.tone === 'bad' ? 'bad' : row.tone === 'stale' ? 'stale' : row.note ? 'warn' : ''}`}>
                  {row.note ?? '第一卷 灯芯'}
                </div>
              </div>
              <div className="pub-num">{row.words.toLocaleString('zh-CN')}</div>
              <div><span className={`pub-chip ${STATE[row.state].cls}`}><i className="dot" />{STATE[row.state].label}</span></div>
              <div className="pub-when"><span>{row.plan}</span><small>{row.planHint}</small></div>
              <div className="pub-when"><span>{row.deadline}</span><small>{row.deadlineHint}</small></div>
              <div className="pub-actions">
                {row.actions.map((action) => (
                  <button key={action.label} className={`pub-mini ${action.primary ? 'primary' : ''}`}>{action.label}</button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="pub-foot">
        <span>共 10 章在队列 · 已发布 11 章</span>
        <span className="pub-sep" />
        <span>上次对账：今天 12:40</span>
        <span className="pub-spacer" />
        <button className="pub-link">打开番茄作家专区 ↗</button>
      </div>
    </div>
  )
}

function PlanView() {
  return (
    <div className="pub-plan">
      <div className="pub-plan-grid">
        <section className="pub-panel">
          <div className="pub-panel-h">发布节奏<span className="pub-weak">每天两次 · 每次两章</span></div>
          <div className="pub-field">
            <span className="pub-label">频率</span>
            <span className="pub-value">
              <span className="pub-seg"><span className="on">每日</span><span>每周</span></span>
            </span>
          </div>
          <div className="pub-field">
            <span className="pub-label">发布时刻</span>
            <span className="pub-value">
              <span className="pub-tag">12:00</span>
              <span className="pub-tag">20:00</span>
              <span className="pub-tag plus">＋ 添加</span>
            </span>
          </div>
          <div className="pub-field">
            <span className="pub-label">每槽章数</span>
            <span className="pub-value">
              <span className="pub-stepper"><span>−</span><b>2</b><span>＋</span></span>
              <span className="pub-weak">章 / 次</span>
            </span>
          </div>
          <div className="pub-field">
            <span className="pub-label">开始时间</span>
            <span className="pub-value"><span className="pub-tag" style={{ fontFamily: 'var(--mt-sans)' }}>2026-12-09 12:00</span></span>
          </div>
          <div className="pub-field">
            <span className="pub-label">上传提前量</span>
            <span className="pub-value"><span className="pub-tag">24 h</span><span className="pub-weak">上传截止 = 发布前 1 天</span></span>
          </div>
          <div className="pub-field">
            <span className="pub-label">存稿缓冲</span>
            <span className="pub-value">目标 <span className="pub-tag">6</span> 章 · 警戒 <span className="pub-tag">3</span> 章</span>
          </div>
          <div className="pub-field">
            <span className="pub-label">例外日期</span>
            <span className="pub-value"><span className="pub-tag" style={{ fontFamily: 'var(--mt-sans)' }}>02-01 ~ 02-07 春节</span><span className="pub-tag plus">＋</span></span>
          </div>
          <div className="pub-plan-note">
            <div className="pub-plan-note-row"><span>每周需要</span><b>28 章</b></div>
            <div className="pub-plan-note-row"><span>当前存稿</span><b>5 章 · 约 1.2 天</b></div>
            <div className="pub-plan-note-row"><span>下次上传窗口</span><b>今天 20:00</b></div>
            <p>改节奏不会移动已上传 / 已定时章节；存稿低于 3 章会在书架和发布台同时标红。</p>
          </div>
        </section>

        <section className="pub-panel">
          <div className="pub-panel-h">未来 6 个发布槽<span className="pub-weak">按当前节奏推算</span></div>
          <div className="pub-slots">
            {SLOTS.map((slot) => (
              <div className="pub-slot" key={`${slot.day}-${slot.time}`}>
                <div className="pub-slot-when">
                  <div className="pub-slot-day">{slot.day}</div>
                  <div className="pub-slot-time">{slot.time}</div>
                </div>
                <div className="pub-slot-items">
                  {slot.items.map((item) => (
                    <div className="pub-slot-item" key={item.title}>
                      <span>{item.title}</span>
                      <span className={`pub-chip ${STATE[item.state].cls}`}><i className="dot" />{STATE[item.state].label}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      <div className="pub-plan-foot">
        <button className="pub-btn primary">保存计划</button>
        <button className="pub-btn">重排未发布章节</button>
        <span className="pub-hint">已上传 / 已定时的章节不会被移动；重排只影响待发章节。</span>
      </div>
    </div>
  )
}

function SettingsView() {
  return (
    <div className="pub-settings">
      <section className="pub-panel">
        <div className="pub-panel-h">平台档案<span className="pub-weak">番茄小说</span></div>
        <div className="pub-book-row">
          <div className="pub-cover" />
          <div>
            <div className="pub-book-name">长夜灯行</div>
            <div className="pub-book-meta">沈砚 · 都市 · 已签约 · 连载中</div>
            <div className="pub-book-meta">读者数据：12.4 万收藏 · 7.8 万追读</div>
          </div>
        </div>
        <div className="pub-field"><span className="pub-label">分类</span><span className="pub-value">都市 · 异术超能</span></div>
        <div className="pub-field">
          <span className="pub-label">平台标签</span>
          <span className="pub-value"><span className="pub-tag" style={{ fontFamily: 'var(--mt-sans)' }}>都市</span><span className="pub-tag" style={{ fontFamily: 'var(--mt-sans)' }}>异能</span><span className="pub-tag" style={{ fontFamily: 'var(--mt-sans)' }}>悬疑</span><span className="pub-tag" style={{ fontFamily: 'var(--mt-sans)' }}>群像</span></span>
        </div>
        <div className="pub-field"><span className="pub-label">简介</span><span className="pub-value" style={{ color: 'var(--mt-text-2)' }}>灯灭之后，整座城开始记不住自己的名字。</span></div>
        <div className="pub-field"><span className="pub-label">封面</span><span className="pub-value"><button className="pub-mini">导出封面图片</button><span className="pub-weak">600 × 800 以上</span></span></div>
        <div className="pub-field"><span className="pub-label">平台链接</span><span className="pub-value"><span className="pub-tag" style={{ fontFamily: 'var(--mt-sans)' }}>fanqienovel.com/page/…</span><button className="pub-link">打开 ↗</button></span></div>
        <div className="pub-side-block">
          <div className="pub-panel-h">发布包<span className="pub-weak">按平台格式生成</span></div>
          <div className="pub-field"><span className="pub-label">待发章节</span><span className="pub-value">7 章 · 约 2.9 万字</span></div>
          <div className="pub-field"><span className="pub-label">最近生成</span><span className="pub-value">今天 12:10</span></div>
          <div style={{ display: 'flex', gap: 8, paddingTop: 8 }}>
            <button className="pub-btn primary">生成发布包</button>
            <button className="pub-btn">下载合并 .txt</button>
          </div>
        </div>
      </section>

      <div style={{ display: 'flex', minHeight: 0, flexDirection: 'column', gap: 14 }}>
        <section className="pub-panel">
          <div className="pub-panel-h">平台里程碑<span className="pub-weak">5 / 5</span></div>
          {[
            ['账号注册', '2026-11-02'],
            ['实名认证', '2026-11-03'],
            ['签约', '2026-11-20'],
            ['已建书', '2026-11-21'],
            ['已上架', '2026-11-28'],
          ].map(([label, at]) => (
            <div className="pub-check" key={label}>
              <span className="pub-check-mark">✓</span>
              <span>{label}</span>
              <time>{at}</time>
            </div>
          ))}
        </section>

        <section className="pub-panel" style={{ flex: 1 }}>
          <div className="pub-panel-h">规则与提醒<span className="pub-weak">软提示，不拦截</span></div>
          <div className="pub-rule"><span>建议每章字数</span><span className="pub-rule-input">2000</span></div>
          <div className="pub-rule"><span>标题上限</span><span className="pub-rule-input">30</span></div>
          <div className="pub-rule"><span>简介上限</span><span className="pub-rule-input">500</span></div>
          <div className="pub-rule"><span>标签上限</span><span className="pub-rule-input">5</span></div>
          <div className="pub-field" style={{ marginTop: 6 }}>
            <span className="pub-label">每日提醒</span>
            <span className="pub-value"><span className="pub-weak">09:00 · DSH 自动化任务</span><button className="pub-switch" aria-label="每日提醒"><i /></button></span>
          </div>
          <p className="pub-fineprint">提醒默认关闭；开启后每天 09:00 由 DSH 自动化任务投递到写作会话，只提示，不改稿。</p>
        </section>
      </div>
    </div>
  )
}

function LedgerView() {
  const records: Array<{ title: string; state: State; at: string }> = [
    { title: '第 19 章 长明', state: 'stale', at: '12-11 12:00' },
    { title: '第 18 章 余烬', state: 'blocked', at: '12-10 20:00' },
    { title: '第 17 章 雪落', state: 'ready', at: '12-10 12:00' },
    { title: '第 16 章 旧约', state: 'ready', at: '12-09 12:00' },
    { title: '第 15 章 断桥', state: 'uploaded', at: '12-11 12:00' },
    { title: '第 14 章 归潮', state: 'uploaded', at: '12-10 20:00' },
    { title: '第 13 章 空渡', state: 'scheduled', at: '12-10 12:00' },
    { title: '第 12 章 夜航', state: 'scheduled', at: '12-09 20:00' },
    { title: '第 11 章 灯市', state: 'published', at: '12-09 12:00' },
  ]
  return (
    <div className="pub-ledger">
      <section className="pub-panel">
        <div className="pub-panel-h">全部记录<span className="pub-weak">含已删除与失联</span></div>
        <div className="pub-toolbar" style={{ paddingBottom: 6 }}>
          <div className="pub-filters">
            <span className="pub-filter active">全部</span>
            <span className="pub-filter">已发布</span>
            <span className="pub-filter">待发</span>
            <span className="pub-filter">异常 3</span>
          </div>
          <span className="pub-spacer" />
          <span className="pub-note">按计划发布时间排序</span>
        </div>
        <div className="pub-rec pub-rec-th"><span>章节</span><span>状态</span><span>时间</span></div>
        {records.map((record) => (
          <div className="pub-rec" key={`${record.title}-${record.at}`}>
            <span>{record.title}</span>
            <span><span className={`pub-chip ${STATE[record.state].cls}`}><i className="dot" />{STATE[record.state].label}</span></span>
            <span className="pub-num">{record.at}</span>
          </div>
        ))}
        <div className="pub-ledger-foot">共 24 条记录 · 已发布 11 · 审核未过 1 · 已删除 2</div>
      </section>
      <section className="pub-panel">
        <div className="pub-panel-h">操作日志<span className="pub-weak">最近 200 条</span></div>
        <div className="pub-log">
          {LOG.concat([
            { at: '09:28', text: '第 18 章 余烬 标记为「审核未过」' },
            { at: '09:12', text: '第 11 章 灯市 标记为「已发布」' },
            { at: '08:55', text: '第 19 章 长明 标记为「已上传」' },
            { at: '08:40', text: '第 15 章 断桥 标记为「已上传」' },
          ]).map((entry) => (
            <div className="pub-log-row" key={`${entry.at}-${entry.text}`}>
              <time>{entry.at}</time>
              <span>{entry.text}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
