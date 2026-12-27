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
    "System::Call 'kernel32::FindFirstFileW(w r0, p r5) p .r6'",
    '${AndIf} $1 != "/"',
    'IntOp $2 $1 & 0x400',
    '!macro ZaijiClassifyReparseTag',
    'StrLen $1 $0',
    '!macro ZaijiPrepareSafeOldUninstall',
    '!macro ZaijiNormalizeSafeInstDirSilent',
    '!insertmacro ZaijiNormalizeSafeInstDirSilent',
  ]) {
    if (!hooksText.includes(snippet)) {
      violations.push({ file: hooksRel, reason: `缺少必需的重解析点安全防护片段：${snippet}` });
    }
  }
  if (hooksText.includes('resources')) {
    const purgeBlock =
      /!macro ZaijiPurgeAppProgramFiles[\s\S]*?!macroend/.exec(hooksText)?.[0] ?? '';
    if (purgeBlock.includes('\\resources"')) {
      violations.push({
        file: hooksRel,
        reason: 'ZaijiPurgeAppProgramFiles 严禁删除非 Tauri 产物的通用 resources 子目录',
      });
    }
  }
  const renderedTemplate = prepareNsisTemplate(readFileSync(upstreamPath, 'utf8'));
  violations.push(...auditRendered('rendered:installer.nsi', renderedTemplate));
  for (const macro of [
    '!insertmacro ZaijiPrepareSafeOldUninstall',
    '!insertmacro ZaijiAppendSafeOldUninstallArgs',
    '!insertmacro ZaijiCheckReinstallUninstallResidual',
    '!insertmacro DEFINE_ZAIJI_SAFE_RMDIR_TREE ""',
    '!insertmacro DEFINE_ZAIJI_SAFE_RMDIR_TREE "un."',
    '!insertmacro DEFINE_ZAIJI_DIRECTORY_PAGE_LEAVE',
    'InitPluginsDir',
    '"$PLUGINSDIR\\MicrosoftEdgeWebview2Setup.exe"',
    'ExecWait `"$6" ${WEBVIEW2INSTALLERARGS} /install` $1',
  ]) {
    if (!renderedTemplate.includes(macro)) {
      violations.push({ file: 'rendered:installer.nsi', reason: `渲染模板缺少安全宏：${macro}` });
    }
  }
  if (
    renderedTemplate.includes('$TEMP\\MicrosoftEdgeWebview2Setup.exe') ||
    renderedTemplate.includes('$TEMP\\MicrosoftEdgeWebView2RuntimeInstaller.exe')
  ) {
    violations.push({
      file: 'rendered:installer.nsi',
      reason: '渲染模板严禁将 WebView2 引导程序释放至共享可预测的 $TEMP 目录',
    });
  }
  return violations;
}
