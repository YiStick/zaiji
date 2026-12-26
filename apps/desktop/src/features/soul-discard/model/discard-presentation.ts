/** @file 定义整理卡片属性的默认小数位数、数值格式化、视觉分档与副属性四级对比映射，原始精度不变。 */
import { formatDisplayNumber } from '../../../shared/number-format';
import type { RuleEvaluationRow } from './rule-preset-engine';

/** 整理卡片的属性默认最多显示两位小数；原始值、评分和排序精度不变。 */
export const discardAttributeDigits = 2;

/** 卡片视觉语义分档。 */
export type DiscardCardTone = 'keep' | 'strong' | 'moderate' | 'redundancy';

/** 百分比展示的御魂属性字段集合。 */
const percentKeys = new Set([
  'attackAdditionRate',
  'defenseAdditionRate',
  'maxHpAdditionRate',
  'critRateAdditionVal',
  'critPowerAdditionVal',
  'debuffEnhance',
  'debuffResist',
]);

/** 格式化单条属性数值（固定最多 2 位小数，不改动原始精度）。@param key 字段键。@param value 数值。@returns 展示文本。 */
export function formatDiscardAttrVal(key: string, value: number): string {
  const percent = percentKeys.has(key);
  return `+${formatDisplayNumber(percent ? value * 100 : value, discardAttributeDigits)}${percent ? '%' : ''}`;
}

/** 映射卡片视觉档位，避免嵌套三元表达式。@param row 评估结果。@param kept 是否手动保留。@returns 视觉分档。 */
export function resolveDiscardCardTone(row: RuleEvaluationRow, kept: boolean): DiscardCardTone {
  if (kept || row.status === 'keep') return 'keep';
  if (row.discardCategory === 'redundancy') return 'redundancy';
  if (row.discardCategory === 'moderate') return 'moderate';
  return 'strong';
}

/** 映射卡片右上角分级徽章文案。@param row 评估结果。@param kept 是否手动保留。@param tone 视觉档位。@returns 徽章文案。 */
export function resolveDiscardCardBadge(
  row: RuleEvaluationRow,
  kept: boolean,
  tone: DiscardCardTone,
): string {
  if (kept) return '手动保留';
  if (row.status === 'keep') return '规则保留';
  if (tone === 'redundancy') return '轻度建议弃置 · 同款冗余';
  if (tone === 'moderate') return '一般建议弃置';
  return '强烈建议弃置';
}

/** 映射初始腿数中文说明。@param initialLegs 初始腿数。@returns 中文说明。 */
export function resolveInitialLegsText(initialLegs: number | null): string {
  if (initialLegs === 2) return '2腿双瘸腿';
  if (initialLegs === 3) return '3腿单瘸腿';
  if (initialLegs === 4) return '满4腿';
  return '腿数未知';
}

/** 格式化单条副属性的有效/歪强化徽标文案（配合紧凑微标签样式展示）。@param item 副属性明细。@returns 徽标文案。 */
export function formatSubstatTag(item: RuleEvaluationRow['substats'][number]): string {
  if (item.isEffective) {
    return item.upgradeCount > 0 ? `有效 +${item.upgradeCount}次` : '初始有效';
  }
  return item.upgradeCount > 0 ? `歪 +${item.upgradeCount}次` : '歪';
}

/** 依据有效性与强化次数映射副属性四级对比类名（有效命中 / 初始有效 / 歪强化告警 / 初始歪腿）。@param item 副属性明细。@returns 类名。 */
export function resolveSubstatRowClass(item: RuleEvaluationRow['substats'][number]): string {
  if (item.isEffective) {
    return item.upgradeCount > 0
      ? 'discard-substat-row discard-substat-row--effective discard-substat-row--effective-hit'
      : 'discard-substat-row discard-substat-row--effective';
  }
  if (item.upgradeCount >= 2) {
    return 'discard-substat-row discard-substat-row--wasted discard-substat-row--wasted-warn discard-substat-row--wasted-danger';
  }
  return item.upgradeCount > 0
    ? 'discard-substat-row discard-substat-row--wasted discard-substat-row--wasted-warn'
    : 'discard-substat-row discard-substat-row--wasted';
}

/** 拆分卡片底部流派前缀与判定原因，方便层次化着色展示。@param row 评估结果。@returns 流派前缀与原因明细。 */
export function splitMatchedLine(row: RuleEvaluationRow): { heading: string; reason: string } {
  const flowName = row.bestArchetype
    ? `${row.bestArchetype} ${row.bestArchetypeName ?? row.bestGroupName ?? ''}`.trim()
    : (row.bestGroupName ?? '无匹配流派');
  const heroPart = row.bestHeroes.length > 0 ? `（${row.bestHeroes.slice(0, 2).join(' / ')}）` : '';
  return {
    heading: `${flowName}${heroPart}`,
    reason: row.failReason ?? row.protectionReason ?? '已达保留线',
  };
}
