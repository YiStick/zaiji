/** @file 验证共享层依赖方向和功能公共入口，防止内部组件及 Hook 再被跨功能引用。 */
import { readFileSync, readdirSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import ts from 'typescript';
import { expect, it } from 'vitest';
import { featurePublicModules } from '../tools/feature-public-modules';

/** 收集维护源码。@param directory 当前源码目录。@returns 全部 TypeScript 和 TSX 文件路径。 */
function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((item) => {
    /** file 为当前条目的完整路径，目录按源码结构递归。 */
    const file = join(directory, item.name);
    return item.isDirectory() ? sourceFiles(file) : /\.tsx?$/.test(item.name) ? [file] : [];
  });
}

/** 解析源码导入。@param directory 检查根目录。@returns 静态、类型和动态导入的来源及相对目标。 */
function dependencies(directory: string) {
  return sourceFiles(directory).flatMap((file) => {
    /** source 为实际源码；info 用 TypeScript 识别导入，避免匹配到注释。 */
    const source = readFileSync(file, 'utf8');
    const info = ts.preProcessFile(source);
    return info.importedFiles
      .filter((item) => item.fileName.startsWith('.'))
      .map((item) => ({
        file: resolve(file).replaceAll('\\', '/'),
        target: resolve(dirname(file), item.fileName).replaceAll('\\', '/'),
      }));
  });
}

it('共享层不引用应用层或功能层', () => {
  expect(
    dependencies('src/shared').filter((item) => /\/src\/(app|features)\//.test(item.target)),
  ).toEqual([]);
});

it('跨功能复用通过公共入口，不引用另一功能的内部目录', () => {
  /** invalid 核对显式登记的领域入口，根级文件也不自动公开。 */
  const invalid = dependencies('src/features').filter((item) => {
    /** from、to 为来源及目标的功能编号；内部目录不是公共接口。 */
    const from = /\/src\/features\/([^/]+)/.exec(item.file)?.[1];
    const target = item.target.split('/src/features/')[1]?.replace(/\.tsx?$/, '');
    const to = target?.split('/')[0];
    return to !== undefined && from !== to && !featurePublicModules.has(target!);
  });
  expect(invalid).toEqual([]);
});

it('纯业务模型不引用 React Hook、展示组件或外部适配', () => {
  expect(
    dependencies('src/features').filter(
      (item) => /\/model\//.test(item.file) && /\/(hooks|components|services)\//.test(item.target),
    ),
  ).toEqual([]);
});

it('客户端源码不反向引用测试或构建工具', () => {
  expect(dependencies('src').filter((item) => /\/(tests|tools)\//.test(item.target))).toEqual([]);
});

it('纯模型不直接调用原生命令、浏览器存储或网络', () => {
  /** forbidden 记录模型中不应出现的外部适配入口。 */
  const forbidden: string[] = [];
  for (const file of sourceFiles('src/features').filter((file) => /[\\/]model[\\/]/.test(file))) {
    const text = readFileSync(file, 'utf8');
    if (
      ts.preProcessFile(text).importedFiles.some((item) => item.fileName.startsWith('@tauri-apps/'))
    )
      forbidden.push(file);
    const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
    /** 检查直接外部访问，不匹配注释和字符串。@param node 当前语法节点。@returns 无返回值。 */
    function visit(node: ts.Node): void {
      if (
        ts.isIdentifier(node) &&
        ['indexedDB', 'localStorage', 'sessionStorage', 'fetch'].includes(node.text)
      )
        forbidden.push(file);
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
  expect(forbidden).toEqual([]);
});

it('组件、Hook 与普通模块采用可识别的文件命名', () => {
  const invalid = sourceFiles('src').filter((file) => {
    /** name 保留 Worker 与声明后缀；主入口采用工具约定名称。 */
    const name = basename(file);
    if (name.endsWith('.tsx')) return !/^(?:[A-Z][\w]*|main|pet|pet-fengmo)\.tsx$/.test(name);
    return !/^(?:use[A-Z][\w]*|[a-z0-9]+(?:-[a-z0-9]+)*)(?:\.worker|\.d)?\.ts$/.test(name);
  });
  expect(invalid).toEqual([]);
});

it('静态运行依赖不存在循环，类型引用和惰性加载单独处理', () => {
  /** graph 只记录实际运行的相对导入和重导出。 */
  const graph = new Map<string, string[]>();
  for (const file of sourceFiles('src')) {
    const source = ts.createSourceFile(
      file,
      readFileSync(file, 'utf8'),
      ts.ScriptTarget.Latest,
      true,
    );
    const edges: string[] = [];
    for (const statement of source.statements) {
      if (!ts.isImportDeclaration(statement) && !ts.isExportDeclaration(statement)) continue;
      if (!statement.moduleSpecifier || !ts.isStringLiteral(statement.moduleSpecifier)) continue;
      if (ts.isImportDeclaration(statement) && statement.importClause?.isTypeOnly) continue;
      if (ts.isExportDeclaration(statement) && statement.isTypeOnly) continue;
      const bindings = ts.isImportDeclaration(statement)
        ? statement.importClause?.namedBindings
        : statement.exportClause;
      if (
        bindings &&
        'elements' in bindings &&
        bindings.elements.length &&
        bindings.elements.every((item) => item.isTypeOnly)
      )
        continue;
      const target = statement.moduleSpecifier.text;
      if (target.startsWith('.')) edges.push(resolve(dirname(file), target).replace(/\.tsx?$/, ''));
    }
    graph.set(resolve(file).replace(/\.tsx?$/, ''), edges);
  }
  /** visited 避免重复检查；stack 保留当前依赖链以输出具体环路。 */
  const visited = new Set<string>();
  const stack: string[] = [];
  const cycles: string[][] = [];
  /** 遍历当前模块的静态依赖。@param file 模块绝对路径。@returns 无返回值。 */
  function visit(file: string): void {
    const index = stack.indexOf(file);
    if (index >= 0) {
      cycles.push([...stack.slice(index), file]);
      return;
    }
    if (visited.has(file)) return;
    visited.add(file);
    stack.push(file);
    graph.get(file)?.forEach(visit);
    stack.pop();
  }
  graph.forEach((_, file) => visit(file));
  expect(cycles).toEqual([]);
});
