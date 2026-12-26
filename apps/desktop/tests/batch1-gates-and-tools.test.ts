/** @file 批次 1 静态安全门禁防绕过对抗单测：覆盖 Rust 词法剥离、安全删除局部窗口、PS1 去注释与配置 AST。 */
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { auditConfigInvariants } from '../tools/verify-config-invariants.ts';
import { auditPs1Safety } from '../tools/verify-ps1-safety.ts';
import {
  countProductionRustSafetyIssues,
  isProductionRustSource,
} from '../tools/verify-rust-safety.ts';
import { auditFileSafeDeletion } from '../tools/verify-safe-deletion.ts';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'zaiji-b1-gates-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('批次 1 静态门禁防绕过对抗测试', () => {
  it('verify-rust-safety 不因顶部 #[cfg(test)]、原始字符串、Unicode 字符或 URL 字符串致盲', () => {
    expect(isProductionRustSource('crates/live-reader/bridge-runtime.rs')).toBe(true);
    expect(isProductionRustSource('crates/live-reader/mock/src/main.rs')).toBe(false);

    const trickyRust = [
      '#[cfg(test)]',
      "fn stub() -> (&'static str, char) { (r#\"unbalanced { brace\"#, '\\u{7FFF}') }",
      '/* 多行块注释内含 } 与 #[cfg(test)] */',
      'pub fn prod() {',
      '  let _url = "https://example.com"; let _ = Some(1).unwrap();',
      '  let _fp: unsafe extern "system" fn() -> i32;',
      '  unsafe',
      '  { let _ = 1; }',
      '}',
      'pub unsafe extern "system" fn raw_cb() {}',
    ].join('\n');

    expect(countProductionRustSafetyIssues(trickyRust)).toEqual({
      undocumentedUnsafe: 2,
      unwrapCalls: 1,
    });
  });

  it('verify-safe-deletion 拦截远距 Resolve-Path 豁免、块注释前缀、.NET 递归删除与 .cjs 脚本', () => {
    const distantPs1 = [
      '$root = (Resolve-Path $PSScriptRoot).Path',
      ...Array.from({ length: 20 }, (_, i) => `Write-Host "step ${i}"`),
      'Remove-Item -LiteralPath $unknownDir -Rec -Force',
    ].join('\n');
    expect(auditFileSafeDeletion('tools/distant.ps1', distantPs1)).toHaveLength(1);
    expect(
      auditFileSafeDeletion('tools/dotnet.ps1', '[System.IO.Directory]::Delete($dir, $true)'),
    ).toHaveLength(1);
    expect(
      auditFileSafeDeletion(
        'apps/desktop/src-tauri/src/sneaky.rs',
        '/* bypass */ std::fs::remove_dir_all(dir);',
      ),
    ).toHaveLength(1);
    expect(
      auditFileSafeDeletion(
        'probes/resource-probe/bad.cjs',
        '/* comment */ fs.rm(process.env.APPDATA + "/x", { recursive: true });',
      ),
    ).toHaveLength(1);
  });

  it('verify-ps1-safety 覆盖子目录、剥离注释伪造声明并阻断 [ScriptBlock]::Create', () => {
    const dir = makeTempDir();
    mkdirSync(join(dir, 'crates/live-reader/tests'), { recursive: true });
    writeFileSync(
      join(dir, 'crates/live-reader/tests/fake.ps1'),
      "# Set-StrictMode -Version Latest\n<# $ErrorActionPreference = 'Stop' #>\n[ScriptBlock]::Create('whoami')\n",
    );
    const res = auditPs1Safety(dir, ['crates/live-reader/tests/fake.ps1']);
    expect(res.scanned).toBe(1);
    expect(res.violations).toHaveLength(3);
  });

  it('verify-config-invariants 拦截 target 依赖表引入 tauri 与注释伪造 optimizeDeps.exclude', () => {
    const dir = makeTempDir();
    mkdirSync(join(dir, 'apps/desktop/src-tauri'), { recursive: true });
    mkdirSync(join(dir, 'crates/multi-launch'), { recursive: true });
    writeFileSync(
      join(dir, 'apps/desktop/src-tauri/tauri.conf.json'),
      JSON.stringify({
        identifier: 'com.zaiji.desktop',
        mainBinaryName: 'Zaiji',
        productName: '崽记',
      }),
    );
    writeFileSync(
      join(dir, 'apps/desktop/vite.config.ts'),
      "// optimizeDeps: { exclude: ['@zaiji/logger', '@zaiji/ui', '@zaiji/game-assets', '@zaiji/stage3d'] }\nexport default {};\n",
    );
    writeFileSync(
      join(dir, 'crates/multi-launch/Cargo.toml'),
      '[package]\nname = "ml"\n[target.\'cfg(windows)\'.dependencies]\ntauri = "2"\n',
    );
    mkdirSync(join(dir, 'apps/desktop/src-tauri/capabilities'), { recursive: true });
    writeFileSync(
      join(dir, 'apps/desktop/src-tauri/capabilities/default.json'),
      JSON.stringify({ permissions: ['core:default', 'opener:default'] }),
    );
    const violations = auditConfigInvariants(dir, [
      'apps/desktop/src-tauri/capabilities/default.json',
    ]);
    expect(violations.some((v) => v.file.endsWith('vite.config.ts'))).toBe(true);
    expect(violations.some((v) => v.file.endsWith('Cargo.toml'))).toBe(true);
    expect(violations.some((v) => v.file.endsWith('capabilities/default.json'))).toBe(true);
  });

  it('CI 与 Release 工作流钉死 40 位 Action SHA、最小权限并在无检出草稿发布中显式绑定 GH_REPO', () => {
    const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
    for (const rel of ['.github/workflows/ci.yml', '.github/workflows/release.yml']) {
      const text = readFileSync(join(repoRoot, rel), 'utf8');
      const usesLines = [...text.matchAll(/^\s*-?\s*uses:\s*([^\s#]+)/gm)].map((m) => m[1]!);
      expect(usesLines.length).toBeGreaterThan(0);
      for (const actionRef of usesLines) {
        expect(actionRef).toMatch(/^[^@]+@[0-9a-f]{40}$/);
      }
    }
    const releaseYml = readFileSync(join(repoRoot, '.github/workflows/release.yml'), 'utf8');
    expect(releaseYml).not.toContain('actions/cache@');
    const publishSection = releaseYml.slice(releaseYml.indexOf('publish-draft:'));
    expect(publishSection).toContain('GH_REPO: ${{ github.repository }}');
    expect(publishSection).toContain('update-manifest.json');
  });

  it('CI detect-and-guard 预检脚本传递导入闭包仅依赖 node:* 内置模块（无需 pnpm install 即可冷跑）', () => {
    const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
    const queue = [
      join(repoRoot, 'tools/ci-change-scope.ts'),
      join(repoRoot, 'tools/verify-commit-msg.ts'),
      join(repoRoot, 'apps/desktop/tools/verify-monorepo.ts'),
    ];
    const visited = new Set<string>();
    const importRe = /(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/g;

    while (queue.length > 0) {
      const current = queue.pop()!;
      if (visited.has(current)) continue;
      visited.add(current);
      const src = readFileSync(current, 'utf8');
      for (const match of src.matchAll(importRe)) {
        const spec = match[1]!;
        if (spec.startsWith('node:')) continue;
        expect(spec.startsWith('.'), `${current} 严禁在预检闭包中导入第三方包 ${spec}`).toBe(true);
        queue.push(resolve(dirname(current), spec));
      }
    }
    expect(visited.size).toBeGreaterThanOrEqual(12);
  });
});
