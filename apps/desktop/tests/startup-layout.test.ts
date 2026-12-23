/** @file 验证单次原生收尾、未知协议拒绝、跨屏缓存隔离及失败后保留缓存。 */
import { afterEach, expect, it, vi } from 'vitest';
import { parseStartupLayout } from '../src/features/multi-launch/model/startup-layout';
import { completeStartupLayout } from '../src/features/multi-launch/services/startup-layout';
import {
  loadWindowFrames,
  saveWindowFrames,
} from '../src/features/multi-launch/services/window-frame-cache';
import { startupLayoutResult } from './helpers/startup-layout-result';
import type { LayoutMonitor } from '../src/features/multi-launch/model/layout-types';

/** 所有原生调用由测试替身承接，未调用实际窗口接口。 */
const bridge = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: bridge.invoke }));
/** 固定屏幕与两个窗口，只用于协议边界，不依赖本机显示器。 */
const monitor: LayoutMonitor = {
  id: 'target',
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
const profiles = ['first', 'second'].map((id) => ({
  id,
  selected: true,
  width: 1280,
  height: 720,
  x: 0,
  y: 0,
  title: '',
}));
afterEach(() => {
  localStorage.clear();
  bridge.invoke.mockReset();
});

it('一次IPC收尾，自身缓存和兜底分开，未勾选运行窗口仍交由原生核实', async () => {
  saveWindowFrames([
    {
      id: 'first',
      monitorId: 'target',
      extraWidth: 4,
      extraHeight: 40,
      borderLeft: 2,
      borderRight: 2,
      borderTop: 2,
      borderBottom: 2,
    },
    {
      id: 'second',
      monitorId: 'other',
      extraWidth: 8,
      extraHeight: 60,
      borderLeft: 4,
      borderRight: 4,
      borderTop: 4,
      borderBottom: 4,
    },
  ]);
  bridge.invoke.mockResolvedValue(startupLayoutResult(['first', 'second'], 2, 'target'));
  const result = await completeStartupLayout(
    [{ ...profiles[0], selected: false }, profiles[1]],
    { mode: 'custom', columns: 2, gap: 10, margin: 15 },
    monitor,
  );
  expect(bridge.invoke).toHaveBeenCalledTimes(1);
  expect(bridge.invoke).toHaveBeenCalledWith('arrange_ready_instances', {
    input: expect.objectContaining({
      windows: expect.arrayContaining([expect.objectContaining({ id: 'first' })]),
      selectedIds: ['second'],
      gap: 0,
      margin: 0,
      monitorId: 'target',
      frameHints: { first: expect.objectContaining({ extraWidth: 4 }) },
      fallbackHint: expect.objectContaining({ id: 'first' }),
    }),
  });
  expect(result.timing).toMatchObject({
    unchanged: 2,
    moved: 0,
    total_ms: 4,
    roundtrip_ms: expect.any(Number),
  });
  expect(loadWindowFrames().filter((frame) => frame.monitorId === 'target')).toHaveLength(2);
});

it('布尔、部分、重复及陌生窗口结果不能作为收尾成功', () => {
  const valid = startupLayoutResult(['first', 'second']);
  expect(parseStartupLayout(valid, ['first', 'second']).count).toBe(2);
  for (const value of [
    true,
    null,
    {},
    { engine: true },
    startupLayoutResult([]),
    startupLayoutResult(['foreign']),
    startupLayoutResult(['first', 'first']),
    { ...valid, engine: { ...valid.engine, count: 1 } },
    { ...valid, total_ms: NaN },
    { ...valid, engine: { ...valid.engine, timing: { ...valid.engine.timing, moved: 1 } } },
  ])
    expect(() => parseStartupLayout(value, ['first', 'second'])).toThrow();
});

it('原生失败或无效结果保留已有缓存，不能先宣告成功再补核验', async () => {
  saveWindowFrames([]);
  bridge.invoke.mockResolvedValue(true);
  await expect(
    completeStartupLayout(profiles, { mode: 'grid', columns: 2, gap: 0, margin: 0 }, monitor),
  ).rejects.toThrow();
  expect(loadWindowFrames()).toEqual([]);
  bridge.invoke.mockRejectedValue(new Error('游戏窗口未保持目标位置或尺寸'));
  await expect(
    completeStartupLayout(profiles, { mode: 'grid', columns: 2, gap: 0, margin: 0 }, monitor),
  ).rejects.toThrow('未保持');
});
