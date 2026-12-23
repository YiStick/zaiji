#requires -Version 7.0
# 统一记录构建的全部输出流；由调用方检查原生退出码，异常写入日志后继续向外抛出。
# dot-source 后仅提供函数，不自行构建、删除文件或修改用户环境。
function Invoke-BuildLog {
    <# Action 是待执行的构建步骤，LiteralPath 是本版本日志；透传原始输出，失败不转为成功。 #>
    param([Parameter(Mandatory=$true)][scriptblock]$Action, [Parameter(Mandatory=$true)][string]$LiteralPath)
    $ErrorActionPreference = 'Stop'
    $taskUtf8 = [Text.UTF8Encoding]::new($false)
    $taskPrevPipelineEncoding = $OutputEncoding
    $taskPrevConsoleEncoding = $null
    try {
        $taskPrevConsoleEncoding = [Console]::OutputEncoding
        [Console]::OutputEncoding = $taskUtf8
    } catch {}
    $OutputEncoding = $taskUtf8
    # taskWriter 以字面路径追加 UTF-8 日志，保留原生输出并允许其他进程读取进度。
    $taskWriter = [IO.StreamWriter]::new($LiteralPath, $true, $taskUtf8)
    try {
        & $Action *>&1 | ForEach-Object {
            # taskRecord 是当前输出记录；原生工具的文本行直接写入，诊断对象沿用完整格式。
            $taskRecord = $_
            if ($taskRecord -is [string]) {
                $taskWriter.WriteLine($taskRecord)
            } else {
                foreach ($taskLine in ($taskRecord | Out-String -Stream)) {
                    $taskWriter.WriteLine($taskLine)
                }
            }
            $taskWriter.Flush()
            Write-Output $taskRecord
        }
    } catch {
        $taskWriter.WriteLine(($_ | Out-String))
        $taskWriter.Flush()
        throw
    } finally {
        $taskWriter.Dispose()
        $OutputEncoding = $taskPrevPipelineEncoding
        if ($null -ne $taskPrevConsoleEncoding) {
            try { [Console]::OutputEncoding = $taskPrevConsoleEncoding } catch {}
        }
    }
}
