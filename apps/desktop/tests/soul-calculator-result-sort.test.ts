/** @file 覆盖御魂计算结果 20 套上限与游戏内 9 项指标排序纯函数全分支。 */
import { describe, expect, it } from 'vitest';
import { blankPanel } from '../src/features/soul-calculator/model/config';
import {
  formatResultSortValue,
  resolveResultSortLabel,
  RESULT_SORT_OPTIONS,
  sortSearchResults,
  type ResultSortKey,
} from '../src/features/soul-calculator/model/result-sort';
import {
  maximumSearchResults,
  searchResultLimit,
} from '../src/features/soul-calculator/model/search-ranking';
import type { SearchResult } from '../src/features/soul-calculator/model/search-types';

const SAMPLE_RESULTS: readonly SearchResult[] = [
  {
    value: 30000,
    panel: {
      ...blankPanel,
      attack: 9800,
      speed: 120,
      crit: 1.01,
      critDamage: 2.95,
      hp: 13000,
      effectHit: 0.1,
      effectResist: 0.05,
      defense: 580,
    },
    pieces: [],
  },
  {
    value: 29500,
    panel: {
      ...blankPanel,
      attack: 10500,
      speed: 132.5,
      crit: 1.04,
      critDamage: 2.75,
      hp: 15500,
      effectHit: 0.45,
      effectResist: 0.62,
      defense: 720,
    },
    pieces: [],
  },
  {
    value: 29000,
    panel: {
      ...blankPanel,
      attack: 10500,
      speed: 118,
      crit: 1.0,
      critDamage: 2.85,
      hp: 14000,
      effectHit: 0.2,
      effectResist: 0.3,
      defense: 640,
    },
    pieces: [],
  },
];

describe('soul-calculator 20 套上限与 9 项结果排序模型', () => {
  it('最大候选上限为 20 套并正确夹逼 searchResultLimit 边界', () => {
    expect(maximumSearchResults).toBe(20);
    expect(searchResultLimit(undefined)).toBe(1);
    expect(searchResultLimit(0)).toBe(1);
    expect(searchResultLimit(20)).toBe(20);
    expect(searchResultLimit(99)).toBe(20);
  });

  it('提供与游戏截图完全一致的 9 项排序标签、降序重排与同值按评分打破平局', () => {
    expect(RESULT_SORT_OPTIONS.map((item) => item.label)).toEqual([
      '评分最高',
      '攻击最高',
      '速度最高',
      '暴击最高',
      '暴击伤害最高',
      '生命最高',
      '效果命中最高',
      '效果抵抗最高',
      '防御最高',
    ]);
    expect(resolveResultSortLabel('speed')).toBe('速度最高');
    expect(resolveResultSortLabel('unknown' as ResultSortKey)).toBe('评分最高');

    /** 默认按评分最高降序，且不修改原数组。 */
    const byScore = sortSearchResults(SAMPLE_RESULTS, 'score');
    expect(byScore.map((item) => item.value)).toEqual([30000, 29500, 29000]);
    expect(byScore).not.toBe(SAMPLE_RESULTS);

    /** 按攻击重排时两套同为 10500，按目标评分 29500 > 29000 排在前。 */
    const byAttack = sortSearchResults(SAMPLE_RESULTS, 'attack');
    expect(byAttack.map((item) => item.value)).toEqual([29500, 29000, 30000]);

    /** 其余 7 项面板属性均按降序置顶对应极值方案。 */
    for (const key of ['speed', 'crit', 'hp', 'effectHit', 'effectResist', 'defense'] as const) {
      expect(sortSearchResults(SAMPLE_RESULTS, key)[0]?.value).toBe(29500);
    }
    expect(sortSearchResults(SAMPLE_RESULTS, 'critDamage')[0]?.value).toBe(30000);
  });

  it('按排序口径格式化候选签数值（百分比自动乘 100 并附带 %）', () => {
    const fmt = (v: number) => String(Math.round(v * 100) / 100);
    expect(formatResultSortValue(SAMPLE_RESULTS[0], 'score', false, fmt)).toBe('30000');
    expect(formatResultSortValue({ ...SAMPLE_RESULTS[0], value: 1.25 }, 'score', true, fmt)).toBe(
      '125%',
    );
    expect(formatResultSortValue(SAMPLE_RESULTS[1], 'speed', false, fmt)).toBe('132.5');
    expect(formatResultSortValue(SAMPLE_RESULTS[1], 'crit', false, fmt)).toBe('104%');
    expect(formatResultSortValue(SAMPLE_RESULTS[0], 'critDamage', false, fmt)).toBe('295%');
    expect(formatResultSortValue(SAMPLE_RESULTS[1], 'effectHit', false, fmt)).toBe('45%');
    expect(formatResultSortValue(SAMPLE_RESULTS[1], 'effectResist', false, fmt)).toBe('62%');
    expect(formatResultSortValue(SAMPLE_RESULTS[1], 'defense', false, fmt)).toBe('720');
  });
});
