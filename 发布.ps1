# 一键生成两个使用文件夹：WorkLedger-HTML版 / WorkLedger-桌面版
# 用法：右键「使用 PowerShell 运行」，或在终端执行  .\发布.ps1
# 说明：只覆盖程序文件，不会删除目标文件夹里已有的 data 数据。

$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$base = Split-Path $root -Parent
$html = Join-Path $base 'WorkLedger-HTML版'
$desk = Join-Path $base 'WorkLedger-桌面版'

New-Item -ItemType Directory -Force -Path $html, $desk | Out-Null

# ---- HTML 版：程序文件 ----
Copy-Item -LiteralPath (Join-Path $root 'index.html') -Destination $html -Force
foreach ($d in @('css', 'js', 'vendor')) {
  $src = Join-Path $root $d
  if (-not (Test-Path -LiteralPath $src)) { continue }
  $dst = Join-Path $html $d
  if (Test-Path -LiteralPath $dst) { Remove-Item -LiteralPath $dst -Recurse -Force }
  Copy-Item -LiteralPath $src -Destination $html -Recurse -Force
}
Copy-Item -LiteralPath (Join-Path $root '启动.bat') -Destination $html -Force

# ---- HTML 版：初始数据（仅当目标没有 data.json 时写入，避免覆盖真实数据）----
$htmlData = Join-Path $html 'data'
New-Item -ItemType Directory -Force -Path $htmlData | Out-Null
if (-not (Test-Path -LiteralPath (Join-Path $htmlData 'data.json'))) {
  Copy-Item -LiteralPath (Join-Path $root 'data\data.json') -Destination $htmlData -Force
}
foreach ($d in @('files', 'picture')) {
  $dst = Join-Path $htmlData $d
  if (-not (Test-Path -LiteralPath $dst)) {
    New-Item -ItemType Directory -Force -Path $dst | Out-Null
    $note = Join-Path $root "data\$d\说明.txt"
    if (Test-Path -LiteralPath $note) { Copy-Item -LiteralPath $note -Destination $dst -Force }
  }
}

# ---- 桌面版：最新 exe ----
$exe = Get-ChildItem -LiteralPath (Join-Path $root 'desktop\dist') -Filter 'WorkLedger-Portable-*.exe' |
  Sort-Object LastWriteTime -Descending | Select-Object -First 1
if (-not $exe) { throw '未找到便携版 exe，请先在 desktop 目录执行 npm run dist' }
Get-ChildItem -LiteralPath $desk -Filter 'WorkLedger-Portable-*.exe' | ForEach-Object {
  if ($_.Name -ne $exe.Name) { Remove-Item -LiteralPath $_.FullName -Force }
}
Copy-Item -LiteralPath $exe.FullName -Destination $desk -Force

Write-Host "已更新：$html"
Write-Host "已更新：$desk（$($exe.Name)）"
