/** @file 公共御魂分桶与原始强化事件剖面的纯类型契约。 */
import type { SoulRecord } from '../../../shared/types/account-types';

/** 单件御魂经 `randomAttrRolls` 严格核算的强化事件剖面（适用 0~15 级）。 */
export interface ParsedRollInfo {
  /** 初始底子腿数（2/3/4 腿）。 */
  readonly initialLegs: 2 | 3 | 4;
  /** 各副属性在初始之后重复强化命中的次数（0~5）。 */
  readonly counts: Readonly<Record<string, number>>;
  /** 已发生的强化总次数（含开新腿，等于 `Math.floor(level / 3)`）。 */
  readonly upgradeTotal: number;
  /** 距离 +15 满级还剩余的强化次数（`5 - Math.floor(level / 3)`）。 */
  readonly remainingUpgrades: number;
  /** `randomAttrRolls` 中的总事件数。 */
  readonly totalEvents: number;
}

/** 供各分析引擎复用的标准化御魂条目。 */
export interface AnalyzableSoul {
  /** 原始快照御魂引用。 */
  readonly soul: SoulRecord;
  /** 稳定实例标识。 */
  readonly uid: string;
  /** 套装编号与标准名称。 */
  readonly suitId: string;
  readonly suitName: string;
  /** 1~6 号位、星级与强化等级。 */
  readonly position: number;
  readonly star: number;
  readonly level: number;
  /** 主属性键名、原始数值与完整主属性数值字典。 */
  readonly mainAttr: string | null;
  readonly mainValue: number;
  readonly baseValues: Readonly<Record<string, number>>;
  /** 副属性原始数值表。 */
  readonly subValues: Readonly<Record<string, number>>;
  /** 首领固有属性（普通御魂为 null）。 */
  readonly innateAttr: { readonly key: string; readonly value: number } | null;
  /** 是否为首领御魂。 */
  readonly isBoss: boolean;
  /** 副属性速度、总速度（主+副）以及常用总属性（含主/副/固有）。 */
  readonly speedSub: number;
  readonly speedTotal: number;
  readonly critTotal: number;
  readonly hitTotal: number;
  readonly resistTotal: number;
  /** 强化事件剖面；缺少或损坏 `randomAttrRolls` 时为 null，严禁数值反推。 */
  readonly rollInfo: ParsedRollInfo | null;
}

/** 预处理阶段的过滤与数据完整性诊断计数。 */
export interface BucketDiagnostics {
  /** 快照御魂总件数。 */
  readonly totalSouls: number;
  /** 进入正式分析池的六星 +15 件数（不含助势与首领固有缺失件）。 */
  readonly sixStarMaxCount: number;
  /** 被排除的助势御魂件数。 */
  readonly excludedAssistCount: number;
  /** 非六星或编号异常被排除的件数。 */
  readonly excludedLowStarCount: number;
  /** 六星 +15 中缺少合法 `randomAttrRolls` 的件数。 */
  readonly missingRollsCount: number;
  /** 首领御魂中缺少合法 `singleAttr` 固有属性的件数。 */
  readonly missingInnateCount: number;
  /** 六星 0~14 级未满级胚子池件数。 */
  readonly embryoCount: number;
}

/** 按套装与号位预分桶的御魂索引，供一速与去提升引擎共享。 */
export interface SoulBuckets {
  /** 全部可参与正式分析的六星 +15 御魂（不含助势）。 */
  readonly maxSixStar: readonly AnalyzableSoul[];
  /** 全部六星 0~14 级胚子（不含助势）。 */
  readonly embryos: readonly AnalyzableSoul[];
  /** 按号位（下标 0~5 对应 1~6 号位）分桶的 +15 御魂。 */
  readonly bySlot: ReadonlyArray<readonly AnalyzableSoul[]>;
  /** 按 `suitId -> 6 个号位` 分桶的 +15 御魂。 */
  readonly bySuitSlot: ReadonlyMap<string, ReadonlyArray<readonly AnalyzableSoul[]>>;
  /** 按 `suitId -> 6 个号位` 分桶的 0~14 级胚子。 */
  readonly embryoBySuitSlot: ReadonlyMap<string, ReadonlyArray<readonly AnalyzableSoul[]>>;
  /** 按 `uid` 索引的六星 +15 成品查找表，供去提升引擎 O(1) 定位。 */
  readonly maxByUid: ReadonlyMap<string, AnalyzableSoul>;
  /** 1~6 号位各自的满级最快单件缓存（下标 0~5），供纯套装一速 O(1) 复用。 */
  readonly fastestBySlot: ReadonlyArray<AnalyzableSoul | null>;
  /** 六星 +15 已知套装中因缺失首领固有被跳过的按套装计数表，供 PVE 与传家宝复用。 */
  readonly missingInnateMaxBySuit: ReadonlyMap<string, number>;
  /** 六星 0~15 级首领御魂中因缺失固有被跳过的件数，供御魂雷达复用。 */
  readonly missingBossInnateCount: number;
  /** 数据完整性与排除项诊断。 */
  readonly diagnostics: BucketDiagnostics;
}
