# 墨台 · 设置页「通用」外观设置实施计划

日期：2026-12-10
依据：[2026-12-10-motai-appearance-settings-design.md](../specs/2026-12-10-motai-appearance-settings-design.md)
范围：只做外观偏好，不改书库协议、宿主路由、备份包。

> 每个阶段结束后停下来把结果给作者看；设计里的“为什么”不在这里重复。
> 本仓库把构建产物入库（`index.js` / `client.js` / `preset.js`），每轮源码改完都要 `npm run build`，
> 产物与源码一起提交。不要 `git add -A`。提交信息用中文。

## 0. 边界

- 外观存本机 `localStorage`（键 `motai.appearance.v1`），不进 `MotaiSettings`，不进书库备份，不调宿主 API。
- 默认值与现状一致：界面标准 14px、阅读 17.5px / 2.05 / 34.5em、字体为当前字体栈。
- 阅读字体/字号只作用于正文编辑器和预览；右侧设定文档保持界面密度。
- 界面文字大小只改字，不改按钮、栏宽、间距；字号用根字号倍率，不用 `em`。

---

## 阶段 1：外观数据模块（T1–T2）

### T1 `appearance.ts`

**新建**：`src/client/appearance.ts`

1. 定义并导出：

```ts
export interface Appearance {
  uiFont: 'system' | 'hei' | 'song'
  uiSize: 'small' | 'standard' | 'large' | 'xlarge'
  readingFont: 'song' | 'hei' | 'kai' | 'fang'
  readingSize: number
  readingLineHeight: 'tight' | 'normal' | 'loose'
  readingMeasure: 'narrow' | 'normal' | 'wide'
}
export const DEFAULT_APPEARANCE: Appearance
export function normalizeAppearance(raw: unknown): Appearance
export function readAppearance(): Appearance
export function saveAppearance(patch: Partial<Appearance>): Appearance
export function appearanceStyle(value: Appearance): React.CSSProperties
```

2. 字体栈按设计 §3.1 / §3.3 定义；`readingSize` 夹到 15–24 并取 0.5 的整数倍；
   未知枚举/非法值逐字段回默认。
3. `readAppearance` 读 `localStorage['motai.appearance.v1']`；没有、损坏、不可用 → 默认，不抛。
4. `saveAppearance` 合并当前值、规范化、写回；`localStorage` 写失败只保留本次会话值。
5. `appearanceStyle` 返回六个 CSS 自定义属性：
   `--mt-ui-font`、`--mt-ui-size`、`--mt-reading-font`、`--mt-body`、`--mt-lh`、`--mt-measure`。
   不 import React 运行时，只 `import type`。
6. 在 `src/client/styles.ts` 加：

```ts
/** 界面字号：以根字号为基准的倍率，子元素嵌套时不会重复相乘。 */
export function uiFont(px: number): string
/** 同上，给 CSS 模板字符串用。 */
export function uiFontCss(px: number): string
```

**验**：

- `npm run typecheck`。
- `scripts/smoke.mjs` 的 esbuild `entryPoints` 加 `appearance: src/client/appearance.ts`；
  新断言：默认值、合法值读回、坏 JSON 回默认、枚举非法回默认、字号越界夹取、
  `appearanceStyle` 的六个变量存在且 `--mt-body` 为 px。

### T2 主题变量与根节点接线

**改**：`src/client/theme.ts`、`src/client/panel.tsx`

1. `SHARED` 新增 `--mt-ui-font`（当前 sans 栈）、`--mt-reading-font`（当前宋体栈）；
   `--mt-measure` 从 `604px` 改成 `34.5em`，`--mt-body` / `--mt-lh` 维持当前默认。
2. `.motai-root` 增加 `font-size: var(--mt-ui-size, 14px)`、
   `font-family: var(--mt-ui-font, var(--mt-sans))`。
3. `.motai-prose` 的 `font-family` 改 `var(--mt-reading-font, var(--mt-serif))`；
   正文标题字号改成相对正文：h1 `1.43em`、h2 `1.2em`、h3 `1.03em`。
4. `MotaiPanel` 持有外观状态：

```ts
const [appearance, setAppearance] = React.useState(() => readAppearance())
const updateAppearance = (patch: Partial<Appearance>): void => setAppearance(saveAppearance(patch))
```

根节点 `style={{ ...page, ...appearanceStyle(appearance) }}`；`SettingsView` 新增
`appearance` / `onAppearanceChange` 两个 props。

**验**：`npm run typecheck`；现有 `npm run ui-smoke` 的 17 个流程全绿（此时还没有新控件，
只验证变量接线没有破坏默认观感）。

---

## 阶段 2：设置页「通用」一节（T3–T4）

### T3 `AppearanceSection`

**新建**：`src/client/views/appearance.tsx`
**改**：`src/client/views/settings.tsx`、`src/client/i18n.ts`

1. 设置页最上面渲染 `<AppearanceSection ... />`，位于模型设置之前；沿用 `section` 卡片、
   `motai-set-field` 栅格和现有 `button` / `hint` / `metaText` 样式。
2. 控件：
   - 界面字体：3 个分段按钮（系统默认 / 黑体 / 宋体），附一行字号预览；
   - 界面文字：4 个分段按钮（小 / 标准 / 大 / 特大）；
   - 阅读字体：4 个按钮，每个按钮用自己的字体渲染；
   - 阅读字号：`input type=range`，`min=15 max=24 step=0.5`，右侧显示 `17.5 px`；
   - 阅读行高：3 个分段（紧凑 / 标准 / 宽松）；
   - 版心宽度：3 个分段（窄 / 标准 / 宽）；
   - 示例段落：固定中文，套 `.motai-prose`，实时反映阅读字体、字号、行高、版心；
   - 「恢复默认」：只写 `DEFAULT_APPEARANCE`，不动宿主设置。
3. 分段按钮加 `aria-pressed`；range 有可见 label；不新增保存按钮。
4. `i18n.ts` 的 `zh` / `en` 同步加设计 §4.5 的键；键集合保持严格一致。

**验**：`npm run typecheck`；`npm run ui-smoke` 的 `settings` 流程仍通过。

### T4 ui-smoke「appearance」流程

**改**：`scripts/ui-smoke/scenario.tsx`、`scripts/ui-smoke/run.mjs`

1. 新增 case `appearance`：
   - 打开设置 → 看到「通用」和六组控件；
   - 点「特大」→ 根节点计算字号为 17px，某个界面标签字号变大，正文编辑器字号不变；
   - 阅读字体选楷体、字号设 20、行高宽松、版心窄 → 回项目页，断言 `.cm-scroller` 的
     `font-family` 含 Kaiti、`font-size` 为 20px、`line-height` 为 2.3；
   - 重新进设置，选择从 `localStorage` 读回；
   - 点「恢复默认」→ 根字号 14px、阅读 17.5px；
   - 特大字号下 `document.documentElement.scrollWidth <= window.innerWidth`。
2. `main()` 启动时清掉 `motai.appearance.v1`，避免上一条 case 污染；case 结束时保持默认。
3. `run.mjs` cases 增加 `{ id: 'appearance', query: '' }`。

**验**：`npm run ui-smoke` 18 个流程全绿。

> 停：把设置页截图/流程结果给作者看，确认控件外观与操作手感。

---

## 阶段 3：界面字号换算（T5–T6）

### T5 组件内联字号

**改**：`src/client` 下所有 `fontSize:`（约 116 处），阅读用的 `var(--mt-body)` 除外。

1. 机械替换规则：
   - `fontSize: 12.5` → `fontSize: uiFont(12.5)`；
   - `fontSize: '12px'` → `uiFont(12)`；
   - `fontSize: 'var(--mt-body)'` / 阅读相关变量保持不动；
   - 已是字符串百分比/em 的保持不动。
2. `styles.ts` 里的 `button` / `input` / `hint` / `pageTitle` / `dialogTitle` 等同样换算。
3. `theme.ts` 里属于界面文字的字号（`.motai-title` 23px 等）用 `uiFontCss` 生成。
4. 固定高度的按钮在 `xlarge` 下若裁切，把 `height` 改 `minHeight`；不改间距。

**验**：`npm run typecheck`；`npm run ui-smoke` 18 个流程全绿。

### T6 CSS 模板字号与字体作用面

**改**：`src/client` 下所有 CSS 模板里的 `font-size:`（约 96 处）。

1. 用 `uiFontCss(px)` 插值，不用 `em`；阅读面（`.motai-prose`、CodeMirror 正文字号）保持
   `var(--mt-body)`。
2. 所有显式 `font-family: var(--mt-sans)` 的界面面改成
   `var(--mt-ui-font, var(--mt-sans))`；阅读面用 `var(--mt-reading-font, var(--mt-serif))`。
3. 右侧设定文档、发布台、导入/骨架页的字号按界面字号缩放，不跟阅读字号。
4. 跑一遍全量 `npm run ui-smoke`，重点看 `shelf` / `layers` / `publish` / `analysisResult` 在
   `xlarge` 下是否溢出；必要时只调该组件的 `minHeight` / 换行。

**验**：`npm run check` 全绿；`npm run ui-smoke` 18 个流程全绿；在 `xlarge` 下手动看设置页、
书架、项目页三栏没有横向滚动。

> 停：把标准/特大两档的截图给作者看。

---

## 阶段 4：收尾（T7–T8）

### T7 文档

1. `docs/FEATURES.md`：设置页一节加「通用」外观设置。
2. `docs/DETAIL.zh.md` / `docs/DETAIL.md`：数据边界加一句“外观偏好存本机 localStorage，不进书库/备份”。
3. `CHANGELOG.md`：加一条用户可见的新能力。
4. `docs/LIMITATIONS.md`：补“外观只在本机，换机不跟随；不提供自定义字体名”。
5. 客户端体积数字如变化，更新 `docs/DEVELOPMENT.md` / `DETAIL` / `LIMITATIONS`。

### T8 全量验收

1. `npm run check`（typecheck + build + smoke + artifacts）全绿。
2. `npm run ui-smoke` 全部流程全绿（18 个，新增 appearance）。
3. 真机：
   - 四档界面字号下，设置页、书架、项目页、发布台无横向溢出、按钮文字不裁切；
   - 阅读字体四选项在 macOS 上有可见差异，缺字体时回退正常；
   - 刷新页面/重启 DSH 后偏好保留；
   - 切书库后外观不变；
   - 「恢复默认」只重置外观，不动模型/自动保存/骨架。
4. `git status` 检查 `index.js` / `client.js` / `preset.js` 与源码一起提交。

---

## 风险与回退

| 风险 | 处理 |
|---|---|
| 200+ 处字号替换漏掉 | 用 `grep -RIn "font-size:\\|fontSize:"` 对照清单；ui-smoke 在标准/特大两档都跑 |
| `calc()` 在 old Chromium 不支持 | DSH 桌面为现代 Chromium；smoke/UI smoke 用同一引擎 |
| 特大字号下按钮裁切 | 固定 `height` 改 `minHeight`；不改变间距和栏宽 |
| 阅读版心从 px 改 em 后视觉变化 | 默认 34.5em 等于当前 604px；ui-smoke 截图对比 |
| localStorage 被清 | 回默认值，不报错；不影响书稿 |
| 字体不可用 | 字体栈自然回退，不写额外提示 |

## 回退

- 代码回退：按阶段提交回退，外观只影响客户端，不碰数据。
- 用户侧：设置页「恢复默认」；或删 `localStorage['motai.appearance.v1']` 后刷新。
