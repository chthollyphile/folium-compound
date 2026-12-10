# folia-black-queue —— 纯黑播放队列模组（多列铺满 + 字号自适应）

在 folia 主页增加一个新页面：**纯黑背景**，当前播放队列的全部歌曲
（歌名 + 歌手名）以**多列网格铺满屏幕**展示，**列数与字号随屏幕自适应**，
在装得下的前提下取能一屏看完全部歌曲的最大字号；**鼠标左键点击任意一格即播放**。正在播放的歌曲文字用**白色边框**框起，下一首用**浅白色边框**框起，一眼分清当前与下一首。
<img width="1892" height="1043" alt="preview" src="https://github.com/user-attachments/assets/f9a152f5-5cb1-4801-ba12-294cafd632e7" />

## 文件

| 文件 | 说明 |
| --- | --- |
| `mod.json` | 模组清单（id、权限、入口声明） |
| `client.mjs` | 渲染端源码，通篇中文注释：页签注册、多列布局试排算法、点击播放、高亮同步、清理逻辑 |
| `README.md` | 本文件 |

源码目录：`yuanma/folia-black-queue/`。它是完整的模组目录，可直接使用。

## 安装（两种方式，任选其一）

1. **复制到开发目录**：把 `folia-black-queue` 整个文件夹复制到
   `folia-major-0.8.2/mods/` 下，重启 folia（开发版会自动扫描 `mods/`）。
2. **打包 zip 安装**：把文件夹打包成 `folia-black-queue.zip`，
   拖进 folia 的「设置 → 模组」面板，按确认窗启用即可。

启用后，首页导航会出现「播放队列」页签；也可以在命令面板（Ctrl/Cmd+K）
运行「打开纯黑播放队列」。拖大/拖小窗口，列数和字号会实时重排。

## 权限

清单只声明了 `playback.control` 一个权限：

- 读队列（`getQueue`）、读当前歌曲（`getState`）是只读 API，不需要权限；
- 点击播放（`playQueueItem`）会改变播放状态，所以需要 `playback.control`。

## 布局算法（client.mjs 第 4 节 computeFit 的注释有完整公式）

给定可用宽度、可用高度和歌曲数：

1. **字号上限由屏幕决定**：上限 = min(宽/64, 高/16)，再夹进 [13px, 30px]
   —— 屏幕越大字越大，小窗自动变小。
2. **从大往小逐级试排字号**：每个候选字号算一遍
   「每格所需宽度（Canvas 实测歌名文本宽的 80 分位）→ 能放几列 → 几行 → 总高度」，
   第一个总高 ≤ 可用高的字号胜出 —— 即「一屏装下全部歌曲的最大字号」。
3. **装不下时**（如几百首歌塞进小窗）：用最小字号 10px 多列滚动，
   歌手名约 8px。极端长队列不可能兼顾「一屏看完」和「可读」，此时优先可读。
4. 装得下时列表行高用 `1fr` 拉伸铺满可用高度，格子里的两行字垂直居中。

## 其他实现要点（对应 client.mjs 的分段注释）

- **页签注册**：`folium.registries.homeTabs.register({...})`，`mount` 在 ShadowRoot 里建 DOM。
- **读全队列**：`getQueue({ offset, limit: 500 })` 分页读，用 `version` 校验一致性。
- **点击播放**：`playQueueItem(item.index, item.song.ref)`，带 ref 乐观校验，播错歌的窗口被堵死。
- **实时同步**：`playback.queueChanged` 重读重渲染；`playback.songChanged` / `playback.loopModeChanged` 重算白框与浅白框。
- **尺寸变化**：`ResizeObserver` 监视滚动区，窗口缩放时只重排字体/列数，不重建节点。
- **清理**：mount 返回的清理函数取消订阅并断开 ResizeObserver；`activate` 的清理注销页签与命令。

## 注意事项

- 展示的是**当前播放队列**，不是某个歌单；个人 FM 时为当前 FM 批次，
  外部 Stage 播放时点击会被拒绝并弹 toast。
- 需要 Folium 1.5+（`homeTabs`）。Folia 0.8.2 满足。
- 未签名模组，显示「未验证」属正常；清单没写 `preview` 只是检查脚本提醒，不影响加载。
