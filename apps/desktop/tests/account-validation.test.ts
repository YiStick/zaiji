/** @file 校验原生账号记录的身份和绑定字段，兼容可选字段缺失的旧记录。 */
import { expect, it } from 'vitest';
import { validateMultiAccounts } from '../src/features/multi-launch/model/account-validation';

/** account 为最早版本也明确提供的完整必需字段。 */
const account = { id: 'a', label: '角色档案', role: null, running: false, window_id: null };

it('兼容旧记录及完整角色，保留实际原区服与已知状态', () => {
  /** current 为带完整绑定反馈的新版记录。 */
  const current = {
    ...account,
    id: 'b',
    role: { name: '角色', server_id: 1, short_id: 2, old_server_id: 3 },
    expected_role: null,
    binding_window_id: null,
    binding_error: null,
    binding_verified: true,
    binding_logged_in: true,
    binding_closed: false,
    binding_reminded: false,
  };
  expect(validateMultiAccounts([account, current])).toEqual([account, current]);
  expect(validateMultiAccounts([])).toEqual([]);
});

it.each([
  null,
  {},
  [null],
  [{ ...account, id: '' }],
  [{ ...account, label: 1 }],
  [{ ...account, running: 'false' }],
  [{ ...account, window_id: 1 }],
  [{ ...account, role: {} }],
  [{ ...account, role: { name: '角色', server_id: 0, short_id: 2 } }],
  [{ ...account, role: { name: '角色', server_id: 1, short_id: 2, old_server_id: '3' } }],
  [{ ...account, expected_role: false }],
  [{ ...account, binding_verified: 'true' }],
  [{ ...account, binding_window_id: false }],
  [{ ...account, binding_error: {} }],
  [account, account],
])('拒绝损坏的完整结果 %j，不静默过滤错误条目', (value) => {
  expect(() => validateMultiAccounts(value)).toThrow('账号档案');
});
