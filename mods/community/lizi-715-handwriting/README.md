# LIZI 715 手写

LIZI 715「手写」的 Folium 歌词动画搬运版。原版 HTML/JS 在沙箱 iframe 中运行，桥接层把 Folia 的歌词时钟、逐行/逐字时间、音频频段、节拍与刺音送入原版 init / tick / beat / kick / live 协议。

- 模组 id：lizi-715-handwriting
- 版本：1.0.0
- 作者：furry-maimai-fork
- 入口：client.mjs + bridge.mjs + stage.mjs（LIZI 原版舞台）
- 权限：无；纯渲染端，不联网、不写宿主数据。仅当用户选用 Folia 上传的歌词字体时，只读本地字体缓存并把字体数据交给沙箱舞台。
- 背景：默认去掉舞台底色（透明），hostLayers.background: true 让 Folia 自己的背景透出来；可在设置里关闭。
- 字体：只用 Folia 主题 resolveFontStack 解析出的宿主字体（系统字体与上传字体都支持），不携带字体文件。
- 主题与关键词：向舞台传宿主 accent，并读取 theme.wordColors，用 buildWordColorRanges 给画布 fillText/strokeText 及 DOM 文字着关键词色。
- 参数：下方列出全部 17 项舞台设置（含统一的震动总闸），另有透明背景/不透明度/跟随主题/自定义强调色。

## 参数

| 键 | 界面标签（简中） | 类型 | 默认值 |
| --- | --- | --- | --- |
| scene | 背景场景 | select | "sky" |
| engine | 书写引擎 | select | "stroke" |
| fontStyle | 手写字体 | select | "hanzi" |
| colorMode | 笔触墨色 | select | "#FFFFFF" |
| writeMode | 书写节奏 | select | "yrc" |
| writeSpeed | 书写速度 | number | 1 |
| boilFPS | 沸腾帧率 | number | 8 |
| boilAmp | 颤动幅度 | number | 2.4 |
| passes | 复笔层数 | number | 3 |
| strokeWidth | 线条粗细 | number | 2 |
| fillAlpha | 内部填充 | number | 90 |
| tilt | 倾斜角度 | number | -13 |
| stretch | 瘦长拉伸 | number | 1.22 |
| bounce | 高低错落 | number | 60 |
| showPenTip | 笔尖光点 | boolean | true |
| quality | 画质 | select | "auto" |
| shake | 节拍微震 | boolean | false |

## 安装

把 lizi-715-handwriting（mod.json 所在这一层）放进 Folia 用户模组目录 mods/，在「设置 → 模组」重载并启用，再到播放页的歌词动画菜单里选择「手写」。

## 来源与许可

| 来源 | 作者 / 维护者 | 许可证 | 地址 |
| --- | --- | --- | --- |
| LIZI / liziair 形态「手写」（public/stages/715-handwriting.html） | woshi32s | 作者授权公开使用并标注来源 | https://github.com/woshi32s/liziair |
| 本模组：Folium 桥接、i18n 与宿主适配 | furry-maimai-fork | AGPL-3.0 | https://github.com/furry-maimai-fork/lizi-mods |

本模组整体以 GNU Affero General Public License v3.0 发布，许可证全文见 LICENSE。

Copyright (C) 2026 furry-maimai-fork。
