/** @file 批次 8 回归单测（三）：useFixedRatio / usePresetStatusPoller / useVirtualLocation / petMenuConfigStore 竞态与退出 PID 清理。 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const ipc = vi.hoisted(() => ({
  invoke: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  listen: vi.fn<(...args: unknown[]) => Promise<() => void>>(async () => () => {}),
}));

vi.mock('@tauri-apps/api/core', () => ({
  invoke: (...args: unknown[]) => ipc.invoke(...args),
  isTauri: () => typeof window !== 'undefined' && Object.hasOwn(window, '__TAURI_INTERNALS__'),
}));
vi.mock('@tauri-apps/api/event', () => ({
  listen: (...args: unknown[]) => ipc.listen(...args),
  emit: vi.fn(async () => undefined),
}));

import { defaultPetMenuConfig } from '../../src/features/desktop-pet/model/pet-menu-config';
import {
  getPetMenuConfigSnapshot,
  refreshPetMenuConfig,
  resetPetMenuStoreForTest,
  savePetMenuConfig,
} from '../../src/features/desktop-pet/services/pet-menu-config-store';
import { useFixedRatio } from '../../src/features/multi-launch/hooks/useFixedRatio';
import { usePresetStatusPoller } from '../../src/features/multi-launch/hooks/usePresetStatusPoller';
import type { InstanceStatus } from '../../src/features/multi-launch/model/window-types';
import { useVirtualLocation } from '../../src/features/virtual-location/useVirtualLocation';

describe('批次 8 M-23 / M-35 平台层异步序号锁与状态清理回归', () => {
  beforeEach(() => {
    localStorage.clear();
    ipc.invoke.mockReset();
    ipc.listen.mockReset().mockResolvedValue(() => {});
    resetPetMenuStoreForTest();
    Object.defineProperty(window, '__TAURI_INTERNALS__', { value: {}, configurable: true });
  });

  afterEach(() => {
    Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
    vi.restoreAllMocks();
  });

  it('M-23 & M-35: useFixedRatio 乱序 IPC 不回跳，usePresetStatusPoller 单窗异常保留上次运行态', async () => {
    const resolvers: Array<(val: boolean) => void> = [];
    ipc.invoke.mockImplementation((...args: unknown[]) => {
      if (args[0] === 'configure_window_aspect_16_9') {
        return new Promise<boolean>((resolve) => {
          resolvers.push(resolve);
        });
      }
      return Promise.resolve(null);
    });

    const ratio = renderHook(() => useFixedRatio());
    act(() => ratio.result.current.setFixedRatio(false));
    act(() => ratio.result.current.setFixedRatio(true));
    act(() => {
      resolvers[0]?.(false);
      resolvers[1]?.(false);
    });
    await Promise.resolve();
    expect(ratio.result.current.fixedRatio).toBe(true);
    act(() => resolvers[2]?.(true));
    ratio.unmount();

    let states: Record<string, InstanceStatus> = {
      w1: { pid: 1001, running: true },
      removed: { pid: 999, running: true },
    };
    const setStates = vi.fn((updater: unknown) => {
      states =
        typeof updater === 'function'
          ? (updater as (prev: Record<string, InstanceStatus>) => Record<string, InstanceStatus>)(
              states,
            )
          : (updater as Record<string, InstanceStatus>);
    });
    ipc.invoke.mockImplementation(async (...args: unknown[]) => {
      const cmd = args[0];
      const payload = args[1] as { id?: string } | undefined;
      if (cmd === 'instance_status') {
        if (payload?.id === 'w1') throw new Error('busy');
        return { pid: null, running: false };
      }
      return true;
    });
    const poller = renderHook(() =>
      usePresetStatusPoller({
        profiles: [
          { profile: { id: 'w1', name: '一号' } as never, index: 0 },
          { profile: { id: 'w2', name: '二号' } as never, index: 1 },
        ],
        accounts: [],
        paused: false,
        setStates,
      }),
    );
    await waitFor(() => expect(setStates).toHaveBeenCalled());
    expect(states.w1).toEqual({ pid: 1001, running: true });
    expect(states.w2).toEqual({ pid: null, running: false });
    expect(states.removed).toBeUndefined();
    poller.unmount();
  });

  it('M-23: useVirtualLocation 在窗口退出后自动剔除陈旧 PID 状态，petMenuConfigStore 忽略先于保存发起的旧刷新回包', async () => {
    let aliveClients = [{ pid: 2001 }, { pid: 2002 }];
    ipc.invoke.mockImplementation(async (...args: unknown[]) => {
      if (args[0] === 'list_game_clients') return aliveClients;
      if (args[0] === 'desktop_location') {
        return { status: 'ok', applied: true, synced: true };
      }
      return null;
    });
    const loc = renderHook(() => useVirtualLocation());
    await waitFor(() => expect(loc.result.current.clients).toHaveLength(2));
    act(() => {
      loc.result.current.setSelected([2001, 2002]);
      loc.result.current.setPlace('东京', 35.68, 139.76);
    });
    await act(async () => {
      await loc.result.current.apply();
    });
    expect(loc.result.current.applied[2002]).toBe(true);

    aliveClients = [{ pid: 2001 }];
    await act(async () => {
      await loc.result.current.refresh();
    });
    expect(loc.result.current.applied[2002]).toBeUndefined();
    expect(loc.result.current.results[2002]).toBeUndefined();
    expect(loc.result.current.applied[2001]).toBe(true);
    loc.unmount();

    let resolveRefresh: ((val: unknown) => void) | undefined;
    ipc.invoke.mockImplementation((...args: unknown[]) => {
      if (args[0] === 'get_client_settings') {
        return new Promise((resolve) => {
          resolveRefresh = resolve;
        });
      }
      return Promise.resolve(undefined);
    });
    const staleRefresh = refreshPetMenuConfig();
    const base = defaultPetMenuConfig();
    const modified = {
      ...base,
      items: base.items.map((item) => (item.id === 'fengmo' ? { ...item, visible: false } : item)),
    };
    await savePetMenuConfig(modified);
    resolveRefresh?.({ version: 1, values: {} });
    await staleRefresh;
    expect(getPetMenuConfigSnapshot().items.find((i) => i.id === 'fengmo')?.visible).toBe(false);
  });
});
