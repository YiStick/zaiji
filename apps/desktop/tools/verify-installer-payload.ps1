#requires -Version 7.0
# 解压实际 NSIS 安装包并核对组件字节，随后验证正式启动器已剥离 --test 后门并核验提取 DLL 模拟桥接。
param(
    [Parameter(Mandatory=$true)][string]$SevenZip,
    [string]$InstallerPath = ''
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
# taskProject、taskReader 定位维护项目；未显式传入 InstallerPath 时由测试包版本目录契约读取。
$taskProject = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$taskRepoRoot = (Resolve-Path -LiteralPath (Join-Path $taskProject '../..')).Path
$taskReader = Join-Path $taskRepoRoot 'crates/live-reader'
if ($InstallerPath) {
    $taskInstaller = (Resolve-Path -LiteralPath $InstallerPath).Path
} else {
    $taskLocationJson = & node (Join-Path $PSScriptRoot 'test-installer-output.ts') paths
    if ($LASTEXITCODE -ne 0) { throw '测试包版本目录读取失败' }
    $taskLocation = $taskLocationJson | ConvertFrom-Json
    $taskInstaller = $taskLocation.installer
}
$taskManifestPath = $taskInstaller + '.manifest.json'
$taskManifest = Get-Content -LiteralPath $taskManifestPath -Raw -Encoding utf8 | ConvertFrom-Json
if ((Get-FileHash -LiteralPath $taskInstaller -Algorithm SHA256).Hash.ToLowerInvariant() -ne $taskManifest.installer.sha256) { throw '安装包哈希不符' }
# taskDirectory 是本次独占的解压目录，与用户安装目录和账号结果分离。
$taskDirectory = Join-Path ([IO.Path]::GetTempPath()) ('zaiji-payload-' + [guid]::NewGuid().ToString())
[IO.Directory]::CreateDirectory($taskDirectory) | Out-Null
try {
    # 完整解压本身校验压缩流；随后核对所有应用组件的哈希，无需先解码同一压缩流。
    & $SevenZip x $taskInstaller ("-o" + $taskDirectory) -y -bso0 -bsp0
    if ($LASTEXITCODE -ne 0) { throw '安装包压缩流无法完整解压' }
    foreach ($taskComponent in $taskManifest.components) {
        $taskFile = Join-Path $taskDirectory $taskComponent.name
        if ((Get-Item -LiteralPath $taskFile).Length -ne $taskComponent.bytes) { throw "组件长度不符：$($taskComponent.name)" }
        if ((Get-FileHash -LiteralPath $taskFile -Algorithm SHA256).Hash.ToLowerInvariant() -ne $taskComponent.sha256) { throw "组件哈希不符：$($taskComponent.name)" }
    }
    # 除 NSIS 根目录自带的 $PLUGINSDIR 与顶层 uninstall.exe 外，只允许清单中的应用组件（严禁子目录混入额外可执行文件）。
    $taskActual = @(
        Get-ChildItem -LiteralPath $taskDirectory -File -Recurse |
            ForEach-Object { [IO.Path]::GetRelativePath($taskDirectory, $_.FullName).Replace('\', '/') } |
            Where-Object { $_ -ne 'uninstall.exe' -and -not $_.StartsWith('$PLUGINSDIR/') } |
            Sort-Object
    )
    $taskExpected = @($taskManifest.components | ForEach-Object name | Sort-Object)
    if (Compare-Object $taskActual $taskExpected) { throw '实际安装包存在额外或缺失组件' }
    if (-not (Test-Path -LiteralPath (Join-Path $taskDirectory 'pet-models/shiranui/shiranui.glb') -PathType Leaf)) { throw '安装包缺少内置默认桌崽模型 shiranui.glb' }
    $taskWebviewBootstrapper = Join-Path $taskDirectory '$PLUGINSDIR/MicrosoftEdgeWebview2Setup.exe'
    if (-not (Test-Path -LiteralPath $taskWebviewBootstrapper -PathType Leaf)) { throw '安装包缺少内嵌至 $PLUGINSDIR 的 WebView2 引导程序' }
    $taskWebviewSig = Get-AuthenticodeSignature -LiteralPath $taskWebviewBootstrapper
    if ($taskWebviewSig.Status -ne 'Valid' -or $null -eq $taskWebviewSig.SignerCertificate -or $taskWebviewSig.SignerCertificate.Subject -notmatch 'Microsoft Corporation') {
        throw "内嵌 WebView2 引导程序微软数字签名校验失败（Status=$($taskWebviewSig.Status)）"
    }
    & cargo build --locked --config (Join-Path $taskReader '.cargo/config.toml') --manifest-path (Join-Path $taskReader 'Cargo.toml') -p zaiji-live-mock -p zaiji-live-launcher --features zaiji-live-launcher/mock-test
    if ($LASTEXITCODE -ne 0) { throw '测试模拟宿主与测试启动器构建失败' }
    & (Join-Path $taskReader 'tests/test_bridge_smoke.ps1') -ComponentDirectory (Join-Path $taskDirectory 'readers') -TestLauncherPath (Join-Path $taskReader 'target/debug/zaiji-live-launcher.exe')
    if ($LASTEXITCODE -ne 0) { throw "安装包提取读取组件模拟桥接验证失败（exit=$LASTEXITCODE）" }
    $taskManifest.verified = @($taskManifest.verified + @('nsis-compression-stream','extracted-component-sha256','extracted-reader-mock-bridge','production-launcher-rejects-test-flag','embedded-webview2-authenticode') | Select-Object -Unique)
    $taskManifest | Add-Member -NotePropertyName payloadVerified -NotePropertyValue $true -Force
    $taskManifest | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $taskManifestPath -Encoding utf8
    Write-Output "实际安装包验证通过：压缩流、全部 $($taskManifest.components.Count) 个应用组件与内置桌崽资源的 SHA-256、正式启动器拒绝 --test 参数及中文目录模拟桥接均正常。"
} finally {
    # 清理前确认直接父目录、唯一前缀且非重解析点，禁止递归删除其他位置。
    $taskResolved = (Resolve-Path -LiteralPath $taskDirectory).Path
    $taskItem = Get-Item -LiteralPath $taskResolved -Force
    $taskParent = [IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\')
    if (($taskItem.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0 -or [IO.Path]::GetDirectoryName($taskResolved) -ne $taskParent -or [IO.Path]::GetFileName($taskResolved) -notlike 'zaiji-payload-*') { throw '临时目录范围不符' }
    Remove-Item -LiteralPath $taskResolved -Recurse -Force
    $OutputEncoding = $taskPrevPipelineEncoding
    if ($null -ne $taskPrevConsoleEncoding) {
        try { [Console]::OutputEncoding = $taskPrevConsoleEncoding } catch {}
    }
}
