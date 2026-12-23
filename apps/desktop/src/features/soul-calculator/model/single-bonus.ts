/** @file 映射游戏首领御魂单件固有属性，缺失时不猜测。 */
import type { SoulRecord } from '../../../shared/types/account-types';
import type { PanelBonus } from './panel';
import { soulInnateAttrs } from '../../souls/bonuses';
import { formatSoulAttrs } from '../../souls/souls';

/** 只转换计算面板字段，不再维护第二份首领编号和数值映射。 */
const panelKeys: Readonly<Record<string, keyof PanelBonus>> = {
  attackAdditionRate: 'attackRate',
  maxHpAdditionRate: 'hpRate',
  defenseAdditionRate: 'defenseRate',
  critRateAdditionVal: 'crit',
  debuffEnhance: 'effectHit',
  debuffResist: 'effectResist',
};

/**
 * 获取单件固有属性；已知首领御魂缺失或编号无效时返回空。
 * @param soul 当前御魂快照。
 * @returns 已识别的属性、无固有属性标记，或缺失标记。
 */
export function singleBonus(
  soul: SoulRecord,
): { key: keyof PanelBonus; value: number } | false | null {
  const attrs = soulInnateAttrs(soul);
  if (!attrs) return attrs;
  const [field, value] = Object.entries(attrs)[0];
  const key = panelKeys[field];
  return key ? { key, value } : null;
}

/**
 * 格式化首领御魂单件固有属性。
 * @param soul 当前御魂快照。
 * @param digits 最大小数位，默认四位且不补零。
 * @returns 已读取的属性文本；普通御魂和未知数据返回空。
 */
export function singleBonusText(soul: SoulRecord, digits = 4): string | null {
  const attrs = soulInnateAttrs(soul);
  return attrs ? formatSoulAttrs(attrs, digits) : null;
}
