/** @file 回归散件大库存预算耗尽却零结果、精度边界以及初始方案不放宽硬约束。 */
import { expect, it } from 'vitest';
import { searchSouls } from '../src/features/soul-calculator/model/search';
import { matchesConstraints } from '../src/features/soul-calculator/model/search-leaf';
import { scatterInventory, scatterOptions } from './soul-scatter-fixture';

it('高暴击候选和六号位暴击主属性在末尾时仍返回十五套满暴散件', () => {
  const souls = scatterInventory();
  const snapshot = JSON.stringify(souls);
  const progress: number[] = [];
  const outcome = searchSouls(souls, scatterOptions, (_, checked) => progress.push(checked));
  expect(outcome.results).toHaveLength(15);
  expect(outcome.results?.every((entry) => entry.panel.crit >= 1)).toBe(true);
  expect(
    new Set(outcome.results?.map((entry) => entry.pieces.map((piece) => piece.uid).join('/'))).size,
  ).toBe(15);
  const values = outcome.results!.map((entry) => entry.value);
  expect(values).toEqual([...values].sort((a, b) => b - a));
  expect(outcome.checked).toBeLessThanOrEqual(scatterOptions.limit);
  expect(progress.length).toBeGreaterThan(0);
  expect(JSON.stringify(souls)).toBe(snapshot);
});

it('初始方案也必须满足双向范围和指定套装，不能把接近满暴的方案冒充达标', () => {
  const options = {
    ...scatterOptions,
    sets: [{ id: '300030', count: 4 }],
    constraints: [{ metric: 'crit' as const, min: 1, max: 1.5 }],
  };
  const result = searchSouls(scatterInventory(24), options);
  expect(result.results!.length).toBeGreaterThan(0);
  for (const entry of result.results!) {
    expect(entry.panel.crit).toBeGreaterThanOrEqual(1);
    expect(entry.panel.crit).toBeLessThanOrEqual(1.5);
    expect(entry.pieces.filter((piece) => piece.suitId === 300030).length).toBeGreaterThanOrEqual(
      4,
    );
  }
});

it('只容忍机器加法误差，真正低于满暴仍被拒绝', () => {
  const panel = { ...scatterOptions.base, crit: 0.9999999999999999 };
  expect(matchesConstraints(panel, scatterOptions.constraints)).toBe(true);
  expect(matchesConstraints({ ...panel, crit: 0.99999 }, scatterOptions.constraints)).toBe(false);
  expect(matchesConstraints({ ...panel, crit: NaN }, scatterOptions.constraints)).toBe(false);
});
