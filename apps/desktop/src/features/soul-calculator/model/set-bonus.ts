/** @file 按已收录的普通御魂分类计算两件套基础面板加成。 */
import soulCatalog from '../../../shared/catalog/data/soul-catalog.json';
import { suitDirections } from '../../../shared/catalog/soul-directions';
import type { PanelBonus } from './panel';

/** 不同两件套方向的面板字段和加成；首领御魂不适用此表。 */
const bonuses: Record<string, { key: keyof PanelBonus; value: number }> = {
  暴击套: { key: 'crit', value: 0.15 },
  攻击套: { key: 'attackRate', value: 0.15 },
  生命套: { key: 'hpRate', value: 0.15 },
  防御套: { key: 'defenseRate', value: 0.3 },
  命中套: { key: 'effectHit', value: 0.15 },
  抵抗套: { key: 'effectResist', value: 0.15 },
  暴击伤害: { key: 'critDamage', value: 0.2 },
};
/** 套装编号对应的已核对名称。 */
const names: Record<string, string> = soulCatalog;

/**
 * 获取某套普通御魂的两件套属性。
 * @param suitId 套装编号。
 * @returns 属性及加成；未知套装或首领御魂返回空。
 */
export function setBonus(suitId: string): { key: keyof PanelBonus; value: number } | null {
  const name = names[suitId];
  if (!name) return null;
  const direction = Object.keys(bonuses).find((key) => suitDirections[key].includes(name));
  return direction ? bonuses[direction] : null;
}
