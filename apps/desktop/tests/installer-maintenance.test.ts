/** @file 验证升级维护页的模板接入点、perMachine 特权源隔离卸载与计划任务清理契约。 */
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { prepareNsisTemplate } from '../tools/prepare-nsis-template';

/** upstream 使用封装时实际读取的原始模板。 */
const upstream = readFileSync(
  new URL('../references/tauri-nsis-2.12.4/installer.nsi', import.meta.url),
  'utf8',
);

it('在维护页显示、被动安装、英文默认安装目录与特权隔离旧卸载分支接入升级保护', () => {
  /** template 必须在判断安装模式前确定默认操作，离页时读取选择，且默认安装目录为英文 Zaiji。 */
  const template = prepareNsisTemplate(upstream);
  expect(template).toContain('!define INSTALLDIRNAME "Zaiji"');
  expect(template).toContain('!define PLACEHOLDER_INSTALL_DIR "placeholder\\${INSTALLDIRNAME}"');
  expect(template).toContain('!define MULTIUSER_INSTALLMODE_INSTDIR "${INSTALLDIRNAME}"');
  expect(template).toContain('StrCpy $INSTDIR "$LOCALAPPDATA\\${INSTALLDIRNAME}"');
  expect(template).toContain('StrCpy $INSTDIR "$PROGRAMFILES64\\${INSTALLDIRNAME}"');
  expect(template).not.toContain('"$LOCALAPPDATA\\${PRODUCTNAME}"');
  expect(template).not.toContain('"$PROGRAMFILES64\\${PRODUCTNAME}"');
  expect(template).toContain(
    '  !insertmacro ZaijiChooseDefaultMaintenanceOption\n\n  ${If} $PassiveMode = 1\n    Call PageLeaveReinstall',
  );
  expect(template).toContain(
    'Function PageLeaveReinstall\n  !insertmacro ZaijiReadMaintenanceOption',
  );
  expect(template).toContain('    !insertmacro ZaijiFocusMaintenanceOption\n    nsDialogs::Show');
  expect(template).toContain('  reinst_uninstall:\n    HideWindow');
  expect(template).toContain(
    '    ${Else}\n' +
      '      !insertmacro ZaijiPrepareSafeOldUninstall\n' +
      '      !insertmacro ZaijiAppendSafeOldUninstallArgs\n' +
      '      !insertmacro ZaijiExecuteSafeOldUninstall\n' +
      '    ${EndIf}',
  );
  expect(template).toContain('  !insertmacro ZaijiCheckMainBinaryRunningInstall');
  expect(template).toContain('  !insertmacro un.ZaijiCheckMainBinaryRunningUninstall');
  expect(template).not.toContain('CheckIfAppIsRunning "$INSTDIR\\${MAINBINARYNAME}.exe"');
  expect(template).toContain(
    '{{#each language_files}}\n  !include "{{this}}"\n{{/each}}\n!insertmacro ZaijiOverrideZhCnStrings',
  );
});

it('维护页升级默认第二项直接覆盖安装，且严禁管理员安装器 ExecWait 执行 HKCU UninstallString', () => {
  /** hooks 为实际并入模板的维护宏，仅升级页预选直接覆盖安装，其余分支保持第一项。 */
  const hooks = readFileSync(
    new URL('../src-tauri/windows/installer-hooks.nsh', import.meta.url),
    'utf8',
  );
  expect(hooks).toContain(
    '  ${If} $ReinstallPageCheck == ""\n' +
      '  ${AndIf} $WixMode <> 1\n' +
      '    ${If} $R0 = 1\n' +
      '      StrCpy $ReinstallPageCheck 2\n' +
      '    ${Else}\n' +
      '      StrCpy $ReinstallPageCheck 1\n' +
      '    ${EndIf}\n' +
      '  ${EndIf}',
  );
  expect(hooks).toContain('ExecWait \'"$4\\uninstall.exe" /UPDATE /P _?=$4\' $0');
  expect(hooks).not.toContain('ReadRegStr $R1 HKCU "${UNINSTKEY}" "UninstallString"\n  StrCpy $R1');
  expect(hooks).not.toContain('SetFileAttributesW');
  expect(hooks).not.toContain('nsExec::ExecToStack');
  expect(hooks).toContain('!macro ZaijiRemoveAutostartTask');
  expect(hooks).toContain('!macro ZaijiWaitExeExitIfUpdating');
  const tauriConf = JSON.parse(
    readFileSync(new URL('../src-tauri/tauri.conf.json', import.meta.url), 'utf8'),
  ) as { bundle?: { windows?: { nsis?: { installMode?: string } } } };
  const testConf = JSON.parse(
    readFileSync(new URL('../src-tauri/tauri.test.conf.json', import.meta.url), 'utf8'),
  ) as { bundle?: { windows?: { nsis?: { installMode?: string } } } };
  expect(tauriConf.bundle?.windows?.nsis?.installMode).toBe('perMachine');
  expect(testConf.bundle?.windows?.nsis?.installMode).toBe('perMachine');
});

it('安装后清理旧读取组件，且绝不删除当前使用的组件', () => {
  /** hooks 为并入模板的维护脚本；paths 为客户端实际使用的组件文件名来源。 */
  const hooks = readFileSync(
    new URL('../src-tauri/windows/installer-hooks.nsh', import.meta.url),
    'utf8',
  );
  const paths = readFileSync(
    new URL('../src-tauri/src/reader/reader_paths.rs', import.meta.url),
    'utf8',
  );
  /** removed 是安装后删除的文件名，current 是客户端当前引用的全部读取组件。 */
  const removed = [...hooks.matchAll(/^\s*Delete "\$INSTDIR\\readers\\([^"]+)"/gm)].map(
    (m) => m[1],
  );
  const current = [...paths.matchAll(/"(zaiji_[a-z_]+_v\d+\.dll|zaiji-live-launcher\.exe)"/g)].map(
    (m) => m[1],
  );
  expect(hooks).toContain('!macro NSIS_HOOK_POSTINSTALL');
  expect(removed).toEqual([
    'yys_identity_agent_v5.dll',
    'yys_live_agent_v48.dll',
    'yys_live_agent_v50.dll',
    'yys_identity_agent_v6.dll',
    'yys_location_agent_v1.dll',
    'yys-live-launcher.exe',
    'zaiji_live_agent_v50.dll',
    'zaiji_identity_agent_v6.dll',
  ]);
  expect(current.length).toBeGreaterThanOrEqual(4);
  for (const name of removed) expect(current).not.toContain(name);
});

it('上游维护页定位失效时拒绝生成模板', () => {
  expect(() =>
    prepareNsisTemplate(upstream.replace('    Call PageLeaveReinstall', '    Call ChangedPage')),
  ).toThrow('NSIS 模板定位失败');
});
