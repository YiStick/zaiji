/** @file 验证任务加载与提交的异步归属、错误恢复和跨日派生，不触碰真实游戏。 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { useTaskProgress } from '../../src/features/workbench/hooks/useTaskProgress';
import {
  currentTaskProgress,
  toggleTaskProgress,
} from '../../src/features/workbench/model/task-progress';
import type { TaskProgress } from '../../src/features/workbench/model/task-progress';

/** store 用可控任务验证晚到结果，不替代 Hook 的角色归属判断。 */
const store = vi.hoisted(() => ({
  loadTaskProgress: vi.fn<(key: string) => Promise<TaskProgress | null>>(),
  saveTaskProgress: vi.fn<(key: string, progress: TaskProgress) => Promise<void>>(),
}));
vi.mock('../../src/features/workbench/services/progress-store', () => store);

/** 建立可控异步结果。@returns Promise 与成功完成操作，供测试模拟晚到事件。 */
function deferred<T>() {
  /** resolve 由 Promise 构造时同步赋值，不参与生产业务。 */
  let resolve: (value: T) => void = () => {};
  const promise = new Promise<T>((complete) => {
    resolve = complete;
  });
  return { promise, resolve };
}

beforeEach(() => {
  store.loadTaskProgress.mockReset().mockResolvedValue(null);
  store.saveTaskProgress.mockReset().mockResolvedValue();
});

it('甲角色加载结果晚于乙时不能覆盖乙的记录', async () => {
  /** late 模拟甲角色较慢的旧请求。 */
  const late = deferred<TaskProgress | null>();
  store.loadTaskProgress.mockImplementation((key) =>
    key === '1:101' ? late.promise : Promise.resolve(null),
  );
  const view = renderHook(({ key }) => useTaskProgress(key, '2026-11-10'), {
    initialProps: { key: '1:101' },
  });
  view.rerender({ key: '1:202' });
  await waitFor(() => expect(view.result.current.ready).toBe(true));
  await act(async () =>
    late.resolve(
      toggleTaskProgress(currentTaskProgress(null, '2026-11-10'), '2026-11-10', 'foster'),
    ),
  );
  expect(view.result.current.checked).toEqual([]);
  expect(store.saveTaskProgress).not.toHaveBeenCalled();
});

it('保存失败保留原勾选并允许重试，提交成功后才更新完成状态', async () => {
  const view = renderHook(() => useTaskProgress('1:101', '2026-11-10'));
  await waitFor(() => expect(view.result.current.ready).toBe(true));
  store.saveTaskProgress.mockRejectedValueOnce(new Error('disk unavailable'));
  await act(() => view.result.current.toggle('foster'));
  expect(view.result.current.checked).toEqual([]);
  expect(view.result.current.error).toContain('保存失败');
  await act(() => view.result.current.toggle('foster'));
  expect(view.result.current.checked).toEqual(['foster']);
  expect(view.result.current.error).toBe('');
});

it('甲的保存晚到时不覆盖乙的新提交，两个提交仍绑定各自身份', async () => {
  /** lateSave 暂停第一项提交，第二项可以按新角色独立完成。 */
  const lateSave = deferred<void>();
  store.saveTaskProgress.mockImplementationOnce(() => lateSave.promise);
  const view = renderHook(({ key }) => useTaskProgress(key, '2026-11-10'), {
    initialProps: { key: '1:101' },
  });
  await waitFor(() => expect(view.result.current.ready).toBe(true));
  act(() => {
    void view.result.current.toggle('foster');
  });
  view.rerender({ key: '1:202' });
  await waitFor(() => expect(view.result.current.ready).toBe(true));
  await act(() => view.result.current.toggle('bounty'));
  await act(async () => lateSave.resolve());
  expect(view.result.current.checked).toEqual(['bounty']);
  expect(store.saveTaskProgress.mock.calls.map(([key]) => key)).toEqual(['1:101', '1:202']);
});

it('加载失败不自动保存空默认值，可重试加载；日期变化不重新覆盖本地状态', async () => {
  store.loadTaskProgress.mockRejectedValueOnce(new Error('bad stored record'));
  const view = renderHook(({ today }) => useTaskProgress('1:101', today), {
    initialProps: { today: '2026-11-10' },
  });
  await waitFor(() => expect(view.result.current.error).toContain('无法加载'));
  expect(view.result.current.canRecord).toBe(false);
  expect(store.saveTaskProgress).not.toHaveBeenCalled();
  act(() => view.result.current.reload());
  await waitFor(() => expect(view.result.current.ready).toBe(true));
  await act(() => view.result.current.toggle('foster'));
  await act(() => view.result.current.toggle('medal-shop'));
  view.rerender({ today: '2026-11-11' });
  expect(view.result.current.checked).toEqual(['medal-shop']);
  view.rerender({ today: '2026-11-16' });
  expect(view.result.current.checked).toEqual([]);
  expect(store.loadTaskProgress).toHaveBeenCalledTimes(2);
});

it('勾选时立即乐观更新且保持其他任务可勾选，连续快速点击串行落盘不丢项', async () => {
  const firstSave = deferred<void>();
  const secondSave = deferred<void>();
  store.saveTaskProgress
    .mockImplementationOnce(() => firstSave.promise)
    .mockImplementationOnce(() => secondSave.promise);
  const view = renderHook(() => useTaskProgress('1:101', '2026-11-10'));
  await waitFor(() => expect(view.result.current.ready).toBe(true));

  const firstToggleRef = view.result.current.toggle;
  let p1: Promise<void> = Promise.resolve();
  let p2: Promise<void> = Promise.resolve();
  act(() => {
    p1 = view.result.current.toggle('foster');
    p2 = view.result.current.toggle('bounty');
  });

  // 落盘期间立即反映两项勾选，且 canRecord 始终为 true（不触发整表禁用闪烁）
  expect(view.result.current.checked).toEqual(['foster', 'bounty']);
  expect(view.result.current.canRecord).toBe(true);
  expect(view.result.current.saving).toBe(false);
  expect(view.result.current.toggle).toBe(firstToggleRef);

  await act(async () => {
    firstSave.resolve();
    secondSave.resolve();
    await Promise.all([p1, p2]);
  });

  expect(store.saveTaskProgress).toHaveBeenCalledTimes(2);
  expect(store.saveTaskProgress.mock.calls[0]?.[1].daily.checked).toEqual(['foster']);
  expect(store.saveTaskProgress.mock.calls[1]?.[1].daily.checked).toEqual(['foster', 'bounty']);
  expect(view.result.current.checked).toEqual(['foster', 'bounty']);
});
