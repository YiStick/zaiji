/** @file 批量求解 18 位常规 PVE 辅助式神卡片墙（支持多方案与流式进度回传）。 */
import { selectAssistPresets } from './pve-assist-presets';
import type { PveSoulIndex } from './pve-bucket';
import { resolveFixedHeroPanel, zeroPanelStats } from './pve-hero-stats';
import type { PveBatchCallbacks } from './pve-task-solver';
import { solvePveTask } from './pve-task-solver';
import type { PveAssistCardResult, PveAssistOptions, PveAssistPlanResult } from './pve-types';

/**
 * 批量求解常规 PVE 辅助式神卡片墙（默认全部 18 位含多方案）。
 * @param index 预构建御魂索引。
 * @param options 辅助求解选项。
 * @param callbacks 流式回调与取消钩子。
 * @param progressBase 进度偏移量（用于与矩阵合并总进度）。
 * @param progressTotal 进度总项数。
 * @returns 辅助卡片结果列表。
 */
export function solvePveAssists(
  index: PveSoulIndex,
  options: PveAssistOptions,
  callbacks?: PveBatchCallbacks,
  progressBase = 0,
  progressTotal?: number,
): PveAssistCardResult[] {
  const presets = selectAssistPresets(options.enabledPresetIds);
  const totalPlans = progressTotal ?? presets.reduce((sum, preset) => sum + preset.plans.length, 0);
  const cards: PveAssistCardResult[] = [];
  let completed = progressBase;

  for (const preset of presets) {
    if (callbacks?.shouldCancel?.()) break;
    const resolved = resolveFixedHeroPanel(preset.heroId);
    const basePanel = resolved?.panel ?? zeroPanelStats;
    const planResults: PveAssistPlanResult[] = [];

    for (const plan of preset.plans) {
      if (callbacks?.shouldCancel?.()) break;
      const custom = options.customThresholds?.[plan.planId];
      const result = solvePveTask(index, {
        basePanel,
        recipe: plan.recipe,
        metric: plan.metric,
        panelMode: plan.panelMode,
        requireFullCrit: plan.requireFullCrit,
        minSpeed: plan.minSpeed ?? null,
        mainAttrs: plan.mainAttrs,
        validInnateOnly: options.validInnateOnly,
        qualifiedLine: custom?.qualified ?? plan.qualifiedLine,
        graduatedLine: custom?.graduated ?? plan.graduatedLine,
        maxBranches: options.maxBranches,
      });
      planResults.push({
        planId: plan.planId,
        label: plan.label,
        recipe: plan.recipe,
        note: plan.note,
        result,
      });
      completed += 1;
      callbacks?.onProgress?.({
        phase: 'assist',
        completed,
        total: totalPlans,
        currentLabel: `${preset.heroName} · ${plan.label}`,
      });
    }

    const card: PveAssistCardResult = {
      presetId: preset.id,
      heroId: preset.heroId,
      heroName: preset.heroName,
      rarity: preset.rarity,
      group: preset.group,
      roleTag: preset.roleTag,
      basePanel,
      plans: planResults,
    };
    cards.push(card);
    callbacks?.onAssistCard?.(card);
  }
  return cards;
}
