/** @file 御魂搜索的输入、限制与结果契约，完整对齐阴阳师游戏内指标与筛选口径。 */
import type { SoulRecord } from '../../../shared/types/account-types';
import type { PanelBonus, PanelStats } from './panel';

/** 支持的面板和游戏内全部常用组合指标。 */
export type Metric =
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

/** 伤害指标评分口径：panel 为游戏原生纯面板；with-set-bonus 计入常见四件套与首领对怪增伤系数。 */
export type DamageBonusMode = 'panel' | 'with-set-bonus';

/** 可选对怪增伤参数，仅在 damageBonusMode 为 with-set-bonus 时参与目标评分。 */
export interface DamageBonusOptions {
  /** 狂骨计算鬼火数，范围 0 至 8，默认按满火 8 点（+64%）计算。 */
  kyokotsuOrbs?: number;
}

/** 按属性方向或首领类别约束套装（如 4+属性2、2+2+2 或必带首领 2 件套）。 */
export interface SetGroupRule {
  /** 对应 suitDirections 的分类名，如“暴击套”“攻击套”“首领御魂”。 */
  direction: string;
  /** 该方向下单套需凑齐的最低件数，通常为 2 或 4。 */
  count: number;
}

/** 方案中已触发的套装摘要，供结果界面直接展示生效徽章。 */
export interface ActiveSetSummary {
  /** 套装编号与中文名。 */
  suitId: string;
  name: string;
  /** 该套装实际穿戴件数。 */
  count: number;
  /** 所属方向或首领/助势类别。 */
  direction: string;
  /** 是否为首领御魂。 */
  isBoss: boolean;
  /** 生效的两件套次数（普通 2~5 件为 1 次、6 件为 2 次；首领 2 件及以上为 1 次）。 */
  twoPieceActivations: number;
  /** 是否激活四件套效果（仅非首领套 4 件及以上为真）。 */
  fourPieceActive: boolean;
  /** 是否激活首领两件套效果。 */
  bossTwoPieceActive: boolean;
}

/** 一条属性范围；百分比使用小数（100% 对应 1）。 */
export interface Constraint {
  /** 限制的面板或组合指标。 */
  metric: Metric;
  /** 下限，空表示不限。 */
  min: number | null;
  /** 上限，空表示不限。 */
  max: number | null;
}

/** 计算输入及允许的搜索上限。 */
export interface SearchOptions {
  /** 式神裸面板。 */
  base: PanelStats;
  /** 额外属性加成（不见岳/因幡/契灵/式神被动等）。 */
  extra: PanelBonus;
  /** 排序目标指标。 */
  metric: Metric;
  /** 面板与目标指标上下限（支持单边与双边区间）。 */
  constraints: Constraint[];
  /** 具体套装编号及最低件数。 */
  sets: { id: string; count: number }[];
  /** 按属性方向或首领类别的套装要求（如 4+属性2、必带首领2、2+2+2）。 */
  setGroups?: SetGroupRule[];
  /** 各号位允许的主属性，空数组表示不限。 */
  mainAttrs: Record<number, string[]>;
  /** 是否仅使用强化 +15 的御魂。 */
  maxLevel: boolean;
  /** 是否仅使用已核实星级为六星的御魂，未知星级不视为六星。 */
  sixStarOnly?: boolean;
  /** 是否仅使用已核实未装备（inHero === false）的御魂。 */
  unequippedOnly?: boolean;
  /** 是否排除已在游戏方案/预设中占用（inPlan === true）的御魂。 */
  excludeInPlan?: boolean;
  /** 明确排除的御魂实例编号（如指定预设或其他已配成员已占用的御魂）。 */
  excludedUids?: string[];
  /** 白名单实例编号，开启仅未装备或排除预设占用时仍允许保留当前式神自穿御魂。 */
  allowedUids?: string[];
  /** 伤害类目标的套装增伤口径，默认按游戏原生纯面板（panel）。 */
  damageBonusMode?: DamageBonusMode;
  /** 启用套装对怪增伤口径时的细项参数。 */
  damageBonusOptions?: DamageBonusOptions;
  /** 本次最多检查的完整组合数。 */
  limit: number;
  /** 保留的最高分方案数，默认一套；界面请求二十套，上限二十。 */
  resultLimit?: number;
}

/** 满足条件的一套御魂及其精确面板。 */
export interface SearchResult {
  /** 六个位置按 1~6 号位顺序排列。 */
  pieces: SoulRecord[];
  /** 最终精确面板及目标指标值。 */
  panel: PanelStats;
  value: number;
  /** 生效的对怪增伤倍率；纯面板模式下恒为 1。 */
  damageMultiplier?: number;
  /** 生效的套装徽章摘要。 */
  activeSets?: ActiveSetSummary[];
}

/** 一次搜索结果，保留旧的单套入口，列表用于前二十套展示。 */
export interface SearchOutcome {
  /** 最高分方案，没有找到时为空。 */
  result: SearchResult | null;
  /** 新搜索按目标值降序返回；旧结果协议可缺省。 */
  results?: SearchResult[];
  /** 完整组合检查数、是否截断和属性缺失数量。 */
  checked: number;
  truncated: boolean;
  incomplete: number;
}
