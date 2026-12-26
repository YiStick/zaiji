/** @file 验证批次 7 H-04a/H-04b：WebView2 私密引号执行与 Win32 OneDrive/名代理重解析标签精确分类。 */
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
  mkdirSync,
  rmdirSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { prepareNsisTemplate } from '../tools/prepare-nsis-template.ts';

const hooksPath = resolve('src-tauri/windows/installer-hooks.nsh');
const upstreamPath = resolve('references/tauri-nsis-2.12.4/installer.nsi');
const makensisPath = join(process.env.LOCALAPPDATA ?? '', 'tauri', 'NSIS', 'makensis.exe');

/** 编译并静默执行一段 UTF-8 BOM NSIS 测试脚本。 */
function runNsisScript(workRoot: string, name: string, lines: readonly string[]): void {
  const nsiPath = join(workRoot, `${name}.nsi`);
  const exePath = join(workRoot, `${name}.exe`);
  const full = [
    'Unicode true',
    'SetCompress off',
    'RequestExecutionLevel user',
    'SilentInstall silent',
    `OutFile "${exePath}"`,
    ...lines,
  ].join('\r\n');
  writeFileSync(nsiPath, `\uFEFF${full}`, 'utf8');
  execFileSync(makensisPath, ['/V2', nsiPath], { stdio: 'pipe', windowsHide: true });
  execFileSync(exePath, ['/S'], { stdio: 'pipe', windowsHide: true });
}

describe('批次 7 H-04a & H-04b NSIS 安全回归', () => {
  it('H-04a: WebView2 启用 embedBootstrapper 且模板强制走私密 $PLUGINSDIR 与双引号执行', () => {
    const tauriConf = JSON.parse(readFileSync(resolve('src-tauri/tauri.conf.json'), 'utf8')) as {
      bundle?: { windows?: { webviewInstallMode?: { type?: string } } };
    };
    const testConf = JSON.parse(
      readFileSync(resolve('src-tauri/tauri.test.conf.json'), 'utf8'),
    ) as { bundle?: { windows?: { webviewInstallMode?: { type?: string } } } };
    expect(tauriConf.bundle?.windows?.webviewInstallMode?.type).toBe('embedBootstrapper');
    expect(testConf.bundle?.windows?.webviewInstallMode?.type).toBe('embedBootstrapper');

    const upstream = readFileSync(upstreamPath, 'utf8');
    const rendered = prepareNsisTemplate(upstream);
    expect(rendered).toContain('      InitPluginsDir\n      !if "${INSTALLWEBVIEW2MODE}"');
    expect(rendered).toContain('"$PLUGINSDIR\\MicrosoftEdgeWebview2Setup.exe"');
    expect(rendered).toContain('"$PLUGINSDIR\\MicrosoftEdgeWebView2RuntimeInstaller.exe"');
    expect(rendered).toContain('ExecWait `"$6" ${WEBVIEW2INSTALLERARGS} /install` $1');
    expect(rendered).toContain('        Delete "$6"');
    expect(rendered).not.toContain('$TEMP\\MicrosoftEdgeWebview2Setup.exe');
    expect(rendered).not.toContain('$TEMP\\MicrosoftEdgeWebView2RuntimeInstaller.exe');
    expect(rendered).not.toContain('ExecWait "$6 ');

    expect(() =>
      prepareNsisTemplate(
        upstream.replace(
          'ExecWait "$6 ${WEBVIEW2INSTALLERARGS} /install" $1',
          'ExecWait "$7 ${WEBVIEW2INSTALLERARGS} /install" $1',
        ),
      ),
    ).toThrow('NSIS 模板定位失败');
  });

  it('H-04b: 真实 makensis 验证 FindFirstFileW 偏移 36 与重解析标签精确区分联接、OneDrive 云文件与未知标签', () => {
    if (!existsSync(makensisPath)) return;
    const workRoot = mkdtempSync(join(tmpdir(), 'zaiji-nsis-reparse-tag-'));
    const realTarget = join(workRoot, 'target-dir');
    const realJunction = join(workRoot, 'real-junction');
    const reportPath = join(workRoot, 'tags.txt');
    try {
      mkdirSync(realTarget, { recursive: true });
      symlinkSync(realTarget, realJunction, 'junction');
      const cases = [
        ['junction', 0xa0000003 | 0, '1'],
        ['symlink', 0xa000000c | 0, '1'],
        ['cloud', 0x8000001a | 0, '2'],
        ['wci1', 0x80000021 | 0, '2'],
        ['cloud0', 0x9000001a | 0, '2'],
        ['cloud3', 0x9000301a | 0, '2'],
        ['cloudf', 0x9000f01a | 0, '2'],
        ['dedup', 0x80000013 | 0, '0'],
        ['wof', 0x80000017 | 0, '0'],
        ['custom', 0x00001234 | 0, '0'],
      ] as const;
      runNsisScript(workRoot, 'verify-tags', [
        '!include LogicLib.nsh',
        `!include "${hooksPath}"`,
        'Section',
        `  FileOpen $R0 "${reportPath}" w`,
        '  System::Alloc 608',
        '  Pop $5',
        `  System::Call 'kernel32::FindFirstFileW(w "${realJunction}", p r5) p .r6'`,
        '  IntOp $7 $5 + 36',
        '  System::Call "*$7(i .r7)"',
        '  System::Call "kernel32::FindClose(p r6)"',
        '  !insertmacro ZaijiClassifyReparseTag $7 $8',
        '  FileWrite $R0 "realJunction=$8;"',
        ...cases.flatMap(([label, signedVal]) => [
          `  System::Call '*$5(i ${signedVal})'`,
          '  System::Call "*$5(i .r7)"',
          '  !insertmacro ZaijiClassifyReparseTag $7 $8',
          `  FileWrite $R0 "${label}=$8;"`,
        ]),
        '  System::Free $5',
        '  FileClose $R0',
        'SectionEnd',
      ]);
      const expected =
        'realJunction=1;' + cases.map(([label, , kind]) => `${label}=${kind};`).join('');
      expect(readFileSync(reportPath, 'utf8')).toBe(expected);
    } finally {
      if (existsSync(realJunction)) rmdirSync(realJunction);
      rmSync(workRoot, { recursive: true, force: true });
    }
  }, 20_000);
});
