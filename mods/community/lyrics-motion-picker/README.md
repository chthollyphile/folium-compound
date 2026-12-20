# 流动字幕 · 简单配置版

Folia 适配与扩展 NaLuna · 1.5.3 · lyrics-motion-picker

默认使用「一镜到底」。保留原模组 ID，升级后沿用兼容的设置。原来的逐项勾选、风格预设和高级镜头参数不再参与计算。引擎自动选择 38 种文字构图、15 种动效海报和 22 种进场动画。

## 统一歌词字体

所有文字构图、海报和留影统一使用 Folia 当前字体，保留各自的大小、粗细与倾斜。翻译保持原样。

## 两种运镜

- 一镜到底沿同一画布连续移动。可调前句留影不透明度和时长，默认 25%、1 秒，时长包含退场。可选渐隐、模糊渐隐、缩小渐隐、直接消失。
- 跟随唱词逐句构图，不保留上一整句。可选直接切换、淡出淡入、上推、推近。共词继承优先句尾接句尾，其次句尾接句首，默认概率 30%，调到 0 即关闭。

各预设的专属设置只在对应模式生效。两种预设共用构图混乱程度、镜头平滑度、移动强度、画布大小、鼓点力度、环境光、翻译、唱词发光、主题色设置。需要手动选择构图、进场或镜头细节时，可使用完全自定义版。

## 安装与启用

1. 把整个 `lyrics-motion-picker` 文件夹放进：
   `%APPDATA%\Folia\mods\`
2. 打开 Folia：设置 → 实验室 → 模组系统（确保已打开）。
3. 重启 Folia，在歌词可视化列表选择「流动字幕 · 简单配置版」。如有提示，请确认更新。

## 来源与授权

本模组经 Il-Kikkinu 授权，移植了原作 [Kinetic Lyrics](https://steamcommunity.com/sharedfiles/filedetails/?id=3837239839) 的部分样式和程序代码。NaLuna 负责 Folia 适配与扩展。仅限 Folia 免费使用。官方社区库复制和分发本模组时须保留署名、原作链接和 [LICENSE](LICENSE)。详见[第三方说明](THIRD_PARTY_NOTICES.md)。

Adapted from [Kinetic Lyrics](https://steamcommunity.com/sharedfiles/filedetails/?id=3837239839) by Il-Kikkinu with permission. Folia adaptation and extensions by NaLuna. Free for use in Folia only. The Folia community library must retain the credit, original link and [license notice](LICENSE) with this mod.
