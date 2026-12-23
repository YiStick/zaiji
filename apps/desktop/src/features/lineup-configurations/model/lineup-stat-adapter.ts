/** @file 阵容配置百分比口径字段与公共御魂小数口径契约之间的双向无损适配纯函数。 */
import {
  EMPTY_SOUL_PANEL_BONUS,
  SOUL_METRIC_TO_TA_METRIC_ID,
  TA_METRIC_ID_TO_SOUL_METRIC,
  isPercentSoulMetric,
} from '../../../shared/model/soul-metric-catalog';
import type {
  SoulBoundRule,
  SoulMetricKey,
  SoulPanelBonus,
} from '../../../shared/model/soul-metric-catalog';
import type { ExtraAttrBonus, SlotSoulRequirement, StatBound } from './lineup-types';

/** 消除乘除 100 引入的 IEEE 754 尾数误差。@param value 原始数值。@returns 规整后数值。 */
function cleanDecimal(value: number): number {
  return Number(value.toFixed(6));
}

/** 解析槽位当前生效的 15 项计算指标（优先 calculatorMetric，缺省回退 metricId 映射）。@param soul 御魂配置。@returns 指标键。 */
export function resolveSlotCalculatorMetric(soul: SlotSoulRequirement): SoulMetricKey {
  return soul.calculatorMetric ?? TA_METRIC_ID_TO_SOUL_METRIC[soul.metricId] ?? 'damage';
}

/** 写入新的 15 项计算指标，并同步回写对应的原生 `#TA#` metricId（扩展 3 项保留原 metricId 兜底）。@param soul 原御魂配置。@param metric 新指标键。@returns 更新后的御魂配置。 */
export function applySlotCalculatorMetric(
  soul: SlotSoulRequirement,
  metric: SoulMetricKey,
): SlotSoulRequirement {
  const mappedTa = SOUL_METRIC_TO_TA_METRIC_ID[metric];
  return {
    ...soul,
    calculatorMetric: metric,
    metricId: mappedTa ?? soul.metricId,
  };
}

/** 将阵容配置百分比口径 `StatBound[]` 转为公共小数口径 `SoulBoundRule[]`。@param bounds 阵容区间列表。@returns 小数口径约束列表。 */
export function lineupBoundsToSoulRules(bounds: readonly StatBound[]): SoulBoundRule[] {
  return bounds.map((bound) => {
    const scale = isPercentSoulMetric(bound.stat) ? 0.01 : 1;
    return {
      metric: bound.stat,
      min: bound.min !== null ? cleanDecimal(bound.min * scale) : null,
      max: bound.max !== null ? cleanDecimal(bound.max * scale) : null,
    };
  });
}

/** 将公共小数口径 `SoulBoundRule[]` 转为阵容配置百分比口径 `StatBound[]`（保留单边或空行供编辑）。@param rules 小数口径约束列表。@returns 阵容区间列表。 */
export function soulRulesToLineupBounds(rules: readonly SoulBoundRule[]): StatBound[] {
  return rules.map((rule) => {
    const scale = isPercentSoulMetric(rule.metric) ? 100 : 1;
    return {
      stat: rule.metric,
      min: rule.min !== null ? cleanDecimal(rule.min * scale) : null,
      max: rule.max !== null ? cleanDecimal(rule.max * scale) : null,
    };
  });
}

/** 将阵容配置 `ExtraAttrBonus`（百分数）转为公共 11 项 `SoulPanelBonus`（小数）。@param extra 阵容额外属性。@returns 11 项小数加成。 */
export function lineupExtraToPanelBonus(extra: ExtraAttrBonus): SoulPanelBonus {
  return {
    ...EMPTY_SOUL_PANEL_BONUS,
    attack: extra.attackFlat ?? 0,
    hp: extra.hpFlat ?? 0,
    defense: extra.defenseFlat ?? 0,
    speed: extra.speed ?? 0,
    attackRate: cleanDecimal((extra.attackRate ?? 0) / 100),
    hpRate: cleanDecimal((extra.hpRate ?? 0) / 100),
    defenseRate: cleanDecimal((extra.defenseRate ?? 0) / 100),
    crit: cleanDecimal((extra.crit ?? 0) / 100),
    critDamage: cleanDecimal((extra.critDamage ?? 0) / 100),
    effectHit: cleanDecimal((extra.effectHit ?? 0) / 100),
    effectResist: cleanDecimal((extra.effectResist ?? 0) / 100),
  };
}

/** 将公共 11 项 `SoulPanelBonus`（小数）转为紧凑的阵容 `ExtraAttrBonus`（百分数，零值省略）。@param bonus 11 项小数加成。@returns 紧凑额外属性对象。 */
export function panelBonusToLineupExtra(bonus: SoulPanelBonus): ExtraAttrBonus {
  /** pick 过滤 0 与非法值，保持本地存储载荷整洁。 */
  const pick = (val: number, scale: number): number | undefined => {
    if (!Number.isFinite(val) || val === 0) return undefined;
    return cleanDecimal(val * scale);
  };
  return {
    attackRate: pick(bonus.attackRate, 100),
    attackFlat: pick(bonus.attack, 1),
    crit: pick(bonus.crit, 100),
    critDamage: pick(bonus.critDamage, 100),
    hpRate: pick(bonus.hpRate, 100),
    hpFlat: pick(bonus.hp, 1),
    defenseRate: pick(bonus.defenseRate, 100),
    defenseFlat: pick(bonus.defense, 1),
    speed: pick(bonus.speed, 1),
    effectHit: pick(bonus.effectHit, 100),
    effectResist: pick(bonus.effectResist, 100),
  };
}
