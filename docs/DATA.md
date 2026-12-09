# 数据与目录

> 返回 [README](../README.md) · 安装见 [INSTALL.md](INSTALL.md)

- 书库根目录默认 `~/Documents/MoTai`，可用环境变量 `MOTAI_LIBRARY` 覆盖（需重启 DSH）。
- 一本书的目录结构：

```
<library>/b_xxxxxxxx/
├── book.json          # id / title / author / summary / schemaVersion
├── README.md          # 工程导航：六层各放什么、先读哪些、每章要更新哪些（面板里从书名行 ⋯ 打开）
├── world/             # ① 真相层：rules.md、timeline.md、clues.md、arcs/*.md（A 面 / B 面）
├── cast/              # ② 人物：index.md（S/A/B/C 索引）+ 一人一卡（frontmatter 写 tier）
├── plot/              # ③ 骨架：outline.md（总纲）、state-machine.md、beats/（每章细纲）
├── state/             # ④ 活文件：facts、cast-state、foreshadowing、hooks、tropes
├── chapters/          # ⑤ 正文：_template.md + vol-01/ch-0001-第一章.md
├── craft/             # ⑥ 规范：style.md（文风纪律）
└── .motai/            # 派生数据：stats.json / state.json / covers / analysis（可随时删）
```

`.motai/analysis/` 是六层识别的中间产物，删掉等于「从没识别过」，书稿不受影响：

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

- 新建书按上面这套骨架落盘（`schemaVersion: 2`，14 份模板 + 第一章）；`_` 开头的文件不当章节扫。
- 书库的 `<书库>/.motai/skeleton/` 是「书骨架」：目录镜像一本书的六层，**没有清单文件**——文件在就写进新书，
  删掉某个可选文档就等于停用它。整个目录删掉就等于「从没改过」，新书回到内置的 14 份。
- 老书（v1 布局，即 `schemaVersion` 不是 2 的）保留旧布局：`setting/` 下的 outline / progress / character-states / style
  + `lore/` + `beats/`。插件两套并存，细纲路径跟着书的布局走，不做隐式迁移。

- 正文就是章节 `.md` 文件，可以直接用编辑器/`git` 查看与改动；插件不持有任何隐藏数据库。
- 上限：单章正文 2 MiB、单请求 4 MiB，超出返回 `413`。
