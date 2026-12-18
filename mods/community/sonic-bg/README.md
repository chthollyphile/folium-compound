# 音域回响 Sonic Resonance

Folia / Folium 的三维背景：数万根发光柱子组成地形，8 个频段分别驱动不同起伏，低频涟漪扩散、漂浮方块随脉冲呼吸，配色跟随主题；轨道相机拖动转视角、双指缩放、双击回正，可自动旋转水平角（默认关，可选顺/逆时针与 1～60°/秒的速度），陀螺仪视差默认关闭。

![音域回响](preview.jpg)

- 模组 id：`sonic-bg`
- 版本：2.3.0
- 作者：furry-maimai-fork（https://github.com/furry-maimai-fork）
- 权限：无。纯渲染端，不联网，不读写宿主数据。
- 入口：`client.mjs`；在 `folium.registries.backgrounds` 注册背景 `sonic`。

## 安装

把模组文件夹 `sonic-bg`（`mod.json` 所在的那一层）整个放进 Folia 的用户模组目录 `mods/`（Windows：`%APPDATA%\Folia\mods\`）。重载后在「设置 → 模组」里启用，再到背景设置里选择「音域回响」。

## 来源与许可

本模组是 **Folia 社区版** 中「音域回响」背景的移植，并改写成 Folium 模组入口。原始实现与移植链路如下：

| 来源 | 作者 / 维护者 | 许可证 | 地址 |
| --- | --- | --- | --- |
| Mineradio：`sonic-topography-preset.js` 地形与漂浮方块的原始实现 | XxHuberrr | GPL-3.0-only | https://github.com/XxHuberrr/Mineradio-paused |
| Folia 社区版：React / TypeScript 移植（`src/components/visualizer/backgrounds/sonic/`、`orbitStage.ts`、`gyroTilt.ts`） | Folia-CE 社区版贡献者；该部分提交作者为 maimai993 | AGPL-3.0 | https://github.com/Folia-CE/folia-sonnet |
| 本模组：Folium 背景挂载与改写 | furry-maimai-fork | AGPL-3.0 | https://github.com/furry-maimai-fork/sonic-bg |

本模组整体以 **GNU Affero General Public License v3.0** 发布，许可证全文见 [LICENSE](LICENSE)。Mineradio 的 GPL-3.0 部分按 AGPL-3.0 第 13 条与 AGPL 作品组合分发；原始版权归 XxHuberrr 与 Folia 社区版贡献者所有。

Folia 社区版中 `sonic` 部分的提交作者为 `maimai993`，与本模组提交者为同一人；`mod.json` 的 `author` 因而使用提交账号 `furry-maimai-fork`，不再使用社区版项目名 `Folia-CE`。

随包第三方组件：

- three.js r185（`vendor/three.module.min.js`、`vendor/three.core.min.js`、`vendor/OrbitControls.js`），MIT，许可证见 [`vendor/THREE-LICENSE`](vendor/THREE-LICENSE)。

## 2.3.0 自动旋转水平角

- 新增「自动旋转水平角」开关（默认关）。打开后镜头绕地形中心持续旋转，水平角不再被默认的 ±60° 拖拽范围卡住，可以连续转满 360° 并一直转下去。
- 「旋转方向」可选顺时针（默认，水平角持续增大，画面里的场景顺时针转）或逆时针（水平角持续减小），切换后下一帧立即反向。
- 「旋转速度」1～60°/秒，默认 12°/秒（约 30 秒一圈），拖动滑条即时生效。方向与速度都归在设置的「自动旋转」分组里。
- 自动旋转只改水平角，俯角与距离保持不变。播放暂停或进入静态预览时停在当前角度，恢复播放后从原角度继续；用户正在拖动时让位给手势，松手后从当前角度继续。
- 关闭开关后停在当前角度，不会跳回默认角度；若此时已转出 ±60°，继续保留自由视角，等回到默认范围内再恢复原来的拖拽边界。双击归位仍回到「默认水平角」，开启自动旋转时归位后会继续自动旋转。
- 开关、方向、速度都是每帧实时读取的设置，修改时不会重建地形或相机。

## 2.2.0 音频响应抗抖（对齐参考实现 v15）

- 频段：优先读取宿主 `ctx.audio.getSpectrum()` 的原始频谱，按参考实现拆分 8 个累积频段（subBass～air 以及冷暖/能量指标）；没有频谱（预览、旧宿主、无 analyser）时退回宿主的分段频段，旧的三段宿主也兼容。
- 平滑：频段改回参考实现的每帧 0.15 指数平滑（按帧间隔换算），不再由瞬时读数直接驱动。
- 涟漪：由低频通量峰值触发（40 帧滑动窗口的均值 + 标准差门限），并带 0.4 秒冷却；落点连续 5～13 个鼓点聚在同一热点，不再每帧在整片地形上随机重开。
- 抬升曲线：加入参考实现的 `easeLift` / `flowLift` 缓动与能量回弹，去掉原来的 0.2 死区；柱顶 presence / brilliance 闪烁从约 6.4Hz 降到约 1.3Hz 且更稀有，减少频闪式的「乱跳」。
- 柱子随机数：由 CPU 预生成后通过实例属性 `aRandom` 传入，替换着色器里对大坐标的 `sin` 哈希（部分 GPU 精度不足时会出现整片柱子成块跳起）。
- 暂停：不再重建整片地形（以前 `paused` 在重建快照里），只冻结时间轴并让频段平滑回落。

## 2.1.0 默认镜头角度

- 设置新增「默认俯角」（-35°～52°，默认 35°）和「默认水平角」（-60°～60°，默认 0°）。
- 修正 OrbitStage 构造时把相机固定回平视的问题：现在初始视角、双击归正、闲置归位都回到设置的角度。
- 改角度只移动相机，不重建地形；拖动后双击仍会回到设置的角度。

## 2.1.2 小方块边缘

- 渲染器打开 MSAA（ntialias: true），并按设备像素比出图，不再用 1x 渲染再放大到 mirror 的分辨率。
- 漂浮小方块的硬边在镜头缓慢移动时不会再一闪一闪，代价是 GPU 占用略高。

## 2.1.3 边缘抗锯齿

- 改成离屏 FXAA：先按原生 dpr 渲染到 target，再用 5 点采样做一次边缘平滑，最后画到 mirror。
- 不再用 2x / 3x 超采样（那会把低端设备拖到个位数帧率）；FXAA 的开销低得多。
- 小方块和远处地形柱子的硬边会柔一档，闪烁感明显减弱。

## 说明

- 纯渲染端：没有 `main` 入口，不声明任何 permission、`embedOrigins` 或 `experimental`。
- 设置项：密度、幅度、范围、垂直、景深、发光、平滑、锐利；默认镜头俯角 / 水平角；自动旋转水平角（开关、顺/逆时针方向、速度）；轨道相机与陀螺仪视差。
- 代码结构：`client.mjs` 注册背景与设置；`stage.mjs` 负责地形、帧循环与交互；`lib/autoRotate.mjs` 负责自动旋转的设置默认值、范围与方向/速度换算；`lib/sonicAudio.mjs` 负责频谱拆分、平滑与节拍检测；其余 `lib/` 是从社区版对应文件移植的着色器、主题、轨道相机与陀螺仪。
- 2.0.1 起默认机位改为上方斜俯视（俯角 35°）；2.0.2 仅补作者字段、许可证与来源说明，未改渲染代码；2.1.0 新增默认镜头角度设置，并修正初始视角被重置为平视的问题；2.1.1 预览图换成实机画面；2.1.2 打开 MSAA 并按 DPR 渲染；2.1.3 改用离屏 FXAA，压小方块和远处地形柱子的边缘闪烁；2.3.0 新增自动旋转水平角（开关、方向、速度）。
