/** @file 批量求解 PVE 输出矩阵（13 套 × 4/7 列）并重导出常规辅助批量求解入口。 */
import { suitNameById } from '../../../shared/catalog/soul-suit-index';
import { createPvePruneCache } from './pve-branch-helpers';
import type { PveSoulIndex } from './pve-bucket';
import { resolveFixedHeroPanel, zeroPanelStats } from './pve-hero-stats';
import {
  findBenchmarkHero,
  getActiveTwoPieceColumns,
  pveOutputSuitPresets,
} from './pve-output-presets';
import type { PveBatchCallbacks } from './pve-task-solver';
import { solvePveTask } from './pve-task-solver';
import type {
  PveMatrixCellResult,
  PveMatrixOptions,
  PveMatrixResult,
  PveMatrixRowResult,
  PveOutputSuitPreset,
} from './pve-types';

export { solvePveAssists } from './pve-assist-solver';

/** 组装包含额外自定义四件套的输出矩阵行清单。@param extraSuitIds 额外套装编号。@returns 去重后的行预设数组。 */
export function resolveMatrixSuits(extraSuitIds?: readonly string[]): PveOutputSuitPreset[] {
  const result: PveOutputSuitPreset[] = [...pveOutputSuitPresets];
  const existing = new Set(result.map((item) => item.suitId));
  for (const suitId of extraSuitIds ?? []) {
    if (existing.has(suitId)) continue;
    const name = suitNameById[suitId];
    if (!name) continue;
    existing.add(suitId);
    result.push({ suitId, name, shortName: name, tier: 'T2', note: '用户自定义添加四件套' });
  }
  return result;
}

/**
 * 批量求解 PVE 输出矩阵（默认 13 套 × 4 首领列，支持展开至 7 列与切换标杆式神）。
 * @param index 预构建御魂索引。
 * @param options 矩阵求解选项。
 * @param callbacks 可选流式进度与取消回调。
 * @returns 完整输出矩阵结果。
 */
export function solvePveMatrix(
  index: PveSoulIndex,
  options: PveMatrixOptions,
  callbacks?: PveBatchCallbacks,
  progressBase = 0,
  progressTotal?: number,
): PveMatrixResult {
  const startedAt = performance.now();
  const benchmark = findBenchmarkHero(options.heroId);
  const resolved = resolveFixedHeroPanel(options.heroId);
  const basePanel = options.customBasePanel ?? resolved?.panel ?? zeroPanelStats;
  const heroName = benchmark?.name ?? resolved?.hero.name ?? options.heroId;
  const metric = options.metricOverride ?? benchmark?.metric ?? 'attackCritDamage';
  const panelMode = benchmark?.panelMode ?? 'total';
  const canCrit = benchmark ? benchmark.canCrit : true;
  const requireFullCrit = canCrit && options.fullCritOnly;
  const speedFloor = Math.max(options.superStar ? 128 : 0, options.minSpeed ?? 0);
  const minSpeed = speedFloor > 0 ? speedFloor : null;
  const qualifiedLine = options.qualifiedLine ?? benchmark?.qualifiedLine ?? 28000;
  const graduatedLine = options.graduatedLine ?? benchmark?.graduatedLine ?? 30000;

  const columns = getActiveTwoPieceColumns(options.includeExtendedColumns);
  const suits = resolveMatrixSuits(options.extraSuitIds);
  const totalTasks = progressTotal ?? suits.length * columns.length;
  /** 矩阵全部格子共享同一标杆面板、指标与过滤口径，跨格复用单套与散件 Pareto 剪枝结果。 */
  const pruneCache = createPvePruneCache();
  const rows: PveMatrixRowResult[] = [];
  let completed = progressBase;

  for (const suit of suits) {
    if (callbacks?.shouldCancel?.()) break;
    const cells: PveMatrixCellResult[] = [];
    let validSum = 0;
    let validCount = 0;
    let qualifiedCount = 0;
    let graduatedCount = 0;

    for (const column of columns) {
      if (callbacks?.shouldCancel?.()) break;
      const result = solvePveTask(index, {
        basePanel,
        recipe: { kind: 'fourPlusTwo', fourSuitId: suit.suitId, twoSuitId: column.suitId },
        metric,
        panelMode,
        requireFullCrit,
        minSpeed,
        validInnateOnly: options.validInnateOnly,
        qualifiedLine,
        graduatedLine,
        maxBranches: options.maxBranches,
        pruneCache,
      });
      const cell: PveMatrixCellResult = {
        suitId: suit.suitId,
        suitName: suit.name,
        columnId: column.id,
        columnName: column.name,
        result,
      };
      cells.push(cell);
      if (result.tier !== 'empty') {
        validSum += result.value;
        validCount += 1;
      }
      if (result.tier === 'qualified' || result.tier === 'graduated') qualifiedCount += 1;
      if (result.tier === 'graduated') graduatedCount += 1;

      completed += 1;
      callbacks?.onMatrixCell?.(cell);
      callbacks?.onProgress?.({
        phase: 'matrix',
        completed,
        total: totalTasks,
        currentLabel: `${suit.shortName} · ${column.shortName}`,
      });
    }

    rows.push({
      suitId: suit.suitId,
      suitName: suit.name,
      tier: suit.tier,
      cells,
      averageValue: validCount > 0 ? validSum / validCount : null,
      qualifiedCount,
      graduatedCount,
    });
  }

  return {
    heroId: options.heroId,
    heroName,
    basePanel,
    metric,
    panelMode,
    canCrit,
    columns,
    rows,
    missingInnateCount: index.totalMissingInnate,
    totalElapsedMs: Math.max(0, performance.now() - startedAt),
  };
}
