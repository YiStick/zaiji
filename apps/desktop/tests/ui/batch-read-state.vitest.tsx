/** @file 验证批量读取隔离旧请求、保留失败账号旧快照，并在中断后释放任务状态。 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, expect, it, vi } from 'vitest';
import { useBatchAccounts } from '../../src/features/account-read/hooks/useBatchAccounts';
import type { BatchEvent } from '../../src/features/account-read/model/read-batch';
import { loadArchives } from '../../src/features/account-read/services/archive-store';
import type { AccountSnapshot } from '../../src/shared/types/account-types';
import { applicationAccountReader } from '../preview-harness/application-account-reader';

/** bridge 替代 Tauri 原生接口，避免访问真实游戏或本机账号资料。 */
const bridge = vi.hoisted(() => ({ invoke: vi.fn(), listen: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: bridge.invoke }));
vi.mock('@tauri-apps/api/event', () => ({ listen: bridge.listen }));

/** 模拟原生回调仅保留读取桥接实际使用的事件负载。 */
interface ReadEvent {
  /** 进程读取结果和本轮请求编号。 */
  payload: BatchEvent<AccountSnapshot> & { /** 原生任务的唯一编号。 */ requestId: string };
}

beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  bridge.invoke.mockReset();
  bridge.listen.mockReset();
});

it('忽略旧请求进度，部分失败仍保留另一角色旧快照，并清理每轮监听', async () => {
  /** emit 接收当前监听回调；unlisten 记录原生监听的清理。 */
  let emit: (event: ReadEvent) => void = () => {};
  const unlisten = vi.fn();
  bridge.listen.mockImplementation(async (name: string, handler: (event: ReadEvent) => void) => {
    if (name !== 'batch-read-progress') throw new Error('非读取进度事件');
    emit = handler;
    return unlisten;
  });
  /** initial 是两名不同角色的完整读取，后续模拟乙读取失败。 */
  const initial = [
    { pid: 11, state: 'success', data: { server_id: 1, short_id: 1, name: '甲' } },
    { pid: 22, state: 'success', data: { server_id: 1, short_id: 2, name: '乙旧' } },
  ];
  bridge.invoke.mockResolvedValueOnce(initial);
  const { result } = renderHook(() => useBatchAccounts());
  await waitFor(() => expect(result.current.archive.loaded).toBe(true));
  await act(async () => {
    await result.current.read([11, 22]);
  });
  await waitFor(() => expect(result.current.archive.pending).toBe(0));
  bridge.invoke.mockImplementationOnce(async (command: string, args: { requestId: string }) => {
    if (command !== 'read_batch_players') throw new Error('未预期的原生调用');
    emit({
      payload: { pid: 11, state: 'success', requestId: 'stale', data: { name: '错误旧结果' } },
    });
    emit({ payload: { pid: 11, state: 'reading', requestId: args.requestId } });
    return [
      {
        pid: 11,
        state: 'success',
        data: { server_id: 1, short_id: 1, name: '甲新', errors: { items: '部分资源失败' } },
      },
      { pid: 22, state: 'failed', error: '读取失败' },
    ];
  });
  act(() => result.current.selectLatest(22));
  await act(async () => {
    await result.current.read([11, 22]);
  });
  await waitFor(() => expect(result.current.archive.pending).toBe(0));
  expect(result.current.snapshots[11].name).toBe('甲新');
  expect(result.current.snapshots[22].name).toBe('乙旧');
  expect(result.current.status[11].state).toBe('partial');
  expect(result.current.status[22].state).toBe('failed');
  expect(result.current.progress?.failed).toBe(1);
  expect(result.current.data?.name).toBe('甲新');
  expect(unlisten).toHaveBeenCalledTimes(2);
});

it('中断后清理读取中状态，随后可以重新检测并读取', async () => {
  /** emit 用于在原生任务报错前发出正在读取事件。 */
  let emit: (event: ReadEvent) => void = () => {};
  const unlisten = vi.fn();
  bridge.listen.mockImplementation(async (_name: string, handler: (event: ReadEvent) => void) => {
    emit = handler;
    return unlisten;
  });
  bridge.invoke.mockImplementationOnce(async (_command: string, args: { requestId: string }) => {
    emit({ payload: { pid: 11, state: 'reading', requestId: args.requestId } });
    throw new Error('原生任务中断');
  });
  const { result } = renderHook(() => useBatchAccounts());
  await waitFor(() => expect(result.current.archive.loaded).toBe(true));
  await act(async () => {
    await result.current.read([11]);
  });
  expect(result.current.busy).toBe(false);
  expect(result.current.progress?.currentPid).toBeNull();
  expect(result.current.status[11]).toEqual({ state: 'failed', error: '批量任务未完成' });
  expect(result.current.error).toContain('原生任务中断');
  expect(unlisten).toHaveBeenCalledOnce();
  bridge.invoke.mockResolvedValueOnce([{ pid: 11 }]);
  await act(async () => {
    await result.current.scan();
  });
  expect(result.current.clients).toEqual([{ pid: 11 }]);
  expect(result.current.error).toBe('');
  bridge.invoke.mockResolvedValueOnce([
    { pid: 11, state: 'success', data: { server_id: 1, short_id: 1, name: '重试成功' } },
  ]);
  await act(async () => {
    await result.current.read([11]);
  });
  await waitFor(() => expect(result.current.archive.pending).toBe(0));
  expect(result.current.data?.name).toBe('重试成功');
  expect(result.current.status[11].state).toBe('success');
});

it('等待原生读取期间拒绝重复读取和检测，结束后释放忙碌状态', async () => {
  /** complete 提交模拟结果；native 保持原生读取等待，与项目的 ES2022 类型目标一致。 */
  let complete: (events: BatchEvent<AccountSnapshot>[]) => void = () => {};
  const native = new Promise<BatchEvent<AccountSnapshot>[]>((resolve) => {
    complete = resolve;
  });
  /** unlisten 模拟原生监听释放，不连接真实游戏。 */
  const unlisten = vi.fn();
  bridge.listen.mockResolvedValue(unlisten);
  bridge.invoke.mockReturnValueOnce(native);
  const { result } = renderHook(() => useBatchAccounts());
  await waitFor(() => expect(result.current.archive.loaded).toBe(true));
  /** task 保存尚未结束的读取，使重复调用发生在真实的等待阶段。 */
  let task = Promise.resolve();
  act(() => {
    task = result.current.read([11]);
  });
  await waitFor(() => expect(bridge.invoke).toHaveBeenCalledOnce());
  act(() => {
    void result.current.read([22]);
    void result.current.scan();
  });
  expect(bridge.invoke).toHaveBeenCalledOnce();
  expect(bridge.listen).toHaveBeenCalledOnce();
  expect(result.current.busy).toBe(true);
  await act(async () => {
    complete([
      { pid: 11, state: 'success', data: { name: '测试角色', server_id: 1, short_id: 1 } },
    ]);
    await task;
  });
  await waitFor(() => expect(result.current.archive.pending).toBe(0));
  expect(result.current.busy).toBe(false);
  expect(unlisten).toHaveBeenCalledOnce();
});

it('普通浏览器缺少 Tauri 桥接时显示桌面客户端提示', async () => {
  bridge.invoke.mockRejectedValueOnce(
    new TypeError("Cannot read properties of undefined (reading 'invoke')"),
  );
  const { result } = renderHook(() => useBatchAccounts());
  await waitFor(() => expect(result.current.archive.loaded).toBe(true));
  await act(async () => result.current.scan());
  expect(result.current.error).toContain('请在崽记桌面客户端中检测和读取游戏账号');
  expect(result.current.error).not.toContain('TypeError');
  expect(result.current.busy).toBe(false);
});

it('网页联调可检测并读取匿名客户端，结果只进入本次会话', async () => {
  const { result } = renderHook(() => useBatchAccounts(applicationAccountReader));
  await waitFor(() => expect(result.current.archive.loaded).toBe(true));
  await act(async () => result.current.scan());
  expect(result.current.readMode).toBe('preview');
  expect(result.current.clients).toEqual([{ pid: 1, window_title: '朝月-相伴长情' }, { pid: 2 }]);
  await act(async () => result.current.read([1]));
  expect(result.current.data?.name).toContain('联调示例');
  expect(result.current.status[1]).toEqual({ state: 'success' });
  expect(await loadArchives()).toEqual([]);
  expect(bridge.invoke).not.toHaveBeenCalled();
  expect(bridge.listen).not.toHaveBeenCalled();
});
