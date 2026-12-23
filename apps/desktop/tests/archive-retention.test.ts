/** @file 验证快照数量按角色分别限制并保留最近记录。 */
import { strict as assert } from 'node:assert';
import { test } from 'vitest';
import type { ArchiveRecord } from '../src/features/account-read/model/archive-model';
import {
  excessArchiveIds,
  validArchiveLimit,
} from '../src/features/account-read/model/archive-retention.ts';

test('上限按角色独立计算，不限时不删除记录', () => {
  /** records 模拟两个角色不同时间的快照。 */
  const records: ArchiveRecord[] = [
    { id: 'a1', accountKey: 'a', savedAt: '2026-01-01', snapshot: {} },
    { id: 'b1', accountKey: 'b', savedAt: '2026-01-02', snapshot: {} },
    { id: 'a2', accountKey: 'a', savedAt: '2026-01-03', snapshot: {} },
    { id: 'b2', accountKey: 'b', savedAt: '2026-01-04', snapshot: {} },
  ];
  assert.deepEqual(excessArchiveIds(records, null), []);
  assert.deepEqual(excessArchiveIds(records, 1).sort(), ['a1', 'b1']);
  assert.deepEqual(excessArchiveIds(records, 2), []);
  assert.equal(validArchiveLimit(0), false);
  assert.equal(validArchiveLimit(1.5), false);
  assert.equal(validArchiveLimit(null), true);
});
