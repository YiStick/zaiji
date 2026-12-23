/** @file 验证快照恢复、主玩号启动优先、删除清空回退、历史查看及批量聚焦规则。 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useAccountSnapshots } from '../../src/features/account-read/hooks/useAccountSnapshots';
import type { ArchiveRecord } from '../../src/features/account-read/model/archive-model';
import {
  primaryAccountStorageKey,
  readPrimaryAccountKey,
  writePrimaryAccountKey,
} from '../../src/shared/preferences/primary-account-store';

afterEach(() => {
  localStorage.clear();
});

/** records 为两名角色的历史，角色甲同时具有一条旧快照。 */
const records: ArchiveRecord[] = [
  {
    id: 'a-old',
    accountKey: '1:1',
    savedAt: '2026-01-01',
    snapshot: { name: '甲旧', server_id: 1, short_id: 1, captured_at: '2026-01-01' },
  },
  {
    id: 'a-new',
    accountKey: '1:1',
    savedAt: '2026-01-02',
    snapshot: { name: '甲新', server_id: 1, short_id: 1, captured_at: '2026-01-02' },
  },
  {
    id: 'b',
    accountKey: '1:2',
    savedAt: '2026-01-03',
    snapshot: { name: '乙', server_id: 1, short_id: 2, captured_at: '2026-01-03' },
  },
];

it('读取期间延后默认选择，恢复完成后不覆盖用户选择或重复恢复角色', async () => {
  /** archive 提供可控的历史结果，save/remove 替代真实本机写入。 */
  const archive = {
    loaded: true,
    records,
    save: vi.fn(async () => {}),
    remove: vi.fn(async () => true),
  };
  const { result, rerender } = renderHook(({ busy }) => useAccountSnapshots(archive, busy), {
    initialProps: { busy: true },
  });
  expect(Object.values(result.current.snapshots).map((snapshot) => snapshot.name)).toEqual([
    '甲新',
    '乙',
  ]);
  expect(result.current.activePid).toBeNull();
  rerender({ busy: false });
  await waitFor(() => expect(result.current.data?.name).toBe('乙'));
  act(() => result.current.selectLatest(-1));
  expect(result.current.data?.name).toBe('甲新');
  archive.records = [];
  rerender({ busy: false });
  expect(result.current.data?.name).toBe('甲新');
  expect(Object.keys(result.current.snapshots)).toHaveLength(2);
});

it('历史查看不替换最新快照，删除失败保留数据，成功后不恢复已删除角色', async () => {
  /** remove 先失败后成功，以验证只有持久化成功才清除会话。 */
  const remove = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  const archive = { loaded: true, records, save: vi.fn(async () => {}), remove };
  const { result, rerender } = renderHook(() => useAccountSnapshots(archive, false));
  act(() => result.current.viewHistory(-1, records[0].snapshot));
  expect(result.current.data?.name).toBe('甲旧');
  expect(result.current.snapshots[-1].name).toBe('甲新');
  await act(async () => {
    expect(await result.current.deleteAccount(-1)).toBe(false);
  });
  expect(result.current.data?.name).toBe('甲旧');
  expect(result.current.historyView).not.toBeNull();
  await act(async () => {
    expect(await result.current.deleteAccount(-1)).toBe(true);
  });
  expect(remove).toHaveBeenLastCalledWith(['a-old', 'a-new']);
  await waitFor(() => expect(result.current.data?.name).toBe('乙'));
  expect(result.current.historyView).toBeNull();
  archive.records = [records[2]];
  rerender();
  expect(Object.values(result.current.snapshots).map((snapshot) => snapshot.name)).toEqual(['乙']);
});

it('成功读取替换同角色档案，并可在查看历史后返回最新数据', () => {
  /** archive 接收保存请求，实际持久化错误由 useArchives 独立处理。 */
  const archive = {
    loaded: true,
    records,
    save: vi.fn(async () => {}),
    remove: vi.fn(async () => true),
  };
  const { result } = renderHook(() => useAccountSnapshots(archive, false));
  /** snapshot 是角色甲的新读取，包含分类错误也保留其已读取数据。 */
  const snapshot = { name: '甲本次', server_id: 1, short_id: 1, errors: { souls: '未读完整' } };
  act(() => result.current.storeSnapshot(10, snapshot));
  expect(result.current.snapshots[-1]).toBeUndefined();
  expect(result.current.snapshots[10]).toBe(snapshot);
  expect(archive.save).toHaveBeenCalledWith(snapshot);
  act(() => result.current.viewHistory(10, records[0].snapshot));
  expect(result.current.data?.name).toBe('甲旧');
  act(() => result.current.selectLatest(10));
  expect(result.current.data).toBe(snapshot);
  expect(result.current.historyView).toBeNull();
});

it('启动恢复优先选中主玩号；彻底删除主玩号后自动清空配置并回退最近读取角色', async () => {
  localStorage.setItem(primaryAccountStorageKey, '1:1');
  const remove = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  const archive = { loaded: true, records, save: vi.fn(async () => {}), remove };
  const { result } = renderHook(() => useAccountSnapshots(archive, false));
  /** 角色乙读取时间更新，但角色甲是主玩号，启动恢复应优先选中甲。 */
  await waitFor(() => expect(result.current.data?.name).toBe('甲新'));
  expect(result.current.primaryAccountKey).toBe('1:1');

  /** 删除持久化失败时保留主玩号设置与当前数据。 */
  await act(async () => {
    expect(await result.current.deleteAccount(-1)).toBe(false);
  });
  expect(result.current.primaryAccountKey).toBe('1:1');

  /** 彻底删除成功后自动清空主玩号配置并回退到最近读取的角色乙。 */
  await act(async () => {
    expect(await result.current.deleteAccount(-1)).toBe(true);
  });
  await waitFor(() => expect(result.current.data?.name).toBe('乙'));
  expect(result.current.primaryAccountKey).toBeNull();
  expect(readPrimaryAccountKey()).toBeNull();
});

it('主玩号切换支持设为与取消，批量读取在手动切去小号后不抢回主玩号焦点', async () => {
  writePrimaryAccountKey('1:1');
  const archive = {
    loaded: true,
    records,
    save: vi.fn(async () => {}),
    remove: vi.fn(async () => true),
  };
  const { result } = renderHook(() => useAccountSnapshots(archive, false));
  await waitFor(() => expect(result.current.data?.name).toBe('甲新'));

  /** 用户手动切到小号乙后，批量同时读出甲与乙，焦点应保留在乙的新 PID 上。 */
  act(() => result.current.selectLatest(-2));
  expect(result.current.data?.name).toBe('乙');
  const mainNew = { name: '甲刷新', server_id: 1, short_id: 1, captured_at: '2026-01-04' };
  const altNew = { name: '乙刷新', server_id: 1, short_id: 2, captured_at: '2026-01-04' };
  act(() => {
    result.current.storeSnapshot(10, mainNew, false);
    result.current.storeSnapshot(20, altNew, false);
    result.current.applyBatchFocus(
      [
        { pid: 10, snapshot: mainNew },
        { pid: 20, snapshot: altNew },
      ],
      10,
    );
  });
  expect(result.current.data?.name).toBe('乙刷新');

  /** 点击切换主玩号支持全局唯一切换与取消。 */
  act(() => result.current.togglePrimaryAccount('1:2'));
  expect(result.current.primaryAccountKey).toBe('1:2');
  act(() => result.current.togglePrimaryAccount('1:2'));
  expect(result.current.primaryAccountKey).toBeNull();
});
