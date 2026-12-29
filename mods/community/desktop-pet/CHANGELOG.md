# 更新日志

本文件记录「桌面宠物」模组的版本变更；当前最新版本为 **0.9.12**（晚启用节拍采样兜底修复）。本次修复解决桌宠在 Folia 建好播放音频图之后才启用 / 重载时，节拍小柱与节拍律动一直不显示的问题；模组市场提交 issue #487 的版本字段更新为 `v0.9.12` 后等待 CI 复查。

## 0.9.12 晚启用节拍采样兜底修复（2026-12-28）

- **问题与根因**：Folia 在首次 `audio.play()` 成功后才创建 `AudioContext` 与播放链 `AnalyserNode`（2048 / smoothing 0.6）并 `connect(destination)`；`client.mjs` 的节拍采样原先进仅靠包一层 `AudioNode.prototype.connect` 捕获该连接。若桌宠在 Folia 已经开始播放之后才启用、重载或重新启用，钩子安装晚于建图，`analysers` 集合一直为空，没有 `beat-frame` 上报，主进程 `beatEngine` 不活跃，迷你播放器节拍小柱和节拍律动因此隐藏。
- **兜底采样**：`client.mjs` 的 `installBeatTap()` 在原生分析器为空时，周期性发现本页正在播放的 Folia `<audio>`（未暂停 / 未结束、`readyState >= 2`、时长不少于 5 秒以排除短提示音），通过 `captureStream() → MediaStreamAudioSourceNode → AnalyserNode` 接入独立 `AudioContext` 采样，复用原有频段 / RMS 计算与 `beat-frame` 上报。分析器只读、不连接 `destination`，不会重复播放 Folia 音频；不访问麦克风、不新增权限、不联网。
- **生命周期与降级**：暂停、结束、音轨结束或元素移除时立即停止对应捕获；单次最多保留 6 路活跃声部；若兜底 `AudioContext` 被自动播放策略挂起，在下次指针 / 键盘操作时尝试恢复；环境不支持 `captureStream` 时安全降级为空帧。原生播放图的 `AnalyserNode` 一旦出现（宿主重建音频图或新播放图连接），立即释放全部 `captureStream` 兜底并关闭兜底 `AudioContext`，避免双份采样；桌宠卸载时停止全部音轨、断开 source、关闭上下文、移除事件监听并还原原型钩子。
- **测试**：`test/beat-tap-audio-graph.test.cjs` 新增 4 项测试（晚启用兜底采样上报非零节拍帧、原生图恢复后释放兜底并在断开后重新接管、只采样当前活跃长音频并忽略暂停声部 / 短提示音、不支持 `captureStream` 时安全降级）；全量 **219/219 通过**，运行时脚本 `node --check` 通过。
- **真机验证**：本机 Folia 0.8.4 播放中禁用再启用 v0.9.12（钩子晚于建图）：`nativeAnalysers=0`、`fallbackAnalysers=1`、`fallbackBackend=audio-capture-stream`，采样帧 / 上报 / 节拍计数持续增长且 `lastError` 为空；迷你播放器 `beat.active=true`、节拍频谱激活，截图确认底部节拍小柱恢复显示。

## 0.9.11 正式发布复审修复（2026-12-28）

- **IPC 生命周期**：`main.cjs` 停用时同步移除 `desktop-pet:get-cover` 处理器，与相邻的状态 / 皮肤处理器清理保持一致，避免同一进程内再次启用时 Electron 拒绝重复注册；`test/vinyl-cover.test.cjs` 新增不重启 Folia 连续启停两次并从封面缓存读取当前封面的真实主进程回归测试。
- **封面请求范围**：新增 `lib/cover-url.cjs` 白名单模块：歌曲详情仅允许 `https://music.163.com`，封面图片仅允许 `*.126.net` HTTPS；拒绝非声明域名、主机后缀混淆、URL 凭据、非标准端口、URL 片段与非法协议，`http://*.126.net` 校验主机后升级为 HTTPS。`lib/state.cjs` 优先读取宿主快照中的合规封面地址；`lib/cover-art.cjs` 所有请求改为 `redirect: 'manual'`，任何 3xx 跳转一律取消响应并拒绝。
- **流式大小限制**：`lib/cover-art.cjs` 对详情 JSON（256 KiB）与封面图片（3 MiB）先检查 `Content-Length` 声明，超限在读取正文前取消；再通过 `ReadableStream` 分块累计实际字节数，超限立即 `reader.cancel()` 并中止请求，不再在完整读入主进程后才检查大小；缺少 `Content-Length` 的响应同样受流式上限约束。
- **验证**：`test/cover-art.test.cjs`、`test/state.test.cjs`、`test/vinyl-cover.test.cjs` 覆盖非声明域名、后缀混淆、跨域 302、缺少 Content-Length 超限、声明超限与连续启停；全量 **215/215 通过**，运行时脚本 `node --check` 通过。

## 0.9.10 关闭到托盘 / 托盘恢复修复批（2026-12-27，版本号不变，仅本机版）

- **问题排查**：实测 Folia 标题栏关闭按钮走 `CLOSE_TO_TRAY` → `hideMainWindow()`，主窗口隐藏到托盘但音频元素继续播放、节拍采样保持约 20Hz；没有发现关闭动作本身会停音或停节拍。真正会导致“桌宠在、但迷你播放器和节拍柱都不见了”的是 `playbackControlsMode=always` 仍要求桌宠窗口可见：一旦 `config.visible=false`（隐藏桌宠或异常关闭持久化），迷你播放器会被连带隐藏；另外 `focusMainWindow()` 未排除迷你播放器窗口，从托盘 / 双击桌宠 / 迷你播放器封面恢复主窗口时可能聚焦错窗口。
- **隐藏桌宠时迷你播放器同步隐藏**：`isControlsAvailable()` 恢复以桌宠可见性、`locked` 与总开关为门槛，`always` 常显模式只负责不按悬浮 / 播放状态自动淡出，不再绕过桌宠可见性；`applyPatch` 在隐藏桌宠时无条件立即隐藏迷你播放器与节拍柱，重新显示桌宠后再恢复。Folia 关闭到托盘时桌宠仍可见，因此常显迷你播放器仍保留。
- **托盘恢复可靠性**：`focusMainWindow()` 用 `isOwnWindow()` 排除桌宠、设置中心、歌词、迷你播放器等全部自有窗口，并优先按窗口面积选择 Folia 主窗口；Folia 主窗口 `show` / `restore` 时立即重新同步迷你播放器并写入 `folia window show|hide|minimize|restore` 生命周期日志，便于追踪托盘事件。
- **防止意外关闭永久隐藏桌宠**：桌宠窗口 `close` 事件不再写 `config.visible=false` / `hidePlaybackControls` / `persistConfig()`，只记录 `unexpected pet window close ignored` 并阻止关闭，避免异常关闭请求把桌宠和迷你播放器一起持久化隐藏到下次启动。
- **验证**：`test/tray-close-recovery.test.cjs` 更新为“隐藏桌宠 → 常显播放器也隐藏”，全量 **209/209 通过**；本机 Folia 0.8.4 真机验证：隐藏 / 重新显示桌宠时迷你播放器同步隐藏 / 恢复，关闭 Folia 主窗口到托盘后桌宠、迷你播放器与节拍柱保持可见。

## 0.9.10 P1/P2 新能力批（2026-12-27，版本号不变，仅本机版）

- **迷你播放器音量**：右下角新增喇叭按钮（点击静音 / 恢复）、悬停或聚焦向左展开滑条、滚轮 ±5%，与 Folia 自带音量条 / 系统媒体键双向同步（`playback.volumeChanged` → `playback-volume-sync`）；不新增权限，不写模组配置。
- **下一首预告与播放队列**：顶部信息区第三行显示下一首（歌名 — 歌手），点击 / 右键「播放队列…」打开队列浮层，可刷新、查看当前项并点击切歌（`pet-queue` / `queue-action-result`）；兼容队列、FM、舞台模式与空 / 加载 / 超时 / 错误状态，与歌单面板互斥，Esc / 失焦关闭。`getQueue({ limit: 80 })` 返回居中窗口；Folia 的 `playQueueItem(index, expectedRef?)` 第二参数是「预期歌曲 ref」而非队列 version，点歌只传 `index`，并根据 `getQueue` 快照区分舞台模式（`stage`）、队列更新（`queue-changed`）与非法下标。
- **单曲歌词分享卡片**：顶部下载按钮或右键「生成歌词卡片…」用 canvas 生成 1080×1440 PNG（封面取色渐变、模糊封面、歌名歌手、当前歌词、陪伴天数、底部频谱），经 `desktop-controls:export-song-card` 由主进程校验 PNG 魔数 / 大小后弹出另存对话框（默认系统图片目录，文件名「桌宠歌词卡片-歌名-日期.png」）。
- **频谱样式与主题配色**：`playbackControlsSpectrum`（bars 密排柱 / mirror 镜像 / wave 波形）与 `playbackControlsPalette`（auto / amber / mint / sky / rose / violet）；主题色覆盖图标高亮、进度条、频谱与底光，`auto` 继续跟随封面取色与歌曲氛围，歌词卡片仍优先封面取色。设置中心新增两行下拉，共 27 项配置；`mod.json`、README、MARKET 同步。
- **验证**：新增 `test/playback-controls-p1-p2.test.cjs`（6 项），全量 **205/205 通过**；`_research/verify_p1_p2_runtime.cjs` 在 Edge 无头中用真实 controls 页面 + 模拟宿主跑通音量滑条 / 静音、下一首文案、队列打开 / 点歌 / Esc 关闭、歌词卡片 PNG（约 1.88 MB base64）与 toast、wave / mirror 频谱与 rose / auto 配色切换，并输出界面与卡片截图。已在真实 Folia 0.8.4 / Electron 真机验证：音量滑条 35% / 静音 / 恢复与 100% 回读、队列浮层读取 205 首并显示第 191 首、点歌切到第 192 首再切回第 191 首、Esc 关闭、真实另存对话框导出 1080×1440 PNG（约 1.47 MB，封面 / 歌词 / 陪伴第 6 天渲染正常）、非法 PNG IPC 校验。尚未提交 Git / 推送 / 更新上架 Issue。

## 0.9.10 歌词尺寸修复批（2026-12-27，版本号不变，仅本机版）

- **问题与修复**：迷你播放器 / 桌宠连续改变尺寸或贴边换边后歌词浮窗未及时重排而消失；`main.cjs` 在 resize 时立即重排歌词并调整辅助窗口层级（`bubbleWin.moveTop()`），`pet.js` 退出休息态时按顺序恢复歌词，`lib/playback-controls.cjs` 避让逻辑改为最小重叠；新增 `test/lyric-resize.test.cjs`。
- **简介精简**：`mod.json` 与 `MARKET.md` 的模组说明同步为 490 字符精简版（五段结构、听歌要点分条，保留现有功能细节），修正文件中的测试基线为 199。
- **验证**：全量测试 **199/199 通过**；已同步本机 Folia 0.8.4 真机验证（连续尺寸切换、贴边换边、休息态退出 0.5 秒后恢复歌词），验证后恢复默认配置 `size=100 / position=(8,0)` 并关闭调试端口。

## 0.9.10 上架收尾批（2026-12-26，版本号不变，仅本机版）

- **市场预览图重做**：`assets/preview.jpg` 更新为 1280×720 JPEG（约 100 KB），使用本机 Folia 0.8.4 实机素材展示 3D 噜噜持整圆封面盘、桌宠设置中心（25 项设置）与自由拉伸迷你播放器（暗色玻璃、密集节拍频谱、常显图钉、收藏到歌单）；移除旧图中的小核同学、噜噜 2D、3D 回退、天气换装与旧版播放器文案。
- **文档清理**：README 移除“天气换装”“Folia 设置页”过期说明，并把测试命令改为 `node --test test/*.test.cjs`（避免扫描本地 `_backup/_research`）；MARKET 更新预览图体积、运行时文件口径与检查清单（公开仓库已创建，推送待认证；实机截图已准备，按约定暂不上架）。
- **发布材料**：整理 Folia 0.8.4 模组页、桌宠设置中心与迷你播放器三张实机运行截图到发布目录 `desktop-pet-v0.9.10-screenshots`；按最新运行时文件（47 个、约 1.6 MB）重新生成 `desktop-pet-v0.9.10.zip`。
- **验证**：全量测试 **196/196 通过**；31 个运行时脚本 `node --check` 全部通过。

## 0.9.10 形象精简批（2026-12-26，版本号不变，仅本机版）

- **删除小核同学**：移除 `pet3d/xiaohe-model.js`、`skins/xiaohe/`、`Pet3DXiaohe` 模型接线、小核台词 / `wink` / `persona` / 动作 `expr` 通道、右键「和小核互动」、设置中心 3D 开关与 `xiaohe3d` 配置；默认形象改为噜噜。
- **删除噜噜 2D 形态**：移除 `skins/lulu/` 四态透明 PNG、渲染层 `SKIN_ASSETS` 2D 映射与回退逻辑、`lulu3d` 配置及设置中心「噜噜 3D 形象」开关；噜噜固定实时 3D，WebGL / 初始化失败时在桌宠底部显示「3D 加载失败 · 点击重试」，不再回退 2D。
- **配置迁移**：旧配置 `skin: "xiaohe"` 自动迁移为 `lulu`，`lulu3d / xiaohe3d` 字段读取与保存时自动丢弃；已有自定义形象（含此前复制出的副本）保持可用，自定义形象继续 2D 渲染并保留单图 / 四态导入、改名、复制、删除、设为当前；形象管理不再提供「复制内置形象」。
- **设置与文档**：设置中心配置由 27 项精简为 25 项；同步 `mod.json`、`README.md`、`MARKET.md`、`pet.html / pet.css / pet.js / manager.html / manager.css / manager.js` 文案与预览占位。
- **验证**：全部运行时脚本 `node --check` 通过；更新并新增 `test/xiaohe-removal.test.cjs`、迁移与自定义形象回归，全量测试 **196/196 通过**；同步本机 Folia 0.8.4 真机验证：3D 噜噜正常渲染、`Pet3DXiaohe` 不存在、设置中心 25 项、旧配置 `lulu3d/xiaohe3d` 已清除、旧 `skin` 迁移为 `lulu`，并实测自定义单图形象可切换 2D/复制/改名/删除后回到 3D 噜噜。

## 0.9.10 精简批（2026-12-26，版本号不变，仅本机版）

- **精简 ②：移除成长等级、经验值与点击次数**：保留情感化的「陪伴第 N 天」；`growth.json` 升级为 v2，仅保存 `lastSeenDate / companionDays`，旧存档中的 `exp / level / interactions / createdAt` 在读取时自动丢弃，陪伴天数继续按本地自然日累计（跨午夜 60 秒定时检查保留）。
- **清理入口与数据链路**：删除 `client.mjs` 的 `pet-growth` 命令；删除桌宠点击与双击上报 `pet-click`、主进程 `growth-summary` / `recordGrowth` / `lastClickProgressAt` 与广播载荷里的 `growth` 字段；右键菜单顶部改为显示 `形象 · 陪伴第 N 天`；听歌周报的 `companionDays` 保持兼容。
- **文档与测试**：同步 `mod.json` 简介（改为「陪伴天数」）、README、MARKET；重写 `test/growth.test.cjs` 覆盖旧存档迁移、损坏备份、原子写入与跨日累计；更新 `test/manifest.test.cjs` 与右键菜单测试。
- **验证**：`node --check` 通过，全量测试 **195/195 通过**；部署本机 Folia 0.8.4 后日志记录 `activate version=0.9.10`、页面 / 歌词 / 迷你播放器均 `did-finish-load`，无报错；本机 `growth.json` 由 v1 自动迁移为 `{"version":2,"lastSeenDate":"2026-12-26","companionDays":5}`，原有陪伴 5 天保留，`exp / createdAt / interactions` 已移除。

## 0.9.10 P1 新能力与精简批（2026-12-26，版本号不变，仅本机版）

- **播放模式切换**：迷你播放器新增循环按钮、右键播放控制子菜单与命令 `pet-playback-loop`，在「顺序播放 → 列表循环 → 单曲循环」间循环；通过 Folia `playback.getLoopMode / setLoopMode` 双向同步 `playback.loopModeChanged`，主进程 `playback-loop-sync` 回写状态，失败时 toast 提示原因。
- **红心收藏状态同步（回归保留）**：用户已在 Folia 侧切换收藏时继续通过 `playback.likeChanged → playback-like-sync` 同步红心，450ms 后重查校准。
- **全屏自动隐藏迷你播放器**：主进程监听 Folia 非辅助窗口的 `enter-full-screen / leave-full-screen` 与 `enter-html-full-screen / leave-html-full-screen`；进入全屏立即隐藏并禁止自动/悬停显示，退出全屏按当前显示时机恢复；自身辅助窗口按引用排除。
- **精简 ①：移除天气联动换装**：删除 `lib/weather.cjs`、`weatherLink` 配置、`pet3d/outfits.js` 天气池与偏好函数，自动轮换固定为完整 10 套洗牌轮换，旧配置字段自动丢弃。
- **精简 ③：移除今日已听 / 切歌提示 / 听歌里程碑**：删除 `lib/listening-milestones.cjs`、`listeningMilestones` 配置、迷你播放器进度环 / 今日已听提示 / 切歌提示节点与样式、桌宠里程碑台词分支；听歌统计与周报保留。
- **精简 ⑤：设置来源去重**：移除 Folia 客户端设置页整段注册与 `PATCH_KEYS / apply-settings / get-config / pet-config / pushConfigToClient` 同步链路；桌宠设置中心成为唯一设置来源（27 项）；右键菜单重写为高频快捷动作（设置中心、周报、播放控制、互动、穿透、置顶、大小、重置位置、隐藏）。同步更新 `mod.json` 简介、README、MARKET 与相关提示文案。
- **修复**：`controls.js` 的 `showToast` 恢复写入 `toastTextEl.textContent`；`htmlFullscreenWindows` 改为可 `clear()` 的 `Set`。
- **验证**：`node --check` 通过；更新受影响测试并重写迷你播放器回归测试，全量测试 **194/194 通过**；真机 Folia 0.8.4 验证结果见部署记录。
## 0.9.10 封面与整圆盘批（2026-12-26，版本号不变，仅本机版）

- **迷你播放器封面与顶部区域放大**：左侧圆形歌曲封面由 30px 放大到 44px（占位音符图标同步 15px → 22px），歌名 / 歌手所在的 `.now-row` 上半区由 30px 加高到 44px；默认窗口与最小高度由 78px 调整为 90px（`360×90`，可拉伸范围 `320×90–720×260`），底部节拍带避让基准 `BEAT_BOTTOM_INSET` 76 → 88、最高高度 184 → 172px，CSS `clamp(5px, calc(100vh - 88px), 172px)` 同步；歌单面板展开时控制胶囊由 72px 调整为 84px，toast / 提示卡 / 切歌提示垂直中心由 39 / 36px 调整为 45 / 42px。已有自定义尺寸不被强制改写（379×139 布局正常，节拍带 52px）。
- **3D 噜噜手持整圆封面盘**：移除黑胶圆柱体、黑胶纹路贴图、中心小贴纸、暗槽金环、轴孔与固定反光贴片；改为单个与盘面同半径的 `CircleGeometry(VINYL_RADIUS, 96)` 圆形封面网格（`vinylCover` / `vinylCoverMaterial`），整张当前歌曲封面铺满整个圆面、无黑边，布局与迷你播放器圆形封面一致；无封面 / 加载失败时整圆显示亮色渐变 + 深色双音符占位（无外圈描边）。保留半径 0.4、右手握持小爪与淡投影、18 秒 / 圈顺时针旋转、暂停定格及系统「减少动态效果」停转；设置中心、Folia 设置页、README、MARKET、mod.json 文案同步更新。
- **验证**：全量测试 **206/206 通过**；部署本机 Folia 0.8.4 实测：自定义 379×139 下 `.now-row` / `.cover-slot` / `.cover-btn` 均为 44×44、节拍带 52px；双击右下角恢复默认后高度 90px、控制胶囊约 85px、节拍带 5px；歌单面板展开时控制胶囊 84px、封面保持 44px；3D 噜噜当前歌曲封面 `status:"ready"`、`spinSpeedDegPerSec:-20`，圆形盘面整圆铺满封面且无黑边。

## 0.9.10 优化批（2026-12-26，版本号不变，仅本机版）

- **3D 噜噜小表情避让黑胶**：仅对 `.stage.is-3d.skin-lulu .pet-emote` 把临时动作表情移到左上角（`top:22%; left:6%; transform-origin:20% 100%`），不再遮挡右手黑胶唱片；2D 形象、小核与其他皮肤保持原样。
- **黑胶旋转遵循「减少动态效果」**：`pet3d/lulu-model.js` 读取已有 `pose.reducedMotion`，开启系统减少动态效果时黑胶旋转权重置 0 并定格，与迷你播放器封面停转行为一致；不新增配置项，设置中心保持 29 项。
- **补齐恢复默认入口**：设置中心顶部新增「恢复默认」（点击后变「再点一次确认恢复」，4 秒内二次点击生效；等待待保存队列结束后调用 `manager:reset-settings`，保留当前形象与窗口位置，重置其余设置与迷你播放器自定义尺寸）；桌宠右键菜单新增「重置位置到右下角」；迷你播放器右键菜单提供「恢复默认尺寸」与「桌宠设置中心…」。
- **迷你播放器首次拉伸提示与高亮**：首次看到控制条时提示「拖动边角调大小 · 双击右下角复原 · 滚轮 ±5 秒」（新提示标记 `controls-tip-v2`）；拖动缩放时高亮控制条描边并常显右下角拖拽角标；设置中心与 Folia 设置页同步拉伸 / 双击或右键恢复默认 / 黑胶与减少动态效果说明。
- **高频定时器按需启停**：`main.cjs` 的视线跟随（100ms）、散步检查（250ms）、播放控制条轮询（80ms）不再常驻，改由 `syncAuxTimers()` 按当前形象、窗口可见性、散步开关 / 歇息 / 设置中心状态、播放条模式与就绪状态按需启停，并在 `broadcast`、控制条加载 / 关闭 / 崩溃、设置中心关闭等时机重新同步。
- **拆分 `main.cjs`**：抽出 `main/cover-sync.cjs`（封面缓存状态机与推送）、`main/manager-ipc.cjs`（形象管理与听歌周报导出等设置中心 IPC）、`main/context-menu.cjs`（桌宠右键菜单模板）；`main.cjs` 保留窗口、设置读写、封面薄封装与回调注入，主入口净减少约 50 行（同时新增本批功能）。
- **验证**：新增 `test/optimizations-1-6.test.cjs`（7 项静态 / 行为回归），并更新受拆分影响的测试读取范围；全量 **206/206 通过**，本机 Folia 0.8.4 部署验证。

## 0.9.10 — 2026-12-25 歌单收藏结果本地 toast 提示

- **问题**：收藏歌曲到歌单成功后，之前只有主进程发出的 feedback 被渲染层写进屏幕阅读器文本 `#controlsLive` 与按钮 `title` / `aria-label`，画面上没有可见提示；同时 client 里调用的宿主 `folium.ui.toast` 在当前 Folia 上并不显示，导致用户感觉收藏后没有任何反馈。
- **修复**：悬浮迷你播放器窗口新增本地 toast `#controlsToast`（`role="status"`、`aria-live="polite"`），叠在控制条中央显示 2.6～3 秒：成功绿色对勾「已收藏到「歌单名」」，重复收藏黄色信息图标「这首歌已经在「歌单名」里了」，失败红色感叹号显示具体中文原因；提示期间通过 `sendInteraction(true)` 保持控制条可见，结束后自动隐藏并释放交互保持。toast 使用独立深色玻璃底，在暗色玻璃 / 轻透玻璃 / 透明三档外观下都清晰可见，不依赖宿主 `ui.toast`。
- **数据流**：`main.cjs` 的 `sendPlaylistFeedback(ok, message, tone)` 透传 `tone`（`success / info / error`），重复收藏以 `info` 上报；`client.mjs` 移除歌单成功时的宿主 `toast()` 调用，避免出现重复提示或静默无提示。
- **验证**：新增 `test/playback-controls.test.cjs` 的 0.9.10 toast 结构 / 样式 / 数据流断言；更新 `test/manifest.test.cjs`、`test/listening-stats.test.cjs`、`test/roam.test.cjs` 版本断言；`node --check` 通过，全量 **168/168 通过**；部署本机 Folia 0.8.4 后在真实歌单面板触发收藏并检查迷你播放器内 toast 可见。

### 0.9.10 上架准备补丁（2026-12-25）

- **设置同步**：`client.mjs` 的 `PATCH_KEYS` 补齐 `petNickname`、`doubleClickAction`，与设置中心 29 项配置完全一致；`manager.js` 的待保存键改为序号映射，连续修改同一项时旧响应不再把新值覆盖回去。
- **歌单反馈与稳定性**：歌单添加失败的全部路径（RPC 未就绪、发送失败、超时、远端失败）统一弹出错误 toast；`probePlaylistCapability` 上报失败时不再误清重探定时器；歌单面板打开期间播放控制条不再自动隐藏。
- **辅助窗口崩溃恢复**：设置中心 / 迷你播放器 / 歌词浮窗渲染进程崩溃后 60 秒内最多自动重载 2 次；歌词浮窗重载前先隐藏并停止节拍推送；退出时清理全部重载定时器与 `desktop-controls:interaction` 监听，并落盘尚未保存的窗口位置。
- **渲染与文案**：内置 3D 形象切换时会复位 3D 初始化失败标记并重新尝试；天气请求 UA 更新为 `desktop-pet/0.9.10`；设置页、设置中心与命令说明同步天气联网范围、固定节拍散步（含听歌 / 暂停触发与恢复静止时长）等实际行为。
- **上架材料**：重写 `mod.json` 描述（口径精简为当前功能，新增 `repository` / `bugs`，移除过时版本历史与旧功能文案）；新增 `vendor/three.LICENSE.txt`（Three.js r171 MIT）；重做 1280×720 市场预览图 `assets/preview.jpg`。
- **文档**：重写 `README.md` 与 `MARKET.md`（完整提交表单文案、权限与联网隐私说明、上架检查清单、后续更新流程）；清理 `skins/lulu/skin.json` 与本文件中「仅本地使用 / 暂未提交模组市场」等过期表述。
- **迷你播放器左右铺满对齐**：底部模式下有可见歌词浮窗时，播放器左边界对齐「桌宠 + 歌词」联合区域最左侧、右边界对齐最右侧（噜噜在左、歌词在右时：左缘与噜噜最左对齐，右缘与歌词最右对齐，宽度随歌词宽度变化；歌词在左时反过来），歌词关闭或隐藏时回到 300 宽并以桌宠居中；固定左侧 / 右侧、贴底换侧避让、歌单面板展开保持同一左边界与宽度（仍受屏幕工作区边界夹取）。
- **验证**：`test/playback-controls.test.cjs` 覆盖左右边界对齐、无歌词回退、窄屏宽度收缩、贴底避让与面板锚点；`node --check` 通过，全量 **181/181 通过**；部署本机 Folia 0.8.4 实测：桌宠 x=471~571、歌词 x=550~846 → 播放器 x=471、宽 376、右边界 847（1px 为透明窗口边框取整）；歌词关闭回到 x=372、宽 300；字号 14 时 x=471、宽 298、右边界 769 对齐歌词右边界 768，字号 20 恢复宽 376；歌单面板展开保持 x=381、宽 375，闭合恢复高 78。
- **迷你播放器增强（版本号仍为 0.9.10）**：① 关闭侧边歌词浮窗且正在播放时，第二行用 `♪ 当前歌词` 单行兜底并暂时收起氛围标签；② 封面播放时缓慢旋转（暂停定格），并采样封面主色设置 `--cover-color / --cover-glow`、底部 2px 光带与胶囊柔光；③ 点击时间标签在「已播 / 剩余 / 总时长」间切换并记住选择，进度条鼠标滚轮快进 / 快退 5 秒；④ 歌名旁新增 3 根节拍小柱，复用旁路节拍引擎每 60ms 推送的数据，不读取麦克风；⑤ 悬停 / 聚焦封面或时长显示「今日已听」胶囊，点击打开设置中心听歌陪伴页；⑥ 双击封面轮换触发桌宠摇摆 / 比心 / 冒音符（单击延迟 420ms 区分双击），切歌时控制条内短暂提示新歌名；⑦ 连续听歌满 30 / 60 分钟触发里程碑：封面外圈进度环（60 分钟满环）庆祝 + 桌宠偶尔冒一句台词，设置中心新增 `listeningMilestones` 开关（第 29 项）。新增 `lib/listening-milestones.cjs` 与 `test/playback-controls-1-7.test.cjs`，全量 **187/187 通过**。部署本机 Folia 0.8.4 实测：时间标签在 `0:35 / 5:47 → -5:12 → 5:47 → 0:35 / 5:47` 间循环并写入本地偏好，进度条滚轮 +5 秒使播放位置 35.9s → 40.9s 且真实回读 41.7s；悬停封面出现「今日已听 17 小时 · 82 首」，点击打开设置中心听歌陪伴页并看到里程碑开关（第 29 项）；双击封面桌宠执行 `wiggle` 并冒出 `♪`，自然切歌时切歌提示记录「新歌 · 下坠 (Live) · 汪峰」；连续听歌 72 秒后封面进度环出现（7.2deg 弧）；临时关闭歌词浮窗时第二行显示 `♪ 词：林夕` 并收起氛围标签，恢复配置后还原歌手与氛围标签；播放时封面旋转 `animationPlayState=running`、取色 `#8b8d86` 且底光带 `opacity=0.9`。真机验证还发现并修复了 `controls.js` 缺少 `inlineLyricActive` 定义导致的渲染层异常。
- **迷你播放器交互打磨（版本号仍为 0.9.10）**：① 去掉封面按钮与时长标签（以及自定义提示自身）的原生 `title`，统一为一张按场景切换说明的多行提示卡：封面显示「今日已听统计 + 单击打开 Folia · 双击让桌宠回应 + 点击查看听歌陪伴」，时长显示「今日已听统计 + 点击切换：已播 / 剩余 / 总时长 + 滚轮快退 / 快进 5 秒 + 点击查看听歌陪伴」，点击仍打开设置中心听歌陪伴页，无障碍说明改放 `aria-label / aria-description`；② 节拍小柱从歌名行移出，改为 7 根 `<i>` 横跨整个迷你播放器胶囊底部（`left / right: 16px; bottom: 3px`），从封面取色基线向上按 7 组错落权重律动，暂停 / 停止隐藏，透明外观降低存在感；③ 时长标签改为带底色与描边的可点击胶囊并增加按压回弹；进度条滚轮方向翻转为「向上快进 +5 秒、向下快退 5 秒」；首次播放且控制条可见时展示一次 info toast「点击时间切换显示 · 进度条滚轮快退 / 快进 5 秒」（本地记录 `desktop-pet:time-tip-shown`）。验证：`node --check` 通过，全量 **187/187 通过**；部署本机 Folia 0.8.4 实测：封面与时长均无 `title` 属性，封面提示 159×48、时长提示 155×61 且完全落在 359×71 胶囊内，离开后约 0.86 秒完全隐藏；7 根小柱位于 y=72–76、进度条 / 按钮底部 y=71，无重叠，播放时 7 组 scale 0.20–0.27 错落；滚轮向上（`deltaY=-100`）位置 41.79 → 46.80（+5.01 秒），向下（`deltaY=+100`）46.80 → 42.22（−4.58 秒）；首次显示 toast 文本与 info 语气正确并自动隐藏，本地标记写入后不再重复弹出。
- **底部节拍小柱重做（版本号仍为 0.9.10）**：无歌词时默认宽度由 300 调整为 360（高度保持 78），有歌词底部对齐时仍按「桌宠 + 歌词」联合跨度并夹取工作区；底部节拍带由 7 根分散柱改为 **96 根密排细柱**（1px 间隙、最宽 2px、窄宽度下自动收缩），组成约 2 秒周期的三层连续波形并叠加 `level / bass / pulse` 律动，暂停隐藏、透明外观降低存在感，继续只复用旁路节拍数据。验证：更新 `test/playback-controls*.test.cjs` 与 `mod.json / README / MARKET` 文案，全量 **187/187 通过**；部署本机 Folia 0.8.4 实测：有歌词时窗口 376×79（CSS 像素），胶囊 370×73.2、节拍带 x=19 / y=68.2 / 宽 338 / 高 5，96 根柱密排约 2px 宽 / 1.5px 间隙，播放《倒带》时 `beatBarsActive=true`、`beatBarCount=96`、`beatPhase=5.02`、柱高比例 0.31–0.67 连续起伏，运行日志无报错。
- **迷你播放器自由拉伸（版本号仍为 0.9.10）**：迷你播放器窗口支持拖动四条边和四个角调整尺寸（最小 320×78、最大 720×260，限制在当前屏幕工作区），默认仍为 360×78；右下角新增淡色拖拽角标，拖边 / 拖角显示对应缩放光标并用指针捕获保证拖出窗口仍可继续，双击角标或聚焦后按 Enter / Space 恢复默认尺寸。拉高时顶部歌名、按钮与进度条保持固定，新增高度全部给底部节拍频谱：默认约 5px，最高约 184px，柱子从底部向上变长；拉宽时按约 2px 柱宽 / 1px 间隙动态重建柱子数量（360 宽约 96 根，最宽 720 宽约 192 根），重建后立即按当前节拍重绘，避免空白闪断。`lib/playback-controls.cjs` 新增 `normalizeCustomSize / resizePlaybackBounds / beatBandHeightForWindowHeight / beatBarCountForWidth`；配置新增 `playbackControlsSize`（默认 `null`，不计入设置中心 29 项），拖动期间锁定当前位置、不自动隐藏，松手后恢复原有贴桌宠 / 歌词自动定位并写入 `config.json`，重启保留；歌单面板打开时临时回到标准 78 高布局，关闭后再恢复自定义高度；打开面板状态隐藏缩放手柄，开始缩放会先退出面板。验证：新增 `test/playback-controls-resize.test.cjs`（6 项），更新 `test/playback-controls-1-7.test.cjs`，`node --check` 通过，全量 **193/193 通过**；部署本机 Folia 0.8.4 实测：用真实鼠标拖右下角从 376×79 拉到 556×260，日志记录 `controls resize start/end edge=se size=556x260`，配置写入 `{"width":556,"height":260}`，重启后窗口保持 556×260；拉高后顶部控制区仍在 y=10 / y=42 原位置，节拍带变为 y=70 / 高 184，细柱由 101 根动态增至 154 根且播放时比例连续起伏；打开歌单面板时窗口临时变为 556×363、控制胶囊保持 72 高且频谱回到 5px，关闭后恢复 556×260 / 频谱 184px；双击角标日志 `controls size reset auto`，配置回到 `null`、窗口恢复默认高度与 5px 频谱。
- **修复自定义尺寸下迷你播放器又按桌宠居中（版本号仍为 0.9.10）**：`lockWidth` 仅锁定用户拉过的宽度，不再把底边锚点改回桌宠中心；有歌词时继续按「桌宠 + 歌词」联合外缘定位——歌词在右时左缘对齐桌宠最左，歌词在左时右缘对齐桌宠最右，无歌词时才以桌宠居中。更新 `test/playback-controls-resize.test.cjs` 覆盖左右歌词与自定义宽度，全量测试验证后同步本机 Folia。
- **迷你播放器常显开关（版本号仍为 0.9.10）**：迷你播放器红心与歌单按钮之间新增图钉按钮 `data-action="always-visible"`，开启时图钉点亮为金色并写入 `playbackControlsMode = always`（始终保持显示），关闭时写回 `auto`（鼠标移开后自动隐藏）；状态随主进程快照同步并持久化，重启保留，与设置中心 / Folia 设置页的「控制条显示时机」保持同一份配置。`lib/playback-controls.cjs` 新增 `modeForAlwaysVisible / isAlwaysVisibleMode`；主进程命令、状态载荷、`controls.html / controls.css / controls.js` 与调试状态同步接线。新增 `test/playback-controls-always-visible.test.cjs`（3 项），全量 **196/196 通过**；部署本机 Folia 实测：点击图钉后配置写入 `always` 且鼠标移开仍显示，再次点击写回 `auto` 并在鼠标移开后自动隐藏。
- **3D 噜噜固定手持黑胶唱片（版本号仍为 0.9.10）**：听歌 / 待机时 3D 噜噜右手固定举一张半径 0.4 的圆形黑胶唱片，盘面中心贴当前歌曲封面（复用主进程已有的封面缓存与 `playbackControlsCover`，不新增网络请求），无封面或加载失败显示手绘双音符占位；播放时顺时针 18 秒 / 圈、暂停平滑减速到 0 并保留角度、恢复继续旋转。唱片由固定盘面、同心纹与淡反光、金色细环、封面贴纸及 3 个握持手指组成，随呼吸 / 节拍轻微浮动。10 套造型原有的手持道具（搬砖砖块、卡拉OK 麦克风、快乐追踪道具与冰淇淋、你最珍贵蛋糕）集中隐藏，头饰、衣服、眼镜、气球、音符等非手持装饰保留；所有造型听歌时左臂统一自然摆动，右臂固定持盘。主进程新增桌宠封面 IPC（`desktop-pet:cover` / `get-cover`），桌宠重载自动补拉；封面异步解码带请求序号，销毁 / 切歌时旧贴图立即释放且迟到结果不覆盖当前封面；沿用本地精简 Three 构建（TorusGeometry / CircleGeometry / CanvasTexture，不引入未打包的 RingGeometry / TextureLoader）。新增 `test/vinyl-cover.test.cjs` 并更新 `test/outfits.test.cjs`，全量 **199/199 通过**；部署本机 Folia 0.8.4 实测：10 套造型逐一截图中黑胶与封面稳定显示且各原手持道具可见性均为 false；播放中 `spinSpeedDegPerSec = -20`、暂停 1 秒前后 `spinDeg` 保持 -661.6 不变、恢复播放后继续旋转；真实封面缓存 22851 字节，`status = ready`。
- **验证**：新增 `test/release-fixes-batch1.test.cjs`（9 项回归测试）；`test/manifest.test.cjs` 增加清单字段、`PATCH_KEYS`、预览图尺寸与体积校验；全量 **178/178 通过**；`mod.json` 通过 Folia 官方 `validateManifest` 校验。

## 0.9.9 — 2026-12-25 歌单能力自动重探与音源未就绪提示

- **问题**：Folia 0.8.3+ 不再内置网易云，改由社区音源模组 `folium-netease` 提供；升级后首次启动时桌宠比音源模组更早加载，启动时唯一的 `platform.raw.describe('netease')` 探测返回不支持，此后一直缓存为不可用，迷你播放器的歌单按钮保持禁用，直到重启或重载桌宠。
- **修复**：`client.mjs` 改为动态探测依赖音源的就绪状态；不可用时按 `1s → 3s → 8s → 15s → 30s` 退避自动重探（上限 30 秒），在切歌 `playback.songChanged`、账号变化 `account.changed` 时补探，收到 `pet-playlists` 的 `list / add` 动作前再实时确认；音源就绪后立即回传 `available=true` 并停止重试，卸载时清理定时器。接口或音源永久不可用时持续低频重试，每个周期仅调用一次同步 `describe`，不发网络请求。
- **状态恢复**：`main.cjs` 的 `handlePlaylistCapability` 记录能力变化；从不可用恢复为可用时丢弃旧歌单缓存与错误状态，并立即刷新迷你播放器按钮与文案，面板需重新打开时按当前音源与账号读取；仍然断开时保持原有面板关闭保护。
- **错误文案**：`lib/playlists.cjs` 新增 `source-unavailable / source-not-ready`，提示「网易云音源未就绪，请确认已在 Folia 启用网易云音源模组并登录后重试」；仅当宿主缺少 `platform.raw` 时才提示「当前 Folia 版本暂不支持歌单操作」，不再把音源模组未加载误报成版本不支持。
- **兼容性**：`mod.json` 权限与 `"experimental": ["platform.raw"]` 不变，无需重新确认模组信任；继续兼容 Folia 0.8.2 内置网易云与 0.8.3+ 社区音源模组两种形态。
- **验证**：`test/playlists.test.cjs` 新增音源未就绪错误文案断言，`test/playback-controls.test.cjs` 新增 0.9.9 重探 / 事件 / 清理 / 状态恢复接线断言；更新 `test/manifest.test.cjs`、`test/listening-stats.test.cjs`、`test/roam.test.cjs` 版本断言；`node --check` 通过，全量 **167/167 通过**。真机 Folia 0.8.4 部署 v0.9.9 后模拟音源延迟：启动时记录 `available=false reason=source-unavailable changed=true`，不重启 Folia / 桌宠，运行中启用 `folium-netease` 后自动记录 `available=true reason= changed=true`，歌单能力恢复；关闭调试端口正常重启后再次确认 `activate version=0.9.9`、`available=true`。

## 0.9.8 — 2026-12-25 桌面散步固定动 / 停节拍

- **触发**：移除 `canRoam` 的「仅未播放（`idle`）」限制，播放中、暂停与未播放都允许散步；拖动、右键菜单、设置中心、「陪我歇会儿」、隐藏或锁定、工作区宽度不足时暂停。
- **节拍**：激活后先静止 8 秒，随后固定循环「移动 2 秒（匀速 45 px/s，约 90px）→ 静止 20 秒」；左右交替，遇屏幕边缘自动反向并缩短距离，保留 8px 边界；移除随机冷却、随机距离与 22% 概率小跑。
- **打断与恢复**：取消当前移动时保存位置；条件恢复后先静止 5 秒；切歌、暂停 / 继续播放不清零桌宠节拍。
- **实现**：新增 `lib/roam.cjs`（`ROAM`、`planRoam`）；`main.cjs` 的 `canRoam` / `startRoam` / `cancelRoam` / `maybeAutoRoam` 改用固定节拍与 250ms 调度；其他移动跟随逻辑不变。
- **走路动画强化（阶段一，版本号仍为 0.9.8）**：保持 `walk` 单模式，不做小跑。2D / 自定义形象增加约 0.5 秒一步的弹跳、前倾、落地回弹与脚后尘土，暂停时移动中临时用待机图并隐藏 `Zzz`；噜噜 / 小核 3D 增加左右脚交替迈步与抬脚、摆臂、身体起伏前倾和约 54° 的 3/4 朝向，停止约 180ms 回正；移动开始时中断自主动作、抑制微动作并临时把睡眠权重转给待机，结束恢复；`prefers-reduced-motion` 禁用步态与尘土、保留窗口平移。`roamSnapshot` 新增 `durationMs / startedAt / distance / speed`，`anim-core` 新增 `setRoam` 与步态相位，3D 宿主取消 CSS 摇摆。
- **走路动画强化（阶段二，版本号仍为 0.9.8）**：固定序列「走 3 次 → 小跑 1 次」，第 4 次小跑 1.5 秒约 120px（80px/s），完成后回到走路；打断不推进计数。2D 小跑使用更高弹跳、约 8° 前倾与每步 3 粒更远尘土；噜噜 / 小核 3D 小跑步幅、抬脚、摆臂与前倾统一放大 1.45 倍，步频约 3.56 步/秒，停止仍平滑回正。
- **验证**：`test/roam.test.cjs` 扩充为 13 项，更新 `test/behavior.test.cjs`、`test/manifest.test.cjs`、`test/listening-stats.test.cjs`；全量 **166/166 通过**。真机 Folia 0.8.2 验证固定序列日志：3 次 `walk`（`888→978`、`978→888`、`888→978`，各 2.00 秒）后第 4 次 `jog`（`978→858`，1.50 秒，80.0px/s，`next=walk`），3D 采样 `stepHz=3.56`、`mode=jog`。

## 0.9.7 — 2026-12-25 迷你播放器「收藏到歌单」

- **新增入口**：迷你播放器红心按钮右侧新增歌单按钮（`data-action="playlist"`），保留原有红心收藏；打开面板后顶部显示当前歌曲，点击目标歌单即把当前歌曲加入。
- **歌单筛选**：新增 `lib/playlists.cjs`；仅显示自己创建、归属一致的网易云歌单，排除订阅歌单、特别类型 5 的「我喜欢的音乐」与无效条目；不提供新建歌单。
- **面板交互**：`lib/playback-controls.cjs` 新增 `expandPlaybackControlsLayout`，打开面板时临时扩展透明窗口并自动向上 / 向下展开；支持搜索、刷新、加载 / 空 / 错误 / 添加中状态、Esc / 失焦关闭与切歌关闭；暗色玻璃 / 轻透玻璃 / 透明三档外观同步适配。
- **平台接口**：通过 Folia 实验接口 `platform.raw` 调用网易云 `user_playlist`（分页读取）与 `playlist_tracks`（`op: 'add'`、`pid`、`tracks`、`timestamp`）；`mod.json` 新增 `platform.netease.read`、`platform.netease.write` 权限与 `"experimental": ["platform.raw"]`，需在 Folia 重新确认模组信任。
- **并发与错误**：列表 20 秒 / 添加 15 秒超时，请求序号防止串线，切歌与关闭面板作废旧请求；列表仅内存缓存 60 秒；添加中锁定重复点击。成功提示「已收藏到「歌单名」」；服务端返回 502「歌单内歌曲重复」时按非错误提示「这首歌已经在「歌单名」里了」并关闭面板；未登录、未授权、不支持、限流、网络异常分别映射为中文提示。
- **验证**：新增 `test/playlists.test.cjs`（8 项）与 `test/playback-controls.test.cjs` 的 0.9.7 断言，更新 `test/manifest.test.cjs`、`test/listening-stats.test.cjs`；`node --check` 通过，全量 **153/153 通过**。真机 Folia 0.8.2：`playlist capability available=true`，读取到 44 个自己创建的歌单；对当前播放歌单「可以回到热血青春的年代吗」（`18652314124`）重复添加当前歌曲时按预期提示「这首歌已经在「可以回到热血青春的年代吗」里了」；真正新增歌曲的成功路径待用不在目标歌单内的歌曲复测。

## 0.9.6 — 2026-12-25 修复迷你播放器歌名 / 歌手首字裁切

- **问题**：悬浮迷你播放器的歌名与歌手第一个字左侧有割裂 / 切边感，透明样式因文字阴影更重而更明显；在 Windows 125% 缩放下可稳定复现。
- **根因**：`controls.css` 的 `.track-title`、`.track-artist` 通过 `overflow: hidden; text-overflow: ellipsis` 实现单行省略，但未预留内边距；微软雅黑首字左侧笔画与 `text-shadow` 略微超出排版盒左边界，被溢出裁剪直接截断。
- **修复**：两处规则增加 `padding: 3px 4px; margin: -3px -4px;`，让裁剪区域向四周扩出 3～4px 再用负外边距抵消。文字起点、行高、布局占位与单行省略行为不变；暗色玻璃 / 轻透玻璃 / 透明三档外观均受益。仅修改 `controls.css`，不新增配置、命令、网络请求或 Folia 权限。
- **验证**：`test/playback-controls.test.cjs` 增加 0.9.6 回归断言，检查两处规则同时保留省略设置与 `padding` / 负 `margin`；更新 `test/manifest.test.cjs`、`test/listening-stats.test.cjs` 的当前版本断言；全量 **143/143 通过**，`node --check` 通过；真机 Folia 同步后目视确认首字笔画与阴影完整。

## 0.9.5 — 2026-12-25 移除喝水 / 久坐提醒与代码精简

- **移除提醒功能**：删除 `lib/care.cjs` 与 `test/care.test.cjs`；移除主进程提醒调度与持久化、状态字段 `care`、右键菜单提醒项、`ack-reminder` / `toggle-water` / `set-water` / `toggle-sedentary` / `set-sedentary` 命令，以及 `pet.js` / `pet.css` 的提醒气泡优先级、打卡反馈气泡、提醒触发的开心动作和专用样式。
- **配置与数据兼容**：删除 `waterReminder`、`waterIntervalMin`、`sedentaryReminder`、`sedentaryIntervalMin` 四个配置字段及导出常量，设置项由 32 项变为 28 项；旧 `config.json` 中的这些字段读取时自动丢弃。`care.json` 不再读取或写入，旧文件保留不删。`growth.json` 只保留点击互动（`interactions.clicks`），旧喝水 / 起身计数自动丢弃，已有 `exp`、等级与陪伴天数保留。
- **界面与命令**：设置中心移除「健康提醒」分组，Folia 设置页与命令面板移除对应 4 项设置和 3 条命令（24 → 21 条）；同步更新成长状态提示、帮助文案与 `mod.json` 描述。
- **代码精简**：`main.cjs` 的 `commandResult()` 改为展开配置对象并单独覆盖动态字段；原 500ms 提醒调度只保留成长跨日滚动并改为 60 秒检查一次（`runGrowthTick`）；删除 `pet.js` 中无引用的旧调试别名 `__petM0` / `__petM1` / `__petM2`；`lib/growth.cjs` 简化为单一点击事件与 `{ clicks }` 统计。
- **验证**：更新 `test/config.test.cjs`、`test/growth.test.cjs`、`test/manifest.test.cjs`、`test/settings-center.test.cjs`、`test/behavior.test.cjs`、`test/mood.test.cjs`、`test/playback-controls.test.cjs`、`test/listening-stats.test.cjs`，补充旧配置 / 旧成长存档兼容断言；全量 **142/142 通过**。

## 0.9.4 — 2026-12-25 迷你播放器：真实歌曲封面与三档外观

- **真实歌曲封面**：新增 `lib/cover-art.cjs` 与 `CoverArtService`。Folia 播放快照不含封面地址，主进程按歌曲 `source + id` 调用网易云公开接口 `https://music.163.com/api/song/detail/?id=<id>&ids=[<id>]` 获取 `album.picUrl`（仅接受 `*.126.net` 并自动升级 https，下载时附带 `?param=300y300` 取缩略图——原图可达 8MB，缩略图约 100~200KB），校验 JPEG / PNG / WebP / GIF 文件头后转为 data URL；单图最大 3MB、网络超时 6 秒，失败 / 非网易云 / 本地歌曲回退音符占位。
- **本机缓存与并发保护**：封面缓存在 `mods-data/desktop-pet/files/cover-cache/`（JSON 条目，限制 80 张 / 20MB，超出按时间清理最旧；损坏文件自动清理）；通过独立通道 `desktop-controls:cover` 发送，避免每次进度更新重复传输大图；切歌用 `songKey + source + id` 立即清空旧封面并丢弃过期请求，失败冷却 60 秒后再重试。
- **三档外观**：新增配置 `playbackControlsStyle`（默认 `glass`），支持 `glass` 暗色玻璃 / `light` 轻透玻璃（38% 深色底 + 8px 模糊 + 柔光描边）/ `transparent` 透明（无底板与描边，文字图标加阴影保证可读）。设置中心、Folia 设置页、命令面板（`set-playback-controls-style`）与日志同步支持；配置增至 32 项。
- **控制条适配**：`controls.html` CSP 增加 `img-src 'self' data:`；`controls.css` 增加三档样式与圆形封面裁切；`controls.js` 增加 `applyStyle`、封面加载 / 失败 / 清空与调试字段；保留原有 300×78 尺寸、点击打开 Folia、收藏、进度条、拖动、自动避让与鼠标穿透隐藏行为。
- **验证**：新增 `test/cover-art.test.cjs`（5 项），更新 `test/playback-controls.test.cjs`、`test/settings-center.test.cjs`、`test/manifest.test.cjs`、`test/listening-stats.test.cjs`、`test/mood.test.cjs`；全量 **149/149 通过**。

## 0.9.3 — 2026-12-25 听歌搭子：悬浮迷你播放器与歌曲氛围联动

- **悬浮迷你播放器**：控制条由 164×40 升级为 300×78，新增封面 / 打开 Folia 按钮、歌名与歌手、歌曲氛围标签（含 BPM 提示）、收藏按钮、可拖动进度条与当前 / 总时长，并保留上一曲 / 播放暂停 / 下一曲 / 打乱队列；交互期间通过 `desktop-controls:interaction` 保持可见，移出后仍按原显示时机淡出。
- **播放详情与异步归属**：主进程新增 `query` / `seek` / `like` / `focus` 动作与 `desktop-controls:feedback` 反馈，`playbackDetails` 按 `requestId` 归属查询与收藏结果，切歌 / 隐藏 / 加载时重置；进度每 150ms 最多推送一次，切歌与恢复可见时强制同步；`seek`、`like` 支持乐观更新、失败回滚与超时兜底。
- **收藏状态一致**：真机发现 Folia 的 `getState()` 在 `toggleLike()` 后仍短暂返回旧收藏值；客户端改为按切换前状态立即返回相反值，主进程 450ms 后强制重查一次与宿主对齐，同时订阅 `playback.likeChanged` 事件同步用户在 Folia 界面直接点收藏的变化，避免按钮回弹或两端不一致。
- **歌曲氛围联动**：新增 `lib/mood.cjs`（五类：元气动感 / 甜暖心动 / 治愈松弛 / 深夜怀旧 / 专注律动），根据歌名 / 歌手 / 歌词上下文词库、时段与音频能量 / 中位 BPM 推断；切歌立即采用，同曲内候选氛围需稳定 4500ms 才切换，暂停 / 停止、关闭开关或休息时停用；仅分析本机播放内容，不访问麦克风、不新增 Folia 权限。
- **BPM 与歌词上下文**：`lib/beat.cjs` 新增中位 BPM 估算（55～180，4 秒过期），关闭节拍律动时仍采样但不广播律动；`lib/state.cjs` 增加 `lyricContext`（当前歌词前后各一句，最多 160 字符）。
- **桌宠表现**：2D 增加氛围柔光晕与 6 个形状粒子（五类专属颜色 / 粒子，reduced-motion 下静态降级），3D 增加轮廓光 / 补光混色与节拍增益；`pet.js`、`pet3d/anim-core.js`、`pet3d/pet3d.js` 暴露氛围调试字段。
- **配置与入口**：新增 `moodLink`、`moodIntensity` 两项配置（共 31 项，`configVersion` 仍为 2，旧配置自动补齐）；设置中心与 Folia 设置页同步新增，命令面板新增 `pet-toggle-mood`（共 24 条命令），右键播放控制子菜单新增收藏项。
- **验证**：新增 `test/mood.test.cjs`，更新 `test/beat.test.cjs`、`test/playback-controls.test.cjs`、`test/settings-center.test.cjs`、`test/manifest.test.cjs`、`test/listening-stats.test.cjs`；全量 **143/143 通过**。

## 0.9.2 — 2026-12-25 听歌陪伴：本地听歌统计与陪伴周报

- **本地听歌统计**：新增 `lib/listening-stats.cjs`，使用独立数据文件 `listening.json`（临时文件 + 原子重命名；损坏时备份 `.bad` 并回退默认），保留最近 90 天的每日桶与长期累计数值；只统计 Folia 实际处于播放且可用的时间，单次轮询增量上限 1.5 秒，避免休眠后补记大量时长。
- **记录内容**：今日 / 本周 / 累计听歌时长、播放次数、每日 24 小时时段分布、常听歌曲与歌手、暂停次数、提前切歌次数（上一首未播到 85% 就切走）、重播次数（从中段回到开头算新播放）与最长连续听歌时段（间隔超过 30 秒视为断开）；切歌、暂停与轮询状态变化时立即落盘，持续播放每 12 秒节流保存，退出时兜底 flush。
- **设置中心新标签「听歌陪伴」**：新增第三个标签页，展示今日 / 本周 / 累计卡片、陪伴天数、7 天柱状图、常听歌曲 / 歌手 TOP 5、活跃天数与活跃日均、最活跃时段、最长连续听歌、本周暂停 / 切歌 / 播放次数，支持切换查看最近 12 周与手动刷新（打开该页时每 15 秒自动刷新）；不新增任何 `data-setting` 配置项，仍为 29 项设置。
- **周报 PNG 导出**：当前选中周的周报可绘制为 1080×1350 PNG，经受控 IPC 由系统保存对话框写入用户选择的位置；主进程校验 data URL 前缀、体积上限与 PNG 文件头，只接受 `manager` 窗口调用。
- **入口**：右键菜单新增「听歌陪伴周报…」，主进程新增 `manage-listening` 命令，Folia 命令面板新增 `pet-listening-report`；`?tab=listening` 可直接打开对应标签。数据仅保存在本机、不上传，不新增网络请求与 Folia 权限。
- **验证**：新增 `test/listening-stats.test.cjs`（追踪 / 重播 / 切歌 / 会话 / 周报聚合 / 持久化 / 接线；已将 Folia 快照的秒级 `position` / `duration` 换算成毫秒，避免重播与切歌判断失真）；更新 `test/manifest.test.cjs`（0.9.2）与 `test/settings-center.test.cjs`（三标签）；全量 **132/132 通过**，`node --check` 通过；真实 Folia 验证播放自动写入、暂停恢复、设置中心听歌页与周报 PNG 导出。

## 0.9.1 — 2026-12-24 拖动自由摆放（移除拎起 / 下落 / 边缘吸附）

- **改掉“拉高后掉落”**：移除拖拽物理，拖动松手后桌宠直接停在松手位置，不再落回屏幕底部、不再吸附边缘、不再触发落地压扁回弹；仅保留屏幕工作区边界夹取，桌宠可停在屏幕任意位置。
- **清理入口与代码**：删除 `config.dragPhysics`、`manager.html` 与 `client.mjs` 设置项、右键菜单「拖拽物理」、主进程 `fallState/fallTimer/startFall/stopFall`、渲染层 `is-held / is-falling / is-landing` 与落地粒子、`onDrop/onLand` 桥接；旧配置中的 `dragPhysics` 字段读入自动丢弃，配置版本仍为 2。
- **验证**：更新 `test/m7-interaction.test.cjs`、`test/settings-center.test.cjs`（29 项）、`test/manifest.test.cjs`（0.9.1）；新增自由摆放断言；全量测试 **124/124 通过**，`node --check` 通过。

## 0.9.0 — 2026-12-24 基础播放控制（上一曲 / 播放暂停 / 下一曲 / 打乱队列）

- **新增桌宠旁悬浮播放控制条**：独立透明置顶小窗 `controls.html`（164×40，暗色玻璃胶囊），含上一曲、播放 / 暂停、下一曲、打乱队列 4 个按钮；图标与歌曲提示随 Folia 播放快照同步，打乱失败时会拒绝脉冲并显示原因提示。
- **三种显示时机与四种位置**：`playbackControlsMode` 支持 `auto`（播放时短显，鼠标靠近桌宠或控制条时展开，移开 1.5 秒淡出）/ `hover` / `always`；`playbackControlsPosition` 支持 `auto` / `left` / `right` / `bottom`。`lib/playback-controls.cjs` 负责布局；底部空间不足时自动换到空间更充足的一侧，贴边夹取并避开歌词浮窗。控制条不抢焦点，不阻挡操作其他窗口。
- **多入口接入**：右键菜单新增「播放控制」子菜单（上一曲 / 播放暂停 / 下一曲 / 打乱队列 / 悬浮控制条开关）；命令面板新增 `pet-playback-previous`、`pet-playback-toggle`、`pet-playback-next`、`pet-playback-shuffle`（共 22 条命令，可绑定全局快捷键）；桌宠设置中心与 Folia 设置页新增 3 项设置（共 30 项），Folia 渲染层调用 `folium.playback.previous/next/toggle/shuffleQueue()` 并通过 RPC 回传结果与状态。
- **配置、权限与持久化**：`mod.json` 升至 `0.9.0`，新增 `playback.control` 权限（`playback.read`、`playback.control`、`filesystem.data`）；配置版本仍为 2，旧配置自动补齐 `playbackControls: true`、`playbackControlsMode: 'auto'`、`playbackControlsPosition: 'auto'`；同时在 `applyPatch` 末尾补 `persistConfig()`，设置修改立即写入 `config.json`，不再依赖 roam / ready-to-show 等事件顺带落盘。
- **稳健性**：控制条隐藏前释放按钮焦点，避免 `aria-hidden` 警告；渲染进程崩溃时自动隐藏控制条；隐藏状态与窗口可见状态不一致时支持强制隐藏；激活日志补充控制条配置。
- **验证**：新增 `test/playback-controls.test.cjs`；全量测试 **124/124 通过**，`node --check` 通过。真实 Folia 0.8.2 验证控制条渲染、上一曲 / 下一曲 / 播放暂停 / 打乱队列、设置中心 30 项与开关即时隐藏、模式切换、配置落盘与重启后加载；CDP 点击控制条按钮成功走通主进程 → 渲染层 → Folia 完整链路。

## 0.8.0 — 2026-12-24 节拍采样音频钩子按审查思路加固

- **只接管 Folia 真实播放链分析器**：节拍采样不再仅凭 `fftSize === 2048` 接管同窗口所有分析器，而是核对上游拓扑签名（`BiquadFilter` + `WaveShaper` + `DynamicsCompressor`）、`fftSize === 2048`、`smoothingTimeConstant ≈ 0.6` 且接到当前 `AudioContext.destination`，避免误抓其他模组创建的同规格分析器。
- **跟踪 connect / disconnect 存续状态**：记录节点入边和出边；宿主通过无参、输出口数字或 `disconnect(destination)` 断开分析器时，立即从采样名单移除并释放引用，停止继续读取；桌宠保持只读，不重连、不改音频路由。
- **安全卸载与多模组叠加**：卸载时分别还原 `connect` / `disconnect`；若其他模组后加载并包在外层，包装函数转为纯透传，等外层卸载还原后自动摘除；清理时停止定时器、清空采样名单并移除调试状态。
- **验证**：新增 `test/beat-tap-audio-graph.test.cjs` 覆盖拓扑识别、断开释放与不重连、多模组叠加/卸载自愈；全量测试 120/120 通过，`node --check client.mjs` 通过。

## 0.8.0 — 2026-12-23 修复歌词三点尾巴最小圆点被裁切

- 歌词气泡朝向角色侧的三颗渐变圆点中，最外侧 4px 小圆点原本贴紧浮窗左/右/下边界，1px 描边与外阴影被窗口裁掉，看起来像半个点。
- 将尾巴通道由 22px 放宽到 24px（`main.cjs` 的 `BUBBLE_OVERLAY_TAIL` 同步更新），三颗圆点整体内缩 2～3px 并微调间距，左右镜像与顶部旋转方向均保留 2px 安全边距。
- 同时修正左侧歌词尾巴 `scaleX(-1)` 的变换原点：原来绕左边缘翻转会把圆点翻进文字区，现改为绕自身中心镜像，圆点稳定伸向角色侧；并补齐气泡 `.show` 状态选择器优先级，消除气泡停留时仍偏移/缩放 0.985 的问题。

## 0.8.0 — 2026-12-23 卡拉OK 改为自然轮换

- 取消听歌时强制切换到卡拉OK：显示造型始终跟随当前选择与自动轮换，放歌期间换装立即生效，不再出现“换装没有反应”。
- 卡拉OK 并入日常造型清单（共 10 套：经典、晴天出游、冬日滑雪、快乐追踪、你最珍贵、卡拉OK、透明雨衣、搬砖打工、浴帽泡澡、游泳大将），可手动选择并参与自动轮换；听歌时仍保留摇摆与节拍。
- 天气池更新：晴朗 = 经典 / 晴天出游 / 卡拉OK，寒冷 = 浴帽泡澡 / 冬日滑雪 / 经典 / 卡拉OK，雨雪固定雨衣、高温固定游泳，温和天气完整 10 套轮换。

## 0.8.0 — 2026-12-23 新增四套盲盒造型

- 新增 4 套日常造型（程序化 3D 部件，无外部模型/贴图）：
  - **晴天出游 `sunny`**：白云表情帽（头顶小橘子）+ 云后小太阳 + 浅蓝花朵圆框眼镜。
  - **冬日滑雪 `snow`**：黄色毛绒熊耳兜帽 + 薄荷白条纹围巾 + 蓝手套 + 薄荷滑雪板与雪沫、短裤雪花贴布。
  - **快乐追踪 `track`**：粉色大檐帽与侧蝴蝶结 + 红色领结 + 蓝色笑脸追踪器 + 双球冰淇淋 + 短裤圆徽章；待机/听歌时双手举道具轻晃。
  - **你最珍贵 `precious`**（隐藏款）：奶油橘子顶 + 背后粉橙大蝴蝶结 + 草莓奶油蛋糕 + 漂浮爱心/薄荷气球 + 云朵彩条垫。
- 日常造型由 5 套扩为 9 套：右键「噜噜换装」、设置中心、Folia 设置页下拉框与自动轮换洗牌袋同步支持；天气联动池同步扩展为：晴朗在经典 / 晴天出游间轮换，寒冷在浴帽泡澡 / 冬日滑雪 / 经典间轮换，雨雪固定透明雨衣、高温固定游泳大将，温和天气在完整 9 套内轮换。
- 验证：离线 3D 预览确认 4 套造型在 420px 与真机 140px 下清晰可辨，待机/听歌手臂与道具正常；全量测试 117/117 通过。

## 0.8.0 — 2026-12-23 去掉抱瓜，听歌自动卡拉OK

- 删除经典噜噜（及所有日常造型）听歌时抱的西瓜道具；经典造型对齐 GitHub `north-cell/lulu_DeskTopPet` 默认款观感：金黄头身、橙色短裤、空手、双臂自然下垂摆动。
- 新增听歌专属「卡拉OK」造型（`karaoke`）：蓝色麦克风 + 两颗漂浮薄荷音符，右手举麦、左手轻打拍子；仅在听歌播放时自动出现，停止播放/暂停后自动恢复当前日常造型。该造型不写入手动造型列表，也不参与自动轮换与天气池。
- 2D 回退的 `skins/lulu/play.png` 同步替换为卡拉OK透明图，回退模式下也不会再出现抱西瓜。
- 验证：`node --test test/*.test.cjs` 全量 117/117 通过；离线 3D 预览确认经典待机/听歌无西瓜、卡拉OK 举麦与音符正常。

## 0.8.0 — 2026-12-23 移除两套造型

- 删除「西瓜短裤」与「彩虹噜」两套造型（模型部件、短裤变体、设置页与 Folia 设置页选项、右键菜单、文档同步移除）；保留经典造型听歌时抱的西瓜道具。
- 天气联动池调整为：雨雪→透明雨衣，高温→游泳大将，晴朗→经典，寒冷→浴帽泡澡/经典；温和天气在其余日常造型内轮换。
- 旧配置若保存了已删除造型，会自动回退为「经典」。
- 修复桌宠透明窗口 `useContentSize` 在拖动时把窗口越拖越大的问题：移除该选项，拖拽尺寸固定使用配置值。

## 0.8.0 — 2026-12-23 动作表演与互动大升级（M7）

- **3D 表演升级（P1）**：15 个自主动作全部重写为「预备 → 主段 → 停顿 → 回弹」多段关键帧，轮廓变化更大；新增头部 / 耳朵 / 橘子 / 耳机 / 天线的二次跟随弹簧；待机加入呼吸节奏与视线跟随，眨眼间隔 1.8–3.6 秒并有 28% 概率连眨；`lookAround` 改为左右两段停住式；主要动作台词扩充到 4–6 句。
- **拖拽物理（P2）**：拖动时进入被拎起姿态（悬空晃动、手臂张开、脚悬垂、睁大眼圆嘴），松手后按重力落回当前屏幕底部并「压扁 → 回弹」、溅起小尘土；距左右屏幕边缘 26px 内自动吸附；由设置项 `dragPhysics`（默认开启）与右键「拖拽物理」控制，关闭则保持原自由摆放；桌面散步新增约 22% 概率的轻快小跑（`mode: 'run'`）。
- **称呼与彩蛋（P3）**：新增 `petNickname`（最多 12 字，`{name}` 模板自动替换，留空回退“你”），气泡台词与导演同步读取；新增 `doubleClickAction` 可把双击改为随机动作 / 表情彩蛋（默认仍打开 Folia）；右键新增「随机表情动作」「陪我歇会儿」，命令面板新增「桌宠：陪我歇会儿 / 结束歇息」「桌宠：随机表情动作」（命令总数 18 个）。
- **陪我歇会儿（P4）**：休息模式会滑到当前屏幕工作区右下角显示 `Z` 与打盹滤镜，期间暂停自主冒泡和散步，互动或再次选择菜单即退出；**仍不包含番茄钟 / 计时器**。
- **设置中心 / Folia 设置页**：同步新增「怎么称呼你」「拖拽物理」「双击桌宠」3 项配置，共 27 项；`buildSettingsPatch` 白名单同步支持。
- **验证**：`node --test test/*.test.cjs` 全量通过；新增 `test/m7-interaction.test.cjs`；真实 Folia 真机验证见交付记录。

## 0.7.0 — 2026-12-23 桌宠设置中心双标签（版本号仍为 0.7.0）

- **独立窗口升级**：原「自定义形象管理」窗口升级为「桌宠设置中心」（1040×760，最小 860×600），提供「桌宠设置」与「形象管理」两个标签页；支持点击、左右方向键与 Home/End 切换，支持 `?tab=settings|skins` 初始定位；已打开窗口时通过 `manager:switch-tab` 切换标签而不重复开窗；「打开形象文件夹」按钮仅在形象管理标签显示。
- **桌宠设置标签页**：按基础与外观、歌词显示、3D 与噜噜换装、互动与节律、健康提醒 5 组集中呈现全部 24 项配置，涵盖开关、下拉框、数字输入、原生颜色选择器 + 十六进制输入 + 7 个预设色块；越界数字按配置夹取并回显，短 hex 自动归一化。
- **保存与同步**：主进程新增 `manager:save-settings` IPC 与共享 `buildSettingsPatch(patch)` 白名单（`apply-settings` RPC 复用）；保存后即时生效并广播带 `config` 的 `manager:payload`，设置中心与 Folia 设置页、桌宠实时同步；前端用串行保存队列与 `pendingKeys` 避免连续修改被旧响应覆盖，失败时提示并回读恢复。
- **入口调整**：右键菜单「自定义形象管理…」改为「桌宠设置中心…」；命令面板新增「桌宠：打开桌宠设置中心」（`manage-settings`），「桌宠：打开形象管理」改为调用 `manage-skins`，命令总数 16 个；修复形象管理标签页四态预览图被栅格容器裁切的问题。
- **验证**：新增 `test/settings-center.test.cjs`，全量 16 个测试文件 **111/111 通过**；真实 Folia 验证 24 项控件渲染、开关、歌词样式 / 颜色 / 字号（联动真实歌词浮窗）、轮换间隔、数字夹取、形象切换、标签切换及命令切标签，测试后恢复全部原值；目检设置页、歌词分组与形象管理三张截图。

## 0.7.0 — 2026-12-23 歌词样式 / 颜色与首尾字修复（版本号仍为 0.7.0）

- **首尾字修复**：移除 `-webkit-text-stroke`，透明文字改为四向描边阴影；`#lyricText` 增加 3px / 6px 内边距并给浮窗留出阴影空间，首尾字不再被裁切或发毛。
- **透明 / 气泡可选**：新增 `lyricDisplay`（默认 `transparent`，可切 `bubble` 柔光气泡）；气泡模式使用半透明深色圆角底、柔和阴影并自动扩大浮窗；设置页新增「歌词显示样式」，右键菜单新增「歌词带气泡底色」。
- **自由颜色**：新增 `lyricColor`（十六进制，默认 `#ffffff`，支持 `#RGB` / `#RRGGBB` 与自动归一化）；设置页新增「歌词文字颜色」文本框；歌词、歌名与尾巴点同步换色。
- **歌名暖黄问题**：确认此前暖黄只来自歌名提示 `kind='song'`，不是歌词；现在歌名与歌词共用用户颜色，仅用加粗与 `♪` 前缀区分。
- **验证**：全量 15 个测试文件 **108/108 通过**；真实 Folia 验证透明 / 气泡、自定义颜色、歌名同色与持久化。

## 0.7.0 — 2026-12-23 歌词贴近联动（方案 A，版本号仍为 0.7.0）

- **贴近角色**：侧边歌词文字区与桌宠窗口间距 6px → 2px，浮窗向角色侧叠入约 20px 尾巴通道；纵向锚点由顶部 8% 改为桌宠高度 42%，对齐耳朵 / 脸中部。
- **三点尾巴**：靠角色一侧新增三颗由小到大的渐变圆点尾巴（歌名同步暖黄），左侧与上方自动镜像 / 旋转，让歌词明显归属噜噜或小核。
- **换句滑入**：已显示时换句只让文字从角色所在方向滑入并轻微回弹；首次出现按浮窗方向滑入，浮窗与尾巴位置稳定。
- **节拍联动**：主进程每 40ms 把 M4 节拍脉冲推给浮窗，歌词随鼓点做 1.4px 上浮、2.2px 左右轻摆、1.1° 微转与约 2.5% 呼吸缩放，90ms 过渡延迟跟随角色摇摆；关闭节拍律动或减少动态效果时静止。
- **验证**：`test/manifest.test.cjs` 补充尾巴 / 方向 / 节拍 / 减少动态效果断言；全量 15 个测试文件 **107/107 通过**；真实 Folia 真机验证浮窗边界、尾巴与节拍。

## 0.7.0 — 2026-12-23 透明侧边歌词（版本号仍为 0.7.0）

- **透明无底**：歌词与歌名改由独立浮窗 `lyric.html` / `lyric.css` / `lyric.js` 显示，移除黑色胶囊底、边框与阴影，仅保留白色 / 暖黄文字 + 深色描边与投影，深浅桌面均可读。
- **不遮脸**：浮窗按屏幕空间自动贴在桌宠左侧或右侧（两侧都放不下时回退上方），纵向对齐头部高度，不覆盖脸；随拖动、散步、尺寸变化与字号调整实时跟随；`focusable: false` 且 `setIgnoreMouseEvents(true)`，完全鼠标穿透不抢焦点。
- **接线与回退**：`pet.js` 将歌词 / 歌名通过 `bubble-sync` 同步给主进程浮窗，提醒与自主短句仍在页内显示；页内歌词样式同步改为透明无底。`main.cjs` 在切换可见性、置顶、销毁时同步浮窗，并避免「打开 Folia 主窗口」误选浮窗。
- **验证**：`test/manifest.test.cjs` 新增浮窗透明 / 侧边 / 鼠标穿透回归测试；全量 15 个测试文件 **107/107 通过**；真实 Folia 验证侧边显示、透明效果与窗口跟随。

## 0.7.0 — 2026-12-23 歌词字号可调（版本号仍为 0.7.0）

- **歌词字号设置**（`lib/config.cjs`、`client.mjs`、`main.cjs`）：新增 `lyricFontSize` 配置（8～24 像素，默认 14 像素，旧配置自动补默认值）；Folia 设置页在「歌词气泡」下方新增「歌词字号（像素）」数字控件；主进程新增 `set-lyric-font-size` 命令、`apply-settings` 白名单与 `commandResult.lyricFontSize`。
- **即时渲染**（`pet.js`、`pet.css`）：桌宠渲染层把 `lyricFontSize` 写入气泡 CSS 变量 `--lyric-font-size`，只缩放歌词与歌名气泡；气泡内边距、圆角与箭头改用 `em` 随字号等比缩放，其他提醒 / 互动气泡保持原字号。
- **验证**：`test/config.test.cjs`、`test/manifest.test.cjs` 补充断言；全量 15 个测试文件 **106/106 通过**；真实 Folia 验证 8 / 14 / 20 / 24 像素即时生效、持久化与边界夹取。

## 0.7.0 — 2026-12-23 小核表情与互动增强（方案 A，版本号仍为 0.7.0）

- **P1 小核接入共用行为导演**（`pet3d/behavior-core.js`、`anim-core.js`、`pet3d.js`）：行为导演按模型区分 `xiaohe` / `lulu` persona，小核在待机与听歌时都能触发发呆、张望、抖耳机、伸懒腰、打哈欠、摸徽章、抬手指挠头侧、晃身、小跳、嗅橘子、偷看、害羞与专属 `wink`（😉）；噜噜动作池自动跳过 wink。小核使用独立口吻气泡（耳机 / 传感器 / 电量梗）；`pet3d.js` 支持 `setState({ autonomy })` 实时启停，关闭自主行为只停自动动作，手动喂橘子 / 泡澡仍可完整播放。
- **P2 小核专属表情层**（`pet3d/xiaohe-model.js`）：新增两条电子眉（挑眉 / 单边挑眉 / 困倦压低）、单眼 wink 弧、委屈嘴、圆嘴与笑眼泡澡脸、腮红强度联动；天线与头顶原子轨道随情绪变亮变暗、加速减速，耳机罩随共享曲线轻颤；动作曲线新增 `expr` 扩展通道（`browRaise / browTilt / browAsym / wink / blush / pout / antenna / orbit`），噜噜不读取、保持原表现。听歌做动作时平滑让位，动作结束再恢复摇摆。
- **P3 互动与道具**（`main.cjs`、`pet.js`、`client.mjs`）：右键互动子菜单对小核与噜噜都显示（按形象显示「和小核互动」/「和噜噜互动」），含摸摸头 / 喂个橘子 / 泡个澡 + 自主行为 / 偶尔冒泡开关；小核使用专属文案，新增 3D 橘子 `treatOrange` 与 11 颗 3D 上升泡泡 `bathBubbles`；设置页与命令面板文案由「噜噜自主行为 / 偶尔冒泡」改为「桌宠自主行为 / 偶尔冒泡」。
- **验证**：新增 `test/xiaohe-rich.test.cjs`；全量 15 个测试文件 **105/105 通过**；离线 3D 关键帧验收 wink / 害羞 / 打哈欠 / 伸懒腰 / 小跳 / 挠头 / 吃橘子 / 泡澡与待机。

## 0.7.0 — 2026-12-23 全面运行审查修复（版本号仍为 0.7.0）

- **3D 异常处理与恢复**（`pet3d/pet3d.js`、`pet.js`）：首帧引导失败时统一移除已注册的监听器并释放渲染器 / WebGL 上下文，避免重试累积泄漏；绘制循环捕获异常后立即停止循环并回退 2D，避免每帧抛错刷日志；3D 初始化失败或上下文丢失回退时更换全新 `<canvas>` 再重试，不再复用已丢失的旧上下文。
- **天气刷新与旧缓存**（`lib/weather.cjs`、`main.cjs`、`pet.js`）：天气请求最多跟随 3 次重定向且禁止降级到 `http:`；自动刷新进行中触发「立即刷新定位与天气」时排队执行强制定位，不再被旧请求吞掉；启动时只让 30 分钟内的新鲜缓存参与换装，过期缓存仅展示、不锁制造型池；关闭天气联动时在广播前重置 `appliedKind`，且关闭状态下不再写入该值。
- **资源与输入加固**（`lib/skins.cjs`、`main.cjs`、`client.mjs`）：自定义形象导入新增像素尺寸（单边 ≤4096）、单张像素总量、动图帧数（≤300）与累计像素量校验，并更新 WebP 尺寸解析；主进程日志超过 1MB 自动轮转保留 `.1`；Folia 侧 `beat-frame` 上报增加 1.5 秒超时，避免一次挂起导致本会话节拍采样永久停摆。
- **验证**：新增 `test/hardening.test.cjs` 与图片尺寸 / 重定向 / 并发强制刷新用例；全量 14 个测试文件 **100/100 通过**；重新同步本机 Folia 0.8.2 并真机复核 3D、天气、换装、自主行为与本轮修复（模拟 WebGL 上下文丢失后自动换新 canvas 并 1 次重试回到 3D，`contextLost=false`、`failureCount=1`、帧数恢复增长）。

## 0.7.0 — 2026-12-23 天气联动换装（版本号仍为 0.7.0）

- **定位与天气**（`lib/weather.cjs`）：新增 `weatherLink` 配置（默认 `true`）。开启时主进程强制走 IPv4 访问 ip.sb 获取区县级城市与坐标（如「普宁市」），再用 BigDataCloud 中文反查接口得到简体中文地名与省 / 地级市；ip.sb 或反查失败时回退 ipwho.is 中文地级市。强制 IPv4 可避免双栈宽带的 IPv6 出口按运营商大池注册到邻近城市（曾解析为汕头）。再向 Open-Meteo 获取当前温度与 WMO 天气码；天气每 30 分钟刷新，定位每 6 小时刷新；缓存写入 `weather.json`（缓存版本 2，原子写入，损坏备份 `.bad`，旧版 v1 缓存启动后立即重新定位并保留旧快照作离线兜底），失败 / 离线保留旧快照，不阻塞桌宠。关闭后停止自动刷新，仍可手动刷新或自由换装。
- **天气 → 造型**（`pet3d/outfits.js` + `pet.js`）：雨 / 雪 / 雷雨等降水 → 透明雨衣（固定）；≥32℃ 高温 → 游泳大将 / 西瓜短裤；≤10℃ 寒冷 → 浴帽泡澡 / 经典；晴 / 晴间多云 → 经典 / 彩虹噜；多云 / 阴 / 雾等温和天气 → 完整 7 套轮换。天气类别变化时自动切到该池首选造型；自动轮换只在当前天气允许的池内洗牌（雨雪单套池保持雨衣），手动切换仍自由；动作 / 泡澡 / 拖拽 / 睡眠顺延规则不变。
- **入口与配置**：Folia 设置页新增「天气联动换装」开关（共 20 项设置）；右键噜噜「噜噜换装」子菜单新增当前天气摘要、天气联动开关与「立即刷新定位与天气」；主进程新增 `set-weather-link`、`toggle-weather-link`、`refresh-weather` 命令，`state.weather` 状态广播与 `apply-settings` 白名单。
- **隐私与联网边界**：天气请求只在 Electron 主进程通过 Node `fetch` / `https` 发出，桌宠页面不加载外部资源，CSP 保持 `script-src 'self'`；不访问麦克风，不新增 Folia 权限声明；`mod.json` 描述同步更新（移除「不联网」表述）。
- **验证**：新增 `test/weather.test.cjs`（分类映射、造型池轮换、IPv4 定位与多源回退、旧缓存升级、30 分钟 / 6 小时过期、失败保留缓存、损坏缓存与接线）；全量 13 个测试文件 **95/95 通过**。
- **真机验证**：Folia 0.8.2 启动后日志记录 `weather located city=普宁市 region=广东省 prefecture=揭阳市 lat=23.32 lon=116.18 source=ip.sb+bigdatacloud` → Open-Meteo 获取「晴 21.9℃」并写入 `weather.json` v2；此前验证的晴天池轮换、关闭天气联动恢复完整 7 套池、重开回到晴天池、注入小雨缓存切 `raincoat`、单套池保持与手动切回、设置页「天气联动换装」真实点击关闭 / 开启均保持通过，最终状态 `classic / auto=true / 10 分钟 / weatherLink=true`，无 WebGL 错误。
## 0.7.0 — 2026-12-23 噜噜 7 套换装与自动轮换（版本号仍为 0.7.0）

- **7 套噜噜造型**（`pet3d/outfits.js`、`pet3d/lulu-model.js`）：新增经典、西瓜短裤、透明雨衣、搬砖打工、浴帽泡澡、彩虹噜、游泳大将；独立短裤顶点色与专属配件（安全帽 + 红砖、透明雨衣兜帽与水珠、浴帽 + 小黄鸭 + 泡沫、彩虹头身渐变 + 12 颗彩星、橙叶白花 + 珊瑚色泳圈），切换带约 0.32 秒淡入淡出。经典听歌抱西瓜、雨衣不抱瓜、搬砖抱砖、泡澡互动时泡沫上浮。
- **手动切换入口**：右键菜单「噜噜换装」子菜单（7 套打勾、自动轮换开关、5/10/15/30/60 分钟间隔），Folia 设置页新增「噜噜造型换装」「自动轮换造型」「自动轮换间隔」。
- **自动轮换**：默认开启、10 分钟、洗牌顺序不连续重复；动作 / 泡澡 / 拖拽 / 睡眠 / 隐藏 / 非噜噜 3D 时顺延（每 2 秒重试），听歌可正常切换；手动换装后重新计时。
- **配置与命令**：新增 `luluOutfit`、`luluAutoOutfit`、`luluOutfitIntervalMin`（旧配置自动补默认值，配置版本仍为 2）；主进程新增 `set-lulu-outfit`、`toggle-auto-outfit`、`set-auto-outfit`、`set-outfit-interval` 命令与 RPC 字段。
- **依赖更新**：本地精简版 `vendor/three.pet.min.js` 补导出 `BoxGeometry`、`OctahedronGeometry` 等换装所需几何体（体积约 522KB→527KB）。
- **验证**：新增 `test/outfits.test.cjs`，12 个测试文件 **88/88 通过**；离线渲染 7 套造型与听歌 / 切换淡入淡出探针通过。

## 0.7.0 — 2026-12-23 自主动作反馈增强 P1+P2（版本号仍为 0.7.0）

- **P1 听歌时动作让位**：`pet3d/lulu-model.js` 新增听歌动作握持权重 `actionHoldW`，动作开始约 0.25 秒内平滑收起西瓜，基础摇摆/节拍晃动降到约 35%–45%，手臂基准从抱瓜切回自然站姿并在动作结束后约 0.3 秒基本恢复抱瓜；动作结束恢复后仍保持跟随节拍。
- **P1 动作更有存在感**：放大 14 个动作的关键幅度——左右探头约 30°、发呆歪头约 10°、打哈欠后仰约 12°且更大张嘴、摸肚子抬臂约 55°、挠头抬臂约 90°、小跳高度约 16px、扭身约 12°、抖耳朵约 34°、伸懒腰展开再加一档；动作时长整体延长约 0.3–0.6 秒（小跳 1.1→1.5 秒、伸懒腰 3.1→3.6 秒等），保留预备/回弹；`reduced-motion` 仍只选温和动作并按 0.45 缩放。
- **P2 头顶小表情**：每个动作独立产生 `actionEvent`（`✨ / Z / ? / ♪ / ♥ / ! / 👀 / … / ~ / 🍊 / ♨`），经 `anim-core.js`、`pet3d.js` 回调到 `pet.js` 的 `#petEmote` 头顶气泡，显示约 1.9 秒，不占用歌词气泡层。
- **P2 气泡与节奏**：自主短句冷却缩短为约 25–40 秒、概率 80%；听歌时常驻歌词气泡优先，自主短句不再覆盖歌词（待机时正常冒泡）；普通动作间隔约 6–12 秒，鼠标停在附近约 4–7 秒（替代旧版导致 2–3 秒过密动作的提前 0.55 秒调度）；连续两个轻动作后优先安排伸懒腰/扭身/小跳等明显动作。
- **验证**：新增 `test/action-feedback.test.cjs`，11 个测试文件 **83/83 通过**；真实 Folia 听歌状态观察动作、收瓜、小表情与歌词保留。


## 0.7.0 — 2026-12-23 代码审查修复（版本号仍为 0.7.0）

- **睡眠姿态保留**：`pet3d/lulu-model.js`、`pet3d/xiaohe-model.js` 将静态睡眠低头角度移出「减少动画」的幅度乘项，系统开启减少动态效果时仍保留低头姿态（噜噜 0.25、小核 0.24）。
- **桌面散步与改尺寸竞态**：`main.cjs` 的 `roamState` 记录启动尺寸，散步每帧校验当前尺寸，发现改尺寸立即取消；调整尺寸、重置位置、锁定、隐藏或关闭散步都会中止当前散步，避免旧尺寸覆盖新窗口边界。
- **大动作后短时冷却**：`pet3d/anim-core.js` 在完整大动作结束后的第一帧把下一次小动作推迟 3.2～6 秒，避免大动作结束瞬间同帧接小动作，冷却后正常恢复。
- **3D 自适应清晰度**：`pet3d/pet3d.js` 新增 `computePixelRatio()`，允许像素比降到 1 以下（最低 0.5，上限 2），修复 100% / 125% DPI 缩放下卡顿降档无效的问题。
- **渲染崩溃与 WebGL 恢复**：`main.cjs` 监听 `render-process-gone`，60 秒内最多自动重载 2 次（600ms / 1200ms 退避）并清理拖动状态；`pet.js` 对 WebGL 上下文丢失 / 初始化失败在 60 秒内有限重试最多 3 次自动回到 3D，重新打开 3D 开关可立即重置重试。
- **拖动状态清理**：`pet.js` 新增 `lostpointercapture`、窗口 `blur`、`pagehide` 清理拖动并通知主进程结束拖动，避免失焦或丢失指针后状态卡住。
- **验证**：新增 `test/review-fixes.test.cjs`，10 个测试文件 **78/78 通过**；真实 Folia 0.8.2 验证减少动画下睡眠低头、DPR 1.25 自适应降档到 0.625、WebGL 上下文丢失自动重试回到 3D、渲染进程崩溃自动重载恢复、拖动失焦清理与位置恢复、大动作后小动作冷却。

## 0.7.0 — 2026-12-23 修订（版本号仍为 0.7.0）

- **自主行为不再被听歌打断**：`pet3d/behavior-core.js` 的行为导演改为在待机 `idle` 与听歌 `play` 下都放行；听歌时保留当前播放摇摆并叠加自主动作，待机 ↔ 听歌切换不取消当前动作；只有暂停睡觉 `sleep` 或点击开心才清理/打断；听歌时也会偶尔冒出短句气泡（短暂替换歌词后恢复）。
- **移除番茄钟**：删除 `lib/care.cjs` 番茄钟状态机与 `formatClock`、`lib/config.cjs` 两个番茄钟配置项、`main.cjs` 右键/命令/设置入口与日志、`client.mjs` 设置项（18→16）与命令（16→15）、`lib/growth.cjs` 两个番茄钟成长事件、`pet.css` 番茄钟气泡样式；`test/care.test.cjs`、`test/growth.test.cjs`、`test/config.test.cjs`、`test/behavior.test.cjs`、`test/manifest.test.cjs` 同步更新并新增旧字段丢弃断言。
- **兼容旧存档**：旧 `config.json`、`care.json`、`growth.json` 中的番茄钟字段读取时自动丢弃，原有成长值保留；配置版本仍为 2，版本号保持 `0.7.0`。
- **验证**：9 个测试文件 **72/72 通过**；真实 Folia 验证听歌时保持摇摆并触发自主行为、暂停清理、番茄钟入口已消失。

## 0.7.0 — M6 噜噜造型重塑、自主行为与互动（2026-12-23）

### 新增

- **P1 噜噜 3D 造型与表情重塑**（`pet3d/lulu-model.js`）：重做比例与暖色板——更圆更宽的头、橙色大口鼻、大蓝眼黑瞳、细弧微笑与半垂眼睑、更宽短裤短脚、自然下垂的手臂；新增喂橘子道具 `treatOrange`；`updatePose` 支持闭眼弧线、张口 / 圆口、咀嚼、闭眼泡澡、影子抬升等动作叠加，保留 `reduced` 0.45 幅度与 2D 回退。
- **P2 噜噜自主行为导演**（`pet3d/behavior-core.js`）：动作库 `daydream / lookAround / earFlick / stretch / yawn / bellyPat / headScratch / wiggle / hop / sniff / peek / shy` 与手动 `eat / bath`；权重 + 9～26 秒冷却 + 最近动作降权 + 精力 / 无聊 / 心情缓慢漂移；约每 6～12 秒自动挑一个动作（减少动态效果时更长），待机与听歌时都会触发（听歌时保留摇摆并叠加动作，2026-12-23 修订），暂停睡觉 / 提醒时清理，点击 / 摸头可打断；鼠标停留累计兴趣并优先 `peek`；系统「减少动态效果」只选 `reducedOk` 动作且幅度约 0.45。
- **偶尔冒泡**：约 68～126 秒冷却、55% 概率在头顶显示一句短气泡（待机或听歌时均可出现，仅在无提醒 / 睡眠 / 其他短时气泡时；听歌时短暂替换歌词后恢复，2026-12-23 修订）。
- **P3 桌面短距离散步**：`desktopRoam` 默认开启；首轮约 26～52 秒后、此后每 32～62 秒考虑一次，以 1350～1800ms 平滑水平移动 24～58px，左右随机并保留边界；仅在空闲、可见、未锁定、未拖拽、无管理窗口、无提醒时进行；修复了空闲判定误用 `snapshot.state !== 'idle'`（实际空闲为 `stopped`）导致永不触发的问题，改为 `visualState(snapshot) !== 'idle'` 并加测试防回归。
- **P4 摸摸头 / 喂橘子 / 泡澡互动**：右键「和噜噜互动」子菜单（仅噜噜显示）提供三种互动——摸头触发开心动作 + 爱心 + 气泡「嘿嘿，好舒服～」；喂橘子空闲 3D 时触发 `eat` + 气泡「啊呜～橘子好甜！」；泡澡进入 `is-bathing`、显示 DOM 泡泡层与 3D 闭眼泡澡约 3.4 秒 + 气泡「洗香香～」；每次互动记一次 `click` 成长（+2）。
- **配置与真实入口**：配置新增 `autonomousBehavior`、`autonomousBubble`、`desktopRoam`（均默认 `true`，旧配置自动迁移）；设置页新增「噜噜自主行为」「噜噜偶尔冒泡」「桌面散步」3 个开关（移除番茄钟后共 16 项设置）；命令面板新增 `pet-toggle-autonomy`、`pet-toggle-autobubble`、`pet-toggle-roam`（移除番茄钟后共 15 个命令）；右键菜单新增「和噜噜互动」子菜单与顶层「桌面散步」，为避免原生菜单高度超出屏幕，将旧顶层「重置位置」「打开 Folia 主窗口」移到命令面板（双击桌宠仍可唤起主窗口）；版本显示 `桌面宠物 v0.7.0 · M6`。
- **文档与交付**：更新 `README.md`、`MARKET.md`、`mod.json`，新增 M6 预览图（1280×720），生成 `desktop-pet-m6-v0.7.0.zip`。

### 测试

- 新增 `test/behavior.test.cjs`，9 个测试文件共 **75/75 通过**。
- `pet.html` 集成测试与 840px / 420px / 140px 多状态截图通过；真实 Folia 0.8.2 干净空闲 profile 验证自主行为（`lookAround / daydream / earFlick / sniff / peek / bellyPat` 等）、关闭自主行为 9 秒无动作与重开恢复、摸头 / 喂橘子 / 泡澡、桌面散步（日志与窗口 x 位移）均通过。

## 0.6.0 — M5 原创 Q 版 3D 小核（2026-12-22）

### 新增

- **原创 Q 版 3D「小核同学」**（`pet3d/xiaohe-model.js`）：保留「小核同学」名字与蓝白科技感，重做为软萌圆润的 Q 版造型——奶白大圆脸、天空蓝软胶头身、蓝白发光耳机与头带、大眼双层高光与青色下光、粉色腮红、白色大肚皮与胸口发光原子徽章、蓝色短腿配奶白靴、头顶发光球与两条倾斜原子轨道和电子；完全程序化、无外部模型或贴图，离线可用。
- **四态实时动画**：待机呼吸、眨眼与张望；听歌双臂上举摇摆、耳机发光、漂浮音符，并叠加 M4 节拍弹跳与倾斜；睡觉坐下闭眼、头歪与 Zzz；点击开心跳跃、举手、弯弯笑眼、张口粉舌与爱心。系统「减少动态效果」下保持 0.45 幅度温和反馈。
- **多模型 3D 渲染接入**：`pet3d/pet3d.js` 按 `model/skin` 选择 `Pet3DXiaohe` / `Pet3DLulu`，并为两套模型配置独立灯光（小核使用中性冷白以保住天空蓝）；`pet3d/anim-core.js` 的 `shouldUse3D` 分别读取 `xiaohe3d` / `lulu3d`，两套开关互不影响，自定义形象始终使用 2D；`pet.js` 支持内置 3D 实例销毁与重建，可在同一画布反复切换小核 / 噜噜。WebGL 不可用或上下文丢失时自动回退 2D。
- **配置与入口**：配置新增 `xiaohe3d`（默认 `true`，旧配置自动补齐），`lulu3d` 保持原有行为；右键菜单按当前内置形象显示「小核 3D 形象」或「噜噜 3D 形象」（自定义形象时隐藏），菜单底部更新为 `桌面宠物 v0.6.0 · M5`；设置页新增「小核 3D 形象」「噜噜 3D 形象」两个开关；主进程新增 `toggle-xiaohe3d` / `set-xiaohe3d` 命令并支持 `apply-settings` 白名单、日志与状态返回；视线跟随按当前内置形象读取各自 3D 开关。
- **2D 回退素材更新**：用新 3D 小核渲染四态透明图并归一化为 512×512 PNG，替换 `skins/xiaohe/{idle,play,sleep,happy}.png`；`skin.json` 更新为 M5 原创 Q 版 3D 小核离线渲染说明。旧官方素材与旧 `skin.json` 已备份至 `_backup/skins-xiaohe-before-m5-20261222-234902/`。
- **文档与交付**：更新 `README.md`、`MARKET.md`、`mod.json` 与 M5 预览图（1280×720），新增 `CHANGELOG.md` 0.6.0 记录，生成 `desktop-pet-m5-v0.6.0.zip`。

### 测试

- 更新 `test/pet3d.test.cjs`、`test/manifest.test.cjs`、`test/config.test.cjs`，8 个测试文件共 **66/66 通过**。
- `pet.html` 集成测试通过：小核默认/140px 透明渲染与视线跟随、听歌/睡觉/点击开心、小核 ↔ 噜噜切换与重建、关闭小核 3D 回退 2D 且不影响噜噜、自定义始终 2D、WebGL 上下文丢失回退、隐藏暂停恢复与减少动态效果。
- 真实 Folia 0.8.2 验证通过：启动日志 `activate version=0.6.0 stage=m5`、旧配置自动补 `xiaohe3d=true`；真实切换小核 3D、360px 听歌与点击开心截图、关闭/开启小核 3D 的 2D 回退与恢复、切换噜噜再切回小核、右键动态菜单（小核显示「小核 3D 形象 / v0.6.0 · M5」、噜噜显示「噜噜 3D 形象」）、设置页两个开关真实点击并验证桌宠同步切换。

## 0.5.0 — M4 节拍律动（2026-12-22）

### 新增

- **Folia 播放音频旁路采样**：激活时透传包装 `AudioNode.prototype.connect`，只记录 Folia 播放链路中连接到 `destination` 的 `AnalyserNode`（`fftSize === 2048`），每 50ms（20Hz）读取 float dBFS 频谱（40–180Hz / 180–2000Hz / 2000–10000Hz）与时域 RMS；不改变音频路由、不发声、不访问麦克风、不请求录音权限，与「实时变调」等包装 `connect` 的模组兼容。
- **节拍检测引擎（`lib/beat.cjs`）**：43 帧（约 2.1 秒）自适应基线 + 加法阈值、单帧跳升起音过滤、360ms 不应期（约 166 BPM 上限，过滤约 300ms 的过密鼓点）、脉冲 190ms / 等级 520ms 衰减与 1.4 秒活跃保持；每拍左右交替。
- **2D 与噜噜 3D 律动**：听歌播放中随鼓点弹跳、左右摇摆、轻微压缩拉伸；2D 通过独立 `.pet-rig` 变换层实现，不破坏原 CSS 动画；3D 由 `anim-core.js` / `lulu-model.js` 在 `play` 权重下驱动，头、肩、橘子、耳朵、手臂、西瓜与接地影子联动；系统「减少动态效果」下幅度按 0.45 温和缩放。
- **强度可调与三个真实入口**：设置页新增「节拍律动」开关与 20～100 强度滑杆（默认 60）；右键菜单新增顶层勾选项「节拍律动（强度 N）」；命令面板新增「桌宠：切换节拍律动」（命令总数 13 个，可绑定全局快捷键）。
- **配置与状态**：新增 `beatReactive`（默认 `true`）、`beatIntensity`（默认 `60`）字段；配置版本仍为 2，旧配置自动补齐默认值；新增 `beat-frame` RPC 与节拍状态广播；关闭、暂停、停止或静音时脉冲 / 等级 / 3D 状态自动回落；调试接口 `window.__foliaPetBeatDebug()`。
- **文档与交付**：更新 `README.md` 与 M4 预览图（1280×720），新增 `CHANGELOG.md`、`MARKET.md`，生成 `desktop-pet-m4-v0.5.0.zip`。

### 测试

- 新增 `test/beat.test.cjs` 并扩充 `test/config.test.cjs`、`test/pet3d.test.cjs`、`test/manifest.test.cjs`，共 8 个测试文件 **65/65 通过**（新增约 300ms 密集八分鼓点被 360ms 不应期过滤的测试）。
- 真实 Folia 0.8.2 验证通过：默认 140px、DPR 1.25，`hooked:true`、`analysers:1`；播放真实歌曲时 8 秒约 6～11 拍，2D / 3D 律动持续更新；设置页控件、命令面板、右键菜单、暂停回落与恢复、切歌 / 关闭清零均工作正常。

## 0.4.0 — M3 喝水 / 久坐提醒与成长档案（2026-12-22；原番茄钟已于 2026-12-23 移除）

### 新增

- **番茄钟（已移除）**：v0.4 曾提供专注 / 休息计时，2026-12-23 已从运行代码、设置页、右键菜单、命令面板与成长事件中全部删除；旧存档字段自动丢弃。
- **喝水提醒**：默认开启、每 45 分钟一次（15～180 分钟可调），到点气泡 + 开心动作，点击桌宠 / 右键 / 命令面板三维打卡，+5 成长值并显示绿色反馈气泡，20 秒未打卡自动收起。
- **久坐提醒**：默认开启、每 60 分钟一次（20～240 分钟可调），交互同喝水；两类提醒重叠时先显示喝水。
- **成长档案**：本地 `growth.json` 记录等级（每 100 成长值 1 级）、成长值、陪伴天数与互动统计；成长值：点击 +2（800ms 防连点）、喝水 +5、起身 +5（原专注 +20 / 休息 +5 随番茄钟移除）；右键顶部与命令面板可查看。
- **设置页与状态**：提供喝水 / 久坐 / 成长状态命令入口与右键菜单项；`care.json`、`growth.json` 原子写入与损坏回退。
- **小核同学 3D 化**：按确认方案延后，保留小核同学 2D、噜噜 3D 与自定义形象 2D。

### 测试

- 新增 `test/care.test.cjs`、`test/growth.test.cjs` 覆盖提醒状态机与成长存档；真实 Folia 0.8.2 验证气泡、打卡与右键菜单（番茄钟相关验证已随功能移除）。

## 0.3.0 — M2.5 噜噜 3D（2026-12-22）

### 新增

- **噜噜 3D v2 原版造型**：按「水豚噜噜」原版 3D 形象重做的程序化模型——金黄头身、与头部一体软渐变的橙色大口鼻、橙色短裤、头顶带绿梗橘子、蓝白大眼与高光；哑光软胶材质与暖光棚拍布光，无外部模型或贴图，离线可用。
- **真 3D 实时渲染**：本地打包 Three.js（MIT，`vendor/three.pet.min.js`），透明 WebGL 画布；待机（呼吸、眨眼、抖耳、张望）/ 听歌（抱西瓜摇摆）/ 睡觉（坐下闭眼 + Zzz，关闭视线跟随）/ 点击开心（约 0.92 秒跳跃、举手、眯眼、爱心）四态动画。
- **鼠标视线跟随**：主进程每 100ms 推送桌面鼠标方向，头部与眼珠朝鼠标平滑微转（±12°）。
- **开关与回退**：右键顶层「噜噜 3D 形象」开关（`lulu3d`，默认开启）；WebGL 不可用、初始化失败或上下文丢失时 1 秒内自动回退 2D 噜噜。
- **动态效果降级**：系统开启「减少动态效果」时保留温和呼吸 / 轻摆 / 眨眼 / 视线跟随与小回应，大幅动作约减半。
- **性能**：真实 Folia 0.8.2（AMD Radeon R7 200 / D3D11）140px 下约 60 FPS，画布 175×175（DPR 1.25），透明度与角落 alpha 正常。

### 测试

- 新增 3D 纯逻辑相关单元测试；完成真实 Folia 多状态、多角度与 WebGL 回退验证。

## 0.2.0 — M2 自定义形象（2026-12-22）

### 新增

- **形象管理窗口**：独立深色管理窗口，支持预览、改名、复制、删除与设为当前；与桌宠实时同步。
- **导入格式**：PNG、GIF、APNG、WebP、JPEG（单张 ≤25 MB），校验扩展名与文件头，GIF / APNG / WebP 动图保留原始帧。
- **简单单图模式**：一键选择单张图片作为新形象，四态共用一图，原有摇摆 / Zzz / 跳跃 / 爱心照常叠加；可随时更换图片。
- **按状态替换（高级编辑）**：支持四态（`idle` / `play` / `sleep` / `happy`）分别替换图片；非待机状态清除后回退待机图并清理旧文件。
- **复制默认皮肤**：可将「小核同学」「噜噜」复制为四态自定义副本再修改。
- **存储位置**：`mods-data/desktop-pet/files/skins/<自定义ID>/`，不影响安装目录摘要；提供「打开形象文件夹」按钮。
- **兼容**：右键顶层「切换为下一个形象」循环切换；删除当前自定义形象自动回到小核同学。

### 测试

- 新增自定义形象存储与校验测试；真实 Folia 验证导入、切换、管理窗口同步。

## 0.1.0 — M1 正式皮肤、默认 140px 与完整体验（2026-12-22）

### 新增

- 两套内置正式皮肤：**小核同学**（CIRA 科普数字形象官方素材）与**噜噜**（原版「水豚噜噜」表情包透明抠图），各四态 512×512 PNG。
- 默认尺寸从 220px 缩小为 **140px**（范围 100～360px，预设 100 / 120 / 140 / 160 / 200 / 260 / 320），旧 220px 配置自动迁移。
- 右键菜单整理为全部顶层：成长档案、切换形象、歌词气泡、喝水 / 久坐提醒、鼠标穿透、置顶、大小循环、重置位置、打开主窗口、隐藏、版本信息。
- 歌词气泡（最多两行，切歌显示「歌名 · 歌手」3.6 秒）、状态动画（待机 / 听歌 / 休息 Zzz / 点击开心）与爱心互动。
- 设置页与命令面板完整控制，配置版本升级为 2（旧配置自动迁移）。

### 测试

- 扩充配置、状态、清单测试并补充真实 Folia 验证。

## 0.1.0 — M0 项目骨架（2026-12-22）

### 新增

- 独立的 Folia 2 模组骨架（`id: desktop-pet`）：透明无边框置顶窗口、跳过任务栏、默认贴右下角。
- 左键拖动、边界保护、右键菜单、鼠标穿透（`setIgnoreMouseEvents`）、置顶、重置位置、显示 / 隐藏。
- Folia 设置页与命令面板入口、播放快照轮询与渲染层 RPC、歌词气泡、本地配置与日志。
- 最小权限：`playback.read`、`filesystem.data`；页面不联网。
- 建立基础单元测试，并完成本地 Folia 0.8.2 部署验证。