# 墨台 · 右栏补齐文风层设计

日期：2026-12-09
状态：已实现后被取代 → 见 `2026-12-09-motai-craft-merge-design.md`（文风并入设定层，取消第 7 格）
依赖：`2026-12-09-motai-skeleton-design.md`（书骨架把 `craft/` 变成一等公民）
现状：`src/client/views/rail.tsx` 里 `craft` 被写成"故意没有页签"

> 现象：分层书的右栏只有六格——设定 / 人物 / 情节 / 细纲 / 状态 / 版本。书骨架里明明有「文风」
> （`craft/style.md`，可选级，可加自定义文档），书里却没有任何入口。

## 1. 原因

1. **v2 布局稿的界面表只有六行。** `2026-12-08-motai-v2-layout-design.md` §7 列的是设定 / 人物 / 情节 /
   细纲 / 状态 / 版本，`craft/` 只出现在 §3 的目录树里。实现逐行照抄，于是"层"和"格"从一开始就不是一一对应。
2. **代码把它固化成了"故意"**：`DocTabLayer = Exclude<BookDocLayer['layer'], 'craft'>`，
   `DOC_TAB_LAYERS` 只有四层。`/docs` 已经返回 craft 层，面板却不渲染它——数据在、界面没有。
3. **两处循环论证**：识别设计 §9 写「不做文风层（`craft/style.md` 目前连页签都没有）」——因为没页签所以不做，
   因为不做所以不需要页签。
4. **六格正好卡满 300px。** 现在每格 ≈ 39px（11.5px 两字 + 左右各 8px 内边距），6 格 + 折叠按钮 ≈ 287px；
   7 格要 ≈ 328px，300px 下「版本」被切、右端的折叠按钮整颗滚出视野。260px 时六格就已经要横向滚，
   折叠按钮一样会滚走（滚条隐藏，没有可见提示）。

## 2. 还缺的入口

| 文档 | 现在 |
|---|---|
| `world/`、`cast/`、`plot/`、`state/`、`plot/beats/` | 有页签 |
| `craft/style.md` + 自加 `craft/*` | **整层无入口** |
| `README.md` | 无入口（只在写提示词里注入 1600 字） |
| `chapters/_template.md` | 无入口（书库级那 14 份在设置 → 书骨架里可改） |

`setting/style.md`（老书）同样没有入口，所以这是历史一致的空缺；但骨架把 craft 升格成"有级别、可加文档"的
一层之后，这个空缺从"无所谓"变成了"看得见却摸不着"。另外写提示词也没注入 `craft/style.md`——文风纪律
目前只靠 `motai-craft` 技能里的一句话，模型不一定去读。

## 3. 已确认的决策

| # | 决策 | 结论 |
|---|---|---|
| 1 | 页面结构 | 加第 7 格「文风」，放在「状态」与「版本」之间 |
| 2 | 页签条 | 拆成「滚动区 + 钉住的折叠按钮」，按钮永不滚走；窄宽度收紧间距而不是换图标 |
| 3 | 文风页的识别 | **不给**「识别」：AI 不产文风，不放一个永远灰的按钮 |
| 4 | README | 书名行 `⋯ →「工程导航…」`，弹层渲染 + 可编辑 |
| 5 | `chapters/_template.md` | 不上面板，只在设置 → 书骨架维护 |
| 6 | 写提示词 | 分层注入加 `craft/style.md` 前 1200 字（标签「文风纪律（硬约束）」） |
| 7 | 细纲 | 不并入情节（本期不动，方案 C 记在「不做」） |

## 4. 页签条

**结构**

```
[ 滚动区：7 格页签 ................ ][ 折叠按钮 › ]
```

- 外层 `tabsBar`：`display:flex`、`border-bottom`、`padding: 6px 4px 0 8px`。
- 滚动区 `tabScroll`：`flex: 1 1 auto; min-width: 0; display: flex; gap: 2px; overflow-x: auto;
  scrollbar-width: none`。
- 折叠按钮：`flex: 0 0 auto`，24×22 的无框方块，`›` 居中；**在滚动区之外**，所以永远可见。
- 切页签后对当前格 `scrollIntoView({ inline: 'nearest', block: 'nearest' })`，保证它自己滚进视野。

**宽度**（数字是 1180px 窗口、无头 Chrome 实测的 `getBoundingClientRect`，含每格 1px 边框）

| 档 | 每格 | 七格总宽 | 可用宽度 | 结果 |
|---|---|---|---|---|
| 常规（≥ 300px） | `padding: 6px 4px`、`gap: 2px` ≈ 35px | **243px** | 261px（右栏 300） | 放得下，余 18px |
| 紧凑（< 300px） | 同上、`gap: 0`、折叠按钮 18px、条内边距收窄 | **231px** | 233px（右栏 260） | 放得下，余 2px |

先前按"11.5px 两字 + 内边距"估的数少了每格 1px 边框，实测才定下 `padding: 6px 4px` 这一档——
所以两档的页签内边距相同，紧凑档只收紧间距、条内边距和折叠按钮。

阈值来自 `railWidth`（`project.tsx` 已有这个 state，传给 `MotaiRail`），不需要新的 ResizeObserver。
两档都**保留两字标签**：折叠条那边已经证明过单字（资/纲/细）没人认得出，页签条同样不换成图标。

**老书不受影响**：v1 仍是六格（资料 / 大纲 / 细纲 / 进度 / 角色 / 版本），紧凑档同样生效。

## 5. 文风页

- `RAIL_TABS_V2` 加 `{ id: 'craft', icon: '风' }`；`rail_craft` = 文风 / Craft。
- `RailTab` 加 `'craft'`；`DocTabLayer` 改为 `BookDocLayer['layer']`（不再排除 craft）；
  `DOC_TAB_LAYERS.craft = 'craft'`，复用同一个 `DocsTab`：列表 → 文档页（先读后编辑）、`＋ 新建`、
  行尾 `⋯` 删除、`restoreBookDoc` 恢复（`craft.style` 是槽位，可选级删除后留一行灰的）。
- **没有识别**：`useAnalysisRun(bookId, layer: AnalysisLayer | null)`，craft 传 `null`——不请求状态、
  不渲染覆盖率、「识别」按钮与识别对话框（`refresh` 在 `layer === null` 时直接返回）。
- 文档页底部一句提示：文风纪律会在 `motai-craft` 自检时被读，也会随写提示词带上一段。
- 当层没有文档时给一句空状态，而不是一片空白。

## 6. README 入口

- 书名行 `⋯` 菜单加一项「工程导航…」，只在 `layout === 2` 时出现。
- 弹层：标题 + `DocReader` 渲染 + 「编辑」切 `DocEditor` + 保存 + `Esc` 关闭（复用 `useFocusTrap`）。
- 服务端新增一对最小接口，因为 `assertDocPath` 要求 ≥ 2 段、不允许根目录文件：
  - `GET /book/readme?bookId=` → `{ content, words }`；`POST /book/readme` → 同上。
  - `service.readReadme(bookId)` / `writeReadme(bookId, content)`：256 KiB 上限，**不动 `updatedAt`**
    （改导航页不该让这本书在书架上跳到最前），写入照旧落盘、下一轮快照会提交。
  - v1 书没有 README：读返回 `not_found`，菜单项本来就不显示。
- `chapters/_template.md` 不做入口：它是"新章长什么样"，属于书库级骨架；给书内开一个编辑口，
  只会让两份模板各改各的。

## 7. 写提示词

v2 分支的 `buildWritePrompt` 增加一段 `craft/style.md`（走 `readContext('style')` → `craft.style`）：

```
文风纪律（硬约束，写前对一遍）：
<前 1200 字>
```

内容为空时不加这一行。理由是它只有 405 字、却直接约束句子层面，比让模型自己想起去读文件更可靠。

## 8. 与现有功能的交界

1. 书骨架（设置 → 书骨架）里 craft 的那些文档，现在在这本书里也能看到；两处编辑的是**不同文件**
   （骨架 vs 书），页面上分别标注，不互相影响。
2. 识别：craft 不在识别范围内（`AnalysisLayer` 不变），页签上不出现识别入口。
3. 折叠条：`railTabsFor(2)` 多一格，垂直排列可滚，不需要改宽度。
4. 老书：六格不变；`setting/style.md` 仍没有页签（与本文档"老书不动"一致，不顺手改）。

## 9. 测试

- `scripts/smoke.mjs`：`/book/readme` 读写往返（写 → 读回 → `words` 变化 → v1 书 404）；路由表加两条。
- `scripts/ui-smoke/`：
  - `layers`：七格页签都在（含「文风」）→ 点「文风」→ 看到「文风纪律」→ 进文档页 → 编辑态；
  - `project`：书名行 `⋯` → 「工程导航…」→ 弹层渲染出 README 的标题 → 关闭；
  - `resize`：`railWidth=260` 时页签条 `scrollWidth <= clientWidth + 1`（紧凑档放得下），
    且折叠按钮仍在视口内。
- 文档：README / DETAIL / CHANGELOG 各补一条；顺带修 `skills/motai-craft/SKILL.md` 里
  「交稿前四问」下面列了五条（措辞 bug）。

## 10. 不做

- 把「细纲」并进「情节」让页签与六层一一对应（方案 C）：要动全局细纲总览与按章联动，回归面最大。
- 书内编辑 `chapters/_template.md`。
- 把书库骨架推送到已建的书。
- 识别支持 craft（文风是作者的取舍，不是从正文里抽出来的事实）。
