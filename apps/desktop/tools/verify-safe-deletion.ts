/** @file 全仓危险递归删除与 NTFS 联接穿透风险自动识别门禁（接入 verify:repo 与 check:static）。 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { verifyNsisSafeContractWith } from './verify-safe-deletion-nsis.ts';
import {
  collectJsCodeLines,
  collectProductionRustLines,
  collectPs1LogicalLines,
} from './verify-safe-deletion-rust.ts';

/** 单条安全删除违规记录。 */
export interface SafeDeletionViolation {
  /** 仓库相对路径或逻辑标识。 */
  readonly file: string;
  /** 违规规则与修复指引。 */
  readonly reason: string;
}

const nsisRecursiveRmDir = /\brmdir(?:\s+\/rebootok)*\s+\/r\b/i;
const shellRecursiveDelete =
  /\b(?:rmdir|rd|del)\s+[^\r\n]*\/s\b|\brm\s+(?:-[a-z]*r[a-z]*f|-[a-z]*f[a-z]*r)\b/i;
const psRecursiveRemove = /\b(?:Remove-Item|ri|rm|rmdir|rd|del|erase)\b[^\r\n]*-(?:Rec\w*|r)\b/i;
const dotnetRecursiveDelete =
  /\[\s*(?:System\.)?IO\.Directory\s*\]\s*::\s*Delete\s*\([^)\r\n]*,\s*\$true\b/i;
const sensitiveExternalPath =
  /APPDATA|LOCALAPPDATA|USERPROFILE|CommonDesktop|Desktop|multi-accounts|Program Files/i;
const directSensitiveRecursiveApi =
  /\b(?:rmSync|rmdirSync|remove_dir_all|(?:fs|promises|fsPromises)\.rm|rm)\s*\([^\r\n]*(?:APPDATA|LOCALAPPDATA|USERPROFILE|Desktop|Program Files)/i;

const skippedCodeFiles = new Set([
  'apps/desktop/tools/verify-safe-deletion.ts',
  'apps/desktop/tools/verify-test-installer.ts',
  'apps/desktop/tools/prepare-nsis-template.ts',
]);

/** 校验单份脚本文本是否存在危险递归删除模式。 */
export function auditFileSafeDeletion(relPath: string, content: string): SafeDeletionViolation[] {
  const violations: SafeDeletionViolation[] = [];
  const lower = relPath.toLowerCase();
  const lines = content.split(/\r?\n/);

  if (lower.endsWith('.nsh') || lower.endsWith('.nsi')) {
    if (lower.startsWith('apps/desktop/references/tauri-nsis-')) return violations;
    lines.forEach((line, index) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith(';') || trimmed.startsWith('#')) return;
      if (nsisRecursiveRmDir.test(trimmed)) {
        violations.push({
          file: `${relPath}:${index + 1}`,
          reason:
            '禁止在 NSIS 脚本中使用会穿透 NTFS Junction 的 RMDir /r，必须改用 ZaijiSafeRmDirTree',
        });
      }
    });
    return violations;
  }

  if (lower.endsWith('.ps1') || lower.endsWith('.bat') || lower.endsWith('.cmd')) {
    const logical = collectPs1LogicalLines(lines);
    logical.forEach(({ lineNo, code }, idx) => {
      if (shellRecursiveDelete.test(code) || dotnetRecursiveDelete.test(code)) {
        violations.push({
          file: `${relPath}:${lineNo}`,
          reason: '禁止在脚本中使用 rmdir /s、rm -rf 或 [IO.Directory]::Delete($p, $true) 递归删除',
        });
      }
      if (psRecursiveRemove.test(code)) {
        const localWindow = logical
          .slice(Math.max(0, idx - 15), idx + 1)
          .map((item) => item.code)
          .join('\n');
        const recentWindow = logical
          .slice(Math.max(0, idx - 5), idx + 1)
          .map((item) => item.code)
          .join('\n');
        if (sensitiveExternalPath.test(recentWindow)) {
          violations.push({
            file: `${relPath}:${lineNo}`,
            reason: '禁止在 PowerShell 中对 AppData/Desktop/多开目录等高危外部路径裸调递归删除',
          });
        } else if (!/StartsWith|Resolve-Path|ReparsePoint/i.test(localWindow)) {
          violations.push({
            file: `${relPath}:${lineNo}`,
            reason: 'PowerShell 递归删除局部上下文缺少路径边界或重解析点校验',
          });
        }
      }
    });
    return violations;
  }

  const isCodeFile = /\.(?:ts|tsx|js|cjs|mjs|rs)$/.test(lower);
  const isTestFile =
    lower.includes('/tests/') ||
    lower.endsWith('_tests.rs') ||
    lower.endsWith('-tests.rs') ||
    lower.endsWith('_fixture.rs') ||
    lower.includes('.test.') ||
    lower.includes('.vitest.');
  if (!isCodeFile || isTestFile || skippedCodeFiles.has(relPath)) return violations;

  const scanLines = lower.endsWith('.rs')
    ? collectProductionRustLines(lines).map(({ lineNo, trimmed, code }) => ({
        lineNo,
        surface: trimmed,
        code,
      }))
    : collectJsCodeLines(lines).map(({ lineNo, code }) => ({ lineNo, surface: code, code }));

  for (const { lineNo, surface, code } of scanLines) {
    if (!code) continue;
    if (shellRecursiveDelete.test(surface) || psRecursiveRemove.test(surface)) {
      violations.push({
        file: `${relPath}:${lineNo}`,
        reason: '禁止在维护代码或源码中拼接执行会穿透联接的壳递归删除命令',
      });
    }
    if (directSensitiveRecursiveApi.test(surface)) {
      violations.push({
        file: `${relPath}:${lineNo}`,
        reason: '禁止直接对 AppData/Desktop/Program Files 等高危路径调用裸递归删除 API',
      });
    } else if (lower.endsWith('.rs') && /\bremove_dir_all\s*\(/.test(code)) {
      violations.push({
        file: `${relPath}:${lineNo}`,
        reason: '生产 Rust 源码禁止裸调 remove_dir_all，请改用 safe_remove_tree 防 NTFS 联接穿透',
      });
    }
  }
  return violations;
}

/** 校验 NSIS 钩子与实时渲染后的安装模板满足全量重解析点安全契约。 */
export function auditNsisSafeContract(repoRoot: string): SafeDeletionViolation[] {
  return verifyNsisSafeContractWith(repoRoot, auditFileSafeDeletion);
}

/** 扫描全仓受管文件并核验 NSIS 重解析点安全删除契约。 */
export function auditSafeDeletion(
  repoRoot: string,
  files: readonly string[],
): { readonly checkedFiles: number; readonly violations: SafeDeletionViolation[] } {
  const violations = auditNsisSafeContract(repoRoot);
  let checkedFiles = 0;
  for (const file of files) {
    const normalized = file.replaceAll('\\', '/');
    if (!/\.(?:nsh|nsi|ps1|bat|cmd|ts|tsx|js|cjs|mjs|rs)$/i.test(normalized)) continue;
    const fullPath = resolve(repoRoot, normalized);
    if (!existsSync(fullPath)) continue;
    checkedFiles += 1;
    violations.push(...auditFileSafeDeletion(normalized, readFileSync(fullPath, 'utf8')));
  }
  return { checkedFiles, violations };
}

if (import.meta.main) {
  const repoRoot = fileURLToPath(new URL('../../../', import.meta.url));
  const listed = execFileSync(
    'git',
    ['ls-files', '--cached', '--others', '--exclude-standard', '-z'],
    { cwd: repoRoot, encoding: 'utf8', maxBuffer: 8 * 1024 ** 2 },
  );
  const { checkedFiles, violations } = auditSafeDeletion(repoRoot, [
    ...new Set(listed.split('\0').filter(Boolean)),
  ]);
  if (violations.length > 0) {
    for (const item of violations) {
      console.error(`[verify:safe-deletion] ${item.file} -> ${item.reason}`);
    }
    process.exitCode = 1;
  } else {
    console.info(
      `危险递归删除与 NTFS 联接安全门禁通过（已扫描 ${checkedFiles} 个源码与脚本文件，0 违规）。`,
    );
  }
}
