/** @file 为 NSIS 模板注入 WebView2 私密目录双引号执行、旧版卸载目录核验与安装目录防混放校验。 */
import { ok } from 'node:assert/strict';

/**
 * 校验模板定位点仍唯一并替换为目标片段。
 * @param template 当前模板文本。
 * @param anchor 预期唯一出现的上游锚点。
 * @param replacement 替换文本。
 * @returns 替换后的模板文本。
 */
export function replaceTemplateOnce(template: string, anchor: string, replacement: string): string {
  const position = template.indexOf(anchor);
  ok(position >= 0 && position === template.lastIndexOf(anchor), `NSIS 模板定位失败：${anchor}`);
  return template.replace(anchor, () => replacement);
}

/**
 * 校验模板定位点精确出现指定次数并全部替换。
 * @param template 当前模板文本。
 * @param anchor 上游原始片段。
 * @param replacement 替换文本。
 * @param expectedCount 预期出现次数。
 * @returns 替换后的模板文本。
 */
export function replaceTemplateExactCount(
  template: string,
  anchor: string,
  replacement: string,
  expectedCount: number,
): string {
  const parts = template.split(anchor);
  ok(
    parts.length - 1 === expectedCount,
    `NSIS 模板定位次数不符（期望 ${expectedCount}，实际 ${parts.length - 1}）：${anchor}`,
  );
  return parts.join(replacement);
}

/**
 * 加固 WebView2 引导器落地路径与引号执行、修正卸载残留检查目录，并接入目录选择页防混放离开回调。
 * @param input 已完成基础维护页替换的模板文本。
 * @returns 加固后的模板文本。
 */
export function applyNsisSecurityAndDirGuards(input: string): string {
  /** webviewEntry 为 WebView2 引导安装起点，显式初始化每次安装独占的私密 `$PLUGINSDIR`。 */
  const webviewEntry = '      !if "${INSTALLWEBVIEW2MODE}" == "downloadBootstrapper"';
  /** unquotedWebviewExec 为上游未给 `$6` 加双引号的执行语句（含空格用户名触发 CWE-428）。 */
  const unquotedWebviewExec = '        ExecWait "$6 ${WEBVIEW2INSTALLERARGS} /install" $1';
  /** wrongResidualCheck 为上游在 `reinst_uninstall` 误查新 `$INSTDIR` 而非旧目录 `$4` 的判定块。 */
  const wrongResidualCheck =
    '    ${If} $0 <> 0\n    ${OrIf} ${FileExists} "$INSTDIR\\${MAINBINARYNAME}.exe"';
  /** directoryPageAnchor 为目录选择页宏展开点，需在其前挂载离开页安全校验回调。 */
  const directoryPageAnchor =
    '; 5. Choose install directory page\n' +
    '!define MUI_PAGE_CUSTOMFUNCTION_PRE SkipIfPassive\n' +
    '!insertmacro MUI_PAGE_DIRECTORY';

  let template = replaceTemplateOnce(input, webviewEntry, `      InitPluginsDir\n${webviewEntry}`);
  template = replaceTemplateExactCount(
    template,
    '$TEMP\\MicrosoftEdgeWebview2Setup.exe',
    '$PLUGINSDIR\\MicrosoftEdgeWebview2Setup.exe',
    6,
  );
  template = replaceTemplateExactCount(
    template,
    '$TEMP\\MicrosoftEdgeWebView2RuntimeInstaller.exe',
    '$PLUGINSDIR\\MicrosoftEdgeWebView2RuntimeInstaller.exe',
    3,
  );
  template = replaceTemplateOnce(
    template,
    unquotedWebviewExec,
    '        ExecWait `"$6" ${WEBVIEW2INSTALLERARGS} /install` $1\n        Delete "$6"',
  );
  template = replaceTemplateOnce(
    template,
    wrongResidualCheck,
    '    !insertmacro ZaijiCheckReinstallUninstallResidual\n' +
      '    ${If} $0 <> 0\n' +
      '    ${OrIf} $ZaijiOldUninstallResidual <> 0',
  );
  return replaceTemplateOnce(
    template,
    directoryPageAnchor,
    '; 5. Choose install directory page\n' +
      '!define MUI_PAGE_CUSTOMFUNCTION_PRE SkipIfPassive\n' +
      '!define MUI_PAGE_CUSTOMFUNCTION_LEAVE ZaijiDirectoryPageLeave\n' +
      '!insertmacro MUI_PAGE_DIRECTORY',
  );
}
