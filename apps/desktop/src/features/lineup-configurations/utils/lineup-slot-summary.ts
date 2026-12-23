/** @file 槽位卡与一图流共用的纯展示摘要工具：汇总面板门槛、额外属性计数、增伤徽标与技能等级串。 */
import {
  getSoulMetricMeta,
  isPercentSoulMetric,
  isSoulDamageBonusMetric,
} from '../../../shared/model/soul-metric-catalog';
import { resolveSlotCalculatorMetric } from '../model/lineup-stat-adapter';
import type {
  ExtraAttrBonus,
  ShikigamiSlotConfig,
  SlotAccountHealth,
  SlotSoulRequirement,
  StatBound,
} from '../model/lineup-types';

/** 面板门槛的短前缀映射，确保在紧凑槽位卡与一图流中不折行溢出。 */
const SHORT_STAT_LABELS: Readonly<Record<string, string>> = {
  crit: '暴击',
  critDamage: '爆伤',
  attack: '攻击',
  hp: '生命',
  defense: '防御',
  effectHit: '命中',
  effectResist: '抵抗',
  damage: '伤',
  hpDamage: '生伤',
  defenseDamage: '防伤',
  healing: '治疗',
  shield: '护盾',
  damageExpectation: '期望',
  hitPlusResist: '命抗',
};

/** 统计已填写的非零额外属性项数。@param extra 额外属性加成对象。@returns 非零项数。 */
export function countExtraAttrBonus(extra: ExtraAttrBonus): number {
  let count = 0;
  for (const val of Object.values(extra)) {
    if (typeof val === 'number' && Number.isFinite(val) && val !== 0) count += 1;
  }
  return count;
}

/** 格式化单条非速度面板门槛（如 `爆伤≥280%`、`防御2200~2800`）。@param bound 区间约束。@returns 紧凑中文摘要。 */
export function formatCompactBound(bound: StatBound): string | null {
  if (bound.min === null && bound.max === null) return null;
  const label = SHORT_STAT_LABELS[bound.stat] ?? getSoulMetricMeta(bound.stat)?.name ?? bound.stat;
  const unit = isPercentSoulMetric(bound.stat) ? '%' : '';
  if (bound.min !== null && bound.max !== null) {
    return `${label}${bound.min}~${bound.max}${unit}`;
  }
  if (bound.min !== null) return `${label}≥${bound.min}${unit}`;
  return `${label}≤${bound.max}${unit}`;
}

/** 获取槽位当前生效的 15 项计算指标中文展示名。@param soul 槽位御魂配置。@returns 指标展示名。 */
export function formatSlotMetricName(soul: SlotSoulRequirement): string {
  const key = resolveSlotCalculatorMetric(soul);
  return getSoulMetricMeta(key)?.targetName ?? '伤害输出';
}

/** 格式化槽位速度区间摘要。@param slot 式神槽位。@returns 速度区间文本或“不限速”。 */
export function formatSlotSpeedText(slot: ShikigamiSlotConfig): string {
  const speedBound = slot.soul.bounds.find((item) => item.stat === 'speed');
  if (!speedBound || (speedBound.min === null && speedBound.max === null)) return '不限速';
  return `${speedBound.min ?? '?'}~${speedBound.max ?? '?'}`;
}

/** 格式化槽位技能等级串（兼容 1~4 技能式神）。@param skills 技能等级数组。@returns 紧凑技能串。 */
export function formatSlotSkillLevels(skills: readonly number[]): string {
  return skills.length > 0 ? skills.join('') : '111';
}

/**
 * 构建槽位卡指标区展示的紧凑徽标列表（暴击/关键面板门槛、+N额外、含增伤）。
 * @param slot 式神槽位配置。
 * @returns 最多 3~4 条紧凑中文标签数组。
 */
export function buildSlotMetricTags(slot: ShikigamiSlotConfig): readonly string[] {
  const tags: string[] = [];
  const critBound = slot.soul.bounds.find((item) => item.stat === 'crit');
  const critText = critBound ? formatCompactBound(critBound) : null;
  tags.push(critText ?? '不限暴击');

  /** 优先补充至多 2 条非速非暴的其他面板门槛（如爆伤/命中/防御/攻击）。 */
  const otherBounds = slot.soul.bounds
    .filter((item) => item.stat !== 'speed' && item.stat !== 'crit')
    .map(formatCompactBound)
    .filter((item): item is string => Boolean(item))
    .slice(0, 2);
  tags.push(...otherBounds);

  if (slot.soul.targetScore !== null && slot.soul.targetScore > 0) {
    tags.push(`目标≥${slot.soul.targetScore}`);
  }
  const extraCount = countExtraAttrBonus(slot.soul.extra);
  if (extraCount > 0) tags.push(`+${extraCount}额外`);

  const metricKey = resolveSlotCalculatorMetric(slot.soul);
  if (isSoulDamageBonusMetric(metricKey) && slot.soul.damageBonusMode === 'with-set-bonus') {
    tags.push('含增伤');
  }
  return tags;
}

/** 根据账号体检状态返回对应徽章类名。@param status 核验状态。@returns 类名。 */
export function healthTagClass(status: SlotAccountHealth['status'] | undefined): string {
  if (status === 'ready') return 'lc-tag--native';
  if (status === 'warning') return 'lc-tag--warn';
  if (status === 'missing') return 'lc-tag--err';
  return 'lc-tag--neutral';
}
