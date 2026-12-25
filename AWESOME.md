# Awesome-Folia

<!-- 由 awesome.json 生成（tools/lib/awesome.mjs），不要手改 / Generated from awesome.json -->

不收进本仓库、以外部链接登记的 Folia 相关作品：音源模组、系统插件、外部程序、开发工具等。它们没有经过 Folium 签名，
安装和使用前请自行判断；有问题请到各自的仓库反馈。登记新作品：开一个「Awesome-Folia 登记」issue。

Folia-related works kept elsewhere and listed here as links. They are not signed by Folium; report problems to their own repositories.

## 音源模组 / Source mod

- [B站音源(bilibili for Folia)](https://github.com/qingxian997/folia-bilibili-source) — [@qingxian997](https://github.com/qingxian997) · 音源 · 可在应用内安装 / installable in the app  
  Folium 2 原生 bilibili 音源：扫码登录，把自建/收藏的收藏夹与 UP 主合集接入书库；搜索全站视频，播放用视频自身音频，歌词用 CC 字幕或跨平台匹配，探索页读首页推荐。
- [哔哩哔哩音源](https://github.com/ListenRainToSelf/folia-bilibili-music) — [@ListenRainToSelf](https://github.com/ListenRainToSelf) · 音源 · 可在应用内安装 / installable in the app  
  把哔哩哔哩接入 Folia 的第三方音源：搜索 B 站视频当歌听，只拉取 DASH 音频流播放；开启 MV 模式后把播放页背景换成当前视频；用视频的 CC/AI 字幕当歌词（WBI 签名接口 + aid/cid 归属校验）；支持手机号验证码/密码/扫码登录、收藏夹同步，以及每日推荐、私人 FM 和探索页。需要 Folia 0.8+，并在设置里开启「社区模组」；字幕与收藏夹需要登录 B 站。
- [Online Music Source](https://github.com/wumeng114514/folia-lx-music-mod) — [@wumeng114514](https://github.com/wumeng114514)  
  在线音源适配器，支持多平台搜索和播放。原为先行测试模组（1.0.2，Folium 1 的 omni.providers），2026-11 按音源政策移出仓库。
- [网易云音乐（folium-netease）](https://github.com/irtrdr/folium-netease) — [@irtrdr](https://github.com/irtrdr) · 音源 · 可在应用内安装 / installable in the app  
  呜哇～前辈们好！这是本喵从 Folia 的内置网易云音源抠出来的非官方第三方模组 desu（｀・ω・´）在不带网易云的 Folia 上，它用 sources\[\].claims 接管 netease 音源，原来的登录、歌单、历史和队列都能接着用喵！功能：扫码登录、搜索、播放、逐字歌词、曲库与云盘、听歌排行、每日推荐与私人 FM、探索页、歌单改动与听歌上报；也能只用于歌词和元数据匹配。桌面版在模组的工作线程里内嵌 NeteaseCloudMusicApi Enhanced 4.41.1（上游已归档，版本钉死）。需要 Folia 0.8.2+，模组未签名，要先在设置里打开「社区模组」（＞﹏＜）自带网易云的 Folia 不会让它替换自带的。仓库还附网页版模块 web.mjs 和 Docker 后端镜像，给自己部署网页版的前辈用。和 Folia 官方无关，有问题请来本仓库报喵！
- [GD 音乐台音源](https://github.com/xiang1234-bit/folia-gdstudio-source) — [@xiang1234-bit](https://github.com/xiang1234-bit) · 音源  
  基于 Folium 2 规范封装的 GD 音乐台（music.gdstudio.xyz）第三方音源模组。支持网易云（netease）、JOOX、Bilibili 等上游平台切换与搜歌，支持最高 Hi-Res（999）无损播放与自动回退、按需缓存封面代理、原文与翻译歌词获取以及网易云歌曲精确跨源对应；内置热门榜单并支持在首页「歌单」与「探索」页导入/同步歌单（支持网易云用户 UID、单张歌单 ID/链接，以及 GD 音乐台网页端导出的本地 JSON 备份）。 前提与说明： 1. 需在 Folia「设置 → 模组」中开启「社区模组」后，从仓库 Releases 下载 zip 安装并启用。 2. 接口与数据来源为 GD 音乐台公开 API（music-api.gdstudio.xyz），存在频率限制（约 5 分钟 50 次请求），仅供个人学习与研究使用，请勿用于商业用途。
- [酷狗音乐概念版音源](https://github.com/ListenRainToSelf/folia-kugou-concept) — [@ListenRainToSelf](https://github.com/ListenRainToSelf) · 音源 · 可在应用内安装 / installable in the app  
  面向 Folia 桌面版的第三方酷狗音乐概念版音源（协议来自 EchoMusic / KuGouMusicApi 1.6.3，不隶属于酷狗或 Folia）。用酷狗音乐概念版 App 真实扫码登录后，可搜索、播放歌曲并取逐字 KRC 歌词；支持标准、极高、无损与 Hi-Res 四档音质，以及曲库、推荐、云盘、排行和歌单能力。需 Folia 桌面版（在 v0.8.4 Windows 实测）并开启「社区模组」。登录会话仅存本机，账号与播放请求只发给酷狗，不上传到开发者服务器。默认不上报播放；仅当用户在 Folia 开启播放记录上报时，才将结算的收听记录发送到其本人酷狗账号的听歌历史。不下载或执行远程代码。许可证 AGPL-3.0-or-later。
- [酷狗歌单源](https://github.com/YaoChenMioYow/folia-mod-kugou-playlist-source) — [@YaoChenMioYow](https://github.com/YaoChenMioYow) · 音源 · 可在应用内安装 / installable in the app  
  把\*\*你登录的酷狗音乐账号\*\*的歌单与官方推荐共享给其他 Folia 模组使用的数据桥模组（Folium 2 契约）。 - \*\*登录\*\*：手机号 + 短信验证码（酷狗官方验证码端点）。登录凭据自带 t1，直接进入 login\_token 续签链，长期有效。凭据只存本模组自己的加密数据目录，不读取宿主或其他模组的任何数据，登出即清除。 - \*\*账号歌单\*\*：拉取账号下创建/收藏的歌单及曲目（30 分钟缓存，800ms 限频，429 冷却）。 - \*\*官方推荐\*\*：与 Folia「推荐」页同源——每日推荐 + 全部 6 张卡片（VIP 专属推荐/私人专属好歌/小众宝藏佳作/喜欢这首歌的TA也喜欢/概念er新推/潮流尝鲜），共约 210 首。 - \*\*磁盘交接\*\*：数据写成 \`mods-data/kugou-playlist-source/files/export.json\`（rpc 跨模组隔离，故走与「听歌档案」同款的磁盘只读交接），消费方用自己的文件能力只读；关闭「暴露」或登出时立即删除，凭据永不导出。 - \*\*消费方\*\*：「AI 推荐音乐」v3.2.0+ 读取 export.json 并入推荐候选池。
- [酷我音乐](https://github.com/XMIN-AWA/folia-kuwo-music) — [@XMIN-AWA](https://github.com/XMIN-AWA) · 音源 · 可在应用内安装 / installable in the app  
  酷我音乐音源。装上后可直接在 Folia 里搜索、播放酷我的歌，不需要本地服务。 支持标准（128k mp3）/ 高品（320k mp3）/ 无损（flac）/ 至臻母带（Hi-Res FLAC，实测 24bit/192kHz）四档音质；推荐歌单可点进去看曲目并播放，另有歌单、歌词、封面。登录支持手机酷我 App 扫码，或自动读取电脑版酷我登录态。 0.0.2 起支持母带（mflac 本地解密，首次播放需下载解密，缓存 8 首，失败自动退回无损）。 需要 Folia 0.8.0 及以上（folium 2 音源接口）。
- [LX 音源适配 / LX Source Adapter](https://github.com/paysonx/folium-lx-source) — [@paysonx](https://github.com/paysonx)  
  用户确认导入 LX 脚本后解析播放地址；搜索和歌词用你在 Folia 登录的平台账号读取。不内置音源脚本或链接。原为先行测试模组（0.1.1），2026-11 按音源政策移出仓库。
- [洛雪音源 Pro](https://github.com/zakumer/folia-lxmusic_pro-mod) — [@zakumer](https://github.com/zakumer) · 音源  
  把洛雪（LX Music）的音源脚本、歌单、搜索与排行榜搬进 Folia 的一体化音源模组。支持网易云/QQ/酷狗/酷我四平台搜索合并与按平台筛选；同时装入多个音源脚本并在播放时逐个尝试、按音质逐级降档，单次调用 1.6 秒硬超时，卡住即换脚本；播放失败或识别到不足 20 秒的假音频时，先同平台换源、必要时跨平台找同名歌曲，并用 replaceQueue 原位替换，不打断歌单与播放顺序。另含 LX 歌单导入（直接读 lx.data.db，免装 SQLite）、排行榜、脚本管理与「换源」面板。前置条件：Folia 0.8.2 / Folium 2；安装后需在设置里启用音源并导入你自己的 LX 音源脚本（脚本由第三方提供，模组不内置）。 \<img width="697" height="445" alt="屏幕截图 2026-12-05 161147" src="https://github.com/user-attachments/assets/049dc35c-5eda-4d0c-b6e1-8385842004b4" /\>
- [MusicFree 插件桥接](https://github.com/reprfpxmau/folia-mod-musicfree-bridge) — [@reprfpxmau](https://github.com/reprfpxmau) · 音源  
  把 MusicFree 的插件订阅接入 Folia：订阅中的每个插件会被注册为歌曲源（provider），支持搜索、播放与歌词。 主要功能：粘贴订阅地址或插件脚本批量加载音源，订阅持久化、重启自动恢复；播放面板的 M 标签可把 MusicFree 歌单导入播放队列（增量只解析新歌）；支持从 WebDAV 备份读取歌单入库并写回；封面补全（歌单自带 → 插件详情 → 同类插件 → 专辑）；已导入的 B 站歌曲可直接播放。 前提：Folia 0.7.29 及以上，需在设置里启用本模组；插件订阅地址需用户自备。使用 experimental 的 omni.providers 注册音源。安装与说明见仓库 README。
- [第三方音乐源](https://github.com/allow1lu-dot/folia-injson) — [@allow1lu-dot](https://github.com/allow1lu-dot) · 音源  
  把 MusicFree 音乐源格式接入 Folia，支持导入 .folia-playlist.json 歌单文件和 QQ 音乐分享链接。导入的歌单在 Folia 首页显示，音乐源管理和插件设置位于「切换在线音乐平台」菜单。播放和歌词由所选音乐源提供。 当前版本为 1.1.4，需要 Folia \>=0.8.2 且 \<0.9.0。播放前需导入并启用相应的 MusicFree 插件。模组会加载并运行用户主动导入的插件代码，也支持从用户指定的链接获取插件。
- [Polyphonia · 汇声](https://github.com/EtherealX2/polyphonia) — [@EtherealX2](https://github.com/EtherealX2) · 音源  
  Polyphonia（汇声）是为 Folia（Folium v2）打造的自定义音源壳模组，深度融合原生「汇声」曲库（歌单、推荐/私人FM、探索、专辑、聚合搜索与跨源歌单转存），聚合网易云、QQ、酷狗、酷我、咪咕、汽水六大平台，支持原唱优先过滤与播放失败自动换源。模组本体不含任何音源，需由用户自行导入 LX Music 格式 .js 自定义源脚本后使用。
- [汽水音乐（本机客户端）](https://github.com/syh0119/folia-soda-music) — [@syh0119](https://github.com/syh0119)  
  把本机汽水音乐 PC 客户端接入 Folia：搜索、播放（含无损 FLAC）、逐字歌词、无限续播，适合要听 VIP 歌曲、选更高音质的用户。需要先安装并登录汽水音乐客户端。原为先行测试模组（2.3.7），2026-11 按音源政策移出仓库。
- [汽水舞台](https://github.com/amos101799/qishui-stage) — [@amos101799](https://github.com/amos101799) · 音源 · 可在应用内安装 / installable in the app  
  Windows Folia 0.8.2 的汽水音乐播放模组，基于 SMTC Bridge（furry-maimai-fork，AGPL-3.0）改版。需先安装并启用汽水音乐 1.0.2 音源（仓库 Release 附安装包，README 有安装顺序，均无需解压）。功能包括播放按钮与独立命令、右侧控制面板、Ctrl+K 搜索切歌、自动歌词匹配与时间微调、Stage API 舞台模式，以及 1.2.1 新增的「播放推荐」：无需选歌，在「书库 → 汽水」展开无限封面墙点「播放」即可连续播放推荐歌曲，队列自动补歌。完整音频由 Folia 播放；受汽水官方限制的试听/受限曲目需汽水音乐电脑版在后台运行，由其按曲目 ID 接续播放。播放权限由汽水账号决定。
- [YouTube Music Plus](https://github.com/htx0612-ymbk/youtube-music-plus) — [@htx0612-ymbk](https://github.com/htx0612-ymbk) · 音源 · 可在应用内安装 / installable in the app  
  Folia 桌面版的第三方 YouTube Music 音源，可与内置 YT Music 并用。登录后从首页继续读取歌单和个性化合辑，优先用当前账号打开「我的超级合辑」等动态队列。推荐专辑从「探索」进入，保留原有栏目布局和收藏列表。 基于 Folia 0.8.4，需要启用社区模组，并通过 Chrome、Edge 等支持的浏览器单独登录可用的 Google 账号。登录会话在本机加密保存。登录、推荐、播放和资料库操作会访问 Google 和 YouTube 服务。播放时沿用上游实现，在隔离页面执行 YouTube 播放器和 Google BotGuard 脚本。未添加向模组作者上传数据的服务。 已通过 Folia 0.8.4 的模组静态检查、隔离安装、音源 ID 共存检查和 12 项离线模拟测试。独立版尚未使用真实账号联机验证。

## 系统插件 / System plugin

- [Astra 任务栏歌词](https://github.com/kyrame/astra-taskbar-lyrics) — [@kyrame](https://github.com/kyrame) · 歌词显示  
  Astra 任务栏歌词是一款为 Folia 打造的 Windows 任务栏歌词模组，让歌词自然融入系统任务栏。 在系统托盘隐藏图标左侧显示当前歌曲的专辑封面与同步歌词，即使将 Folia 最小化到后台，也能随时查看正在演唱的内容，无需额外占用桌面空间。 支持逐字高亮、双语歌词、罗马音、长句自动滚动、歌词切换动画及专辑封面取色。可自由调整字体、字号、颜色、显示宽度和歌词偏移，并支持自动避让任务栏应用图标、全屏隐藏及多显示器选择。 默认开启鼠标穿透，也可启用播放暂停、切歌及音量调节等交互功能。 适用于 Windows 10/11 x64，需要 Folia 0.8.2 及以上版本和 .NET Framework 4.8。安装包已包含所需的本地辅助程序，无需单独启动。
- [音源胶囊与队列封面](https://github.com/ayu045512/Folia---Home-Playlists-Top-Capsule-Entrance) — [@ayu045512](https://github.com/ayu045512) · 界面与交互  
  在「设置 → 音源」启用要使用的音源，再打开「设置 → 主页与歌单 → 顶部胶囊入口」，在 Folia、本地标注需要在首页并排的音源。新音源未默认勾选，升级会沿用手动保存的选择。终止或切到「仅匹配」会对应的勾选项和入口，重新启用后恢复右边的选择。点击首页帽子可直接切源。如需登录账号，请在 Folia 的账号面板操作。 命令面板里的「队列」。歌曲序号和标题之间会显示 32 × 32 像素的圆角封面。打开封面或加载失败时显示♪。 \<img width="1920" height="1040" alt="顶部胶囊" src="https://github.com/user-attachments/assets/4b510a65-a115-426e-87c9-476804962c2f" /\> \<img width="1200" height="800" alt="队列封面" src="https://github.com/user-attachments/assets/5c61ea48-368d-43b6-827f-b8ce1f8643a0" /\>
- [folia-lyrics（GNOME Shell 歌词）](https://github.com/Yohane-Mashiro/folia-lyrics) — [@Yohane-Mashiro](https://github.com/Yohane-Mashiro) · 歌词显示  
  GNOME Shell 顶栏歌词扩展：读 Folia 的歌词接口显示逐字歌词，配合 MPRIS 取播放进度与控制；悬浮详情里有封面、原文、翻译和播放控制。支持 GNOME Shell 45–51。
- [阿虞](https://github.com/ayu045512/Folia---immersive-playback-page) — [@ayu045512](https://github.com/ayu045512) · 界面与交互  
  阿虞是一款为 Folia 0.8.2 打造的沉浸式播放页模组。专辑封面与同步歌词并排显示，背景随封面变化。歌词支持逐词高亮、翻译和音译，可独立调整主副歌词字号、行距和字体。用滚轮可以浏览前后句，点击某句即可跳到对应时间。悬停或拖动进度条时，预览框会显示句序、原文、可用译文和本句起止时间，句内进度和逐词高光随鼠标位置更新。 宽屏播放页可选贴底或磨砂悬浮底栏，支持就地调节音量、选择音质和打开音效。播放队列支持按歌名、歌手或专辑搜索，并显示可用的歌曲封面。音源提供详情时，点击歌手或专辑名即可在播放页查看。安装时，在 Folia 开启社区模组，导入 ZIP，再从歌词动画菜单中选中「阿虞」。
- [lia.lines（Quickshell / Omarchy 歌词）](https://github.com/chthollyphile/lia.lines) — [@chthollyphile](https://github.com/chthollyphile) · 歌词显示  
  Omarchy 状态栏的 Quickshell 歌词插件：读 Folia 的歌词接口显示逐字歌词，配合 MPRIS 取播放进度，没有歌词时显示媒体标题；悬浮详情里有封面、原文、翻译和播放控制。也能在不装 Omarchy 的 Quickshell 上用。
- [妙控窗工具](https://github.com/zer0zio-stack/folia-remote-window-kit) — [@Zer0ZZone](https://github.com/Zer0ZZone) · 界面与交互  
  给 Folia 的远程控制小窗（妙控窗 / Folia Remote）加上贴边隐藏、点击封面或歌名打开主窗、滚轮调节音量三项交互。贴边隐藏：拖到左右屏幕边缘松手立即平滑滑入，只露 10×176 像素露边条，鼠标悬停露边条本身才滑出；点击开主窗：点封面或当前歌曲信息会显示并聚焦主窗口，若主窗正点击穿透会先取消；滚轮音量：鼠标在卡片区域滚动可调音量（默认每格 5%，1%–20% 可调），卡片右下角显示约 1 秒 HUD，队列和可滚动区域保留原滚动。需要 Folia 0.8.0 及以上；依赖妙控窗内部页面与预加载接口，未经过 Folium 签名。宿主已内置贴边/点击开主窗时模组自动让位，仅保留滚轮音量。安装方式、权限与限制见仓库 README（AGPL-3.0）。
- [WorkBuddy 本机网关](https://github.com/RemnantCloudGodofWar/folia-workbuddy-bridge) — [@RemnantCloudGodofWar](https://github.com/RemnantCloudGodofWar) · AI  
  通过本机网关把 WorkBuddy 账号或 API Key 接入 Folia 的 OpenAI 兼容 AI 服务。需手动在 Folia 的“AI 服务 → OpenAI 兼容”中填写本机网关地址与网关密钥，模组不自动接管或改写 Folia 的 AI 设置，也不保存用户提供的 WorkBuddy API Key。支持官方 PC 版与 whycfawa-folia-android，其他移动版兼容性未知。风险提示：使用 WorkBuddy 订阅账号接入第三方客户端可能导致账号封禁，风险与后果由使用者自行承担；本项目不是 WorkBuddy 官方 API 网关。

## 外部程序 / App

- [MyFinder 任务栏音乐与设备电量显示](https://github.com/spake404/myfinder-device-battery) — [@spake404](https://github.com/spake404) · 系统集成  
  Windows 桌面端任务栏工具，在查看无线鼠标、键盘和耳机电量的同时，内置对 Folia 的任务栏音乐控制支持。检测到 Folia 后会自动部署本地桥接，在任务栏显示音符入口或常驻播放按钮；点击音符可打开音乐面板，支持切歌、拖动进度、调整音量、切换循环模式、查看播放队列以及收藏当前歌曲到网易云歌单。需安装并运行 Windows 桌面端 MyFinder Device Battery 1.5.0 及以上版本，安装方式见仓库 README。
- [Spolyric — 免费 Spotify 跟随](https://github.com/NeverNG/spolyric) — [@NeverNG](https://github.com/NeverNG) · 系统集成  
  Spolyric 读取 Windows 上 Spotify 桌面端正在播放的歌（SMTC），把歌名、歌手、封面、进度和歌词送进 Folia 舞台。免费 Spotify 账号可用，不需要会员，也不需要在模组里登录 Spotify；它不播放音频，声音仍由 Spotify 桌面端播放。需要先打开 Folia 的「舞台模式」并把来源选为 Stage API。模组会启动独立的 Node 运行时并通过 Stage API 推送，数据和缓存在 %APPDATA%\\Spolyric；从 GitHub Releases 安装。

## 其他 / Other

- [莱茵生命 · Folia-RhineLab](https://github.com/utrgdfg/Folia-RhineLab) — [@utrgdfg](https://github.com/utrgdfg) · 界面与交互  
  在 Folia 首页提供可旋转、可拆解的三维磨砂玻璃音乐档案视图，浏览并点播当前播放队列。独立非官方同人模组，灵感源自《明日方舟》特别映像「莱茵生命：访问」，与 Folia 及《明日方舟》/鹰角网络无官方关联。 主要特性： - 三维磨砂玻璃档案阵列：512 格封面合图覆盖大歌单快滑，支持 25fps 开场动画、海浪入场、从全屏歌词返回重播入场动画并定位当前播放曲目、惯性拖拽翻阅。 - 抽取档案与 360° 拆解：抽取档案同步文档涂黑解密动画、内部双环精密齿轮机芯、单曲专属色卡与 10 段均衡器音效记忆；支持 360° 六层结构一键拆解与重组，双击点播触发拆解过渡进入全屏歌词舞台。 - 个性化设置：支持 PV 原版（默认，适配 Folia 原生底部胶囊）与音乐卡片双布局、亮暗主题、高清锐利/柔和抗锯齿双选，以及默认/极简/原作风格（非默认可选同人预设，不纳入 Apache-2.0 授权）/本地自定义安全 SVG 或 PNG 四种终端标志。 - 完整播放与检索：同步歌词、10 段声学调音台、当前队列检索与经由 folium.omni 的全网发现。 需要 Folia 桌面版 \>= 0.8.2，基于公开 Folium 2 接口构建，不依赖宿主私有实现。
- [洛雪音源适配](https://github.com/hnxyhcz/folium-lx-music-source) — [@hnxyhcz](https://github.com/hnxyhcz) · 音源  
  Folia（Folium 2）模组：当内置音源（网易云 / QQ 音乐 / 酷狗）拿不到播放地址时， 用你自行导入的洛雪（LX Music）自定义源脚本解析一个可播放直链，再交回 Folia 播放。 模组不附带、不内置任何脚本；脚本由用户自备并在模组面板导入（本地文件或 URL）， 运行在 main 进程（node:vm）。仅桌面版；安装前需在「设置 → 模组」打开「社区模组」。 安装包见仓库 Releases（v1.0.0 的 lx-music-source-1.0.0.zip），拖进模组面板即可； 使用说明与问题反馈见仓库 README / Issues。
