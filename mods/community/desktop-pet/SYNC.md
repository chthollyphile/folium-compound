# 双机同步与本地部署

`desktop-pet` 用 Git 仓库作为唯一代码源，Folia 模组目录只作为部署目标。两台电脑改完并推送后，各自执行同一套「拉取 → 测试 → 部署 → 校验」流程即可保持一致。

## 两台电脑

- **SBLQVHV（开发机）**：源码 `C:\Users\Administrator\DoubaoWork\chats\2026-12-22\new-chat-23\desktop-pet`，Folia `D:\Program Files (x86)\Folia`。
- **DESKTOP-CGCU2C4（本机）**：源码建议放在项目目录（如 `C:\Users\hhh\DoubaoWork\chats\2026-12-26\new-chat-1\desktop-pet`），Folia `E:\Program Files (x86)\Folia`。

两台电脑的 Folia 模组目录名可能不同（`desktop-pet` 或 `desktop-pet-v0.9.10-local`），部署脚本按 `mod.json` 的 `id: desktop-pet` 自动识别，不依赖目录名。

## 日常流程

```powershell
# 1. 开工前先同步代码（如果本机有未提交改动，先提交或暂存）
git pull --ff-only

# 2. 修改后跑测试（Node 22+）
node --test test/*.test.cjs

# 3. 提交并推送
git add -A
git commit -m "说明本次改动"
git push origin main

# 4. 另一台电脑拉取并部署（或两台各执行一次）
git pull --ff-only
pwsh -File tools/deploy-local.ps1
```

脚本默认在 `%APPDATA%\Folia\mods` 下查找 `desktop-pet` 模组，部署前会把旧版备份到 `%APPDATA%\Folia\mod-backups\desktop-pet-时间戳`。也可以显式指定：

```powershell
pwsh -File tools/deploy-local.ps1 -TargetDir "$env:APPDATA\Folia\mods\desktop-pet-v0.9.10-local"
```

要点：

- 版本号保持 `0.9.10` 时以 Git commit 区分差异；不要只看 `mod.json` 的版本号判断两台是否同步。
- 部署只写入运行时文件（47 个），不会修改 `%APPDATA%\Folia\mods-data\desktop-pet` 里的设置、听歌记录、陪伴天数与缓存。
- 部署后可在任一台电脑用 `-Check` 只读校验（不写文件）：

```powershell
pwsh -File tools/deploy-local.ps1 -Check
```

- 模组文件变化会重置 Folia 的信任摘要，部署后需要在 Folia 里重新确认一次「启用模组 → 仍要启用」；如界面未刷新，重启 Folia 即可。
- 变调模组 `real-time-pitch-local` 1.6.0 两台文件一致，仅目录名不同（`real-time-pitch-local` / `real-time-pitch-local-v1.6.0`），不在此脚本范围内。