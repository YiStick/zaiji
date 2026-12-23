/** @file 补齐 useStartupLayout、useBackgroundWindowTitles、usePresetRuntime 与 useWindowGeometries 分支。 */
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const hookMocks = vi.hoisted(() => ({
  invoke: vi.fn<(cmd: string, args?: Record<string, unknown>) => Promise<unknown>>(),
  workload: { current: false },
  syncTitles: vi.fn(),
  legacyComplete: vi.fn(),
  nativeLayout: { current: true },
}));

vi.mock('@tauri-apps/api/core', () => ({ invoke: hookMocks.invoke }));
vi.mock('../../src/shared/hooks/useLaunchWorkload', () => ({
  useLaunchWorkload: () => hookMocks.workload.current,
}));
vi.mock('../../src/features/multi-launch/services/background-window-titles', () => ({
  syncBackgroundWindowTitles: (...args: unknown[]) => hookMocks.syncTitles(...args),
}));
vi.mock('../../src/features/multi-launch/services/startup-layout-legacy', () => ({
  completeStartupLayoutLegacy: (...args: unknown[]) => hookMocks.legacyComplete(...args),
}));
vi.mock('../../src/features/multi-launch/services/launch-experiments', async (orig) => {
  const real =
    await orig<typeof import('../../src/features/multi-launch/services/launch-experiments')>();
  return {
    ...real,
    loadLaunchExperiments: () => ({
      ...real.parseLaunchExperiments(null),
      nativeLayout: hookMocks.nativeLayout.current,
    }),
  };
});

import { useBackgroundWindowTitles } from '../../src/features/multi-launch/hooks/useBackgroundWindowTitles';
import { usePresetRuntime } from '../../src/features/multi-launch/hooks/usePresetRuntime';
import { useStartupLayout } from '../../src/features/multi-launch/hooks/useStartupLayout';
import { useWindowGeometries } from '../../src/features/multi-launch/hooks/useWindowGeometries';
import type { MultiAccount } from '../../src/features/multi-launch/model/multi-account-types';
import type { MultiPreset } from '../../src/features/multi-launch/model/preset-types';

beforeEach(() => {
  localStorage.clear();
  hookMocks.invoke.mockReset();
  hookMocks.workload.current = false;
  hookMocks.nativeLayout.current = true;
  hookMocks.syncTitles.mockReset().mockResolvedValue(undefined);
  hookMocks.legacyComplete.mockReset().mockResolvedValue(true);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('b95 multi-launch hooks 边缘分支', () => {
  it('覆盖 useStartupLayout 无显示器报错、旧协议路径及 arrangeReady/startupPlacements 包装', async () => {
    const setBusy = vi.fn();
    const setMessage = vi.fn();
    const revise = vi.fn();
    const arrange = vi.fn(async () => true);
    const layout = { mode: 'grid' as const, columns: 2, gap: 0, margin: 0 };
    const profile = { id: 'w1', title: '1', width: 800, height: 600, x: 0, y: 0, selected: true };

    const hNoMon = renderHook(() =>
      useStartupLayout(layout, null, arrange, setBusy, setMessage, revise),
    );
    expect(hNoMon.result.current.startupPlacements([profile])).toEqual({});
    expect(await hNoMon.result.current.arrangeReady([profile])).toBe(false);
    expect(setMessage).toHaveBeenCalledWith(expect.stringContaining('请先选择可用显示器'));
    hNoMon.unmount();

    // 关闭 nativeLayout 走旧协议分支。
    hookMocks.nativeLayout.current = false;
    const hLegacy = renderHook(() =>
      useStartupLayout(layout, null, arrange, setBusy, setMessage, revise),
    );
    expect(await hLegacy.result.current.arrangeReady([profile])).toBe(true);
    expect(hookMocks.legacyComplete).toHaveBeenCalledTimes(1);
    hLegacy.unmount();
  });

  it('覆盖 useBackgroundWindowTitles 异常告警与 usePresetRuntime/useWindowGeometries 边缘', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    hookMocks.syncTitles.mockRejectedValueOnce(new Error('sync-err'));
    const accounts: MultiAccount[] = [
      {
        id: 'a1',
        label: '大号',
        running: true,
        window_id: 'w1',
        role: { name: '晴明', server: '春之樱', role_id: '1', server_id: '1' },
      } as unknown as MultiAccount,
    ];
    const hBg = renderHook(() => useBackgroundWindowTitles(accounts, true));
    await act(async () => {
      for (let i = 0; i < 6; i += 1) await Promise.resolve();
    });
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('MULTI_BG_TITLE_SYNC_FAIL'),
      expect.objectContaining({ reason: 'sync-err' }),
    );
    hBg.unmount();

    // usePresetRuntime 空方案跳过 refreshMonitors，以及 pid=null + set_instance_title=false。
    const hEmpty = renderHook(() => usePresetRuntime([]));
    expect(hookMocks.invoke).not.toHaveBeenCalled();
    hEmpty.unmount();

    const preset: MultiPreset = {
      id: 'p1',
      name: '测试',
      pinned: true,
      updatedAt: 1,
      monitorId: '',
      layout: { mode: 'grid', columns: 1, gap: 0, margin: 0 },
      profiles: [{ id: 'w1', title: '一', width: 800, height: 600, x: 0, y: 0, selected: true }],
    };
    hookMocks.invoke.mockImplementation(async (cmd) => {
      if (cmd === 'list_layout_monitors') return [];
      if (cmd === 'instance_status') return { pid: null, running: true };
      if (cmd === 'set_instance_title') return false;
      return undefined;
    });
    const hRt = renderHook(() => usePresetRuntime([preset]));
    await act(async () => {
      for (let i = 0; i < 5; i += 1) await Promise.resolve();
    });
    expect(hookMocks.invoke).toHaveBeenCalledWith('set_instance_title', expect.anything());
    hRt.unmount();

    // useWindowGeometries launching=true 直接跳过轮询。
    hookMocks.invoke.mockClear();
    hookMocks.workload.current = true;
    const hGeo = renderHook(() => useWindowGeometries([preset.profiles[0]]));
    expect(hookMocks.invoke).not.toHaveBeenCalled();
    hGeo.unmount();
  });
});
