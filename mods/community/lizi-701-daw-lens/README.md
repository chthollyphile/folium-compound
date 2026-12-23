# LIZI 701 声轨锁镜

LIZI 701「声轨锁镜」的 Folium 歌词动画搬运版。原版 HTML/JS 在沙箱 iframe 中运行，桥接层把 Folia 的歌词时钟、逐行/逐字时间、音频频段、节拍与刺音送入原版 init / tick / beat / kick / live 协议。

- 模组 id：lizi-701-daw-lens
- 版本：1.0.0
- 作者：furry-maimai-fork
- 入口：client.mjs + bridge.mjs + stage.mjs（LIZI 原版舞台）
- 权限：无；纯渲染端，不联网、不写宿主数据。仅当用户选用 Folia 上传的歌词字体时，只读本地字体缓存并把字体数据交给沙箱舞台。
- 背景：默认去掉舞台底色（透明），hostLayers.background: true 让 Folia 自己的背景透出来；可在设置里关闭。
- 字体：只用 Folia 主题 resolveFontStack 解析出的宿主字体（系统字体与上传字体都支持），不携带字体文件。
- 主题与关键词：向舞台传宿主 accent，并读取 theme.wordColors，用 buildWordColorRanges 给画布 fillText/strokeText 及 DOM 文字着关键词色。
- 参数：下方列出全部 15 项舞台设置（含统一的震动总闸），另有透明背景/不透明度/跟随主题/自定义强调色。

## 参数

| 键 | 界面标签（简中） | 类型 | 默认值 |
| --- | --- | --- | --- |
| cameraMode | 运镜模式 | select | "auto" |
| motionStyle | 镜头动态 | select | "original" |
| palette | 光学色盘 | select | "auto" |
| paletteTempo | 变色节奏 | select | "bar4" |
| lockColor | 出场高亮色 | select | "cover" |
| sectionMarkers | 标尺段落标 | boolean | true |
| lyricHud | 歌词显示 | select | "chain" |
| lyricCamMode | 镜头跟词 | select | "agile" |
| lensMode | 光学镜头 | select | "notear" |
| camCut | 镜头闪切 | select | "off" |
| shakeStyle | 震动手感 | select | "spring" |
| shakeAmt | 幅度调节 | number | 0.6 |
| shake | 鼓点动态总闸 | boolean | true |
| preAnalyze | 全曲真波形预分析 | boolean | true |
| quality | 画质档位 | select | "low" |

## 安装

把 lizi-701-daw-lens（mod.json 所在这一层）放进 Folia 用户模组目录 mods/，在「设置 → 模组」重载并启用，再到播放页的歌词动画菜单里选择「声轨锁镜」。

## 来源与许可

| 来源 | 作者 / 维护者 | 许可证 | 地址 |
| --- | --- | --- | --- |
| LIZI / liziair 形态「声轨锁镜」（public/stages/701-daw-tracker-lens.html） | woshi32s | 作者授权公开使用并标注来源 | https://github.com/woshi32s/liziair |
| 本模组：Folium 桥接、i18n 与宿主适配 | furry-maimai-fork | AGPL-3.0 | https://github.com/furry-maimai-fork/lizi-mods |

本模组整体以 GNU Affero General Public License v3.0 发布，许可证全文见 LICENSE。

Copyright (C) 2026 furry-maimai-fork。

## 额外注册：声轨锁镜动态背景

本模组同时向 `folia.registries.backgrounds` 注册了背景 `bg`（显示名「声轨锁镜」）；原来的歌词样式 `stage` 仍按原 id 注册，互不覆盖，两边各有独立设置。

背景不接收歌词（init 的 lines 为空），但沿用原版的自动运镜与音压响应：默认仅把 lyricHud 设为 off，cameraMode=auto、motionStyle=original、shake=true 等保持原默认值，仍会随音乐飞镜、随拍震动，不再全局静止。想要歌词逐字展开与跟词镜头，请在「歌词动画」菜单选择「声轨锁镜」原样式。

安装后在 Folia 的「背景」菜单选择「声轨锁镜」；原歌词样式仍在「歌词动画」菜单。
