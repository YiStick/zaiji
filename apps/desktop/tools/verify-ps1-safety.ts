/** @file 校验全仓所有 PowerShell 脚本的安全基线：去注释核验错误即停、严禁动态执行原语、强制严格模式。 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lexPowerShell } from './ps1-lexer.ts';

/** 单条 PowerShell 安全违规记录。 */
export interface Ps1SafetyViolation {
  /** 相对仓库根目录的脚本路径。 */
  readonly file: string;
  /** 违规原因说明。 */
  readonly reason: string;
}

/** 存量冻结豁免 Set-StrictMode 的旧脚本清单（仍强制 Stop 与禁动态执行，严禁新增）。 */
const LEGACY_STRICT_MODE_EXEMPT = new Set<string>([
  'apps/desktop/tools/build-test-installer.ps1',
  'apps/desktop/tools/check-reader.ps1',
  'apps/desktop/tools/invoke-build-log.ps1',
  'apps/desktop/tools/verify-installer-payload.ps1',
]);

/** 匹配 PowerShell 动态代码执行原语（含直调、括号/块紧邻调用、`&`/`.` 字符串命令调用、`[ScriptBlock]::Create` 与 `InvokeScript`）。 */
const FORBIDDEN_DYNAMIC_EXEC =
  /(?:(?:^|[\s;|&({])(?:Microsoft\.PowerShell\.Utility\\)?(?:Invoke-Expression|iex)(?=[\s;|&)}()]|$)|(?:^|[\s;|&({])[&.]\s*['"\u2018-\u201E](?:Microsoft\.PowerShell\.Utility\\)?(?:Invoke-Expression|iex)['"\u2018-\u201E]|\[\s*(?:System\.Management\.Automation\.)?ScriptBlock\s*\]\s*::\s*Create\b|\.InvokeCommand\.InvokeScript\b)/im;

/** 匹配 PowerShell 错误即停声明。 */
const ERROR_ACTION_STOP = /\$ErrorActionPreference\s*=\s*['"]Stop['"]/;

/** 匹配 PowerShell 严格模式声明。 */
const STRICT_MODE_LATEST = /Set-StrictMode\s+-Version\s+Latest/i;

/** 剥离 PowerShell 注释、掩码非 Stop 字符串字面量并还原反引号命令混淆，防止注释伪造或字符串对包裹绕过。 */
export function stripPowerShellComments(source: string): string {
  return lexPowerShell(source).maskedForSafety;
}

/**
 * 审计全仓受管 `.ps1` 脚本（含子目录与 crates 冒烟脚本）的安全声明。
 * @param root 仓库根目录绝对路径。
 * @param files 仓库文件相对路径列表。
 * @returns 扫描数量与违规清单。
 */
export function auditPs1Safety(
  root: string,
  files: readonly string[],
): { readonly scanned: number; readonly violations: readonly Ps1SafetyViolation[] } {
  const violations: Ps1SafetyViolation[] = [];
  const targets = files
    .map((file) => file.replaceAll('\\', '/'))
    .filter(
      (file) =>
        file.toLowerCase().endsWith('.ps1') &&
        !/(?:^|\/)(?:node_modules|target(?:-[^/]*)?)\//i.test(file),
    );

  for (const file of targets) {
    const absPath = resolve(root, file);
    if (!existsSync(absPath)) continue;
    const code = stripPowerShellComments(readFileSync(absPath, 'utf8'));
    if (!ERROR_ACTION_STOP.test(code)) {
      violations.push({
        file,
        reason: "缺少有效的 $ErrorActionPreference = 'Stop' 错误即停声明。",
      });
    }
    if (FORBIDDEN_DYNAMIC_EXEC.test(code)) {
      violations.push({
        file,
        reason:
          '严禁使用 Invoke-Expression / iex / [ScriptBlock]::Create / InvokeScript 动态执行字符串。',
      });
    }
    if (!LEGACY_STRICT_MODE_EXEMPT.has(file) && !STRICT_MODE_LATEST.test(code)) {
      violations.push({
        file,
        reason: '新增或受管 PowerShell 脚本必须声明 Set-StrictMode -Version Latest。',
      });
    }
  }
  return { scanned: targets.length, violations };
}

if (import.meta.main) {
  const root = fileURLToPath(new URL('../../../', import.meta.url));
  const listed = execFileSync(
    'git',
    ['ls-files', '--cached', '--others', '--exclude-standard', '-z'],
    { cwd: root, encoding: 'utf8', maxBuffer: 8 * 1024 ** 2 },
  );
  const files = listed.split('\0').filter(Boolean);
  const result = auditPs1Safety(root, files);
  if (result.violations.length > 0) {
    for (const v of result.violations) console.error(`[verify-ps1-safety] ${v.file}: ${v.reason}`);
    process.exit(1);
  }
  console.info(`[verify-ps1-safety] 通过（已扫描 ${result.scanned} 个 .ps1 脚本，0 违规）。`);
}
