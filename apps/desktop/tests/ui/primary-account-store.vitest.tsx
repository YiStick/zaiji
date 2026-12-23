/** @file 验证主玩号持久化存储的读写、校验、清空、异常兜底与跨窗口订阅。 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isValidAccountKey } from '../../src/shared/identity/account-key';
import {
  primaryAccountStorageKey,
  readPrimaryAccountKey,
  resolvePrimaryAccountKey,
  subscribePrimaryAccountKey,
  writePrimaryAccountKey,
} from '../../src/shared/preferences/primary-account-store';

describe('主玩号持久化存储', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('缺省返回 null，写入合法身份键可持久读取，传入 null 时清空设置', () => {
    expect(readPrimaryAccountKey()).toBeNull();
    expect(writePrimaryAccountKey('10017:1001')).toBe(true);
    expect(localStorage.getItem(primaryAccountStorageKey)).toBe('10017:1001');
    expect(readPrimaryAccountKey()).toBe('10017:1001');
    expect(writePrimaryAccountKey(null)).toBe(true);
    expect(localStorage.getItem(primaryAccountStorageKey)).toBeNull();
    expect(readPrimaryAccountKey()).toBeNull();
  });

  it('严格拦截非 server_id:short_id 格式并安全兜底损坏或异常存储', () => {
    expect(isValidAccountKey('1:101')).toBe(true);
    expect(isValidAccountKey('1: 101')).toBe(false);
    expect(isValidAccountKey('pid-1234')).toBe(false);
    expect(isValidAccountKey(123)).toBe(false);
    expect(isValidAccountKey('a:'.padEnd(130, '1'))).toBe(false);
    expect(resolvePrimaryAccountKey(' 1:101 ')).toBe('1:101');
    expect(resolvePrimaryAccountKey('broken')).toBeNull();
    expect(writePrimaryAccountKey('invalid-key')).toBe(false);
    expect(localStorage.getItem(primaryAccountStorageKey)).toBeNull();

    localStorage.setItem(primaryAccountStorageKey, 'broken-no-colon');
    expect(readPrimaryAccountKey()).toBeNull();

    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('storage blocked');
    });
    expect(readPrimaryAccountKey()).toBeNull();

    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota exceeded');
    });
    expect(writePrimaryAccountKey('1:101')).toBe(false);
  });

  it('支持同窗写入订阅与跨窗口 storage 事件过滤同步', () => {
    /** onChange 仅在主玩号键变更或存储清空时收到通知。 */
    const onChange = vi.fn();
    const unsubscribe = subscribePrimaryAccountKey(onChange);
    writePrimaryAccountKey('1:101');
    expect(onChange).toHaveBeenCalledTimes(1);

    window.dispatchEvent(new StorageEvent('storage', { key: 'other-key' }));
    expect(onChange).toHaveBeenCalledTimes(1);

    window.dispatchEvent(new StorageEvent('storage', { key: primaryAccountStorageKey }));
    expect(onChange).toHaveBeenCalledTimes(2);

    window.dispatchEvent(new StorageEvent('storage', { key: null }));
    expect(onChange).toHaveBeenCalledTimes(3);

    unsubscribe();
    writePrimaryAccountKey(null);
    expect(onChange).toHaveBeenCalledTimes(3);
  });
});
