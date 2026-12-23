/** @file 定义 PVE 输出矩阵、常规辅助与批量计算的返回结果类型。 */
import type { SoulRecord } from '../../../shared/types/account-types';
import type { PanelStats } from '../../soul-calculator/hero-panels';
import type { PveHeirloomReport } from './pve-heirloom-types';
import type { PveSpeedDpsResult } from './pve-speed-dps';
import type {
  PveMetric,
  PvePanelMode,
  PveSetRecipe,
  PveSuitTier,
  PveTier,
  PveTwoPieceColumn,
} from './pve-types';

/** 单套配装求解结果。 */
export interface PveLoadoutResult {
  /** 对应口径下的主目标数值，无解时为 0。 */
  value: number;
  /** 使用的求解指标。 */
  metric: PveMetric;
  /** 使用的口径（总面板或御魂加成）。 */
  panelMode: PvePanelMode;
  /** 含基础面板的最终面板。 */
  totalPanel: PanelStats;
  /** 纯御魂、两件套与首领固有提供的面板增量。 */
  bonusPanel: PanelStats;
  /** 命中的六件原始御魂（按 1 至 6 号位升序），无解时为空。 */
  pieces: SoulRecord[];
  /** 达标判档结果。 */
  tier: PveTier;
  /** 本次判档使用的达标线与毕业线。 */
  qualifiedLine: number;
  graduatedLine: number;
  /** 是否命中分支上限而提前截断。 */
  truncated: boolean;
  /** 本次搜索实际访问分支数。 */
  visited: number;
  /** 单次求解耗时（毫秒）。 */
  elapsedMs: number;
  /** 无解或特例提示文案。 */
  reason?: string;
  /** 筛选范围内缺失首领固有属性而被跳过的御魂件数。 */
  missingInnateCount: number;
}

/** 输出矩阵单格结果。 */
export interface PveMatrixCellResult {
  /** 四件套编号与名称。 */
  suitId: string;
  suitName: string;
  /** 两件套列编号与名称。 */
  columnId: string;
  columnName: string;
  /** 配装求解结果。 */
  result: PveLoadoutResult;
}

/** 输出矩阵单行结果。 */
export interface PveMatrixRowResult {
  /** 四件套编号、标准名与梯队。 */
  suitId: string;
  suitName: string;
  tier: PveSuitTier;
  /** 该行所有两件套列的计算格。 */
  cells: PveMatrixCellResult[];
  /** 有效格目标值的参考均值，全无解时为空。 */
  averageValue: number | null;
  /** 达标（含毕业）格数与毕业格数。 */
  qualifiedCount: number;
  graduatedCount: number;
}

/** 输出矩阵完整结果。 */
export interface PveMatrixResult {
  /** 标杆式神信息与所用裸面板。 */
  heroId: string;
  heroName: string;
  basePanel: PanelStats;
  /** 实际执行的指标、口径与是否允许暴击。 */
  metric: PveMetric;
  panelMode: PvePanelMode;
  canCrit: boolean;
  /** 本次计算的列清单与行结果。 */
  columns: PveTwoPieceColumn[];
  rows: PveMatrixRowResult[];
  /** 库存中缺失首领固有属性的御魂总数。 */
  missingInnateCount: number;
  /** 矩阵总耗时（毫秒）。 */
  totalElapsedMs: number;
}

/** 辅助式神单方案结果。 */
export interface PveAssistPlanResult {
  /** 方案编号、名称、套装搭配与说明。 */
  planId: string;
  label: string;
  recipe: PveSetRecipe;
  note: string;
  /** 配装求解结果。 */
  result: PveLoadoutResult;
}

/** 辅助式神单卡片结果。 */
export interface PveAssistCardResult {
  /** 预设标识、式神基本信息与所用裸面板。 */
  presetId: string;
  heroId: string;
  heroName: string;
  rarity: string;
  group: 'core' | 'extended';
  roleTag: string;
  basePanel: PanelStats;
  /** 该式神全部方案的求解结果。 */
  plans: PveAssistPlanResult[];
}

/** 批量计算进度汇报。 */
export interface PveBatchProgress {
  /** 当前所处阶段。 */
  phase: 'indexing' | 'matrix' | 'speedDps' | 'assist' | 'heirloom' | 'done';
  /** 已完成项数与总项数。 */
  completed: number;
  total: number;
  /** 当前正在求解的格子或辅助名称。 */
  currentLabel: string;
}

/** 板块二批量计算完整聚合结果（用于页面渲染与缓存持久化）。 */
export interface PveBatchResult {
  /** 缓存结构版本号，规则或预设变更时递增。 */
  version: number;
  /** 计算完成时间戳（毫秒）。 */
  computedAt: number;
  /** 输出矩阵结果，未请求矩阵时为空。 */
  matrix: PveMatrixResult | null;
  /** 常规辅助式神卡片结果列表。 */
  assists: PveAssistCardResult[];
  /** 速度输出（默认雪御前 6 项）结果，未请求时为空。 */
  speedDps?: PveSpeedDpsResult | null;
  /** 首领输出与普通输出传家宝统计报告，未请求时为空。 */
  heirlooms?: PveHeirloomReport | null;
  /** 本次全量计算耗时（毫秒）。 */
  totalElapsedMs: number;
}
