/** @file 校验 NSIS 安装钩子与实时渲染后的安装模板满足全量 NTFS 重解析点安全删除契约。 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { prepareNsisTemplate } from './prepare-nsis-template.ts';
import type { SafeDeletionViolation } from './verify-safe-deletion.ts';

/**
 * 校验 NSIS 钩子与实时渲染后的安装模板满足重解析点安全契约。
 * @param repoRoot 仓库根目录绝对路径。
 * @param auditRendered 回调校验渲染后模板内是否残留 `RMDir /r`。
 * @returns 违规列表。
 */
export function verifyNsisSafeContractWith(
  repoRoot: string,
  auditRendered: (relPath: string, content: string) => SafeDeletionViolation[],
): SafeDeletionViolation[] {
  const violations: SafeDeletionViolation[] = [];
  const hooksRel = 'apps/desktop/src-tauri/windows/installer-hooks.nsh';
  const upstreamRel = 'apps/desktop/references/tauri-nsis-2.12.4/installer.nsi';
  const hooksPath = resolve(repoRoot, hooksRel);
  const upstreamPath = resolve(repoRoot, upstreamRel);
  if (!existsSync(hooksPath) || !existsSync(upstreamPath)) {
    return [{ file: hooksRel, reason: '缺少 NSIS 钩子或上游模板参考文件，无法核验安全删除契约' }];
  }
  const hooksText = readFileSync(hooksPath, 'utf8');
  for (const snippet of [
    "System::Call 'kernel32::GetFileAttributesW(w r0) i .r1'",
    'IntOp $2 $1 & 0x400',
    'StrLen $1 $0',
    '!macro ZaijiPrepareSafeOldUninstall',
  ]) {
    if (!hooksText.includes(snippet)) {
      violations.push({ file: hooksRel, reason: `缺少必需的重解析点安全防护片段：${snippet}` });
    }
  }
  const renderedTemplate = prepareNsisTemplate(readFileSync(upstreamPath, 'utf8'));
  violations.push(...auditRendered('rendered:installer.nsi', renderedTemplate));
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
