/**
 * MoTai's own design tokens (proposal v1: one design, light + dark).
 *
 * Before this file the client half referenced `--dsw-alias-*` directly in ~105
 * places, which meant the panel always looked like a generic slice of the host
 * console and had no typographic opinion of its own. Here the panel gets a named
 * token layer:
 *
 * - **Shared**: type faces, manuscript size/leading, measure, tree width. These do
 *   NOT change between modes — the whole point of the proposal is that light and
 *   dark are the same design.
 * - **Per mode**: only colour, shadows and selection. Light is warm paper; dark is
 *   warm ink. Dark is keyed off the host's own switch (`body[data-ds-dark-theme]`),
 *   so the panel follows the theme picker in Settings with no separate option.
 *
 * Everything is scoped under `.motai-root` so nothing leaks into the host console.
 * Values live in CSS rather than inline styles because the manifest cannot ship a
 * stylesheet: the client half is a single JS artifact.
 */

import { uiFontCss } from './styles'
export const MT_ROOT_CLASS = 'motai-root'

const SHARED = `
  --mt-serif: "Songti SC", "STSong", "Noto Serif CJK SC", "Source Han Serif SC", Georgia, serif;
  --mt-sans: system-ui, -apple-system, "Hiragino Sans GB", "Heiti SC", "Noto Sans CJK SC", sans-serif;
  --mt-mono: ui-monospace, SFMono-Regular, "SF Mono", Menlo, monospace;

  /* Overridden inline on the panel root by the appearance preferences. */
  --mt-ui-font: var(--mt-sans);
  --mt-ui-size: 14px;
  --mt-reading-font: var(--mt-serif);

  --mt-shelf-scale: 1;

  --mt-body: 17.5px;
  --mt-lh: 2.05;
  --mt-measure: 34.5em;
  --mt-indent: 2em;
`

const LIGHT = `
  --mt-bg: #fcfaf5;
  --mt-surface: #fffdf8;
  --mt-surface-2: #f4efe3;
  --mt-surface-3: #f1ebdf;
  --mt-tree-bg: #f8f4ea;
  --mt-doc-bg: #fffdf9;
  /* The writing pane sits a hair above the desk; the preview keeps --mt-doc-bg. */
  --mt-doc-raised: #fffefb;
  --mt-body-soft: #2b261e;
  --mt-seal: rgba(168, 69, 47, 0.42);

  --mt-text: #262119;
  --mt-text-2: #6b6355;
  --mt-text-3: #9a9182;

  --mt-line: #eae3d4;
  --mt-line-2: #dcd3bf;
  --mt-line-3: #cdc2aa;

  --mt-accent: #a8452f;
  --mt-on-accent: #fff8f3;
  --mt-accent-line: #d9b3a7;
  --mt-sel: rgba(168, 69, 47, 0.2);

  --mt-error: #b0342a;
  --mt-warn: #96681d;
  --mt-warn-bg: #fbf1dc;
  --mt-warn-line: #ebd9b4;
  --mt-ok: #4b7a5e;

  --mt-shadow: 0 1px 2px rgba(70, 52, 26, 0.04);
  --mt-shadow-lift: 0 16px 40px rgba(70, 52, 26, 0.14);
  --mt-scrim: rgba(48, 36, 20, 0.3);
`

const DARK = `
  --mt-bg: #14110e;
  --mt-surface: #1b1713;
  --mt-surface-2: #221d18;
  --mt-surface-3: #251f19;
  --mt-tree-bg: #17130f;
  --mt-doc-bg: #1a1612;
  --mt-doc-raised: #1d1813;
  --mt-body-soft: #e4dac9;
  --mt-seal: rgba(199, 91, 65, 0.5);

  --mt-text: #ede4d4;
  --mt-text-2: #a99d8b;
  --mt-text-3: #70675b;

  --mt-line: rgba(238, 226, 202, 0.085);
  --mt-line-2: rgba(238, 226, 202, 0.155);
  --mt-line-3: rgba(238, 226, 202, 0.24);

  --mt-accent: #c75b41;
  --mt-on-accent: #fff3ed;
  --mt-accent-line: rgba(199, 91, 65, 0.42);
  --mt-sel: rgba(199, 91, 65, 0.3);

  --mt-error: #d2685c;
  --mt-warn: #c99a4e;
  --mt-warn-bg: rgba(201, 154, 78, 0.1);
  --mt-warn-line: rgba(201, 154, 78, 0.26);
  --mt-ok: #6f9d78;

  --mt-shadow: none;
  --mt-shadow-lift: 0 18px 46px rgba(0, 0, 0, 0.55);
  --mt-scrim: rgba(0, 0, 0, 0.42);
`

/**
 * The dark block is deliberately written twice (`:root[...]` and `body[...]`): the
 * host sets `data-ds-dark-theme` on one of them depending on how the shell mounts,
 * and missing the attribute would silently leave the panel in light mode.
 */
export const MT_THEME_CSS = `
.motai-root {
${SHARED}
${LIGHT}
  background: var(--mt-bg);
  color: var(--mt-text);
  font-family: var(--mt-ui-font, var(--mt-sans));
  font-size: var(--mt-ui-size, 14px);
}

:root[data-ds-dark-theme] .motai-root,
body[data-ds-dark-theme] .motai-root {
${DARK}
}

/*
 * Focus rings: the browser's blue is the only cool colour on screen.
 *
 * A plain :focus is cleared first, because the host console draws its own ring (a
 * black outline) for controls it thinks are focused — the desktop shell focuses a
 * button on click, so the source-view button kept a black frame no other control
 * had. Keyboard focus still gets the panel's accent ring from the :focus-visible
 * rule below; !important keeps the host stylesheet from repainting it.
 */
.motai-root button:focus,
.motai-root input:focus,
.motai-root textarea:focus,
.motai-root select:focus,
.motai-root a:focus,
.motai-root [role='button']:focus {
  outline: none !important;
}

/*
 * Disabled controls: without this, a button that is not available yet (AI cover
 * before an image model is configured, Save while a request runs) looks exactly
 * like a clickable one.
 */
.motai-root button:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.motai-root button:focus-visible,
.motai-root input:focus-visible,
.motai-root textarea:focus-visible,
.motai-root select:focus-visible,
.motai-root a:focus-visible,
.motai-root [role='button']:focus-visible {
  outline: 2px solid var(--mt-accent) !important;
  outline-offset: 1px;
}
/* Pointer clicks do not need a ring; the host marks the modality on <html>. */
html[data-input-modality='pointer'] .motai-root button:focus-visible,
html[data-input-modality='pointer'] .motai-root a:focus-visible,
html[data-input-modality='pointer'] .motai-root [role='button']:focus-visible {
  outline: none !important;
}

/*
 * Selected text: one colour, one paint, everywhere - editor, preview, inputs.
 *
 * Two things used to paint a selection here and neither matched the palette: the
 * browser used the system highlight colour (a pale lavender in dark mode), and
 * CodeMirror drew its own layer from its base theme - the light one, because the
 * editor never declared itself dark - also a lavender. Cream type was unreadable
 * on either, and where the two washes overlapped they read as two bands of
 * different strength, which is the "double selection" that made the text hard to
 * look at.
 *
 * So this rule is the only paint left (the layer is switched off below), and the
 * text colour is forced: markdown headings are vermilion, and vermilion on a
 * vermilion wash is as unreadable as cream on lavender.
 */
.motai-root ::selection {
  background-color: var(--mt-sel);
  color: var(--mt-text) !important;
}

/*
 * The same paint again inside the editor, and with more weight.
 *
 * CodeMirror hides the native highlight while it draws its own layer, but puts the
 * system highlight colour back as soon as the content is focused. These selectors
 * exist to outrank that rule, which is important and three selectors deep. The
 * class is doubled on purpose: on equal specificity the winner would be decided by
 * stylesheet order, and that order belongs to whichever module mounts last.
 */
.motai-root .cm-content.cm-content :focus::selection,
.motai-root .cm-content.cm-content :focus ::selection,
.motai-root .cm-content.cm-content::selection,
.motai-root .cm-line::selection,
.motai-root .cm-line ::selection {
  background-color: var(--mt-sel) !important;
  color: var(--mt-text) !important;
}

/*
 * CodeMirror also draws the highlight itself, in pale rectangles, and those take
 * their colour from its base theme - the light one, because the editor never
 * declared itself dark (#d7d4f0 lavender). Two paints of two slightly different
 * washes is how the selection ended up looking like two overlapping bands, so the
 * layer is switched off and the native highlight above is the only one left.
 */
.motai-root .cm-editor .cm-selectionLayer .cm-selectionBackground,
.motai-root .cm-editor.cm-focused .cm-selectionLayer .cm-selectionBackground,
.motai-root .cm-editor .cm-selectionBackground {
  background-color: transparent !important;
}

/*
 * 保住的那一段（浮条 / 指令框开着时）由 .motai-hold 画，原生选区高亮要停笔：
 * 浏览器在失焦后仍会把 ::selection 画在下面，和 mark 叠成深浅两层，
 * 边缘还差半个字宽。一层就够。
 */
.motai-root .cm-content.motai-holding::selection,
.motai-root .cm-content.motai-holding ::selection {
  background-color: transparent !important;
}

/* Native controls should not be the browser's blue inside a warm artist's room. */
.motai-root input[type='checkbox'],
.motai-root input[type='radio'] {
  accent-color: var(--mt-accent);
}

/* Shelf rows behave like links: they need a hover, or they read as plain text. */
.motai-recent-row:hover {
  background: var(--mt-surface-2);
}

/*
 * A book card lifts by two pixels, no more: the shelf should feel like paper on
 * a desk, not a row of buttons. The shadow is the one shared lift token.
 */
.motai-book {
  transition: transform 160ms ease, border-color 160ms ease, box-shadow 160ms ease;
}
.motai-book:hover,
.motai-book:focus-visible {
  transform: translateY(-2px);
  border-color: var(--mt-line-3);
  box-shadow: var(--mt-shadow-lift);
  outline: none;
}
/* The card's "打开 →" is deliberately quiet; the one filled button is 继续写. */
.motai-openlink:hover,
.motai-openlink:focus-visible {
  color: var(--mt-accent);
  outline: none;
}
@media (prefers-reduced-motion: reduce) {
  .motai-book {
    transition: none;
  }
  .motai-book:hover,
  .motai-book:focus-visible {
    transform: none;
  }
}

/* The chapter seal is a stamp, not a button: hover straightens and darkens it. */
.motai-chapter-seal-mark {
  transition: opacity 150ms ease, background 150ms ease, transform 150ms ease;
}
.motai-chapter-seal:hover .motai-chapter-seal-mark {
  opacity: 1 !important;
  transform: rotate(0deg) !important;
  background: color-mix(in srgb, var(--mt-accent) 8%, transparent);
}
.motai-chapter-seal.draft:hover .motai-chapter-seal-mark {
  background: var(--mt-surface-2);
}
.motai-chapter-seal:hover .motai-chapter-seal-label {
  color: var(--mt-accent);
}

/* Chapter-end note: drawn by a CodeMirror widget, absent from the source view. */
.motai-colophon {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 30px 0 0;
  font-size: 10.5px;
  letter-spacing: 0.14em;
  color: var(--mt-text-3);
}
.motai-colophon-rule {
  flex: 1 1 auto;
  height: 1px;
  background: var(--mt-line);
}
.motai-colophon-label {
  flex: 0 0 auto;
  white-space: nowrap;
}
.motai-colophon-action {
  flex: 0 0 auto;
  padding: 0;
  border: 0;
  background: none;
  color: var(--mt-text-2);
  font: inherit;
  font-size: 10.5px;
  letter-spacing: 0.04em;
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}
.motai-colophon-action:hover,
.motai-colophon-action:focus-visible {
  color: var(--mt-accent);
  outline: none;
}

/* Popover menus: one look for the book card, export menu and tree row menus. */
.motai-menu {
  position: absolute;
  z-index: 30;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 132px;
  padding: 4px;
  border-radius: 10px;
  border: 1px solid var(--mt-line-2);
  background: var(--mt-surface);
  box-shadow: var(--mt-shadow-lift);
}
.motai-menu button {
  color: var(--mt-text-2);
}
.motai-menu button:hover,
.motai-menu button:focus-visible {
  background: var(--mt-surface-2);
  color: var(--mt-text);
  outline: none;
}

/*
 * The ellipsis cells that open those menus (book title row, volume row, chapter row).
 *
 * At rest they are a bare glyph, which is what keeps a 2600-row tree quiet — but a
 * control that never answers the pointer reads as punctuation, and the export entry
 * lives in exactly such a cell. !important is load-bearing here: the triggers carry
 * linkButton, whose inline background: transparent beats any class rule.
 */
.motai-menu-trigger {
  transition: background-color 120ms ease, color 120ms ease;
}
.motai-menu-trigger:hover,
.motai-menu-trigger:focus-visible,
.motai-menu-trigger[aria-expanded='true'] {
  background: var(--mt-surface-2) !important;
  color: var(--mt-text) !important;
  border-radius: 6px;
  outline: none;
}

/* Top bar: same 48px in both modes, padding collapses on a narrow panel. */
.motai-bar {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: 0 0 auto;
  flex-wrap: wrap;
  /* The proposal's 54px bar: padding is inside the height, so wrapping can grow. */
  box-sizing: border-box;
  min-height: 54px;
  padding: 0 52px;
  border-bottom: 1px solid var(--mt-line);
  background: var(--mt-bg);
}

.motai-page {
  padding: 32px 52px 40px;
}

/* Brand square and the hairline after it, as in the proposal's top bar. */
.motai-mark {
  width: 18px;
  height: 18px;
  border-radius: 5px;
  flex: 0 0 auto;
  background: var(--mt-accent);
}
.motai-sep {
  width: 1px;
  height: 15px;
  margin: 0 3px;
  background: var(--mt-line-2);
}

/* Bookshelf heading: serif title with the seal-colour rule under it. */
.motai-title {
  margin: 0;
  font-family: var(--mt-serif);
  font-size: ${uiFontCss(23)};
  font-weight: 600;
  letter-spacing: 0.08em;
  color: var(--mt-text);
}
.motai-title::after {
  content: '';
  display: block;
  width: 26px;
  height: 2px;
  margin-top: 9px;
  background: var(--mt-accent);
  opacity: 0.6;
}

/* The manuscript: one typographic rule for editor, preview and导出. */
.motai-prose {
  max-width: var(--mt-measure);
  margin: 0 auto;
  font-family: var(--mt-reading-font, var(--mt-serif));
  font-size: var(--mt-body);
  line-height: var(--mt-lh);
  letter-spacing: 0.015em;
  color: var(--mt-body-soft);
}
.motai-prose > p {
  margin: 0 0 0.58em;
  text-indent: var(--mt-indent);
  text-align: justify;
}
.motai-prose h1,
.motai-prose h2,
.motai-prose h3 {
  font-family: var(--mt-reading-font, var(--mt-serif));
  font-weight: 600;
  letter-spacing: 0.08em;
  line-height: 1.45;
  color: var(--mt-text);
}
.motai-prose h1 {
  font-size: 1.43em;
  /* Double hairline under the chapter title: the one editorial flourish. */
  padding-bottom: 15px;
  position: relative;
}
.motai-prose h1::before {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 1px;
  background: var(--mt-line-2);
}
.motai-prose h1::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  bottom: -3px;
  height: 1px;
  background: var(--mt-line);
}
.motai-prose h2 { font-size: 1.2em; }
.motai-prose h3 { font-size: 1.03em; }

/*
 * The divider between two panes. A 7px hit area with a hairline down the middle; the
 * line thickens and warms to the seal colour while hovered, focused or dragged, so
 * the control that is about to move says so before it moves.
 */
.motai-resizer::before {
  content: "";
  position: absolute;
  top: 0;
  bottom: 0;
  left: 3px;
  width: 1px;
  background: var(--mt-line);
}
.motai-resizer:hover::before,
.motai-resizer:focus-visible::before,
.motai-resizer[data-dragging="true"]::before {
  left: 2px;
  width: 2px;
  background: var(--mt-accent);
  opacity: 0.55;
}
.motai-resizer:focus-visible { outline: none; }

@media (max-width: 900px) {
  .motai-bar { padding: 0 20px; }
  .motai-page { padding: 20px 20px 32px; }
}
`
