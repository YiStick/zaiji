/**
 * @file 验证碎片与数据分类的数量汇总。
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { getDatasetTotal } from '../src/features/account-read/model/dataset-total.ts';
import { countFragmentPieces } from '../src/features/assets/fragment-categories.ts';

/**
 * 分类统计按片数而非式神种类数计算，联动与稀有度允许交叉。
 */
test('碎片总片数按分类汇总', () => {
  /**
   * rows 是三个不同类型的碎片样本。
   */
  const rows = [
    { rarity: 'SSR', amount: 20, isCollaboration: true },
    { rarity: 'SSR', amount: 3, isCollaboration: false },
    { rarity: 'SP', amount: 5, isCollaboration: false },
  ];
  assert.equal(countFragmentPieces(rows, '全部'), 28);
  assert.equal(countFragmentPieces(rows, 'SSR'), 23);
  assert.equal(countFragmentPieces(rows, '联动'), 20);
  assert.equal(countFragmentPieces(rows, 'UR'), 0);
});

/**
 * 各标签按对应数量字段求和；未读取与已读取空数组应区分。
 */
test('顶部标签统计各类数量', () => {
  assert.equal(getDatasetTotal('heroes', [{ count: 3 }, { count: 0 }, { count: 2 }]), 5);
  assert.equal(getDatasetTotal('fragments', [{ amount: 20 }, { amount: 3 }]), 23);
  assert.equal(getDatasetTotal('realm_cards', [{ total: 8 }, { total: 2 }]), 10);
  assert.equal(getDatasetTotal('items', [{ amount: 7 }, { amount: 3 }]), 10);
  assert.equal(getDatasetTotal('souls', [{}, {}]), 2);
  assert.equal(getDatasetTotal('items', null), null);
  assert.equal(getDatasetTotal('items', []), 0);
});
