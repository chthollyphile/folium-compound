# lite2d看板娘

面向 Folia（Folium 2）的通用 Live2D 模型加载器。它在应用窗口上显示一个可拖动的 Live2D 模型，悬停即可进入设置，可切换表情、调整参数、导入本地模型资源。界面采用 Folia 自身的设置面板风格：中性深色表面、紧凑圆角、细分隔线、橙色强调色，并跟随宿主提供的 `--folium-accent` 与主题明暗。

界面装饰不使用表情符号、贴纸、吉祥物或角色插画；只使用通用线性功能图标。模型外观完全来自用户提供的模型文件。

![lite2d看板娘界面预览](preview.png)

## 功能

- **内置预设**：直接使用提供的 `E:\furry\live2d\麦麦\` 模型文件。`麦麦.moc3`、纹理、物理、`麦麦.cdi3.json`、10 个 `.exp3.json` 以及 `motions/idle.motion3.json` 都随模组内嵌，运行时不会读取原路径。清单中原先未登记 idle 动作，构建时只补了指向该现有文件的 `Motions.Idle` 声明。
- **实时渲染**：随附官方 Live2D Cubism Core 5.1.0.0，使用 WebGL 渲染 1080×1080 的 `麦麦.moc3`（Moc3 v5）；同时支持常见的 Cubism 3–5 `.model3.json` / `.moc3` 模型。
- **默认位置与贴边**：首次出现在窗口右下角，距右侧 24px；100% 大小时，模型下缘约 6.4% 收出视口底边，让底部与屏幕边缘自然贴合。拖动后可放到任意位置，窗口缩放时按相对位置恢复。
- **悬停设置**：鼠标移到模型上，显示一个小型“设置”入口；点击它或右键模型打开设置面板。面板优先放在模型旁边而不是盖住模型，便于实时观察调整效果。
- **表情**：读取模型清单的 `FileReferences.Expressions`，只以文字列出资源中的原始名称，不添加任何表情符号或插画。再次点击当前项可清除表情。设置面板和模组设置页共用同一状态。
- **参数**：从 Cubism 动态读取参数的 ID、范围与默认值，并用模型的 `cdi3` 名称和分组生成可读列表。默认显示常用项，可按分组筛选或按名称、ID 搜索；改动即时生效，可单独恢复或全部重置。视线、头部角度等由鼠标跟随控制的参数保留给跟随逻辑，不出现在手动覆盖列表。
- **通用模型资源管理**：设置中的“模型”页始终列出内置预设；“导入模型文件夹”可添加任意本地 Live2D 模型。导入后自动设为当前模型，可切换到别的资源，也可两次点击移除本地资源。
- **拖动与鼠标跟随**：按住模型即可拖动，至少保留约 72px 在视口内，避免完全拖丢。开启鼠标跟随后，视线和头部持续平滑朝向指针所在方向；可调整跟随开关、大小（50%–160%）和不透明度（35%–100%）。
- **本地持久化**：外观/跟随/当前模型由 Folium 设置保存；位置、每个模型各自的表情与参数覆盖保存在模组的 `mod-data.json`；导入的模型 Blob 存在渲染器 IndexedDB（`lite2d-kanban`）中。全程没有上传或遥测。模组 id 为 `live2d`；为保留升级前的导入模型与工作区，内部存储名 `lite2d-kanban`、`lite2d.workspace.v1` 和界面品牌名 `lite2d看板娘` 保持不变。

## 安装

发布包位于 `D:\folia\dist\mods\live2d-1.0.1.zip`。压缩包顶层是 `live2d/`，可直接在 Folia 的模组管理中安装，或解压到：

```text
%APPDATA%\Folia\mods\live2d\
```

随后在 Folia 的「设置 → 模组」中启用 **lite2d看板娘**。本机 Folia 0.8.4 的实际安装目录中已部署并启用了相同构建。

要求：Folia 0.8.3 或更新版本，启用模组系统与社区模组。需要 WebGL（应用本身使用 Electron/Chromium）。

## 使用

1. 启动 Folia 后，模型显示在窗口右下角，底部略微超出视口边缘。
2. 移动鼠标，视线和头部会跟随指针。移动指针到模型上，右上角出现“设置”按钮；点击或右键模型打开面板。
3. **表情**页点击名称切换；设置面板与 Folia 模组设置页都可以操作。
4. **参数**页拖动滑杆实时调整。橙色高亮表示该项有手动覆盖值，右侧圆形箭头可恢复默认；顶部“重置参数”清除全部覆盖。“常用”之外还有按 `cdi3` 分组的条目，搜索支持中文名、英文 ID（例如 `Mouth`、`Eye`）。
5. **模型**页点击资源卡片切换模型；点击“导入模型文件夹”打开系统目录选择器；大小、不透明度、鼠标跟随与位置重置也在此页。
6. 按住模型拖动。按 `Esc`、点击面板关闭按钮或点击面板外可关闭设置。

### 导入自己的模型

请选择**完整模型文件夹**（例如包含 `麦麦.model3.json` 的那一层），而不是只选一个 JSON 文件。加载器会：

1. 递归查找 `.model3.json`，在同目录多个清单中优先选与文件夹同名的入口；找不到可用入口时给出具体原因。
2. 校验 `FileReferences.Moc` 与全部 `Textures` 是否存在，规范化相对路径，拒绝 `..`、绝对路径和盘符路径。缺失的物理、姿势、个别表情或动作会被跳过并给出提示，不影响必需资源完整的模型。
3. 只保存清单实际引用的文件：入口清单、Moc3、贴图、物理、姿势、CDI3、表情 `.exp3.json`、动作 `.motion3.json`。忽略音频、VTube 配置、插件文件和无关图片。
4. 保存至本机 IndexedDB，并立即切换到新模型。单个导入上限 256 MB。

支持 Cubism 3–5 的 `.model3.json`（`Version: 3`）。旧版 Cubism 2 `.model.json` 不支持；模型使用的 Moc3 版本不能高于随附 Core 支持的版本（v5）。所有资源只在本机处理，不发起网络请求。

## 界面风格

- 面板表面 `#1b1b1e`、卡片 `#262629`、正文 `#f4f4f5`、次级文字 `#a1a1aa`，配合细分隔线；浅色宿主主题有对应的中性浅色变量。
- 活动标签用宿主强调色下划线，与 Folia 设置页的标签栏一致；滑杆、开关、选中标记也取 `--folium-accent`（本机 Folia 主题为 `#ff7a45`）。
- 品牌标记是通用“图层”线性图标，模型条目使用相同通用图标，不展示任何内置插画、头像或表情符号。
- 表情页只显示模型清单中的文本名称；如果模型自带的表情名本身含符号，会原样显示，因为那是模型资源的一部分。

## 数据与权限

`mod.json` 为 Folium 2 模组，声明权限：

| 权限 | 用途 |
| --- | --- |
| `stageLayers` | 注册 `app.overlay` 层，把模型与设置面板显示到 Folia 应用窗口上 |
| `filesystem.data` | 通过 `folium.storage` 保存位置、表情、参数和当前模型设置 |

没有 main 进程、没有网络权限、没有密钥、没有原生二进制依赖。导入模型通过浏览器标准 File API 与 IndexedDB 完成。渲染器从 `folia-mod://live2d/*.mjs` 加载，模型与运行时都编码在随包的 `.mjs` 中，因此不需要额外协议或放宽媒体访问。

持久化键：

- Folium 设置：`modelId`、`sizePct`、`opacityPct`、`followMouse`。
- 模组数据文件 `lite2d.workspace.v1`：`position: { rx, ry }` 与 `models[modelId]: { expression, params }`。
- IndexedDB `lite2d-kanban`：`models` 元数据；`files` Blob 记录（`modelId/path/data`）。

## 工程结构

```text
live2d/
├─ mod.json                    Folium 清单（id: live2d，版本 1.0.1）
├─ client.mjs                  构建产物：界面、状态、导入器
├─ runtime.mjs                 构建产物：PixiJS 6.5.10 + pixi-live2d-display 0.4.0 + Cubism Core 5.1
├─ preset-maimai.mjs           构建产物：麦麦原始文件的 base64 模块
├─ preview.png                 预览图
├─ src/
│  ├─ main.js                  activate、注册 settingsSections / stageLayers
│  ├─ companion.js             共享状态、持久化、模型/表情/参数命令
│  ├─ overlay.js               悬浮层、拖放、鼠标跟随、面板定位
│  ├─ inspector.js             表情 / 参数 / 模型三个标签页
│  ├─ styles.js                宿主题风格的 Shadow DOM 样式
│  ├─ icons.js                 通用线性功能图标
│  ├─ renderer.js              Live2D/Pixi 适配、Blob 生命周期、覆盖值
│  ├─ model-source.js          model3 校验、依赖裁剪、路径与目录选择
│  ├─ library.js               IndexedDB 模型仓库
│  ├─ preset-source.js         内置预设解码与装载
│  └─ core.js                  几何、参数目录、位置归一化等纯函数
├─ assets/presets/maimai/      用户提供的预设原始文件副本
├─ vendor/                     官方 Cubism Core 原件与仅增加 export 的 ESM 副本
├─ tools/                      build / check / package 脚本
└─ test/                       node --test 单元测试
```

### 构建与验证

```powershell
cd D:\folia\lite2d
npm install
npm run build       # 重新生成运行时、预设模块、src 侧镜像与 client.mjs
npm test            # 纯函数、模型校验、预设字节哈希测试
npm run package     # 生成 release/live2d 与 dist/mods/live2d-1.0.1.zip
```

`npm run build` 后三个输出文件是确定性的；`src/preset-maimai.mjs` 是供 Node 测试直接 import 的生成镜像，运行时使用的是根目录版本。`tools/package.mjs` 只把发布所需文件放进压缩包，不包含 `node_modules`、测试截图或开发脚本。

Folia 官方校验器也对发布目录运行过：`node dev/folium/check.mjs D:\folia\lite2d\release\live2d`（在 `folia-major` 工作区）。未签名的自开发模组会显示为“未验证”，这是 Folium 的正常提示。

### 实现要点

- **始终看向指针**：`FocusController.focus(x, y)` 接收相对面部的归一化向量；`gazeVector` 以模型眼睛位置为锚点，让小幅移动产生平缓偏移，窗口远角达到满偏。`live2d` 库把该向量加到眼球、头部和身体 X 旋转参数。修改其他参数不会覆盖这些控制项。
- **参数覆盖的时机**：在 `internalModel` 的 `beforeModelUpdate` 事件里写入手动值，此时动作、表情、眨眼、呼吸与物理都已经计算完成，因此覆盖值能在渲染前稳定生效；清除覆盖后下一帧自动回到模型自身行为。
- **贴边位置**：默认位置由模型实际缩放后的高度计算，底部收出 `max(10px, round(height × 0.064))`。根层用 `overflow: clip` 而不是 `hidden`，避免聚焦/滚动把隐藏滚动容器整体上推而抵消贴边。
- **拖动与响应式**：位置以 `(rx, ry)` 存在允许的移动范围内；窗口大小或模型比例改变时按比例恢复，拖到右下角后保持靠右、靠下。面板用 `offsetWidth/offsetHeight` 布局，并优先放在模型左侧或右侧空位。
- **释放资源**：切换模型时撤销全部 Blob URL、销毁旧纹理和模型、重建舞台；卸载模组时注销订阅和全局监听。模型加载使用代次令牌丢弃过期结果。

## 已知边界

- 只支持 Cubism 3–5 的 `model3.json`；Cubism 2 和仅含 `.moc` 的旧资源不在范围内。
- 只导入/播放模型资源，不导入动作音频；`.motion3.json` 中引用的声音会被忽略，音频文件也不会复制。idle 动作随模型启用，其他动作可在资源的 Motions 声明中保留供库按需加载，本模组界面只暴露表情和参数，不提供动作列表按钮。
- 表情与参数的展示名称来自模型清单和 `cdi3`；某些模型导出的名称可能是占位符或重复项，此时仍可使用参数 ID 与滑杆调节。
- 导入模型保存于 Folia 渲染器的 IndexedDB。清除应用站点数据/重装应用会导致本地导入的模型需要重新导入；内置预设不受影响。
- 已签名认证仅影响 Folia 的签名标识；本模组未提交官方签名。

第三方组件与模型素材的归属和许可见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
