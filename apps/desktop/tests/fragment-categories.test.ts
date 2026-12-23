/**
 * @file 验证碎片分类筛选，以及联动分类与稀有度可以交叉。
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { buildFragments } from '../src/features/assets/asset-mapping.ts';
import {
  fragmentCategories,
  matchesFragmentCategory,
} from '../src/features/assets/fragment-categories.ts';

/**
 * 联动角色同时属于自身稀有度与联动分类。
 */
test('联动与稀有度筛选可交叉', () => {
  /**
   * rows 由资源、式神和联动映射共同生成，数量来自账号。
   */
  const rows = buildFragments(
    [{ id: 432941, amount: 2 }],
    [{ heroId: 294, shardId: 432941, bookId: 422941, required: 50 }],
    { 294: { name: '奴良陆生', rarity: 'SSR' } },
    { 294: '奴良陆生' },
  );
  assert.ok(rows);
  assert.equal(matchesFragmentCategory(rows[0], '全部'), true);
  assert.equal(matchesFragmentCategory(rows[0], 'SSR'), true);
  assert.equal(matchesFragmentCategory(rows[0], '联动'), true);
  assert.equal(matchesFragmentCategory(rows[0], 'SP'), false);
  assert.deepEqual(fragmentCategories, [
    '全部',
    'UR',
    'SP',
    'SSR',
    'SR',
    'R',
    'N',
    '呱',
    '素材',
    '联动',
  ]);
});

/**
 * 未包含在联动映射中的式神不应被猜测为联动。
 */
test('未标记的式神不显示为联动', () => {
  assert.equal(matchesFragmentCategory({ rarity: 'N', isCollaboration: false }, '全部'), true);
  assert.equal(matchesFragmentCategory({ rarity: 'N', isCollaboration: false }, '联动'), false);
});

test('N 和呱分别筛选', () => {
  assert.equal(matchesFragmentCategory({ rarity: '呱' }, '呱'), true);
  assert.equal(matchesFragmentCategory({ rarity: '呱' }, 'N'), false);
  assert.equal(matchesFragmentCategory({ rarity: 'N' }, '呱'), false);
});
