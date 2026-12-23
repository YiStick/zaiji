/** @file 验证新增 6 项可执行门禁（PS1 安全、配置/架构不变量、Rust 安全基线与 Commit 格式校验）。 */
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { validateCommitMessage } from '../../../tools/verify-commit-msg.ts';
import { auditConfigInvariants } from '../tools/verify-config-invariants.ts';
import { auditPs1Safety } from '../tools/verify-ps1-safety.ts';
import { auditRustSafety, countProductionRustSafetyIssues } from '../tools/verify-rust-safety.ts';

const tempDirs: string[] = [];

/** 创建隔离临时目录并在测试后安全清理。 */
function makeTempRepo(): string {
  const dir = mkdtempSync(join(tmpdir(), 'zaiji-gates-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('新增可执行门禁单元测试', () => {
  it('auditPs1Safety 阻断缺少 Stop、缺少 StrictMode 与 Invoke-Expression', () => {
    const dir = makeTempRepo();
    mkdirSync(join(dir, 'tools'), { recursive: true });
    writeFileSync(
      join(dir, 'tools/good.ps1'),
      "Set-StrictMode -Version Latest\n$ErrorActionPreference = 'Stop'\nWrite-Output 'ok'\n",
    );
    writeFileSync(join(dir, 'tools/bad.ps1'), "Invoke-Expression 'Get-Date'\n");

    const res = auditPs1Safety(dir, ['tools/good.ps1', 'tools/bad.ps1']);
    expect(res.scanned).toBe(2);
    expect(res.violations).toHaveLength(3);
    expect(res.violations.every((v) => v.file === 'tools/bad.ps1')).toBe(true);
  });

  it('auditConfigInvariants 捕获 Tauri 标识漂移、子包直引 react 与多开薄壳裸 Win32 调用', () => {
    const dir = makeTempRepo();
    mkdirSync(join(dir, 'apps/desktop/src-tauri/src/multi'), { recursive: true });
    mkdirSync(join(dir, 'packages/ui'), { recursive: true });
    mkdirSync(join(dir, 'crates/multi-launch'), { recursive: true });
    writeFileSync(
      join(dir, 'apps/desktop/src-tauri/tauri.conf.json'),
      JSON.stringify({ identifier: 'com.wrong.id', productName: 'Wrong' }),
    );
    writeFileSync(
      join(dir, 'apps/desktop/vite.config.ts'),
      "export default { optimizeDeps: { exclude: ['@zaiji/ui'] } };",
    );
    writeFileSync(
      join(dir, 'packages/ui/package.json'),
      JSON.stringify({ dependencies: { react: '^19', '@zaiji/logger': '^0.1.0' } }),
    );
    writeFileSync(
      join(dir, 'crates/multi-launch/Cargo.toml'),
      '[package]\nname = "x"\n[dependencies]\ntauri = "2"\n',
    );
    writeFileSync(
      join(dir, 'apps/desktop/src-tauri/src/multi/bad.rs'),
      'use windows_sys::Win32::Foundation::HWND;\n',
    );

    const violations = auditConfigInvariants(dir, [
      'packages/ui/package.json',
      'apps/desktop/src-tauri/src/multi/bad.rs',
    ]);
    expect(violations.length).toBeGreaterThanOrEqual(8);
  });

  it('auditRustSafety 识别生产代码未标注 SAFETY 的 unsafe 与裸 unwrap，豁免 #[cfg(test)]', () => {
    const safeSample = [
      '// SAFETY: 句柄已校验非空。',
      'unsafe { foo(); }',
      '#[cfg(test)]',
      'mod tests {',
      '  fn t() { Some(1).unwrap(); unsafe { bar(); } }',
      '}',
    ].join('\n');
    expect(countProductionRustSafetyIssues(safeSample)).toEqual({
      undocumentedUnsafe: 0,
      unwrapCalls: 0,
    });

    const dir = makeTempRepo();
    mkdirSync(join(dir, 'crates/multi-launch/src'), { recursive: true });
    writeFileSync(
      join(dir, 'crates/multi-launch/src/new_mod.rs'),
      'pub fn bad() { let _ = Some(1).unwrap(); unsafe { foo(); } }\n',
    );
    const res = auditRustSafety(dir, ['crates/multi-launch/src/new_mod.rs'], {});
    expect(res.violations).toHaveLength(2);
  });

  it('validateCommitMessage 校验 Conventional Commits 中文祈使句、范围与长度上限', () => {
    expect(validateCommitMessage('feat(lint): 补齐六项可执行门禁与单测')).toEqual({ ok: true });
    expect(validateCommitMessage('Merge branch refactor/ui-2.0')).toEqual({ ok: true });
    expect(validateCommitMessage('feat(ui): 结尾带句号。').ok).toBe(false);
    expect(validateCommitMessage('feat(unknown-scope): 未知范围').ok).toBe(false);
    expect(validateCommitMessage('feat(ui): English only message').ok).toBe(false);
    expect(validateCommitMessage(`feat(ui): ${'测'.repeat(51)}`).ok).toBe(false);
  });
});
