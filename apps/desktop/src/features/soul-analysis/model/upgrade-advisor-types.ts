/** @file 「去提升」单套诊断与跨板块「一键提升筛选」的纯类型契约。 */
import type { SoulRecord } from '../../../shared/types/account-types';
import type { SoulDropHint } from './soul-drop-hints';

/** 目标配装方向模式；未显式传入时由 `focusKeys` 自动推导 2/4/6 主属性与首领固有约束。 */
export type UpgradeTargetMode =
  | 'atk_crit'
  | 'spd_atk_crit'
  | 'pure_atk'
  | 'def'
  | 'def_crit'
  | 'hp'
  | 'hp_crit'
  | 'pure_cdmg'
  | 'speed'
  | 'hit'
  | 'resist';

/** 2/4/6 号位允许的主属性键映射表（未约束的号位不限制主属性）。 */
export type AllowedMainAttrsBySlot = Partial<Record<2 | 4 | 6, readonly string[]>>;

/** 单套目标推导或显式指定的主属性与首领固有属性校验规则。 */
export interface EmbryoAttrConstraints {
  /** 2/4/6 号位允许的主属性键表。 */
  readonly allowedMainAttrsBySlot: AllowedMainAttrsBySlot;
  /** 首领御魂允许的固有属性键列表（未配置或空数组表示不限）。 */
  readonly allowedInnateAttrs?: readonly string[];
}

/** 单套配装「去提升」的诊断输入契约，同时适配板块一（一速）与板块二（PVE）。 */
export interface UpgradeDiagnoseInput {
  /** 目标唯一标识与展示名称（如 `offense-300048` 或 `狂骨·荒骷髅`）。 */
  readonly targetId: string;
  readonly targetLabel: string;
  /** 当前 6 件配装（缺件时可少于 6 件或为空）。 */
  readonly pieces: readonly SoulRecord[];
  /** 核心关注副属性键名。 */
  readonly focusKeys: readonly string[];
  /** 可选目标配装模式，未传入时按 `focusKeys` 自动推导主属性与固有约束。 */
  readonly mode?: UpgradeTargetMode;
  /** 需要重点补强的目标套装编号列表（未提供时自动从当前配装短板号位提取）。 */
  readonly preferredSuitIds?: readonly string[];
  /** 各号位期望的主属性约束（旧字段，兼容保留；优先级低于 `allowedMainAttrsBySlot`）。 */
  readonly preferredMainAttrs?: Readonly<Record<number, readonly string[]>>;
  /** 2/4/6 号位允许的主属性键表（覆盖默认推导；传空数组可显式放开某号位约束）。 */
  readonly allowedMainAttrsBySlot?: AllowedMainAttrsBySlot;
  /** 首领御魂允许的固有属性键列表（覆盖默认推导；传空数组可显式不限固有）。 */
  readonly allowedInnateAttrs?: readonly string[];
  /** 距离达标或毕业线的差值（用于跨目标优先级排序）。 */
  readonly gapValue?: number | null;
}

/** 单个号位在当前配装中的短板归因。 */
export interface SlotAttribution {
  /** 1~6 号位编号。 */
  readonly position: number;
  /** 当前占用御魂的套装编号与名称。 */
  readonly suitId: string;
  readonly suitName: string;
  /** 在 `focusKeys` 上的当前有效腿数（0~4）；缺失 `randomAttrRolls` 为 null。 */
  readonly currentValidLegs: number | null;
  /** 在 `focusKeys` 上的强化已中手数（0~5，不含初始副属性）；缺失 `randomAttrRolls` 为 null。 */
  readonly currentUpgradeHits: number | null;
  /** 在 `focusKeys` 上的副属性归一化数值得分。 */
  readonly currentFocusScore: number;
  /** 是否被判定为本套最拖后腿的 1~2 个短板号位。 */
  readonly isWeakest: boolean;
  /** 面向玩家的短板原因说明。 */
  readonly reason: string;
}

/** 单颗 0~14 级高潜待强化胚子推荐项。 */
export interface EmbryoRecommendation {
  /** 原始御魂实例与稳定编号。 */
  readonly soul: SoulRecord;
  readonly uid: string;
  /** 套装编号与名称。 */
  readonly suitId: string;
  readonly suitName: string;
  /** 号位、当前等级、主属性键及中文主属性/首领固有属性展示文案。 */
  readonly position: number;
  readonly level: number;
  readonly mainAttr: string | null;
  readonly mainAttrLabel: string;
  readonly innateAttrLabel: string | null;
  /** 由 `randomAttrRolls` 严格核算的初始腿数、当前有效腿数、强化已中手数（0~5）、剩余强化次数与强化最多可中手数（0~5）。 */
  readonly initialLegs: 2 | 3 | 4;
  readonly validLegs: number;
  readonly currentHits: number;
  readonly remainingUpgrades: number;
  readonly maxReachableHits: number;
  /** 当前已命中的核心副属性之和。 */
  readonly currentFocusValue: number;
  /** 综合推荐优先级分数。 */
  readonly priorityScore: number;
  /** 推荐强化理由文案。 */
  readonly reason: string;
}

/** 单套「去提升」完整诊断报告。 */
export interface UpgradeAdvice {
  /** 目标标识与名称。 */
  readonly targetId: string;
  readonly targetLabel: string;
  /** 逐号位短板归因（1~6 升序）。 */
  readonly slotAttributions: readonly SlotAttribution[];
  /** 最拖后腿的 1~2 个号位编号。 */
  readonly weakestSlots: readonly number[];
  /** 仓库中可直接赌强化的 0~14 级高潜胚子（按优先级降序）。 */
  readonly embryos: readonly EmbryoRecommendation[];
  /** 针对短板套装的刷本与星期指引（仓库无好胚子时作为行动兜底）。 */
  readonly dropHints: readonly SoulDropHint[];
  /** 一句话核心诊断摘要。 */
  readonly summary: string;
}

/** 「一键提升筛选」三大分类页签标识：速度冲速、PVE 补强、全库满属性多有效胚子。 */
export type GlobalUpgradeCategory = 'speed' | 'pve' | 'multiValid';

/** 跨板块「一键提升筛选」的聚合胚子条目（高杠杆或高潜力胚子优先）。 */
export interface GlobalUpgradeFilterItem {
  /** 推荐强化的 0~14 级胚子详情。 */
  readonly embryo: EmbryoRecommendation;
  /** 该胚子可同时助力的未达标/待提升目标清单。 */
  readonly impactedTargets: ReadonlyArray<{
    readonly targetId: string;
    readonly targetLabel: string;
    readonly gapValue: number | null;
  }>;
  /** 可惠及的目标总数（杠杆倍数）。 */
  readonly leverageCount: number;
  /** 综合排序分（数值越高越靠前）。 */
  readonly leverageScore: number;
  /** 所属「一键提升筛选」分类页签。 */
  readonly category?: GlobalUpgradeCategory;
  /** 面向玩家的分类或流派高亮标签（如 `冲头双速`、`满4腿·4有效（攻暴爆速）`）。 */
  readonly categoryTag?: string;
}

/** 「一键提升筛选」三类分栏胚子桶（速度 / PVE / 满属性多有效胚子）。 */
export interface GlobalUpgradeBuckets {
  /** 冲速 / 冲头 / 冲尾与全中速半成品待强胚子。 */
  readonly speed: readonly GlobalUpgradeFilterItem[];
  /** PVE 输出矩阵、雪御前速度输出与 18 位常规辅助待补强胚子。 */
  readonly pve: readonly GlobalUpgradeFilterItem[];
  /** 全库满 4 条初始副属性且含 ≥3 条同流派有效副属性、未歪废属性的极品胚子。 */
  readonly multiValid: readonly GlobalUpgradeFilterItem[];
}
