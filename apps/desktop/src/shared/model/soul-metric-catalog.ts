/** @file 跨模块共享的御魂 15 项计算指标目录、分组列表与统一判定入口。 */
import type { SoulMetricKey, SoulMetricMeta, TaNativeMetricId } from './soul-metric-types';

export {
  EMPTY_SOUL_PANEL_BONUS,
  SOUL_BOUND_SHORTCUTS,
  SOUL_EXTRA_BONUS_FIELDS,
  SOUL_METRIC_TO_TA_METRIC_ID,
  TA_METRIC_ID_TO_SOUL_METRIC,
} from './soul-metric-types';
export type {
  SoulBoundRule,
  SoulBoundShortcut,
  SoulDamageBonusMode,
  SoulExtraBonusField,
  SoulMetricKey,
  SoulMetricMeta,
  SoulPanelBonus,
  TaNativeMetricId,
} from './soul-metric-types';

/** 15 项指标原始元组：[键, 名称, 目标名, 公式, 分组, 是否百分比, TA编号, 是否支持增伤]。 */
const METRIC_ROWS: ReadonlyArray<
  readonly [
    SoulMetricKey,
    string,
    string,
    string,
    'composite' | 'panel',
    boolean,
    TaNativeMetricId | undefined,
    boolean,
  ]
> = [
  [
    'damage',
    '伤害输出',
    '伤害输出',
    '总攻击 × 总暴伤（可选叠加套装对怪增伤）',
    'composite',
    false,
    1,
    true,
  ],
  ['hpDamage', '生命输出', '生命输出', '总生命 × 总暴伤', 'composite', false, 2, true],
  ['defenseDamage', '防御输出', '防御输出', '总防御 × 总暴伤', 'composite', false, 3, true],
  ['healing', '治疗量', '治疗量', '总生命 × 总暴伤', 'composite', false, 4, false],
  ['shield', '护盾量', '护盾量', '总生命 × 总暴伤', 'composite', false, 5, false],
  [
    'damageExpectation',
    '伤害期望',
    '伤害期望',
    '总攻击 × [1 + clamp(总暴击, 0, 1) × (总暴伤 - 1)]',
    'composite',
    false,
    6,
    true,
  ],
  ['speed', '速度', '最高速度', '基础速度 + 御魂速度 + 额外速度', 'panel', false, 7, false],
  [
    'critDamage',
    '暴击伤害',
    '最高暴伤',
    '基础暴伤 + 御魂暴伤 + 套装暴伤 + 额外暴伤',
    'panel',
    true,
    8,
    false,
  ],
  [
    'attack',
    '攻击',
    '最高攻击',
    '基础攻击 × (1 + 攻击加成) + 固定攻击 + 额外攻击',
    'panel',
    false,
    9,
    false,
  ],
  [
    'hp',
    '生命',
    '最高生命',
    '基础生命 × (1 + 生命加成) + 固定生命 + 额外生命',
    'panel',
    false,
    10,
    false,
  ],
  [
    'defense',
    '防御',
    '最高防御',
    '基础防御 × (1 + 防御加成) + 固定防御 + 额外防御',
    'panel',
    false,
    undefined,
    false,
  ],
  [
    'effectHit',
    '效果命中',
    '最高命中',
    '基础命中 + 御魂命中 + 套装命中 + 额外命中',
    'panel',
    true,
    11,
    false,
  ],
  [
    'effectResist',
    '效果抵抗',
    '最高抵抗',
    '基础抵抗 + 御魂抵抗 + 套装抵抗 + 额外抵抗',
    'panel',
    true,
    12,
    false,
  ],
  [
    'hitPlusResist',
    '命中+抵抗',
    '最高命中+抵抗',
    '总效果命中 + 总效果抵抗',
    'composite',
    true,
    undefined,
    false,
  ],
  [
    'crit',
    '暴击',
    '最高暴击',
    '基础暴击 + 御魂暴击 + 套装暴击 + 额外暴击',
    'panel',
    true,
    undefined,
    false,
  ],
];

/** 完整对齐阴阳师游戏内与御魂计算器的 15 项指标目录。 */
export const SOUL_METRICS: readonly SoulMetricMeta[] = METRIC_ROWS.map(
  ([key, name, targetName, formula, group, percent, taMetricId, supportsDamageBonus]) => ({
    key,
    name,
    targetName,
    ...(percent ? { percent: true } : {}),
    formula,
    group,
    ...(taMetricId !== undefined ? { taMetricId } : {}),
    ...(supportsDamageBonus ? { supportsDamageBonus: true } : {}),
  }),
);

/** 输出与辅助组合指标分组（7 项）。 */
export const SOUL_COMPOSITE_METRICS: readonly SoulMetricMeta[] = SOUL_METRICS.filter(
  (item) => item.group === 'composite',
);

/** 单项面板极值指标分组（8 项）。 */
export const SOUL_PANEL_METRICS: readonly SoulMetricMeta[] = SOUL_METRICS.filter(
  (item) => item.group === 'panel',
);

/** 八项基础面板上下限约束定义，保持与御魂计算器既有顺序一致。 */
export const SOUL_BASE_CONSTRAINT_METRICS: readonly SoulMetricMeta[] = (
  ['crit', 'attack', 'hp', 'defense', 'speed', 'critDamage', 'effectHit', 'effectResist'] as const
).map((key) => SOUL_METRICS.find((item) => item.key === key)!);

/** 全量 15 项属性与组合指标上下限约束定义。 */
export const SOUL_ALL_CONSTRAINT_METRICS: readonly SoulMetricMeta[] = [
  ...SOUL_BASE_CONSTRAINT_METRICS,
  ...SOUL_COMPOSITE_METRICS,
];

/** 指标键到元信息的快速索引表。 */
const SOUL_METRIC_MAP = new Map<SoulMetricKey, SoulMetricMeta>(
  SOUL_METRICS.map((item) => [item.key, item]),
);

/** 按键查询指标元数据。@param key 指标键。@returns 指标元数据或 undefined。 */
export function getSoulMetricMeta(key: SoulMetricKey): SoulMetricMeta | undefined {
  return SOUL_METRIC_MAP.get(key);
}

/** 判断指定指标是否按百分比口径展示。@param key 指标键。@returns 百分比指标返回 true。 */
export function isPercentSoulMetric(key: SoulMetricKey): boolean {
  return SOUL_METRIC_MAP.get(key)?.percent === true;
}

/** 判断指定指标是否受套装/首领对怪增伤口径影响。@param key 指标键。@returns 支持增伤返回 true。 */
export function isSoulDamageBonusMetric(key: SoulMetricKey): boolean {
  return SOUL_METRIC_MAP.get(key)?.supportsDamageBonus === true;
}
