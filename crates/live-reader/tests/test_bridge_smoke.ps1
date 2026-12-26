#requires -Version 7.0
# 在独立中文临时目录验证正式启动器剥离 --test、强制三重核验，并用独立测试启动器对模拟宿主执行端到端桥接冒烟。
param(
    [string]$ReaderRoot = (Split-Path -Parent $PSScriptRoot),
    [string]$ComponentDirectory = '',
    [string]$TestLauncherPath = ''
)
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

$taskRoot = (Resolve-Path -LiteralPath $ReaderRoot).Path
if (-not $ComponentDirectory) { $ComponentDirectory = Join-Path $taskRoot 'target/release' }
$taskSource = (Resolve-Path -LiteralPath $ComponentDirectory).Path
if (-not $TestLauncherPath) { $TestLauncherPath = Join-Path $taskRoot 'target/debug/zaiji-live-launcher.exe' }
$taskTestLauncherSrc = (Resolve-Path -LiteralPath $TestLauncherPath).Path

$taskDirectory = Join-Path ([IO.Path]::GetTempPath()) ('zaiji-bridge-smoke-' + [guid]::NewGuid().ToString())
$taskComponents = Join-Path $taskDirectory '安装 组件'
# 同时包含中文与超出 CP936/CP1252 双代码页的 Unicode 字符（Ա），在本地中文系统也能立即揪出任何隐式 ANSI API 路径损毁。
$taskRuntime = Join-Path $taskDirectory '运行 组件 Ա'
$taskData = Join-Path $taskDirectory '用户 读取结果'
[IO.Directory]::CreateDirectory($taskComponents) | Out-Null
[IO.Directory]::CreateDirectory($taskRuntime) | Out-Null
[IO.Directory]::CreateDirectory($taskData) | Out-Null

$taskNames = @('zaiji-live-launcher.exe', 'zaiji_live_agent_v1.dll', 'zaiji_identity_agent_v1.dll', 'zaiji_location_agent_v1.dll')
$taskMock = $null
try {
    foreach ($taskName in $taskNames) {
        Copy-Item -LiteralPath (Join-Path $taskSource $taskName) -Destination (Join-Path $taskComponents $taskName)
    }
    $taskProdLauncher = Join-Path $taskComponents 'zaiji-live-launcher.exe'
    $taskMockLauncher = Join-Path $taskComponents 'zaiji-live-launcher-mock.exe'
    Copy-Item -LiteralPath $taskTestLauncherSrc -Destination $taskMockLauncher

    $taskLive, $taskIdentity, $taskLocation = foreach ($taskName in $taskNames[1..3]) {
        $taskInput = Join-Path $taskComponents $taskName
        $taskDigest = (Get-FileHash -LiteralPath $taskInput -Algorithm SHA256).Hash.ToLowerInvariant()
        $taskStem = [IO.Path]::GetFileNameWithoutExtension($taskName)
        $taskCopy = Join-Path $taskRuntime "$taskStem-$taskDigest.dll"
        [IO.File]::Copy($taskInput, $taskCopy)
        $taskCopy
    }

    $taskMockExe = (Resolve-Path -LiteralPath (Join-Path $taskRoot 'target/debug/zaiji-live-mock.exe')).Path
    $taskMock = Start-Process -FilePath $taskMockExe -WorkingDirectory $taskDirectory -WindowStyle Hidden -PassThru
    $taskReady = [Diagnostics.Stopwatch]::StartNew()
    while (-not $taskMock.HasExited -and $taskMock.Modules.Count -eq 0 -and $taskReady.Elapsed.TotalSeconds -lt 5) {
        Start-Sleep -Milliseconds 20
    }
    if ($taskMock.HasExited) { throw '模拟进程提前退出' }
    $taskMockCreated = $taskMock.StartTime.ToFileTimeUtc()

    # 1. 核验正式安装包启动器已编译期彻底禁用 --test / --batch-test，且拒绝缺少三元组或非游戏进程。
    $taskRejectTestFlag = & $taskProdLauncher $taskMock.Id $taskLive --test --data-dir $taskData --expected-created $taskMockCreated --expected-image $taskMockExe 2>&1
    if ($LASTEXITCODE -eq 0 -or "$taskRejectTestFlag" -notmatch '已禁用 --test') {
        throw "正式启动器未拒绝 --test 参数（退出码=$LASTEXITCODE，输出=$taskRejectTestFlag）"
    }
    $taskRejectMissingTriple = & $taskProdLauncher $taskMock.Id $taskLive --data-dir $taskData 2>&1
    if ($LASTEXITCODE -eq 0 -or "$taskRejectMissingTriple" -notmatch 'expected-created') {
        throw "正式启动器未强制单窗三元组参数（退出码=$LASTEXITCODE，输出=$taskRejectMissingTriple）"
    }
    $taskRejected = & $taskProdLauncher $taskMock.Id $taskLive --data-dir $taskData --expected-created $taskMockCreated --expected-image $taskMockExe 2>&1
    if ($LASTEXITCODE -eq 0 -or "$taskRejected" -notmatch '指定进程不是') {
        throw "正式启动器未拒绝非游戏目标（退出码=$LASTEXITCODE，输出=$taskRejected）"
    }

    # 2. 使用同目录 mock-test 测试启动器核验三重校验拦截（错误创建时间）与三份正式 DLL 注入闭环。
    $taskWrongCreated = & $taskMockLauncher $taskMock.Id $taskLive --test --data-dir $taskData --expected-created ($taskMockCreated + 1) --expected-image $taskMockExe 2>&1
    if ($LASTEXITCODE -eq 0 -or "$taskWrongCreated" -notmatch '创建时间与期望不一致') {
        throw "三重核验未拦截错误创建时间（退出码=$LASTEXITCODE，输出=$taskWrongCreated）"
    }

    $taskResult = Join-Path $taskData 'mock-result.txt'
    # 同时覆盖标准盘符路径与 \\?\ 扩展前缀输入，确保跨 Windows 10/11/Server 加载器路径归一化一致。
    $taskIdentityExtended = '\\?\' + $taskIdentity
    foreach ($taskDll in @($taskLive, $taskIdentityExtended, $taskLocation)) {
        [IO.File]::WriteAllText($taskResult, 'awaiting mock bridge')
        & $taskMockLauncher $taskMock.Id $taskDll --test --data-dir $taskData --expected-created $taskMockCreated --expected-image $taskMockExe
        if ($LASTEXITCODE -ne 0) { throw "单次桥接失败：$taskDll" }
        if ([IO.File]::ReadAllText($taskResult) -ne 'bridge called mock runtime') { throw '目录上下文或独立命名空间脚本未到达模拟解释器' }
    }

    # 3. 批量模式通过 --targets-file 三元组清单校验失败隔离与有效宿主执行。
    $taskTargetsFile = Join-Path $taskData 'targets.json'
    $taskTargetsJson = @(
        @{ pid = 0; created = 1; image = $taskMockExe },
        @{ pid = $taskMock.Id; created = $taskMockCreated; image = $taskMockExe }
    ) | ConvertTo-Json -Compress
    [IO.File]::WriteAllText($taskTargetsFile, $taskTargetsJson, $taskUtf8)

    $taskRejectBatchTest = & $taskProdLauncher --batch-test $taskLive $taskData --targets-file $taskTargetsFile --data-dir $taskData 2>&1
    if ($LASTEXITCODE -eq 0 -or "$taskRejectBatchTest" -notmatch '已禁用 --batch-test') {
        throw "正式启动器未拒绝 --batch-test 参数（退出码=$LASTEXITCODE，输出=$taskRejectBatchTest）"
    }

    & $taskMockLauncher --batch-test $taskLive $taskData --targets-file $taskTargetsFile --data-dir $taskData
    if ($LASTEXITCODE -ne 0) { throw '批量桥接未正常收尾' }
    $taskFailed = Get-Content -LiteralPath (Join-Path $taskData '0.done') -Raw -Encoding utf8 | ConvertFrom-Json
    $taskSuccess = Get-Content -LiteralPath (Join-Path $taskData ($taskMock.Id.ToString() + '.done')) -Raw -Encoding utf8 | ConvertFrom-Json
    if ($taskFailed.ok -ne $false -or $taskSuccess.ok -ne $true) { throw '批量失败隔离结果不符' }
    Write-Output '迁移桥接通过：独立中文目录、正式启动器剥离 --test、完整三元组核验与三份运行副本批量隔离均正常。'
} finally {
    if ($taskMock -and -not $taskMock.HasExited) { $taskMock.Kill(); $taskMock.WaitForExit() }
    $taskResolved = (Resolve-Path -LiteralPath $taskDirectory).Path
    $taskItem = Get-Item -LiteralPath $taskResolved -Force
    $taskParent = [IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\')
    if (($taskItem.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0 -or [IO.Path]::GetDirectoryName($taskResolved) -ne $taskParent -or [IO.Path]::GetFileName($taskResolved) -notlike 'zaiji-bridge-smoke-*') {
        throw '临时目录范围校验失败，未执行删除'
    }
    Remove-Item -LiteralPath $taskResolved -Recurse -Force
    $OutputEncoding = $taskPrevPipelineEncoding
    if ($null -ne $taskPrevConsoleEncoding) {
        try { [Console]::OutputEncoding = $taskPrevConsoleEncoding } catch {}
    }
}
