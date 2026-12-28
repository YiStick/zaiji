/** @file 检查全仓维护源码的文件长度（200 行上限），非 TS 语言与前置守卫共用同一行计数单一真源。 */
import { ok } from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseForESLint } from '@typescript-eslint/parser';
import {
  MAX_MAINTAINED_SOURCE_LINES,
  countNonTsMaintainedLines,
  isExcludedMaintainedSourcePath,
} from './verify-line-limits.ts';

const desktopRoot = resolve('.');
const repoRoot = fileURLToPath(new URL('../../../', import.meta.url));

/** 计算单份维护源码的非纯注释行数（空行保留）。@param absFile 绝对路径。@returns 实际维护行数。 */
function maintainedLines(absFile: string): number {
  const text = readFileSync(absFile, 'utf8').replaceAll('\r\n', '\n');
  if (/\.tsx?$/i.test(absFile)) {
    const lines = text.split('\n');
    const parsed = parseForESLint(text, { filePath: absFile, comment: true, range: true });
    const masked = text.split('');
    for (const comment of parsed.ast.comments ?? []) {
      for (let index = comment.range[0]; index < comment.range[1]; index++) {
        if (masked[index] !== '\n') masked[index] = ' ';
      }
    }
    const code = masked.join('').split('\n');
    return lines.filter((line, index) => !line.trim() || code[index]!.trim()).length;
  }
  return countNonTsMaintainedLines(text, absFile);
}

const listed = execFileSync(
  'git',
  ['ls-files', '--cached', '--others', '--exclude-standard', '-z'],
  { cwd: repoRoot, encoding: 'utf8', maxBuffer: 8 * 1024 ** 2 },
);
const files = [
  ...new Set(
    listed
      .split('\0')
      .map((f) => f.replaceAll('\\', '/'))
      .filter(
        (f) =>
          Boolean(f) &&
          /\.(?:ts|tsx|css|rs|py|ps1)$/i.test(f) &&
          !isExcludedMaintainedSourcePath(f) &&
          existsSync(resolve(repoRoot, f)),
      ),
  ),
];

const violations = files.flatMap((relFile) => {
  const abs = resolve(repoRoot, relFile);
  const lines = maintainedLines(abs);
  return lines > MAX_MAINTAINED_SOURCE_LINES ? [{ file: relative(desktopRoot, abs), lines }] : [];
});
ok(violations.length === 0, JSON.stringify(violations, null, 2));
console.info(`维护源码行数检查通过：${files.length} 个文件，均不超过 200 行。`);
