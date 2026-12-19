# Apple Music 自定义头像 (Folia Mod)

为没有社交功能的中国大陆区（及其他无社交资料区）Apple Music 帐户在 [Folia](https://github.com/chthollyphile/folia-major) 中自定义显示头像。

## 背景

由于中国大陆区 Apple Music 账号未开通社交功能，MusicKit 的 `v1/me/social-profile` 接口不返回用户头像，Folia 会回退显示默认的首字母徽章 `A`。本模组允许你在本地自由设置一张头像图片，且完全不修改 Apple Music 音源或 Folia 本体。

## 功能特性

- **本地图片选择**：支持 PNG、JPG、JPEG、WebP、GIF、AVIF，通过 `folium.ui.pickFile` 选择并使用 `restoreFile` 在重启后自动恢复。
- **网络图片 URL**：支持填写 `https://`、`http://` 或 `data:image/` 地址（未选择本地图片时生效）。
- **多位置同步**：同步替换首页左上角帐户入口、帐户切换弹窗以及「设置 → 音源」中的 Apple Music 帐户头像徽章。
- **即时启用与还原**：支持在模组设置中随时开关或恢复默认，停用模组时自动恢复原生样式。

## 使用方法

1. 在 Folia **设置 → 模组** 中开启 **社区模组**，安装并启用 **Apple Music 自定义头像**。
2. 进入本模组的 **设置** 标签页。
3. 点击 **选择图片…** 挑选本地图片，或直接输入网络图片 URL。

## 权限说明

- `filesystem.data`：仅用于通过 `folium.storage` 持久化保存已授权本地图片文件的 `grantId`，不收集或上传任何用户数据。

## 许可证

[Apache-2.0](LICENSE)
