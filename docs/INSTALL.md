# 安装

> 返回 [README](../README.md) · 数据目录见 [DATA.md](DATA.md)

包名 **`dsh-motai`**，MIT 许可，`package.json` 里声明了 `engines.dsh: ">=0.2.2-rc.5"`——DSH 版本低于它时
Plugin Manager 会在安装阶段就拒绝，而不是装上一个激活即炸的插件。

## 从 registry 装（推荐）

```text
plugin_manager install_bundle { "target": "dsh-motai" }
```

或者命令行：

```bash
dsh plugin --profile desktop add dsh-motai
```

装的是 npm 上的正式版本。之后发新版时，Plugins 页会把「墨台」标成可更新，点一下就能升，
不需要重新找下载地址，也不经过任何社区审核。

## 从源码目录装（开发用）

目录会被链接进 profile，改了源码刷新页面就见效：

1. **界面**：Plugins → Add plugin → 选择本目录。
2. **`plugin_manager install_bundle`**：`target` 传本目录的绝对路径。

## 从 GitHub 装（备选：不发布也能装，`#` 后面钉到 commit）

```text
plugin_manager install_bundle { "target": "github:pengwow/MoTai#<commit>" }
```

- **钉 commit，别钉分支**：分支会漂，同一条命令下次装出来的就不是同一份东西。
- GitHub 安装**不跑构建**：仓库里提交了 `index.js` / `preset.js` / `client.js` 三个产物，所以装完即可用；
  反过来，改完源码要先 `npm run build` 再提交，否则别人装到的是旧构建。
- 装之前 DSH 会用 `git ls-remote` 探一次仓库（`githubConnectionTimeoutMs`，默认 5000ms）。网络到
  github.com 慢时这次探测就超时，报 `failedAt: "spec-host"`（`connection to github.com timed out after
  5000ms`）——包本身没问题，是探测期限太短：在 profile 的 `cordis.patch.yml` 里给
  `@deepseek-ai/dsh-plugin-manager` 加 `config.githubConnectionTimeoutMs`（比如 `60000`），或者改走下面的
  本地 tarball。
- 装完 profile 的 `package.json` 记的是 `github:pengwow/MoTai#<sha>`，`pnpm-lock.yaml` 记的是 codeload
  tarball 的 integrity；两行一起提交，换机器能装回同一份。

## 从本地包装（不联网）

```bash
npm pack    # 产出 dsh-motai-0.2.0.tgz，只含 files 里列的运行时产物
```

```text
plugin_manager install_bundle { "target": "file:/绝对路径/dsh-motai-0.2.0.tgz" }
```

从 GitHub / tarball 装的是**拷贝**，不是目录链接：之后改这份源码不会影响已装的那份，要更新就按同一条
命令重装一次（改了 commit 才会装到新东西）。

## 升级

- **GUI**：Plugins 页找到「墨台」，有新版本时点更新（数据在书目录里，升级不动书）。
- **CLI**：`dsh plugin --profile desktop add dsh-motai@latest`
- 从 **GitHub commit / 本地 tarball** 装的是拷贝，不进自动更新链路：要更新就用同一条命令重装一次，
  或者换成 registry 装法——profile 里那条记录从 `github:pengwow/MoTai#<sha>` 变成 `dsh-motai: ^0.2.x`
  之后，Plugins 页才会替你检测新版本。

改造后生效方式不同，注意区分：

- **宿主半**（`index.js`、路由、文件层）改动 → **重启 DSH**。
- **客户端半**（`client.js`）改动 → 刷新页面即可（客户端产物不支持热替换）。

安装后：左侧出现「墨台」，点开即书架。**从目录链接安装**时改 `package.json` 的包名需要重新装一次
（profile 里那条 bundle 记录按包名找），改代码不用。
