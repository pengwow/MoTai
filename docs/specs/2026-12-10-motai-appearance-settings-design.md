# 墨台 · 设置页「通用」外观设置设计

日期：2026-12-10
状态：设计待作者确认
范围：只做设置页的外观偏好，不改书库协议、宿主路由或备份包。

## 1. 背景与目标

设置页现在只有功能型设置（模型、自动保存、资料预算、导出格式、快照），没有关于“看起来怎么样”的入口。
作者希望增加「通用」设置，可调：

- 界面字体
- 界面文字大小
- 阅读字体
- 阅读内容大小
- 以及配套的阅读行高、版心宽度

目标是在不改变现有默认观感的前提下，让作者按自己的屏幕、字体环境和阅读习惯调整面板；换书库、换机器
时不把“这台机器上有没有楷体”这种信息带过去。

## 2. 已确认的决策

| 决策 | 选择 |
|---|---|
| 偏好存哪 | 跟机器走：`localStorage`，不进 `<书库>/.motai/state.json`，不进备份包 |
| 阅读字体/字号作用范围 | 正文编辑器 + 预览共用；右侧设定文档保持现有界面密度 |
| 界面文字大小 | 只改字号，不改按钮、栏宽、间距 |
| 字体来源 | 只用内置跨平台字体栈，不提供自定义字体名 |
| 生效方式 | 改动立即生效并自动保存，不需要点「保存设置」 |
| 默认值 | 与当前观感一致，升级后字号不跳 |
| 实现路线 | 界面字号统一用根字号倍率（CSS `calc`）；新增本地外观模块 + CSS 变量 |

## 3. 设置项

### 3.1 界面字体

| 值 | 字体栈 | 说明 |
|---|---|---|
| `system`（默认） | `system-ui, -apple-system, "Hiragino Sans GB", "Heiti SC", "Noto Sans CJK SC", sans-serif` | 当前界面字体 |
| `hei` | `"PingFang SC", "Heiti SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif` | 苹方 / 微软雅黑 / 思源黑体 |
| `song` | `"Songti SC", "SimSun", "Noto Serif CJK SC", serif` | 宋体，偏纸张感 |

界面字体作用于按钮、标签、列表、表单、弹窗等面板 UI 文本。书架页的大标题 `.motai-title` 仍保留品牌宋体，
不跟界面字体改变——它是墨台的版面标识，不是普通界面文字。

### 3.2 界面文字大小

根字号四档，所有界面文本按根字号相对缩放：

| 档位 | 根字号 | 相对现值的观感 |
|---|---|---|
| `small` | 13px | 比现在小约 7% |
| `standard`（默认） | 14px | 与现在一致 |
| `large` | 15.5px | 比现在大约 11% |
| `xlarge` | 17px | 比现在大约 21% |

只改文字：按钮高度、栏宽、内外边距、图标尺寸都不跟随。极少数固定高度按钮在 `xlarge` 下若发生裁切，
把该控件的 `height` 改成 `minHeight`，允许按钮自己长高；这是实现细节，不新增设置项。

实现上用 `calc(var(--mt-ui-size, 14px) * 倍率)`，不用 `em`：现有组件层层嵌套且父元素常有自己的字号，
`em` 会逐层相乘，同一个 12px 在按钮里和在按钮里的 `span` 里会得到两个大小。倍率法的基准始终是根字号。

### 3.3 阅读字体

正文编辑器与预览共用：

| 值 | 字体栈 |
|---|---|
| `song`（默认） | `"Songti SC", "STSong", "Noto Serif CJK SC", "Source Han Serif SC", Georgia, serif` |
| `hei` | `system-ui, -apple-system, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif` |
| `kai` | `"Kaiti SC", "STKaiti", "KaiTi", "Noto Serif CJK SC", serif` |
| `fang` | `"FangSong", "STFangsong", "FangSong_GB2312", "Noto Serif CJK SC", serif` |

本机缺字体时按栈自然退化；不报错、不提示“字体不存在”。

### 3.4 阅读字号

- 范围 15–24px，步进 0.5px，默认 17.5px（当前 `--mt-body`）。
- 编辑器和预览同步变化；正文标题按相对字号一起缩放（见 §4.3）。
- 控件是滑杆 + 当前值，例如 `17.5 px`。

### 3.5 阅读行高

| 值 | 行高 | 说明 |
|---|---|---|
| `tight` | 1.8 | 紧凑 |
| `normal`（默认） | 2.05 | 当前值 |
| `loose` | 2.3 | 宽松 |

### 3.6 版心宽度

用相对阅读字号的 `em`，保证“每行大约多少字”稳定：

| 值 | 最大宽度 | 约等于当前字号下的物理宽度 |
|---|---|---|
| `narrow` | 31em | 542px |
| `normal`（默认） | 34.5em | 604px |
| `wide` | 40em | 700px |

编辑器和预览共用同一个版心；窗口更窄时仍然由 `max-width` 自然收缩。

## 4. 技术设计

### 4.1 本地外观模块

新建 `src/client/appearance.ts`，只做三件事：

```ts
export interface Appearance {
  uiFont: 'system' | 'hei' | 'song'
  uiSize: 'small' | 'standard' | 'large' | 'xlarge'
  readingFont: 'song' | 'hei' | 'kai' | 'fang'
  /** 15–24，0.5 步进。 */
  readingSize: number
  readingLineHeight: 'tight' | 'normal' | 'loose'
  readingMeasure: 'narrow' | 'normal' | 'wide'
}

export const DEFAULT_APPEARANCE: Appearance
export function normalizeAppearance(raw: unknown): Appearance
export function readAppearance(): Appearance
export function saveAppearance(patch: Partial<Appearance>): Appearance
export function appearanceVars(value: Appearance): Record<string, string>
```

- 存储键 `motai.appearance.v1`，值就是一个扁平对象；读取时逐字段校验，未知字段忽略。
- 没有 `localStorage`、JSON 损坏、字段越界 → 回默认或夹回最近档位，不抛错、不弹窗。
- `appearanceVars` 返回要写到 `.motai-root` 的 CSS 自定义属性；不依赖 React，便于 smoke 直接测。
- 默认值不读取现有 `--mt-*` 常量，避免“改主题把用户偏好一起改了”。

### 4.2 面板接线

`MotaiPanel` 持有 `appearance` 状态：

```ts
const [appearance, setAppearance] = React.useState(() => readAppearance())
const updateAppearance = (patch: Partial<Appearance>): void => {
  setAppearance(saveAppearance(patch))
}
```

根节点：

```tsx
<div className={MT_ROOT_CLASS} style={{ ...page, ...appearanceVars(appearance) }} />
```

设置页把当前值和 `updateAppearance` 传给新的 `AppearanceSection`。外观改动不走宿主 API，
因此不参与设置页现有的“未保存修改”判断，也不影响书库切换逻辑。

### 4.3 CSS 变量与字号映射

`theme.ts` 的 `SHARED` 保留默认值作为兜底，根节点用内联变量覆盖：

| 变量 | 来源 |
|---|---|
| `--mt-ui-font` | 界面字体栈 |
| `--mt-ui-size` | 根字号 13 / 14 / 15.5 / 17px |
| `--mt-reading-font` | 阅读字体栈 |
| `--mt-body` | `readingSize` |
| `--mt-lh` | 1.8 / 2.05 / 2.3 |
| `--mt-measure` | 31em / 34.5em / 40em |

`.motai-root` 设 `font-size: var(--mt-ui-size, 14px)`、`font-family: var(--mt-ui-font, var(--mt-sans))`。

界面字号换算：把 `src/client` 里写死的 `fontSize` 数字按 `字号 / 14` 换成
`calc(var(--mt-ui-size, 14px) * 倍率)`，例如 10.5→0.75、11.5→0.821、12→0.857、12.5→0.893、
13→0.929、13.5→0.964、14→1、15→1.071、18→1.286、23→1.643。`styles.ts` 提供
`uiFont(px: number): string` 生成这个表达式，组件只写 `uiFont(12.5)`。`theme.ts` 里属于界面文字的字号
同样换算；属于正文的标题改成相对正文：

- `.motai-prose h1`：`1.43em`（原来是 25px / 17.5px）
- `.motai-prose h2`：`1.2em`（原来 21px）
- `.motai-prose h3`：`1.03em`（原来 18px）

`SHARED` 里的默认值同步为 `--mt-measure: 34.5em`，并新增 `--mt-reading-font`（当前宋体栈）。这些是
兜底值，根节点的内联变量总会覆盖它们。

阅读字体只替换 `.motai-prose`、编辑器的 `.cm-scroller` 等阅读面，不再复用界面标题的 `--mt-serif`；
`--mt-serif` 继续只管界面里的品牌标题。所有显式写 `font-family: var(--mt-sans)` 的界面面（表单、列表、发布台、
设定文档等）改成 `var(--mt-ui-font, var(--mt-sans))`；编辑稿、精修对照条等阅读面如需跟随阅读字体，改用
`var(--mt-reading-font, var(--mt-serif))`。右侧设定文档的 12–15px 字号属于界面密度，按 §3.2 的界面字号缩放，
不跟阅读字号变。

### 4.4 设置页「通用」一节

位置：设置页最上面，模型设置之前。沿用现有 `section` 卡片和 `motai-set-field` 栅格：

```
通用
  界面字体   [系统默认] [黑体] [宋体]        字号预览：墨台 MoTai 12
  界面文字   [小] [标准] [大] [特大]         当前 14px
  阅读字体   [宋体] [黑体] [楷体] [仿宋]     每项用自己的字体渲染
  阅读字号   ─────●─────  17.5 px
  阅读行高   [紧凑] [标准] [宽松]
  版心宽度   [窄] [标准] [宽]
  示例段落（用当前阅读字体/字号/行高/版心实时渲染）
  [恢复默认]
```

- 分段按钮用 `aria-pressed` 标记选中项；滑杆有可见标签和当前值。
- 「恢复默认」只重置外观，不动书库设置、模型、骨架。
- 示例段落是一段固定中文，立即反映阅读设置；界面设置的变化则通过本节的标签和按钮本身体现。
- 不新增「保存」按钮：与现有设置页底部的「保存设置」分开，避免用户以为外观也需要保存。

### 4.5 文案

`i18n.ts` 的 `zh` / `en` 同步增加，键名沿用 `settingsGeneral*` / `appearance*`：

- `settingsGeneral`、`settingsGeneralHint`
- `appearanceUiFont`、`appearanceUiFontSystem`、`appearanceUiFontHei`、`appearanceUiFontSong`
- `appearanceUiSize`、`appearanceUiSizeSmall`、`appearanceUiSizeStandard`、`appearanceUiSizeLarge`、`appearanceUiSizeXLarge`
- `appearanceReadingFont`、`appearanceReadingFontSong`、`appearanceReadingFontHei`、`appearanceReadingFontKai`、`appearanceReadingFontFang`
- `appearanceReadingSize`
- `appearanceReadingLineHeight`、`appearanceLineTight`、`appearanceLineNormal`、`appearanceLineLoose`
- `appearanceReadingMeasure`、`appearanceMeasureNarrow`、`appearanceMeasureNormal`、`appearanceMeasureWide`
- `appearancePreview`、`appearancePreviewText`
- `appearanceReset`、`appearanceResetHint`

## 5. 错误与边界

| 情形 | 行为 |
|---|---|
| localStorage 不可用 | 本次会话用默认值，界面仍可调；刷新后回默认 |
| 存储值损坏 / 未知枚举 | 逐字段回默认；不覆盖用户文件，不报错 |
| 阅读字号越界 | 夹到 15–24，并取 0.5 的整数倍 |
| 阅读字体不存在 | 按字体栈退化，不提示 |
| 特大界面字号 | 允许按钮长高；页面不得横向溢出 |
| 切书库 / 换书 | 外观不变（本机偏好） |
| 导入整库备份 | 不导入外观；恢复默认只影响本机 |

## 6. 测试

- `scripts/smoke.mjs`：直接测 `appearance.ts` 的默认值、字段夹取、损坏值回退；不涉及宿主。
- `scripts/ui-smoke/scenario.tsx` 新增 `appearance` 流程：
  1. 打开设置，看到「通用」和六组控件。
  2. 点「特大」，根字号/标签计算字号变化；界面字号不改变正文编辑器字号。
  3. 阅读字体选楷体、字号拖到 20、行高宽松、版心窄，回到项目页，断言编辑器字体栈和字号。
  4. 重新进入设置，确认选择从 `localStorage` 读回。
  5. 点「恢复默认」，根字号回 14px、阅读字号回 17.5px。
  6. 在特大字号下断言页面没有横向溢出。
- `scripts/ui-smoke/run.mjs` 增加该流程；现有 17 个流程必须全绿。
- `npm run check`（typecheck + build + smoke + artifacts）。

## 7. 不做

- 自定义字体名 / 上传字体文件。
- 按书覆盖外观、多套主题配色。
- 界面按钮、栏宽、间距的整体缩放。
- 字体平滑、字重、字间距等更细的排版参数。
- 把外观偏好同步到其他机器或写进书库备份。
- 右侧设定文档跟随阅读字号。
- 改动 DSH 宿主控制台本身的字体。

## 8. 影响文件

- 新增：`src/client/appearance.ts`、`src/client/views/appearance.tsx`
- 修改：`src/client/panel.tsx`、`src/client/views/settings.tsx`、`src/client/theme.ts`、`src/client/styles.ts`、
  `src/client/i18n.ts`，以及所有写死界面字号的客户端组件（书架、项目页、弹窗、导入、骨架、发布台等）。
- 测试：`scripts/smoke.mjs`、`scripts/ui-smoke/scenario.tsx`、`scripts/ui-smoke/run.mjs`。
- 不动：`src/core/*`、`src/host/*`、`scripts/design-shots/api-stub.ts` 的接口部分、书库与备份协议。
