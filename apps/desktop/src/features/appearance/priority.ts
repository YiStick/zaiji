/** @file 根据现有外观资料确定可核实的稀有标签排序。 */
import type { AppearanceEntry } from './catalog';

/**
 * 返回皮肤资料中的展示优先级；没有对应标签不推断价格或稀有度。
 * @param entry 外观资料条目。
 * @returns 已标明臻藏、典藏、限定或其他的排序权重。
 */
export function appearancePriority(entry: AppearanceEntry): number {
  if (entry.kind !== 'skin') return 0;
  if (entry.name.includes('臻藏')) return 3;
  if (entry.tags?.includes('典藏收集')) return 2;
  if (entry.tags?.includes('限定')) return 1;
  return 0;
}
