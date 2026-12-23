/** @file 验证五大内部子包与客户端之间的单向依赖、开发态物理隔离及显式导出纪律。 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/** 仓库根目录（从 apps/desktop 向上两级定位）。 */
const repoRoot = resolve('../..');

/** 各运行态工程允许引用的 @zaiji/* 包白名单。 */
const ALLOWED_ZAIJI_IMPORTS: Readonly<Record<string, ReadonlySet<string>>> = {
  logger: new Set(),
  ui: new Set(['@zaiji/logger']),
  'game-assets': new Set(['@zaiji/logger', '@zaiji/ui']),
  stage3d: new Set(['@zaiji/logger', '@zaiji/ui']),
  'apps/desktop': new Set(['@zaiji/logger', '@zaiji/ui', '@zaiji/game-assets', '@zaiji/stage3d']),
};

/** 递归收集目录下的全部 TS/TSX 源文件。@param directory 起始目录。@returns 文件路径列表。 */
function collectTsFiles(directory: string): string[] {
  if (!existsSync(directory)) return [];
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const full = join(directory, entry.name);
    if (entry.isDirectory()) {
      return ['node_modules', 'dist', 'target'].includes(entry.name) ? [] : collectTsFiles(full);
    }
    return /\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

/** 提取文件中的全部模块导入说明符。@param file 源文件路径。@returns 导入字符串列表。 */
function readImports(file: string): string[] {
  const info = ts.preProcessFile(readFileSync(file, 'utf8'), true, true);
  return info.importedFiles.map((item) => item.fileName);
}

/** 归一提取 @zaiji/<pkg> 包名。@param spec 模块导入路径。@returns 子包根名称或 null。 */
function parseZaijiPackage(spec: string): string | null {
  const match = /^@zaiji\/([^/]+)/.exec(spec);
  return match ? `@zaiji/${match[1]}` : null;
}

describe('Monorepo 五大子包单向依赖与隔离契约', () => {
  it('运行态四子包与客户端严格遵守单向依赖且零引用 @zaiji/asset-extractor', () => {
    const targets: Array<[string, string]> = [
      ['logger', resolve(repoRoot, 'packages/logger/src')],
      ['ui', resolve(repoRoot, 'packages/ui/src')],
      ['game-assets', resolve(repoRoot, 'packages/game-assets/src')],
      ['stage3d', resolve(repoRoot, 'packages/stage3d/src')],
      ['apps/desktop', resolve(repoRoot, 'apps/desktop/src')],
    ];
    const violations: string[] = [];

    for (const [owner, srcDir] of targets) {
      const allowed = ALLOWED_ZAIJI_IMPORTS[owner];
      for (const file of collectTsFiles(srcDir)) {
        for (const spec of readImports(file)) {
          if (/^@zaiji\/[^/]+\/src\b/.test(spec)) {
            violations.push(`${file} 越过公开出口深层引用内部目录: ${spec}`);
          }
          if (owner === 'apps/desktop' && spec.startsWith('@zaiji/game-assets/vite')) {
            violations.push(`${file} 前端运行态禁止导入 Node 构建插件入口: ${spec}`);
          }
          if (owner === 'logger' && /^(?:react|react-dom|three|@tauri-apps\/)/.test(spec)) {
            violations.push(`${file} @zaiji/logger 必须保持零第三方运行依赖: ${spec}`);
          }
          if (owner === 'ui' && /^(?:three|@tauri-apps\/)/.test(spec)) {
            violations.push(`${file} @zaiji/ui 禁止耦合 Three.js 或 Tauri 原生 API: ${spec}`);
          }
          const pkg = parseZaijiPackage(spec);
          if (pkg && !allowed.has(pkg)) {
            violations.push(`${owner} (${file}) 禁止逆向或越界引用 ${pkg}`);
          }
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it('@zaiji/stage3d 的式神分支与阴阳师分支保持正交零互引', () => {
    const shikigamiDir = resolve(repoRoot, 'packages/stage3d/src/shikigami');
    const onmyojiDir = resolve(repoRoot, 'packages/stage3d/src/onmyoji');
    const crossImports: string[] = [];

    for (const file of collectTsFiles(shikigamiDir)) {
      for (const spec of readImports(file)) {
        if (
          spec.startsWith('.') &&
          resolve(dirname(file), spec).replaceAll(sep, '/').includes('/onmyoji/')
        ) {
          crossImports.push(`${file} -> ${spec}`);
        }
      }
    }
    for (const file of collectTsFiles(onmyojiDir)) {
      for (const spec of readImports(file)) {
        if (
          spec.startsWith('.') &&
          resolve(dirname(file), spec).replaceAll(sep, '/').includes('/shikigami/')
        ) {
          crossImports.push(`${file} -> ${spec}`);
        }
      }
    }
    expect(crossImports).toEqual([]);
  });

  it('五大内部子包源码严格使用显式具名导出（禁用 export default 与 export *）', () => {
    const violations: string[] = [];
    const pkgDirs = ['logger', 'ui', 'game-assets', 'stage3d', 'asset-extractor'].map((name) =>
      resolve(repoRoot, `packages/${name}/src`),
    );

    for (const file of pkgDirs.flatMap(collectTsFiles)) {
      if (file.endsWith('.d.ts')) continue;
      const sf = ts.createSourceFile(
        file,
        readFileSync(file, 'utf8'),
        ts.ScriptTarget.Latest,
        true,
      );
      for (const stmt of sf.statements) {
        const hasDefaultMod =
          ts.canHaveModifiers(stmt) &&
          ts.getModifiers(stmt)?.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword);
        if (ts.isExportAssignment(stmt) || hasDefaultMod) {
          violations.push(`${file}: 禁用默认导出`);
        }
        if (ts.isExportDeclaration(stmt) && !stmt.exportClause) {
          violations.push(`${file}: 禁用 export * 通配导出`);
        }
      }
    }
    expect(violations).toEqual([]);
  });
});
