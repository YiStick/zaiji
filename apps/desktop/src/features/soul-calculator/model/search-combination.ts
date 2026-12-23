/** @file 初始方案核算：只使用真实属性、套装件数、方向套装组和硬条件，不将寻优偏离量当成有效结果。 */
import { soulPosition } from '../../souls/souls';
import { calculatePanel, emptyBonus } from './panel';
import type { PanelBonus } from './panel';
import { metricValue, objectiveMetricScore } from './search-attributes';
import { matchesConstraints } from './search-leaf';
import type { OrderedSoul } from './search-order';
import type { SearchOptions, SearchResult } from './search-types';
import { setBonus } from './set-bonus';
import { matchesSetRules, summarizeActiveSets } from './set-groups';

/**
 * 按真实件数核算完整组合，包含生效套装摘要与可选对怪增伤倍率。
 * @param pieces 六件候选。
 * @param options 原始面板与条件。
 * @returns 未舍入的面板、目标值、增伤倍率及生效套装。
 */
export function evaluateCombination(pieces: OrderedSoul[], options: SearchOptions): SearchResult {
  const total = { ...options.extra };
  const counts = new Map<string, number>();
  for (const item of pieces) {
    for (const key of Object.keys(emptyBonus) as (keyof PanelBonus)[]) {
      total[key] += item.bonus[key];
    }
    const id = String(item.soul.suitId);
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  for (const [id, count] of counts) {
    const effect = setBonus(id);
    if (effect && count >= 2) total[effect.key] += effect.value * (count === 6 ? 2 : 1);
  }
  const panel = calculatePanel(options.base, total);
  const sortedPieces = pieces
    .map((item) => item.soul)
    .sort((a, b) => soulPosition(a.equipId)! - soulPosition(b.equipId)!);
  const scored = objectiveMetricScore(panel, sortedPieces, options);
  return {
    pieces: sortedPieces,
    panel,
    value: scored.value,
    damageMultiplier: scored.damageMultiplier,
    activeSets: summarizeActiveSets(sortedPieces),
  };
}

/**
 * 完整硬条件的偏离量，仅用于寻找初始方案。
 * @param result 完整组合。
 * @param options 用户条件。
 * @returns 归一化偏离量，零表示未检测到偏离。
 */
export function constraintViolation(result: SearchResult, options: SearchOptions): number {
  let distance = 0;
  for (const set of options.sets) {
    const count = result.pieces.filter((piece) => String(piece.suitId) === set.id).length;
    distance += Math.max(0, set.count - count);
  }
  if (
    options.setGroups?.length &&
    !matchesSetRules(result.pieces, options.sets, options.setGroups)
  ) {
    distance += 2;
  }
  for (const rule of options.constraints) {
    const value = metricValue(result.panel, rule.metric);
    if (rule.min != null) {
      distance += Math.max(0, rule.min - value) / Math.max(1, Math.abs(rule.min));
    }
    if (rule.max != null) {
      distance += Math.max(0, value - rule.max) / Math.max(1, Math.abs(rule.max));
    }
  }
  return distance;
}

/**
 * 精确确认面板、具体套装与按方向套装组约束。
 * @param result 完整方案。
 * @param options 全部硬条件。
 * @returns 方案是否可以交付排名。
 */
export function validCombination(result: SearchResult, options: SearchOptions): boolean {
  return (
    Number.isFinite(result.value) &&
    matchesConstraints(result.panel, options.constraints) &&
    matchesSetRules(result.pieces, options.sets, options.setGroups)
  );
}
