# 潮落 · 多米诺 / Aftertide

在 Folia 中用一列多米诺骨牌唱完一首歌。尾奏里镜头升到正上方，16 列、31 行共 496 张牌依次倒下，拼出正在播放的歌曲封面。

## 安装

1. 在 Folia「设置 → 模组」选择「从 ZIP 安装」，导入 `aftertide-1.0.0.zip`。如界面中有「社区模组」开关，请打开它。
2. 启用「潮落 · 多米诺 / Aftertide」，在歌词动画里选择「潮落 · 多米诺」。
3. 到该动画的设置里调整关键词、尾奏时长、歌名和字体。模组无需额外权限，使用 Folium 1 的公开歌词接口。

这是本地制作的未签名模组，Folia 可能显示「未验证」。

## 关键词着色

「关键词着色」默认打开，直接使用 Folia 当前主题的词色。在「自定义词色」中输入 `晚霞=#FFBA62, 海=#5AE1EC` 即可覆盖主题。支持中英文逗号、短色值 `#RGB` 和六位色值 `#RRGGBB`，清空后恢复主题配色。

- 中文短语可跨多个逐字时间点。自定义规则中长词优先，英文按完整单词匹配，忽略大小写。
- 一组关键词在歌词和骨牌上使用同一颜色。细下划线指示当前字，唱到的牌反色。关闭开关后只保留默认的朱红色跟唱效果。
- 更换主题、修改词色、拖动和暂停都不会改变已拼好的封面。

## 时间和显示

- 优先使用逐字或逐词时间。只有行时间时在行内均分。中文、日文和韩文按字，英文等按单词分牌。
- 默认拉远用时 7 秒，可设为 3–14 秒。尾奏短时自动压缩。最后一个字结束与切歌间隔不足 0.65 秒时，最多提前 1.45 秒起拉，末句仍跟随原歌词时钟。
- 无歌词时以歌名与点数牌开场。有时长时在结尾揭晓封面。没有歌词也没有时长时保留开场。
- 实际封面居中裁成正方形。缺图或宿主封面不可读时，使用歌名、歌手和主题色生成唱片图。示例歌词和封面只用于预览，安装后不会替换歌曲内容。
- 可切换到 Folia 字体。歌词大小以及译文、罗马音的显示跟随 Folia。优先用 WebGL 2 绘制，无法启用时改用简化的 Canvas 2D 效果。

## Languages

The visualizer and settings supply Simplified Chinese, Traditional Chinese, English, Indonesian and Vietnamese labels. Folia selects the language. The manifest uses a single bilingual name. Some host versions also use a fixed Chinese name in the animation picker.

Install the ZIP in **Settings → Mods**, enable **Aftertide**, then select it as the lyric animation. To override theme colors, enter pairs such as `sea=#5AE1EC, sunset=#FFBA62` in **Custom keyword colors**. Leave it empty to follow the theme.

## 许可证

AGPL-3.0-or-later，见 [LICENSE](LICENSE)。
