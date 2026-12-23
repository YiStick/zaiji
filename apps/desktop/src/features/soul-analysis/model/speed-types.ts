/** @file 定义「御魂分析」板块一（一速御魂）的类型契约，供求解器与界面共同消费。 */
import type { SoulRecord } from '../../../shared/types/account-types';
import type { BucketDiagnostics } from './soul-buckets';

/** 头 / 命中尾 / 抵抗尾的四档速度门槛标识。 */
export type SpeedThresholdKey = 'true17' | 'fake17' | 'true16' | 'full6';

/** 命中套装分组的两种速度求解口径。 */
export type HitSpeedMode = 'slot4_hit' | 'hit_150';

/** 抵抗套装分组的两种速度求解口径。 */
export type ResistSpeedMode = 'slot4_res' | 'res_150';

/** 输出套装分组的两种速度求解口径。 */
export type OffenseSpeedMode = 'pure_speed' | 'full_crit';

/** 一速板块的完整口径开关。 */
export interface SpeedSolveModes {
  /** 头尾展示门槛（真17 / 假17 / 真16 / 满速）。 */
  readonly threshold: SpeedThresholdKey;
  /** 命中套装求解模式：4 号位主命中极限速或总命中 ≥150% 极限速。 */
  readonly hitMode: HitSpeedMode;
  /** 抵抗套装求解模式：4 号位主抵抗极限速或总抵抗 ≥150% 极限速。 */
  readonly resistMode: ResistSpeedMode;
  /** 输出套装求解模式：纯速度极限或满暴（≥100%）输出速。 */
  readonly offenseMode: OffenseSpeedMode;
  /** 满暴输出模式采用的式神基础暴击率（默认 0.10 即 10%）。 */
  readonly baseCrit?: number;
}

/** 一速御魂五大分组标识。 */
export type SpeedGroupCategory = 'basic' | 'hit' | 'resist' | 'offense' | 'other';

/** 单个一速监控项的静态定义。 */
export interface SpeedGroupItemDef {
  /** 稳定条目编号。 */
  readonly id: string;
  /** 界面展示名称。 */
  readonly label: string;
  /** 所属五大分组之一。 */
  readonly category: SpeedGroupCategory;
  /** 求解类型：散件多套、散件命抗一速、指定四件套、剩余套装最快。 */
  readonly kind: 'scatter' | 'hit_scatter' | 'resist_scatter' | 'set' | 'other_best_set';
  /** 套装编号（仅 `kind === 'set'` 时存在）。 */
  readonly suitId?: string;
  /** 散件独立顺位（1~4 速，仅 `kind === 'scatter'` 时存在）。 */
  readonly scatterRank?: 1 | 2 | 3 | 4;
}

/** 单个号位（1~6）的满速与高速分布统计。 */
export interface SlotSpeedSummary {
  /** 1~6 号位编号。 */
  readonly position: number;
  /** 该号位副属性最高速度（原始浮点精度）。 */
  readonly maxSubSpeed: number;
  /** 该号位由 `randomAttrRolls` 证实的满速件数。 */
  readonly fullSpeedCount: number;
  /** 该号位真 17（`>= 17.000`）件数。 */
  readonly true17Count: number;
  /** 该号位假 17（`>= 16.500 && < 17.000`）件数。 */
  readonly fake17Count: number;
  /** 该号位真 16（`> 16.000`）件数。 */
  readonly true16Count: number;
}

/** 单件头 / 命中尾 / 抵抗尾明细条目。 */
export interface HeadTailEntry {
  /** 原始御魂记录。 */
  readonly soul: SoulRecord;
  /** 稳定实例标识。 */
  readonly uid: string;
  /** 套装编号与标准名称。 */
  readonly suitId: string;
  readonly suitName: string;
  /** 号位（2 或 4）及主属性键名。 */
  readonly position: number;
  readonly mainAttr: string;
  /** 副属性速度与总速度（保留完整精度）。 */
  readonly subSpeed: number;
  readonly totalSpeed: number;
  /** 是否经 `randomAttrRolls` 证实为满速；缺记录时为 null。 */
  readonly isFullSpeed: boolean | null;
}

/** 某一门槛下的头 / 命中尾 / 抵抗尾汇总清单。 */
export interface HeadTailSummary {
  /** 2 号位主属性速度的高速件。 */
  readonly heads: readonly HeadTailEntry[];
  /** 4 号位主属性效果命中的高速件。 */
  readonly hitTails: readonly HeadTailEntry[];
  /** 4 号位主属性效果抵抗的高速件。 */
  readonly resistTails: readonly HeadTailEntry[];
}

/** 板块一顶部一速资产总览指标。 */
export interface SpeedOverviewMetrics {
  /** 全库六星 +15 副速度真 17（`>= 17.000`）件数。 */
  readonly true17Count: number;
  /** 全库六星 +15 副速度假 17（`>= 16.500 && < 17.000`）件数。 */
  readonly fake17Count: number;
  /** 全库六星 +15 副速度真 16（`> 16.000`，严格大于）件数。 */
  readonly true16Count: number;
  /** 全库六星 +15 经 `randomAttrRolls` 证实的满速件数。 */
  readonly fullSpeedCount: number;
  /** 缺失 `randomAttrRolls` 无法判定满速的六星 +15 件数。 */
  readonly unknownRollCount: number;
  /** 1~6 号位逐位高速分布。 */
  readonly slotStats: readonly SlotSpeedSummary[];
  /** 四档门槛各自的头 / 命中尾 / 抵抗尾清单。 */
  readonly headTailByThreshold: Readonly<Record<SpeedThresholdKey, HeadTailSummary>>;
}

/** 一速方案中的单个号位配装明细。 */
export interface SpeedSlotPiece {
  /** 1~6 号位编号。 */
  readonly position: number;
  /** 选中的原始御魂与实例编号。 */
  readonly soul: SoulRecord;
  readonly uid: string;
  /** 套装编号与名称。 */
  readonly suitId: string;
  readonly suitName: string;
  /** 本件提供的总速度与副属性速度。 */
  readonly totalSpeed: number;
  readonly subSpeed: number;
  /** 主属性键名。 */
  readonly mainAttr: string | null;
  /** 是否满速（缺失记录为 null）。 */
  readonly isFullSpeed: boolean | null;
}

/** 单项一速（散件或指定套装）的求解结果。 */
export interface SpeedSetResult {
  /** 监控项稳定编号与展示名称。 */
  readonly id: string;
  readonly label: string;
  readonly category: SpeedGroupCategory;
  /** 配置指定的套装编号（散件或动态项为 null）。 */
  readonly suitId: string | null;
  /** 实际命中的套装编号与名称（用于「其他套装满速」回显）。 */
  readonly resolvedSuitId: string | null;
  readonly resolvedSuitName: string | null;
  /** 成套可用或因缺件/不满足约束未成套。 */
  readonly status: 'ready' | 'incomplete';
  /** 6 件合计御魂速度（保留完整精度，未成套为 null）。 */
  readonly soulSpeed: number | null;
  /** 按 1~6 号位升序排列的配装明细。 */
  readonly pieces: readonly SpeedSlotPiece[];
  /** 6 件中最拖后腿的号位（1~6），未成套为 null。 */
  readonly weakestSlot: number | null;
  /** 下一个整数速度关口及差值（如 158.62 → 159，差 0.38）。 */
  readonly nextIntegerTarget: number | null;
  readonly gapToNextInteger: number | null;
  /** 附带约束属性名称与实际合计值（如总命中/总抵抗/总暴击）。 */
  readonly extraStatLabel: string | null;
  readonly extraStatValue: number | null;
  /** 辅助说明或未成套原因。 */
  readonly note: string | null;
}

/** 板块一（一速御魂）完整分析报告。 */
export interface SpeedAnalysisReport {
  /** 本次求解采用的口径配置。 */
  readonly modes: SpeedSolveModes;
  /** 顶部满速/真17/真16/头尾与分号位分布。 */
  readonly overview: SpeedOverviewMetrics;
  /** 按五大分组归类的一速结果（共 42 项）。 */
  readonly groups: Readonly<Record<SpeedGroupCategory, readonly SpeedSetResult[]>>;
  /** 按定义顺序展平的全部 42 项结果。 */
  readonly allItems: readonly SpeedSetResult[];
  /** 数据完整性诊断。 */
  readonly diagnostics: BucketDiagnostics;
}
