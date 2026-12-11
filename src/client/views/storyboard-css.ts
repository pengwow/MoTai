/**
 * 制作台样式（`.pr-*`）：页签、统计行、左索引、分镜墙、检查器。
 *
 * 数值照原型 `make-desk-detail.html` 抄：11.5px 基准、10px 标签、8px 网格间距、
 * 6–7px 圆角。原型是深色底，这里全部走 `--mt-*` 令牌，所以深色主题下就是原型那张图，
 * 浅色主题下是同一套明暗关系。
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
  font-size: ${uiFontCss(11.5)};
  line-height: 1.5;
}
.pr-root * { box-sizing: border-box; }

/* 工程下拉：原生箭头太笨重，换一个 4px 的小折角 */
.pr-sel {
  appearance: none;
  -webkit-appearance: none;
  border: 1px solid var(--mt-line-2);
  border-radius: 6px;
  padding: 2px 22px 2px 8px;
  color: var(--mt-text);
  background-color: var(--mt-surface-2);
  background-image:
    linear-gradient(45deg, transparent 50%, var(--mt-text-3) 50%),
    linear-gradient(135deg, var(--mt-text-3) 50%, transparent 50%);
  background-position: calc(100% - 12px) calc(50% + 1px), calc(100% - 8px) calc(50% + 1px);
  background-size: 4px 4px, 4px 4px;
  background-repeat: no-repeat;
  font: inherit;
  font-size: ${uiFontCss(11.5)};
  line-height: 1.5;
  cursor: pointer;
  max-width: 180px;
}
.pr-sel:hover { border-color: var(--mt-line-3); }

/* 按钮：ghost / 常规 / 主色 / 小号，四档就够 */
.pr-btn {
  font: inherit;
  font-size: ${uiFontCss(11.5)};
  line-height: 1.5;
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
.pr-btn.gh { background: transparent; }
.pr-btn.sm { padding: 1px 6px; font-size: ${uiFontCss(10)}; }
.pr-btn.pri { background: var(--mt-accent); border-color: var(--mt-accent); color: var(--mt-on-accent); }
.pr-btn.pri:disabled {
  background: var(--mt-surface-2);
  border-color: var(--mt-line-2);
  color: var(--mt-text-3);
  opacity: 1;
}

/* 统计行 */
.pr-stats {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 5px 12px;
  color: var(--mt-text-3);
  border-bottom: 1px solid var(--mt-line);
  flex-wrap: wrap;
}
.pr-split { display: flex; flex: 1 1 auto; min-height: 0; position: relative; }

/* 左索引：只做跳转，不做选择 */
.pr-index {
  flex: 0 0 158px;
  border-right: 1px solid var(--mt-line);
  background: var(--mt-tree-bg);
  overflow: auto;
  padding: 8px 5px;
}
.pr-index .pr-ep {
  font-size: ${uiFontCss(10)};
  color: var(--mt-text-3);
  letter-spacing: .05em;
  padding: 6px 6px 2px;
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
  font-size: ${uiFontCss(11.5)};
  line-height: 1.5;
}
.pr-index .pr-jump:hover { background: var(--mt-surface-2); color: var(--mt-text); }
.pr-index .pr-jump.on { background: var(--mt-sel); color: var(--mt-text); }
.pr-index .pr-jump .pr-caret { color: var(--mt-text-3); width: 8px; flex: 0 0 auto; font-size: ${uiFontCss(9)}; }
.pr-index .pr-jump .pr-count { color: var(--mt-text-3); font-size: ${uiFontCss(10)}; margin-left: auto; }
/* 一场一行：整行跳转，右端悬停出"在这一场加一条" */
.pr-index .pr-row { position: relative; display: flex; }
.pr-index .pr-row .pr-jump { flex: 1 1 auto; padding-right: 38px; }
.pr-index .pr-add {
  position: absolute;
  right: 3px;
  top: 50%;
  transform: translateY(-50%);
  width: 15px;
  height: 15px;
  line-height: 1;
  padding: 0;
  border: 1px solid var(--mt-line-2);
  border-radius: 4px;
  background: var(--mt-surface-2);
  color: var(--mt-text-3);
  font: inherit;
  font-size: ${uiFontCss(10)};
  cursor: pointer;
  opacity: .38;
  transition: opacity .12s;
}
.pr-index .pr-row:hover .pr-add { opacity: 1; }
.pr-index .pr-row:hover .pr-count { opacity: 0; }
.pr-index .pr-add:hover { color: var(--mt-text); border-color: var(--mt-line-3); }
/* 与「＋」左右对称：「－」删整场，只在悬停时露出来 */
.pr-index .pr-rm {
  position: absolute;
  right: 20px;
  top: 50%;
  transform: translateY(-50%);
  width: 15px;
  height: 15px;
  line-height: 1;
  padding: 0;
  border: 1px solid var(--mt-line-2);
  border-radius: 4px;
  background: var(--mt-surface-2);
  color: var(--mt-text-2);
  font: inherit;
  font-size: ${uiFontCss(10)};
  cursor: pointer;
  opacity: 0;
  transition: opacity .12s;
}
.pr-index .pr-row:hover .pr-rm { opacity: .38; }
.pr-index .pr-row .pr-rm:hover { opacity: 1; color: #d2685c; border-color: rgba(210, 104, 92, .55); }
.pr-index-foot { padding: 8px 3px 2px; }
/* 「＋ 新场」长得像索引里的一行，而不是又一个按钮 */
.pr-index-foot .pr-btn {
  width: 100%;
  text-align: left;
  border-color: transparent;
  background: transparent;
  color: var(--mt-text-3);
  padding: 2px 6px;
}
.pr-index-foot .pr-btn:hover { background: var(--mt-surface-2); color: var(--mt-text-2); }

/* 分镜墙 */
.pr-board { flex: 1 1 auto; min-width: 0; overflow: auto; padding: 9px 12px 12px; }
.pr-board-empty { padding: 34px 6px; text-align: left; }
.pr-scene {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--mt-text-3);
  font-size: ${uiFontCss(10.5)};
  letter-spacing: .04em;
  margin: 3px 0 7px;
  position: sticky;
  top: -9px;
  background: var(--mt-bg);
  padding: 3px 0;
  z-index: 1;
}
.pr-scene .pr-caret { font-size: ${uiFontCss(10)}; }
.pr-scene .pr-scene-id { color: var(--mt-text-3); }
.pr-ghost {
  font-size: ${uiFontCss(15)};
  color: rgba(255, 245, 230, .16);
  user-select: none;
}
.pr-scene .pr-plus { margin-left: 2px; }
.pr-scene .pr-sub { color: var(--mt-text-3); }
.pr-wall {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(176px, 1fr));
  gap: 8px;
  align-items: start;
}

/* 一张卡 */
.pr-card {
  position: relative;
  border: 1px solid var(--mt-line-2);
  border-radius: 7px;
  background: var(--mt-surface-2);
  overflow: hidden;
  cursor: pointer;
  min-width: 0;
}
.pr-card:hover { border-color: var(--mt-line-3); }
/* 卡片右上角的「×」：和索引里那个「－」一样，悬停才出现，避免误触 */
.pr-del {
  position: absolute;
  top: 4px;
  right: 4px;
  width: 16px;
  height: 16px;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: 1px solid rgba(0, 0, 0, .25);
  border-radius: 4px;
  background: rgba(20, 16, 13, .72);
  color: rgba(255, 245, 230, .62);
  font: inherit;
  font-size: ${uiFontCss(11)};
  line-height: 1;
  cursor: pointer;
  opacity: 0;
  transition: opacity .12s, color .12s;
}
.pr-card:hover .pr-del { opacity: 1; }
.pr-del:hover { color: #ffd9d4; border-color: rgba(210, 104, 92, .7); background: rgba(120, 40, 34, .9); }
.pr-card.on .pr-ghost { color: rgba(255, 245, 230, .3); }
.pr-card.on { border-color: var(--mt-accent); box-shadow: inset 0 0 0 1px var(--mt-accent); }
.pr-card.stale { border-color: rgba(201, 154, 78, .6); }
.pr-card.err { border-color: rgba(210, 104, 92, .6); }
.pr-thumb {
  position: relative;
  aspect-ratio: 16 / 9;
  display: flex;
  align-items: center;
  justify-content: center;
  background: radial-gradient(120% 90% at 30% 20%, #4a3524 0%, #2a1f18 56%, #1a1411 100%);
}
.pr-thumb.v1 { background: radial-gradient(120% 90% at 70% 30%, #3a2b1e 0%, #241a14 60%, #191310 100%); }
.pr-thumb.v2 { background: radial-gradient(110% 90% at 50% 80%, #2f3a30 0%, #1d231c 60%, #161a15 100%); }
.pr-thumb.leaf { aspect-ratio: 3 / 4; }
.pr-thumb.wave {
  aspect-ratio: auto;
  min-height: 62px;
  background: var(--mt-surface-3);
  align-items: flex-end;
  padding: 7px 8px;
}
.pr-thumb.textcard {
  aspect-ratio: auto;
  min-height: 42px;
  background: var(--mt-surface-3);
  align-items: flex-start;
  justify-content: flex-start;
  flex-direction: column;
  gap: 3px;
  padding: 6px 7px;
}
.pr-thumb .pr-no {
  position: absolute;
  left: 5px;
  top: 4px;
  font-size: ${uiFontCss(9.5)};
  color: rgba(255, 245, 230, .75);
  letter-spacing: .05em;
}
.pr-thumb.textcard .pr-no {
  position: static;
  order: -1;
  color: var(--mt-text-3);
  letter-spacing: .06em;
}
.pr-thumb .pr-dur {
  position: absolute;
  right: 5px;
  bottom: 4px;
  font-size: ${uiFontCss(9)};
  color: rgba(255, 245, 230, .6);
}
.pr-thumb .pr-flag {
  position: absolute;
  right: 5px;
  top: 4px;
  font-size: ${uiFontCss(9)};
  color: var(--mt-warn);
  transition: right .12s;
}
/* 悬停出「×」时把过期角标让开，两个都不遮 */
.pr-card:hover .pr-thumb .pr-flag { right: 24px; }
.pr-thumb .pr-typeline {
  font-size: ${uiFontCss(10.5)};
  color: var(--mt-text-2);
  align-self: flex-start;
  line-height: 1.55;
  max-height: 3.1em;
  overflow: hidden;
}
.pr-thumb video, .pr-thumb img.pr-frame {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.pr-thumb.wave .pr-bars { width: 100%; }
.pr-cap {
  padding: 3px 6px 2px;
  color: var(--mt-text-2);
  font-size: ${uiFontCss(10)};
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pr-cap.none { color: var(--mt-text-3); }
.pr-steps { display: flex; gap: 2px; padding: 0 6px 6px; }
.pr-steps i { display: block; height: 2px; border-radius: 2px; flex: 1 1 0; background: var(--mt-line-2); }
.pr-steps i.on { background: var(--mt-accent); }
.pr-steps i.none { background: transparent; }

/* 空镜：卡片里挖一个虚线格，不是另画一个按钮 */
.pr-vacant {
  border: 0;
  width: 100%;
  text-align: center;
  aspect-ratio: 16 / 9;
  border-bottom: 1px dashed var(--mt-line-2);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  color: var(--mt-text-3);
  background: transparent;
  font: inherit;
  font-size: ${uiFontCss(9.5)};
  cursor: pointer;
}
.pr-vacant:hover { color: var(--mt-text-2); border-bottom-color: var(--mt-line-3); }
.pr-vacant.leaf { aspect-ratio: 3 / 4; }
.pr-vacant.text { aspect-ratio: auto; min-height: 42px; }
.pr-vacant .pr-plus { font-size: ${uiFontCss(15)}; line-height: 1; }

/* 音频卡片里的波形 */
.pr-wave { display: flex; align-items: flex-end; gap: 1.5px; height: 26px; width: 100%; }
.pr-wave i { flex: 1 1 0; background: var(--mt-line-3); border-radius: 1px; }
.pr-wave i.hit { background: linear-gradient(180deg, var(--mt-accent), rgba(199, 91, 65, .45)); }

/* 检查器 */
.pr-insp {
  flex: 0 0 300px;
  border-left: 1px solid var(--mt-line);
  background: var(--mt-surface);
  display: flex;
  flex-direction: column;
  min-height: 0;
}
.pr-insp-body { overflow: auto; padding: 9px 12px; flex: 1 1 auto; }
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
}
.pr-prev.leaf { aspect-ratio: 3 / 4; }
.pr-prev.wave { aspect-ratio: 16 / 7; background: var(--mt-surface-3); }
.pr-prev video, .pr-prev img { width: 100%; height: 100%; object-fit: contain; display: block; }
.pr-prev .pr-no { position: absolute; left: 7px; top: 5px; font-size: ${uiFontCss(10.5)}; color: rgba(255, 245, 230, .75); }
.pr-prev .pr-play {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  color: rgba(255, 245, 230, .45);
  font-size: ${uiFontCss(20)};
}
.pr-title {
  font: inherit;
  font-size: ${uiFontCss(12.5)};
  color: var(--mt-text);
  background: transparent;
  border: 0;
  border-bottom: 1px solid transparent;
  padding: 3px 0 2px;
  margin-top: 4px;
  width: 100%;
}
.pr-title:hover { border-bottom-color: var(--mt-line-2); }
.pr-title:focus { outline: none; border-bottom-color: var(--mt-accent); }
.pr-chips { display: flex; flex-wrap: wrap; gap: 4px; margin: 6px 0 0; align-items: center; }
.pr-chip {
  border: 1px solid var(--mt-line-2);
  border-radius: 999px;
  padding: 1px 7px;
  color: var(--mt-text-2);
  font-size: ${uiFontCss(10)};
  line-height: 1.6;
  white-space: nowrap;
}
.pr-chip.on { border-color: var(--mt-ok); color: var(--mt-ok); }
.pr-chip.asbtn { cursor: pointer; background: transparent; font: inherit; font-size: ${uiFontCss(10)}; }
.pr-chip.ed { padding: 0 4px; }
.pr-chip.ed:hover, .pr-chip.ed:focus-within { border-color: var(--mt-accent); }
.pr-chip.ed select, .pr-chip.ed input {
  font: inherit;
  font-size: ${uiFontCss(10)};
  color: var(--mt-text-2);
  background: transparent;
  border: 0;
  padding: 1px 0;
  max-width: 108px;
  cursor: pointer;
}
.pr-chip.ed input { cursor: text; width: 46px; }
.pr-chip.ed select:focus, .pr-chip.ed input:focus { outline: none; color: var(--mt-text); }
.pr-chip.ed select {
  appearance: none;
  -webkit-appearance: none;
  padding-right: 10px;
  background-image: linear-gradient(45deg, transparent 50%, var(--mt-text-3) 50%),
    linear-gradient(135deg, var(--mt-text-3) 50%, transparent 50%);
  background-position: calc(100% - 5px) calc(50% + 1px), calc(100% - 2px) calc(50% + 1px);
  background-size: 3px 3px, 3px 3px;
  background-repeat: no-repeat;
}
.pr-lbl { font-size: ${uiFontCss(10)}; color: var(--mt-text-3); letter-spacing: .05em; margin: 8px 0 3px; }
.pr-fieldrow { display: flex; align-items: center; gap: 6px; margin-top: 4px; }
.pr-fieldrow .pr-lbl { flex: 0 0 40px; margin: 0; }
.pr-fieldrow input {
  flex: 1 1 auto;
  min-width: 0;
  font: inherit;
  font-size: ${uiFontCss(11)};
  color: var(--mt-text);
  background: var(--mt-surface-2);
  border: 1px solid var(--mt-line-2);
  border-radius: 6px;
  padding: 2px 6px;
}
.pr-body {
  width: 100%;
  border: 1px solid var(--mt-line-2);
  border-radius: 6px;
  padding: 6px 8px;
  color: var(--mt-text);
  background: var(--mt-surface-2);
  font-family: var(--mt-serif);
  font-size: ${uiFontCss(11.5)};
  line-height: 1.75;
  resize: vertical;
  min-height: 76px;
}
.pr-body:focus { outline: none; border-color: var(--mt-line-3); }
.pr-fold {
  border: 1px solid var(--mt-line-2);
  border-radius: 6px;
  padding: 4px 8px;
  display: flex;
  gap: 6px;
  align-items: center;
  color: var(--mt-text-2);
  font-size: ${uiFontCss(10.5)};
  cursor: pointer;
  background: transparent;
  width: 100%;
  font: inherit;
  font-size: ${uiFontCss(10.5)};
}
.pr-fold .pr-caret { margin-left: auto; color: var(--mt-text-3); }
.pr-promptbox {
  border: 1px solid var(--mt-line-2);
  border-radius: 6px;
  background: var(--mt-surface-2);
  padding: 6px 8px;
  color: var(--mt-text-2);
  font-size: ${uiFontCss(10.5)};
  white-space: pre-wrap;
  max-height: 132px;
  overflow: auto;
  line-height: 1.6;
  margin-top: 4px;
}
.pr-take {
  border: 1px solid var(--mt-line-2);
  border-radius: 6px;
  padding: 5px 7px;
  display: flex;
  gap: 7px;
  align-items: center;
  margin-bottom: 4px;
}
.pr-take .pr-takeimg {
  width: 46px;
  height: 26px;
  border-radius: 3px;
  background: radial-gradient(120% 90% at 30% 20%, #4a3524, #1a1411);
  flex: 0 0 auto;
}
.pr-take .pr-take-t { color: var(--mt-text); font-size: ${uiFontCss(11)}; }
.pr-actions { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 8px; }
.pr-actions .pr-grow { flex: 1; }
.pr-dispatch { display: block; width: 100%; margin-top: 9px; text-align: center; }
.pr-note { color: var(--mt-text-3); font-size: ${uiFontCss(10.5)}; line-height: 1.6; }

/* 出处：一行状态 + 建立时那段引文。四种状态只换颜色，不换版式。 */
.pr-source { border: 1px solid var(--mt-line-2); border-radius: 6px; padding: 5px 7px; background: var(--mt-surface-2); }
.pr-source.stale, .pr-source.missing { border-color: rgba(201, 154, 78, .5); }
.pr-source-head { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.pr-source-doc { color: var(--mt-text); font-size: ${uiFontCss(11)}; }
.pr-source-para { color: var(--mt-text-3); font-size: ${uiFontCss(10)}; }
.pr-source-kind { font-size: ${uiFontCss(10)}; padding: 1px 5px; border-radius: 3px; border: 1px solid var(--mt-line-2); color: var(--mt-text-3); }
.pr-source-kind.fresh { color: var(--mt-ok); border-color: color-mix(in srgb, var(--mt-ok) 40%, transparent); }
.pr-source-kind.edited, .pr-source-kind.stale { color: var(--mt-warn); border-color: rgba(201, 154, 78, .45); }
.pr-source-kind.missing { color: #d2685c; border-color: rgba(210, 104, 92, .45); }
.pr-link { border: 0; background: transparent; color: var(--mt-text-2); font: inherit; font-size: ${uiFontCss(10)}; cursor: pointer; padding: 1px 3px; border-radius: 3px; white-space: nowrap; }
.pr-link:hover { color: var(--mt-text); background: var(--mt-surface-3); }
.pr-now { margin-top: 5px; padding: 1px 0; border-bottom: 1px dashed var(--mt-line-3); border-radius: 0; }
.pr-quote {
  margin: 5px 0 0;
  padding: 3px 0 3px 7px;
  border-left: 2px solid var(--mt-line-3);
  color: var(--mt-text-2);
  font-size: ${uiFontCss(10.5)};
  line-height: 1.6;
}
.pr-quote-lb { color: var(--mt-text-3); margin-right: 6px; font-size: ${uiFontCss(9.5)}; }
.pr-warn { color: var(--mt-warn); }
.pr-empty { padding: 34px 12px; text-align: center; color: var(--mt-text-3); font-size: ${uiFontCss(11.5)}; }
.pr-empty-t { color: var(--mt-text); font-size: ${uiFontCss(13)}; margin-bottom: 4px; }

/* 空态：三个可以直接开始的入口 */
.pr-starts { display: flex; gap: 10px; justify-content: center; flex-wrap: wrap; margin-top: 16px; }
.pr-start {
  width: 168px;
  text-align: left;
  border: 1px solid var(--mt-line-2);
  border-radius: 7px;
  background: var(--mt-surface-2);
  padding: 10px;
  cursor: pointer;
  color: var(--mt-text);
  font: inherit;
}
.pr-start:hover { border-color: var(--mt-line-3); }
.pr-start .pr-start-t { font-size: ${uiFontCss(11)}; }
.pr-start .pr-start-d { color: var(--mt-text-3); font-size: ${uiFontCss(10.5)}; margin-top: 4px; }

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
.pr-panel input, .pr-panel select, .pr-panel textarea {
  width: 100%;
  box-sizing: border-box;
  font: inherit;
  font-size: ${uiFontCss(11.5)};
  color: var(--mt-text);
  background: var(--mt-surface-2);
  border: 1px solid var(--mt-line-2);
  border-radius: 6px;
  padding: 4px 7px;
}
.pr-panel input, .pr-panel select { height: 26px; }
.pr-panel textarea { line-height: 1.6; resize: vertical; min-height: 92px; }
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
.pr-preset:hover { border-color: var(--mt-line-3); }
.pr-preset.on { border-color: var(--mt-accent); box-shadow: inset 0 0 0 1px var(--mt-accent); }
.pr-preset .pr-preset-t { font-size: ${uiFontCss(12)}; }
.pr-preset .pr-preset-d { font-size: ${uiFontCss(10.5)}; color: var(--mt-text-3); margin-top: 3px; }
.pr-form-row { display: grid; grid-template-columns: 1fr 1fr; gap: 0 10px; }
.pr-form-row > label { display: block; min-width: 0; }
.pr-form-row .pr-lbl { display: block; margin-top: 0; }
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
.pr-asset .pr-asset-t { color: var(--mt-text); font-size: ${uiFontCss(12)}; }
.pr-asset .pr-asset-d { color: var(--mt-text-3); font-size: ${uiFontCss(10.5)}; }

/* 窄屏：检查器变抽屉，左索引收成按钮 */
.pr-insp.drawer {
  position: absolute;
  right: 0;
  top: 0;
  bottom: 0;
  width: min(320px, 86vw);
  box-shadow: var(--mt-shadow-lift);
  z-index: 20;
}
`
