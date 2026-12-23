/** @file 验证启动会话跨渲染保持固定屏幕、布局与实验，重复完成不会重放。 */
import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useStartupLayout } from '../../src/features/multi-launch/hooks/useStartupLayout';
import { initializeWindow } from '../../src/features/multi-launch/services/initialize-window';
import { startupLayoutResult } from '../helpers/startup-layout-result';
import { startupOutcome } from '../helpers/startup-outcome';
import type {
  LayoutMonitor,
  LayoutSettings,
} from '../../src/features/multi-launch/model/layout-types';

/** 只模拟原生边界，不操作桌面或真实进程。 */
const bridge = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: bridge.invoke }));
/** 人工显示器和配置，不依赖宿主硬件。 */
const monitor: LayoutMonitor = {
  id: 'original-screen',
  primary: true,
  screen_left: 0,
  screen_top: 0,
  screen_width: 3840,
  screen_height: 2160,
  left: 0,
  top: 0,
  width: 3840,
  height: 2088,
};
const profiles = [{ id: 'one', selected: true, title: '', width: 1280, height: 720, x: 0, y: 0 }];
afterEach(() => {
  localStorage.clear();
  bridge.invoke.mockReset();
});

it('修改下一轮布局和实验不影响已捕获会话，重复收尾只调用一次', async () => {
  const arrange = vi.fn();
  const notify = vi.fn();
  const initial: LayoutSettings = { mode: 'grid', columns: 3, gap: 0, margin: 0 };
  const hook = renderHook(
    ({ layout, screen }) => useStartupLayout(layout, screen, arrange, notify, notify, notify),
    { initialProps: { layout: initial, screen: monitor } },
  );
  const session = hook.result.current.captureStartup();
  localStorage.setItem(
    'pinganchong-launch-experiments-v1',
    JSON.stringify({ asynchronousMovement: false }),
  );
  hook.rerender({
    layout: { ...initial, columns: 1, gap: 20 },
    screen: { ...monitor, id: 'another-screen' },
  });
  bridge.invoke.mockImplementation(
    async (_command: string, args: { input: { planVersion: string } }) => ({
      ...startupLayoutResult(['one'], 1, monitor.id),
      plan_version: args.input.planVersion,
    }),
  );
  await act(async () => {
    const first = session.onWindowReady(profiles);
    expect(session.onWindowReady(profiles)).toBe(first);
    expect(await first).toBe(true);
  });
  expect(bridge.invoke).toHaveBeenCalledTimes(1);
  expect(bridge.invoke).toHaveBeenCalledWith('arrange_ready_instances', {
    input: expect.objectContaining({
      planVersion: session.planVersion,
      columns: 3,
      gap: 0,
      monitorId: monitor.id,
      asynchronousMovement: true,
    }),
  });
  expect(session.readLayoutTiming()?.unchanged).toBe(1);
});

it('原生布局版本不匹配时不能宣告初始化成功', async () => {
  bridge.invoke.mockResolvedValue({ ...startupOutcome(1280, 720), plan_version: 'old-version' });
  await expect(
    initializeWindow(
      profiles[0],
      { profile: 'adaptive', asynchronous: true, concurrency: 4, scenario: 'warm' },
      undefined,
      undefined,
      undefined,
      { planVersion: 'new-version' },
    ),
  ).rejects.toThrow('版本不一致');
});

it('目标屏幕断开时保留原ID报错，不能自动切换当前新屏幕', async () => {
  const notify = vi.fn();
  const hook = renderHook(() =>
    useStartupLayout(
      { mode: 'grid', columns: 2, gap: 0, margin: 0 },
      monitor,
      vi.fn(),
      notify,
      notify,
      notify,
    ),
  );
  const session = hook.result.current.captureStartup();
  bridge.invoke.mockRejectedValue(new Error('原显示器已断开'));
  await act(async () => {
    expect(await session.onWindowReady(profiles)).toBe(false);
  });
  expect(notify).toHaveBeenCalledWith(expect.stringContaining('原显示器已断开'));
  expect(session.readLayoutTiming()).toBeUndefined();
});
