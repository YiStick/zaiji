/**
 * @file CSS 语义状态令牌误用护栏与顶层 @import 单向边界校验辅助模块。
 */
import type { AdoptionViolation } from './tsx-rules.ts';

/** 语义状态令牌匹配（用于核验普通容器/控件是否误用 info/warning/danger 状态色）。 */
const STATUS_TOKEN_RE = /--z-(?:info|warning|danger)-(?:bg|bd|fg)\b/;

/** 允许承接语义状态令牌的局部自定义属性名称关键词。 */
const STATUS_VAR_PROP_RE =
  /(?:warn|err|error|danger|info|alert|fail|state|track|amber|mild|innate|proficiency)/i;

/** 明确禁止承载语义状态令牌的普通装饰/容器/回退选择器片段。 */
const FORBIDDEN_GENERIC_SELECTOR_RE =
  /::backdrop|\.theme-preview|\.scene-mist|\.placeholder-stamp|\.soul-stats-main|\.appearance-tags|\.role-avatar|\.pet-settings-art/i;

/** 合法消费语义状态令牌的选择器必须携带的状态、告警、错误或破坏性语义标识。 */
const STATUS_SELECTOR_RE =
  /(?:error|(?<![a-z])err(?![a-z])|fail|alert|danger|delete|warn|conflict|missing|unowned|weak|--strong|overflow|ending|review|invalid|status|badge|callout|severity|innate|order-hint|order-tag|sa-stamp--danger|data-state\s*=\s*['"]?(?:fail|error|scan-error|warn)|data-action\s*=\s*['"]?review|data-review\s*=\s*['"]?true|data-ending\s*=\s*['"]?true|data-ownership\s*=\s*['"]?unowned|data-status\s*=\s*['"]?unowned|role\s*=\s*['"]?alert|aria-invalid)/i;

/** 禁止业务 CSS 通过 @import 越界引用开发态子包、子包内部 src 或跨仓相对路径。 */
const FORBIDDEN_IMPORT_RE =
  /(?:^@zaiji\/asset-extractor(?:\/|$)|^@zaiji\/[^/]+\/src(?:\/|$)|(?:^|\/)\.\.\/packages\/)/;

/**
 * 按文件路径返回允许声明的受控 CSS @layer 集合，确保业务样式不得侵入组件库底层。
 * @param relFile 相对 apps/desktop 的 POSIX 路径。
 * @returns 允许使用的层名集合。
 */
export function allowedLayersForFile(relFile: string): ReadonlySet<string> {
  if (relFile === 'src/shared/styles/ui-tokens.css') return new Set(['tokens']);
  if (relFile === 'src/shared/styles/zaiji-shell-20.css') return new Set(['styles']);
  if (relFile.startsWith('src/shared/styles/')) return new Set(['base', 'features']);
  return new Set(['features']);
}

/**
 * 校验单条 CSS 声明是否把语义状态令牌误用到普通控件/容器选择器上。
 * @param relFile 相对 apps/desktop 的 POSIX 路径。
 * @param selector 当前生效的选择器文本。
 * @param decl 单条 CSS 声明（不含分号）。
 * @param line 声明起始行号。
 * @returns 若违规返回违规对象，否则返回 null。
 */
export function checkStatusTokenDeclaration(
  relFile: string,
  selector: string,
  decl: string,
  line: number,
): AdoptionViolation | null {
  if (!STATUS_TOKEN_RE.test(decl)) return null;
  const colon = decl.indexOf(':');
  if (colon < 0) return null;
  const prop = decl.slice(0, colon).trim();
  if (prop.startsWith('--')) {
    return STATUS_VAR_PROP_RE.test(prop)
      ? null
      : {
          file: relFile,
          line,
          rule: 'css-status-token',
          reason: `普通语义变量 "${prop}" 禁止映射至状态令牌（--z-info/warning/danger-*），请改用中性或品牌令牌`,
        };
  }
  const parts = selector
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  const invalidPart =
    parts.length === 0
      ? selector || '<unknown>'
      : parts.find(
          (part) => FORBIDDEN_GENERIC_SELECTOR_RE.test(part) || !STATUS_SELECTOR_RE.test(part),
        );
  if (!invalidPart) return null;
  return {
    file: relFile,
    line,
    rule: 'css-status-token',
    reason: `普通选择器 "${invalidPart}" 禁止使用语义状态令牌（${decl.match(STATUS_TOKEN_RE)?.[0] ?? '--z-*'}），请改用中性/品牌令牌`,
  };
}

/**
 * 校验顶层分号语句（@import 边界与禁嵌套 layer()、@layer 顺序声明与 @charset）。
 * @param relFile 相对 apps/desktop 的 POSIX 路径。
 * @param stmt 去除注释的顶层语句。
 * @param line 语句起始行号。
 * @returns 检出的违规列表。
 */
export function checkTopLevelStatement(
  relFile: string,
  stmt: string,
  line: number,
): AdoptionViolation[] {
  const issues: AdoptionViolation[] = [];
  if (/^@charset\b/i.test(stmt)) return issues;
  if (/^@import\b/i.test(stmt)) {
    const targetMatch = stmt.match(/@import\s+(?:url\(\s*)?['"]([^'"]+)['"]/i);
    const target = targetMatch?.[1] ?? '';
    if (target && FORBIDDEN_IMPORT_RE.test(target)) {
      issues.push({
        file: relFile,
        line,
        rule: 'css-boundary',
        reason: `CSS 单向边界违规：禁止导入 "${target}"，仅允许通过运行态子包公开 exports 引用样式`,
      });
    }
    if (/\blayer\s*\(/i.test(stmt)) {
      issues.push({
        file: relFile,
        line,
        rule: 'css-layer',
        reason: '禁止使用 @import ... layer(...) 嵌套分层，请在目标 CSS 文件内部直接包裹 @layer',
      });
    }
    return issues;
  }
  if (/^@layer\s+[a-z0-9_,\s-]+$/i.test(stmt)) {
    if (relFile !== 'src/shared/styles/index.css') {
      issues.push({
        file: relFile,
        line,
        rule: 'css-layer',
        reason: '仅允许 src/shared/styles/index.css 声明全局 @layer 顺序语句',
      });
    }
    return issues;
  }
  issues.push({
    file: relFile,
    line,
    rule: 'css-layer',
    reason: `顶层语句 "${stmt.slice(0, 48)}" 未受控于 @layer，禁止未分层样式`,
  });
  return issues;
}
