/** @file 验证 NSIS 方案 1B 特权隔离迁移、SetShellVarContext all 下 Roaming 阻断、子目录防联接与写锁探测回归。 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { prepareNsisTemplate } from '../tools/prepare-nsis-template.ts';

const hooksPath = resolve('src-tauri/windows/installer-hooks.nsh');
const upstreamTemplatePath = resolve('references/tauri-nsis-2.12.4/installer.nsi');
const makensisPath = join(process.env.LOCALAPPDATA ?? '', 'tauri', 'NSIS', 'makensis.exe');

function tryRun(cmd: string, args: string[]): void {
  try {
    execFileSync(cmd, args, { stdio: 'ignore' });
  } catch {
    // 忽略测试清理异常
  }
}

describe('NSIS 旧版标识兼容、特权隔离、路径绕过阻断与 PREINSTALL 宏展开安全回归', () => {
  it('prepareNsisTemplate 接入旧目录恢复与特权隔离卸载宏且无危险跨宏跳步', () => {
    const rendered = prepareNsisTemplate(readFileSync(upstreamTemplatePath, 'utf8'));
    const hooks = readFileSync(hooksPath, 'utf8');
    expect(rendered).toContain('!insertmacro ZaijiReadPrevInstallLocation');
    expect(rendered).toContain('!insertmacro ZaijiExecuteSafeOldUninstall');
    expect(hooks).not.toMatch(/IfFileExists[^\n]*\+2\s*\r?\n\s*!insertmacro\s+CheckIfAppIsRunning/);
  });

  it('真实 makensis.exe 验证缺少旧版 崽记.exe 时 NSIS_HOOK_PREINSTALL 不破坏堆栈且不误触发 CheckIfAppIsRunning', () => {
    if (!existsSync(makensisPath)) return;
    const workRoot = mkdtempSync(join(tmpdir(), 'zaiji-nsis-preinstall-'));
    const nsiPath = join(workRoot, 'verify-preinstall.nsi');
    const exePath = join(workRoot, 'verify-preinstall.exe');
    const reportPath = join(workRoot, 'report.txt');
    try {
      const script = [
        'Unicode true',
        'SetCompress off',
        'RequestExecutionLevel user',
        'SilentInstall silent',
        `OutFile "${exePath}"`,
        '!include LogicLib.nsh',
        '!define PRODUCTNAME "崽记测试占位"',
        '!define MAINBINARYNAME "Zaiji"',
        '!define MANUPRODUCTKEY "Software\\zaiji\\__zaiji_test_nonexistent__"',
        'Var CheckCalled',
        '!macro CheckIfAppIsRunning PATH NAME',
        '  Push "sentinel-1"',
        '  Push "sentinel-2"',
        '  StrCpy $CheckCalled "CALLED"',
        '  Pop $R9',
        '  Pop $R9',
        '!macroend',
        `!include "${hooksPath}"`,
        'Section',
        `  StrCpy $INSTDIR "${workRoot}"`,
        '  StrCpy $CheckCalled "SKIPPED"',
        '  Push "STACK_GUARD"',
        '  !insertmacro NSIS_HOOK_PREINSTALL',
        '  Pop $0',
        `  FileOpen $1 "${reportPath}" w`,
        '  FileWrite $1 "$CheckCalled|$0"',
        '  FileClose $1',
        'SectionEnd',
      ].join('\r\n');
      writeFileSync(nsiPath, `\uFEFF${script}`, 'utf8');
      execFileSync(makensisPath, ['/V2', nsiPath], { stdio: 'pipe', windowsHide: true });
      execFileSync(exePath, ['/S'], { stdio: 'pipe', windowsHide: true });
      expect(readFileSync(reportPath, 'utf8').trim()).toBe('SKIPPED|STACK_GUARD');
    } finally {
      rmSync(workRoot, { recursive: true, force: true });
    }
  }, 20_000);

  it('真实 makensis.exe 验证 SetShellVarContext all 下 Roaming 禁装、HKCU 特权迁移、8.3/0-ACE/联接/写锁探测', () => {
    if (!existsSync(makensisPath)) return;
    const workRoot = mkdtempSync(join(tmpdir(), 'zaiji-nsis-dirmigrate-'));
    const [nsiPath, exePath, reportPath] = ['test.nsi', 'test.exe', 'report.txt'].map((n) =>
      join(workRoot, n),
    );
    const plainFileZaiji = join(workRoot, 'PlainAsFile', 'Zaiji');
    const unmarkedNonEmptyZaiji = join(workRoot, 'UnmarkedDir', 'Zaiji');
    const emptyZaijiDir = join(workRoot, 'EmptyDir', 'Zaiji');
    const junctionTarget = join(workRoot, 'RealTarget');
    const junctionZaiji = join(workRoot, 'JuncParent', 'Zaiji');
    const deniedOuter = join(workRoot, 'DeniedOuter');
    const subdirJuncInst = join(workRoot, 'SubdirJuncInst');
    const roamingSub = join(process.env['APPDATA'] ?? 'C:\\Users\\Default\\AppData\\Roaming', 'P');
    try {
      for (const rel of [
        'PlainAsFile',
        'JuncParent',
        'DeniedOuter',
        'SubdirJuncInst',
        'ModelSlotBad\\pet-models\\shiranui\\animations.json',
      ]) {
        mkdirSync(join(workRoot, rel), { recursive: true });
      }
      for (const d of [unmarkedNonEmptyZaiji, emptyZaijiDir, junctionTarget]) {
        mkdirSync(d, { recursive: true });
      }
      writeFileSync(join(workRoot, 'dummy.txt'), 'x', 'utf8');
      writeFileSync(plainFileZaiji, 'not-a-directory', 'utf8');
      writeFileSync(join(unmarkedNonEmptyZaiji, 'unrelated.docx'), 'keep', 'utf8');
      writeFileSync(join(junctionTarget, 'Zaiji.exe'), 'fake', 'utf8');
      writeFileSync(join(subdirJuncInst, 'Zaiji.exe'), 'plain-exe', 'utf8');
      tryRun('cmd', ['/c', 'mklink', '/J', junctionZaiji, junctionTarget]);
      tryRun('cmd', ['/c', 'mklink', '/J', join(subdirJuncInst, 'readers'), junctionTarget]);
      execFileSync('icacls', [deniedOuter, '/inheritance:r'], { stdio: 'ignore' });
      const progData = process.env['ProgramData'] ?? 'C:\\ProgramData';
      const shortProgData = execFileSync('cmd', ['/c', `for %I in ("${progData}") do @echo %~sI`], {
        encoding: 'utf8',
      }).trim();

      const script = [
        'Unicode true',
        'SetCompress off',
        'RequestExecutionLevel user',
        'SilentInstall silent',
        `OutFile "${exePath}"`,
        '!include LogicLib.nsh',
        '!define INSTALLMODE "perMachine"',
        '!define PRODUCTNAME "崽记"',
        '!define INSTALLDIRNAME "Zaiji"',
        '!define MAINBINARYNAME "Zaiji"',
        '!define MANUPRODUCTKEY "Software\\zaiji\\__zaiji_test_nonexistent__"',
        `!include "${hooksPath}"`,
        'Section',
        '  SetShellVarContext all',
        `  FileOpen $R0 "${reportPath}" w`,
        '  StrCpy $INSTDIR "C:\\Default\\Zaiji"',
        '  StrCpy $ZaijiPrevFromHkcu 0',
        '  StrCpy $4 "E:\\崽记"',
        '  !insertmacro ZaijiApplyRestoredInstallLocation',
        '  FileWriteUTF16LE $R0 "case1=$INSTDIR|$ZaijiLegacyInstDir$\\r$\\n"',
        '  StrCpy $ZaijiPrevFromHkcu 1',
        '  StrCpy $4 "C:\\EvilUserWritable\\Zaiji"',
        '  !insertmacro ZaijiApplyRestoredInstallLocation',
        '  FileWriteUTF16LE $R0 "caseHkcu=$INSTDIR|$ZaijiLegacyInstDir$\\r$\\n"',
        '  StrCpy $4 "C:\\Users\\player\\Apps\\Zaiji"',
        '  !insertmacro ZaijiApplyRestoredInstallLocation',
        '  FileWriteUTF16LE $R0 "caseUserTree=$INSTDIR|$ZaijiLegacyInstDir$\\r$\\n"',
        '  StrCpy $INSTDIR "C:\\Fresh\\Zaiji"',
        '  StrCpy $4 "$WINDIR\\崽记"',
        '  !insertmacro ZaijiApplyRestoredInstallLocation',
        '  FileWriteUTF16LE $R0 "caseWin=$INSTDIR|$ZaijiLegacyInstDir$\\r$\\n"',
        '  StrCpy $8 "C:/Windows/EmptyDir"',
        '  !insertmacro ZaijiIsHardBlockedInstDir $8 $9',
        '  StrCpy $8 "C:\\Program Files\\..\\Windows"',
        '  !insertmacro ZaijiIsHardBlockedInstDir $8 $7',
        `  StrCpy $8 "${shortProgData}\\Sub"`,
        '  !insertmacro ZaijiIsHardBlockedInstDir $8 $6',
        `  StrCpy $8 "${join(deniedOuter, 'Zaiji')}"`,
        '  !insertmacro ZaijiIsHardBlockedInstDir $8 $5',
        `  StrCpy $8 "${roamingSub}"`,
        '  !insertmacro ZaijiIsHardBlockedInstDir $8 $4',
        '  FileWriteUTF16LE $R0 "bypasses=$9|$7|$6|$5|$4$\\r$\\n"',
        `  StrCpy $8 "${plainFileZaiji}"`,
        '  !insertmacro ZaijiIsHardBlockedInstDir $8 $9',
        `  StrCpy $8 "${junctionZaiji}"`,
        '  !insertmacro ZaijiIsHardBlockedInstDir $8 $6',
        `  !insertmacro ZaijiIsSafeZaijiAppDir "${unmarkedNonEmptyZaiji}" $5`,
        `  !insertmacro ZaijiIsSafeZaijiAppDir "${emptyZaijiDir}" $4`,
        `  !insertmacro ZaijiHasPlainZaijiMarkerFile "${emptyZaijiDir}" $3`,
        `  !insertmacro ZaijiIsRegularExeWriteLocked "${workRoot}\\dummy.txt" $2`,
        `  FileOpen $1 "${workRoot}\\dummy.txt" a`,
        `  !insertmacro ZaijiIsRegularExeWriteLocked "${workRoot}\\dummy.txt" $7`,
        '  FileClose $1',
        `  !insertmacro ZaijiVerifyBundleTargetsInInstDir "${subdirJuncInst}" $8`,
        `  !insertmacro ZaijiVerifyBundleTargetsInInstDir "${join(workRoot, 'ModelSlotBad')}" $1`,
        '  FileWriteUTF16LE $R0 "guards=$9|$6|$5|$4|$3|$2|$7|$8|$1$\\r$\\n"',
        '  FileClose $R0',
        'SectionEnd',
      ].join('\r\n');
      writeFileSync(nsiPath, `\uFEFF${script}`, 'utf8');
      execFileSync(makensisPath, ['/V2', nsiPath], { stdio: 'pipe', windowsHide: true });
      execFileSync(exePath, ['/S'], { stdio: 'pipe', windowsHide: true });
      const lines = readFileSync(reportPath, 'utf16le')
        .replace(/^\uFEFF/, '')
        .trim()
        .split(/\r?\n/);
      const pf64 =
        process.env['ProgramW6432'] ?? process.env['ProgramFiles'] ?? 'C:\\Program Files';
      expect(lines).toEqual([
        'case1=E:\\Zaiji|E:\\崽记',
        `caseHkcu=${pf64}\\Zaiji|C:\\EvilUserWritable\\Zaiji`,
        `caseUserTree=${pf64}\\Zaiji|C:\\Users\\player\\Apps\\Zaiji`,
        'caseWin=C:\\Fresh\\Zaiji|',
        'bypasses=1|1|1|1|1',
        'guards=1|1|0|1|0|0|1|1|1',
      ]);
    } finally {
      tryRun('cmd', ['/c', 'rmdir', join(subdirJuncInst, 'readers')]);
      tryRun('icacls', [deniedOuter, '/reset']);
      tryRun('cmd', ['/c', 'rmdir', junctionZaiji]);
      rmSync(workRoot, { recursive: true, force: true });
    }
  }, 25_000);
});
