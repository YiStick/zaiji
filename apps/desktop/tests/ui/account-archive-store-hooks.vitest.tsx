/** @file 验证本地档案 IndexedDB 淘汰/上限、useArchives 与 useSingleRoleRead 状态流转。 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useArchives } from '../../src/features/account-read/hooks/useArchives';
import {
  useSingleRoleRead,
  type SingleRoleReadAccount,
} from '../../src/features/account-read/hooks/useSingleRoleRead';
import {
  configureArchiveLimit,
  deleteArchives,
  loadArchiveLimit,
  loadArchives,
  saveArchive,
} from '../../src/features/account-read/services/archive-store';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('archive-store 与 useArchives 持久化边界', () => {
  it('覆盖上限设置、超额淘汰、空删除与 useArchives 身份缺失/改限/删档流程', async () => {
    vi.stubGlobal('indexedDB', new IDBFactory());

    /** 初始上限为空；非法上限抛出错误。 */
    expect(await loadArchiveLimit()).toBeNull();
    await expect(configureArchiveLimit(0)).rejects.toThrow('正整数');
    await deleteArchives([]);

    await saveArchive({
      id: 'a1',
      accountKey: '1:100',
      savedAt: '2026-11-20T00:00:00Z',
      snapshot: { name: '晴明', server_id: 1, short_id: 100 },
    });
    await saveArchive({
      id: 'a2',
      accountKey: '1:100',
      savedAt: '2026-11-21T00:00:00Z',
      snapshot: { name: '晴明', server_id: 1, short_id: 100 },
    });

    /** 设上限为 1 自动淘汰最早的 a1；再存 a3 自动淘汰 a2。 */
    const pruned = await configureArchiveLimit(1);
    expect(pruned).toEqual(['a1']);
    expect(await loadArchiveLimit()).toBe(1);

    const removedOnSave = await saveArchive({
      id: 'a3',
      accountKey: '1:100',
      savedAt: '2026-11-22T00:00:00Z',
      snapshot: { name: '晴明', server_id: 1, short_id: 100 },
    });
    expect(removedOnSave).toEqual(['a2']);
    expect((await loadArchives()).map((r) => r.id)).toEqual(['a3']);

    /** useArchives 挂载读取、缺身份报错、改限与删除。 */
    const { result } = renderHook(() => useArchives());
    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(result.current.limit).toBe(1);

    await act(async () => {
      await result.current.save({ name: '无区服' });
    });
    expect(result.current.error).toContain('未保存到历史');

    await act(async () => {
      await result.current.changeLimit(null);
    });
    expect(result.current.limit).toBeNull();

    await act(async () => {
      await result.current.save({ name: '晴明', server_id: 1, short_id: 100 });
    });
    expect(result.current.records.length).toBe(2);

    await act(async () => {
      const ok = await result.current.remove(['a3']);
      expect(ok).toBe(true);
    });
    expect(result.current.records.some((r) => r.id === 'a3')).toBe(false);
  });
});

describe('useSingleRoleRead 单角色原地读取流程', () => {
  it('覆盖检测错误、无运行窗口、多窗口人工点选、部分成功、失败与重试', async () => {
    /** 构造最小账号读取控制器桩，逐阶段验证状态机。 */
    const scan = vi.fn(async () => undefined);
    const read = vi.fn(async () => undefined);
    let account: SingleRoleReadAccount = {
      data: { name: '晴明', server_id: 1, short_id: 100 },
      activePid: null,
      snapshots: {},
      clients: [],
      status: {},
      progress: null,
      error: '扫描失败',
      task: null,
      busy: false,
      readMode: 'desktop',
      scan,
      read,
    };

    const { result, rerender } = renderHook(({ acc }) => useSingleRoleRead({ account: acc }), {
      initialProps: { acc: account },
    });
    await waitFor(() => expect(result.current.stage).toBe('scan-error'));

    /** 无运行窗口 -> empty 阶段。 */
    account = { ...account, error: '', clients: [] };
    rerender({ acc: account });
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.stage).toBe('empty'));

    /** 两个未知窗口 -> ambiguous -> 人工点选 PID 101 -> partial -> retry -> failed。 */
    account = {
      ...account,
      clients: [{ pid: 101 }, { pid: 102 }],
      status: { 101: { state: 'partial' } },
      snapshots: { 101: { name: '晴明' } },
    };
    rerender({ acc: account });
    act(() => result.current.rescan());
    await waitFor(() => expect(result.current.stage).toBe('ambiguous'));

    act(() => result.current.selectClient(101));
    await waitFor(() => expect(result.current.stage).toBe('partial'));
    expect(read).toHaveBeenCalledWith([101]);

    account = { ...account, status: { 101: { state: 'failed', error: '内存读取超时' } } };
    rerender({ acc: account });
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.stage).toBe('failed'));
    expect(result.current.errorMessage).toBe('内存读取超时');
  });
});
