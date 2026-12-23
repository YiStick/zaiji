/** @file 验证批量快照的完整性和原生分段等待的取消、超时、错误边界。 */
import { afterEach, expect, it, vi } from 'vitest';
import { queryInstanceReadiness } from '../src/features/multi-launch/services/instance-readiness';
import { waitForInstance } from '../src/features/multi-launch/services/wait-for-instance';
import { instanceReadinessFixture } from './helpers/instance-readiness';

/** 只模拟原生协议，不创建真实游戏或监听桌面。 */
const bridge = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: bridge.invoke }));
afterEach(() => {
  bridge.invoke.mockReset();
  vi.useRealTimers();
});

it('一次快照返回所有配置，并拒绝缺项、错序或未知进程状态', async () => {
  const snapshot = instanceReadinessFixture(['first', 'second'], new Set(['first']));
  bridge.invoke.mockResolvedValue(snapshot);
  expect(await queryInstanceReadiness(['first', 'second'])).toEqual(snapshot);
  expect(bridge.invoke).toHaveBeenCalledExactlyOnceWith('list_instance_readiness', {
    ids: ['first', 'second'],
  });
  bridge.invoke.mockResolvedValue([snapshot[1], snapshot[0]]);
  await expect(queryInstanceReadiness(['first', 'second'])).rejects.toThrow('不一致');
  bridge.invoke.mockResolvedValue([snapshot[0]]);
  await expect(queryInstanceReadiness(['first', 'second'])).rejects.toThrow('无效');
  bridge.invoke.mockResolvedValue([{ ...snapshot[0], status: { pid: null, running: true } }]);
  await expect(queryInstanceReadiness(['first'])).rejects.toThrow('无效');
});

it('取消前不发命令，等待返回后仍核对取消标记', async () => {
  expect(await waitForInstance('first', () => true)).toBe(false);
  expect(bridge.invoke).not.toHaveBeenCalled();
  let cancelled = false;
  bridge.invoke.mockImplementation(async () => {
    cancelled = true;
    return true;
  });
  expect(await waitForInstance('first', () => cancelled)).toBe(false);
});

it('一分钟原生分段等待最多六十次IPC，不再逐项往返查询状态', async () => {
  vi.useFakeTimers();
  bridge.invoke.mockImplementation(async (_command: string, args: { timeoutMs: number }) => {
    await new Promise<void>((resolve) => window.setTimeout(resolve, args.timeoutMs));
    return false;
  });
  const completion = waitForInstance('first', () => false).catch((reason: unknown) =>
    String(reason),
  );
  await vi.advanceTimersByTimeAsync(60000);
  expect(await completion).toContain('等待游戏窗口超时');
  expect(bridge.invoke).toHaveBeenCalledTimes(60);
  expect(bridge.invoke.mock.calls.every(([command]) => command === 'wait_instance_window')).toBe(
    true,
  );
});

it('原进程退出或返回损坏数据均明确报错', async () => {
  bridge.invoke.mockRejectedValue(new Error('游戏进程已退出。'));
  await expect(waitForInstance('first', () => false)).rejects.toThrow('游戏进程已退出');
  bridge.invoke.mockResolvedValue({ ready: true });
  await expect(waitForInstance('first', () => false)).rejects.toThrow('结果无效');
});
