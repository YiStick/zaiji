/** @file 检查维护源码的文件长度，覆盖 TypeScript、CSS、Rust、Python 与脚本。 */
import { ok } from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { parseForESLint } from '@typescript-eslint/parser';

/** 当前工作目录是客户端根，读取器是同工作区的维护项目。 */
const root = resolve('.');
/** 依赖和构建缓存不作为人工维护代码统计；仅精确排除自动生成的资料目录，不泛排手写 data/ 源码。 */
const excluded = new Set(['node_modules', 'target', 'gen', '__pycache__', 'coverage', 'dist']);
const excludedPaths = new Set([resolve(root, 'src/shared/catalog/data')]);

/** 收集代码文件。@param directory 当前目录。@returns 维护源码的完整路径。 */
function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    /** file 是已知检查目录的直接子项，跳过生成输出。 */
    const file = join(directory, entry.name);
    if (entry.isDirectory()) {
      return excluded.has(entry.name) || excludedPaths.has(file) || entry.name.startsWith('target-')
        ? []
        : sourceFiles(file);
    }
    return /\.(ts|tsx|css|rs|py|ps1)$/.test(entry.name) ? [file] : [];
  });
}

/** 计算非纯注释行，空行保留。@param file 文件路径。@returns 实际维护行数。 */
function maintainedLines(file: string): number {
  /** text、lines 为原文及行边界；注释不影响空行的计数。 */
  const text = readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
  const lines = text.split('\n');
  if (/\.tsx?$/.test(file)) {
    /** 使用实际 TS/TSX 解析器的注释范围，避免误判正则与模板字符串。 */
    const parsed = parseForESLint(text, { filePath: file, comment: true, range: true });
    const masked = text.split('');
    for (const comment of parsed.ast.comments ?? []) {
      for (let index = comment.range[0]; index < comment.range[1]; index++) {
        if (masked[index] !== '\n') masked[index] = ' ';
      }
    }
    const code = masked.join('').split('\n');
    return lines.filter((line, index) => !line.trim() || code[index].trim()).length;
  }
  /** 其他语言按纯注释前缀和块注释处理；Rust 属性 #[...] 属于代码。 */
  let blockComment = false;
  return lines.filter((line) => {
    /** value 是去除缩进的当前行，块注释结束后的代码仍计入。 */
    let value = line.trim();
    if (!value) return true;
    if (blockComment) {
      const end = value.indexOf('*/');
      if (end < 0) return false;
      blockComment = false;
      value = value.slice(end + 2).trim();
      if (!value) return false;
    }
    if (value.startsWith('/*')) {
      const end = value.indexOf('*/', 2);
      blockComment = end < 0;
      return end >= 0 && Boolean(value.slice(end + 2).trim());
    }
    return !value.startsWith('//') && !(value.startsWith('#') && !value.startsWith('#['));
  }).length;
}

/** 范围覆盖五大内部子包、核心工程（客户端、多开核心库、读取器）及仓库级探针与脚本，不遍历外部研究素材。 */
const directories = [
  '../../packages',
  'src',
  'tests',
  'tools',
  'src-tauri/src',
  '../../crates/multi-launch',
  '../../crates/live-reader',
  '../../probes',
  '../../tools',
];
const files = directories.flatMap((directory) => sourceFiles(resolve(directory)));
files.push(resolve('src-tauri/build.rs'));
/** 超限项明确输出路径与行数，避免格式化后再次出现压缩代码。 */
const violations = files.flatMap((file) => {
  const lines = maintainedLines(file);
  return lines > 200 ? [{ file: relative(root, file), lines }] : [];
});
ok(violations.length === 0, JSON.stringify(violations, null, 2));
console.info(`维护源码行数检查通过：${files.length} 个文件，均不超过 200 行。`);
