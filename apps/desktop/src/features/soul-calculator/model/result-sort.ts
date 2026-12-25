/** @file 御魂计算结果 9 项游戏内排序口径（默认评分最高）与候选值提取纯函数。 */
import type { PanelStats } from './panel';
import type { SearchResult } from './search-types';

/** 支持的结果排序键：默认按计算目标评分，或按八项最终面板属性降序重排。 */
export type ResultSortKey = 'score' | keyof PanelStats;

/** 单个排序选项的展示元信息。 */
export interface ResultSortOption {
  /** 排序键。 */
  readonly key: ResultSortKey;
  /** 游戏内一致的中文选项名称。 */
  readonly label: string;
  /** 数值展示是否需先乘 100 并附带百分号（score 随当前计算目标动态决定）。 */
  readonly percent: boolean;
}

/** 对齐阴阳师游戏内计算结果下拉的 9 项排序选项（默认评分最高）。 */
export const RESULT_SORT_OPTIONS: readonly ResultSortOption[] = [
  { key: 'score', label: '评分最高', percent: false },
  { key: 'attack', label: '攻击最高', percent: false },
  { key: 'speed', label: '速度最高', percent: false },
  { key: 'crit', label: '暴击最高', percent: true },
  { key: 'critDamage', label: '暴击伤害最高', percent: true },
  { key: 'hp', label: '生命最高', percent: false },
  { key: 'effectHit', label: '效果命中最高', percent: true },
  { key: 'effectResist', label: '效果抵抗最高', percent: true },
  { key: 'defense', label: '防御最高', percent: false },
];

/**
 * 读取指定排序键对应的中文说明文案。
 * @param sortKey 当前排序键。
 * @returns 排序选项中文标签。
 */
export function resolveResultSortLabel(sortKey: ResultSortKey): string {
  return RESULT_SORT_OPTIONS.find((item) => item.key === sortKey)?.label ?? '评分最高';
}

/**
 * 按选定指标对当前候选方案列表即时降序重排（同值按目标评分降序打破平局，不修改原数组）。
 * @param results 当前算出的候选方案列表。
 * @param sortKey 排序键。
 * @returns 重排后的新数组。
 */
export function sortSearchResults(
  results: readonly SearchResult[],
  sortKey: ResultSortKey,
): SearchResult[] {
  const list = [...results];
  if (sortKey === 'score') {
    return list.sort((a, b) => b.value - a.value);
  }
  return list.sort((a, b) => b.panel[sortKey] - a.panel[sortKey] || b.value - a.value);
}

/**
 * 格式化候选方案签展示的排序指标数值（切换排序后即时显示对应属性值）。
 * @param result 候选方案。
 * @param sortKey 当前排序键。
 * @param metricPercent 当前计算目标是否为百分比指标（仅 score 口径生效）。
 * @param formatNumber 全局小数位格式化函数。
 * @returns 可直接渲染的数值文本。
 */
export function formatResultSortValue(
  result: SearchResult,
  sortKey: ResultSortKey,
  metricPercent: boolean,
  formatNumber: (value: number) => string,
): string {
  if (sortKey === 'score') {
    const factor = metricPercent ? 100 : 1;
    return `${formatNumber(result.value * factor)}${metricPercent ? '%' : ''}`;
  }
  const option = RESULT_SORT_OPTIONS.find((item) => item.key === sortKey);
  const percent = Boolean(option?.percent);
  const raw = result.panel[sortKey] * (percent ? 100 : 1);
  return `${formatNumber(raw)}${percent ? '%' : ''}`;
}

/**
 * 生成结果底部的搜索完整性说明文案。
 * @param hasResults 是否存在至少一套满足条件的方案。
 * @param truncated 是否触达分支上限提前截断。
 * @param incomplete 缺失属性未能参与计算的御魂件数。
 * @returns 面向玩家的中文提示语。
 */
export function buildResultCompletionNote(
  hasResults: boolean,
  truncated: boolean,
  incomplete: number,
): string {
  if (truncated) {
    return hasResults
      ? '达到 100 万分支上限，仍有组合未检查；以下为已找到的最高分排名。'
      : '达到搜索上限且暂未找到达标方案，可放宽条件后重试。';
  }
  if (incomplete > 0) return `有 ${incomplete} 件御魂属性缺失未参与计算，建议重新读取账号。`;
  return '搜索已完成（无损剪枝已跳过不可能达标或入榜的分支）。';
}
