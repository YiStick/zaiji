/**
 * @file 维护阵容配置的常量字典、游戏原生枚举映射，并重导出默认构造工厂。
 */
import type {
  LineupCategory,
  LineupStatKey,
  SoulMainAttrKey,
  TaMetricId,
  TwoPieceEffectCode,
} from './lineup-types';

export {
  createDefaultOnmyojiSlot,
  createDefaultSoulRequirement,
  createEmptyLineupDocument,
  createEmptyShikigamiSlot,
  createEmptyVariant,
} from './lineup-factories';

/** 阵容文档允许的最高星级难度（对齐 UI 1★~6★ 下拉与内置推荐目录）。 */
export const MAX_LINEUP_DIFFICULTY = 6;
/** 单个式神槽位允许保存的最大技能槽位数（兼容多姿态式神按携带技能裁剪后的上限）。 */
export const MAX_LINEUP_SLOT_SKILLS = 8;
/** 狂骨增伤口径的默认鬼火数（与御魂计算器 resolveKyokotsuOrbs 单一真源对齐）。 */
export const DEFAULT_KYOKOTSU_ORBS = 8;

/** 副本与场景分类的中文显示名。 */
export const LINEUP_CATEGORY_LABELS: Readonly<Record<LineupCategory, string>> = {
  souls: '御魂',
  pacts: '契灵',
  fengmo: '逢魔',
  guild: '道馆/寮战',
  event: '活动爬塔',
  pvp: '斗技',
  custom: '自定义',
};

/** 游戏原生阵容助手计算指标（1~12）与御魂计算器口径对照表。 */
export interface TaMetricOption {
  /** 原生指标编号、中文展示名及是否输出指标。 */
  readonly id: TaMetricId;
  readonly label: string;
  readonly isDps: boolean;
}

/** 游戏原生 1~12 号计算指标完整列表（与御魂计算器 gameMetricIdToMetric 100% 对齐）。 */
export const TA_METRIC_OPTIONS: readonly TaMetricOption[] = [
  { id: 1, label: '伤害输出', isDps: true },
  { id: 2, label: '生命输出', isDps: true },
  { id: 3, label: '防御输出', isDps: true },
  { id: 4, label: '治疗量', isDps: false },
  { id: 5, label: '护盾量', isDps: false },
  { id: 6, label: '伤害期望', isDps: true },
  { id: 7, label: '最高速度', isDps: false },
  { id: 8, label: '最高暴伤', isDps: false },
  { id: 9, label: '最高攻击', isDps: false },
  { id: 10, label: '最高生命', isDps: false },
  { id: 11, label: '最高命中', isDps: false },
  { id: 12, label: '最高抵抗', isDps: false },
];

/** 主属性展示信息、简写及 `#TA#` 协议枚举映射。 */
export interface MainAttrMeta {
  /** 内部键、完整中文名、单字简写、快照键名及 `#TA#` 协议枚举。 */
  readonly key: SoulMainAttrKey;
  readonly label: string;
  readonly short: string;
  readonly snapshotKey: string;
  readonly taCode: number;
}

/** 二、四、六号位主属性元数据表。 */
export const MAIN_ATTR_META: readonly MainAttrMeta[] = [
  {
    key: 'attackRate',
    label: '攻击加成',
    short: '攻',
    snapshotKey: 'attackAdditionRate',
    taCode: 0,
  },
  { key: 'crit', label: '暴击', short: '暴', snapshotKey: 'critRateAdditionVal', taCode: 1 },
  {
    key: 'critDamage',
    label: '暴击伤害',
    short: '爆',
    snapshotKey: 'critPowerAdditionVal',
    taCode: 2,
  },
  { key: 'speed', label: '速度', short: '速', snapshotKey: 'speedAdditionVal', taCode: 3 },
  { key: 'effectHit', label: '效果命中', short: '命', snapshotKey: 'debuffEnhance', taCode: 4 },
  { key: 'effectResist', label: '效果抵抗', short: '抗', snapshotKey: 'debuffResist', taCode: 5 },
  { key: 'hpRate', label: '生命加成', short: '生', snapshotKey: 'maxHpAdditionRate', taCode: 6 },
  {
    key: 'defenseRate',
    label: '防御加成',
    short: '防',
    snapshotKey: 'defenseAdditionRate',
    taCode: 7,
  },
];

/** 各号位合法主属性可选键。 */
export const POSITION_MAIN_ATTRS: Readonly<Record<2 | 4 | 6, readonly SoulMainAttrKey[]>> = {
  2: ['speed', 'attackRate', 'hpRate', 'defenseRate'],
  4: ['attackRate', 'hpRate', 'defenseRate', 'effectHit', 'effectResist'],
  6: ['critDamage', 'crit', 'attackRate', 'hpRate', 'defenseRate'],
};

/** 两件套属性效果枚举中文映射。 */
export const TWO_PIECE_EFFECT_LABELS: Readonly<Record<TwoPieceEffectCode, string>> = {
  0: '攻击加成 +15%',
  1: '暴击 +15%',
  2: '暴击伤害 +15%',
  4: '效果命中 +15%',
  5: '效果抵抗 +15%',
  6: '生命加成 +15%',
  7: '防御加成 +30%',
};

/** 面板属性键的中文展示名、百分比标记及 `#TA#` 代码。 */
export const LINEUP_STAT_META: Readonly<
  Record<
    LineupStatKey,
    { readonly label: string; readonly percent: boolean; readonly taCode: number }
  >
> = {
  attack: { label: '攻击', percent: false, taCode: 0 },
  crit: { label: '暴击', percent: true, taCode: 1 },
  critDamage: { label: '暴击伤害', percent: true, taCode: 2 },
  speed: { label: '速度', percent: false, taCode: 3 },
  effectHit: { label: '效果命中', percent: true, taCode: 4 },
  effectResist: { label: '效果抵抗', percent: true, taCode: 5 },
  hp: { label: '生命', percent: false, taCode: 6 },
  defense: { label: '防御', percent: false, taCode: 7 },
};

/** 常见供火式神编号集合（对应本地 shikigami-catalog 核实编号）。 */
export const ORB_PROVIDER_HERO_IDS: ReadonlySet<number> = new Set([
  205, 266, 268, 274, 280, 295, 298, 323, 348, 356, 372, 395, 562, 565, 566,
]);

/** 常见供火型御魂套装编号集合（火灵/招财猫/遗念火/钓瓶火）。 */
export const ORB_SOUL_SET_IDS: ReadonlySet<string> = new Set([
  '300019',
  '300010',
  '300079',
  '300090',
]);
