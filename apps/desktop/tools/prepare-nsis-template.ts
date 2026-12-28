/** @file 在 Tauri 封装前生成维护页模板，固定沿用官方安装流程及其余选项。 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import {
  applyNsisSecurityAndDirGuards,
  replaceTemplateExactCount as replaceExactCount,
  replaceTemplateOnce as replaceOnce,
} from './prepare-nsis-webview-and-guards.ts';

/**
 * 在官方模板的维护页与卸载流程接入默认选项及彻底清理钩子。
 * @param upstream 从当前 Tauri CLI 对应版本保存的原始模板。
 * @returns 可交给 Tauri 渲染资源与产品配置的模板。
 */
export function prepareNsisTemplate(upstream: string): string {
  /** productDefine 为上游产品名宏定义，紧随其后声明英文默认安装目录名 `INSTALLDIRNAME`。 */
  const productDefine = '!define PRODUCTNAME "{{product_name}}"';
  /** placeholderInstallDir 为 NSIS 目录浏览框自动追加子目录名的占位定义。 */
  const placeholderInstallDir = '!define PLACEHOLDER_INSTALL_DIR "placeholder\\${PRODUCTNAME}"';
  /** multiUserInstallDir 为 both 模式默认安装子目录名。 */
  const multiUserInstallDir = '!define MULTIUSER_INSTALLMODE_INSTDIR "${PRODUCTNAME}"';
  /** programFiles64Dir / programFilesDir / localAppDataDir 为默认安装路径赋值点。 */
  const programFiles64Dir = 'StrCpy $INSTDIR "$PROGRAMFILES64\\${PRODUCTNAME}"';
  const programFilesDir = 'StrCpy $INSTDIR "$PROGRAMFILES\\${PRODUCTNAME}"';
  const localAppDataDir = 'StrCpy $INSTDIR "$LOCALAPPDATA\\${PRODUCTNAME}"';
  /** showPage 为维护页显示前的分支；必须先确定默认值，被动模式才能直接离开。 */
  const showPage = '  ${If} $PassiveMode = 1\n    Call PageLeaveReinstall';
  /** detectExistingUninst 为维护页探测既有安装的入口，需兼容 currentUser -> perMachine 跨 HKCU 回查。 */
  const detectExistingUninst =
    '  ReadRegStr $R0 SHCTX "${UNINSTKEY}" ""\n' +
    '  ReadRegStr $R1 SHCTX "${UNINSTKEY}" "UninstallString"';
  /** readDisplayVersion 为维护页与静默降级守卫读取已装版本号的锚点（共 2 处）。 */
  const readDisplayVersion = '    ReadRegStr $R0 SHCTX "${UNINSTKEY}" "DisplayVersion"';
  /** readSelection 为离开维护页时读取选项的入口。 */
  const readSelection = 'Function PageLeaveReinstall\n  ${NSD_GetState} $R2 $R1';
  /** focusSelection 保证通过键盘确认时看到的焦点与默认操作一致。 */
  const focusSelection = '    ${NSD_SetFocus} $R2\n    nsDialogs::Show';
  /** oldUninstallExecBlock 为维护页调用旧卸载器的代码块，统一收口至特权源隔离宏（严禁以管理员执行 HKCU UninstallString）。 */
  const oldUninstallExecBlock =
    '    ${Else}\n' +
    '      ReadRegStr $4 SHCTX "${MANUPRODUCTKEY}" ""\n' +
    '      ReadRegStr $R1 SHCTX "${UNINSTKEY}" "UninstallString"\n' +
    '      ${IfThen} $UpdateMode = 1 ${|} StrCpy $R1 "$R1 /UPDATE" ${|} ; append /UPDATE\n' +
    '      ${IfThen} $PassiveMode = 1 ${|} StrCpy $R1 "$R1 /P" ${|} ; append /P\n' +
    '      StrCpy $R1 "$R1 _?=$4" ; append uninstall directory\n' +
    "      ExecWait '$R1' $0\n" +
    '    ${EndIf}';
  /** restoreLocationFn 为恢复历史安装路径的辅助函数，接入跨 HKCU 回查与方案 1B ProgramFiles 迁移。 */
  const restoreLocationFn =
    'Function RestorePreviousInstallLocation\n' +
    '  ReadRegStr $4 SHCTX "${MANUPRODUCTKEY}" ""\n' +
    '  StrCmp $4 "" +2 0\n' +
    '    StrCpy $INSTDIR $4\n' +
    'FunctionEnd';
  /** afterReinstallUninstall 为安装前卸载执行完毕、清理旧版卸载器后的唯一锚点。 */
  const afterReinstallUninstall = '      Delete "$4\\uninstall.exe"\n      RMDir "$4"';
  /** languageFilesEnd 为语言文件全部加载完成后的唯一锚点，用于覆写简体中文升级引导文案。 */
  const languageFilesEnd = '{{#each language_files}}\n  !include "{{this}}"\n{{/each}}';
  /** unsafeAppDataClean 为上游卸载段直接递归清理 AppData 的位置，须替换为重解析点安全调用。 */
  const unsafeAppDataClean =
    '    RmDir /r "$APPDATA\\${BUNDLEID}"\n    RmDir /r "$LOCALAPPDATA\\${BUNDLEID}"';
  const installCheckRunning =
    '  !ifmacrodef NSIS_HOOK_PREINSTALL\n    !insertmacro NSIS_HOOK_PREINSTALL\n  !endif\n\n  !insertmacro CheckIfAppIsRunning "$INSTDIR\\${MAINBINARYNAME}.exe" "${PRODUCTNAME}"';
  const uninstallCheckRunning =
    '  !ifmacrodef NSIS_HOOK_PREUNINSTALL\n    !insertmacro NSIS_HOOK_PREUNINSTALL\n  !endif\n\n  !insertmacro CheckIfAppIsRunning "$INSTDIR\\${MAINBINARYNAME}.exe" "${PRODUCTNAME}"';
  /** helperAnchor 为模板尾部辅助函数起点，用于展开安装/卸载双版安全递归删除函数。 */
  const helperAnchor = 'Function RestorePreviousInstallLocation';

  let template = upstream.replaceAll('\r\n', '\n');
  template = replaceOnce(
    template,
    productDefine,
    `${productDefine}\n!define INSTALLDIRNAME "Zaiji"`,
  );
  template = replaceOnce(
    template,
    placeholderInstallDir,
    '!define PLACEHOLDER_INSTALL_DIR "placeholder\\${INSTALLDIRNAME}"',
  );
  template = replaceOnce(
    template,
    multiUserInstallDir,
    '!define MULTIUSER_INSTALLMODE_INSTDIR "${INSTALLDIRNAME}"',
  );
  template = replaceExactCount(
    template,
    programFiles64Dir,
    'StrCpy $INSTDIR "$PROGRAMFILES64\\${INSTALLDIRNAME}"',
    2,
  );
  template = replaceExactCount(
    template,
    programFilesDir,
    'StrCpy $INSTDIR "$PROGRAMFILES\\${INSTALLDIRNAME}"',
    2,
  );
  template = replaceOnce(
    template,
    localAppDataDir,
    'StrCpy $INSTDIR "$LOCALAPPDATA\\${INSTALLDIRNAME}"',
  );
  template = replaceOnce(
    template,
    detectExistingUninst,
    '  !insertmacro ZaijiDetectExistingUninstallEntry',
  );
  template = replaceExactCount(
    template,
    readDisplayVersion,
    '    !insertmacro ZaijiReadExistingDisplayVersion',
    2,
  );
  template = replaceOnce(
    template,
    showPage,
    `  !insertmacro ZaijiChooseDefaultMaintenanceOption\n\n${showPage}`,
  );
  template = replaceOnce(
    template,
    readSelection,
    'Function PageLeaveReinstall\n  !insertmacro ZaijiReadMaintenanceOption',
  );
  template = replaceOnce(
    template,
    focusSelection,
    '    !insertmacro ZaijiFocusMaintenanceOption\n    nsDialogs::Show',
  );
  template = replaceOnce(
    template,
    oldUninstallExecBlock,
    '    ${Else}\n' +
      '      !insertmacro ZaijiPrepareSafeOldUninstall\n' +
      '      !insertmacro ZaijiAppendSafeOldUninstallArgs\n' +
      '      !insertmacro ZaijiExecuteSafeOldUninstall\n' +
      '    ${EndIf}',
  );
  template = replaceOnce(
    template,
    restoreLocationFn,
    'Function RestorePreviousInstallLocation\n' +
      '  !insertmacro ZaijiReadPrevInstallLocation\n' +
      '  !insertmacro ZaijiApplyRestoredInstallLocation\n' +
      'FunctionEnd',
  );
  template = replaceOnce(
    template,
    afterReinstallUninstall,
    `${afterReinstallUninstall}\n      !insertmacro ZaijiPurgeAfterReinstallUninstall`,
  );
  template = replaceOnce(
    template,
    languageFilesEnd,
    `${languageFilesEnd}\n!insertmacro ZaijiOverrideZhCnStrings`,
  );
  template = replaceOnce(
    template,
    unsafeAppDataClean,
    '    Push "$APPDATA\\${BUNDLEID}"\n    Call un.ZaijiSafeRmDirTree\n    Push "$LOCALAPPDATA\\${BUNDLEID}"\n    Call un.ZaijiSafeRmDirTree',
  );
  template = replaceOnce(
    template,
    installCheckRunning,
    '  !ifmacrodef NSIS_HOOK_PREINSTALL\n    !insertmacro NSIS_HOOK_PREINSTALL\n  !endif\n\n  !insertmacro ZaijiCheckMainBinaryRunningInstall',
  );
  template = replaceOnce(
    template,
    uninstallCheckRunning,
    '  !ifmacrodef NSIS_HOOK_PREUNINSTALL\n    !insertmacro NSIS_HOOK_PREUNINSTALL\n  !endif\n\n  !insertmacro un.ZaijiCheckMainBinaryRunningUninstall',
  );
  template = applyNsisSecurityAndDirGuards(template);
  return replaceOnce(
    template,
    helperAnchor,
    '!insertmacro DEFINE_ZAIJI_SAFE_RMDIR_TREE ""\n' +
      '!insertmacro DEFINE_ZAIJI_SAFE_RMDIR_TREE "un."\n' +
      '!insertmacro DEFINE_ZAIJI_DIRECTORY_PAGE_LEAVE\n\n' +
      helperAnchor,
  );
}

if (import.meta.main) {
  /** upstream 与 pnpm 锁定的 Tauri CLI 对应。output 仅生成在客户端现有 target 中。 */
  const upstream = new URL('../references/tauri-nsis-2.12.4/installer.nsi', import.meta.url);
  const output = new URL('../src-tauri/target/nsis-template/', import.meta.url);
  const template = prepareNsisTemplate(readFileSync(upstream, 'utf8'));
  mkdirSync(output, { recursive: true });
  writeFileSync(new URL('installer.nsi', output), template, 'utf8');
}
