# 墨台 · 设置页铺满面板实施计划

依据：[2026-12-10-motai-settings-layout-design.md](../specs/2026-12-10-motai-settings-layout-design.md)

## 1. 布局（`src/client/views/settings.tsx`）

- 根节点 `maxWidth: 1280`、`margin: '0 auto'`。
- 卡片包进 `.motai-settings-shell` > `.motai-settings-grid`，每张卡加
  `motai-settings-card motai-settings-{general,model,skeleton,library,version}`。
- `SETTINGS_CSS` 加单列栅格、容器查询两栏区域（`1000px`）与中等宽度的字段拉伸（`641–999px`）。
- 书库卡用普通包裹层，`LibrarySection` 自身卡片样式不变。

**验**：`npm run typecheck`；手点设置页在 1440 / 1050 / 900 三档宽度。

## 2. 滑杆与溢出（`src/client/views/appearance.tsx`）

- `.motai-appearance-range input` 宽度改 `min(210px, 100%)`。

**验**：两栏窄卡下示例与滑杆不溢出。

## 3. 回归与验收

- `scripts/ui-smoke/run.mjs`：cases 支持逐条 `width/height`，新增 `settingsNarrow`（900×1000）。
- `scripts/ui-smoke/scenario.tsx`：`settings` 加两栏断言；新增 `settingsNarrow` 单栏断言。
- `npm run check`、`npm run ui-smoke`。
- 重出 1440 两栏、1050 单栏拉宽、900 单栏、1440 特大四张检查图。
- `CHANGELOG.md` 加一条「设置页铺满面板」。
