/**
 * 制作台的样式（`.pr-*`）。
 *
 * 和发布台同一个做法：一个 CSS 常量、组件里挂一次 `<style>`。颜色全走 `--mt-*`
 * 令牌，字号全走 `uiFontCss()`，这样四档界面字号与深浅色都不用再写一遍。
 *
 * 不引表格库：一集 30–60 行用 div + grid 就够，硬塞依赖会把客户端产物撑大
 * （设计稿 §6.6）。
 */
import { uiFontCss } from '../styles'

export const PROD_CSS = `
.pr-root {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  background: var(--mt-bg);
  color: var(--mt-text);
}
.pr-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border-bottom: 1px solid var(--mt-line);
  background: var(--mt-surface);
  flex-wrap: wrap;
}
.pr-bar .pr-counts { color: var(--mt-text-3); ${uiFontCss(11.5)} }
.pr-bar select {
  font: inherit;
  ${uiFontCss(12)}
  color: var(--mt-text);
  background: var(--mt-surface-2);
  border: 1px solid var(--mt-line-2);
  border-radius: 6px;
  padding: 2px 6px;
}
.pr-cols { display: flex; flex: 1 1 auto; min-height: 0; }
.pr-tree {
  flex: 0 0 auto;
  width: 168px;
  overflow: auto;
  border-right: 1px solid var(--mt-line);
  background: var(--mt-tree-bg);
  padding: 6px 4px;
}
.pr-tree .pr-dir {
  ${uiFontCss(11)}
  color: var(--mt-text-3);
  letter-spacing: .05em;
  padding: 8px 6px 2px;
  text-transform: uppercase;
}
.pr-tree .pr-item {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  text-align: left;
  border: 0;
  background: transparent;
  color: var(--mt-text-2);
  border-radius: 5px;
  padding: 3px 6px;
  cursor: pointer;
  ${uiFontCss(12)}
}
.pr-tree .pr-item:hover { background: var(--mt-surface-2); color: var(--mt-text); }
.pr-tree .pr-item.on { background: var(--mt-sel); color: var(--mt-text); }
.pr-dot { width: 6px; height: 6px; border-radius: 999px; flex: 0 0 auto; }
.pr-dot.ok { background: var(--mt-ok); }
.pr-dot.warn { background: var(--mt-warn); }
.pr-dot.idle { background: var(--mt-line-3); }

.pr-mid { flex: 1 1 auto; min-width: 0; overflow: auto; }
.pr-table { min-width: 100%; }
.pr-thead, .pr-tr {
  display: grid;
  grid-template-columns: 34px repeat(var(--pr-cols, 3), minmax(52px, 84px)) minmax(160px, 1fr) 18px;
  gap: 6px;
  align-items: center;
  padding: 4px 10px;
}
.pr-thead {
  position: sticky;
  top: 0;
  z-index: 1;
  background: var(--mt-surface);
  border-bottom: 1px solid var(--mt-line);
  color: var(--mt-text-3);
  ${uiFontCss(11)}
}
.pr-tr { border-bottom: 1px solid var(--mt-line); color: var(--mt-text-2); cursor: pointer; }
.pr-tr:hover { background: var(--mt-surface-2); }
.pr-tr.on { background: var(--mt-sel); color: var(--mt-text); }
.pr-tr .pr-no { color: var(--mt-text-3); font-variant-numeric: tabular-nums; }
.pr-tr .pr-shot { color: var(--mt-text); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pr-empty { padding: 24px 16px; color: var(--mt-text-3); ${uiFontCss(12)} }

.pr-side {
  flex: 0 0 auto;
  width: 268px;
  border-left: 1px solid var(--mt-line);
  display: flex;
  flex-direction: column;
  min-height: 0;
  background: var(--mt-surface);
}
.pr-tabs { display: flex; border-bottom: 1px solid var(--mt-line); }
.pr-tabs button {
  flex: 1 1 0;
  border: 0;
  background: transparent;
  color: var(--mt-text-3);
  padding: 7px 4px;
  cursor: pointer;
  ${uiFontCss(12)}
  border-bottom: 2px solid transparent;
}
.pr-tabs button.on { color: var(--mt-text); border-bottom-color: var(--mt-accent); }
.pr-body { overflow: auto; padding: 10px 12px; flex: 1 1 auto; }
.pr-label { ${uiFontCss(11)} color: var(--mt-text-3); letter-spacing: .04em; margin: 10px 0 4px; }
.pr-label:first-child { margin-top: 0; }
.pr-body input, .pr-body select, .pr-body textarea {
  width: 100%;
  font: inherit;
  ${uiFontCss(12)}
  color: var(--mt-text);
  background: var(--mt-surface-2);
  border: 1px solid var(--mt-line-2);
  border-radius: 6px;
  padding: 4px 6px;
}
.pr-body textarea { resize: vertical; min-height: 96px; line-height: 1.6; }
.pr-chips { display: flex; flex-wrap: wrap; gap: 4px; }
.pr-chip {
  border: 1px solid var(--mt-line-2);
  border-radius: 999px;
  padding: 1px 8px;
  color: var(--mt-text-2);
  ${uiFontCss(11)}
}
.pr-actions { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 12px; }
.pr-btn {
  font: inherit;
  ${uiFontCss(12)}
  color: var(--mt-text);
  background: var(--mt-surface-2);
  border: 1px solid var(--mt-line-2);
  border-radius: 6px;
  padding: 4px 10px;
  cursor: pointer;
}
.pr-btn:hover { border-color: var(--mt-line-3); }
.pr-btn:disabled { opacity: .5; cursor: default; }
.pr-btn.pri { background: var(--mt-accent); border-color: var(--mt-accent); color: var(--mt-on-accent); }
.pr-note { ${uiFontCss(11.5)} color: var(--mt-text-3); line-height: 1.6; }
.pr-warn { color: var(--mt-warn); }

.pr-sheet {
  position: fixed;
  inset: 0;
  background: var(--mt-scrim);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 40;
}
.pr-sheet .pr-panel {
  width: min(720px, 92vw);
  max-height: 82vh;
  overflow: auto;
  background: var(--mt-surface);
  border: 1px solid var(--mt-line-2);
  border-radius: 12px;
  box-shadow: var(--mt-shadow-lift);
  padding: 16px 18px;
}
.pr-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(148px, 1fr)); gap: 10px; }
.pr-card {
  border: 1px solid var(--mt-line-2);
  border-radius: 8px;
  padding: 8px;
  background: var(--mt-surface-2);
}
.pr-card .pr-thumb {
  height: 68px;
  border-radius: 5px;
  background: var(--mt-surface-3);
  border: 1px dashed var(--mt-line-2);
  margin-bottom: 6px;
  object-fit: cover;
  width: 100%;
}
.pr-card .pr-name { color: var(--mt-text); ${uiFontCss(12)} }
.pr-card .pr-sub { color: var(--mt-text-3); ${uiFontCss(11)} }
`
