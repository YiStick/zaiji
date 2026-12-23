/** @file 跨模块共享的御魂指标、额外属性与区间约束类型及字典常量。 */

/** 阴阳师御魂计算完整支持的 15 项面板与组合指标键。 */
export type SoulMetricKey =
  | 'attack'
  | 'hp'
  | 'defense'
  | 'speed'
  | 'crit'
  | 'critDamage'
  | 'effectHit'
  | 'effectResist'
  | 'damage'
  | 'hpDamage'
  | 'defenseDamage'
  | 'healing'
  | 'shield'
  | 'damageExpectation'
  | 'hitPlusResist';

/** 游戏原生阵容助手计算指标编号（1~12）。 */
export type TaNativeMetricId = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;

/** 伤害类目标的套装/首领对怪增伤口径。 */
export type SoulDamageBonusMode = 'panel' | 'with-set-bonus';

/** 11 项完整面板与额外属性加成结构（百分比项采用小数，1 表示 100%）。 */
export interface SoulPanelBonus {
  /** 固定攻击、固定生命、固定防御与速度。 */
  attack: number;
  hp: number;
  defense: number;
  speed: number;
  /** 暴击、暴击伤害、效果命中与效果抵抗（小数）。 */
  crit: number;
  critDamage: number;
  effectHit: number;
  effectResist: number;
  /** 攻击加成、生命加成与防御加成（小数）。 */
  attackRate: number;
  hpRate: number;
  defenseRate: number;
}

/** 单条属性上下限约束（百分比项采用小数，1 表示 100%）。 */
export interface SoulBoundRule {
  /** 目标面板或组合指标键、下限与上限（null 表示不限）。 */
  metric: SoulMetricKey;
  min: number | null;
  max: number | null;
}

/** 计算指标与面板属性元信息，供下拉目标、上下限编辑器与公式条共用。 */
export interface SoulMetricMeta {
  /** 指标唯一键、通用名称、目标名称、百分比标记、公式、分组、TA 编号与增伤支持标记。 */
  readonly key: SoulMetricKey;
  readonly name: string;
  readonly targetName: string;
  readonly percent?: boolean;
  readonly formula: string;
  readonly group: 'composite' | 'panel';
  readonly taMetricId?: TaNativeMetricId;
  readonly supportsDamageBonus?: boolean;
}

/** 11 项额外属性输入项元信息。 */
export interface SoulExtraBonusField {
  /** 对应 SoulPanelBonus 键名、完整标签、折叠摘要短名、百分比标记与示例提示。 */
  readonly key: keyof SoulPanelBonus;
  readonly label: string;
  readonly shortLabel: string;
  readonly percent: boolean;
  readonly hint: string;
}

/** 属性上下限快捷下限预设（内部小数口径）。 */
export interface SoulBoundShortcut {
  /** 快捷按钮中文文案与内部口径下限值。 */
  readonly label: string;
  readonly min: number;
}

/** 常用快捷下限预设映射（百分比使用小数口径）。 */
export const SOUL_BOUND_SHORTCUTS: Readonly<Partial<Record<SoulMetricKey, SoulBoundShortcut>>> = {
  crit: { label: '满暴', min: 1 },
  attack: { label: '高攻击', min: 8000 },
  critDamage: { label: '高暴伤', min: 2.5 },
  effectHit: { label: '高命中', min: 1.5 },
  effectResist: { label: '高抵抗', min: 1.5 },
  defense: { label: '高防御', min: 2500 },
  hp: { label: '高生命', min: 35000 },
};

/** 11 项额外属性字段原始元组表，用于紧凑生成标准对象。 */
const EXTRA_FIELD_ROWS: ReadonlyArray<
  readonly [keyof SoulPanelBonus, string, string, boolean, string]
> = [
  ['attackRate', '额外攻击%', '攻%', true, '如星、涂佛、契灵攻%'],
  ['attack', '额外固定攻击', '固攻', false, '如不见岳加攻、式神被动'],
  ['crit', '额外暴击%', '暴击', true, '如须佐/季/契灵暴击加成'],
  ['critDamage', '额外暴伤%', '爆伤', true, '如因幡辉夜姬、SP辉夜愿力'],
  ['hpRate', '额外生命%', '生%', true, '如生命加成光环'],
  ['hp', '额外固定生命', '固生', false, '如固定生命加成'],
  ['defenseRate', '额外防御%', '防%', true, '如防御光环'],
  ['defense', '额外固定防御', '固防', false, '如不见岳基础防御转化'],
  ['speed', '额外速度', '速度', false, '如拉条光环、契灵速度'],
  ['effectHit', '额外命中%', '命中', true, '如命中加成buff'],
  ['effectResist', '额外抵抗%', '抵抗', true, '如抵抗光环'],
];

/** 完整 11 项额外属性加成字段定义。 */
export const SOUL_EXTRA_BONUS_FIELDS: readonly SoulExtraBonusField[] = EXTRA_FIELD_ROWS.map(
  ([key, label, shortLabel, percent, hint]) => ({ key, label, shortLabel, percent, hint }),
);

/** 零值额外属性常量。 */
export const EMPTY_SOUL_PANEL_BONUS: Readonly<SoulPanelBonus> = {
  attack: 0,
  hp: 0,
  defense: 0,
  speed: 0,
  crit: 0,
  critDamage: 0,
  effectHit: 0,
  effectResist: 0,
  attackRate: 0,
  hpRate: 0,
  defenseRate: 0,
};

/** 游戏原生 `#TA#` 指标编号（1~12）到统一指标键的映射。 */
export const TA_METRIC_ID_TO_SOUL_METRIC: Readonly<Record<TaNativeMetricId, SoulMetricKey>> = {
  1: 'damage',
  2: 'hpDamage',
  3: 'defenseDamage',
  4: 'healing',
  5: 'shield',
  6: 'damageExpectation',
  7: 'speed',
  8: 'critDamage',
  9: 'attack',
  10: 'hp',
  11: 'effectHit',
  12: 'effectResist',
};

/** 统一指标键到游戏原生 `#TA#` 指标编号的反查表（扩展 3 项无对应编号）。 */
export const SOUL_METRIC_TO_TA_METRIC_ID: Readonly<
  Partial<Record<SoulMetricKey, TaNativeMetricId>>
> = {
  damage: 1,
  hpDamage: 2,
  defenseDamage: 3,
  healing: 4,
  shield: 5,
  damageExpectation: 6,
  speed: 7,
  critDamage: 8,
  attack: 9,
  hp: 10,
  effectHit: 11,
  effectResist: 12,
};
