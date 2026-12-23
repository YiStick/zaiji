/** @file 验证成长回顾使用真实快照并保留未读取状态。 */
import { strict as assert } from 'node:assert';
import { test } from 'vitest';
import { compareSnapshots } from '../src/features/account-read/model/archive-comparison.ts';

test('成长回顾区分零、读取失败和真实变化', () => {
  /** comparison 对比真实空列表、失败分类及累计签到。 */
  const comparison = compareSnapshots(
    { signTotal: 100, souls: [], realm_cards: [], heroes: [] },
    { signTotal: 105, souls: [{ strongLevel: 15 }], errors: { heroes: '读取失败' } },
  );
  assert.deepEqual(
    comparison.find((item) => item.name === '累计签到'),
    { category: '角色', name: '累计签到', before: 100, after: 105 },
  );
  assert.equal(comparison.find((item) => item.name === '+15 御魂')?.before, 0);
  assert.equal(comparison.find((item) => item.name === '+15 御魂')?.after, 1);
  assert.equal(comparison.find((item) => item.name === '式神数量')?.after, null);
  assert.equal(comparison.find((item) => item.name === '结界卡数量')?.after, null);
});
