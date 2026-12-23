#requires -Version 7.0
# 检查所有独立探针的 Rust 清单和单元测试；不运行探针程序，不连接游戏。
# Offline 可禁止下载缺失依赖；输出 Cargo 检查结果，失败即终止，复用各工程既有 target。
param([switch]$Offline)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

# taskRoot 是脚本所在 tools 的父目录，不依赖调用者当前目录。
$taskRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
# taskProbeDirectories 自动发现直接包含 Cargo 清单的维护目录及离线解包器，避免后续新增工程时漏检。
$taskProbeDirectories = @(Get-ChildItem -LiteralPath (Join-Path $taskRoot 'probes') -Directory | Sort-Object Name)
$taskUnpackerDir = Join-Path $taskRoot 'packages/asset-extractor/unpacker-rs'
if (Test-Path -LiteralPath $taskUnpackerDir) {
    $taskProbeDirectories += Get-Item -LiteralPath $taskUnpackerDir
}
$taskCargoOptions = @('--locked')
if ($Offline) { $taskCargoOptions += '--offline' }
foreach ($taskProbeDirectory in $taskProbeDirectories) {
    # taskDirectory、taskManifest 为当前工程和它自身的 Cargo 清单。
    $taskProbeName = $taskProbeDirectory.Name
    $taskDirectory = $taskProbeDirectory.FullName
    $taskManifest = Join-Path $taskDirectory 'Cargo.toml'
    if (-not (Test-Path -LiteralPath $taskManifest)) { continue }
    Push-Location -LiteralPath $taskDirectory
    try {
        & cargo fmt --manifest-path $taskManifest -- --check
        if ($LASTEXITCODE -ne 0) { throw "独立探针格式检查失败：$taskProbeName" }
        & cargo clippy @taskCargoOptions --manifest-path $taskManifest --all-targets -- -D warnings
        if ($LASTEXITCODE -ne 0) { throw "独立探针编译及规则检查失败：$taskProbeName" }
        & cargo test @taskCargoOptions --manifest-path $taskManifest
        if ($LASTEXITCODE -ne 0) { throw "独立探针测试失败：$taskProbeName" }
    } finally {
        Pop-Location
    }
}
