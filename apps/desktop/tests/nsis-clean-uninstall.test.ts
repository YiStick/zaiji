/** @file 验证 NSIS 卸载复选框按需删数据契约、旧版卸载前置护盾与零递归 RMDir 模板注入。 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';
import { prepareNsisTemplate } from '../tools/prepare-nsis-template';

/** upstream 为当前锁定的官方 Tauri NSIS 原始模板原文。 */
const upstream = readFileSync(
  new URL('../references/tauri-nsis-2.12.4/installer.nsi', import.meta.url),
  'utf8',
);
/** hooks 为随安装包编译的 NSIS 自定义安装与卸载钩子原文。 */
const hooks = readFileSync(resolve('src-tauri/windows/installer-hooks.nsh'), 'utf8');
/** unsafeRmDirPattern 匹配任意带 /r 递归标志的 RMDir，允许非递归 RMDir /REBOOTOK。 */
const unsafeRmDirPattern = /rmdir(?:\s+\/rebootok)*\s+\/r\b/gi;

/**
 * 统计精确字面片段在脚本文本中的出现次数。
 * @param text 待检索的完整脚本文本。
 * @param needle 需要精确匹配的宏调用或语句片段。
 * @returns 命中次数。
 */
function countOccurrences(text: string, needle: string): number {
  return text.split(needle).length - 1;
}

it('模板生成精准注入维护页与前置摘联接护盾，清零上游 RmDir /r 且不强制勾选删数据', () => {
  /** template 为经 prepareNsisTemplate 加工后的真实 NSIS 模板。 */
  const template = prepareNsisTemplate(upstream);
  const expectedOnce = [
    '!insertmacro ZaijiChooseDefaultMaintenanceOption',
    '!insertmacro ZaijiReadMaintenanceOption',
    '!insertmacro ZaijiFocusMaintenanceOption',
    '!insertmacro ZaijiPrepareSafeOldUninstall',
    '!insertmacro ZaijiAppendSafeOldUninstallArgs',
    '!insertmacro ZaijiExecuteSafeOldUninstall',
    '!insertmacro ZaijiCheckReinstallUninstallResidual',
    '!insertmacro ZaijiPurgeAfterReinstallUninstall',
    '!insertmacro ZaijiOverrideZhCnStrings',
    '!insertmacro NSIS_HOOK_POSTUNINSTALL',
    '!insertmacro DEFINE_ZAIJI_SAFE_RMDIR_TREE ""',
    '!insertmacro DEFINE_ZAIJI_SAFE_RMDIR_TREE "un."',
    '!insertmacro DEFINE_ZAIJI_DIRECTORY_PAGE_LEAVE',
    '!define MUI_PAGE_CUSTOMFUNCTION_LEAVE ZaijiDirectoryPageLeave',
  ];

  for (const item of expectedOnce) {
    expect(countOccurrences(template, item), `模板片段 ${item} 应精准出现 1 次`).toBe(1);
  }
  expect(template).not.toContain('ZaijiInitUninstallConfirm');
  expect(template).not.toContain('ZaijiForceUninstallDeleteData');
  expect(template.match(unsafeRmDirPattern) ?? []).toHaveLength(0);
  expect(countOccurrences(template, '!insertmacro ZaijiReadPrevInstallLocation')).toBe(1);
  expect(template).toContain(
    '    ${Else}\n' +
      '      !insertmacro ZaijiPrepareSafeOldUninstall\n' +
      '      !insertmacro ZaijiAppendSafeOldUninstallArgs\n' +
      '      !insertmacro ZaijiExecuteSafeOldUninstall\n' +
      '    ${EndIf}',
  );
  expect(template).toContain(
    '{{#each language_files}}\n  !include "{{this}}"\n{{/each}}\n!insertmacro ZaijiOverrideZhCnStrings',
  );
  expect(template).toContain(
    '    Push "$APPDATA\\${BUNDLEID}"\n' +
      '    Call un.ZaijiSafeRmDirTree\n' +
      '    Push "$LOCALAPPDATA\\${BUNDLEID}"\n' +
      '    Call un.ZaijiSafeRmDirTree',
  );
});

it('卸载与安全删除锚点任一漂移时拒绝生成模板', () => {
  expect(() =>
    prepareNsisTemplate(upstream.replace('      RMDir "$4"', '      RMDir "$5"')),
  ).toThrow('NSIS 模板定位失败');
  expect(() =>
    prepareNsisTemplate(
      upstream.replace(
        '      ReadRegStr $R1 SHCTX "${UNINSTKEY}" "UninstallString"',
        '      ReadRegStr $R2 SHCTX "${UNINSTKEY}" "UninstallString"',
      ),
    ),
  ).toThrow('NSIS 模板定位失败');
  expect(() =>
    prepareNsisTemplate(
      upstream.replace(
        '    RmDir /r "$APPDATA\\${BUNDLEID}"\n    RmDir /r "$LOCALAPPDATA\\${BUNDLEID}"',
        '    RmDir /r "$APPDATA\\changed"',
      ),
    ),
  ).toThrow('NSIS 模板定位失败');
  expect(() =>
    prepareNsisTemplate(
      upstream.replace(
        '      ${IfThen} $PassiveMode = 1 ${|} StrCpy $R1 "$R1 /P" ${|} ; append /P',
        '      ${IfThen} $PassiveMode = 1 ${|} StrCpy $R1 "$R1 /S" ${|} ; append /S',
      ),
    ),
  ).toThrow('NSIS 模板定位失败');
  expect(() =>
    prepareNsisTemplate(upstream.replace('  !include "{{this}}"', '  !include "changed/{{this}}"')),
  ).toThrow('NSIS 模板定位失败');
});

it('installer-hooks.nsh 默认覆盖升级、手选先卸强传 /UPDATE /P、仅勾选删数据且零 RMDir /r', () => {
  expect(hooks.match(unsafeRmDirPattern) ?? []).toHaveLength(0);
  const requiredSnippets = [
    'Var /GLOBAL ZaijiUnlinkOnly',
    '${If} $R0 = 1',
    'StrCpy $ReinstallPageCheck 2',
    '!macro ZaijiAppendSafeOldUninstallArgs',
    '!macro ZaijiExecuteSafeOldUninstall',
    'ExecWait \'"$4\\uninstall.exe" /UPDATE /P _?=$4\' $0',
    '!macro ZaijiOverrideZhCnStrings',
    '!macro DEFINE_ZAIJI_SAFE_RMDIR_TREE UN',
    'StrCpy $1 $0 "" -1',
    'StrLen $1 $0',
    'IntOp $2 $1 & 0x400',
    '!macro ZaijiPrepareSafeOldUninstall',
    'StrCpy $ZaijiUnlinkOnly 1',
    'StrCpy $ZaijiUnlinkOnly 0',
    '!macro ZaijiPurgeAppProgramFiles UN TARGET_DIR',
    '!macro ZaijiPurgeUserData UN',
    '$LOCALAPPDATA\\ZaijiRecoveryBackup\\${BUNDLEID}',
    '!insertmacro ZaijiPurgeAppProgramFiles "" "$4"',
    '!insertmacro ZaijiPurgeAppProgramFiles "un." "$INSTDIR"',
    '${If} $DeleteAppDataCheckboxState = 1',
    '!insertmacro ZaijiPurgeUserData "un."',
    'Delete "$INSTDIR\\崽记.exe"',
    'Delete "$INSTDIR\\yys-helper.exe"',
    '$APPDATA\\com.stick.yys-tauri-smoke',
    '$LOCALAPPDATA\\com.stick.yys-tauri-smoke',
  ];

  for (const snippet of requiredSnippets) {
    expect(hooks, `缺少关键安全清理指令：${snippet}`).toContain(snippet);
  }
  expect(hooks).not.toContain('\\resources"');
  expect(hooks).not.toContain('ZaijiInitUninstallConfirm');
  expect(hooks).not.toContain('ZaijiForceUninstallDeleteData');
  expect(hooks).not.toContain('ZaijiPurgeUserData ""');
});
