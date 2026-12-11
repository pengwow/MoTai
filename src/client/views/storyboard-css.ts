/**
 * 制作台样式（`.pr-*`）：页签、统计行、左索引、分镜墙、检查器。
 *
 * 和发布台同一个做法：一个 CSS 常量、组件里挂一次 `<style>`。颜色全走 `--mt-*`
 * 令牌，字号全走 `uiFontCss()`，四档界面字号与深浅色都不用再写一遍。
 *
 * 不引表格库也不引虚拟滚动：一集几十张卡，grid 就够。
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
.pr-stats {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 5px 14px;
  border-bottom: 1px solid var(--mt-line);
  color: var(--mt-text-3);
  ${uiFontCss(11.5)}
  flex-wrap: wrap;
}
.pr-split { display: flex; flex: 1 1 auto; min-height: 0; }

/* 左索引：只做跳转，不做选择 */
.pr-index {
  flex: 0 0 158px;
  border-right: 1px solid var(--mt-line);
  background: var(--mt-tree-bg);
  overflow: auto;
  padding: 6px 4px;
}
.pr-index .pr-ep {
  ${uiFontCss(10)}
  color: var(--mt-text-3);
  letter-spacing: .05em;
  padding: 7px 6px 2px;
}
.pr-index .pr-jump {
  display: flex;
  align-items: center;
  gap: 5px;
  width: 100%;
  border: 0;
  background: transparent;
  color: var(--mt-text-2);
  border-radius: 4px;
  padding: 2px 6px;
  cursor: pointer;
  text-align: left;
  ${uiFontCss(11.5)}
}
.pr-index .pr-jump:hover { background: var(--mt-surface-2); color: var(--mt-text); }
.pr-index .pr-jump.on { background: var(--mt-sel); color: var(--mt-text); }
.pr-index .pr-jump .pr-count { margin-left: auto; color: var(--mt-text-3); ${uiFontCss(10)} }

/* 分镜墙 */
.pr-board { flex: 1 1 auto; min-width: 0; overflow: auto; padding: 8px 14px 18px; }
.pr-scene {
  display: flex;
  align-items: baseline;
  gap: 8px;
  color: var(--mt-text-3);
  ${uiFontCss(10.5)}
  letter-spacing: .04em;
  margin: 10px 0 7px;
  position: sticky;
  top: -8px;
  background: var(--mt-bg);
  padding: 4px 0 3px;
  z-index: 1;
}
.pr-scene:first-of-type { margin-top: 2px; }
.pr-wall {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
  gap: 8px;
}

/* 一张卡 */
.pr-card {
  border: 1px solid var(--mt-line-2);
  border-radius: 7px;
  background: var(--mt-surface-2);
  overflow: hidden;
  cursor: pointer;
  min-width: 0;
}
.pr-card:hover { border-color: var(--mt-line-3); }
.pr-card.on { border-color: var(--mt-accent); box-shadow: inset 0 0 0 1px var(--mt-accent); }
.pr-card.stale { border-color: var(--mt-warn-line); }
.pr-card.err { border-color: rgba(210, 104, 92, .6); }
.pr-thumb {
  position: relative;
  aspect-ratio: 16 / 9;
  background:
    radial-gradient(120% 90% at 30% 20%, #4a3524 0%, #2a1f18 56%, #1a1411 100%);
  display: flex;
  align-items: center;
  justify-content: center;
}
.pr-thumb.leaf { aspect-ratio: 3 / 4; }
.pr-thumb.wave { aspect-ratio: 16 / 7; background: var(--mt-surface-3); }
.pr-thumb.textcard {
  aspect-ratio: auto;
  min-height: 56px;
  background: var(--mt-surface-3);
  align-items: flex-start;
  justify-content: flex-start;
  flex-direction: column;
  gap: 3px;
  padding: 6px 7px;
}
.pr-thumb.textcard .pr-no {
  position: static;
  order: -1;
  color: var(--mt-text-3);
  letter-spacing: .06em;
}
.pr-thumb .pr-no {
  position: absolute;
  left: 5px;
  top: 4px;
  ${uiFontCss(9.5)}
  color: rgba(255, 245, 230, .75);
  letter-spacing: .05em;
}
.pr-thumb .pr-dur {
  position: absolute;
  right: 5px;
  bottom: 4px;
  ${uiFontCss(9)}
  color: rgba(255, 245, 230, .6);
}
.pr-thumb .pr-flag {
  position: absolute;
  right: 5px;
  top: 4px;
  ${uiFontCss(9)}
  color: var(--mt-warn);
}
.pr-thumb .pr-typeline {
  ${uiFontCss(10.5)}
  color: var(--mt-text-2);
  align-self: center;
  line-height: 1.5;
  overflow: hidden;
}
.pr-thumb video, .pr-thumb img.pr-frame {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.pr-wave { display: flex; align-items: flex-end; gap: 1.5px; height: 22px; width: 78%; }
.pr-wave i { flex: 1 1 0; background: var(--mt-line-3); border-radius: 1px; }
.pr-cap {
  padding: 3px 6px 1px;
  color: var(--mt-text-2);
  ${uiFontCss(10)}
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pr-steps { display: flex; gap: 2px; padding: 2px 6px 6px; }
.pr-steps i { display: block; height: 2px; border-radius: 2px; flex: 1 1 0; background: var(--mt-line-2); }
.pr-steps i.on { background: var(--mt-accent); }
.pr-vacant { border: 1px dashed var(--mt-line-2); border-radius: 7px; display: flex; flex-direction: column;
             align-items: center; justify-content: center; gap: 2px; color: var(--mt-text-3);
             aspect-ratio: 16 / 9; ${uiFontCss(10)} }
.pr-vacant:hover { border-color: var(--mt-line-3); color: var(--mt-text-2); }

/* 检查器 */
.pr-insp {
  flex: 0 0 300px;
  border-left: 1px solid var(--mt-line);
  background: var(--mt-surface);
  display: flex;
  flex-direction: column;
  min-height: 0;
}
.pr-insp-body { overflow: auto; padding: 10px 12px; flex: 1 1 auto; }
.pr-prev {
  position: relative;
  aspect-ratio: 16 / 9;
  border-radius: 7px;
  border: 1px solid var(--mt-line-2);
  overflow: hidden;
  background: radial-gradient(120% 90% at 30% 20%, #4a3524 0%, #2a1f18 56%, #1a1411 100%);
  display: flex;
  align-items: center;
  justify-content: center;
  color: rgba(255, 245, 230, .45);
  ${uiFontCss(11)}
}
.pr-prev.leaf { aspect-ratio: 3 / 4; }
.pr-prev.wave { aspect-ratio: 16 / 7; background: var(--mt-surface-3); }
.pr-prev video, .pr-prev img { width: 100%; height: 100%; object-fit: contain; display: block; }
.pr-prev .pr-no { position: absolute; left: 7px; top: 5px; ${uiFontCss(10.5)}; color: rgba(255, 245, 230, .75); }
.pr-chips { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 7px; }
.pr-chip {
  border: 1px solid var(--mt-line-2);
  border-radius: 999px;
  padding: 1px 8px;
  color: var(--mt-text-2);
  ${uiFontCss(10.5)}
}
.pr-chip.on { border-color: var(--mt-ok); color: var(--mt-ok); }
.pr-chip.asbtn { cursor: pointer; background: transparent; }
.pr-label { ${uiFontCss(10)}; color: var(--mt-text-3); letter-spacing: .05em; margin: 10px 0 4px; }
.pr-insp input, .pr-insp select, .pr-insp textarea {
  width: 100%;
  max-width: 100%;
  box-sizing: border-box;
  font: inherit;
  ${uiFontCss(11.5)}
  color: var(--mt-text);
  background: var(--mt-surface-2);
  border: 1px solid var(--mt-line-2);
  border-radius: 6px;
  padding: 4px 6px;
}
.pr-insp textarea { min-height: 78px; resize: vertical; line-height: 1.7; }
.pr-fold {
  border: 1px solid var(--mt-line-2);
  border-radius: 6px;
  padding: 4px 8px;
  display: flex;
  gap: 6px;
  color: var(--mt-text-2);
  ${uiFontCss(10.5)}
  cursor: pointer;
}
.pr-promptbox {
  border: 1px solid var(--mt-line-2);
  border-radius: 6px;
  background: var(--mt-surface-2);
  padding: 6px 8px;
  color: var(--mt-text-2);
  ${uiFontCss(10.5)}
  white-space: pre-wrap;
  max-height: 120px;
  overflow: auto;
  line-height: 1.6;
  margin-top: 4px;
}
.pr-take {
  border: 1px solid var(--mt-line-2);
  border-radius: 6px;
  padding: 4px 6px;
  display: flex;
  gap: 7px;
  align-items: center;
  margin-bottom: 4px;
}
.pr-take .pr-takeimg {
  width: 44px;
  height: 25px;
  border-radius: 3px;
  background: radial-gradient(120% 90% at 30% 20%, #4a3524, #1a1411);
  flex: 0 0 auto;
}
.pr-actions { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 10px; }
.pr-btn {
  font: inherit;
  ${uiFontCss(11.5)}
  color: var(--mt-text);
  background: var(--mt-surface-2);
  border: 1px solid var(--mt-line-2);
  border-radius: 6px;
  padding: 3px 9px;
  cursor: pointer;
  white-space: nowrap;
}
.pr-btn:hover { border-color: var(--mt-line-3); }
.pr-btn:disabled { opacity: .5; cursor: default; }
.pr-btn.pri { background: var(--mt-accent); border-color: var(--mt-accent); color: var(--mt-on-accent); }
.pr-btn.pri:disabled {
  background: var(--mt-surface-2);
  border-color: var(--mt-line-2);
  color: var(--mt-text-3);
  opacity: 1;
}
.pr-note { color: var(--mt-text-3); ${uiFontCss(10.5)}; line-height: 1.6; }
.pr-warn { color: var(--mt-warn); }
.pr-empty { padding: 34px 16px; text-align: center; color: var(--mt-text-3); ${uiFontCss(11.5)}; }

/* 新建 / 资产库弹层 */
.pr-sheet {
  position: fixed;
  inset: 0;
  background: var(--mt-scrim);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 40;
}
.pr-panel {
  width: min(680px, 92vw);
  max-height: 82vh;
  overflow: auto;
  background: var(--mt-surface);
  border: 1px solid var(--mt-line-2);
  border-radius: 12px;
  box-shadow: var(--mt-shadow-lift);
  padding: 16px 18px;
}
.pr-presets { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 12px; }
.pr-preset {
  flex: 1 1 140px;
  border: 1px solid var(--mt-line-2);
  border-radius: 8px;
  padding: 9px 10px;
  background: var(--mt-surface-2);
  cursor: pointer;
  text-align: left;
  color: var(--mt-text);
  font: inherit;
}
.pr-preset.on { border-color: var(--mt-accent); box-shadow: inset 0 0 0 1px var(--mt-accent); }
.pr-preset .pr-preset-t { ${uiFontCss(12)}; }
.pr-preset .pr-preset-d { ${uiFontCss(10.5)}; color: var(--mt-text-3); margin-top: 3px; }
.pr-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(148px, 1fr)); gap: 10px; }
.pr-asset {
  border: 1px solid var(--mt-line-2);
  border-radius: 8px;
  padding: 8px;
  background: var(--mt-surface-2);
}
.pr-asset .pr-thumb2 {
  height: 68px;
  border-radius: 5px;
  background: var(--mt-surface-3);
  border: 1px dashed var(--mt-line-2);
  margin-bottom: 6px;
  object-fit: cover;
  width: 100%;
}
.pr-asset .pr-asset-t { color: var(--mt-text); ${uiFontCss(12)}; }
.pr-asset .pr-asset-d { color: var(--mt-text-3); ${uiFontCss(10.5)}; }

/* 窄屏：检查器变抽屉 */
.pr-insp.drawer {
  position: absolute;
  right: 0;
  top: 0;
  bottom: 0;
  width: min(320px, 86vw);
  box-shadow: var(--mt-shadow-lift);
  z-index: 20;
}
.pr-split { position: relative; }
`

/** 墙体与检查器的补充件（第二版新增，不重排上面的既有规则）。 */
export const PROD_CSS_V2 = `
.pr-scene .pr-scene-n { color: var(--mt-text-3); ${uiFontCss(10)}; }
.pr-scene .pr-plus,
.pr-index-foot .pr-plus { padding: 0 6px; line-height: 17px; }
.pr-index-foot { padding: 8px 6px 2px; border-top: 1px solid var(--mt-line); margin-top: 6px; }
.pr-vacant.leaf { aspect-ratio: 3 / 4; }

/* 卡片占位字：深色画格上用浅字，文字卡用正文色 */
.pr-thumb:not(.textcard) .pr-typeline {
  color: rgba(255, 245, 230, .5);
  padding: 0 8px;
  text-align: center;
  align-self: center;
}

/* 检查器里的字段行：左标签右控件 */
.pr-field { display: flex; align-items: center; gap: 6px; margin-bottom: 4px; }
.pr-field .pr-field-l {
  flex: 0 0 46px;
  color: var(--mt-text-3);
  ${uiFontCss(10.5)}
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pr-insp .pr-prev.audio,
.pr-insp .pr-prev.wave audio { width: 92%; }
.pr-take .pr-take-t { color: var(--mt-text); ${uiFontCss(11)}; }

/* 新建弹层里的形态字段 */
.pr-form-row { display: grid; grid-template-columns: 1fr 1fr; gap: 0 10px; }
.pr-form-row > label { display: block; min-width: 0; }
.pr-form-row .pr-label { display: block; margin-top: 0; }
.pr-panel input[aria-label],
.pr-panel input:not([type]),
.pr-panel .pr-form-row input,
.pr-panel .pr-form-row select { width: 100%; box-sizing: border-box; }
.pr-panel textarea {
  width: 100%;
  box-sizing: border-box;
  font: inherit;
  ${uiFontCss(11.5)}
  color: var(--mt-text);
  background: var(--mt-surface-2);
  border: 1px solid var(--mt-line-2);
  border-radius: 6px;
  padding: 6px 8px;
  line-height: 1.6;
  resize: vertical;
}
`
