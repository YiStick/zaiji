/** @file 覆盖账号读取相关 Hooks（useAccountLists、useBatchAccounts、useSingleRoleRead、useArchives）分支。 */
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useAccountLists } from '../../src/features/account-read/hooks/useAccountLists';
import { useArchives } from '../../src/features/account-read/hooks/useArchives';
import { useBatchAccounts } from '../../src/features/account-read/hooks/useBatchAccounts';
import { useSingleRoleRead } from '../../src/features/account-read/hooks/useSingleRoleRead';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('账号读取 Hooks 边界分支', () => {
  it('useAccountLists 覆盖御魂未知等级/未知套装、资源 held/zero/unknown 筛选分支', () => {
    const data = {
      name: '晴明',
      souls: [
        { uid: 's1', suitId: null, strongLevel: null, pos: 1 },
        { uid: 's2', suitId: 300010, strongLevel: 15, pos: 2 },
      ],
      items: [
        { id: 1, name: '金蛇皮', amount: 10 },
        { id: 2, name: '紫蛇皮', amount: 0 },
        { id: 3, name: '', amount: 5 },
      ],
    };
    const { result, rerender } = renderHook(
      ({ tab, soulLevel, soulSuit, resourceFilter }) =>
        useAccountLists({
          data,
          tab,
          query: '',
          page: 0,
          position: 'all',
          soulAttribute: 'all',
          soulLevel,
          soulSuit,
          resourceFilter,
          fragmentCategory: 'all',
          hunlingFilters: { name: 'all', grade: 'all', mark: 'all', skill: 'all' },
          cardPageSize: 12,
        } as never),
      {
        initialProps: {
          tab: 'souls' as const,
          soulLevel: 'unknown',
          soulSuit: 'unknown',
          resourceFilter: 'held',
        },
      },
    );
    expect(result.current.filtered).toHaveLength(1);

    rerender({ tab: 'souls', soulLevel: '15', soulSuit: '300010', resourceFilter: 'held' });
    expect(result.current.filtered).toHaveLength(1);

    rerender({ tab: 'items' as never, soulLevel: 'all', soulSuit: 'all', resourceFilter: 'held' });
    expect(result.current.filtered.length).toBeGreaterThanOrEqual(1);

    rerender({ tab: 'items' as never, soulLevel: 'all', soulSuit: 'all', resourceFilter: 'zero' });
    expect(result.current.filtered).toHaveLength(1);

    rerender({
      tab: 'items' as never,
      soulLevel: 'all',
      soulSuit: 'all',
      resourceFilter: 'unknown',
    });
    expect(result.current.filtered).toHaveLength(1);

    rerender({
      tab: 'fragments' as never,
      soulLevel: 'all',
      soulSuit: 'all',
      resourceFilter: 'all',
    });
    expect(result.current.pageSize).toBe(20);
  });

  it('useBatchAccounts 覆盖 toggleClient、selectAll 全选/清空与批量未完成回退 failed 分支', async () => {
    const reader = {
      mode: 'desktop' as const,
      detect: vi.fn(async () => [
        { pid: 101, title: '阴阳师-A' },
        { pid: 102, title: '阴阳师-B' },
      ]),
      read: vi.fn(
        async (
          _pids: number[],
          onUpdate?: (u: {
            total: number;
            completed: number;
            failed: number;
            currentPid?: number;
          }) => void,
        ) => {
          onUpdate?.({ total: 2, completed: 0, failed: 0, currentPid: 102 });
          throw new Error('batch-interrupted');
        },
      ),
    };
    const { result } = renderHook(() => useBatchAccounts(reader as never));
    await act(async () => {
      await result.current.scan();
    });
    act(() => {
      result.current.toggleClient(101);
      result.current.toggleClient(101);
      result.current.selectAll(false);
      result.current.selectAll(true);
    });
    expect(result.current.selected).toEqual([101, 102]);
    await act(async () => {
      await result.current.read([101, 102]);
    });
    expect(result.current.status[102]?.state).toBe('failed');
  });

  it('useSingleRoleRead 覆盖 busy 时忽略刷新/读取及已有快照兜底分支', () => {
    const scan = vi.fn(async () => {});
    const read = vi.fn(async () => {});
    const { result } = renderHook(() =>
      useSingleRoleRead({
        account: {
          clients: null,
          busy: true,
          status: {},
          snapshots: {},
          data: { name: '晴明' },
          activePid: null,
          progress: null,
          error: '',
          task: null,
          readMode: 'desktop',
          scan,
          read,
        } as never,
      }),
    );
    act(() => {
      result.current.selectClient(100);
      result.current.retry();
    });
    expect(read).not.toHaveBeenCalled();
    expect(result.current.targetClient).toBeNull();
  });

  it('useArchives 覆盖 IndexedDB 打开失败时的错误状态回写分支', async () => {
    vi.stubGlobal('indexedDB', {
      open: () => {
        const req: { onerror?: () => void; error?: Error } = { error: new Error('db-broken') };
        queueMicrotask(() => req.onerror?.());
        return req;
      },
    });
    const { result } = renderHook(() => useArchives());
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(result.current.error).toContain('读取本地档案失败');
  });
});
