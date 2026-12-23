/**
 * @file UI 组件库收拢硬门禁（规则 1 与入口 CSS 首行顺序）：基于 TypeScript AST 拦截裸原语与手写 Portal。
 */
import ts from 'typescript';

/** 门禁规则标识，便于 CLI 汇总与单测精准断言。 */
export type AdoptionRuleId =
  | 'no-bare-primitive'
  | 'no-raw-portal'
  | 'entry-css-order'
  | 'css-layer'
  | 'css-status-token'
  | 'css-boundary';

/** 单条 UI 收拢门禁违规记录。 */
export interface AdoptionViolation {
  /** 相对 apps/desktop 根目录的 POSIX 文件路径。 */
  readonly file: string;
  /** 1 起始行号。 */
  readonly line: number;
  /** 命中的规则标识。 */
  readonly rule: AdoptionRuleId;
  /** 中文违规说明与整改建议。 */
  readonly reason: string;
}

/** 客户端业务源码严禁直接书写的 7 类裸原生交互/布局标签（零白名单，统一经 @zaiji/ui 或 @zaiji/game-assets 消费）。 */
export const BANNED_HTML_TAGS: ReadonlySet<string> = new Set([
  'button',
  'input',
  'select',
  'textarea',
  'dialog',
  'table',
  'progress',
]);

/** 客户端三大窗口入口文件，须保证层叠样式入口早于一切本地业务组件导入。 */
export const ENTRY_FILES: readonly string[] = ['src/main.tsx', 'src/pet.tsx', 'src/pet-fengmo.tsx'];

/**
 * 解析并校验单个 TS/TSX 源码中的裸原生标签与手写 createPortal（零误报 AST 校验）。
 * @param relFile 相对 apps/desktop 的 POSIX 路径。
 * @param source 文件 UTF-8 源码文本。
 * @returns 检出的违规列表。
 */
export function auditTsxSource(relFile: string, source: string): AdoptionViolation[] {
  const kind = relFile.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sf = ts.createSourceFile(relFile, source, ts.ScriptTarget.Latest, true, kind);
  const violations: AdoptionViolation[] = [];
  const portalAliases = new Set<string>();

  /** 计算 AST 节点对应的 1 起始行号。@param node 目标节点。@returns 行号。 */
  const lineOf = (node: ts.Node): number =>
    sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;

  /** 递归遍历 AST 检查导入、JSX 原生标签与 createPortal 调用。@param node 当前节点。 */
  function visit(node: ts.Node): void {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const mod = node.moduleSpecifier.text;
      const bindings = node.importClause?.namedBindings;
      if ((mod === 'react-dom' || mod === 'react-dom/client') && bindings) {
        if (ts.isNamedImports(bindings)) {
          for (const elem of bindings.elements) {
            const imported = elem.propertyName?.text ?? elem.name.text;
            if (imported === 'createPortal') {
              portalAliases.add(elem.name.text);
              violations.push({
                file: relFile,
                line: lineOf(elem),
                rule: 'no-raw-portal',
                reason:
                  '禁止从 react-dom 导入 createPortal，浮层请统一使用 @zaiji/ui 的 Dialog/Drawer/Popover/Tooltip/ContextMenu',
              });
            }
          }
        }
      }
    }

    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      if (ts.isIdentifier(node.tagName) && BANNED_HTML_TAGS.has(node.tagName.text)) {
        violations.push({
          file: relFile,
          line: lineOf(node),
          rule: 'no-bare-primitive',
          reason: `禁止直接使用裸原生 <${node.tagName.text}>，请改用 @zaiji/ui 或 @zaiji/game-assets 对应组件`,
        });
      }
    }

    if (ts.isCallExpression(node)) {
      const expr = node.expression;
      const isDirectPortal =
        ts.isIdentifier(expr) && (expr.text === 'createPortal' || portalAliases.has(expr.text));
      const isMemberPortal =
        ts.isPropertyAccessExpression(expr) && expr.name.text === 'createPortal';
      if (isDirectPortal || isMemberPortal) {
        violations.push({
          file: relFile,
          line: lineOf(node),
          rule: 'no-raw-portal',
          reason: '禁止手写 createPortal(...)，浮层请统一通过 @zaiji/ui 承载',
        });
      }
    }

    ts.forEachChild(node, visit);
  }

  visit(sf);
  return violations;
}

/**
 * 校验三窗口入口的顶层导入顺序：层叠样式入口必须先于一切本地业务模块，且 pet 入口须先载入 @zaiji/ui 令牌层。
 * @param relFile 相对 apps/desktop 的 POSIX 路径。
 * @param source 文件 UTF-8 源码文本。
 * @returns 检出的入口导入顺序违规列表。
 */
export function auditEntryImportOrder(relFile: string, source: string): AdoptionViolation[] {
  const sf = ts.createSourceFile(relFile, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const violations: AdoptionViolation[] = [];
  let firstLocalCodeLine: number | null = null;
  let firstCssLine: number | null = null;
  let firstUiCssLine: number | null = null;
  let firstLocalCssLine: number | null = null;

  for (const stmt of sf.statements) {
    if (!ts.isImportDeclaration(stmt) || stmt.importClause?.isTypeOnly) continue;
    if (!ts.isStringLiteral(stmt.moduleSpecifier)) continue;
    const spec = stmt.moduleSpecifier.text;
    const line = sf.getLineAndCharacterOfPosition(stmt.getStart(sf)).line + 1;
    const isCss = spec.endsWith('.css');
    const isLocal = spec.startsWith('./') || spec.startsWith('../');

    if (isCss) {
      if (firstCssLine === null) firstCssLine = line;
      if (spec.startsWith('@zaiji/ui/styles/') && firstUiCssLine === null) firstUiCssLine = line;
      if (isLocal && firstLocalCssLine === null) firstLocalCssLine = line;
      if (firstLocalCodeLine !== null && line > firstLocalCodeLine) {
        violations.push({
          file: relFile,
          line,
          rule: 'entry-css-order',
          reason: `入口样式 "${spec}" 必须置顶于本地业务模块（第 ${firstLocalCodeLine} 行）之前，防止 @layer 注册顺序倒置`,
        });
      }
    } else if (isLocal && firstLocalCodeLine === null) {
      firstLocalCodeLine = line;
    }
  }

  if (firstCssLine === null) {
    violations.push({
      file: relFile,
      line: 1,
      rule: 'entry-css-order',
      reason: '窗口入口缺失顶层样式导入，无法锁定 @layer 层叠顺序',
    });
  }

  if (relFile === 'src/pet.tsx') {
    if (firstUiCssLine === null) {
      violations.push({
        file: relFile,
        line: 1,
        rule: 'entry-css-order',
        reason: '独立桌宠入口须先导入 @zaiji/ui/styles/*（含 @layer 顺序声明）再加载本地样式',
      });
    } else if (firstLocalCssLine !== null && firstLocalCssLine < firstUiCssLine) {
      violations.push({
        file: relFile,
        line: firstLocalCssLine,
        rule: 'entry-css-order',
        reason:
          '独立桌宠入口的本地样式早于 @zaiji/ui/styles/* 导入，会导致 @layer features 级联反转',
      });
    }
  }

  return violations;
}
