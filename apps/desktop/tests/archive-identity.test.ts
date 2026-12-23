/** @file 验证本地历史不会将缺失身份的角色混合归档。 */
import { strict as assert } from 'node:assert';
import { test } from 'vitest';
import { accountKey } from '../src/features/account-read/model/archive-model';

test('历史按区服和角色编号区分，缺失身份不归档', () => {
  assert.equal(accountKey({ server_id: 10017, short_id: 123 }), '10017:123');
  assert.notEqual(
    accountKey({ server_id: 10017, short_id: 123 }),
    accountKey({ server_id: 10018, short_id: 123 }),
  );
  assert.equal(accountKey({ server_id: 10017 }), null);
  assert.equal(accountKey({ server_id: '', short_id: 123 }), null);
});
