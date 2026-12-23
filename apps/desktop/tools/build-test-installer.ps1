#requires -Version 7.0
# 构建、验收并原地归档内部测试包；复用既有 target，日志和唯一安装包均留在 NSIS/test.N。
# Python、Ruff、SevenZip 为本机已有的验证工具；不执行系统安装，不复制到 artifacts。
param([string]$Python = 'python', [string]$Ruff = 'ruff', [string]$SevenZip = '7z', [switch]$FastCompile)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'invoke-build-log.ps1')
# taskProject、taskReader 分别是客户端与读取器目录，允许工作区位于其他盘符。
$taskProject = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$taskRepoRoot = (Resolve-Path -LiteralPath (Join-Path $taskProject '../..')).Path
$taskReader = Join-Path $taskRepoRoot 'crates/live-reader'
# taskNativeTarget 保留打包原生检查的增量产物，开发客户端继续使用自己的调试目录。
$taskNativeTarget = Join-Path $taskProject 'src-tauri/target/package-native-check'
# taskPaths 与两个验收脚本共用路径规则；已有版本禁止覆盖，失败日志允许追加。
$taskPathsJson = & node (Join-Path $PSScriptRoot 'test-installer-output.ts') paths
if ($LASTEXITCODE -ne 0) { throw '测试包版本目录读取失败' }
$taskPaths = $taskPathsJson | ConvertFrom-Json
if ((Test-Path -LiteralPath $taskPaths.installer) -or (Test-Path -LiteralPath $taskPaths.manifest) -or (Test-Path -LiteralPath $taskPaths.rawInstaller)) { throw '当前版本已有安装包，请使用新的测试版本号' }
if ((Test-Path -LiteralPath $taskPaths.versionDirectory) -and ((Get-Item -LiteralPath $taskPaths.versionDirectory).Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw '版本目录不能是链接' }
# taskTool 是本轮完整验收必需的应用；缺失时在创建目录或编译前立即失败。
foreach ($taskTool in @($Python, $Ruff, $SevenZip)) {
    $null = Get-Command -Name $taskTool -CommandType Application -ErrorAction Stop
}
[IO.Directory]::CreateDirectory($taskPaths.versionDirectory) | Out-Null
Invoke-BuildLog -LiteralPath $taskPaths.log -Action {
    # taskBuildTime 记录本轮端到端耗时，供同机打包对照。
    $taskBuildTime = [Diagnostics.Stopwatch]::StartNew()
    Push-Location -LiteralPath $taskProject
    try {
        # 读取器构建完成后，并行执行读取组件验收与多开核心库离线门禁（不触碰 taskNativeTarget）。
        & cargo build --locked --release --config (Join-Path $taskReader '.cargo/config.toml') --manifest-path (Join-Path $taskReader 'Cargo.toml') -p zaiji-live-agent -p zaiji-identity-agent -p zaiji-location-agent -p zaiji-live-launcher
        if ($LASTEXITCODE -ne 0) { throw '读取组件构建失败，未继续打包' }
        $taskMultiLaunchCheck = Start-ThreadJob -ScriptBlock {
            # taskRoot 为仓库根目录；在独立运行空间执行纯 Rust 多开核心库离线回归。
            param([string]$taskRoot)
            $ErrorActionPreference = 'Stop'
            Set-Location -LiteralPath $taskRoot
            & pnpm check:multi-launch
            if ($LASTEXITCODE -ne 0) { throw '多开核心库检查失败，未继续打包' }
        } -ArgumentList $taskRepoRoot
        try {
            & (Join-Path $PSScriptRoot 'check-reader.ps1') -Python $Python -Ruff $Ruff
            if ($LASTEXITCODE -ne 0) { throw '读取组件检查失败，未继续打包' }
        } finally {
            # 输出两个并行前置检查的诊断并确保多开任务收尾后再修改 CARGO_TARGET_DIR。
            Receive-Job -Job $taskMultiLaunchCheck -Wait -ErrorAction Continue
            $taskMultiLaunchVerified = $taskMultiLaunchCheck.State -eq 'Completed'
            Remove-Job -Job $taskMultiLaunchCheck
        }
        if (-not $taskMultiLaunchVerified) { throw '多开核心库检查失败，未继续打包' }
        # 打包原生检查独立复制读取组件，避免开发进程占用 DLL 导致检查失败。
        $taskPreviousTarget = $env:CARGO_TARGET_DIR
        try {
            $env:CARGO_TARGET_DIR = $taskNativeTarget
            Write-Output "客户端原生检查缓存目录为 $taskNativeTarget"
            & pnpm check:prebuild
            if ($LASTEXITCODE -ne 0) { throw '客户端检查失败，未继续打包' }
        } finally {
            $env:CARGO_TARGET_DIR = $taskPreviousTarget
        }
        Write-Output ("安装包检查累计耗时：{0:F1} 秒" -f $taskBuildTime.Elapsed.TotalSeconds)
        # Tauri 只构建一次生产前端，直接调用 Node 入口以保留 Cargo 分隔符。
        # FastCompile 仅对本次构建关闭整库 LTO 并使用 16 个代码生成单元，把 Rust 编译从约 150 秒压到更短；
        # 不改 Cargo.toml，正式发布仍使用完整 LTO。产物功能一致但体积和性能可能略有差异，默认不启用。
        $taskPreviousLto = $env:CARGO_PROFILE_RELEASE_LTO
        $taskPreviousUnits = $env:CARGO_PROFILE_RELEASE_CODEGEN_UNITS
        if ($FastCompile) {
            $env:CARGO_PROFILE_RELEASE_LTO = 'off'
            $env:CARGO_PROFILE_RELEASE_CODEGEN_UNITS = '16'
            Write-Output '已启用 FastCompile：关闭 LTO，codegen-units=16'
        }
        try {
            & node (Join-Path $taskProject 'node_modules/@tauri-apps/cli/tauri.js') build --bundles nsis --config src-tauri/tauri.test.conf.json --ci --no-sign -- --locked
        } finally {
            $env:CARGO_PROFILE_RELEASE_LTO = $taskPreviousLto
            $env:CARGO_PROFILE_RELEASE_CODEGEN_UNITS = $taskPreviousUnits
        }
        if ($LASTEXITCODE -ne 0) { throw '测试安装包构建失败' }
        Write-Output ("封装后累计耗时：{0:F1} 秒" -f $taskBuildTime.Elapsed.TotalSeconds)
        # 仅在同一 NSIS 输出树内重命名归档，此后所有验证直接消费版本目录中的唯一包。
        & node (Join-Path $PSScriptRoot 'test-installer-output.ts') organize
        if ($LASTEXITCODE -ne 0) { throw '测试安装包原地归档失败' }
        & node (Join-Path $PSScriptRoot 'verify-test-installer.ts')
        if ($LASTEXITCODE -ne 0) { throw '安装包输入清单或组件验证失败' }
        # 前端校验只读取 dist，解包只读取安装包和清单。两项都结束后才报告交付结果。
        $taskVerificationTime = [Diagnostics.Stopwatch]::StartNew()
        $taskFrontendCheck = Start-ThreadJob -ScriptBlock {
            # taskDirectory 和 taskVerifier 使用主脚本解析的路径，校验相同一份构建产物。
            param([string]$taskDirectory, [string]$taskVerifier)
            $ErrorActionPreference = 'Stop'
            Set-Location -LiteralPath $taskDirectory
            & node $taskVerifier
            if ($LASTEXITCODE -ne 0) { throw '前端产物验证失败' }
        } -ArgumentList $taskProject, (Join-Path $PSScriptRoot 'verify-frontend-build.ts')
        try {
            & (Join-Path $PSScriptRoot 'verify-installer-payload.ps1') -SevenZip $SevenZip
            if ($LASTEXITCODE -ne 0) { throw '实际安装包解压验证失败' }
        } finally {
            # 输出两个检查的诊断，保留解包异常；前端任务的失败状态在之后单独判定。
            Receive-Job -Job $taskFrontendCheck -Wait -ErrorAction Continue
            $taskFrontendVerified = $taskFrontendCheck.State -eq 'Completed'
            Remove-Job -Job $taskFrontendCheck
        }
        if (-not $taskFrontendVerified) { throw '前端产物验证失败' }
        Write-Output ("产物并行验收耗时：{0:F1} 秒" -f $taskVerificationTime.Elapsed.TotalSeconds)
        Write-Output ("测试包流程耗时：{0:F1} 秒" -f $taskBuildTime.Elapsed.TotalSeconds)
        Write-Output "测试包已完成并验证：$($taskPaths.installer)"
    } finally {
        Pop-Location
    }
}
