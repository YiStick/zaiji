/** @file 按已核实的御魂两件套属性或首领类别筛选。 */
import soulCatalog from '../../../shared/catalog/data/soul-catalog.json';
import { suitDirections } from '../../../shared/catalog/soul-directions';
import type { DataRow } from '../../../shared/types/account-types';

/** 两件套属性筛选项与资料分类对应的名称。 */
export const soulAttributeOptions = [
  ['攻击套', '攻击加成'],
  ['暴击套', '暴击'],
  ['暴击伤害', '暴击伤害'],
  ['防御套', '防御加成'],
  ['生命套', '生命加成'],
  ['速度', '速度'],
  ['命中套', '效果命中'],
  ['抵抗套', '效果抵抗'],
] as const;

/**
 * 按套装名称检查已核实的两件套属性或首领类别。
 * @param row 当前御魂展示行。
 * @param value 套装属性分类、boss 或 all。
 * @returns 该御魂是否匹配。
 */
export function matchesSoulAttribute(row: DataRow, value: string): boolean {
  if (value === 'all') return true;
  /** 优先使用套装编号对应的标准名称，缺失时使用读取名称。 */
  const names: Record<string, string> = soulCatalog;
  const name = names[String(row.suitId)] ?? row.name;
  return (
    typeof name === 'string' &&
    (suitDirections[value === 'boss' ? '首领御魂' : value] ?? []).includes(name)
  );
}
