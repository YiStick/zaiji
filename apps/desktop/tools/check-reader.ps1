#requires -Version 7.0
# 读取器完整验证：参数指定本机工具，不触发管理员授权或连接真实游戏。
param([string]$Python = 'python', [string]$Ruff = 'ruff')
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
# 统一原生子进程输出流解码为 UTF-8，兼容单独运行 pnpm check:reader 时的 CP936 控制台。
$taskUtf8 = [System.Text.UTF8Encoding]::new($false)
$taskPrevPipelineEncoding = $OutputEncoding
$taskPrevConsoleEncoding = $null
try {
    $taskPrevConsoleEncoding = [Console]::OutputEncoding
    [Console]::OutputEncoding = $taskUtf8
} catch {}
$OutputEncoding = $taskUtf8
# taskReader 为同工作区读取器，独立探针各自使用原有 Cargo 清单。
$taskRepoRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../../..')).Path
$taskReader = Join-Path $taskRepoRoot 'crates/live-reader'
Push-Location -LiteralPath $taskReader
try {
    # 验证真正的解释器，拒绝 Windows 商店占位命令。
    $taskVersion = & $Python --version 2>&1
    if ($LASTEXITCODE -ne 0 -or "$taskVersion" -notmatch '^Python 3\.') { throw '没有可执行的独立 Python 3' }
    Write-Output $taskVersion
    & $Ruff check .
    if ($LASTEXITCODE -ne 0) { throw 'Python 规则检查失败' }
    & $Ruff format --check .
    if ($LASTEXITCODE -ne 0) { throw 'Python 格式检查失败' }
    & $Python -X utf8 -m unittest discover -s tests -p 'test_*.py' -v
    if ($LASTEXITCODE -ne 0) { throw 'Python 离线测试失败' }
    & cargo fmt --all -- --check
    if ($LASTEXITCODE -ne 0) { throw 'Rust 格式检查失败' }
    & cargo clippy --locked --workspace --all-targets -- -D warnings
    if ($LASTEXITCODE -ne 0) { throw 'Rust 规则检查失败' }
    & cargo clippy --locked -p zaiji-live-launcher --features mock-test --all-targets -- -D warnings
    if ($LASTEXITCODE -ne 0) { throw '启动器 mock-test 特性规则检查失败' }
    & cargo test --locked --workspace
    if ($LASTEXITCODE -ne 0) { throw '读取器单元测试失败' }
    & cargo test --locked -p zaiji-live-launcher --features mock-test
    if ($LASTEXITCODE -ne 0) { throw '启动器 mock-test 单元测试失败' }
    # taskMetadata 列出真正的 workspace 成员；同级旁路探针逐个纳入，避免新增目录后漏检。
    $taskMetadataJson = & cargo metadata --locked --no-deps --format-version 1
    if ($LASTEXITCODE -ne 0) { throw '读取器工作区清单解析失败' }
    $taskMetadata = $taskMetadataJson | ConvertFrom-Json
    $taskWorkspaceManifests = @($taskMetadata.packages | ForEach-Object { [IO.Path]::GetFullPath($_.manifest_path) })
    foreach ($taskDirectory in (Get-ChildItem -LiteralPath $taskReader -Directory | Sort-Object Name)) {
        $taskManifest = Join-Path $taskDirectory.FullName 'Cargo.toml'
        if (-not (Test-Path -LiteralPath $taskManifest) -or $taskManifest -in $taskWorkspaceManifests) { continue }
        $taskProbe = $taskDirectory.Name
        & cargo fmt --manifest-path $taskManifest -- --check
        if ($LASTEXITCODE -ne 0) { throw "探针格式检查失败：$taskProbe" }
        & cargo clippy --locked --manifest-path $taskManifest --all-targets -- -D warnings
        if ($LASTEXITCODE -ne 0) { throw "探针规则检查失败：$taskProbe" }
        & cargo test --locked --manifest-path $taskManifest
        if ($LASTEXITCODE -ne 0) { throw "探针测试失败：$taskProbe" }
    }
    # 单独构建 debug 态 mock-test 启动器与模拟宿主（绝不污染 target/release 正式启动器产物）。
    & cargo build --locked -p zaiji-live-mock -p zaiji-live-launcher --features zaiji-live-launcher/mock-test
    if ($LASTEXITCODE -ne 0) { throw '模拟宿主与测试启动器构建失败' }
    & ./tests/test_bridge_smoke.ps1 -ComponentDirectory (Join-Path $taskReader 'target/release') -TestLauncherPath (Join-Path $taskReader 'target/debug/zaiji-live-launcher.exe')
    if ($LASTEXITCODE -ne 0) { throw "读取组件迁移模拟桥接测试失败（exit=$LASTEXITCODE）" }
} finally {
    Pop-Location
    $OutputEncoding = $taskPrevPipelineEncoding
    if ($null -ne $taskPrevConsoleEncoding) {
        try { [Console]::OutputEncoding = $taskPrevConsoleEncoding } catch {}
    }
}
