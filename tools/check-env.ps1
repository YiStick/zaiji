#requires -Version 7.0
# 检查本机开发环境是否满足 README 列出的工具链；只读检测，不安装、不修改任何文件。
# 必需工具缺失时以非零状态退出；Python、Ruff、7-Zip 为按需工具，缺失仅警告。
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

# taskResults 记录每项检查：名称、是否必需、是否通过、说明。
$taskResults = [System.Collections.Generic.List[object]]::new()

# 登记单项检查结果。@param name 工具名。@param required 缺失是否导致失败。@param ok 是否通过。@param note 版本或提示。
function Add-Result([string]$name, [bool]$required, [bool]$ok, [string]$note) {
    $taskResults.Add([pscustomobject]@{ Name = $name; Required = $required; Ok = $ok; Note = $note })
}

# 执行命令取首行输出；命令不存在或失败返回 $null。@param command 可执行名或路径。@param arguments 参数。
function Get-ToolVersion([string]$command, [string[]]$arguments) {
    $found = Get-Command $command -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $found) { return $null }
    try {
        # 先完整取回输出再取首行，避免提前截断管道导致退出码误判。
        $output = @(& $found.Source @arguments 2>&1)
        if ($LASTEXITCODE -ne 0) { return "已找到但执行失败（退出码 $LASTEXITCODE）：$($found.Source)" }
        return "$($output[0])".Trim()
    } catch { return "已找到但无法运行：$($found.Source)，原因：$($_.Exception.Message)" }
}

$taskNode = Get-ToolVersion 'node' @('--version')
$taskNodeOk = $taskNode -match '^v(\d+)' -and [int]$Matches[1] -ge 24
Add-Result 'Node.js >= 24' $true $taskNodeOk ($taskNode ?? '未在 PATH 中找到 node')
$taskPnpm = Get-ToolVersion 'pnpm' @('--version')
Add-Result 'pnpm' $true ($taskPnpm -match '^\d+\.\d+') ($taskPnpm ?? '未在 PATH 中找到 pnpm')
$taskCargo = Get-ToolVersion 'cargo' @('--version')
Add-Result 'Rust cargo' $true ($taskCargo -match '^cargo ') ($taskCargo ?? '未在 PATH 中找到 cargo')
$taskRustc = Get-ToolVersion 'rustc' @('-vV')
$taskHost = if ($taskRustc -and (Get-Command rustc -ErrorAction SilentlyContinue)) {
    & rustc -vV 2>$null | Where-Object { $_ -like 'host:*' }
} else { $null }
$taskMsvc = [bool]($taskHost -match 'x86_64-pc-windows-msvc')
Add-Result 'Rust MSVC 工具链' $true $taskMsvc ($taskHost ?? '未找到 rustc')
Add-Result 'PowerShell 7' $true ($PSVersionTable.PSVersion.Major -ge 7) "$($PSVersionTable.PSVersion)"
$taskPython = Get-ToolVersion $Python @('--version')
Add-Result 'Python 3（读取器检查）' $false ($taskPython -match '^Python 3') ($taskPython ?? "未找到 $Python，可用 -Python 指定")
$taskRuff = Get-ToolVersion $Ruff @('--version')
Add-Result 'Ruff 0.17.3（读取器检查）' $false ($taskRuff -match '0\.17\.3') ($taskRuff ?? "未找到 $Ruff，可用 -Ruff 指定")
$taskZip = Get-Command $SevenZip -ErrorAction SilentlyContinue
Add-Result '7-Zip（测试包验收）' $false ($null -ne $taskZip) $(if ($null -ne $taskZip) { $taskZip.Source } else { "未找到 $SevenZip，可用 -SevenZip 指定" })
$taskCargoAudit = Get-ToolVersion 'cargo-audit' @('--version')
Add-Result 'cargo-audit（Rust 依赖安全审计）' $false ($taskCargoAudit -match '^cargo-audit') ($taskCargoAudit ?? '未找到 cargo-audit，可执行 cargo install cargo-audit --locked 安装')

$taskFailed = 0
foreach ($taskResult in $taskResults) {
    $taskMark = if ($taskResult.Ok) { '[通过]' } elseif ($taskResult.Required) { '[缺失]' } else { '[警告]' }
    Write-Host ("{0} {1} - {2}" -f $taskMark, $taskResult.Name, $taskResult.Note)
    if ($taskResult.Required -and -not $taskResult.Ok) { $taskFailed++ }
}
if ($taskFailed -gt 0) {
    $OutputEncoding = $taskPrevPipelineEncoding
    if ($null -ne $taskPrevConsoleEncoding) {
        try { [Console]::OutputEncoding = $taskPrevConsoleEncoding } catch {}
    }
    throw "必需工具缺失或版本不符：$taskFailed 项，请按 README 安装后重试。"
}
$OutputEncoding = $taskPrevPipelineEncoding
if ($null -ne $taskPrevConsoleEncoding) {
    try { [Console]::OutputEncoding = $taskPrevConsoleEncoding } catch {}
}
Write-Host '环境检查完成。'
