/** @file 补齐 archive-store 事务中止/阻断/脏上限与 useArchives、useAccountSnapshots 错误与边界分支。 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useAccountSnapshots } from '../../src/features/account-read/hooks/useAccountSnapshots';
import { useArchives } from '../../src/features/account-read/hooks/useArchives';
import {
  configureArchiveLimit,
  loadArchiveLimit,
  loadArchives,
  saveArchive,
} from '../../src/features/account-read/services/archive-store';

afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** 构造触发指定 IndexedDB 异常路径的轻量桩对象。 */
function stubBrokenIndexedDb(mode: 'open-error' | 'open-blocked' | 'tx-abort'): void {
  const open = vi.fn(() => {
    const req: Record<string, unknown> = { error: new Error('idb-open-fail'), result: null };
    queueMicrotask(() => {
      if (mode === 'open-error') (req.onerror as (() => void) | undefined)?.();
      else if (mode === 'open-blocked') (req.onblocked as (() => void) | undefined)?.();
      else {
        req.result = {
          close: vi.fn(),
          transaction: () => {
            const tx: Record<string, unknown> = {
              error: new Error('tx-aborted'),
              objectStore: () => ({
                getAll: () => ({}),
                get: () => ({}),
                put: () => ({}),
                delete: () => ({}),
              }),
            };
            queueMicrotask(() => (tx.onabort as (() => void) | undefined)?.());
            return tx;
          },
        };
        (req.onsuccess as (() => void) | undefined)?.();
      }
    });
    return req;
  });
  vi.stubGlobal('indexedDB', { open });
}

describe('archive-store 异常路径与 useArchives 失败处理', () => {
  it('覆盖 open 失败/阻塞、事务中止与脏上限触发 saveArchive/loadArchiveLimit 拒绝', async () => {
    stubBrokenIndexedDb('open-error');
    await expect(loadArchives()).rejects.toThrow('idb-open-fail');

    stubBrokenIndexedDb('open-blocked');
    await expect(loadArchives()).rejects.toThrow('档案数据库被其他窗口占用');

    stubBrokenIndexedDb('tx-abort');
    await expect(loadArchives()).rejects.toThrow('tx-aborted');
    await expect(loadArchiveLimit()).rejects.toThrow('tx-aborted');
    await expect(configureArchiveLimit(2)).rejects.toThrow('tx-aborted');

    /** 写入非法 limit 至真实 fake-indexeddb，验证 saveArchive 中止事务与 loadArchiveLimit 报错。 */
    const idb = new IDBFactory();
    vi.stubGlobal('indexedDB', idb);
    await loadArchives();
    await new Promise<void>((resolve, reject) => {
      const req = idb.open('yys-helper-archives', 2);
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction('settings', 'readwrite');
        tx.objectStore('settings').put('corrupt-limit', 'limit');
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onabort = () => reject(tx.error);
      };
    });
    await expect(loadArchiveLimit()).rejects.toThrow('快照上限设置无效');
    await expect(
      saveArchive({
        id: 'bad-save',
        accountKey: '1:100',
        savedAt: '2026-11-26T00:00:00Z',
        snapshot: { name: '晴明' },
      }),
    ).rejects.toThrow('档案保存事务未完成');
  });

  it('useArchives 在底层数据库不可用时报告加载/保存/删除/改限错误', async () => {
    stubBrokenIndexedDb('open-blocked');
    const { result } = renderHook(() => useArchives());
    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(result.current.error).toContain('读取本地档案失败');

    await act(async () => {
      await result.current.save({ name: '晴明', server_id: 1, short_id: 100 });
    });
    expect(result.current.error).toContain('保存本地档案失败');

    let removedOk = true;
    await act(async () => {
      removedOk = await result.current.remove(['id-1']);
    });
    expect(removedOk).toBe(false);
    expect(result.current.error).toContain('删除本地档案失败');

    let limitOk = true;
    await act(async () => {
      limitOk = await result.current.changeLimit(5);
    });
    expect(limitOk).toBe(false);
    expect(result.current.error).toContain('保存快照设置失败');
  });

  it('useAccountSnapshots 覆盖设置主玩号、空身份切换忽略及删除同身份其他 PID 复位焦点', async () => {
    const archive = {
      loaded: true,
      records: [],
      save: vi.fn(async () => undefined),
      remove: vi.fn(async () => true),
    };
    const { result } = renderHook(() => useAccountSnapshots(archive, false));

    act(() => {
      result.current.setPrimaryAccount('1:100');
      result.current.togglePrimaryAccount(null);
      result.current.storeSnapshot(10, { name: '晴明', server_id: 1, short_id: 100 }, false);
      result.current.storeSnapshot(20, { name: '神乐', server_id: 1, short_id: 200 }, false);
    });
    expect(result.current.primaryAccountKey).toBe('1:100');

    /** 选中 PID 10，删除不同角色 PID 20 保持焦点不变。 */
    act(() => result.current.selectLatest(10));
    await act(async () => {
      expect(await result.current.deleteAccount(20)).toBe(true);
    });
    expect(result.current.activePid).toBe(10);

    /** 同角色在两个 PID 存在时，删除非激活 PID 11 会把 activePid 10 一并清空。 */
    act(() => {
      result.current.storeSnapshot(11, { name: '晴明', server_id: 1, short_id: 100 }, false);
    });
    await act(async () => {
      expect(await result.current.deleteAccount(11)).toBe(true);
    });
    expect(result.current.primaryAccountKey).toBeNull();
  });
});
