/**
 * @file 客户端 UI 组件库 100% 收拢硬门禁入口：支持全量扫描与 --scope 分区自检。
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { auditCssSource } from './ui-adoption/css-rules.ts';
import { ENTRY_FILES, auditEntryImportOrder, auditTsxSource } from './ui-adoption/tsx-rules.ts';
import type { AdoptionRuleId, AdoptionViolation } from './ui-adoption/tsx-rules.ts';

/** 自动生成的离线图鉴资料目录不参与前端 UI 收拢校验。 */
const EXCLUDED_DIRS = new Set(['node_modules', 'dist', 'coverage']);

/** UI 收拢校验可选配置。 */
export interface VerifyUiAdoptionOptions {
  /** 客户端工程根目录（默认为当前工作目录 apps/desktop）。 */
  readonly rootDir?: string;
  /** 可选相对子目录（例如 src/features/fengmo），供并行迁移分区自检。 */
  readonly scope?: string;
}

/** UI 收拢校验结构化汇总结果。 */
export interface VerifyUiAdoptionResult {
  /** 实际扫描目录（相对 rootDir 的 POSIX 路径）。 */
  readonly scanRoot: string;
  /** 扫描的 TS/TSX 文件总数。 */
  readonly tsxFiles: number;
  /** 扫描的 CSS 文件总数。 */
  readonly cssFiles: number;
  /** 全部检出违规明细。 */
  readonly violations: readonly AdoptionViolation[];
  /** 按规则分类的违规计数。 */
  readonly summaryByRule: Readonly<Record<AdoptionRuleId, number>>;
}

/**
 * 递归收集目标目录下匹配扩展名的维护源码文件（跳过 .d.ts 与生成数据目录）。
 * @param target 起始目录或单个文件路径。
 * @param catalogDataDir 需排除的自动生成资料目录绝对路径。
 * @param exts 允许的文件后缀列表。
 * @returns 排序后的文件绝对路径列表。
 */
function collectSourceFiles(
  target: string,
  catalogDataDir: string,
  exts: readonly string[],
): string[] {
  if (!existsSync(target)) return [];
  const stat = statSync(target);
  if (stat.isFile()) {
    return exts.some((ext) => target.endsWith(ext)) && !target.endsWith('.d.ts') ? [target] : [];
  }
  const out: string[] = [];
  for (const entry of readdirSync(target, { withFileTypes: true })) {
    const fullPath = join(target, entry.name);
    if (entry.isDirectory()) {
      if (EXCLUDED_DIRS.has(entry.name) || fullPath === catalogDataDir) continue;
      out.push(...collectSourceFiles(fullPath, catalogDataDir, exts));
    } else if (exts.some((ext) => entry.name.endsWith(ext)) && !entry.name.endsWith('.d.ts')) {
      out.push(fullPath);
    }
  }
  return out.sort();
}

/**
 * 校验并解析受控扫描目录，禁止 --scope 逃逸出 apps/desktop/src。
 * @param rootDir 客户端根目录。
 * @param scope 可选相对路径。
 * @returns 目标绝对路径与相对 POSIX 路径。
 */
function resolveScanTarget(rootDir: string, scope?: string): { abs: string; rel: string } {
  const srcRoot = resolve(rootDir, 'src');
  const abs = scope ? resolve(rootDir, scope) : srcRoot;
  const relToSrc = relative(srcRoot, abs).replaceAll(sep, '/');
  if (relToSrc.startsWith('..') || !existsSync(abs)) {
    throw new Error(`非法 --scope 路径（必须位于 src/ 内且存在）：${scope ?? 'src'}`);
  }
  return { abs, rel: relative(rootDir, abs).replaceAll(sep, '/') };
}

/**
 * 执行 UI 组件库 100% 收拢、CSS 层级全覆盖与语义状态令牌硬门禁检查。
 * @param options 可选根目录与子目录范围。
 * @returns 扫描计数、规则汇总与违规明细。
 */
export function verifyUiAdoption(options: VerifyUiAdoptionOptions = {}): VerifyUiAdoptionResult {
  const rootDir = resolve(options.rootDir ?? '.');
  const catalogDataDir = resolve(rootDir, 'src/shared/catalog/data');
  const target = resolveScanTarget(rootDir, options.scope);
  const tsxFiles = collectSourceFiles(target.abs, catalogDataDir, ['.ts', '.tsx']);
  const cssFiles = collectSourceFiles(target.abs, catalogDataDir, ['.css']);
  const violations: AdoptionViolation[] = [];

  for (const file of tsxFiles) {
    const relFile = relative(rootDir, file).replaceAll(sep, '/');
    const source = readFileSync(file, 'utf8');
    violations.push(...auditTsxSource(relFile, source));
    if (ENTRY_FILES.includes(relFile)) {
      violations.push(...auditEntryImportOrder(relFile, source));
    }
  }

  for (const file of cssFiles) {
    const relFile = relative(rootDir, file).replaceAll(sep, '/');
    const source = readFileSync(file, 'utf8');
    violations.push(...auditCssSource(relFile, source));
  }

  const summaryByRule: Record<AdoptionRuleId, number> = {
    'no-bare-primitive': 0,
    'no-raw-portal': 0,
    'entry-css-order': 0,
    'css-layer': 0,
    'css-status-token': 0,
    'css-boundary': 0,
  };
  for (const item of violations) summaryByRule[item.rule] += 1;

  return {
    scanRoot: target.rel,
    tsxFiles: tsxFiles.length,
    cssFiles: cssFiles.length,
    violations,
    summaryByRule,
  };
}

/**
 * 解析命令行参数，支持 `--scope <dir>` 与 `--scope=<dir>`。
 * @param argv 进程参数数组（不含 node 与脚本路径）。
 * @returns 解析出的 scope 参数。
 */
function parseCliArgs(argv: readonly string[]): { scope?: string } {
  let scope: string | undefined;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--scope') {
      scope = argv[i + 1];
      if (!scope) throw new Error('--scope 缺少目录参数');
      i += 1;
    } else if (arg.startsWith('--scope=')) {
      scope = arg.slice('--scope='.length);
      if (!scope) throw new Error('--scope 缺少目录参数');
    } else {
      throw new Error(`未知参数：${arg}（仅支持 --scope <rel-dir>）`);
    }
  }
  return { scope };
}

/** CLI 入口：输出按规则分类的统计摘要及违规明细，有违规时返回非零退出码。 */
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { scope } = parseCliArgs(process.argv.slice(2));
  const result = verifyUiAdoption({ scope });
  if (result.violations.length === 0) {
    console.info(
      `UI 收拢硬门禁通过（${result.scanRoot}：${result.tsxFiles} TS/TSX，${result.cssFiles} CSS，0 违规）。`,
    );
  } else {
    console.error(
      `UI 收拢硬门禁失败（${result.scanRoot}：${result.tsxFiles} TS/TSX，${result.cssFiles} CSS，共 ${result.violations.length} 处违规）：`,
    );
    console.error(JSON.stringify(result.summaryByRule, null, 2));
    const previewLimit = 80;
    for (const v of result.violations.slice(0, previewLimit)) {
      console.error(`  ${v.file}:${v.line} [${v.rule}] ${v.reason}`);
    }
    if (result.violations.length > previewLimit) {
      console.error(
        `  ... 其余 ${result.violations.length - previewLimit} 处已省略，可使用 --scope 分区定位。`,
      );
    }
    process.exitCode = 1;
  }
}
