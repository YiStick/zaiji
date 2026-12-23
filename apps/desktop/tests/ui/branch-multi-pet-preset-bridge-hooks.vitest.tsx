/** @file 覆盖 usePetPresetMenu 与 usePetPresetFeedback 的状态过滤与卸载清理分支。 */
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const invokeMock = vi.fn();
const listenMock = vi.fn();
const isPetDesktopMock = vi.fn();

vi.mock('@tauri-apps/api/core', () => ({ invoke: (...args: unknown[]) => invokeMock(...args) }));
vi.mock('@tauri-apps/api/event', () => ({ listen: (...args: unknown[]) => listenMock(...args) }));
vi.mock('../../src/features/desktop-pet/services/pet-bridge', () => ({
  isPetDesktop: () => isPetDesktopMock(),
}));

import {
  usePetPresetFeedback,
  usePetPresetMenu,
} from '../../src/features/desktop-pet/hooks/usePetPresetMenu';
import { PET_PRESET_FEEDBACK_EVENT } from '../../src/features/desktop-pet/services/pet-menu-actions';
import type { MultiPreset } from '../../src/features/multi-launch/model/preset-types';

/** 创建可控延迟 Promise。@returns 控制器。 */
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

/** 构造方案样本。@param id 标识。@returns 多开方案。 */
function makePreset(id: string): MultiPreset {
  return {
    id,
    name: '魂土',
    pinned: true,
    updatedAt: 1,
    monitorId: '',
    layout: { mode: 'grid', columns: 2, gap: 0, margin: 0 },
    profiles: [
      {
        id: '11111111-1111-4111-8111-111111111111',
        title: '1',
        width: 800,
        height: 600,
        x: 0,
        y: 0,
        selected: true,
      },
      {
        id: '22222222-2222-4222-8222-222222222222',
        title: '2',
        width: 800,
        height: 600,
        x: 0,
        y: 0,
        selected: true,
      },
    ],
  };
}

beforeEach(() => {
  localStorage.clear();
  invokeMock.mockReset();
  listenMock.mockReset();
  isPetDesktopMock.mockReset().mockReturnValue(false);
});

describe('usePetPresetMenu 与 usePetPresetFeedback 分支覆盖', () => {
  it('覆盖非法状态过滤、recovered 布尔解析、卸载取消及非 CustomEvent 忽略分支', async () => {
    isPetDesktopMock.mockReturnValue(true);
    const settingsPayload = {
      version: 1,
      values: {
        'zaiji-multi-presets-v1': JSON.stringify({
          version: 1,
          activeId: 'p1',
          presets: [makePreset('p1')],
        }),
      },
    };
    const statusDef = deferred<unknown>();
    invokeMock.mockImplementation((cmd: string) =>
      cmd === 'get_client_settings' ? Promise.resolve(settingsPayload) : statusDef.promise,
    );
    const hMenu = renderHook(() => usePetPresetMenu());
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    hMenu.unmount();
    await act(async () => {
      statusDef.resolve({ running: 'bad' });
      await Promise.resolve();
    });

    invokeMock.mockImplementation((cmd: string, args?: { id?: string }) => {
      if (cmd === 'get_client_settings') return Promise.resolve(settingsPayload);
      if (args?.id === '11111111-1111-4111-8111-111111111111') {
        return Promise.resolve({ running: true, pid: 7, recovered: true });
      }
      return Promise.resolve({ running: 'not-bool' });
    });
    const hMenu2 = renderHook(() => usePetPresetMenu());
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(hMenu2.result.current.kind).toBe('submenu');

    const stopSpy = vi.fn();
    const listenDef = deferred<() => void>();
    listenMock.mockReturnValueOnce(listenDef.promise);
    const onInfo = vi.fn();
    const onError = vi.fn();
    const hFbDesktop = renderHook(() => usePetPresetFeedback(onInfo, onError));
    hFbDesktop.unmount();
    await act(async () => {
      listenDef.resolve(stopSpy);
      await Promise.resolve();
    });
    expect(stopSpy).toHaveBeenCalledTimes(1);

    isPetDesktopMock.mockReturnValue(false);
    const hFbWeb = renderHook(() => usePetPresetFeedback(onInfo, onError));
    window.dispatchEvent(new Event(PET_PRESET_FEEDBACK_EVENT));
    window.dispatchEvent(new CustomEvent(PET_PRESET_FEEDBACK_EVENT, { detail: 'invalid' }));
    expect(onInfo).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
    hFbWeb.unmount();
  });
});
