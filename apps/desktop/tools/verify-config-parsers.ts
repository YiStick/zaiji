/** @file Vite 配置 AST 解析与 Cargo.toml 全依赖表解析辅助，供配置不变量门禁消费。 */
import { parseForESLint } from '@typescript-eslint/parser';

/** 判断未知值是否为普通字典对象。 */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** 读取 ESTree 属性节点键名（兼容 Identifier 与字符串 Literal）。 */
function readPropKeyName(prop: Record<string, unknown>): string | null {
  if (prop.computed === true || !isRecord(prop.key)) return null;
  if (prop.key.type === 'Identifier' && typeof prop.key.name === 'string') return prop.key.name;
  if (prop.key.type === 'Literal' && typeof prop.key.value === 'string') return prop.key.value;
  return null;
}

/** 递归遍历 ESTree 节点定位 `optimizeDeps.exclude` 数组字面量元素列表。 */
function findOptimizeExcludeElements(node: unknown): readonly unknown[] | null {
  if (!isRecord(node)) return null;
  if (node.type === 'ObjectExpression' && Array.isArray(node.properties)) {
    for (const prop of node.properties) {
      if (!isRecord(prop) || prop.type !== 'Property') continue;
      if (readPropKeyName(prop) === 'optimizeDeps' && isRecord(prop.value)) {
        if (prop.value.type === 'ObjectExpression' && Array.isArray(prop.value.properties)) {
          for (const sub of prop.value.properties) {
            if (!isRecord(sub) || sub.type !== 'Property') continue;
            if (
              readPropKeyName(sub) === 'exclude' &&
              isRecord(sub.value) &&
              sub.value.type === 'ArrayExpression' &&
              Array.isArray(sub.value.elements)
            ) {
              return sub.value.elements;
            }
          }
        }
      }
    }
  }
  for (const val of Object.values(node)) {
    if (Array.isArray(val)) {
      for (const item of val) {
        const hit = findOptimizeExcludeElements(item);
        if (hit) return hit;
      }
    } else if (isRecord(val) && typeof val.type === 'string') {
      const hit = findOptimizeExcludeElements(val);
      if (hit) return hit;
    }
  }
  return null;
}

/**
 * 通过 TypeScript AST 精确提取 `vite.config.ts` 中 `optimizeDeps.exclude` 字符串字面量集合。
 * @param source Vite 配置文件源码。
 * @param filePath 文件绝对路径（供解析器上下文使用）。
 * @returns 已声明排除的子包名称集合；未配置时返回 null。
 */
export function extractViteOptimizeExcludeFromAst(
  source: string,
  filePath: string,
): Set<string> | null {
  const { ast } = parseForESLint(source, { filePath, sourceType: 'module' });
  const foundArray = findOptimizeExcludeElements(ast);
  if (!foundArray) return null;
  const items = new Set<string>();
  for (const elem of foundArray) {
    if (isRecord(elem) && elem.type === 'Literal' && typeof elem.value === 'string') {
      items.add(elem.value);
    }
  }
  return items;
}

/**
 * 检查 Cargo.toml 所有依赖表（含 `[target.*.dependencies]`、`[dev-dependencies]` 与子表头 `[*.dependencies.tauri*]`）是否依赖 tauri。
 * @param rawToml Cargo.toml 原文。
 * @returns 是否检出任何 tauri 相关依赖。
 */
export function cargoTomlDependsOnTauri(rawToml: string): boolean {
  let inDepTable = false;
  for (const rawLine of rawToml.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line) continue;
    const headerMatch = /^\[([^\]]+)\]$/.exec(line);
    if (headerMatch) {
      const header = headerMatch[1]!.trim().toLowerCase();
      if (/(?:^|\.)(?:dev-|build-)?dependencies\.tauri(?:[-_][a-z0-9_-]+)?(?:\.|$)/.test(header)) {
        return true;
      }
      inDepTable = /(?:^|\.)(?:dev-|build-)?dependencies$/.test(header);
      continue;
    }
    if (inDepTable && /^(?:["']?tauri(?:[-_][a-z0-9_-]+)?["']?)\s*=/.test(line.toLowerCase())) {
      return true;
    }
    if (inDepTable && /package\s*=\s*["']tauri(?:[-_][a-z0-9_-]+)?["']/i.test(line)) {
      return true;
    }
  }
  return false;
}
