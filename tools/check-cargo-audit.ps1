#requires -Version 7.0
# 扫描全仓所有 Git 受管的 Cargo.lock 文件并对照 RustSec 漏洞数据库执行安全审计。
# RequireOnline 供 CI 强制校验在线更新与撤回包（yanked）；本地无网时自动回退离线缓存库防止国内网络抖动阻断开发。
param([switch]$RequireOnline, [switch]$Offline)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$taskUtf8 = [System.Text.UTF8Encoding]::new($false)
$taskPrevPipelineEncoding = $OutputEncoding
$taskPrevConsoleEncoding = $null
try {
    $taskPrevConsoleEncoding = [Console]::OutputEncoding
    [Console]::OutputEncoding = $taskUtf8
} catch {}
$OutputEncoding = $taskUtf8

if ($RequireOnline -and $Offline) {
    throw '-RequireOnline 与 -Offline 不能同时启用。'
}

$taskRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$taskAuditCmd = Get-Command -Name 'cargo-audit' -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
if ($null -eq $taskAuditCmd) {
    $OutputEncoding = $taskPrevPipelineEncoding
    if ($null -ne $taskPrevConsoleEncoding) {
        try { [Console]::OutputEncoding = $taskPrevConsoleEncoding } catch {}
    }
    if ($RequireOnline) {
        throw '必需安全门禁工具缺失：未找到 cargo-audit，请执行 cargo install cargo-audit --locked 或在 CI 预装。'
    }
    Write-Host '[跳过] 未检测到本机 cargo-audit（可执行 cargo install cargo-audit --locked 安装；CI 强制执行 RustSec 审计）。'
    exit 0
}

Push-Location -LiteralPath $taskRoot
try {
    $taskLocks = @(& git ls-files '*Cargo.lock' | Where-Object { -not [string]::IsNullOrWhiteSpace($_) })
    if ($LASTEXITCODE -ne 0 -or $taskLocks.Count -eq 0) {
        throw '未能枚举仓库受管的 Cargo.lock 清单。'
    }

    $taskCargoHome = if ($env:CARGO_HOME -and -not [string]::IsNullOrWhiteSpace($env:CARGO_HOME)) {
        $env:CARGO_HOME.Trim()
    } else {
        Join-Path $HOME '.cargo'
    }
    $taskAdvisoryDb = Join-Path $taskCargoHome 'advisory-db'
    $taskUseStaleOffline = $false

    if ($Offline) {
        if (-not (Test-Path -LiteralPath $taskAdvisoryDb)) {
            Write-Host '[跳过] 离线模式下未找到本机 RustSec 缓存库（~/.cargo/advisory-db），跳过本次本地审计。'
            exit 0
        }
        $taskUseStaleOffline = $true
    } else {
        & $taskAuditCmd.Source audit update-db
        if ($LASTEXITCODE -ne 0) {
            if ($RequireOnline) {
                throw "在线更新 RustSec 漏洞数据库失败（退出码 $LASTEXITCODE）。"
            }
            if (-not (Test-Path -LiteralPath $taskAdvisoryDb)) {
                Write-Host '[警告] 无法连接 RustSec 漏洞数据库且本机尚无离线缓存，跳过本次本地审计（CI 将强制在线拦截）。'
                exit 0
            }
            Write-Host '[警告] 在线拉取 RustSec 漏洞库失败，已自动回退本机缓存库执行离线审计（CI 将强制在线校验）。'
            $taskUseStaleOffline = $true
        }
    }

    for ($taskIdx = 0; $taskIdx -lt $taskLocks.Count; $taskIdx++) {
        $taskLock = $taskLocks[$taskIdx]
        Write-Host ("[cargo-audit] ({0}/{1}) 正在审计 {2} ..." -f ($taskIdx + 1), $taskLocks.Count, $taskLock)
        if ($taskUseStaleOffline) {
            & $taskAuditCmd.Source audit --file $taskLock --no-fetch --stale --no-yanked
        } elseif ($RequireOnline -and $taskIdx -eq 0) {
            # CI 首份锁文件同步刷新 crates.io 索引以严查 yanked 撤回包，后续锁文件直接复用本地缓存避免重复拉取。
            & $taskAuditCmd.Source audit --file $taskLock --deny yanked
        } else {
            & $taskAuditCmd.Source audit --file $taskLock --no-fetch --deny yanked
        }
        if ($LASTEXITCODE -ne 0) {
            throw "Rust 依赖安全审计未通过：$taskLock"
        }
    }
    Write-Host ("[cargo-audit] 全部 {0} 份受管 Cargo.lock 审计通过（0 漏洞 / 0 撤回包）。" -f $taskLocks.Count)
} finally {
    Pop-Location
    $OutputEncoding = $taskPrevPipelineEncoding
    if ($null -ne $taskPrevConsoleEncoding) {
        try { [Console]::OutputEncoding = $taskPrevConsoleEncoding } catch {}
    }
}
