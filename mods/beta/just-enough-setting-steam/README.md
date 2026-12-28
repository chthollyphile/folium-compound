# Just-Enough-Setting Steam

<img src="assets/icon.png" alt="Just-Enough-Setting Steam 图标" width="96">

Just-Enough-Setting（JES）的**附属模组**（mod id `just-enough-setting-steam`）：登录你自己的 Steam 账号，把 Folia 正在播放的内容作为「正在玩」发到 Steam 好友列表（好友看到的是非 Steam 游戏状态，不需要 Folia 上架 Steam）。

- **装进 JES 的设置里**：装了这个模组后，JES 的设置界面（首页整页、播放页面板标签页、模组设置面板）会多出一栏「Steam」——总开关、状态牌、账号与密码、Steam Guard 验证码、已登录身份，以及「正在玩」的片段编排。本模组自己在模组面板里的那一行也有同样的设置。
- **「正在玩」也是片段编排**：只有一行，但歌曲名 / 歌手 / 专辑 / 歌词 / 译文 / 逐词歌词 / 播放时长（进度条模板）/ 网站名称 / 连接符都能拼，带实时预览与几个快速预设（默认 / 歌词上镜 / 极简）。
- **默认关闭、凭据不进配置**：打开开关后才连接 Steam 网络；关闭开关会先清空「正在玩」，再取消正在进行的登录 / 恢复 / 重连并断开连接（重置恢复标记，重新打开开关才会再次恢复会话）；密码只在登录那一刻用一次，不落盘、不进配置导出；刷新令牌与账号名存在本模组自己的数据目录（`api.storage`，需要 `filesystem.data` 权限）。账号开着手机令牌时，在手机 Steam App 里点一下「登录」就能过 Steam Guard，不用抄验证码。
- **忘记凭据确认删除**：只有确认刷新令牌已从本机存储中删除后才报告成功；删除失败会保留账号并提示重试，不会让界面误以为已忘记（重启后又自动登录旧账号）。
- **依赖 JES**：`mod.json` 的 `depends` 写明 `just-enough-setting@^1.10.0`；JES 未安装或未启用时本模组不会被加载。

## 安装

1. 确认 Just-Enough-Setting 1.10.0 及以上已安装并在模组面板启用；
2. 把本模组目录（整个目录，不含 `assets/` 与 `.steam-bundle/`）放进 Folia 的模组目录（与 JES 并列），在模组面板确认启用；
3. 重启 Folia 后到 JES 设置里点开「Steam」一栏：打开总开关、填账号密码登录（本模组升级自 1.9.5 及以前的 JES 时，旧凭据不迁移，需要重新登录一次）。

## 与 JES 的附加组件约定

Folium 没有模组间扩展接口，所以两个模组约好一份同窗口的注册表对象 `globalThis[Symbol.for('jes.addons.v1')]`（两边各带一份相同形状的 `lib/addons.mjs`，谁先加载都可以）：JES 在设置界面列出已注册组件并交出容器，本模组在自己的 `client.mjs` 里注册 `{ id: 'steam', label, order, mount(container, ctx) }`。不调用宿主私有接口、不读 JES 的内部数据；组件只画 JES 交过来的容器。

## 仓库结构

`main` 分支就是最新版本（1.0.1）的模组目录：根目录下的 `mod.json`、`index.cjs`、`client.mjs`、`lib/`、`ui/`、`steam/` 就是可安装的模组本体，整个目录（不含 `assets/` 与 `.steam-bundle/`）放进 Folia 的模组目录即可。每个历史版本对应一个同名分支，分支内容是该版本的完整快照、不再改动；同名 tag 指向同一提交。

## 构建 Steam 产物

`steam/vendor.cjs` 是 `steam/connector.mjs` 与 43 个第三方包（`steam-user` 等）的 esbuild 产物，逐字节可复现：

```bash
cd .steam-bundle && npm ci && cd ..   # 在发布仓里（带 .steam-bundle/）
node .steam-bundle/build.mjs .         # 传参：模组目录（当前分支根）
```

`steam/THIRD-PARTY-NOTICES.md` 的「产物中的版本」一列与 `.steam-bundle/package-lock.json` 一一对应。

**关于登录时的「手机确认」**：`steam/connector.mjs` 会临时接管 `steam-user` 内部的 `LoginSession`（`_getLoginSession()` 与它的 `startWithCredentials`）：只要 Steam 给出了 `DeviceConfirmation` / `EmailConfirmation`，就不让 `steam-user` 立刻 cancel，而是留着会话继续轮询 —— 用户在手机 Steam App 里点一下「登录」就能完成这一步，不用抄验证码；想填码也仍然能填。这些是 `steam-user` 的私有成员（不是宿主接口），升级 `steam-user` 重新打包后要复核一遍；万一失效，最差也只是退化回「只能填验证码」，登录本身不受影响。

## 许可证

本仓库为 **AGPL-3.0**（[`LICENSE`](LICENSE) 是 FSF 的原文，未作改动）。

Steam 连接器里捆了第三方代码，各自的许可证**没有**被 AGPL 覆盖：

- `steam/THIRD-PARTY-NOTICES.md` 汇总了 `steam/vendor.cjs` 里 43 个包的许可证原文、每个包的版权行与「产物中的版本」；清单是从产物的模块路径注释与 `.steam-bundle` 的 lock 里对着提取的，不是手抄。
- `steam/deps/lzma/LICENSE` 是单独复制的 lzma（MIT）的许可证原文。
- 上架表单要求「包含第三方库时把它们的许可证文件放在模组目录里」，这两份就是为此准备的。
