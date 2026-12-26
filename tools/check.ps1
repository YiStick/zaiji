#requires -Version 7.0
# 从任意工作目录执行完整单仓库验收；先检查仓库边界、多开核心库与读取组件，再检查客户端与独立探针。
# Python、Ruff 指定本机已有应用；输出各阶段结果，失败立即停止，不连接真实游戏。
param([string]$Python = 'python', [string]$Ruff = 'ruff')
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
# 统一子进程标准流解码为 UTF-8，避免 cmd/pnpm 触发 CP936 代码页导致中文输出乱码。
$taskUtf8 = [System.Text.UTF8Encoding]::new($false)
$taskPrevPipelineEncoding = $OutputEncoding
$taskPrevConsoleEncoding = $null
try {
    $taskPrevConsoleEncoding = [Console]::OutputEncoding
    [Console]::OutputEncoding = $taskUtf8
} catch {}
$OutputEncoding = $taskUtf8

# taskRoot 由脚本位置确定；工具不存在时在构建前失败，不自动安装解释器或格式器。
$taskRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$taskPython = (Get-Command -Name $Python -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source
$taskRuff = (Get-Command -Name $Ruff -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source
# taskPythonVersion、taskRuffVersion 拒绝商店占位或不匹配的程序，避免先构建后才发现工具不可用。
$taskPythonVersion = & $taskPython --version 2>&1
if ($LASTEXITCODE -ne 0 -or "$taskPythonVersion" -notmatch '^Python 3\.') { throw '需要真正可执行的 Python 3' }
$taskRuffVersion = & $taskRuff --version 2>&1
if ($LASTEXITCODE -ne 0 -or "$taskRuffVersion" -notmatch '^ruff [0-9]') { throw '需要真正可执行的 Ruff' }
Push-Location -LiteralPath $taskRoot
try {
    & pnpm verify:repo
    if ($LASTEXITCODE -ne 0) { throw '仓库源码与 Git 边界检查失败' }
    & (Join-Path $taskRoot 'tools/check-cargo-audit.ps1')
    if ($LASTEXITCODE -ne 0) { throw 'Rust 依赖安全审计失败' }
    & pnpm check:multi-launch
    if ($LASTEXITCODE -ne 0) { throw '多开核心库验收失败，未继续检查客户端' }
    # 直接先构建读取器再原生调用脚本，避免 pnpm v12 透传字面 `--` 导致 PowerShell 参数解析歧义。
    & pnpm build:reader
    if ($LASTEXITCODE -ne 0) { throw '读取器构建失败，未继续检查客户端' }
    & (Join-Path $taskRoot 'apps/desktop/tools/check-reader.ps1') -Python $taskPython -Ruff $taskRuff
    if ($LASTEXITCODE -ne 0) { throw '读取器构建或验收失败，未继续检查客户端' }
    # 读取组件已由上一阶段准备，直接复用客户端门禁，不重复构建读取器。
    & pnpm --dir apps/desktop check
    if ($LASTEXITCODE -ne 0) { throw '客户端验收失败' }
    & pnpm check:probes
    if ($LASTEXITCODE -ne 0) { throw '独立探针验收失败' }
} finally {
    Pop-Location
    $OutputEncoding = $taskPrevPipelineEncoding
    if ($null -ne $taskPrevConsoleEncoding) {
        try { [Console]::OutputEncoding = $taskPrevConsoleEncoding } catch {}
    }
}
