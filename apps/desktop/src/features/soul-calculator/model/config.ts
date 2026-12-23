/** @file 御魂计算页面的游戏内全部指标、额外属性字段与主属性选项（复用公共指标目录）。 */
import {
  SOUL_ALL_CONSTRAINT_METRICS,
  SOUL_BASE_CONSTRAINT_METRICS,
  SOUL_EXTRA_BONUS_FIELDS,
  SOUL_METRICS,
} from '../../../shared/model/soul-metric-catalog';
import type {
  SoulExtraBonusField,
  SoulMetricMeta,
} from '../../../shared/model/soul-metric-catalog';
import type { PanelStats } from './panel';

/** 指标元信息，与公共目录 SoulMetricMeta 保持完全兼容。 */
export type MetricDefinition = SoulMetricMeta;

/** 游戏原生额外属性输入项，与公共目录 SoulExtraBonusField 保持完全兼容。 */
export type ExtraBonusField = SoulExtraBonusField;

/** 完整对齐阴阳师游戏内的 15 项计算指标与基础面板属性。 */
export const metrics: MetricDefinition[] = [...SOUL_METRICS];

/** 游戏内支持作为属性限制的八项基础面板；保持顺序兼容现有表单与单测。 */
export const constraintMetrics: MetricDefinition[] = [...SOUL_BASE_CONSTRAINT_METRICS];

/** 扩展限制列表，包含八项基础面板及全部组合指标阈值（如伤害下限、命中+抵抗下限）。 */
export const allConstraintMetrics: MetricDefinition[] = [...SOUL_ALL_CONSTRAINT_METRICS];

/** 完整额外属性字段列表，支持全部百分比与固定值加成。 */
export const extraBonusFields: readonly ExtraBonusField[] = SOUL_EXTRA_BONUS_FIELDS;

/** 在用户输入裸面板前不使用虚构的基础值。 */
export const blankPanel: PanelStats = {
  attack: 0,
  hp: 0,
  defense: 0,
  speed: 0,
  crit: 0,
  critDamage: 0,
  effectHit: 0,
  effectResist: 0,
};

/** 八项可编辑基础面板，组合目标不混入裸面板。 */
export const panelMetrics = metrics.filter((item) => item.key in blankPanel);

/** 二、四、六号位可选择的主属性。 */
export const mainOptions: Record<number, { key: string; name: string }[]> = {
  2: [
    { key: 'attackAdditionRate', name: '攻击加成' },
    { key: 'maxHpAdditionRate', name: '生命加成' },
    { key: 'defenseAdditionRate', name: '防御加成' },
    { key: 'speedAdditionVal', name: '速度' },
  ],
  4: [
    { key: 'attackAdditionRate', name: '攻击加成' },
    { key: 'maxHpAdditionRate', name: '生命加成' },
    { key: 'defenseAdditionRate', name: '防御加成' },
    { key: 'debuffEnhance', name: '效果命中' },
    { key: 'debuffResist', name: '效果抵抗' },
  ],
  6: [
    { key: 'attackAdditionRate', name: '攻击加成' },
    { key: 'maxHpAdditionRate', name: '生命加成' },
    { key: 'defenseAdditionRate', name: '防御加成' },
    { key: 'critRateAdditionVal', name: '暴击' },
    { key: 'critPowerAdditionVal', name: '暴击伤害' },
  ],
};
