/** @file 验证 NSIS 旧版标识迁移（Software\stick\崽记 回退）与 NSIS_HOOK_PREINSTALL 无堆栈破坏回归。 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { prepareNsisTemplate } from '../tools/prepare-nsis-template.ts';

const hooksPath = resolve('src-tauri/windows/installer-hooks.nsh');
const upstreamTemplatePath = resolve('references/tauri-nsis-2.12.4/installer.nsi');
const makensisPath = join(process.env.LOCALAPPDATA ?? '', 'tauri', 'NSIS', 'makensis.exe');

describe('NSIS 旧版标识兼容与 PREINSTALL 宏展开安全回归', () => {
  it('prepareNsisTemplate 在恢复旧目录与安装前卸载两处接入 ZaijiReadPrevInstallLocation 且无危险跨宏跳步', () => {
    const rendered = prepareNsisTemplate(readFileSync(upstreamTemplatePath, 'utf8'));
    const hooks = readFileSync(hooksPath, 'utf8');
    expect(rendered.split('!insertmacro ZaijiReadPrevInstallLocation').length - 1).toBe(2);
    expect(hooks).not.toMatch(/IfFileExists[^\n]*\+2\s*\r?\n\s*!insertmacro\s+CheckIfAppIsRunning/);
  });

  it('真实 makensis.exe 验证缺少旧版 崽记.exe 时 NSIS_HOOK_PREINSTALL 不破坏堆栈且不误触发 CheckIfAppIsRunning', () => {
    if (!existsSync(makensisPath)) {
      return;
    }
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

  it('真实 makensis.exe 验证旧中文目录 E:\\崽记 自动迁移为 E:\\Zaiji 且自定义目录保持不变', () => {
    if (!existsSync(makensisPath)) {
      return;
    }
    const workRoot = mkdtempSync(join(tmpdir(), 'zaiji-nsis-dirmigrate-'));
    const nsiPath = join(workRoot, 'verify-dirmigrate.nsi');
    const exePath = join(workRoot, 'verify-dirmigrate.exe');
    const reportPath = join(workRoot, 'report.txt');
    try {
      const script = [
        'Unicode true',
        'SetCompress off',
        'RequestExecutionLevel user',
        'SilentInstall silent',
        `OutFile "${exePath}"`,
        '!include LogicLib.nsh',
        '!define PRODUCTNAME "崽记"',
        '!define INSTALLDIRNAME "Zaiji"',
        '!define MAINBINARYNAME "Zaiji"',
        '!define MANUPRODUCTKEY "Software\\zaiji\\__zaiji_test_nonexistent__"',
        `!include "${hooksPath}"`,
        'Section',
        `  FileOpen $R0 "${reportPath}" w`,
        '  StrCpy $INSTDIR "C:\\Default\\Zaiji"',
        '  StrCpy $4 "E:\\崽记"',
        '  !insertmacro ZaijiApplyRestoredInstallLocation',
        '  FileWriteUTF16LE $R0 "case1=$INSTDIR|$ZaijiLegacyInstDir$\\r$\\n"',
        '  StrCpy $4 "E:\\崽记\\"',
        '  !insertmacro ZaijiApplyRestoredInstallLocation',
        '  FileWriteUTF16LE $R0 "case2=$INSTDIR|$ZaijiLegacyInstDir$\\r$\\n"',
        '  StrCpy $4 "C:\\Users\\player\\AppData\\Local\\崽记"',
        '  !insertmacro ZaijiApplyRestoredInstallLocation',
        '  FileWriteUTF16LE $R0 "case3=$INSTDIR|$ZaijiLegacyInstDir$\\r$\\n"',
        '  StrCpy $4 "D:\\CustomApps\\MyZaiji"',
        '  !insertmacro ZaijiApplyRestoredInstallLocation',
        '  FileWriteUTF16LE $R0 "case4=$INSTDIR|$ZaijiLegacyInstDir$\\r$\\n"',
        '  StrCpy $INSTDIR "C:\\Fresh\\Zaiji"',
        '  StrCpy $4 ""',
        '  !insertmacro ZaijiApplyRestoredInstallLocation',
        '  FileWriteUTF16LE $R0 "case5=$INSTDIR|$ZaijiLegacyInstDir$\\r$\\n"',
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
      expect(lines).toEqual([
        'case1=E:\\Zaiji|E:\\崽记',
        'case2=E:\\Zaiji|E:\\崽记',
        'case3=C:\\Users\\player\\AppData\\Local\\Zaiji|C:\\Users\\player\\AppData\\Local\\崽记',
        'case4=D:\\CustomApps\\MyZaiji|',
        'case5=C:\\Fresh\\Zaiji|',
      ]);
    } finally {
      rmSync(workRoot, { recursive: true, force: true });
    }
  }, 20_000);
});
