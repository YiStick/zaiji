/** @file 在 Tauri 封装前生成维护页模板，固定沿用官方安装流程及其余选项。 */
import { ok } from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

/**
 * 校验模板定位点仍唯一并应用改动。
 * @param template 本轮模板内容。
 * @param anchor 预期仅出现一次的上游片段。
 * @param replacement 要写入的片段。
 * @returns 新的模板内容。上游结构不匹配时终止构建。
 */
function replaceOnce(template: string, anchor: string, replacement: string): string {
  /** position 是已核对的维护页位置，避免套用到其他模式的同名控件。 */
  const position = template.indexOf(anchor);
  ok(position >= 0 && position === template.lastIndexOf(anchor), `NSIS 模板定位失败：${anchor}`);
  return template.replace(anchor, () => replacement);
}

/**
 * 校验模板定位点精确出现指定次数并全部替换为新片段。
 * @param template 本轮模板内容。
 * @param anchor 上游原始片段。
 * @param replacement 目标替换片段。
 * @param expectedCount 预期出现次数，不符时终止构建。
 * @returns 替换后的模板内容。
 */
function replaceExactCount(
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
  /** readSelection 为离开维护页时读取选项的入口。 */
  const readSelection = 'Function PageLeaveReinstall\n  ${NSD_GetState} $R2 $R1';
  /** focusSelection 保证通过键盘确认时看到的焦点与默认操作一致。 */
  const focusSelection = '    ${NSD_SetFocus} $R2\n    nsDialogs::Show';
  /** beforeOldUninstall 为安装前卸载调用旧版卸载器前读取旧路径与卸载串的唯一锚点。 */
  const beforeOldUninstall =
    '      ReadRegStr $4 SHCTX "${MANUPRODUCTKEY}" ""\n' +
    '      ReadRegStr $R1 SHCTX "${UNINSTKEY}" "UninstallString"';
  /** oldUninstallArgs 为安装前卸载给旧版卸载器拼接命令行参数的唯一锚点，统一改为强制传 /UPDATE /P。 */
  const oldUninstallArgs =
    '      ${IfThen} $UpdateMode = 1 ${|} StrCpy $R1 "$R1 /UPDATE" ${|} ; append /UPDATE\n' +
    '      ${IfThen} $PassiveMode = 1 ${|} StrCpy $R1 "$R1 /P" ${|} ; append /P';
  /** afterReinstallUninstall 为安装前卸载执行完毕、清理旧版卸载器后的唯一锚点。 */
  const afterReinstallUninstall = '      Delete "$4\\uninstall.exe"\n      RMDir "$4"';
  /** languageFilesEnd 为语言文件全部加载完成后的唯一锚点，用于覆写简体中文升级引导文案。 */
  const languageFilesEnd = '{{#each language_files}}\n  !include "{{this}}"\n{{/each}}';
  /** unsafeAppDataClean 为上游卸载段直接递归清理 AppData 的位置，须替换为重解析点安全调用。 */
  const unsafeAppDataClean =
    '    RmDir /r "$APPDATA\\${BUNDLEID}"\n    RmDir /r "$LOCALAPPDATA\\${BUNDLEID}"';
  /** helperAnchor 为模板尾部辅助函数起点，用于展开安装/卸载双版安全递归删除函数。 */
  const helperAnchor = 'Function RestorePreviousInstallLocation';

  /** template 依次注入英文安装目录、维护页三个位置、卸载清理三个位置及重解析点安全删除替换，保留上游主干流程。 */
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
    beforeOldUninstall,
    `      !insertmacro ZaijiPrepareSafeOldUninstall\n${beforeOldUninstall}`,
  );
  /** 兼容历史 com.stick.yys-tauri-smoke 的注册表厂商键：恢复旧安装目录与安装前卸载两处均支持回退读取。 */
  template = replaceExactCount(
    template,
    'ReadRegStr $4 SHCTX "${MANUPRODUCTKEY}" ""',
    '!insertmacro ZaijiReadPrevInstallLocation',
    2,
  );
  /** 旧安装目录末尾为 \崽记 时在恢复阶段自动切换为同级英文目录 \Zaiji，避免存量升级继续留在中文路径。 */
  template = replaceOnce(
    template,
    'Function RestorePreviousInstallLocation\n' +
      '  !insertmacro ZaijiReadPrevInstallLocation\n' +
      '  StrCmp $4 "" +2 0\n' +
      '    StrCpy $INSTDIR $4\n' +
      'FunctionEnd',
    'Function RestorePreviousInstallLocation\n' +
      '  !insertmacro ZaijiReadPrevInstallLocation\n' +
      '  !insertmacro ZaijiApplyRestoredInstallLocation\n' +
      'FunctionEnd',
  );
  template = replaceOnce(
    template,
    oldUninstallArgs,
    '      !insertmacro ZaijiAppendSafeOldUninstallArgs',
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
    '    Push "$APPDATA\\${BUNDLEID}"\n' +
      '    Call un.ZaijiSafeRmDirTree\n' +
      '    Push "$LOCALAPPDATA\\${BUNDLEID}"\n' +
      '    Call un.ZaijiSafeRmDirTree',
  );
  return replaceOnce(
    template,
    helperAnchor,
    '!insertmacro DEFINE_ZAIJI_SAFE_RMDIR_TREE ""\n' +
      '!insertmacro DEFINE_ZAIJI_SAFE_RMDIR_TREE "un."\n\n' +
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
