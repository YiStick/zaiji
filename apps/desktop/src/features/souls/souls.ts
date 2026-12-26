/**
 * @file 御魂字段的中文名称及显示方式；布尔值表示该属性是否使用百分比。
 */
import { formatDisplayNumber } from '../../shared/number-format';
export { soulDisplayIdentity } from './soul-identity';

/** 已核对属性的中文名称与百分比显示标记（严格沿用游戏原版词条文字）。 */
const attributes: Record<string, [string, boolean]> = {
  attackAdditionVal: ['攻击', false],
  attackAdditionRate: ['攻击加成', true],
  defenseAdditionVal: ['防御', false],
  defenseAdditionRate: ['防御加成', true],
  maxHpAdditionVal: ['生命', false],
  maxHpAdditionRate: ['生命加成', true],
  speedAdditionVal: ['速度', false],
  critRateAdditionVal: ['暴击', true],
  critPowerAdditionVal: ['暴击伤害', true],
  debuffEnhance: ['效果命中', true],
  debuffResist: ['效果抵抗', true],
};

/** 全部 11 项御魂主/副属性原版中文名称（全仓御魂展示唯一真相源）。 */
export const SOUL_ATTR_NAMES: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(attributes).map(([key, [label]]) => [key, label]),
);

/**
 * 根据装备类型编号返回普通御魂的 1 至 6 号位；特殊编号返回空值。
 * @param equipId 游戏返回的装备类型编号。
 * @returns 位置编号，非普通御魂时返回空值。
 */
export function soulPosition(equipId: number | null | undefined): number | null {
  if (typeof equipId !== 'number' || !Number.isInteger(equipId)) return null;
  /**
   * group：装备编号的前两位，用于区分普通御魂位置。
   */
  const group = Math.floor(equipId / 10000);
  return group >= 11 && group <= 16 ? group - 10 : null;
}

/**
 * 解码普通御魂类型编号中的星级，保留旧快照兼容；不根据强化等级推断。
 * @param equipId 游戏快照的装备类型编号，仅接受 11–16 组、尾段 1–6 的标准编号。
 * @returns 1–6 星，特殊、缺失或非法编号返回空值。
 */
export function soulStar(equipId: unknown): number | null {
  if (typeof equipId !== 'number' || !Number.isSafeInteger(equipId)) return null;
  if (soulPosition(equipId) === null) return null;
  /** star 是完整尾段，不只取个位，防止把未知的扩展编号误识别成普通御魂。 */
  const star = equipId % 10000;
  return star >= 1 && star <= 6 ? star : null;
}

/**
 * 将读取到的属性字典格式化为中文文本。
 * @param attrs 游戏返回的属性名与数值；缺失时显示未读取。
 * @param digits 最大小数位数，默认四位；自动去掉末尾零。
 * @returns 格式化的属性文本。
 */
export function formatSoulAttrs(
  attrs: Record<string, unknown> | null | undefined,
  digits = 4,
): string {
  if (!attrs || typeof attrs !== 'object') return '未读取';
  /**
   * entries：当前御魂的属性名和数值列表。
   */
  const entries = Object.entries(attrs);
  if (!entries.length) return '无';
  /**
   * key 和 value：单项属性的内部名称和实际数值。
   */
  return entries
    .map(([key, value]) => {
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        return `${attributes[key]?.[0] ?? key}：未知`;
      }
      /**
       * name 为中文属性名，percent 表示是否转换为百分比。
       */
      const [name, percent] = attributes[key] ?? [key, false];
      return `${name} +${formatDisplayNumber(percent ? value * 100 : value, digits)}${percent ? '%' : ''}`;
    })
    .join(' / ');
}
