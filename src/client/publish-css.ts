/**
 * Publish desk layout (v1). Scoped by unique `.pub-*` names and resolved through
 * the panel's `--mt-*` tokens, so light/dark follow the host without a second theme.
 *
 * Kept apart from the component because the table/slot rules are long and the
 * component is already the biggest view in the panel.
 */

import { uiFontCss } from './styles'
export const PUBLISH_DESK_CSS = `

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
  font-size: ${uiFontCss(10.5)};
  font-weight: 650;
  letter-spacing: 0.18em;
  color: var(--mt-text-3);
}
.pub-title {
  margin: 4px 0 2px;
  font-family: var(--mt-serif);
  font-size: ${uiFontCss(24)};
  font-weight: 600;
  letter-spacing: 0.04em;
}
.pub-sub {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: ${uiFontCss(12.5)};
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
  font-size: ${uiFontCss(11.5)};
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
  font-size: ${uiFontCss(18)};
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
  font-size: ${uiFontCss(10)};
  letter-spacing: 0.12em;
  color: var(--mt-text-3);
}
.pub-stat-v {
  margin-top: 3px;
  overflow: hidden;
  font-size: ${uiFontCss(14)};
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
  font-size: ${uiFontCss(10.5)};
  color: var(--mt-text-2);
  white-space: nowrap;
  text-overflow: ellipsis;
}
.pub-stat-m.warn { color: var(--mt-warn); }
.pub-stat-m.ok { color: var(--mt-ok); }
.pub-weak { color: var(--mt-text-3); font-size: ${uiFontCss(11)}; font-weight: 500; }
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
  font-size: ${uiFontCss(11.5)};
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
  font-size: ${uiFontCss(11.5)};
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
  font-size: ${uiFontCss(13)};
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
  font-size: ${uiFontCss(10)};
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
  font-size: ${uiFontCss(11.5)};
}
.pub-filter.active {
  background: var(--mt-surface);
  color: var(--mt-text);
  box-shadow: var(--mt-shadow);
}
.pub-note { margin-left: 2px; font-size: ${uiFontCss(11)}; color: var(--mt-text-3); }
.pub-spacer { flex: 1 1 auto; }
.pub-btn {
  height: 28px;
  padding: 0 11px;
  border: 1px solid var(--mt-line-2);
  border-radius: 8px;
  background: var(--mt-surface);
  color: var(--mt-text-2);
  font: inherit;
  font-size: ${uiFontCss(12)};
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
  font-size: ${uiFontCss(10)};
  letter-spacing: 0.1em;
}
.pub-rows { flex: 1; min-height: 0; overflow: hidden; }
.pub-row {
  min-height: 57px;
  border-bottom: 1px solid var(--mt-line);
  font-size: ${uiFontCss(12.5)};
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
  font-size: ${uiFontCss(10.5)};
  white-space: nowrap;
  text-overflow: ellipsis;
}
.pub-ch-meta.warn { color: var(--mt-warn); }
.pub-ch-meta.bad { color: var(--mt-error); }
.pub-ch-meta.stale { color: var(--pub-stale); }
.pub-num { color: var(--mt-text-2); font-family: var(--mt-mono); font-size: ${uiFontCss(11)}; }
.pub-when { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.pub-when > span { font-size: ${uiFontCss(12)}; }
.pub-when > small { color: var(--mt-text-3); font-size: ${uiFontCss(10.5)}; }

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
  font-size: ${uiFontCss(10.5)};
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
  font-size: ${uiFontCss(11)};
  white-space: nowrap;
}
.pub-mini.primary {
  border-color: transparent;
  background: var(--mt-accent);
  color: var(--mt-on-accent);
}
.pub-mini.bad { border-color: color-mix(in srgb, var(--pub-blocked) 38%, transparent); color: var(--pub-blocked); }
.pub-foot {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--mt-text-3);
  font-size: ${uiFontCss(11)};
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
.pub-plan .pub-panel { overflow-y: auto; }
.pub-plan-grid {
  display: grid;
  flex: 1;
  min-height: 0;
  grid-template-columns: 1.06fr 0.94fr;
  grid-template-rows: minmax(0, 1fr);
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
  font-size: ${uiFontCss(12)};
  font-weight: 650;
  letter-spacing: 0.04em;
}
.pub-panel-h .pub-weak { margin-left: auto; font-weight: 400; }
.pub-field {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 6px 0;
  border-bottom: 1px dashed var(--mt-line);
}
.pub-field:last-child { border-bottom: 0; }
.pub-label { color: var(--mt-text-2); font-size: ${uiFontCss(12)}; }
.pub-value {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 5px;
  color: var(--mt-text);
  font-size: ${uiFontCss(12.5)};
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
  font-size: ${uiFontCss(11)};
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
  font-size: ${uiFontCss(11)};
}
.pub-tag.plus { border-style: dashed; color: var(--mt-text-3); font-family: var(--mt-ui-font, var(--mt-sans)); }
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
.pub-slot-day { color: var(--mt-text-3); font-size: ${uiFontCss(10.5)}; }
.pub-slot-time { font-family: var(--mt-mono); font-size: ${uiFontCss(13)}; font-weight: 600; }
.pub-slot-items { display: flex; min-width: 0; flex-direction: column; gap: 4px; }
.pub-slot-item { display: flex; align-items: center; gap: 6px; font-size: ${uiFontCss(11.5)}; }
.pub-slot-item .pub-chip { height: 19px; padding: 0 6px; font-size: ${uiFontCss(10)}; }
.pub-plan-foot { display: flex; align-items: center; gap: 8px; }
.pub-hint { color: var(--mt-text-3); font-size: ${uiFontCss(11)}; }
.pub-plan-note {
  display: flex;
  flex-direction: column;
  gap: 5px;
  margin-top: auto;
  padding-top: 7px;
  border-top: 1px solid var(--mt-line);
  color: var(--mt-text-2);
  font-size: ${uiFontCss(11.5)};
}
.pub-plan-note-row { display: flex; justify-content: space-between; gap: 12px; }
.pub-plan-note-row b { color: var(--mt-text); font-weight: 600; }
.pub-plan-note p { margin: 3px 0 0; color: var(--mt-text-3); font-size: ${uiFontCss(10.5)}; line-height: 1.65; }
.pub-side-block {
  margin-top: auto;
  padding-top: 12px;
  border-top: 1px solid var(--mt-line);
}
.pub-side-block .pub-panel-h { margin-bottom: 2px; }
.pub-fineprint { margin: 8px 0 0; color: var(--mt-text-3); font-size: ${uiFontCss(10.5)}; line-height: 1.65; }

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
.pub-book-name { font-family: var(--mt-serif); font-size: ${uiFontCss(16)}; font-weight: 600; }
.pub-book-meta { margin-top: 2px; color: var(--mt-text-3); font-size: ${uiFontCss(11)}; }
.pub-check {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 0;
  border-bottom: 1px dashed var(--mt-line);
  font-size: ${uiFontCss(12)};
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
  font-size: ${uiFontCss(10)};
}
.pub-check time { margin-left: auto; color: var(--mt-text-3); font-size: ${uiFontCss(10.5)}; }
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
  font-size: ${uiFontCss(12)};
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
  font-size: ${uiFontCss(11)};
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
  font-size: ${uiFontCss(12)};
}
.pub-rec:last-child { border-bottom: 0; }
.pub-log { display: flex; flex-direction: column; gap: 6px; }
.pub-rec-th { padding-top: 4px; padding-bottom: 6px; border-bottom: 1px solid var(--mt-line); color: var(--mt-text-3); font-size: ${uiFontCss(10)}; letter-spacing: 0.1em; }
.pub-ledger-foot { margin-top: auto; padding-top: 8px; color: var(--mt-text-3); font-size: ${uiFontCss(10.5)}; }
.pub-log-row { display: flex; gap: 8px; font-size: ${uiFontCss(11.5)}; color: var(--mt-text-2); }
.pub-log-row time { color: var(--mt-text-3); font-family: var(--mt-mono); font-size: ${uiFontCss(10.5)}; }
`
