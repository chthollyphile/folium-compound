# LIZI 696 和纸诗镜

LIZI 696「和纸诗镜」的 Folium 歌词动画搬运版。原版 HTML/JS 在沙箱 iframe 中运行，桥接层把 Folia 的歌词时钟、逐行/逐字时间、音频频段、节拍与刺音送入原版 init / tick / beat / kick / live 协议。

- 模组 id：lizi-696-washi-poetry
- 版本：1.0.0
- 作者：furry-maimai-fork
- 入口：client.mjs + bridge.mjs + stage.mjs（LIZI 原版舞台）
- 权限：无；纯渲染端，不联网、不写宿主数据。仅当用户选用 Folia 上传的歌词字体时，只读本地字体缓存并把字体数据交给沙箱舞台。
- 背景：默认去掉舞台底色（透明），hostLayers.background: true 让 Folia 自己的背景透出来；可在设置里关闭。
- 字体：只用 Folia 主题 resolveFontStack 解析出的宿主字体（系统字体与上传字体都支持），不携带字体文件。
- 主题与关键词：向舞台传宿主 accent，并读取 theme.wordColors，用 buildWordColorRanges 给画布 fillText/strokeText 及 DOM 文字着关键词色。
- 参数：下方列出全部 14 项舞台设置（含统一的震动总闸），另有透明背景/不透明度/跟随主题/自定义强调色。

## 参数

| 键 | 界面标签（简中） | 类型 | 默认值 |
| --- | --- | --- | --- |
| cameraDynamics | 镜头动态 | number | 1 |
| beatImpulse | 呼吸脉冲 | number | 0.35 |
| breathClock | 柔和呼吸时钟 | boolean | true |
| coverMode | 封面模式 | select | "palette" |
| layoutPreset | 版式预设 | select | "classic" |
| shotOrder | 构图轮换 | select | "sequence" |
| seed | 空间种子 | number | 0 |
| trail | 残影层数 | select | "2" |
| threadMode | 笔迹模式 | select | "follow" |
| brushLength | 笔迹留存 | number | 10 |
| brushWidth | 笔锋粗细 | number | 1 |
| brushInk | 笔墨色调 | select | "ink" |
| brushDepth | 立体穿插 | boolean | true |
| shake | 震动 | boolean | true |

## 安装

把 lizi-696-washi-poetry（mod.json 所在这一层）放进 Folia 用户模组目录 mods/，在「设置 → 模组」重载并启用，再到播放页的歌词动画菜单里选择「和纸诗镜」。

## 来源与许可

| 来源 | 作者 / 维护者 | 许可证 | 地址 |
| --- | --- | --- | --- |
| LIZI / liziair 形态「和纸诗镜」（public/stages/696-washi-poetry-rig.html） | woshi32s | 作者授权公开使用并标注来源 | https://github.com/woshi32s/liziair |
| 本模组：Folium 桥接、i18n 与宿主适配 | furry-maimai-fork | AGPL-3.0 | https://github.com/furry-maimai-fork/lizi-mods |

本模组整体以 GNU Affero General Public License v3.0 发布，许可证全文见 LICENSE。

Copyright (C) 2026 furry-maimai-fork。
