# 开发与代码结构

> 返回 [README](../README.md) · 设计与实现记录见本地 `docs/specs/`（不随仓库发布） · 真机验收见 [ACCEPTANCE.md](ACCEPTANCE.md)

## 代码结构

```
package.json           # exports + dsh.bundle.patch + dsh.client + files
cordis.patch.yml       # insert: motai
index.js               # 宿主半（构建产物，ESM）
client.js              # 客户端半（构建产物，经典脚本 + lazy CJS factory）
src/core/types.ts      # 两端共享的线上类型
src/core/words.ts      # 字数（CJK 按字、拉丁按词）
src/core/errors.ts     # MotaiError + 稳定错误码
src/core/layout.ts     # 书目录布局、卷目录名、路径校验
src/core/chapter-file.ts # 章节文件名与编号（浏览器端也用它解析 `[ch-0007]` 锚点）
src/core/repo.ts       # BookRepo 接口（core 里唯一的 I/O 端口）
src/core/service.ts    # MotaiService：书 / 结构 / 正文，全部业务规则
src/core/skeleton.ts   # 书骨架：契约/可选/自定义三级、路径校验、只取结构、排序（纯函数）
src/core/publish.ts    # 发布：时区槽位、计划分配、状态机、Markdown→纯文本、内容哈希（纯函数）
src/host/index.ts      # 宿主适配：/api/motai/* 路由、能力探测、错误映射
src/host/repo.ts       # BookRepo 的 node:fs 实现
src/host/state.ts      # StatePort 的 .motai/state.json 实现
src/host/paths.ts      # 书库根解析（MOTAI_LIBRARY 或 ~/Documents/MoTai），两半共用
src/host/git.ts        # 按轮版本：书目录内 git init / 提交 / 历史 / 恢复
src/host/version.ts    # 插件版本：读 index.js 旁边的 package.json（发版由 workflow 递增那一个数）
src/core/lore.ts       # 资料文件格式：frontmatter 解析/序列化、摘要
src/preset/index.ts    # 预设半：写作协议提示段 + 注册 motai_* 工具
src/preset/tools.ts    # 4 个 motai_* 工具的定义与执行
skills/motai-craft/    # 技能：写作手艺清单
skills/motai-workflow/ # 技能：一章的固定流水线
preset.js              # 预设半（构建产物，ESM，由 preset 的插件行加载）
src/client/api.ts      # 端点封装 + 错误对象
src/client/ctx.ts      # client ctx 的窄接口与 useTranslate
src/client/editor.tsx  # CodeMirror 6 编辑器（受控、IME 安全）
src/client/views/shelf.tsx    # 书架
src/client/views/project.tsx  # 卷章树 + 编辑/预览 + composer + 右栏
src/client/views/publish-desk.tsx # 发布台弹层：队列 / 计划 / 台账 / 设置
src/client/publish-css.ts     # 发布台的 `.pub-*` 样式（走 --mt-* 变量）
src/client/views/rail.tsx     # 右栏：分层页（设定 / 人物 / 情节 / 状态）与老页（资料 / 大纲 / 进度 / 角色 / 版本）
src/client/views/doc-view.tsx # 文档页：阅读视图 + 淡化标记的编辑器（样式也在这里）
src/client/views/skeleton.tsx # 设置 → 书骨架：列表、文档页、从书提取、恢复内置
src/client/doc-render.ts      # 文档渲染：宽表格压条目、自动区拆块（纯函数，smoke 里有断言）
src/client/panel.tsx   # 面板外壳（顶栏、错误条、两视图切换）
src/client/index.tsx   # 注册 sidebar.panellist + main
src/client/icon.tsx    # 侧栏图标（行样式由宿主负责）
src/client/i18n.ts     # zh/en 词典（locale/*.json 只放 meta）
locale/{en,zh}.json    # meta.title / meta.description / meta.detail
docs/                  # 功能 / 安装 / 数据 / HTTP / 开发 / 状态 / 路线图 / 限制
docs/DETAIL{,.zh}.md   # 插件详情页
icon.svg               # 36×36 插件图标
scripts/build.mjs      # esbuild：宿主 ESM + 客户端 ModuleLoader factory（客户端已 minify）
scripts/check-artifacts.mjs # 护栏：用当前 src/ 重建一遍，和仓库里的产物逐字节比对
scripts/smoke.mjs      # 免安装自检：路由、服务端到端、客户端注册、i18n、locale
scripts/bench-library.mjs # 规模自测：往临时书库直接写 N 本 × M 章，量 state/tree/保存
scripts/ui-smoke/      # 界面回归：真组件 + 假传输，在无头 Chrome 里点完整流程
scripts/design-shots/  # 真机截图（同一套假传输；文档要用的图进 docs/assets/，demo/临时图进 docs/assets_demo/，后者不入库）
```

## 开发

```sh
npm install        # 构建期依赖（esbuild / typescript / @types/*）+ CodeMirror / markdown-it
npm run check      # typecheck + build + smoke + check:artifacts（推荐提交前跑一遍）
npm run build      # 只重建 index.js / preset.js / client.js
npm run smoke      # 只跑自检（会临时用 .tmp/ 与系统临时目录，跑完清理）
npm run ui-smoke   # 界面回归：46 个流程，需要本机有 Chrome
npm run pack       # 打分发 zip 到 dist/（两次确认；只清理打包副本，仓库不动）
node scripts/pack.mjs --dry-run   # 只看会删什么、包多大，不动手
node scripts/bench-library.mjs 10 100   # 规模：1000 章时书架与保存的耗时

# 改过工具定义后额外跑一次：用装着的 DSH 自己的 schema 校验器验证 parameters/output
ELECTRON_RUN_AS_NODE=1 "$DSH_NODE_EXECUTABLE" scripts/schema-check.mjs
```

工具定义是**手写的 raw JSON Schema**（因为 bundle 解析不到 `@deepseek-ai/dsh-tools`，用不了 `defineTool` 的编译）。
写错 schema 的代价是模型侧 400，所以 `scripts/schema-check.mjs` 用宿主的 `assertSupportedJsonSchema`
与 `validateJsonSchemaValue` 在本地先验一遍——它依赖已安装的 DSH，因此不在 `npm run check` 里。

`index.js` / `preset.js` / `client.js` 是**签进仓库的构建产物**：git 安装只拷贝仓库、不跑任何构建脚本，
所以源码动了而产物没跟着提交，别人装到的就是上一版。`npm run check:artifacts` 把当前 `src/` 在临时目录里
重建一遍（不动工作区），和仓库里的三个产物逐字节比对，不一致就失败并提示先 `npm run build`——忘了重建的提交
在这一步就被拦下，不会等到用户装完才发现。

构建约定（设计稿 §11.1）：客户端产物是 `window.__ModuleLoader__.load({ id, factory })` 的**经典脚本**，
factory 返回 Cordis 导出；`react` 与 `react/jsx-runtime` 必须保持 external，由页面模块表提供；第三方依赖
（CodeMirror、markdown-it）内联进产物。宿主半打包为无运行时依赖的 ESM。

`client.js` 打包后约 **962 KB（985,291 字节），gzip 312 KB**——CodeMirror 6 + markdown-it 全量内联，
构建时已 minify（未 minify 是 1.4 MB）。再往上加重的依赖前先看这个数：如果要拆，做成第二个客户端入口，
不要按需 `require`（客户端的模块表只有 react 那几个）。

`npm run ui-smoke` 不在 `npm run check` 里：它要本机 Chrome，而 `check` 必须在没有浏览器的机器上也能过。
发布前两个都跑。真机（真模型）那一段见 [ACCEPTANCE.md](ACCEPTANCE.md)。

## 分发包

`npm run pack` 打 `dist/dsh-motai-<version>.zip`。源是 **`git archive HEAD`**：只打包已提交的内容，
工作区里没提交的实验文件不会混进来。然后在**打包副本**里做三件事：

1. 删掉 `docs/` 下不在 `docs/assets/` 的图片（旧截图、草稿图）；
2. 删掉 `docs/` 下所有子目录（`specs/` `plans/` `styles-demo/` `superpowers/`）；
3. 删掉 `docs/assets/` 里包内文档已经不再引用的图。

两次确认：第一次看删除清单（哪些图、哪些目录、各多大），第二次看清理后的真实文件数与体积。
`node scripts/pack.mjs --dry-run` 只打印计划。仓库完全不受影响——设计稿、计划、历史截图在 git 里都还在，
被删的只是压缩包里的副本；唯一"真实"的改动是 `dist/` 下多一个 zip（已在 `.gitignore` 里）。

文档引用的图统一放 `docs/assets/`，重新生成文档截图也写这里（`scripts/design-shots/build.mjs` 里
不带 `demo: true`、不带 `width` 的变体）。

demo、方案对比、临时检查图一律写 `docs/assets_demo/`（`.gitignore` 忽略，不会入库）：这些图只为让
人看一眼，体积大，进 git 只会白白占历史。`build.mjs` 里带 `demo: true` 或写了 `width` 的变体自动落到
那里；`ONLY=<id,...>` 可以只重渲染几份。`docs/assets/` 只留包内 Markdown 真正引用的图，没人引用的
就用 `git rm` 从仓库里拿掉、文件挪进 `docs/assets_demo/` 留档。
