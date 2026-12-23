/** @file 补齐 visibility-poller、useInstancePolling、window-config 与 lineup-storage 边缘分支。 */
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const pollerMocks = vi.hoisted(() => ({
  invoke: vi.fn<(cmd: string, args?: Record<string, unknown>) => Promise<unknown>>(),
  workload: { current: false },
}));

vi.mock('@tauri-apps/api/core', () => ({ invoke: pollerMocks.invoke }));
vi.mock('../../src/shared/hooks/useLaunchWorkload', () => ({
  useLaunchWorkload: () => pollerMocks.workload.current,
}));

import { createBuiltinLineupDocuments } from '../../src/features/lineup-configurations/data/lineup-builtins';
import {
  duplicateLineupDocument,
  importLineupLibraryJson,
  LINEUP_LIBRARY_STORAGE_KEY,
  loadLineupLibrary,
} from '../../src/features/lineup-configurations/services/lineup-storage';
import { useInstancePolling } from '../../src/features/multi-launch/hooks/useInstancePolling';
import { startVisibilityPoller } from '../../src/features/multi-launch/services/visibility-poller';
import {
  loadWindowConfig,
  storageKey,
} from '../../src/features/multi-launch/services/window-config';

const sampleProfile = {
  id: '11111111-1111-4111-8111-111111111111',
  title: '1',
  width: 800,
  height: 600,
  x: 0,
  y: 0,
  selected: true,
};

beforeEach(() => {
  localStorage.clear();
  pollerMocks.invoke.mockReset();
  pollerMocks.workload.current = false;
});

afterEach(() => {
  vi.useRealTimers();
});

describe('b95 visibility-poller、useInstancePolling、window-config 与 lineup-storage 分支', () => {
  it('覆盖隐藏初始化、重复可见事件、useInstancePolling 忙碌/未应用标题/错误与存储损坏分支', async () => {
    vi.useFakeTimers();
    let hidden = true;
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
    const tick = vi.fn();
    const stop = startVisibilityPoller(tick, 1000);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(tick).not.toHaveBeenCalled();
    hidden = false;
    document.dispatchEvent(new Event('visibilitychange'));
    document.dispatchEvent(new Event('visibilitychange'));
    expect(tick).toHaveBeenCalledTimes(2);
    stop();

    pollerMocks.workload.current = true;
    const hBusy = renderHook(() =>
      useInstancePolling({
        profiles: [sampleProfile],
        accounts: [],
        sized: { current: {} },
        initializing: { current: new Set() },
        setStates: vi.fn(),
        setError: vi.fn(),
      }),
    );
    expect(pollerMocks.invoke).not.toHaveBeenCalled();
    hBusy.unmount();

    pollerMocks.workload.current = false;
    const setError = vi.fn();
    pollerMocks.invoke.mockImplementation(async (cmd) => {
      if (cmd === 'instance_status') return { pid: null, running: true };
      if (cmd === 'set_instance_title') return false;
      return true;
    });
    const hPoll = renderHook(() =>
      useInstancePolling({
        profiles: [sampleProfile],
        accounts: [],
        sized: { current: {} },
        initializing: { current: new Set() },
        setStates: vi.fn(),
        setError,
      }),
    );
    await act(async () => vi.advanceTimersByTimeAsync(100));
    pollerMocks.invoke.mockRejectedValueOnce(new Error('ipc-down'));
    await act(async () => vi.advanceTimersByTimeAsync(3000));
    expect(setError).toHaveBeenCalledWith(expect.stringContaining('ipc-down'));
    hPoll.unmount();

    // window-config 损坏与非法类型回退分支。
    localStorage.setItem(storageKey, 'null');
    expect(loadWindowConfig()).toEqual({ root: '', profiles: [] });
    localStorage.setItem(storageKey, JSON.stringify({ root: 123, profiles: 'bad' }));
    expect(loadWindowConfig()).toEqual({ root: '', profiles: [] });
    localStorage.setItem(
      storageKey,
      JSON.stringify({
        root: 'D:\\YYS',
        profiles: [
          { id: 'bad-id' },
          {
            id: '11111111-1111-4111-8111-111111111111',
            title: 99,
            width: 800,
            height: 600,
            x: 0,
            y: 0,
          },
        ],
      }),
    );
    expect(loadWindowConfig().profiles[0]?.title).toBe('');

    // lineup-storage 损坏、空数组、有效 activeDocId 与导入非数组容器分支。
    const docs = createBuiltinLineupDocuments();
    localStorage.setItem(LINEUP_LIBRARY_STORAGE_KEY, 'null');
    expect(loadLineupLibrary().documents.length).toBeGreaterThan(0);
    localStorage.setItem(LINEUP_LIBRARY_STORAGE_KEY, JSON.stringify({ documents: 'bad' }));
    expect(loadLineupLibrary().documents.length).toBeGreaterThan(0);
    localStorage.setItem(
      LINEUP_LIBRARY_STORAGE_KEY,
      JSON.stringify({ version: 1, activeDocId: docs[0].id, documents: docs }),
    );
    expect(loadLineupLibrary().activeDocId).toBe(docs[0].id);
    expect(duplicateLineupDocument(loadLineupLibrary(), docs[0].id).duplicated).not.toBeNull();
    expect(() => importLineupLibraryJson(JSON.stringify({ other: 1 }))).toThrow('不符合');
  });
});
