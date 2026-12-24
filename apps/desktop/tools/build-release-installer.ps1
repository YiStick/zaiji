#requires -Version 7.0
# 构建并闭环验收正式版 Windows x64 NSIS 安装包：先校验 Ed25519 更新公钥与全仓门禁，再执行构建、PE/解包/桥接与 TreeShaking 验收。
param([string]$Python = 'python', [string]$Ruff = 'ruff', [string]$SevenZip = '7z')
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

$taskProject = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$taskRepoRoot = (Resolve-Path -LiteralPath (Join-Path $taskProject '../..')).Path

try {
    foreach ($taskTool in @($Python, $Ruff, $SevenZip)) {
        $null = Get-Command -Name $taskTool -CommandType Application -ErrorAction Stop
    }

    # 构建前先核对 tauri.conf.json 版本号（正式版 x.y.z 或预发布版 x.y.z-(alpha|beta|rc).N）与 updater.pub 公钥已就绪，避免长编译后才发现缺失。
    $taskTauriConf = Get-Content -LiteralPath (Join-Path $taskProject 'src-tauri/tauri.conf.json') -Raw -Encoding utf8 | ConvertFrom-Json
    $taskVersion = "$($taskTauriConf.version)".Trim()
    if ($taskVersion -notmatch '^\d+\.\d+\.\d+(?:-(?:alpha|beta|rc)\.[1-9]\d*)?$') {
        throw "tauri.conf.json 中的发布版本号无效（必须为 x.y.z 或 x.y.z-(alpha|beta|rc).N）：$taskVersion"
    }
    $taskPubLines = @(Get-Content -LiteralPath (Join-Path $taskProject 'src-tauri/updater.pub') -Encoding utf8 | ForEach-Object { $_.Trim() } | Where-Object { $_ -and -not $_.StartsWith('#') })
    if ($taskPubLines.Count -eq 0) {
        throw '正式版打包前必须先在 apps/desktop/src-tauri/updater.pub 配置 Ed25519 发布公钥（可运行 pnpm update:keygen）'
    }

    $taskBuildTime = [Diagnostics.Stopwatch]::StartNew()

    # 1. 执行全仓五阶段门禁（仓库边界、多开无窗口单测、读取器、客户端与覆盖率、独立探针）。
    & (Join-Path $taskRepoRoot 'tools/check.ps1') -Python $Python -Ruff $Ruff
    if ($LASTEXITCODE -ne 0) { throw '全仓前置门禁未通过，已终止正式版打包' }

    # 2. 按正式配置构建 Windows x64 NSIS 安装包（完整 LTO + 单代码生成单元），先清理同版本旧产物避免陈旧文件干扰验收。
    Push-Location -LiteralPath $taskProject
    try {
        $taskInstaller = Join-Path $taskProject "src-tauri/target/release/bundle/nsis/崽记_${taskVersion}_x64-setup.exe"
        foreach ($taskStale in @($taskInstaller, "$taskInstaller.manifest.json")) {
            if (Test-Path -LiteralPath $taskStale -PathType Leaf) {
                Remove-Item -LiteralPath $taskStale -Force
            }
        }

        & node (Join-Path $taskProject 'node_modules/@tauri-apps/cli/tauri.js') build --bundles nsis --ci --no-sign -- --locked
        if ($LASTEXITCODE -ne 0) { throw '正式版 NSIS 安装包构建失败' }

        if (-not (Test-Path -LiteralPath $taskInstaller -PathType Leaf)) {
            throw "未找到预期正式版安装包：$taskInstaller"
        }

        # 3. 执行与测试包同等级的产后闭环验收（NSIS 清单、Ed25519 曲线点、PE x64/静态 CRT、7z 解包哈希、中文目录模拟桥接、前端分包与 TreeShaking）。
        & node (Join-Path $PSScriptRoot 'verify-test-installer.ts') --release
        if ($LASTEXITCODE -ne 0) { throw '正式版安装包清单、公钥或 PE 校验失败' }

        & (Join-Path $PSScriptRoot 'verify-installer-payload.ps1') -SevenZip $SevenZip -InstallerPath $taskInstaller
        if ($LASTEXITCODE -ne 0) { throw '正式版安装包解压哈希或模拟桥接验证失败' }

        & node (Join-Path $PSScriptRoot 'verify-frontend-build.ts')
        if ($LASTEXITCODE -ne 0) { throw '正式版前端构建产物验证失败' }

        Write-Output ("正式版全链路构建与验收完成（耗时 {0:F1} 秒）：$taskInstaller" -f $taskBuildTime.Elapsed.TotalSeconds)
    } finally {
        Pop-Location
    }
} finally {
    $OutputEncoding = $taskPrevPipelineEncoding
    if ($null -ne $taskPrevConsoleEncoding) {
        try { [Console]::OutputEncoding = $taskPrevConsoleEncoding } catch {}
    }
}
