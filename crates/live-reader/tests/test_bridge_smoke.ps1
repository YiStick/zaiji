#requires -Version 7.0
# 在独立中文临时目录验证组件可迁移性，只连接本脚本创建的模拟进程。
# ReaderRoot 为开发读取器目录；ComponentDirectory 可指定从安装包提取的三种组件。
param([string]$ReaderRoot = (Split-Path -Parent $PSScriptRoot), [string]$ComponentDirectory = '')
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
# 强制以无 BOM UTF-8 解码原生工具标准输出/错误流，消除中文 Windows 默认 CP936 终端乱码误判。
$taskUtf8 = [System.Text.UTF8Encoding]::new($false)
$taskPrevPipelineEncoding = $OutputEncoding
$taskPrevConsoleEncoding = $null
try {
    $taskPrevConsoleEncoding = [Console]::OutputEncoding
    [Console]::OutputEncoding = $taskUtf8
} catch {}
$OutputEncoding = $taskUtf8
# taskRoot 只定位模拟宿主；实际待测启动器及 DLL 可以来自独立安装内容。
$taskRoot = (Resolve-Path -LiteralPath $ReaderRoot).Path
if (-not $ComponentDirectory) { $ComponentDirectory = Join-Path $taskRoot 'target/debug' }
$taskSource = (Resolve-Path -LiteralPath $ComponentDirectory).Path
# taskDirectory 为本次专用根目录；安装、运行副本与数据独立，包含中文和空格。
$taskDirectory = Join-Path ([IO.Path]::GetTempPath()) ('zaiji-bridge-smoke-' + [guid]::NewGuid().ToString())
$taskComponents = Join-Path $taskDirectory '安装 组件'
$taskRuntime = Join-Path $taskDirectory '运行 组件'
$taskData = Join-Path $taskDirectory '用户 读取结果'
[IO.Directory]::CreateDirectory($taskComponents) | Out-Null
[IO.Directory]::CreateDirectory($taskRuntime) | Out-Null
[IO.Directory]::CreateDirectory($taskData) | Out-Null
# taskNames 为必须由安装包携带的清单；不复制任何本地账号结果或请求文件。
$taskNames = @('zaiji-live-launcher.exe', 'zaiji_live_agent_v1.dll', 'zaiji_identity_agent_v1.dll', 'zaiji_location_agent_v1.dll')
$taskMock = $null
try {
    foreach ($taskName in $taskNames) {
        Copy-Item -LiteralPath (Join-Path $taskSource $taskName) -Destination (Join-Path $taskComponents $taskName)
    }
    # taskLauncher 使用安装布局。两份 DLL 以正式运行副本的哈希文件名传给启动器。
    $taskLauncher = Join-Path $taskComponents $taskNames[0]
    $taskLive, $taskIdentity = foreach ($taskName in $taskNames[1..2]) {
        # taskInput 为包内文件，taskDigest 为运行副本的内容标识。
        $taskInput = Join-Path $taskComponents $taskName
        $taskDigest = (Get-FileHash -LiteralPath $taskInput).Hash.ToLowerInvariant()
        $taskStem = [IO.Path]::GetFileNameWithoutExtension($taskName)
        $taskCopy = Join-Path $taskRuntime "$taskStem-$taskDigest.dll"
        [IO.File]::Copy($taskInput, $taskCopy)
        $taskCopy
    }
    $taskResult = Join-Path $taskData 'mock-result.txt'
    $taskMockExe = Join-Path $taskRoot 'target/debug/zaiji-live-mock.exe'
    $taskMock = Start-Process -FilePath $taskMockExe -WorkingDirectory $taskDirectory -WindowStyle Hidden -PassThru
    # taskReady 只等待本次模拟宿主，不能把其他游戏进程当成测试对象。
    $taskReady = [Diagnostics.Stopwatch]::StartNew()
    while (-not $taskMock.HasExited -and $taskMock.Modules.Count -eq 0 -and $taskReady.Elapsed.TotalSeconds -lt 5) {
        Start-Sleep -Milliseconds 20
    }
    if ($taskMock.HasExited) { throw '模拟进程提前退出' }
    # taskRejected 必须为目标校验失败，正式模式不能连接模拟宿主。
    $taskRejected = & $taskLauncher $taskMock.Id $taskLive --data-dir $taskData 2>&1
    $taskRejectExit = $LASTEXITCODE
    if ($taskRejectExit -eq 0 -or "$taskRejected" -notmatch '指定进程不是') {
        throw "正式模式未拒绝模拟目标（退出码=$taskRejectExit，输出=$taskRejected）"
    }
    foreach ($taskDll in @($taskLive, $taskIdentity)) {
        [IO.File]::WriteAllText($taskResult, 'awaiting mock bridge')
        & $taskLauncher $taskMock.Id $taskDll --test --data-dir $taskData
        if ($LASTEXITCODE -ne 0) { throw "单次桥接失败：$taskDll" }
        if ([IO.File]::ReadAllText($taskResult) -ne 'bridge called mock runtime') { throw '目录上下文或脚本未到达模拟解释器' }
    }
    # 批量先拒绝无效编号，再验证同一安装副本能继续处理有效宿主。
    & $taskLauncher --batch-test $taskLive $taskData 0 $taskMock.Id --data-dir $taskData
    if ($LASTEXITCODE -ne 0) { throw '批量桥接未正常收尾' }
    $taskFailed = Get-Content -LiteralPath (Join-Path $taskData '0.done') -Raw -Encoding utf8 | ConvertFrom-Json
    $taskSuccess = Get-Content -LiteralPath (Join-Path $taskData ($taskMock.Id.ToString() + '.done')) -Raw -Encoding utf8 | ConvertFrom-Json
    if ($taskFailed.ok -ne $false -or $taskSuccess.ok -ne $true) { throw '批量失败隔离结果不符' }
    Write-Output '迁移桥接通过：独立中文目录、哈希命名的完整与身份运行副本、目标拒绝和批量失败隔离均正常。'
} finally {
    if ($taskMock -and -not $taskMock.HasExited) { $taskMock.Kill(); $taskMock.WaitForExit() }
    # 递归清理前确认绝对目标是本次创建的专用临时目录，保留所有旧构建输出。
    $taskResolved = (Resolve-Path -LiteralPath $taskDirectory).Path
    $taskParent = [IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\')
    if ([IO.Path]::GetDirectoryName($taskResolved) -ne $taskParent -or [IO.Path]::GetFileName($taskResolved) -notlike 'zaiji-bridge-smoke-*') {
        throw '临时目录范围校验失败，未执行删除'
    }
    Remove-Item -LiteralPath $taskResolved -Recurse -Force
    $OutputEncoding = $taskPrevPipelineEncoding
    if ($null -ne $taskPrevConsoleEncoding) {
        try { [Console]::OutputEncoding = $taskPrevConsoleEncoding } catch {}
    }
}
