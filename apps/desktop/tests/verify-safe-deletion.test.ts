/** @file 验证全仓危险递归删除与 NTFS 联接安全门禁能准确识别并阻断高危删除操作。 */
import { describe, expect, it } from 'vitest';
import { resolve } from 'node:path';
import { auditFileSafeDeletion, auditNsisSafeContract } from '../tools/verify-safe-deletion';

describe('verify-safe-deletion 自动化风险识别门禁', () => {
  it('拦截 NSIS RMDir /r 与 /REBOOTOK /r，放行非递归 RMDir /REBOOTOK 与纯注释说明', () => {
    expect(
      auditFileSafeDeletion(
        'apps/desktop/src-tauri/windows/custom.nsh',
        'RMDir /r "$APPDATA\\foo"\nRMDir /REBOOTOK /r "$LOCALAPPDATA\\bar"',
      ),
    ).toHaveLength(2);

    expect(
      auditFileSafeDeletion(
        'apps/desktop/src-tauri/windows/custom.nsh',
        '; 严禁 RMDir /r\nRMDir /REBOOTOK "$0"',
      ),
    ).toHaveLength(0);
  });

  it('拦截 PowerShell / 批处理盲删与高危路径递归删除，放行带边界校验的临时目录清理', () => {
    expect(
      auditFileSafeDeletion(
        'tools/bad.ps1',
        'Remove-Item -LiteralPath "$env:APPDATA\\foo" -Recurse -Force',
      ),
    ).toHaveLength(1);

    expect(
      auditFileSafeDeletion('tools/unguarded.ps1', 'Remove-Item -LiteralPath $dir -Recurse -Force'),
    ).toHaveLength(1);

    expect(
      auditFileSafeDeletion('tools/legacy.bat', 'rmdir /s /q "%APPDATA%\\yys-helper"'),
    ).toHaveLength(1);

    expect(
      auditFileSafeDeletion(
        'tools/safe.ps1',
        '$resolved = (Resolve-Path $dir).Path\nif ($resolved.StartsWith($base)) { Remove-Item -LiteralPath $resolved -Recurse -Force }',
      ),
    ).toHaveLength(0);
  });

  it('拦截维护脚本与业务源码中拼接壳递归删除或裸删高危外部路径', () => {
    expect(
      auditFileSafeDeletion('apps/desktop/tools/danger.ts', 'execSync("rmdir /s /q target")'),
    ).toHaveLength(1);

    expect(
      auditFileSafeDeletion(
        'apps/desktop/tools/danger-api.ts',
        'rmSync(process.env.APPDATA + "/foo", { recursive: true });',
      ),
    ).toHaveLength(1);

    expect(
      auditFileSafeDeletion(
        'apps/desktop/tools/clean.ts',
        'rmSync(scratchDir, { recursive: true, force: true });',
      ),
    ).toHaveLength(0);
  });

  it('Rust 文件顶部外置 #[cfg(test)] 模块或含 URL/花括号字面量的测试辅助不会致盲后续生产代码', () => {
    const withTopCfgTest = [
      '#[cfg(test)]',
      '#[path = "foo_tests.rs"]',
      'mod tests;',
      '#[cfg(test)]',
      'const TEST_URL: &str = "https://example.com/{}";',
      '#[cfg(test)]',
      'fn helper() -> &str { "https://example.com/}" }',
      'pub fn prod() {',
      '  let _ = std::fs::remove_dir_all(dir);',
      '}',
      '#[cfg(test)]',
      'mod inline_tests {',
      '  fn clean() { let _ = std::fs::remove_dir_all(tmp); }',
      '}',
    ].join('\n');
    const hits = auditFileSafeDeletion('apps/desktop/src-tauri/src/sample.rs', withTopCfgTest);
    expect(hits).toHaveLength(1);
    expect(hits[0]?.file).toBe('apps/desktop/src-tauri/src/sample.rs:9');
  });

  it('当前仓库真实的 NSIS 钩子与渲染模板 100% 通过安全删除契约校验', () => {
    const repoRoot = resolve(process.cwd(), '../..');
    expect(auditNsisSafeContract(repoRoot)).toEqual([]);
  });
});
