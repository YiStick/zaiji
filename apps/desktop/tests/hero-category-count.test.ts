/** @file 验证图鉴种类和当前持有实例数分别统计。 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { countHeroCategory } from '../src/features/assets/fragment-categories.ts';

test('图鉴种类与重复实例分别统计，联动可与稀有度交叉', () => {
  /** rows 模拟三种图鉴式神及一个未知类型。 */
  const rows = [
    { rarity: 'SSR', isCatalogEntry: true, count: 3, isCollaboration: true },
    { rarity: 'SSR', isCatalogEntry: true, count: 0 },
    { rarity: 'SP', isCatalogEntry: true, count: 2 },
    { rarity: null, isCatalogEntry: false, count: 4 },
  ];
  assert.deepEqual(countHeroCategory(rows, '全部'), { catalog: 3, owned: 9 });
  assert.deepEqual(countHeroCategory(rows, 'SSR'), { catalog: 2, owned: 3 });
  assert.deepEqual(countHeroCategory(rows, '联动'), { catalog: 1, owned: 3 });
});

test('式神读取失败或实例数量缺失时不猜测持有总数', () => {
  /** rows 只表示当前持有，不能推断缺失的实例数量。 */
  const rows = [{ rarity: 'SP', isCatalogEntry: true, count: 2 }];
  assert.deepEqual(countHeroCategory(rows, 'SP'), { catalog: 1, owned: 2 });
  assert.deepEqual(countHeroCategory(rows, 'SP', false), { catalog: 1, owned: null });
  assert.equal(countHeroCategory([{ rarity: 'SP', isCatalogEntry: true }], 'SP').owned, null);
});
