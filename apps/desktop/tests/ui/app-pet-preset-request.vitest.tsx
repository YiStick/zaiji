// @vitest-environment jsdom
/** @file 覆盖按需加载版 usePetPresetRequest 网页/桌面委托启停、忙碌拦截与实时复核强关兜底分支。 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePetPresetRequest } from '../../src/app/usePetPresetRequest';
import {
  PET_PRESET_ACTION_EVENT,
  PET_PRESET_FEEDBACK_EVENT,
  runPetPresetAction,
} from '../../src/features/desktop-pet/services/pet-menu-actions';
import type { MultiPreset } from '../../src/features/multi-launch/model/preset-types';
import type { PresetActionContext } from '../../src/features/multi-launch/services/preset-actions';

/** 隔离 Tauri 命令、事件监听与原生启动器，精确覆盖主窗按需委托逻辑。 */
const mocks = vi.hoisted(() => ({
  invoke: vi.fn<(cmd: string, args?: Record<string, unknown>) => Promise<unknown>>(),
  listeners: new Map<string, (event: { payload: unknown }) => void>(),
  launchBehavior: {
    message: '',
    error: '',
    pending: null as Promise<void> | null,
  },
  executePresetLaunch: vi.fn<(preset: MultiPreset, ctx: PresetActionContext) => Promise<void>>(),
}));
vi.mock('@tauri-apps/api/core', () => ({ invoke: mocks.invoke }));
vi.mock('@tauri-apps/api/event', () => ({
  listen: vi.fn(async (name: string, cb: (event: { payload: unknown }) => void) => {
    mocks.listeners.set(name, cb);
    return () => {
      mocks.listeners.delete(name);
    };
  }),
}));
vi.mock('../../src/features/multi-launch/services/preset-actions', () => ({
  executePresetLaunch: (preset: MultiPreset, ctx: PresetActionContext) =>
    mocks.executePresetLaunch(preset, ctx),
}));

const profile1 = {
  id: '11111111-1111-4111-8111-111111111111',
  selected: true,
  title: '大号',
  width: 960,
  height: 540,
  x: 0,
  y: 0,
};
const presetFixture: MultiPreset = {
  id: 'preset-huntu',
  name: '魂土单开',
  pinned: true,
  updatedAt: 500,
  monitorId: '',
  layout: { mode: 'grid', columns: 1, gap: 0, margin: 0 },
  profiles: [profile1],
};

describe('usePetPresetRequest 静默委托与兜底关闭分支', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem(
      'pinganchong-multi-v1',
      JSON.stringify({ root: 'D:\\Onmyoji', profiles: [profile1] }),
    );
    localStorage.setItem(
      'zaiji-multi-presets-v1',
      JSON.stringify({ version: 1, activeId: 'preset-huntu', presets: [presetFixture] }),
    );
    mocks.invoke.mockReset();
    mocks.listeners.clear();
    mocks.launchBehavior.message = '';
    mocks.launchBehavior.error = '';
    mocks.launchBehavior.pending = null;
    mocks.executePresetLaunch.mockReset().mockImplementation(async (_preset, ctx) => {
      if (mocks.launchBehavior.pending) await mocks.launchBehavior.pending;
      if (mocks.launchBehavior.error) ctx.setError(mocks.launchBehavior.error);
      if (mocks.launchBehavior.message) ctx.setMessage(mocks.launchBehavior.message);
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('网页模式下忽略非法载荷、处理忙碌拦截、启动与空运行关闭反馈', async () => {
    const received: Array<{ level: string; message: string }> = [];
    const onFeedback = (event: Event) => {
      if (event instanceof CustomEvent) received.push(event.detail);
    };
    window.addEventListener(PET_PRESET_FEEDBACK_EVENT, onFeedback);
    renderHook(() => usePetPresetRequest([], true));

    await act(async () => {
      window.dispatchEvent(
        new CustomEvent(PET_PRESET_ACTION_EVENT, { detail: { action: 'bad', presetId: '' } }),
      );
      window.dispatchEvent(new CustomEvent(PET_PRESET_ACTION_EVENT, { detail: null }));
    });
    expect(received).toHaveLength(0);

    let finishPending!: () => void;
    mocks.launchBehavior.pending = new Promise<void>((resolve) => {
      finishPending = resolve;
    });
    await act(async () => {
      await runPetPresetAction('start', 'preset-huntu');
      await runPetPresetAction('start', 'preset-huntu');
    });
    expect(received).toContainEqual({ level: 'info', message: '多开任务正在执行中，请稍候。' });
    await act(async () => {
      finishPending();
      await Promise.resolve();
    });
    mocks.launchBehavior.pending = null;

    mocks.launchBehavior.message = '窗口已启动并排列。';
    await act(async () => {
      await runPetPresetAction('start', 'missing-id-fallback');
    });
    await waitFor(() =>
      expect(received).toContainEqual({ level: 'info', message: '窗口已启动并排列。' }),
    );
    expect(mocks.executePresetLaunch).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'preset-huntu' }),
      expect.any(Object),
    );

    mocks.launchBehavior.message = '';
    mocks.launchBehavior.error = '目录未配置';
    await act(async () => {
      await runPetPresetAction('start', 'preset-huntu');
    });
    await waitFor(() => expect(received).toContainEqual({ level: 'error', message: '目录未配置' }));

    await act(async () => {
      await runPetPresetAction('close', 'preset-huntu');
    });
    await waitFor(() =>
      expect(received.at(-1)).toEqual({
        level: 'info',
        message: '「魂土单开」当前没有运行中的窗口。',
      }),
    );
    window.removeEventListener(PET_PRESET_FEEDBACK_EVENT, onFeedback);
  });

  it('桌面端在轮询未追上时实时核验并强制关闭，覆盖成功、异常与无运行窗口', async () => {
    vi.stubGlobal('__TAURI_INTERNALS__', {});
    mocks.invoke.mockImplementation(async (cmd) => {
      if (cmd === 'get_launch_workload') return false;
      if (cmd === 'instance_status') return { pid: 3001, running: true };
      return undefined;
    });

    const { unmount } = renderHook(() => usePetPresetRequest([], true));
    await waitFor(() => expect(mocks.listeners.has(PET_PRESET_ACTION_EVENT)).toBe(true));

    const emitClose = () =>
      act(async () => {
        mocks.listeners.get(PET_PRESET_ACTION_EVENT)?.({
          payload: { action: 'close', presetId: 'preset-huntu' },
        });
      });

    await emitClose();
    await waitFor(() =>
      expect(mocks.invoke).toHaveBeenCalledWith('notify_pet_preset_feedback', {
        level: 'info',
        message: '已关闭「魂土单开」的 1 个窗口。',
      }),
    );

    mocks.invoke.mockImplementation(async (cmd) => {
      if (cmd === 'get_launch_workload') return false;
      if (cmd === 'instance_status') return { pid: 3001, running: true };
      if (cmd === 'force_close_instance') throw new Error('kill failed');
      return undefined;
    });
    await emitClose();
    await waitFor(() =>
      expect(mocks.invoke).toHaveBeenCalledWith('notify_pet_preset_feedback', {
        level: 'error',
        message: '关闭失败：Error: kill failed',
      }),
    );

    mocks.invoke.mockImplementation(async (cmd) => {
      if (cmd === 'get_launch_workload') return false;
      if (cmd === 'instance_status') throw new Error('probe down');
      return undefined;
    });
    await emitClose();
    await waitFor(() =>
      expect(mocks.invoke).toHaveBeenCalledWith('notify_pet_preset_feedback', {
        level: 'info',
        message: '「魂土单开」当前没有运行中的窗口。',
      }),
    );
    unmount();
  });
});
