# Salamander SuperDeep · 一个 Folia Mod、四种原生歌词样式

> SuperDeep mod 是来自 Huber_HaYu 开发的 SalamPlayer 中内置的沉浸渲染引擎，全框架利用Rust作为渲染核心，做到低功耗、高性能的沉浸歌词渲染。GitHub:https://github.com/HuberHaYu/Salamander-Music-官方网站: player.huberhayu.com

本社区模组把官方动态歌词接口接入 Folia：Rust/WASM 负责场景、投影与字形距离场，官方 WebGL 管线负责绘制，宿主 Folia 提供真实歌词、逐字时间、拆词和关键词范围。原作者 Huber_HaYu 已书面授权本模组复制、修改并再分发用于 SuperDeep 的运行时 WASM、GLSL 和内嵌字形图集（公开源码仓库、发行包与模组展示），条件为署名并链接原项目；授权原文、范围、对应文件与截图见 [UPSTREAM-AUTHORIZATION.md](UPSTREAM-AUTHORIZATION.md)。该授权不覆盖无关资源，也不代表第三方权利许可。

只安装一个包：[salamander-superdeep-1.3.0.zip](dist/zips/salamander-superdeep-1.3.0.zip)。

视觉样式列表中只注册 **Salamander SuperDeep** 一个入口。进入这个模组的设置，在 **歌词样式** 下拉框里切换，不需要改 Folia 的歌词动画选择：

| 设置值 | 样式 | 原生场景 | 预览 |
| --- | --- | --- | --- |
| `smart`（默认） | 智能转场 | kind 0：原生动态长片，包含地铁车厢、出站倾斜大字与后续镜头；由引擎自身状态机完成转场 | ![智能转场](previews/smart.jpg) |
| `city` | 城区 | kind 1：动态三维线稿街景 | ![城区](previews/city.jpg) |
| `poster` | 平面 | kind 2：编辑海报、页眉旧句、主标题和反色字幕带 | ![平面](previews/poster.jpg) |
| `hall` | 空间幕布 | kind 3：中文竖卷、点阵地屏、竖线均衡器 | ![空间幕布](previews/hall.jpg) |

预览均由最终打包客户端的真实 WebGL2 输出渲染。安装包 `preview.jpg` 是 2×2 四宫格：城区、空间幕布、平面、智能转场各取一帧；ZIP 的 `previews/` 目录还保留四张独立 1280×720 原图，对应设置值分别为 `city`、`hall`、`poster`、`smart`。旧的四个独立包、错误的「地铁」伪预设以及 `superdeep-official` 官网演示包已移除，不再随构建生成。原生通用 WASM 没有独立的纯地铁样式；地铁镜头属于 kind 0 智能转场。

## 实现

- Folia `ctx.lines` / 逐字时间 → `src/official/generic-lyrics.mjs` 转为官方 Rust 引擎的扁平数组。
- `src/official/generic-driver.mjs` 调用 `stage-generic.wasm` 的 `ls_stage_build → ls_frame_render → ls_sdf_build`。
- `src/official/runtime.mjs` 的官方 WebGL 管线直接上传动态 `LsFrameView`；SDF 图集由真实字体字形生成。
- 字体宽度由当前宿主字体实测，并加 `0.10em` 字距；竖屏会按实际宽高／安全区重建场景。
- `theme.wordColors` 通过原生 GlyphV 四边形和 SDF 覆盖率作着色覆盖，不改变其他字。
- `src/entries/superdeep.mjs` 是唯一注册入口；设置变化会销毁旧原生场景并在原画布位置重建新样式。

## 安装

1. **设置 → 模组** 启用社区模组。
2. 从 ZIP 安装 `salamander-superdeep-1.1.0.zip` 并启用。
3. 歌词动画选择 **Salamander SuperDeep**。
4. 打开模组设置 → **SuperDeep → 歌词样式**，选择智能转场／城区／平面／空间幕布。

## 验证

```powershell
cd D:\folia\salamander-superdeep-mods
npm test
npm run previews
npm run verify
```

当前测试覆盖：只注册一个 visualizer、四个设置值均产出不同原生帧、同一实例内 city→smart 即时切换、浅深色、竖屏、关键词着色、销毁清理及最终 ZIP/Folia 检查。

拆包证据：[APK 拆解报告](vendor/salam-apk/REPORT.md)、[原生动态 ABI](vendor/generic-stage/ABI-NOTES.md)。

## 尚未完成

- 不同字素超过 741 个时仍不会分批替换图集，会缺字。
- 组合字素按 Unicode 码点预处理；极少数 emoji／组合音标可能不理想。
- Android 原生 `.so` 是 ARM64，只作行为取证；实际桌面运行的是官方部署的通用 WASM 动态接口。
