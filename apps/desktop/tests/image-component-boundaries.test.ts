/** @file 约束原生图片入口，避免开发可见但生产转换后仍请求已移除 PNG 的回归。 */
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import ts from 'typescript';
import { expect, it } from 'vitest';

/**
 * 收集指定目录下全部 TSX 文件中的裸原生 `<img>` 节点（调用方可按规则放行特例）。
 * @param baseDir 扫描根目录。
 * @param isAllowed 特例判定回调，返回 true 表示允许该文件/节点使用原生 img。
 * @returns 违规的相对 POSIX 路径列表。
 */
function findUnexpectedRawImg(
  baseDir: string,
  isAllowed: (
    relFile: string,
    node: ts.JsxOpeningElement | ts.JsxSelfClosingElement,
    tree: ts.SourceFile,
  ) => boolean,
): string[] {
  const failures: string[] = [];
  for (const relative of readdirSync(baseDir, { recursive: true, encoding: 'utf8' }).filter(
    (file) => file.endsWith('.tsx'),
  )) {
    const relFile = relative.replaceAll('\\', '/');
    const fullPath = join(baseDir, relative);
    const tree = ts.createSourceFile(
      relFile,
      readFileSync(fullPath, 'utf8'),
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TSX,
    );
    function visit(node: ts.Node): void {
      if (
        (ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) &&
        node.tagName.getText(tree) === 'img' &&
        !isAllowed(relFile, node, tree)
      ) {
        failures.push(relFile);
      }
      ts.forEachChild(node, visit);
    }
    visit(tree);
  }
  return failures;
}

it('动态界面图片统一经过发布解析，仅原生品牌图标保留原 img', () => {
  const failures = findUnexpectedRawImg('src', (relFile, node, tree) => {
    if (relFile === 'shared/components/AssetImage.tsx') return true;
    const src = node.attributes.properties.find(
      (attribute) => ts.isJsxAttribute(attribute) && attribute.name.getText(tree) === 'src',
    );
    return Boolean(
      src &&
      ts.isJsxAttribute(src) &&
      src.initializer &&
      ts.isStringLiteral(src.initializer) &&
      src.initializer.text.startsWith('/assets/branding/'),
    );
  });
  expect(failures).toEqual([]);
});

it('@zaiji/game-assets 底层组件统一经 GameAssetImg 渲染，禁止裸原生 img 绕过发布解析', () => {
  const gameAssetsSrc = resolve('../../packages/game-assets/src');
  const failures = findUnexpectedRawImg(
    gameAssetsSrc,
    (relFile) => relFile === 'components/GameAssetImageContext.tsx',
  );
  expect(failures).toEqual([]);
});
