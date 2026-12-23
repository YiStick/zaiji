/**
 * @file UI 组件库收拢硬门禁（规则 2 与规则 3）：字符级 CSS 块扫描，校验 @layer 全覆盖与状态令牌护栏。
 */
import {
  allowedLayersForFile,
  checkStatusTokenDeclaration,
  checkTopLevelStatement,
} from './css-status-rules.ts';
import type { AdoptionViolation } from './tsx-rules.ts';

/**
 * 基于字符级词法扫描校验单个 CSS 文件的 @layer 包裹、状态令牌使用与导入边界。
 * @param relFile 相对 apps/desktop 的 POSIX 路径。
 * @param rawCss CSS 文件原始文本。
 * @returns 检出的违规列表。
 */
export function auditCssSource(relFile: string, rawCss: string): AdoptionViolation[] {
  const allowedLayers = allowedLayersForFile(relFile);
  const violations: AdoptionViolation[] = [];
  const selStack: string[] = [];
  let i = 0;
  let line = 1;
  let depth = 0;
  let inKeyframesDepth: number | null = null;
  let inStr: string | null = null;
  let buf = '';
  let bufLine = 1;

  /** 对当前声明缓冲区执行状态令牌检查（跳过 @keyframes 内部）。@param text 声明文本。@param ln 行号。 */
  const flushDecl = (text: string, ln: number): void => {
    const trimmed = text.trim();
    if (!trimmed || depth === 0 || inKeyframesDepth !== null) return;
    const selector = [...selStack].reverse().find(Boolean) ?? '';
    const issue = checkStatusTokenDeclaration(relFile, selector, trimmed, ln);
    if (issue) violations.push(issue);
  };

  while (i < rawCss.length) {
    const ch = rawCss[i];
    const next = rawCss[i + 1];
    if (inStr) {
      if (ch === '\\') {
        buf += ch + (next ?? '');
        i += 2;
        continue;
      }
      if (ch === inStr) inStr = null;
      if (ch === '\n') line += 1;
      buf += ch;
      i += 1;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < rawCss.length && !(rawCss[i] === '*' && rawCss[i + 1] === '/')) {
        if (rawCss[i] === '\n') line += 1;
        i += 1;
      }
      i += 2;
      continue;
    }
    if (ch === '"' || ch === "'") {
      inStr = ch;
      if (!buf.trim()) bufLine = line;
      buf += ch;
      i += 1;
      continue;
    }
    if (ch === '{') {
      const header = buf.replace(/\s+/g, ' ').trim();
      depth += 1;
      if (depth === 1) {
        const layerMatch = /^@layer\s+([a-zA-Z0-9_-]+)$/.exec(header);
        if (layerMatch) {
          if (!allowedLayers.has(layerMatch[1])) {
            violations.push({
              file: relFile,
              line: bufLine,
              rule: 'css-layer',
              reason: `文件禁止使用 @layer ${layerMatch[1]}，允许层：${[...allowedLayers].join(', ')}`,
            });
          }
          selStack.push('');
        } else if (/^@(?:-webkit-)?keyframes\b/i.test(header)) {
          inKeyframesDepth = 1;
          selStack.push('');
        } else {
          violations.push({
            file: relFile,
            line: bufLine,
            rule: 'css-layer',
            reason: `顶层规则 "${header.slice(0, 48)}" 未包裹在 @layer ${[...allowedLayers].join('/')} { ... } 内`,
          });
          selStack.push(header.startsWith('@') ? '' : header);
        }
      } else {
        if (/^@(?:-webkit-)?keyframes\b/i.test(header) && inKeyframesDepth === null) {
          inKeyframesDepth = depth;
        }
        selStack.push(header.startsWith('@') ? '' : header);
      }
      buf = '';
      bufLine = line;
      i += 1;
      continue;
    }
    if (ch === '}') {
      flushDecl(buf, bufLine);
      if (inKeyframesDepth === depth) inKeyframesDepth = null;
      depth = Math.max(0, depth - 1);
      selStack.pop();
      buf = '';
      bufLine = line;
      i += 1;
      continue;
    }
    if (ch === ';') {
      const trimmed = buf.replace(/\s+/g, ' ').trim();
      if (depth === 0 && trimmed) {
        violations.push(...checkTopLevelStatement(relFile, trimmed, bufLine));
      } else {
        flushDecl(buf, bufLine);
      }
      buf = '';
      bufLine = line;
      i += 1;
      continue;
    }
    if (ch === '\n') line += 1;
    if (!buf.trim() && ch.trim()) bufLine = line;
    buf += ch;
    i += 1;
  }

  return violations;
}
