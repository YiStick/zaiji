/** @file 约束原生图片入口，避免开发可见但生产转换后仍请求已移除 PNG 的回归。 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { expect, it } from 'vitest';

it('动态界面图片统一经过发布解析，仅原生品牌图标保留原 img', () => {
  /** failures 收集真实 JSX 图片入口，而不是按字符串误判注释和模板文本。 */
  const failures: string[] = [];
  for (const relative of readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((file) =>
    file.endsWith('.tsx'),
  )) {
    /** file、tree 为实际源码及 TypeScript JSX 语法树。 */
    const file = join('src', relative).replaceAll('\\', '/');
    if (file === 'src/shared/components/AssetImage.tsx') continue;
    const tree = ts.createSourceFile(
      file,
      readFileSync(file, 'utf8'),
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TSX,
    );
    /** 访问真实原生图片属性。@param node 当前 AST 节点。@returns 无返回值。 */
    function visit(node: ts.Node): void {
      if (
        (ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) &&
        node.tagName.getText(tree) === 'img'
      ) {
        /** src 只允许明确不参与转换的品牌静态字面量，动态地址必须走公共组件。 */
        const src = node.attributes.properties.find(
          (attribute) => ts.isJsxAttribute(attribute) && attribute.name.getText(tree) === 'src',
        );
        if (
          !src ||
          !ts.isJsxAttribute(src) ||
          !src.initializer ||
          !ts.isStringLiteral(src.initializer) ||
          !src.initializer.text.startsWith('/assets/branding/')
        )
          failures.push(file);
      }
      ts.forEachChild(node, visit);
    }
    visit(tree);
  }
  expect(failures).toEqual([]);
});
