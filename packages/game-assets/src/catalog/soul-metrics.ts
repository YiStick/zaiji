/** @file 阴阳师御魂 15 项计算指标、11 项额外属性加成与快捷上下限预设目录。 */

/** 阴阳师御魂计算完整支持的 15 项面板与组合指标键。 */
export type SoulMetricKey =
  | "attack"
  | "hp"
  | "defense"
  | "speed"
  | "crit"
  | "critDamage"
  | "effectHit"
  | "effectResist"
  | "damage"
  | "hpDamage"
  | "defenseDamage"
  | "healing"
  | "shield"
  | "damageExpectation"
  | "hitPlusResist";

/** 伤害类目标的套装/首领对怪增伤口径。 */
export type SoulDamageBonusMode = "panel" | "with-set-bonus";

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

/** 单条动态属性上下限约束（百分比项采用小数，1 表示 100%）。 */
export interface SoulBoundRule {
  /** 目标面板或组合指标键。 */
  metric: SoulMetricKey;
  /** 下限（null 表示不限）。 */
  min: number | null;
  /** 上限（null 表示不限）。 */
  max: number | null;
}

/** 动态上下限编辑器所需的最小指标元信息契约。 */
export interface SoulBoundMetricOption {
  /** 指标唯一键。 */
  readonly key: SoulMetricKey;
  /** 指标中文展示名称。 */
  readonly name: string;
  /** 是否按百分比展示（true 时内部小数 × 100）。 */
  readonly percent?: boolean;
}

/** 属性上下限快捷下限预设（内部小数口径）。 */
export interface SoulBoundShortcut {
  /** 快捷按钮中文文案。 */
  readonly label: string;
  /** 内部口径下限值。 */
  readonly min: number;
}

/** 11 项额外属性输入项元信息。 */
export interface SoulExtraBonusField {
  /** 对应 SoulPanelBonus 键名。 */
  readonly key: keyof SoulPanelBonus;
  /** 完整字段标签。 */
  readonly label: string;
  /** 折叠摘要短名。 */
  readonly shortLabel: string;
  /** 是否按百分比展示。 */
  readonly percent: boolean;
  /** 示例提示文案。 */
  readonly hint: string;
}

/** 全量 15 项面板与组合指标上下限约束默认目录。 */
export const SOUL_ALL_CONSTRAINT_METRICS: readonly SoulBoundMetricOption[] = [
  { key: "crit", name: "暴击", percent: true },
  { key: "attack", name: "攻击" },
  { key: "hp", name: "生命" },
  { key: "defense", name: "防御" },
  { key: "speed", name: "速度" },
  { key: "critDamage", name: "暴击伤害", percent: true },
  { key: "effectHit", name: "效果命中", percent: true },
  { key: "effectResist", name: "效果抵抗", percent: true },
  { key: "damage", name: "伤害输出" },
  { key: "hpDamage", name: "生命输出" },
  { key: "defenseDamage", name: "防御输出" },
  { key: "healing", name: "治疗量" },
  { key: "shield", name: "护盾量" },
  { key: "damageExpectation", name: "伤害期望" },
  { key: "hitPlusResist", name: "命中+抵抗", percent: true },
];

/** 百分比口径指标快速集合（惰性初始化，避免仅引用其他常量时强制拉入目录数组）。 */
let cachedPercentMetricSet: ReadonlySet<SoulMetricKey> | null = null;

/**
 * 判断指定指标是否按百分比口径展示。
 * @param key 指标键。
 * @returns 百分比指标返回 true。
 */
export function isPercentSoulMetric(key: SoulMetricKey): boolean {
  cachedPercentMetricSet ??= new Set(
    SOUL_ALL_CONSTRAINT_METRICS.filter((m) => m.percent).map((m) => m.key),
  );
  return cachedPercentMetricSet.has(key);
}

/** 常用快捷下限预设映射（百分比使用小数口径）。 */
export const SOUL_BOUND_SHORTCUTS: Readonly<
  Partial<Record<SoulMetricKey, SoulBoundShortcut>>
> = {
  crit: { label: "满暴", min: 1 },
  attack: { label: "高攻击", min: 8000 },
  critDamage: { label: "高暴伤", min: 2.5 },
  effectHit: { label: "高命中", min: 1.5 },
  effectResist: { label: "高抵抗", min: 1.5 },
  defense: { label: "高防御", min: 2500 },
  hp: { label: "高生命", min: 35000 },
};

/** 完整 11 项额外属性加成字段定义。 */
export const SOUL_EXTRA_BONUS_FIELDS: readonly SoulExtraBonusField[] = [
  {
    key: "attackRate",
    label: "额外攻击%",
    shortLabel: "攻%",
    percent: true,
    hint: "如星、涂佛、契灵攻%",
  },
  {
    key: "attack",
    label: "额外固定攻击",
    shortLabel: "固攻",
    percent: false,
    hint: "如不见岳加攻、式神被动",
  },
  {
    key: "crit",
    label: "额外暴击%",
    shortLabel: "暴击",
    percent: true,
    hint: "如须佐/季/契灵暴击加成",
  },
  {
    key: "critDamage",
    label: "额外暴伤%",
    shortLabel: "爆伤",
    percent: true,
    hint: "如因幡辉夜姬、SP辉夜愿力",
  },
  {
    key: "hpRate",
    label: "额外生命%",
    shortLabel: "生%",
    percent: true,
    hint: "如生命加成光环",
  },
  {
    key: "hp",
    label: "额外固定生命",
    shortLabel: "固生",
    percent: false,
    hint: "如固定生命加成",
  },
  {
    key: "defenseRate",
    label: "额外防御%",
    shortLabel: "防%",
    percent: true,
    hint: "如防御光环",
  },
  {
    key: "defense",
    label: "额外固定防御",
    shortLabel: "固防",
    percent: false,
    hint: "如不见岳基础防御转化",
  },
  {
    key: "speed",
    label: "额外速度",
    shortLabel: "速度",
    percent: false,
    hint: "如拉条光环、契灵速度",
  },
  {
    key: "effectHit",
    label: "额外命中%",
    shortLabel: "命中",
    percent: true,
    hint: "如命中加成buff",
  },
  {
    key: "effectResist",
    label: "额外抵抗%",
    shortLabel: "抵抗",
    percent: true,
    hint: "如抵抗光环",
  },
];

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
