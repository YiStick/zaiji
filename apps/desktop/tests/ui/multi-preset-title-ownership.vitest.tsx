/** @file 回归验证 #10：多开方案整卡切换交互 + 多开页选方案 2 时启动置顶方案 1 窗口标题生效且不被覆盖。 */
import { act, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MultiPresetsPanel } from '../../src/features/multi-launch/components/MultiPresetsPanel';
import { useInstancePolling } from '../../src/features/multi-launch/hooks/useInstancePolling';
import type { MultiAccount } from '../../src/features/multi-launch/model/multi-account-types';
import { syncBackgroundWindowTitles } from '../../src/features/multi-launch/services/background-window-titles';
import { resetLaunchedWindowTitles } from '../../src/features/multi-launch/services/launched-preset-titles';
import { executePetPresetRequest } from '../../src/features/multi-launch/services/pet-preset-executor';
import { executePresetLaunch } from '../../src/features/multi-launch/services/preset-actions';
import { readPresetsStore } from '../../src/features/multi-launch/services/preset-store';
import {
  createLaunchInvokeStub,
  independentWinId,
  monitorPrimary,
  seedTwoPresets,
  sharedWinId,
} from './multi-preset-title-fixture';

/** 原生桥接替身，记录启动与窗口标题命令调用。 */
const bridge = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: bridge.invoke }));

describe('#10 多开方案切换交互与跨方案窗口标题归属回归', () => {
  beforeEach(() => {
    localStorage.clear();
    resetLaunchedWindowTitles();
    bridge.invoke.mockReset();
  });

  afterEach(() => {
    resetLaunchedWindowTitles();
    vi.useRealTimers();
  });

  it('支持整卡点击切换方案且操作按钮区不触发误切换，当前生效行带清晰高亮标记', () => {
    seedTwoPresets(true);
    render(<MultiPresetsPanel active busy={false} />);
    fireEvent.click(screen.getByRole('button', { name: '多开方案' }));
    const rows = within(screen.getByRole('dialog', { name: '多开方案' })).getAllByRole('listitem');
    expect(rows[0].className).toContain('is-selectable');
    expect(rows[1].className).toContain('is-active');
    expect(rows[1].getAttribute('data-active')).toBe('true');

    // 不再渲染冗余的“切换使用”按钮；点击非生效方案操作区的“重命名”不误切活动方案。
    expect(within(rows[0]).queryByRole('button', { name: '切换使用' })).toBeNull();
    fireEvent.click(within(rows[0]).getByRole('button', { name: '重命名' }));
    expect(readPresetsStore().activeId).toBe('preset-2');
    fireEvent.click(screen.getByRole('button', { name: '取消' }));

    // 整卡点击“置顶方案一”直接切换生效方案，且支持键盘 Enter 切回另一方案。
    fireEvent.click(rows[0]);
    expect(readPresetsStore().activeId).toBe('preset-1');
    const switchTarget = within(rows[1]).getByRole('button', { name: /切换到方案/ });
    fireEvent.keyDown(switchTarget, { key: 'Enter' });
    expect(readPresetsStore().activeId).toBe('preset-2');
  });

  it('共享 profile.id：多开页选方案 2，工作台启动置顶方案 1 时标题立即生效且后台轮询不覆写为方案 2', async () => {
    const { preset1, preset2 } = seedTwoPresets(true);
    bridge.invoke.mockImplementation(createLaunchInvokeStub(sharedWinId, 7788));

    await executePresetLaunch(preset1, {
      accounts: [],
      monitors: [monitorPrimary],
      states: {},
      sized: { current: {} },
      initializing: { current: new Set() },
      cancelBatch: { current: false },
      launching: { progress: null, begin: vi.fn(), update: vi.fn(), finish: vi.fn() },
      setStates: vi.fn(),
      setError: vi.fn(),
      setMessage: vi.fn(),
      setBusy: vi.fn(),
      refreshMonitors: vi.fn(async () => [monitorPrimary]),
    });
    expect(bridge.invoke.mock.calls.filter(([cmd]) => cmd === 'set_instance_title')).toEqual([
      ['set_instance_title', { id: sharedWinId, title: '方案一魂土队长' }],
    ]);

    vi.useFakeTimers();
    bridge.invoke.mockClear();
    bridge.invoke.mockImplementation(async (cmd: string) =>
      cmd === 'instance_status' ? { pid: 7788, running: true, recovered: false } : true,
    );
    const poller = renderHook(() =>
      useInstancePolling({
        profiles: preset2.profiles,
        accounts: [],
        sized: { current: {} },
        initializing: { current: new Set() },
        setStates: vi.fn(),
        setError: vi.fn(),
      }),
    );
    try {
      await act(async () => vi.advanceTimersByTimeAsync(3500));
      const polledTitles = bridge.invoke.mock.calls.filter(([cmd]) => cmd === 'set_instance_title');
      expect(polledTitles).toEqual([
        ['set_instance_title', { id: sharedWinId, title: '方案一魂土队长' }],
      ]);
    } finally {
      poller.unmount();
    }

    bridge.invoke.mockClear();
    const account: MultiAccount = {
      id: 'acc-1',
      label: '角色甲',
      role: { name: '角色甲', server_id: 10001, short_id: 1234 },
      running: true,
      window_id: sharedWinId,
    };
    await syncBackgroundWindowTitles([account], () => true);
    expect(bridge.invoke).not.toHaveBeenCalledWith('set_instance_title', expect.anything());
  });

  it('独立 profile.id：多开页选方案 2 且工作台未挂载时，桌崽启动置顶方案 1 立即写入方案 1 窗口标题', async () => {
    const { preset1 } = seedTwoPresets(false);
    bridge.invoke.mockImplementation(createLaunchInvokeStub(independentWinId, 9901));

    const feedback = await executePetPresetRequest({
      action: 'start',
      presetId: preset1.id,
      accounts: [],
      desktop: true,
      onProgress: vi.fn(),
    });
    expect(feedback.level).toBe('info');
    expect(bridge.invoke).toHaveBeenCalledWith('set_instance_title', {
      id: independentWinId,
      title: '方案一魂土队长',
    });
  });
});
