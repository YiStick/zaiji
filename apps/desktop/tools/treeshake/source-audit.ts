/**
 * @file Tree Shaking 静态源码与子包 sideEffects 合规审计纯函数。
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import ts from 'typescript';

/** 摇树门禁单条违规记录。 */
export interface TreeshakeViolation {
  /** 违规类别：子包声明 / 源码导入 / 产物图谱 / 体积预算。 */
  readonly category: 'side-effects' | 'source-import' | 'manifest-graph' | 'size-budget';
  /** 关联文件路径或入口名称。 */
  readonly target: string;
  /** 可执行的中文修复说明。 */
  readonly message: string;
}

/** 运行态子包 sideEffects 合规基线契约。 */
interface PackageSideEffectsRule {
  readonly pkgName: string;
  readonly relPkgJson: string;
  readonly expected: false | readonly string[];
}

/** 四个运行态内部子包的 sideEffects 声明硬标准。 */
const RUNTIME_PACKAGE_RULES: readonly PackageSideEffectsRule[] = [
  { pkgName: '@zaiji/logger', relPkgJson: 'packages/logger/package.json', expected: false },
  { pkgName: '@zaiji/ui', relPkgJson: 'packages/ui/package.json', expected: ['**/*.css'] },
  {
    pkgName: '@zaiji/game-assets',
    relPkgJson: 'packages/game-assets/package.json',
    expected: ['**/*.css'],
  },
  {
    pkgName: '@zaiji/stage3d',
    relPkgJson: 'packages/stage3d/package.json',
    expected: ['**/*.css'],
  },
];

/** 源码扫描跳过目录，避免遍历构建产物与依赖缓存。 */
const EXCLUDED_DIRS = new Set(['node_modules', 'dist', 'coverage', 'target']);

/**
 * 递归收集目标目录下所有维护态 TS/TSX 源码文件（排除 .d.ts 与自动生成资料目录）。
 * @param dir 扫描目录绝对路径。
 * @param skipPaths 需精确排除的绝对目录集合。
 * @returns 排序后的文件绝对路径数组。
 */
function collectTsFiles(dir: string, skipPaths: ReadonlySet<string>): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (EXCLUDED_DIRS.has(entry.name) || skipPaths.has(full)) continue;
      out.push(...collectTsFiles(full, skipPaths));
    } else if (
      (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) &&
      !entry.name.endsWith('.d.ts')
    ) {
      out.push(full);
    }
  }
  return out.sort();
}

/**
 * 校验单个 package.json 的 sideEffects 值是否与基线完全匹配。
 * @param actual JSON 中解析出的原始 sideEffects 字段。
 * @param expected 期望值（false 或精确字符串数组）。
 * @returns 是否完全合规。
 */
function matchesExpectedSideEffects(actual: unknown, expected: false | readonly string[]): boolean {
  if (expected === false) return actual === false;
  if (!Array.isArray(actual) || actual.length !== expected.length) return false;
  return expected.every((item, idx) => actual[idx] === item);
}

/**
 * 核验 4 个运行态内部子包 package.json 的 sideEffects 声明。
 * @param repoDir 仓库根目录绝对路径。
 * @returns 检出的全部违规项。
 */
export function auditPackageSideEffects(repoDir: string): TreeshakeViolation[] {
  const violations: TreeshakeViolation[] = [];
  for (const rule of RUNTIME_PACKAGE_RULES) {
    const absPath = resolve(repoDir, rule.relPkgJson);
    if (!existsSync(absPath)) {
      violations.push({
        category: 'side-effects',
        target: rule.relPkgJson,
        message: `缺少运行态子包清单：${rule.pkgName}`,
      });
      continue;
    }
    const parsed: unknown = JSON.parse(readFileSync(absPath, 'utf8'));
    const actual =
      parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>).sideEffects
        : undefined;
    if (!matchesExpectedSideEffects(actual, rule.expected)) {
      violations.push({
        category: 'side-effects',
        target: rule.relPkgJson,
        message: `${rule.pkgName} 的 sideEffects 须为 ${JSON.stringify(rule.expected)}，当前为 ${JSON.stringify(actual)}`,
      });
    }
  }
  return violations;
}

/**
 * 判断顶层语句是否为裸调用 ensureDialogOriginTracker()。
 * @param stmt 顶层 AST 语句。
 * @returns 是否命中裸顶层副作用调用。
 */
function isTopLevelDialogOriginCall(stmt: ts.Statement): boolean {
  if (!ts.isExpressionStatement(stmt)) return false;
  const expr = stmt.expression;
  if (!ts.isCallExpression(expr)) return false;
  return ts.isIdentifier(expr.expression) && expr.expression.text === 'ensureDialogOriginTracker';
}

/**
 * 静态扫描单个 TS/TSX 源码：禁止命名空间导入 three，且底层子包禁止顶层调用 ensureDialogOriginTracker()。
 * @param relFile 相对仓库根目录的 POSIX 路径。
 * @param source 源码 UTF-8 文本。
 * @param checkTopLevelTracker 是否启用底层子包顶层副作用调用检查。
 * @returns 检出的违规列表。
 */
export function auditSingleSourceFile(
  relFile: string,
  source: string,
  checkTopLevelTracker: boolean,
): TreeshakeViolation[] {
  const kind = relFile.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sf = ts.createSourceFile(relFile, source, ts.ScriptTarget.Latest, true, kind);
  const violations: TreeshakeViolation[] = [];

  for (const stmt of sf.statements) {
    if (ts.isImportDeclaration(stmt) && ts.isStringLiteral(stmt.moduleSpecifier)) {
      const mod = stmt.moduleSpecifier.text;
      const bindings = stmt.importClause?.namedBindings;
      if (mod === 'three' && bindings && ts.isNamespaceImport(bindings)) {
        const line = sf.getLineAndCharacterOfPosition(stmt.getStart(sf)).line + 1;
        violations.push({
          category: 'source-import',
          target: `${relFile}:${line}`,
          message: `禁止使用 "import * as ${bindings.name.text} from 'three'"，请收口为精确具名导入`,
        });
      }
    }
    if (checkTopLevelTracker && isTopLevelDialogOriginCall(stmt)) {
      const line = sf.getLineAndCharacterOfPosition(stmt.getStart(sf)).line + 1;
      violations.push({
        category: 'source-import',
        target: `${relFile}:${line}`,
        message:
          '底层运行态子包禁止顶层裸调用 ensureDialogOriginTracker()，应由主窗口挂载时显式注册',
      });
    }
  }
  return violations;
}

/** 静态源码审计汇总统计。 */
export interface SourceAuditSummary {
  /** 扫描的运行态子包源码数。 */
  readonly packageFiles: number;
  /** 扫描的客户端源码数。 */
  readonly desktopFiles: number;
  /** 检出的全部违规项。 */
  readonly violations: readonly TreeshakeViolation[];
}

/**
 * 全量扫描 4 个运行态子包与客户端源码的 Tree Shaking 静态约束。
 * @param repoDir 仓库根目录绝对路径。
 * @returns 扫描文件计数与违规列表。
 */
export function auditSourceTreeshake(repoDir: string): SourceAuditSummary {
  const skipPaths = new Set([resolve(repoDir, 'apps/desktop/src/shared/catalog/data')]);
  const packageRoots = [
    resolve(repoDir, 'packages/logger/src'),
    resolve(repoDir, 'packages/ui/src'),
    resolve(repoDir, 'packages/game-assets/src'),
    resolve(repoDir, 'packages/stage3d/src'),
  ];
  const packageFiles = packageRoots.flatMap((dir) => collectTsFiles(dir, skipPaths));
  const desktopFiles = collectTsFiles(resolve(repoDir, 'apps/desktop/src'), skipPaths);
  const violations: TreeshakeViolation[] = [];

  for (const file of packageFiles) {
    const rel = relative(repoDir, file).replaceAll(sep, '/');
    violations.push(...auditSingleSourceFile(rel, readFileSync(file, 'utf8'), true));
  }
  for (const file of desktopFiles) {
    const rel = relative(repoDir, file).replaceAll(sep, '/');
    violations.push(...auditSingleSourceFile(rel, readFileSync(file, 'utf8'), false));
  }
  return { packageFiles: packageFiles.length, desktopFiles: desktopFiles.length, violations };
}
