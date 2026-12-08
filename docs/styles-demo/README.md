# 墨台 · 浅色 / 深色

一套设计语言，两套色板。**已落地到 `src/client`**——下面的图不是画稿，是真实组件渲染出来的。

- 对比总览：[`overview.png`](./overview.png)
- 单图（1440×900 @2x）：
  [浅色书架](./png/light-shelf.png) · [浅色编辑](./png/light-project.png) · [浅色预览](./png/light-preview.png)
  · [深色书架](./png/dark-shelf.png) · [深色编辑](./png/dark-project.png) · [深色预览](./png/dark-preview.png)

## 两套色板，同一套排版

浅色与深色共用同一份组件 CSS，差异只有 `theme.ts` 里的两组颜色：

| | 浅色 | 深色 |
|---|---|---|
| 页面底 | `#fcfaf5` 米白纸 | `#14110e` 暖墨 |
| 正文区 | `#fffdf9` | `#1a1612` |
| 正文色 | `#2a241c` | `#dfd5c4` |
| 强调色 | `#a8452f` 朱砂 | `#c75b41` 提亮朱砂 |
| 分隔线 | `#eae3d4` 暖灰 | 暖白 8.5% 透明 |
| 选中 | 朱砂 16% | 朱砂 22% |

**不动的**：宋体正文 17.5px / 行高 2.05 / 首行缩进 2em / 正文宽 604px / 章节树 234px /
圆角 12px / 卡片只有描边没有投影 / 标题双细线 / 书架卡片式封面。

这套排版是产品的骨相：正文用宋体 + 缩进 + 2.05 行高，读起来是**书稿**；换成黑体 + 1.9 行高，
同样的界面立刻变成**编辑器**，和 DSH 自己的控制台抢视觉。所以深色不是「反色」——底色走暖墨、
强调色提亮一档、分隔线改用半透明（纯色线在深底上会发灰），字重和度量一律不动。

两个细节：**强调色用朱砂不用蓝**（墨台的名字里有「墨」，朱砂是印泥色，和米白纸放一起是「稿纸 + 印章」，
只出现在主按钮、当前章节竖条、选中文字三处）；**浅色不用纯白**（`#fcfaf5` 低 3% 亮度，长时间写作不刺眼，
也让「正文区比书架更亮」这层纸张关系成立）。

## 代码落在哪

| 文件 | 改动 |
|---|---|
| `src/client/theme.ts` | 新增。`--mt-*` token 层：共享排版 + 两套色板 + `.motai-bar/.motai-title/.motai-prose` 等少数布局类 |
| `src/client/styles.ts` | 原语只认 `--mt-*`；新增 `dashedButton`；`pageTitle` 改宋体 |
| `src/client/panel.tsx` | 根节点挂 `motai-root` 并注入主题样式；顶栏改成品牌块 + 细线 |
| `src/client/views/shelf.tsx` | 封面出血到卡片顶、卡片 12px 圆角无投影、虚线「新建书」补第四格 |
| `src/client/views/project.tsx` | 章节树 234px、当前章左侧朱砂竖条、正文区独立底色、composer 按提案重做 |
| `src/client/editor.tsx` | 字号/行距/量宽改引用 token，去掉行号（书稿不该有行号） |
| 其余 4 个视图 | 只做 token 换名，没有结构改动 |

深色跟着宿主走：DSH 用 `body[data-ds-dark-theme]` 切暗色，`theme.ts` 同时写了 `:root[...]` 与
`body[...]` 两个前缀，所以**不需要新设置项**，主题跟着「设置」里的明暗切换。

## 复现

```bash
node scripts/design-shots/build.mjs   # 6 张 png（需先 npm i --no-save react react-dom）
python3 docs/styles-demo/sheet.py     # overview.png 拼版，需要 Pillow
```

`scripts/design-shots/` 是一个渲染夹具：把真实的 `MotaiPanel` 挂进浏览器，只把 HTTP 传输换成
`api-stub.ts` 的假数据，然后用 headless Chrome 截图。`build.mjs` 里三种视图（shelf / project /
preview）× 明暗两态，就是上表那六张图。设计改动跑一遍这个，比肉眼过页面快。

`docs/styles-demo/build.mjs` 是上一轮的纯 HTML 画稿（`node docs/styles-demo/build.mjs` 会重新生成
`html/`），留着方便在**没装插件**的环境里看方案；它和 `src/` 已经不同源，别拿它当实现验收。

## 已知取舍

- 书架没有画稿里的「最近改动 / 本周字数」两块：那需要新的宿主端点（按章取最近改动、按天统计），
  属于功能不是样式，这一轮没做。
- composer 没有「投递给墨台 ↑」按钮：现有四个动作（续写/审稿/拟细纲/改写选区）各自就是一个提交，
  补一个笼统的投递按钮得先定义「投递到哪」，同样留到功能轮。
- 行号移除后，定位靠章节树；如果以后有人需要，`editor.tsx` 里加回 `lineNumbers()` 即可。
