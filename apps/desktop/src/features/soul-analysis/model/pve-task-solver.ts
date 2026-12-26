/** @file 单项 PVE 配装求解调度器：按数学特性分流至精确 DP 或分支定界并重新核算面板。 */
import type { PanelStats } from '../../soul-calculator/hero-panels';
import type { PvePruneCache } from './pve-branch-helpers';
import { solveBranchAndBoundPve } from './pve-branch-solver';
import type { IndexedSoul, PveSoulIndex } from './pve-bucket';
import {
  evaluatePvePieces,
  extractPveMetricValue,
  judgePveTier,
  zeroPanelStats,
} from './pve-hero-stats';
import { solveLinearPve } from './pve-linear-solver';
import { createTaskProjection } from './pve-prune';
import { solveScatterBranchAndBoundPve } from './pve-scatter-branch-solver';
import type {
  PveAssistCardResult,
  PveBatchProgress,
  PveLoadoutResult,
  PveMainAttrKey,
  PveMatrixCellResult,
  PveMetric,
  PvePanelMode,
  PveSetRecipe,
} from './pve-types';

/** 默认单任务分支上限，与御魂计算器保持一致。 */
const defaultMaxBranches = 1_000_000;

/** 单项配装求解的底层任务描述。 */
export interface PveSolveTask {
  /** 式神基准裸面板、套装搭配规则、目标指标与口径。 */
  basePanel: PanelStats;
  recipe: PveSetRecipe;
  metric: PveMetric;
  panelMode: PvePanelMode;
  /** 满暴与速度下限约束。 */
  requireFullCrit: boolean;
  minSpeed: number | null;
  strictMinSpeed?: boolean;
  /** 可选位置主属性限制与有效固有首领过滤。 */
  mainAttrs?: Readonly<Partial<Record<number, readonly PveMainAttrKey[]>>>;
  validInnateOnly: boolean;
  /** 达标与毕业参考线、搜索预算及可选同口径跨格剪枝缓存。 */
  qualifiedLine: number;
  graduatedLine: number;
  maxBranches?: number;
  pruneCache?: PvePruneCache;
}

/** 批量流式求解的可选回调与取消钩子。 */
export interface PveBatchCallbacks {
  /** 进度变更回调。 */
  onProgress?: (progress: PveBatchProgress) => void;
  /** 单个矩阵格求解完成回调。 */
  onMatrixCell?: (cell: PveMatrixCellResult) => void;
  /** 单张辅助卡片求解完成回调。 */
  onAssistCard?: (card: PveAssistCardResult) => void;
  /** 返回 true 时立即中止后续格子与辅助计算。 */
  shouldCancel?: () => boolean;
}

/** 统计当前配方涉及套装下因缺首领固有被跳过的御魂件数。 */
function countRecipeMissingInnate(index: PveSoulIndex, recipe: PveSetRecipe): number {
  if (recipe.kind === 'fourPlusTwo' && recipe.twoSuitId !== null) {
    return (
      (index.missingInnateBySuit.get(recipe.fourSuitId) ?? 0) +
      (index.missingInnateBySuit.get(recipe.twoSuitId) ?? 0)
    );
  }
  return index.totalMissingInnate;
}

/**
 * 在预构建索引上求解单个 PVE 配装任务，自动在 1D 精确 DP 与分支定界间分流。
 * @param index 预构建御魂索引。
 * @param task 单项配装任务。
 * @returns 完整配装结果、面板明细、达标判档与截断标记。
 */
export function solvePveTask(index: PveSoulIndex, task: PveSolveTask): PveLoadoutResult {
  const startedAt = performance.now();
  const projection = createTaskProjection(
    task.metric,
    task.basePanel,
    task.requireFullCrit,
    task.minSpeed,
  );
  const missingInnateCount = countRecipeMissingInnate(index, task.recipe);
  const maxBranches = task.maxBranches ?? defaultMaxBranches;
  const useLinear = !projection.isProduct && !projection.needCrit && !projection.needSpeed;

  let items: IndexedSoul[] = [];
  let visited = 0;
  let truncated = false;

  if (useLinear) {
    const matched = solveLinearPve(
      index,
      task.recipe,
      projection,
      task.mainAttrs,
      task.validInnateOnly,
    );
    items = matched.items;
    visited = matched.visited;
  } else if (task.recipe.kind === 'fourPlusTwo') {
    const matched = solveBranchAndBoundPve({
      index,
      fourSuitId: task.recipe.fourSuitId,
      twoSuitId: task.recipe.twoSuitId,
      projection,
      requireFullCrit: task.requireFullCrit,
      minSpeed: task.minSpeed,
      strictMinSpeed: task.strictMinSpeed,
      mainAttrs: task.mainAttrs,
      validInnateOnly: task.validInnateOnly,
      maxBranches,
      pruneCache: task.pruneCache,
    });
    items = matched.items;
    visited = matched.visited;
    truncated = matched.truncated;
  } else {
    const matched = solveScatterBranchAndBoundPve({
      index,
      projection,
      requireFullCrit: task.requireFullCrit,
      minSpeed: task.minSpeed,
      strictMinSpeed: task.strictMinSpeed,
      mainAttrs: task.mainAttrs,
      validInnateOnly: task.validInnateOnly,
      maxBranches,
    });
    items = matched.items;
    visited = matched.visited;
    truncated = matched.truncated;
  }

  const elapsedMs = Math.max(0, performance.now() - startedAt);
  if (items.length !== 6) {
    return {
      value: 0,
      metric: task.metric,
      panelMode: task.panelMode,
      totalPanel: { ...task.basePanel },
      bonusPanel: { ...zeroPanelStats },
      pieces: [],
      tier: 'empty',
      qualifiedLine: task.qualifiedLine,
      graduatedLine: task.graduatedLine,
      truncated,
      visited,
      elapsedMs,
      reason: truncated ? '搜索达到分支上限且尚未找到可行解' : '当前条件下未凑齐可用六件套',
      missingInnateCount,
    };
  }

  const { totalPanel, bonusPanel, sortedPieces } = evaluatePvePieces(
    items.map((entry) => entry.soul),
    task.basePanel,
  );
  const value = extractPveMetricValue(totalPanel, bonusPanel, task.metric, task.panelMode);
  return {
    value,
    metric: task.metric,
    panelMode: task.panelMode,
    totalPanel,
    bonusPanel,
    pieces: sortedPieces,
    tier: judgePveTier(value, task.qualifiedLine, task.graduatedLine, true),
    qualifiedLine: task.qualifiedLine,
    graduatedLine: task.graduatedLine,
    truncated,
    visited,
    elapsedMs,
    reason: truncated ? '已达分支预算上限，结果为当前可行下界' : undefined,
    missingInnateCount,
  };
}
