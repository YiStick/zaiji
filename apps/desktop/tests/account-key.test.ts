/** @file 验证共享账号身份键工具的拼装、空值边界、缓存回退与 archive-model 兼容重导出。 */
import { describe, expect, it } from 'vitest';
import { accountKey } from '../src/features/account-read/model/archive-model';
import {
  buildAccountKey,
  resolveCacheAccountKey,
  resolveSnapshotAccountKey,
} from '../src/shared/identity/account-key';

describe('shared/identity/account-key', () => {
  it('buildAccountKey 与 resolveSnapshotAccountKey 统一输出 server_id:short_id 并拦截缺失值', () => {
    expect(buildAccountKey(10017, 12345)).toBe('10017:12345');
    expect(buildAccountKey(' 10017 ', ' 12345 ')).toBe('10017:12345');
    expect(buildAccountKey(10017, null)).toBeNull();
    expect(buildAccountKey(undefined, 12345)).toBeNull();
    expect(buildAccountKey('   ', 12345)).toBeNull();
    expect(buildAccountKey(10017, '')).toBeNull();

    expect(resolveSnapshotAccountKey({ server_id: 10017, short_id: 12345 })).toBe('10017:12345');
    expect(resolveSnapshotAccountKey(null)).toBeNull();
    expect(resolveSnapshotAccountKey(undefined)).toBeNull();
    expect(accountKey({ server_id: 10017, short_id: 12345 })).toBe('10017:12345');
    expect(accountKey({ server_id: 10017 })).toBeNull();
  });

  it('resolveCacheAccountKey 优先使用稳定身份键，缺失时按单侧编号、名称与匿名安全回退', () => {
    expect(resolveCacheAccountKey(null)).toBe('none');
    expect(resolveCacheAccountKey(undefined)).toBe('none');
    expect(resolveCacheAccountKey({ server_id: 10017, short_id: 1001, name: '大号' })).toBe(
      '10017:1001',
    );
    expect(resolveCacheAccountKey({ server_id: 10017, short_id: null })).toBe('10017:');
    expect(resolveCacheAccountKey({ server_id: null, short_id: 'role-9' })).toBe(':role-9');
    expect(resolveCacheAccountKey({ name: '  仅名称角色  ' })).toBe('name:仅名称角色');
    expect(resolveCacheAccountKey({})).toBe('anonymous');
    expect(
      resolveCacheAccountKey(
        { name: '自定义前缀' },
        { namePrefix: 'custom:', emptyKey: 'empty', anonymousKey: 'anon' },
      ),
    ).toBe('custom:自定义前缀');
    expect(resolveCacheAccountKey(null, { emptyKey: 'empty' })).toBe('empty');
    expect(resolveCacheAccountKey({}, { anonymousKey: 'anon' })).toBe('anon');
  });
});
