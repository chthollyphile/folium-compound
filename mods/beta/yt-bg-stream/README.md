# YouTube Stream Background Music Videos and Performances

在歌词后面播放当前歌曲的 YouTube 视频，并自动与音乐同步。
Plays the current song's YouTube video behind the lyrics, in sync with the music.

> **测试版 / Beta**
> 本模组仍在测试中，偶尔可能出现卡顿或停顿。
> This mod is still being tested. Some stutters or freezes may happen.

![Player](preview.jpg)

| 控制面板 / Panel | 设置 / Settings |
| --- | --- |
| ![Panel](docs/panel.jpg) | ![Settings](docs/settings.jpg) |

## 中文

播放一首歌，它的 MV 就会出现在 Folia 播放页的歌词后面，画面与音乐同步。视频始终静音，声音仍来自你的播放器。

### 工作方式

1. **找视频**：用歌名和歌手搜索 YouTube，再按标题、歌手、时长和频道挑选，避开翻唱、反应视频和预告。
2. **对齐**：比对录音室版和视频的声音，算出视频该从哪里开始。首次约需 10 秒，结果会保存，下次直接使用。
3. **处理剪辑**：很多 MV 带有片头、剧情或删减，与歌曲长度不同。模组会找出每一处剪辑，在正确的时间跳到对应画面。

### 使用方法

播放歌曲，移动鼠标，点击左下角的按钮打开面板：

| 选项 | 作用 |
| --- | --- |
| MV、表演版、舞蹈、现场、可视化 | 选择想看的视频类型 |
| 更换视频 | 从列表中选择，或粘贴 YouTube 链接；模组会记住每首歌的选择 |
| 微调 | 每次移动 0.1 秒，按住 Shift 为 1 秒；按歌曲保存 |
| 重试 | 重新比对音频 |
| 画质 | 默认适合屏幕，也可选 480p 到 4K（取决于视频本身） |
| 强度 | 调节视频明暗，让歌词更清楚 |
| 隐藏 | 隐藏控件，按 Alt+B 恢复 |

界面语言可在模组设置中选择：中文、English、日本語、한국어、Português。

### 安装要求

Windows 桌面版 Folia，以及 [yt-dlp](https://github.com/yt-dlp/yt-dlp)。在终端运行 `winget install yt-dlp`，然后重启 Folia。

### 遇到问题

- **视频不对**：在面板中更换，或粘贴链接。
- **画面与音乐不同步**：先点“重试”，再用微调。现场版如果与录音室版差别很大，可能无法自动对齐。
- **卡顿**：把画质降到 720p 或 480p。
- **没有视频**：确认已安装 yt-dlp；有些歌曲在 YouTube 上没有合适的视频。

## English

Play a song and its music video appears behind the lyrics on Folia's player page, in time with the music. The video is always muted; the sound still comes from your player.

### How it works

1. **Finds the video**: searches YouTube by title and artist, then picks by title, artist, length and channel, avoiding covers, reactions and teasers.
2. **Lines it up**: compares the sound of the studio track with the sound of the video to work out where the video should start. This takes about 10 seconds the first time. The result is saved for next time.
3. **Handles edits**: many videos have an intro, story scenes or cuts, so they don't match the song's length. The mod finds each cut and jumps to the right scene at the right moment.

### How to use it

Play a song, move the mouse and click the button at the bottom left to open the panel:

| Option | What it does |
| --- | --- |
| MV, Performance, Dance, Live, Visualizer | Chooses the kind of video |
| Change video | Pick from the list or paste a YouTube link; the choice is remembered for each song |
| Fine-tune | Moves the video by 0.1 s, or 1 s with Shift; saved for each song |
| Redo | Compares the audio again |
| Quality | Fits your screen by default, or 480p to 4K when the video has it |
| Intensity | Makes the video lighter or stronger so the lyrics stay readable |
| Hide | Hides the controls; Alt+B brings them back |

The interface language is in the mod's settings: 中文, English, 日本語, 한국어 or Português.

### Requirements

Folia for Windows and [yt-dlp](https://github.com/yt-dlp/yt-dlp). Run `winget install yt-dlp` in a terminal, then restart Folia.

### If something goes wrong

- **Wrong video**: change it in the panel or paste a link.
- **Out of sync**: click Redo, then use Fine-tune. A live version that differs a lot from the studio one may not line up by itself.
- **Stuttering**: lower the quality to 720p or 480p.
- **No video**: check that yt-dlp is installed. Some songs have no suitable video on YouTube.

## 隐私与网络 / Privacy and network

| 目标 / Destination | 内容 / What is sent |
| --- | --- |
| YouTube (yt-dlp, i.ytimg.com) | 歌名、歌手用于搜索；视频 ID / Song title and artist for the search; video IDs |
| sponsor.ajay.app | 仅在音频同步失败时发送视频 ID / Video ID, only when audio sync fails |
| 你填写的 AI 地址 / The AI address you set | 仅在填写密钥、显式授权当前地址（非回环地址仅允许 HTTPS）且其他方式失败时：歌名、歌词前几行、字幕前几行；更换地址后自动暂停直至重新授权 / Only when a key is set, explicitly authorized for the current endpoint (HTTPS required for non-loopback), and all else fails: title, first lyric and subtitle lines; changing the URL pauses fallback until re-authorized |

- 分析用的音频通过管道在内存中解码（仅在极少数容器需要时才使用缓存目录中的临时文件并在解码后立即删除）。视频缓存在模组的缓存目录，最多 12 个文件、约 1.5 GB。
  Audio used for analysis is decoded in memory via pipes (falling back to a temporary file deleted right after decoding only when required by a container). Videos are cached in the mod's cache folder, up to 12 files or about 1.5 GB.
- 所有控制请求都通过宿主 RPC 处理；本地媒体服务只监听 `127.0.0.1` 随机端口，禁用通配 CORS，限制允许的来源，并在启动时生成随机凭据，每次播放只签发对应令牌，未授权请求不会启动进程、联网或写缓存。
  All control requests use host RPC. The local media server only listens on an ephemeral `127.0.0.1` port with no wildcard CORS, restricts allowed origins, generates a random per-launch credential, and issues per-media tokens so unauthorized requests cannot spawn processes, access the network, or write to cache.

## 版权与致谢 / Credits

- 截图中的歌词和歌词动画来自 Folia 及其他创作者，不属于本模组。本模组只在歌词后面添加视频。
  The lyrics and lyric animations in the screenshots come from Folia and other creators. They are not part of this mod, which only adds the video behind them.
- 视频和音乐版权归原作者所有。Videos and music belong to their owners.

## 许可证 / License

[MIT](LICENSE) © 2026 PrincessMatt
