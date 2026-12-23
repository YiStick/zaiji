/** @file 全仓危险递归删除与 NTFS 联接穿透风险自动识别门禁（接入 verify:repo 与 check:static）。 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { prepareNsisTemplate } from './prepare-nsis-template.ts';
import { collectProductionRustLines } from './verify-safe-deletion-rust.ts';

/** 单条安全删除违规记录。 */
export interface SafeDeletionViolation {
  /** 仓库相对路径或逻辑标识。 */
  readonly file: string;
  /** 违规规则与修复指引。 */
  readonly reason: string;
}

/** 匹配任何带 /r 递归标志的 NSIS RMDir 指令。 */
const nsisRecursiveRmDir = /\brmdir(?:\s+\/rebootok)*\s+\/r\b/i;
/** 匹配批处理或命令行强制递归删除（rmdir /s、rd /s、del /s、rm -rf）。 */
const shellRecursiveDelete =
  /\b(?:rmdir|rd|del)\s+[^\r\n]*\/s\b|\brm\s+(?:-[a-z]*r[a-z]*f|-[a-z]*f[a-z]*r)\b/i;
/** 匹配 PowerShell 递归删除调用（Remove-Item / 常见别名带 -Recurse 或 -r）。 */
const psRecursiveRemove = /\b(?:Remove-Item|ri|rm|rd|del)\b[^\r\n]*-(?:Recurse|r)\b/i;
/** 匹配可能包含 NTFS Junction 或用户资产的高危外部路径关键字。 */
const sensitiveExternalPath =
  /APPDATA|LOCALAPPDATA|USERPROFILE|CommonDesktop|Desktop|multi-accounts|Program Files/i;
/** 匹配 Node.js / Rust 递归删除调用且同行直接指向高危外部路径字面量。 */
const directSensitiveRecursiveApi =
  /\b(?:rmSync|remove_dir_all|fs\.rm)\s*\([^\r\n]*(?:APPDATA|LOCALAPPDATA|USERPROFILE|Desktop|Program Files)/i;

/** 忽略扫描的只读参考模板或安全门禁自身文件。 */
const skippedCodeFiles = new Set([
  'apps/desktop/tools/verify-safe-deletion.ts',
  'apps/desktop/tools/verify-test-installer.ts',
  'apps/desktop/tools/prepare-nsis-template.ts',
]);

/**
 * 校验单份脚本文本是否存在危险递归删除模式。
 * @param relPath 规范化后的 POSIX 相对路径。
 * @param content 文件完整文本。
 * @returns 命中的全部违规列表。
 */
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
    const codeOnly = lines
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#') && !/^rem\b/i.test(l))
      .join('\n');
    const hasPathBoundaryGuard = /StartsWith|Resolve-Path|ReparsePoint/i.test(codeOnly);
    lines.forEach((line, index) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#') || /^rem\b/i.test(trimmed)) return;
      if (shellRecursiveDelete.test(trimmed)) {
        violations.push({
          file: `${relPath}:${index + 1}`,
          reason: '禁止在脚本中使用 rmdir /s、rd /s、del /s 或 rm -rf 盲目递归删除',
        });
      }
      if (psRecursiveRemove.test(trimmed)) {
        if (sensitiveExternalPath.test(trimmed)) {
          violations.push({
            file: `${relPath}:${index + 1}`,
            reason: '禁止在 PowerShell 中对 AppData/Desktop/多开目录等高危外部路径裸调递归删除',
          });
        } else if (!hasPathBoundaryGuard) {
          violations.push({
            file: `${relPath}:${index + 1}`,
            reason:
              'PowerShell 递归删除缺少路径边界或重解析点校验（Resolve-Path/StartsWith/ReparsePoint）',
          });
        }
      }
    });
    return violations;
  }

  const isCodeFile = lower.endsWith('.ts') || lower.endsWith('.tsx') || lower.endsWith('.rs');
  const isTestFile =
    lower.includes('/tests/') ||
    lower.endsWith('_tests.rs') ||
    lower.endsWith('_fixture.rs') ||
    lower.includes('.test.') ||
    lower.includes('.vitest.');
  if (!isCodeFile || isTestFile || skippedCodeFiles.has(relPath)) return violations;

  const scanLines = lower.endsWith('.rs')
    ? collectProductionRustLines(lines)
    : lines.map((line, index) => ({ lineNo: index + 1, trimmed: line.trim() }));

  for (const { lineNo, trimmed } of scanLines) {
    if (!trimmed || /^(?:\/\/|\*|\/\*)/.test(trimmed)) continue;
    if (shellRecursiveDelete.test(trimmed) || psRecursiveRemove.test(trimmed)) {
      violations.push({
        file: `${relPath}:${lineNo}`,
        reason: '禁止在维护代码或源码中拼接执行会穿透联接的壳递归删除命令',
      });
    }
    if (directSensitiveRecursiveApi.test(trimmed)) {
      violations.push({
        file: `${relPath}:${lineNo}`,
        reason: '禁止直接对 AppData/Desktop/Program Files 等高危路径调用裸递归删除 API',
      });
    } else if (lower.endsWith('.rs') && /\bremove_dir_all\s*\(/.test(trimmed)) {
      violations.push({
        file: `${relPath}:${lineNo}`,
        reason: '生产 Rust 源码禁止裸调 remove_dir_all，请改用 safe_remove_tree 防 NTFS 联接穿透',
      });
    }
  }
  return violations;
}

/**
 * 校验 NSIS 钩子与实时渲染后的安装模板满足全量重解析点安全契约。
 * @param repoRoot 仓库根目录绝对路径。
 * @returns 违规列表。
 */
export function auditNsisSafeContract(repoRoot: string): SafeDeletionViolation[] {
  const violations: SafeDeletionViolation[] = [];
  const hooksRel = 'apps/desktop/src-tauri/windows/installer-hooks.nsh';
  const upstreamRel = 'apps/desktop/references/tauri-nsis-2.12.4/installer.nsi';
  const hooksPath = resolve(repoRoot, hooksRel);
  const upstreamPath = resolve(repoRoot, upstreamRel);

  if (!existsSync(hooksPath) || !existsSync(upstreamPath)) {
    violations.push({
      file: hooksRel,
      reason: '缺少 NSIS 钩子或上游模板参考文件，无法核验安全删除契约',
    });
    return violations;
  }

  const hooksText = readFileSync(hooksPath, 'utf8');
  const requiredHookSnippets = [
    "System::Call 'kernel32::GetFileAttributesW(w r0) i .r1'",
    'IntOp $2 $1 & 0x400',
    'StrLen $1 $0',
    '!macro ZaijiPrepareSafeOldUninstall',
  ];
  for (const snippet of requiredHookSnippets) {
    if (!hooksText.includes(snippet)) {
      violations.push({ file: hooksRel, reason: `缺少必需的重解析点安全防护片段：${snippet}` });
    }
  }

  const renderedTemplate = prepareNsisTemplate(readFileSync(upstreamPath, 'utf8'));
  violations.push(...auditFileSafeDeletion('rendered:installer.nsi', renderedTemplate));
  for (const macro of [
    '!insertmacro ZaijiPrepareSafeOldUninstall',
    '!insertmacro ZaijiAppendSafeOldUninstallArgs',
    '!insertmacro DEFINE_ZAIJI_SAFE_RMDIR_TREE ""',
    '!insertmacro DEFINE_ZAIJI_SAFE_RMDIR_TREE "un."',
  ]) {
    if (!renderedTemplate.includes(macro)) {
      violations.push({ file: 'rendered:installer.nsi', reason: `渲染模板缺少安全宏：${macro}` });
    }
  }
  return violations;
}

/**
 * 扫描全仓受管文件并核验 NSIS 重解析点安全删除契约。
 * @param repoRoot 仓库根目录绝对路径。
 * @param files 仓库相对路径清单（POSIX 分隔符）。
 * @returns 全部违规记录与扫描文件数。
 */
export function auditSafeDeletion(
  repoRoot: string,
  files: readonly string[],
): { readonly checkedFiles: number; readonly violations: SafeDeletionViolation[] } {
  const violations = auditNsisSafeContract(repoRoot);
  let checkedFiles = 0;
  for (const file of files) {
    const normalized = file.replaceAll('\\', '/');
    if (!/\.(?:nsh|nsi|ps1|bat|cmd|ts|tsx|rs)$/i.test(normalized)) continue;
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
  const files = [...new Set(listed.split('\0').filter(Boolean))];
  const { checkedFiles, violations } = auditSafeDeletion(repoRoot, files);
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
