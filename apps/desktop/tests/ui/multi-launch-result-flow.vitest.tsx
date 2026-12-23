/** @file 验证真实多开页面从队列弹框切换到短时结果，尺寸错误继续保留。 */
import { startupOutcome } from '../helpers/startup-outcome';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { MultiLaunchPage } from '../../src/features/multi-launch/MultiLaunchPage';
import { storageKey } from '../../src/features/multi-launch/services/window-config';
import { startupLayoutResult } from '../helpers/startup-layout-result';
import { instanceReadinessFixture } from '../helpers/instance-readiness';

/** 只替换原生命令，不操作本机的账号与游戏进程。 */
const bridge = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: bridge.invoke }));
vi.mock('@tauri-apps/plugin-dialog', () => ({ open: vi.fn() }));

afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
});

it.each([false, true])('四窗完成后关闭弹框并限时展示结果，尺寸失败=%s', async (failedSize) => {
  vi.useFakeTimers();
  localStorage.setItem(
    'pinganchong-launch-experiments-v1',
    JSON.stringify({
      nativeCreation: false,
      confirmationMs: 600,
      asynchronousMovement: false,
      discoveryIntervalMs: 500,
      groupSize: 2,
      staggerMs: 100,
      prefetchMiB: 16,
      priority: 'above-normal',
    }),
  );
  localStorage.setItem(
    'pinganchong-launch-performance-v1',
    JSON.stringify({ profile: 'baseline', asynchronous: false, concurrency: 1, scenario: 'cold' }),
  );
  /** gates 控制尺寸收尾时机；active 模拟进程已经创建，不能直接当作就绪。 */
  const gates: Array<() => void> = [];
  const active = new Set<string>();
  localStorage.setItem(
    storageKey,
    JSON.stringify({
      root: 'game',
      profiles: [1, 2, 3, 4].map((index) => ({
        id: `${index}1111111-1111-4111-8111-111111111111`,
        selected: true,
        title: '',
        width: 1280,
        height: 720,
        x: 0,
        y: 0,
      })),
    }),
  );
  bridge.invoke.mockReset();
  bridge.invoke.mockImplementation(async (command: string, args: Record<string, unknown> = {}) => {
    if (command === 'list_instance_readiness') return instanceReadinessFixture(args.ids, active);
    if (command === 'list_multi_accounts' || command === 'list_instance_geometries') return [];
    if (command === 'list_layout_monitors')
      return [
        {
          id: 'display',
          primary: true,
          screen_left: 0,
          screen_top: 0,
          screen_width: 3840,
          screen_height: 2160,
          left: 0,
          top: 0,
          width: 3840,
          height: 2088,
        },
      ];
    if (command === 'instance_status')
      return {
        pid: active.has(String(args.id)) ? 123 : null,
        running: active.has(String(args.id)),
        recovered: true,
      };
    if (command === 'create_batch_instances') {
      const input = args.input as { entries: Array<{ id: string }> };
      return {
        entries: input.entries.map((entry, index) => {
          active.add(entry.id);
          return { slot: index + 1, pid: 100 + index, created: true };
        }),
        failure: null,
        cancelled: false,
        worker_queue_ms: 0.1,
        operation_ms: 20,
      };
    }
    if (command === 'launch_instance') {
      active.add(String(args.id));
      return 123;
    }
    if (command === 'initialize_instance')
      return new Promise((resolve) =>
        gates.push(() => {
          resolve({
            ...startupOutcome(1280, 720, failedSize ? '游戏窗口尺寸未确认' : null),
            plan_version: (args.input as Record<string, unknown>).planVersion,
          });
        }),
      );
    if (command === 'arrange_ready_instances')
      return {
        ...startupLayoutResult([...active], active.size, 'display'),
        plan_version: (args.input as Record<string, unknown>).planVersion,
      };
    if (command === 'arrange_instances') return 4;
    return true;
  });
  render(<MultiLaunchPage />);
  expect(screen.queryByText('启动对照设置')).toBeNull();
  expect(screen.queryByLabelText('启动方案')).toBeNull();
  expect(screen.queryByLabelText('本轮测试场景')).toBeNull();
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
  fireEvent.click(screen.getByRole('button', { name: '启动勾选窗口' }));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
  expect(gates).toHaveLength(4);
  expect(bridge.invoke).toHaveBeenCalledWith(
    'initialize_instance',
    expect.objectContaining({
      input: expect.objectContaining({
        confirmationMs: 750,
        asynchronousMovement: true,
        discoveryIntervalMs: 100,
        tuning: { adaptive: true, asynchronous: true },
      }),
    }),
  );
  expect(bridge.invoke).toHaveBeenCalledWith(
    'create_batch_instances',
    expect.objectContaining({
      input: expect.objectContaining({ groupSize: 2, staggerMs: 450, priority: 'below-normal' }),
    }),
  );
  expect(
    bridge.invoke.mock.calls.filter(([command]) => command === 'create_batch_instances'),
  ).toHaveLength(1);
  const dialog = screen.getByRole('dialog', { name: '正在启动并排列窗口' });
  expect(within(dialog).getByRole('progressbar').getAttribute('aria-valuenow')).toBe('4');
  expect(screen.queryByText(/启动队列已完成/)).toBeNull();
  await act(async () => {
    gates.forEach((finish) => finish());
    await vi.advanceTimersByTimeAsync(0);
  });
  expect(screen.queryByRole('dialog')).toBeNull();
  /** 确认页面的本轮原生诊断实际进入启动记录，没有丢失或沿用旧轮数据。 */
  const recorded: unknown = JSON.parse(
    localStorage.getItem('pinganchong-launch-timing-v1') ?? '[]',
  );
  expect(recorded).toEqual([
    expect.objectContaining({
      revision: 'startup-confirmation-v8',
      layoutNative: expect.objectContaining({ unchanged: 4, moved: 0, total_ms: 4 }),
    }),
  ]);
  const message = screen.getByText(failedSize ? /已启动 4 个窗口并应用排列方案/ : /启动队列已完成/);
  expect(message.closest('.z-toast-item')?.getAttribute('role')).toBe('status');
  expect((screen.getByRole('button', { name: '启动勾选窗口' }) as HTMLButtonElement).disabled).toBe(
    true,
  );
  await act(async () => {
    await vi.advanceTimersByTimeAsync(4999);
  });
  expect(message.isConnected).toBe(true);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1);
  });
  expect(message.isConnected).toBe(false);
  if (failedSize) expect(screen.getByRole('alert').textContent).toContain('4 个窗口尺寸未确认');
});
