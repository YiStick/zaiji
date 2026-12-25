/** @file 验证结果缓存的完整精度、格式校验及存储异常降级。 */
import { afterEach, expect, it, vi } from 'vitest';
import {
  decodeCachedCalculation,
  resultCacheKey,
} from '../src/features/soul-calculator/model/result-cache';
import {
  readCachedCalculation,
  writeCachedCalculation,
} from '../src/features/soul-calculator/services/result-cache-store';
import { cachedCalculation } from './soul-cache-fixture';

afterEach(() => {
  localStorage.removeItem(resultCacheKey);
  vi.restoreAllMocks();
});

it('原始精度保存并从列表恢复最高结果，损坏的缓存安全忽略', () => {
  expect(writeCachedCalculation(cachedCalculation)).toBe(true);
  const restored = readCachedCalculation();
  expect(restored?.outcome.result).toEqual(cachedCalculation.outcome.results?.[0]);
  expect(restored?.metric).toBe('damage');
  for (const value of [
    null,
    [],
    {},
    { ...cachedCalculation, version: 2 },
    { ...cachedCalculation, metric: 'not-a-metric' },
    { ...cachedCalculation, conditions: [123] },
    { ...cachedCalculation, outcome: { ...cachedCalculation.outcome, checked: Infinity } },
    { ...cachedCalculation, outcome: { ...cachedCalculation.outcome, results: [{}] } },
  ])
    expect(decodeCachedCalculation(value)).toBeNull();
  localStorage.setItem(resultCacheKey, '{broken');
  expect(readCachedCalculation()).toBeNull();
  localStorage.setItem(resultCacheKey, 'x'.repeat(2000001));
  expect(readCachedCalculation()).toBeNull();
});

it('存储关闭或已满时允许当前会话继续，读写不抛出错误', () => {
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('已满');
  });
  expect(writeCachedCalculation(cachedCalculation)).toBe(false);
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new Error('不可用');
  });
  expect(readCachedCalculation()).toBeNull();
});

it('非法单件、非有限面板及超出二十套的缓存被拒绝，合法二十套被接受', () => {
  const result = cachedCalculation.outcome.results![0];
  for (const changed of [
    { ...result, value: NaN },
    { ...result, panel: {} },
    { ...result, pieces: [] },
    {
      ...result,
      pieces: result.pieces.map((piece) => ({ ...piece, baseAttrs: { attackAdditionVal: 'bad' } })),
    },
  ])
    expect(
      decodeCachedCalculation({
        ...cachedCalculation,
        outcome: { ...cachedCalculation.outcome, results: [changed] },
      }),
    ).toBeNull();
  expect(
    decodeCachedCalculation({
      ...cachedCalculation,
      outcome: { ...cachedCalculation.outcome, results: Array(20).fill(result) },
    })?.outcome.results,
  ).toHaveLength(20);
  expect(
    decodeCachedCalculation({
      ...cachedCalculation,
      outcome: { ...cachedCalculation.outcome, results: Array(21).fill(result) },
    }),
  ).toBeNull();
});
