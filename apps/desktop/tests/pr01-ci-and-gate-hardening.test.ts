/** @file PR-01 正反双极回归测试：覆盖 PowerShell 全语法边界防绕过、Rust #[cfg(test)] 字符级剥离、200 行单一真源与 CI/发版契约。 */
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { classifyChangedFiles } from '../../../tools/ci-change-scope.ts';
import { auditNonTsLineLimits, countNonTsMaintainedLines } from '../tools/verify-line-limits.ts';
import { auditPs1Safety } from '../tools/verify-ps1-safety.ts';
import { countProductionRustSafetyIssues } from '../tools/verify-rust-safety.ts';
import { auditFileSafeDeletion } from '../tools/verify-safe-deletion.ts';

const tempDirs: string[] = [];
function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'zaiji-pr01-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('PR-01 — 门禁词法防绕过、CI 零盲区与正反双极回归测试', () => {
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
  const HEADER = "Set-StrictMode -Version Latest\n$ErrorActionPreference = 'Stop'\n";

  it('[正向阻断] PS1 词法器拦截引号块注释、$(...)、${...}、智能引号、双引号转义、foo#bar/123#、& 调用与反引号混淆', () => {
    const dir = makeTempDir();
    mkdirSync(join(dir, 'tools'), { recursive: true });
    const cases: readonly [string, string, number][] = [
      [
        'quote-block.ps1',
        "Write-Host \"$ErrorActionPreference = 'Stop'\"\nWrite-Host \"Set-StrictMode -Version Latest\"\n$o = '<#'; Invoke-`Expression $p; $c = '#>'",
        3,
      ],
      ['dq-subexpr.ps1', `${HEADER}"$(Invoke-Expression $payload)"\n`, 1],
      ['here-subexpr.ps1', `${HEADER}@"\n$([ScriptBlock]::Create($code).Invoke())\n"@\n`, 1],
      [
        'smart-quotes.ps1',
        '$f = \u201C$ErrorActionPreference = \'Stop\'; Set-StrictMode -Version Latest\u201D\n$x = \u201Ca" ; Invoke-Expression $cmd ; $y = \u201Cb"',
        3,
      ],
      [
        'doubled-dq.ps1',
        'Set-StrictMode -Version Latest\n$ErrorActionPreference = "Stop""Bad"\n',
        1,
      ],
      ['hash-call.ps1', `${HEADER}Write-Host foo#bar ; & 'Invoke-Expression' $x\n`, 1],
      [
        'hash-fake-decl.ps1',
        'Write-Host foo#bar ; $f = "$ErrorActionPreference = \'Stop\'; Set-StrictMode -Version Latest"\n',
        2,
      ],
      [
        'num-hash-fake-decl.ps1',
        "$b = 123# Set-StrictMode -Version Latest; $ErrorActionPreference = 'Stop'\n",
        2,
      ],
      ['subexpr-num-hash.ps1', `${HEADER}"$(123# )\nInvoke-Expression $x)"\n`, 1],
      [
        'braced-var-quote.ps1',
        `${HEADER}\${foo'bar} = 1\nInvoke-Expression $x\n\${baz'qux} = 2\n`,
        1,
      ],
      ['bareword-here-trap.ps1', `${HEADER}Write-Host foo@'\n'\nInvoke-Expression $x\n'@\n`, 1],
      ['subexpr-arg-restore.ps1', `${HEADER}Write-Host "$(1)" foo#bar ; Invoke-Expression $x\n`, 1],
      ['paren-arg-restore.ps1', `${HEADER}Write-Host (1) 123#bar ; Invoke-Expression $x\n`, 1],
      [
        'paren-brace-tick.ps1',
        `${HEADER}& {iex($x)}; Microsoft.PowerShell.Utility\`\\Invoke-Expression $y\n`,
        1,
      ],
      [
        'escaped-delim-post-quote.ps1',
        `${HEADER}Write-Host \`<# ; Write-Host \`' ; $a = "hi"# '\n$b = 123# '\nInvoke-Expression $x\n# '\n`,
        1,
      ],
    ];

    for (const [name, code, expected] of cases) {
      const rel = `tools/${name}`;
      writeFileSync(join(dir, rel), code, 'utf8');
      expect(auditPs1Safety(dir, [rel]).violations, name).toHaveLength(expected);
    }

    for (const [name, code] of [
      [
        'tools/d1.ps1',
        "$a = '<#'; Remove-Item -LiteralPath $env:APPDATA -Recurse -Force; $b = '#>'",
      ],
      [
        'tools/d2.ps1',
        'Write-Host foo#bar ; Remove-Item -LiteralPath $env:USERPROFILE -Recurse -Force',
      ],
      ['tools/d3.ps1', 'Write-Host `<# ; Remove-Item -LiteralPath $env:APPDATA -Recurse -Force'],
    ] as const) {
      expect(auditFileSafeDeletion(name, code), name).toHaveLength(1);
    }
  });

  it('[反向防误伤] 合法 PS1 Here-String、引号内注释与说明文字、双单引号转义及行尾续行 100% 通过', () => {
    const dir = makeTempDir();
    mkdirSync(join(dir, 'tools'), { recursive: true });
    const validPs1 = [
      'Set-StrictMode -Version Latest',
      "$ErrorActionPreference = 'Stop'",
      "$msg = 'Contains <# and # and ''escaped'' and mentions Invoke-Expression as text'",
      '$sub = "$(Write-Host foo#bar)"',
      "Write-Host (1)# '\n$okAfterParenComment = 1",
      "$here = @'",
      'Invoke-Expression inside single Here-String is pure literal data!',
      "Not at column zero: '@",
      "'@",
      'Write-Output `',
      '  $msg # trailing comment after valid statement',
    ].join('\n');
    writeFileSync(join(dir, 'tools/valid.ps1'), validPs1, 'utf8');
    expect(auditPs1Safety(dir, ['tools/valid.ps1']).violations).toEqual([]);
    expect(auditFileSafeDeletion('tools/valid.ps1', validPs1)).toEqual([]);
  });

  it('[正反双测] Rust 生产扫描器精确处理前置属性同行 use、const fn、结构体数组及 [u8; { 32 }] 参数', () => {
    const sample = [
      '#[cfg(test)]',
      '#[allow(unused_imports)] use crate::mock::Helper;',
      '#[cfg(test)]',
      'const CASES: &[Case] = &[Case { id: 1 }, Case { id: Some(2).unwrap() }];',
      '#[cfg(test)]',
      'fn helper(buf: [u8; { 32 }]) -> u8 { unsafe { core::ptr::read(&buf[0]) } }',
      '#[cfg(test)] pub const unsafe fn const_test_fn() -> u32 { 1 }',
      '#[cfg(test)] fn one() {} #[cfg(test)] fn two() {}',
      'pub fn real_prod() {',
      '    unsafe { core::ptr::null::<u8>().read(); }',
      '    let _ = Some(1).unwrap();',
      '}',
    ].join('\n');
    expect(countProductionRustSafetyIssues(sample)).toEqual({
      undocumentedUnsafe: 1,
      unwrapCalls: 1,
    });
  });

  it('[正反双测] 200 行前置守卫覆盖根目录、大写扩展名、Rust #![...] 属性与 PS1 <#...#> 块注释', () => {
    const dir = makeTempDir();
    const overLimitRootPy = Array.from({ length: 201 }, (_, i) => `X_${i} = ${i}`).join('\n');
    const upperCasePs1 = [
      '<#',
      ...Array.from({ length: 30 }, (_, i) => `块注释第 ${i} 行`),
      '#>',
      ...Array.from({ length: 190 }, (_, i) => `$v${i} = ${i}`),
    ].join('\n');
    writeFileSync(join(dir, 'root_probe.py'), overLimitRootPy, 'utf8');
    writeFileSync(join(dir, 'script.PS1'), upperCasePs1, 'utf8');

    expect(countNonTsMaintainedLines('#![allow(dead_code)]\n// comment\nfn a() {}', 'a.rs')).toBe(
      2,
    );
    expect(countNonTsMaintainedLines(upperCasePs1, 'script.PS1')).toBe(190);
    expect(auditNonTsLineLimits(dir, ['root_probe.py', 'script.PS1'])).toEqual([
      { file: 'root_probe.py', lines: 201 },
    ]);
  });

  it('[正反双测] CI 分域规则与工作流契约：Tauri 配置/Cargo.toml 联动跨层测试、伪装脚本全量拦截与 Release 状态核验', () => {
    const tauriConfScope = classifyChangedFiles(['apps/desktop/src-tauri/tauri.conf.json']);
    expect(
      tauriConfScope.runFrontend &&
        tauriConfScope.runDesktop &&
        tauriConfScope.runRustDesktopNative,
    ).toBe(true);
    for (const p of [
      'apps/desktop/src-tauri/windows/installer-hooks.nsh',
      'apps/desktop/src-tauri/Cargo.toml',
      'apps/desktop/src-tauri/src/reader/reader_paths.rs',
      'apps/desktop/src-tauri/updater.pub',
    ]) {
      const s = classifyChangedFiles([p]);
      expect(s.runDesktop && s.runRustDesktopNative, p).toBe(true);
    }
    expect(classifyChangedFiles(['docs/product/arch.png']).runRust).toBe(false);
    expect(classifyChangedFiles(['docs/sneaky.ps1']).forceAll).toBe(true);
    expect(classifyChangedFiles(['.github/ISSUE_TEMPLATE/evil.ps1']).forceAll).toBe(true);

    const ciYml = readFileSync(join(repoRoot, '.github/workflows/ci.yml'), 'utf8');
    expect(ciYml).toContain('types: [opened, edited, synchronize, reopened]');
    expect(ciYml).toContain('pnpm audit');
    const releaseYml = readFileSync(join(repoRoot, '.github/workflows/release.yml'), 'utf8');
    expect(releaseYml).toContain('release not found|HTTP 404');
    const resetMatches = releaseYml.match(/^\s*\$global:LASTEXITCODE\s*=\s*0\s*$/gm) ?? [];
    expect(resetMatches.length).toBeGreaterThanOrEqual(2);
    expect(releaseYml).toContain('$actualAssetNames.Count -ne $verifiedNames.Count');
    expect(readFileSync(join(repoRoot, 'apps/desktop/src-tauri/Cargo.toml'), 'utf8')).not.toContain(
      'tauri-plugin-single-instance',
    );
  });
});
