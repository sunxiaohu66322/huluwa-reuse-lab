# 葫芦娃改动版本管理 —— 快照式，等价于本地 git，不依赖外部程序
# 用法:
#   快照.ps1 new "说明"       建一个新快照（自动带时间戳）
#   快照.ps1 list             列出所有快照
#   快照.ps1 restore <名字>   还原到指定快照（还原前会自动备份当前状态）
#   快照.ps1 diff <名字>      对比当前与某快照的差异摘要
param(
  [Parameter(Position=0)][string]$Action = 'list',
  [Parameter(Position=1)][string]$Arg = ''
)

$ErrorActionPreference = 'Stop'
$Root    = 'D:\huluwa_reuse_lab'
$SnapDir = Join-Path $Root '_versions\snapshots'

# 纳入版本管理的文件（相对 $Root）
$FILES = @(
  'app_reuse\resources\app\src\auth\authClient.js',
  '02_audit\server-scripts-dump.json',
  'app_reuse\resources\proxy\ui.html'
)

function Get-Stamp { (Get-Date).ToString('yyyyMMdd-HHmmss') }

function Save-Snapshot([string]$Name) {
  if (-not (Test-Path $SnapDir)) { New-Item -ItemType Directory -Path $SnapDir -Force | Out-Null }
  if ([string]::IsNullOrWhiteSpace($Name)) { $Name = 'snapshot' }
  $safe = ($Name -replace '[\\/:*?"<>|]', '-')
  $id = "$(Get-Stamp)_$safe"
  $dir = Join-Path $SnapDir $id
  New-Item -ItemType Directory -Path $dir -Force | Out-Null

  $manifest = @{
    id        = $id
    note      = $Name
    createdAt = (Get-Date).ToString('s')
    files     = @()
  }
  foreach ($rel in $FILES) {
    $src = Join-Path $Root $rel
    if (-not (Test-Path $src)) { continue }
    $flat = ($rel -replace '[\\/]', '__')
    Copy-Item $src (Join-Path $dir $flat) -Force
    $h = (Get-FileHash $src -Algorithm SHA256).Hash
    $sz = (Get-Item $src).Length
    $manifest.files += [pscustomobject]@{ path = $rel; file = $flat; sha256 = $h; bytes = $sz }
  }
  $manifest | ConvertTo-Json -Depth 5 | Out-File (Join-Path $dir 'manifest.json') -Encoding utf8

  # 同时更新一个“当前指向”文件，便于查看
  $id | Out-File (Join-Path $SnapDir '_LAST.txt') -Encoding utf8

  Write-Output "✓ 已建快照: $id"
  foreach ($f in $manifest.files) {
    Write-Output ("  {0}  {1} bytes  {2}" -f $f.path, $f.bytes, $f.sha256.Substring(0, 12))
  }
  return $id
}

function Show-List {
  if (-not (Test-Path $SnapDir)) { Write-Output "还没有任何快照"; return }
  $dirs = Get-ChildItem $SnapDir -Directory | Sort-Object Name
  if (-not $dirs) { Write-Output "还没有任何快照"; return }
  Write-Output ("{0,-42} {1}" -f '快照', '说明')
  Write-Output ('-' * 80)
  foreach ($d in $dirs) {
    $note = ''
    $mf = Join-Path $d.FullName 'manifest.json'
    if (Test-Path $mf) {
      try { $note = (Get-Content $mf -Raw -Encoding utf8 | ConvertFrom-Json).note } catch {}
    }
    Write-Output ("{0,-42} {1}" -f $d.Name, $note)
  }
}

function Restore-Snapshot([string]$Name) {
  if ([string]::IsNullOrWhiteSpace($Name)) { throw "请指定快照名（用 list 看）" }
  $target = Get-ChildItem $SnapDir -Directory | Where-Object { $_.Name -eq $Name -or $_.Name -like "*$Name*" } |
            Sort-Object Name -Descending | Select-Object -First 1
  if (-not $target) { throw "找不到快照: $Name" }

  # 还原前先自动备份当前状态，避免回滚本身造成丢东西
  $pre = Save-Snapshot "auto-before-restore-to-$($target.Name)"

  $mf = Get-Content (Join-Path $target.FullName 'manifest.json') -Raw -Encoding utf8 | ConvertFrom-Json
  foreach ($f in $mf.files) {
    $dst = Join-Path $Root $f.path
    $src = Join-Path $target.FullName $f.file
    if (-not (Test-Path $src)) { Write-Output "  跳过（快照里没有）: $($f.path)"; continue }
    Copy-Item $src $dst -Force
    $now = (Get-FileHash $dst -Algorithm SHA256).Hash
    $ok = if ($now -eq $f.sha256) { '✓' } else { '✗ 校验不符' }
    Write-Output "  $ok 还原 $($f.path)"
  }
  Write-Output ""
  Write-Output "已还原到: $($target.Name)"
  Write-Output "还原前的状态已存为: $pre"
}

function Show-Diff([string]$Name) {
  $target = Get-ChildItem $SnapDir -Directory | Where-Object { $_.Name -eq $Name -or $_.Name -like "*$Name*" } |
            Sort-Object Name -Descending | Select-Object -First 1
  if (-not $target) { throw "找不到快照: $Name" }
  $mf = Get-Content (Join-Path $target.FullName 'manifest.json') -Raw -Encoding utf8 | ConvertFrom-Json
  foreach ($f in $mf.files) {
    $cur = Join-Path $Root $f.path
    if (-not (Test-Path $cur)) { Write-Output "$($f.path): 当前不存在"; continue }
    $h = (Get-FileHash $cur -Algorithm SHA256).Hash
    $state = if ($h -eq $f.sha256) { '相同' } else { '已改动' }
    Write-Output ("{0,-55} {1}" -f $f.path, $state)
  }
}

switch ($Action.ToLower()) {
  'new'     { Save-Snapshot $Arg | Out-Null }
  'list'    { Show-List }
  'restore' { Restore-Snapshot $Arg }
  'diff'    { Show-Diff $Arg }
  default   { Write-Output "用法: 快照.ps1 new|list|restore|diff [说明或快照名]" }
}
