/** @file 验证检索索引复用及资料替换失效，保证优化不漏掉新说明或规范名称。 */
import { afterEach, expect, it, vi } from 'vitest';
import { lineupRecommendations } from '../src/features/lineup-recommendations/model/recommendation-catalog';
import { filterRecommendations } from '../src/features/lineup-recommendations/model/recommendation-filter';
import * as heroSearch from '../src/features/lineup-recommendations/model/recommendation-hero';

/** 只恢复本用例的调用计数替身。 */
afterEach(() => vi.restoreAllMocks());

it('无关键词不解析简称，同一只读资料在连续检索中只解析一次', () => {
  /** entry 使用独立对象，resolve 记录真实简称解析调用，不依赖全局缓存的测试顺序。 */
  const entry = { ...lineupRecommendations[0] };
  const resolve = vi.spyOn(heroSearch, 'recommendationHeroSearchText');
  expect(filterRecommendations([entry], { query: '', category: '', difficulty: 0 })).toEqual([
    entry,
  ]);
  expect(resolve).not.toHaveBeenCalled();
  expect(
    filterRecommendations([entry], { query: '瑶音紧那罗', category: '', difficulty: 0 }),
  ).toEqual([entry]);
  expect(
    filterRecommendations([entry], { query: '面板不够', category: '', difficulty: 0 }),
  ).toEqual([entry]);
  expect(resolve).toHaveBeenCalledTimes(1);
});

it('同编号资料替换后使用新说明，旧索引不能覆盖新内容', () => {
  /** previous、next 具有相同身份但不同的资料对象，模拟后续更新。 */
  const previous = { ...lineupRecommendations[0], notes: '旧版要求' };
  const next = { ...previous, notes: '新增操作要求' };
  expect(
    filterRecommendations([previous], { query: '旧版要求', category: '', difficulty: 0 }),
  ).toEqual([previous]);
  expect(
    filterRecommendations([next], { query: '新增操作要求', category: '', difficulty: 0 }),
  ).toEqual([next]);
  expect(filterRecommendations([next], { query: '旧版要求', category: '', difficulty: 0 })).toEqual(
    [],
  );
});
