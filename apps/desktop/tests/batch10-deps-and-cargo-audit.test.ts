/** @file 批次 10 前后端依赖安全收敛（D-01）与 RustSec Cargo.lock 自动化审计门禁（D-02）回归单测。 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { auditPs1Safety } from '../tools/verify-ps1-safety.ts';
import { auditFileSafeDeletion } from '../tools/verify-safe-deletion.ts';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

describe('批次 10 依赖供应链安全收敛与 Cargo Audit 门禁核验', () => {
  it('D-01: pnpm-workspace.yaml 按主版本范围收敛安全补丁且前端直接依赖升级至无漏洞基线', () => {
    const workspaceYaml = readFileSync(join(repoRoot, 'pnpm-workspace.yaml'), 'utf8');
    expect(workspaceYaml).toContain("'cross-spawn@>=7.0.0 <7.1.1': '^7.1.1'");
    expect(workspaceYaml).toContain("'minimatch@>=11.0.0 <11.0.8': '^11.0.8'");
    expect(workspaceYaml).toContain("'parse5@>=8.0.0 <8.1.1': '^8.1.1'");
    expect(workspaceYaml).toContain("'semver@>=6.0.0 <6.3.2': '^6.3.2'");
    expect(workspaceYaml).toContain("'semver@>=7.0.0 <7.8.6': '^7.8.6'");
    expect(workspaceYaml).toContain("'vite@>=8.3.0 <8.3.7': '^8.3.7'");

    for (const rel of [
      'apps/desktop/package.json',
      'packages/ui/package.json',
      'packages/asset-extractor/package.json',
      'packages/game-assets/package.json',
    ]) {
      const pkg = JSON.parse(readFileSync(join(repoRoot, rel), 'utf8')) as {
        devDependencies?: Record<string, string>;
      };
      expect(pkg.devDependencies?.vite).toBe('^8.4.6');
    }

    const desktopPkg = JSON.parse(
      readFileSync(join(repoRoot, 'apps/desktop/package.json'), 'utf8'),
    ) as { devDependencies: Record<string, string> };
    expect(desktopPkg.devDependencies['@typescript-eslint/parser']).toBe('8.77.0');
    expect(desktopPkg.devDependencies['typescript-eslint']).toBe('^8.77.0');
  });

  it('D-02: Tauri 与核心 Rust 锁文件升级至安全补丁版本且消除 yanked serde 1.0.229', () => {
    const tauriToml = readFileSync(join(repoRoot, 'apps/desktop/src-tauri/Cargo.toml'), 'utf8');
    expect(tauriToml).toContain('ed25519-dalek = { version = "3"');
    expect(tauriToml).toContain(
      'zip = { version = "9.10", default-features = false, features = ["deflate-flate2"] }',
    );

    for (const lockRel of [
      'apps/desktop/src-tauri/Cargo.lock',
      'crates/live-reader/Cargo.lock',
      'crates/multi-launch/Cargo.lock',
    ]) {
      const lockText = readFileSync(join(repoRoot, lockRel), 'utf8');
      expect(lockText, `${lockRel} 不应残留存在漏洞的 serde_json 1.0.154`).not.toContain(
        'name = "serde_json"\nversion = "1.0.154"',
      );
      expect(lockText, `${lockRel} 不应残留已撤回的 serde 1.0.229`).not.toContain(
        'name = "serde"\nversion = "1.0.229"',
      );
    }
  });

  it('D-02: CI 工作流、环境检测与全量验收脚本闭合 cargo-audit 门禁并通过 PS1 安全基线', () => {
    const ciYml = readFileSync(join(repoRoot, '.github/workflows/ci.yml'), 'utf8');
    expect(ciYml).toContain(
      'uses: taiki-e/install-action@fa9a24974447b01f323a039fb99616ba813a2037',
    );
    expect(ciYml).toContain('tool: cargo-audit@0.23.0');
    expect(ciYml).toContain('pwsh -NoProfile -File tools/check-cargo-audit.ps1 -RequireOnline');

    const checkEnv = readFileSync(join(repoRoot, 'tools/check-env.ps1'), 'utf8');
    expect(checkEnv).toContain('cargo-audit');
    expect(checkEnv).toContain('cargo install cargo-audit --locked');

    const checkPs1 = readFileSync(join(repoRoot, 'tools/check.ps1'), 'utf8');
    expect(checkPs1).toContain('tools/check-cargo-audit.ps1');

    const auditScriptRel = 'tools/check-cargo-audit.ps1';
    const auditScriptSrc = readFileSync(join(repoRoot, auditScriptRel), 'utf8');
    const ps1Res = auditPs1Safety(repoRoot, [
      auditScriptRel,
      'tools/check-env.ps1',
      'tools/check.ps1',
    ]);
    expect(ps1Res.violations).toEqual([]);
    expect(auditFileSafeDeletion(auditScriptRel, auditScriptSrc)).toEqual([]);
  });
});
