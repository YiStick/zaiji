/** @file 防回归门禁：确保全仓 CSS 不再出现污染复选框/单选框的裸全局 input 盒模型规则。 */
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC_DIR = resolve('src');

/** 影响复选框/单选框外形的盒模型或尺寸属性。 */
const BOX_PROPERTY_RE = /\b(?:width|min-width|height|min-height|padding|border|background)\s*:/;

/** 会强行改变文本/数字输入框宽度的属性。 */
const WIDTH_PROPERTY_RE = /\b(?:width|min-width)\s*:/;

/** 按顶层逗号拆分选择器组，避免拆开 :is(...) / :where(...) / :not(...) 括号内的逗号。@param group 选择器组文本。@returns 顶层选择器列表。 */
function splitTopLevelSelectors(group: string): string[] {
  const result: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < group.length; i += 1) {
    const ch = group[i];
    if (ch === '(') depth += 1;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (ch === ',' && depth === 0) {
      result.push(group.slice(start, i).trim());
      start = i + 1;
    }
  }
  const tail = group.slice(start).trim();
  if (tail) result.push(tail);
  return result;
}

/** 判断单条选择器是否为无容器作用域的全局输入宽度规则。@param selector 单条选择器。@returns 是否存在全局宽度污染风险。 */
function isUnscopedInputWidthSelector(selector: string): boolean {
  if (!/(?<![a-zA-Z0-9_-])input(?![a-zA-Z0-9_-])/.test(selector)) return false;
  if (
    selector.includes("input[type='checkbox']") ||
    selector.includes("input[type='radio']") ||
    selector.includes("input[type='range']")
  ) {
    return false;
  }
  // 必须挂在明确容器/组件类名或 id 作用域下，禁止裸 input / input:not(...) 污染全仓表单。
  return !/[.#][a-zA-Z_-]/.test(selector);
}

/** 允许使用局部容器 input 规则的纯文本框或专用自定义控件前缀。 */
const SAFE_SCOPED_INPUT_CONTAINERS = [
  '.pet-source-field input',
  '.quiz-keyword input',
  '.lc-crit-quick-row input',
  '.recommendation-filters input',
  '.rule-switch input',
  '.rule-param-pill input',
  '.discard-filters input',
  '.soul-plans-search input',
  '.team-preset-filters input',
  '.appearance-tools input',
  '.hunling-tools .filters input',
];

/** 递归收集 src 下所有维护 CSS 文件。@param directory 目录。@returns 绝对路径列表。 */
function collectCssFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = join(directory, entry.name);
    if (entry.isDirectory()) return collectCssFiles(file);
    return entry.name.endsWith('.css') ? [file] : [];
  });
}

/** 判断单条选择器是否会无差别命中原生 checkbox 或 radio。@param selector 单条选择器。@returns 是否存在污染风险。 */
function isUnsafeBareInputSelector(selector: string): boolean {
  if (!/(?<![a-zA-Z0-9_-])input(?![a-zA-Z0-9_-])/.test(selector)) return false;
  if (
    selector.includes(':has(') ||
    selector.includes('::placeholder') ||
    selector.includes(':focus') ||
    selector.includes(':checked')
  ) {
    return false;
  }
  if (
    /input\[type=/.test(selector) ||
    /input:is\(\[type=/.test(selector) ||
    /input\.[a-zA-Z_-]/.test(selector) ||
    (/input:not\(\[type=['"]checkbox['"]\]\)/.test(selector) &&
      selector.includes(":not([type='radio'])"))
  ) {
    return false;
  }
  if (SAFE_SCOPED_INPUT_CONTAINERS.some((allowed) => selector.includes(allowed))) {
    return false;
  }
  return true;
}

describe('全仓 CSS 复选框与单选框防污染门禁', () => {
  it('shared/styles/ui-controls.css 位于 @layer base 且已剥离裸 checkbox/radio 覆盖规则', () => {
    const uiControls = readFileSync(join(SRC_DIR, 'shared/styles/ui-controls.css'), 'utf8');
    expect(uiControls).toContain('@layer base');
    expect(uiControls).not.toContain(":where(input[type='checkbox']");
  });

  it('全仓 CSS 不存在会把 width/height/padding 污染到 checkbox 或 radio 的裸 input 规则', () => {
    const violations: string[] = [];
    for (const file of collectCssFiles(SRC_DIR)) {
      const text = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
      for (const match of text.matchAll(/([^{}@]+)\{([^{}]+)\}/g)) {
        const selectorGroup = match[1].trim();
        const body = match[2];
        if (!BOX_PROPERTY_RE.test(body)) continue;
        for (const selector of splitTopLevelSelectors(selectorGroup)) {
          if (isUnsafeBareInputSelector(selector)) {
            violations.push(`${relative(SRC_DIR, file)} :: ${selector}`);
          }
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it('全仓 CSS 不存在无容器作用域的全局 input 宽度规则（防止 160px 等规则污染窄栏表单）', () => {
    const violations: string[] = [];
    for (const file of collectCssFiles(SRC_DIR)) {
      const text = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
      for (const match of text.matchAll(/([^{}@]+)\{([^{}]+)\}/g)) {
        const selectorGroup = match[1].trim();
        const body = match[2];
        if (!WIDTH_PROPERTY_RE.test(body)) continue;
        for (const selector of splitTopLevelSelectors(selectorGroup)) {
          if (isUnscopedInputWidthSelector(selector)) {
            violations.push(`${relative(SRC_DIR, file)} :: ${selector}`);
          }
        }
      }
    }
    expect(violations).toEqual([]);
  });
});
