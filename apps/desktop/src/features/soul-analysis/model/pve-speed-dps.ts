/** @file 求解「速度输出（默认标杆：雪御前）」8 项满暴高速攻×暴伤预设。 */
import type { SoulRecord } from '../../../shared/types/account-types';
import { createPvePruneCache } from './pve-branch-helpers';
import type { PveSoulIndex } from './pve-bucket';
import { buildPveSoulIndex } from './pve-bucket';
import { resolveFixedHeroPanel, zeroPanelStats } from './pve-hero-stats';
import { solvePveTask } from './pve-solver';
import type {
  PveSpeedDpsItemResult,
  PveSpeedDpsOptions,
  PveSpeedDpsResult,
} from './pve-speed-dps-presets';
import { defaultSpeedDpsHeroId, pveSpeedDpsPresets } from './pve-speed-dps-presets';

export type {
  PveSpeedDpsItemResult,
  PveSpeedDpsOptions,
  PveSpeedDpsPreset,
  PveSpeedDpsResult,
} from './pve-speed-dps-presets';
export { defaultSpeedDpsHeroId, pveSpeedDpsPresets } from './pve-speed-dps-presets';

/**
 * 在已有御魂索引上批量求解 8 项速度输出预设（默认标杆式神雪御前）。
 * @param index 预构建御魂索引。
 * @param options 速度输出求解选项。
 * @returns 完整 8 项速度输出面板与配装结果。
 */
export function solvePveSpeedDpsFromIndex(
  index: PveSoulIndex,
  options: PveSpeedDpsOptions,
): PveSpeedDpsResult {
  const startedAt = performance.now();
  const heroId = options.heroId ?? defaultSpeedDpsHeroId;
  const resolved = resolveFixedHeroPanel(heroId);
  const basePanel = options.customBasePanel ?? resolved?.panel ?? zeroPanelStats;
  const heroName = resolved?.hero.name ?? heroId;

  /** 8 项速度输出预设均共享同一满暴速攻爆投影与有效固有口径，跨项复用单套 Pareto 前沿。 */
  const pruneCache = createPvePruneCache();
  const items: PveSpeedDpsItemResult[] = pveSpeedDpsPresets.map((preset) => {
    const result = solvePveTask(index, {
      basePanel,
      recipe: { kind: 'fourPlusTwo', fourSuitId: preset.fourSuitId, twoSuitId: preset.twoSuitId },
      metric: 'attackCritDamage',
      panelMode: 'total',
      requireFullCrit: true,
      minSpeed: preset.minSpeedExclusive,
      strictMinSpeed: true,
      validInnateOnly: options.validInnateOnly,
      qualifiedLine: preset.qualifiedLine,
      graduatedLine: preset.graduatedLine,
      maxBranches: options.maxBranches,
      pruneCache,
    });
    return { preset, result };
  });

  return {
    heroId,
    heroName,
    basePanel,
    items,
    totalElapsedMs: Math.max(0, performance.now() - startedAt),
  };
}

/**
 * 直接从原始御魂库存求解速度输出预设（便于独立调用与单测）。
 * @param souls 账号原始御魂列表。
 * @param options 速度输出选项。
 * @returns 速度输出聚合结果。
 */
export function solvePveSpeedDps(
  souls: readonly SoulRecord[],
  options: PveSpeedDpsOptions,
): PveSpeedDpsResult {
  const index = buildPveSoulIndex(souls, {
    maxLevelOnly: options.maxLevelOnly,
    sixStarOnly: options.sixStarOnly,
  });
  return solvePveSpeedDpsFromIndex(index, options);
}
