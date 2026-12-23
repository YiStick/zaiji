/** @file 验证御魂副属性强化次数来自逐次记录，缺失或不完整时不猜测。 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { getSoulEnhancementCounts } from '../src/features/souls/soul-enhancements.ts';

test('逐次记录中的首次出现是初始属性，其余次数是强化', () => {
  /** attrs 和 rolls 来自与平安志本地记录交叉比对的六星御魂样本。 */
  const attrs = {
    maxHpAdditionVal: 220.05,
    attackAdditionVal: 26.54,
    defenseAdditionRate: 0.1088,
    attackAdditionRate: 0.0541,
  };
  const rolls = [
    ['defenseAdditionRate', 0.95],
    ['maxHpAdditionVal', 0.97],
    ['attackAdditionVal', 0.98],
    ['attackAdditionRate', 0.99],
    ['defenseAdditionRate', 0.89],
    ['maxHpAdditionVal', 0.96],
    ['defenseAdditionRate', 0.83],
    ['attackAdditionRate', 0.81],
    ['defenseAdditionRate', 0.95],
  ];
  assert.deepEqual(getSoulEnhancementCounts(attrs, rolls), {
    maxHpAdditionVal: 1,
    attackAdditionVal: 0,
    defenseAdditionRate: 3,
    attackAdditionRate: 1,
  });
});

test('初始副属性显示零次强化，旧快照或残缺记录显示未知', () => {
  /** attrs 是一件只有两项副属性的样本。 */
  const attrs = { speedAdditionVal: 2.4, critRateAdditionVal: 0.03 };
  assert.deepEqual(
    getSoulEnhancementCounts(attrs, [
      ['speedAdditionVal', 0.8],
      ['critRateAdditionVal', 1],
    ]),
    { speedAdditionVal: 0, critRateAdditionVal: 0 },
  );
  assert.equal(getSoulEnhancementCounts(attrs, undefined), null);
  assert.equal(getSoulEnhancementCounts(attrs, [['speedAdditionVal', 0.8]]), null);
  assert.equal(
    getSoulEnhancementCounts(attrs, [
      ['speedAdditionVal', 0.8],
      ['other', 1],
    ]),
    null,
  );
  assert.equal(
    getSoulEnhancementCounts(attrs, [
      ['speedAdditionVal', '无效'],
      ['critRateAdditionVal', 1],
    ]),
    null,
  );
});
