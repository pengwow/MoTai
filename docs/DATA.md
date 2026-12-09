# 数据与目录

> 返回 [README](../README.md) · 安装见 [INSTALL.md](INSTALL.md)

- 书库根目录默认 `~/Documents/MoTai`；优先级是 `MOTAI_LIBRARY` > `~/.motai/config.json`（`MOTAI_CONFIG_FILE` 可改路径）> 默认。设置 →「书库」可直接改，立即生效；`MOTAI_LIBRARY` 存在时锁定。
- 一本书的目录结构：

```
<library>/b_xxxxxxxx/
├── book.json          # id / title / author / summary / schemaVersion
├── README.md          # 工程导航：五层各放什么、先读哪些、每章要更新哪些（面板里从书名行 ⋯ 打开）
├── world/             # ① 真相与规范：rules.md、style.md（文风纪律）、timeline.md、clues.md、arcs/（A/B 面）
├── cast/              # ② 人物：index.md（S/A/B/C 索引）+ 一人一卡（frontmatter 写 tier）
├── plot/              # ③ 骨架：outline.md（总纲）、state-machine.md、beats/（每章细纲）
├── state/             # ④ 活文件：facts、cast-state、foreshadowing、hooks、tropes
├── research/          # ⑤ 作者自建的层（可有 0–N 个）：_layer.json + index.md + note-01.md …
├── chapters/          # ⑥ 正文：_template.md + vol-01/ch-0001-第一章.md
└── .motai/            # 派生数据：stats.json / state.json / covers / analysis / docgen（可随时删）
```

一个顶层目录就是一层，当且仅当它含 `.md` 或 `_layer.json`。自定义层的元数据只有一个文件：

```json
{ "title": "研究", "hint": "现实考据与原型，写作时按需查" }
```

`title` ≤ 24 字、`hint` ≤ 120 字；坏 JSON 或没有这个文件时，层名退回目录名。它不是清单——每个目录自己声明
自己，删目录层就没了；`_layer.json` 也不是文档，不进文档列表、不参与识别。`chapters/`、`plot/beats/`、
`setting/`、`.motai/` 与 `.` 开头的目录永远不是层。

`.motai/analysis/` 是分层识别的中间产物，删掉等于「从没识别过」，书稿不受影响：

```
.motai/analysis/
├── manifest.json                  # 每章底稿的 hash 与档位；各层已覆盖到哪些章
├── extract/<卷>/<章>.md           # 一章一张底稿：出场 / 事件 / 新设定 / 伏笔 / 人物变化 / 可引原句
└── runs/<run>/                    # 一次识别一个目录
    ├── run.json                   # 层、范围、档位、冻结的章节与 hash
    ├── pending.txt                # 本次要新抽的章
    ├── chapters/                  # 冻结的章节快照（期间改正文不影响这一批）
    ├── files/                     # 暂存文档，路径与书内一致
    └── report.md                  # 本次结论 / 待确认 / 没做
```

`.motai/docgen/` 是 AI 生成文档的草稿区，一个请求一对文件，可随时删：

```
.motai/docgen/
├── <requestId>.md     # 草稿正文（剥掉整篇代码围栏）；应用后删除
└── <requestId>.json   # 路径、动作、基线 sha1、基线与草稿字数、创建时间
```

只有 `.json` 与 `.md` 都在、且草稿非空时才算「可应用」；应用前按 `base`（生成开始时的正文 sha1）比对，
原文改过就要求 `force`。元数据 24 小时过期，新建任务与「最新草稿」查询时会顺手清掉过期项和同文档旧草稿。

- 新建书按上面这套骨架落盘（`schemaVersion: 2`，14 份模板 + 第一章）；`_` 开头的文件不当章节扫。
- 书库的 `<书库>/.motai/skeleton/` 是「书骨架」：目录镜像一本书的层，**没有清单文件**——文件在就写进新书，
  删掉某个可选文档就等于停用它。整个目录删掉就等于「从没改过」，新书回到内置的 14 份。自定义层也在这里
  声明：骨架里 `<层>/_layer.json` + 文档，新书原样带过去；骨架最多 4 个自定义层。
- 老书（v1 布局，即 `schemaVersion` 不是 2 的）保留旧布局：`setting/` 下的 outline / progress / character-states / style
  + `lore/` + `beats/`。插件两套并存，细纲路径跟着书的布局走，不做隐式迁移。

- 正文就是章节 `.md` 文件，可以直接用编辑器/`git` 查看与改动；插件不持有任何隐藏数据库。
- 上限：单章正文 2 MiB、单请求 4 MiB，超出返回 `413`。
