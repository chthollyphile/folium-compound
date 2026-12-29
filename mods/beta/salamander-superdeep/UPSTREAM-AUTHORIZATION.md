# SuperDeep 上游资源再分发授权记录

## 授权人 / Grantor

**Huber_HaYu** — SalamPlayer / SuperDeep 作者，<https://github.com/HuberHaYu>，<https://player.huberhayu.com/>

## 被授权项目 / Grantee and project

`furry-maimai-fork` 的非官方 Folia 模组 **Salamander SuperDeep**

- 源码：<https://github.com/furry-maimai-fork/salamander-superdeep>
- 模组 id：`salamander-superdeep`

## 授权原文

以下文字由授权人 Huber_HaYu 在收到书面申请后直接回复确认（中文原文，按截图转录）：

> 同意 furry-maimai-fork 在其非官方 Folia 模组 Salamander SuperDeep 中复制、修改并再分发我发布在 player.huberhayu.com 的 SuperDeep 运行时 WASM、GLSL 和内嵌字形图集，用于公开源码仓库、发行包和模组展示，但须注明原作者 Huber_HaYu 并链接到原项目；此授权不适用于其他无关资源，也不代表对第三方权利的许可。

申请中列明的拟复用材料：

1. `player.huberhayu.com` 部署的 SuperDeep stage WASM；
2. 该页面内联的 WebGL/GLSL 渲染代码与管线；
3. 页面内嵌的字形 SDF 图集；
4. 用于读取动态歌词接口的 `stage-generic.wasm`。

## 对应文件

授权仅用于以下 SuperDeep 运行时材料；本项目原创的 Folia 挂载、歌词预处理、SDF 图集桥接与测试仍以 GPL-3.0 发布：

- `lib/official/official-wasm.mjs`：player.huberhayu.com 的固定 SuperDeep stage WASM，官方原字节。
- `lib/official/generic-wasm.mjs`：player.huberhayu.com 的通用 stage WASM，官方原字节。
- `lib/official/runtime.mjs`：由 player.huberhayu.com 页面内联模块提取的官方 WebGL/GLSL 绘制管线，以及其中内嵌的 104×104 字形 SDF 图集；为本项目接入 Folia 增加了加载、时钟、尺寸和动态帧分支。
- `lib/official/PROVENANCE.json`：以上材料的来源、提交与哈希。

该授权不覆盖从 APK 另行提取的 ARM64 原生库或其他无关资源；这些文件没有放入待签模组目录。授权也不代表对任何第三方权利的许可。

## 证据

- [授权对话原始截图](upstream-authorization-huberhayu.jpg)
- 截图 SHA-256：`e8f61afdd2f5433aed421b4164203f92a5c15f84e0e4c27945d338c09b286d71`
- 截图由用户于 2026-12-28 提供；画面上方为申请原文，下方为 Huber_HaYu 的直接回复。截图仅保存在源码仓库证据目录与本模组的授权记录中。

## 署名

SuperDeep mod 是来自 Huber_HaYu 开发的 SalamPlayer 中内置的沉浸渲染引擎，全框架利用 Rust 作为渲染核心，做到低功耗、高性能的沉浸歌词渲染。

- 原作者 GitHub：<https://github.com/HuberHaYu>
- Salamander Music 源码：<https://github.com/HuberHaYu/Salamander-Music->
- 官方演示：<https://player.huberhayu.com/>
