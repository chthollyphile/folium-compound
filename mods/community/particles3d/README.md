# 粒子 Particles

Folia / Folium 的封面粒子舞台背景：封面铺成粒子网格、随频段呼吸，形态按歌挑（丝绸 / 滚筒 / 星球 / 唱片），涟漪随低频扩散、鼓点爆裂，封面亮度作景深；轨道相机拖动转视角、双指缩放、双击回正，陀螺仪视差默认关闭。

- 模组 id：`particles3d`
- 版本：2.0.1
- 作者：furry-maimai-fork（https://github.com/furry-maimai-fork）
- 权限：无。纯渲染端，不联网，不读写宿主数据。
- 入口：`client.mjs`；在 `folium.registries.backgrounds` 注册背景 `particles`。

## 安装

把仓库根目录（`mod.json` 所在目录）拖进 Folia 的模组面板安装。启用后，在 Folia 的歌词样式 / 背景设置里选择「粒子」。

## 来源与许可

本模组是 **Folia 社区版** 中「粒子」背景的逐字移植，并改写成 Folium 模组入口。原始实现与移植链路如下：

| 来源 | 作者 / 维护者 | 许可证 | 地址 |
| --- | --- | --- | --- |
| Mineradio：粒子形态与 GLSL 着色器的原始实现 | XxHuberrr | GPL-3.0-only | https://github.com/XxHuberrr/Mineradio-paused |
| Folia 社区版：React / TypeScript 移植（`src/components/visualizer/backgrounds/particles/`、`orbitStage.ts`、`gyroTilt.ts`、`visualizerSeedHash.ts`） | Folia-CE 社区版贡献者；该部分提交作者为 maimai993 | AGPL-3.0 | https://github.com/Folia-CE/folia-sonnet |
| 本模组：Folium 背景挂载与改写 | furry-maimai-fork | AGPL-3.0 | https://github.com/furry-maimai-fork/particles3d |

本模组整体以 **GNU Affero General Public License v3.0** 发布，许可证全文见 [LICENSE](LICENSE)。Mineradio 的 GPL-3.0 部分按 AGPL-3.0 第 13 条与 AGPL 作品组合分发；原始版权归 XxHuberrr 与 Folia 社区版贡献者所有。

Folia 社区版中 `particles` 部分的提交作者为 `maimai993`，与本模组提交者为同一人；`mod.json` 的 `author` 因而使用提交账号 `furry-maimai-fork`，不再使用社区版项目名 `Folia-CE`。

随包第三方组件：

- three.js r185（`vendor/three.module.min.js`、`vendor/three.core.min.js`、`vendor/OrbitControls.js`），MIT，许可证见 [`vendor/THREE-LICENSE`](vendor/THREE-LICENSE)。

## 说明

- 纯渲染端：没有 `main` 入口，不声明任何 permission、`embedOrigins` 或 `experimental`。
- 设置项：形态（自动 / 丝绸 / 滚筒 / 星球 / 唱片）、网格密度、整体强度、粒子大小、染色强度、自动涟漪、陀螺仪视差。
- 代码结构：`client.mjs` 注册背景与设置；`stage.mjs` 负责场景、帧循环与交互；`lib/` 是从社区版对应文件移植的几何、形态、着色器、封面加载、轨道相机与陀螺仪。
