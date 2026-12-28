/** @file 复用词法感知扫描器提取生产 Rust、JS/TS 与 PowerShell 非注释代码行，供安全删除门禁消费。 */
import { lexPowerShell } from './ps1-lexer.ts';
import { scanProductionRustLines } from './rust-production-scanner.ts';

/**
 * 过滤 Rust 源码中的 `#[cfg(test)]` 单条声明与内联测试模块，返回含纯代码骨架的生产行列表。
 * @param lines 原始源码行数组。
 * @returns 仅包含生产代码行的 `{ lineNo, trimmed, code }` 列表。
 */
export function collectProductionRustLines(
  lines: readonly string[],
): readonly { readonly lineNo: number; readonly trimmed: string; readonly code: string }[] {
  return scanProductionRustLines(lines.join('\n')).map(({ lineNo, trimmed, code }) => ({
    lineNo,
    trimmed,
    code,
  }));
}

/**
 * 基于单遍词法扫描剥离 PowerShell 真实注释（保护引号及 `foo#bar` 参数中的 `#`）并合并反引号续行。
 * @param lines 原始脚本行数组。
 * @returns 合并续行后的逻辑代码行。
 */
export function collectPs1LogicalLines(
  lines: readonly string[],
): readonly { readonly lineNo: number; readonly code: string }[] {
  const rawLines = lexPowerShell(lines.join('\n')).uncommentedRaw.split('\n');
  const logical: { lineNo: number; code: string }[] = [];
  let acc = '';
  let startLine = 1;
  for (let idx = 0; idx < rawLines.length; idx += 1) {
    const clean = rawLines[idx]!.trim();
    if (!acc) startLine = idx + 1;
    if (clean.endsWith('`')) {
      acc += `${clean.slice(0, -1)} `;
      continue;
    }
    const merged = `${acc}${clean}`.trim();
    acc = '';
    if (merged && !/^rem\b/i.test(merged)) logical.push({ lineNo: startLine, code: merged });
  }
  if (acc.trim()) logical.push({ lineNo: startLine, code: acc.trim() });
  return logical;
}

/**
 * 剥离 JS/TS 源码中的跨行 `/* ... *\/` 块注释与行尾 `//` 注释（保留字符串字面量用于识别壳命令拼接）。
 * @param lines 原始源码行数组。
 * @returns 每行剥离注释后的 `{ lineNo, code }` 列表。
 */
export function collectJsCodeLines(
  lines: readonly string[],
): readonly { readonly lineNo: number; readonly code: string }[] {
  const result: { readonly lineNo: number; readonly code: string }[] = [];
  let inBlockComment = false;
  let stringQuote: '"' | "'" | '`' | null = null;

  for (let idx = 0; idx < lines.length; idx += 1) {
    const line = lines[idx]!;
    let out = '';
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i]!;
      const next = line[i + 1];
      if (inBlockComment) {
        if (ch === '*' && next === '/') {
          inBlockComment = false;
          out += ' ';
          i += 1;
        }
        continue;
      }
      if (stringQuote !== null) {
        out += ch;
        if (ch === '\\' && next !== undefined) {
          out += next;
          i += 1;
        } else if (ch === stringQuote) {
          stringQuote = null;
        }
        continue;
      }
      if (ch === '/' && next === '/') break;
      if (ch === '/' && next === '*') {
        inBlockComment = true;
        i += 1;
        continue;
      }
      if (ch === '"' || ch === "'" || ch === '`') stringQuote = ch;
      out += ch;
    }
    if (stringQuote === '"' || stringQuote === "'") stringQuote = null;
    const trimmed = out.trim();
    if (trimmed) result.push({ lineNo: idx + 1, code: trimmed });
  }
  return result;
}
