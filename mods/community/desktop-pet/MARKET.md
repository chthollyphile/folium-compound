# 模组市场上架材料（desktop-pet v0.9.12）

本文件是提交到 [folium-compound](https://github.com/chthollyphile/folium-compound) 模组市场的操作手册与表单文案。表单模板以官方 `mod-submission.yml` 为准（标题 `[模组提交]`、标签 `mod-submission`）。

## 1. 基本信息

| 项目 | 内容 |
| --- | --- |
| 模组名称 | 桌面宠物 |
| 模组 id | `desktop-pet` |
| 当前版本 | `0.9.12` |
| 源码仓库 | <https://github.com/homic99/desktop-pet> |
| 版本 ref | `v0.9.12`（tag，指向发布 commit） |
| 模组目录 | 留空（仓库根目录即模组目录） |
| 发布渠道 | 正式发布 / Release（可按维护者建议调整） |
| 分类 | 界面与交互 / Interface（`interface`） |
| 许可证 | MIT |
| Folia 版本范围 | `>=0.8.0`（不写上界；使用 Folium 2 清单字段与 `contexts: ["main"]`，按市场说明需 >=0.8.0；已在 Folia 0.8.2 与 0.8.4 验证） |
| 权限 | `playback.read`、`playback.control`、`filesystem.data`、`platform.netease.read`、`platform.netease.write`；experimental：`platform.raw` |
| embedOrigins | 无 |
| 市场预览图 | `assets/preview.jpg`（1280×720 JPEG，约 100 KB，≤1MB） |
| 运行截图 | 提交 issue 时由本机 Folia 实机截取并直接拖入上传（只留在 issue，不进入仓库） |
| 许可证文件 | `LICENSE`（MIT）；`vendor/three.LICENSE.txt`（Three.js r171，MIT） |

> 仓库地址使用 `https://github.com/homic99/desktop-pet`。提交前必须确认该仓库已公开、已推送 `main` 与 `v0.9.12` tag；若最终仓库名不同，请同步修改 `mod.json` 的 `repository` / `bugs`、`README.md` 与本文件。

## 2. 提交 Issue 表单文案

在 <https://github.com/chthollyphile/folium-compound/issues/new?template=mod-submission.yml> 新建 issue，标题填：

```text
[模组提交] 桌面宠物
```

各字段粘贴以下内容：

### 模组 id / Mod id

```text
desktop-pet
```

### 源码仓库 / Source repository

```text
https://github.com/homic99/desktop-pet
```

### 版本 / Version (tag or commit)

```text
v0.9.12
```

### 模组目录 / Mod directory

留空（`mod.json` 在仓库根目录）。

### 发布渠道 / Channel

`正式发布 / Release`。

### 分类 / Category

`界面与交互 / Interface (interface)`。

### 模组说明 / Description

```text
透明互动桌宠，随 Folia 播放状态陪你听歌、休息。

【形象】Q 版 3D 噜噜（10 套造型定时轮换），手持无黑边整圆封面唱片盘（播放旋转/暂停定格，原道具隐藏）；自定义形象支持 PNG/GIF/APNG/WebP/JPEG（单图/四态 2D）。

【互动】拖动、穿透、100–360px；待机/听歌小动作与气泡；固定节拍散步（走 3 次小跑 1 次）；右键摸摸头/喂橘子/泡澡/陪我歇会儿。

【听歌】
· 侧边歌词（8–24 号、透明/气泡/自定义色）；节拍律动、五类歌曲氛围光晕
· 陪伴天数、听歌陪伴周报、PNG 导出、单曲歌词分享卡片（封面取色/歌名歌手/当前歌词/陪伴天数 PNG）
· 迷你播放器 360×90–720×260 可拉伸（底部节拍频谱、常显图钉）：歌名/旋转取色封面、下一首预告与播放队列点歌、单行歌词兜底、氛围标签、时间/滚轮 ±5 秒、进度、切歌/暂停/打乱/顺序·列表循环·单曲循环、音量滑条/静音/滚轮调节、红心/网易云歌单收藏
· 外观：暗色玻璃/轻透玻璃/透明三档，频谱密排柱/镜像/波形，主题配色自动/暖金/薄荷/冰蓝/樱粉/暮紫
· 双击封面彩蛋与 toast；Folia 全屏时自动隐藏、退出恢复

【设置】桌宠设置中心 27 项配置；右键只留高频操作。

【隐私】不访问麦克风、不上传记录；封面与歌单按需联网，数据仅存本地。
```

### 权限说明 / Permissions

```text
- playback.read：读取 Folia 当前播放状态、歌曲信息、进度与旁路音频分析数据，用于歌词、封面、节拍律动和歌曲氛围联动；节拍分析优先读取 Folia 播放链原本的 AnalyserNode，若桌宠启用晚于播放图创建则仅捕获本页 Folia 自身正在播放的 `<audio>` 元素输出到本地临时 Analyser，不连接扬声器、不重复发声、不访问麦克风、不上传音频。
- playback.control：迷你播放器与命令中的上一曲、播放 / 暂停、下一曲、打乱队列、拖动进度、红心收藏、音量与静音。
- filesystem.data：在模组数据目录保存配置、自定义形象、听歌统计、封面缓存与运行日志。
- platform.netease.read：通过 Folia 的网易云平台能力读取当前账号的红心收藏状态与自己创建的歌单列表。
- platform.netease.write：收藏 / 取消收藏当前歌曲，以及把当前歌曲加入自己创建的网易云歌单。
- experimental: platform.raw：调用宿主网易云平台原始接口读取歌单列表、歌曲收藏状态与执行歌单添加（user_playlist / playlist_tracks / song 详情）；音源未就绪时只在本机重探，不做任意外部请求。
- embedOrigins：无。contexts：main。不声明麦克风权限，不使用远程脚本 / 远程代码。

联网仅发生在：查询歌曲封面（music.163.com / *.126.net，经 Folia 平台能力或公开封面域名）与通过宿主平台能力读取 / 收藏网易云歌单。所有数据只保存在本机，不上传用户使用数据。
```

### 许可证 / License

```text
MIT（见仓库 LICENSE；内置 Three.js r171 的 MIT 许可证见 vendor/three.LICENSE.txt）
```

### 运行截图 / Screenshot

把实机运行截图直接拖进该输入框上传（必须是 GitHub 上传的图片，不接受外部链接）。截图要求：

- 先重启 Folia，确认已加载本批修复后的 v0.9.12 文件；
- 在 Folia 0.8.4 中打开「模组」页（或能看出 Folia 版本 / 界面的页面），同时让桌面宠物、迷你播放器或桌宠设置中心出现在画面内；
- 用 `Win + Shift + S` 截取包含 Folia 窗口与桌宠的屏幕区域，检查没有露出私人账号信息后拖入上传。

### 确认 / Confirmations

三项全部勾选：

- [x] 我是这个模组的作者，或有权代表作者提交
- [x] 模组不收集或上传用户数据，也不下载并执行远程代码（除非这是它明确声明的功能）
- [x] 我了解每个新版本都要经过审查才会签名

## 3. 发布前检查清单

- [x] `mod.json` 已通过 Folia 官方 `validateManifest` 校验；字段仅包含 Folium 2 支持项（未添加不支持的 `license` / `homepage`）。
- [x] `mod.json` 的 `description` 已更新为当前版本（589 字符，≤600 上限，按【形象】【互动】【听歌】【设置】【隐私】分段，听歌要点分条，纳入音量、下一首/队列、歌词卡片、频谱三样式与主题配色），补充 `repository` 与 `bugs`。
- [ ] `assets/preview.jpg` 仍为送审版预览图（显示设置中心 25 项）；本批 P1/P2 新增音量、队列、歌词卡片、频谱三样式与主题配色后，重新提审前需要重做预览图以体现 27 项设置与新功能。
- [x] `folia` 范围保留 `>=0.8.0`，不写上界；与 `folium: 2` 清单及 `contexts` 用法一致。
- [x] 第三方库 Three.js r171 已附带 `vendor/three.LICENSE.txt`；根目录 `LICENSE` 为 MIT。
- [x] 权限、experimental、联网地址与隐私说明逐条写清；无麦克风权限。
- [x] 无符号链接、无 `folium.sig.json`、无 `node_modules`；Git 提交已忽略 `_research/` 与 `_backup/` 等开发目录。
- [x] 全量测试 219/219 通过（含 v0.9.11 复审新增的封面白名单、跨域跳转拒绝、流式超限取消、连续启停回归测试，以及 v0.9.12 新增的晚启用 `captureStream` 节拍采样兜底、原生图恢复释放兜底、活跃声部切换与不支持降级测试）；运行时脚本 `node --check` 全部通过；仅含运行时文件、Three.js 及许可证、预览图与说明文档。
- [x] `README.md`、`CHANGELOG.md` 已清理过期版本说明与已删除功能文案（小核同学、噜噜 2D 回退、复制内置形象）。
- [x] 公开仓库 `homic99/desktop-pet` 已推送 `main` 与 `v0.9.12` tag（含 v0.9.10 之后全部本机功能、v0.9.11 正式发布复审修复与 v0.9.12 晚启用节拍采样兜底；送审 commit 见 `v0.9.12` tag）。
- [x] 重启 Folia 后截取实机运行截图（Folia 0.8.4 模组页、桌宠设置中心与迷你播放器），提交 issue 时上传至「运行截图」框。

## 4. 提交步骤

1. 确认 GitHub 仓库已公开并包含 `v0.9.12` tag：
   ```powershell
   git push -u origin main
   git push origin v0.9.12
   ```
2. 打开官方提交表单：
   <https://github.com/chthollyphile/folium-compound/issues/new?template=mod-submission.yml>
3. 标题与正文按第 2 节复制，上传实机运行截图，勾选三项确认后提交。
4. CI 会在 issue 中回复检查结果与将签名的文件清单；按提示等待维护者审查 / 签名，后续新版本使用「模组更新 / Mod update」模板编辑或新开更新 issue。

## 5. 后续版本更新流程

1. 修改代码并更新 `mod.json` 的 `version`、`main.cjs` 的 `MOD_VERSION` 与测试中的版本断言。
2. 更新 `assets/preview.jpg`（如界面或功能有可见变化）、`README.md` 与 `CHANGELOG.md` 顶部。
3. 运行 `node --check` 与 `node --test`，重新打包 `desktop-pet-v<版本>.zip`。
4. 提交 commit，打 tag `v<版本>` 并推送到 GitHub。
5. 在市场上的原提交 issue 下按维护者要求更新，或使用官方「模组更新 / Mod update」表单；新版本必须经过审查才会重新签名。

## 6. 审核关注点速查

| 关注点 | 现状 |
| --- | --- |
| 第三方库与许可证 | Three.js r171（MIT）本地打包，无 CDN、无远程加载；附 `vendor/three.LICENSE.txt`。 |
| 远程代码 / 动态执行 | 无远程脚本下载或执行；网络请求只用于封面图片与宿主提供的网易云平台能力。 |
| 隐私 | 不上传遥测或听歌数据；听歌统计、配置、缓存与日志全部保存在本机模组数据目录；无麦克风权限。 |
| 网络请求范围 | 仅歌曲封面与歌单按需联网，不涉及定位、天气或遥测。 |
| 宿主兼容 | Folium 2 清单 + `contexts: ["main"]`；无上界 `folia` 约束；兼容 Folia 0.8.2 内置网易云与 0.8.3+ 社区音源模组（音源未就绪自动重探）。 |
| 3D 失败兜底 | 内置噜噜固定为 3D，不再回退 2D；WebGL 不可用 / 初始化失败时显示「3D 加载失败 · 点击重试」，切到自定义形象再切回自动重试。 |
| 辅助窗口崩溃恢复 | 设置中心 / 迷你播放器 / 歌词浮窗崩溃后限频自动重载（60 秒内最多 2 次），并清理定时器与状态。 |
| 文件规模 | 远低于社区限制 300 文件 / 24MB（运行时 48 个文件、约 1.6MB，压缩后约 0.6MB）。 |