/** @file 验证历史身份候选按区服和角色编号去重，不能通过同名角色推断身份。 */
import { expect, it } from 'vitest';
import { formatRoleServer } from '../src/shared/catalog/servers';
import {
  knownRoleIdentities,
  roleIdentityLabel,
  supplementOriginalServers,
} from '../src/shared/identity/role-identity';

it('当前读取优先，保留同名但不同区服的角色并排除缺失身份', () => {
  expect(
    knownRoleIdentities([
      { name: '当前昵称', server_id: 12, short_id: 345 },
      { name: '旧昵称', server_id: '12', short_id: '345' },
      { name: '当前昵称', server_id: 13, short_id: 345 },
      { name: '缺失区服', short_id: 1 },
      { name: '', server_id: 12, short_id: 4 },
      { name: '非整数角色', server_id: 12, short_id: '4.5' },
    ]),
  ).toEqual([
    { name: '当前昵称', server_id: 12, short_id: 345 },
    { name: '当前昵称', server_id: 13, short_id: 345 },
  ]);
});

it('原区服用于备注和双区服展示，当前区服继续作为身份的一部分', () => {
  const role = { name: '晴明测试', server_id: 10017, old_server_id: 10022, short_id: 123 };
  expect(knownRoleIdentities([role])).toEqual([role]);
  expect(roleIdentityLabel(role)).toBe('晴明测试-追月逐兔');
  expect(formatRoleServer(role.server_id, role.old_server_id)).toBe('追月逐兔（相伴长情）');
  expect(formatRoleServer(10017, 10017)).toBe('相伴长情');
  expect(formatRoleServer(10017)).toBe('相伴长情');
  expect(formatRoleServer(999999)).toBe('区服待识别');
  expect(formatRoleServer(null)).toBe('区服未读取');
});

it('旧档案只从相同当前区服和角色编号补充原区服，重名角色不能互相借用', () => {
  const roles = [
    { name: '角色', server_id: 10017, short_id: 1 },
    { name: '角色', server_id: 10017, short_id: 2 },
  ];
  const verified = [{ name: '已改名', server_id: 10017, short_id: 1, old_server_id: 10022 }];
  expect(supplementOriginalServers(roles, verified)).toEqual([
    { ...roles[0], old_server_id: 10022 },
    roles[1],
  ]);
  expect(roles[0]).not.toHaveProperty('old_server_id');
});

it('备注使用角色和区服中文名，未知区服不显示内部编号', () => {
  expect(roleIdentityLabel({ name: '奈丶洛', server_id: 10017, short_id: 345 })).toBe(
    '奈丶洛-相伴长情',
  );
  expect(roleIdentityLabel({ name: 'Seven', server_id: 10022, short_id: 123 })).toBe(
    'Seven-追月逐兔',
  );
  expect(roleIdentityLabel({ name: '角色', server_id: 999999, short_id: 123 })).toBe(
    '角色-区服待识别',
  );
});
