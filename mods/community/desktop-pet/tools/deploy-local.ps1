<#
.SYNOPSIS
  将当前 desktop-pet 仓库的运行时文件镜像部署到本机 Folia 模组目录。

.DESCRIPTION
  自动在 %APPDATA%\Folia\mods 下寻找 mod.json 中 id 为 desktop-pet 的目录
  （兼容 desktop-pet 与 desktop-pet-v0.9.10-local 等目录名），先备份再覆盖，
  不触碰 %APPDATA%\Folia\mods-data（用户设置与听歌数据）。

.PARAMETER ModsRoot
  Folia 模组目录，默认 %APPDATA%\Folia\mods。

.PARAMETER TargetDir
  显式指定桌宠模组目录；不指定时按 mod.json 的 id 自动查找。

.PARAMETER BackupRoot
  部署前备份目录，默认 %APPDATA%\Folia\mod-backups。

.PARAMETER Check
  只校验目标目录与仓库运行时文件是否完全一致，不写入任何文件。

.PARAMETER NoBackup
  跳过部署前备份（仅建议在已确认有版本控制时使用）。

.EXAMPLE
  pwsh -File tools/deploy-local.ps1
  pwsh -File tools/deploy-local.ps1 -Check
#>
[CmdletBinding()]
param(
  [string]$ModsRoot = (Join-Path $env:APPDATA 'Folia\mods'),
  [string]$TargetDir = '',
  [string]$BackupRoot = (Join-Path $env:APPDATA 'Folia\mod-backups'),
  [switch]$Check,
  [switch]$NoBackup
)

$ErrorActionPreference = 'Stop'

$repoRoot = Split-Path -Parent $PSScriptRoot
$runtimeDirs = @('assets', 'lib', 'main', 'pet3d', 'vendor')
$runtimeFiles = @(
  'CHANGELOG.md',
  'LICENSE',
  'MARKET.md',
  'README.md',
  'client.mjs',
  'controls-preload.cjs',
  'controls.css',
  'controls.html',
  'controls.js',
  'lyric-preload.cjs',
  'lyric.css',
  'lyric.html',
  'lyric.js',
  'main.cjs',
  'manager-preload.cjs',
  'manager.css',
  'manager.html',
  'manager.js',
  'mod.json',
  'pet.css',
  'pet.html',
  'pet.js',
  'preload.cjs'
)

function Get-RelativePath {
  param([string]$Root, [string]$FullPath)
  return [System.IO.Path]::GetRelativePath($Root, $FullPath)
}

function Get-RepoRuntimeFiles {
  $list = New-Object System.Collections.Generic.List[string]
  foreach ($name in $runtimeFiles) {
    $full = Join-Path $repoRoot $name
    if (-not (Test-Path -LiteralPath $full -PathType Leaf)) {
      throw "仓库缺少运行时文件：$name"
    }
    $list.Add($name)
  }
  foreach ($dir in $runtimeDirs) {
    $fullDir = Join-Path $repoRoot $dir
    if (-not (Test-Path -LiteralPath $fullDir -PathType Container)) {
      throw "仓库缺少运行时目录：$dir"
    }
    Get-ChildItem -LiteralPath $fullDir -Recurse -File | ForEach-Object {
      $list.Add((Get-RelativePath -Root $repoRoot -FullPath $_.FullName))
    }
  }
  return $list.ToArray()
}

function Find-DesktopPetDir {
  param([string]$Root)
  $hits = @()
  if (Test-Path -LiteralPath $Root -PathType Container) {
    foreach ($dir in Get-ChildItem -LiteralPath $Root -Directory) {
      $manifest = Join-Path $dir.FullName 'mod.json'
      if (-not (Test-Path -LiteralPath $manifest -PathType Leaf)) { continue }
      try {
        $json = Get-Content -LiteralPath $manifest -Raw -Encoding UTF8 | ConvertFrom-Json
        if ($json.id -eq 'desktop-pet') { $hits += $dir.FullName }
      } catch {
        # 忽略无法解析的其它模组清单
      }
    }
  }
  if ($hits.Count -eq 0) {
    throw "在 $Root 下找不到 id=desktop-pet 的模组目录；可用 -TargetDir 手动指定。"
  }
  if ($hits.Count -eq 1) { return $hits[0] }
  $exact = @($hits | Where-Object { (Split-Path -Leaf $_) -eq 'desktop-pet' })
  if ($exact.Count -eq 1) { return $exact[0] }
  throw "找到多个 desktop-pet 目录：$($hits -join '；')。请用 -TargetDir 指定要部署的那个。"
}

function Compare-RuntimeFiles {
  param([string]$Target, [string[]]$Expected)
  $repoMap = @{}
  foreach ($rel in $Expected) {
    $repoMap[$rel] = (Get-FileHash -LiteralPath (Join-Path $repoRoot $rel) -Algorithm SHA256).Hash.ToLowerInvariant()
  }
  $targetMap = @{}
  if (Test-Path -LiteralPath $Target -PathType Container) {
    Get-ChildItem -LiteralPath $Target -Recurse -File -Force | ForEach-Object {
      $rel = Get-RelativePath -Root $Target -FullPath $_.FullName
      $targetMap[$rel] = (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
    }
  }
  $missing = New-Object System.Collections.Generic.List[string]
  $changed = New-Object System.Collections.Generic.List[string]
  $extra = New-Object System.Collections.Generic.List[string]
  foreach ($rel in $repoMap.Keys) {
    if (-not $targetMap.ContainsKey($rel)) {
      $missing.Add($rel)
    } elseif ($targetMap[$rel] -ne $repoMap[$rel]) {
      $changed.Add($rel)
    }
  }
  foreach ($rel in $targetMap.Keys) {
    if (-not $repoMap.ContainsKey($rel)) { $extra.Add($rel) }
  }
  return [pscustomobject]@{
    Total = $repoMap.Count
    Missing = @($missing | Sort-Object)
    Changed = @($changed | Sort-Object)
    Extra = @($extra | Sort-Object)
    Matched = ($missing.Count -eq 0 -and $changed.Count -eq 0 -and $extra.Count -eq 0)
  }
}

if (-not (Test-Path -LiteralPath (Join-Path $repoRoot 'mod.json') -PathType Leaf)) {
  throw "无法定位仓库根目录：$repoRoot"
}

$expected = Get-RepoRuntimeFiles

if ([string]::IsNullOrWhiteSpace($TargetDir)) {
  $target = Find-DesktopPetDir -Root $ModsRoot
} else {
  $target = [System.IO.Path]::GetFullPath($TargetDir)
  if (Test-Path -LiteralPath (Join-Path $target 'mod.json') -PathType Leaf) {
    $existing = Get-Content -LiteralPath (Join-Path $target 'mod.json') -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($existing.id -ne 'desktop-pet') {
      throw "目标目录的模组 id 不是 desktop-pet：$($existing.id)（$target）"
    }
  }
}

Write-Host "仓库：$repoRoot"
Write-Host "目标：$target"
Write-Host "运行时文件：$($expected.Count) 个"

if ($Check) {
  $result = Compare-RuntimeFiles -Target $target -Expected $expected
  if ($result.Matched) {
    Write-Host "校验通过：$($result.Total) 个运行时文件哈希完全一致。"
    exit 0
  }
  Write-Host "校验未通过：缺失 $($result.Missing.Count) 个，内容不同 $($result.Changed.Count) 个，多余 $($result.Extra.Count) 个。"
  foreach ($rel in $result.Missing) { Write-Host "  缺失：$rel" }
  foreach ($rel in $result.Changed) { Write-Host "  不同：$rel" }
  foreach ($rel in $result.Extra) { Write-Host "  多余：$rel" }
  exit 1
}

if (Test-Path -LiteralPath $target -PathType Container) {
  if (-not $NoBackup) {
    $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
    $backup = Join-Path $BackupRoot ("desktop-pet-$stamp")
    New-Item -ItemType Directory -Force -Path $backup | Out-Null
    Copy-Item -Path (Join-Path $target '*') -Destination $backup -Recurse -Force
    Write-Host "已备份旧版：$backup"
  }
} else {
  New-Item -ItemType Directory -Force -Path $target | Out-Null
}

foreach ($dir in $runtimeDirs) {
  $dstDir = Join-Path $target $dir
  if (Test-Path -LiteralPath $dstDir) {
    Remove-Item -LiteralPath $dstDir -Recurse -Force
  }
  Copy-Item -LiteralPath (Join-Path $repoRoot $dir) -Destination $dstDir -Recurse -Force
  Get-ChildItem -LiteralPath $dstDir -Recurse -File | ForEach-Object {
    $rel = Get-RelativePath -Root $target -FullPath $_.FullName
    if ($expected -notcontains $rel) {
      Remove-Item -LiteralPath $_.FullName -Force
    }
  }
}

foreach ($name in $runtimeFiles) {
  Copy-Item -LiteralPath (Join-Path $repoRoot $name) -Destination (Join-Path $target $name) -Force
}

$result = Compare-RuntimeFiles -Target $target -Expected $expected
if (-not $result.Matched) {
  throw "部署后校验失败：缺失 $($result.Missing.Count)，不同 $($result.Changed.Count)，多余 $($result.Extra.Count)。"
}

Write-Host "部署完成：$($result.Total) 个运行时文件已与仓库一致。"
Write-Host "提示：Folia 会因模组文件变化而重置信任，需要在 Folia 中重新点「启用模组 → 仍要启用」。"
Write-Host "用户数据（设置、听歌记录、陪伴天数）位于 mods-data\desktop-pet，未做任何改动。"