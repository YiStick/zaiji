/** @file 补齐 pet-preset-executor 与 usePetPresetRequest 深度回调及错误分支。 */
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  invoke: vi.fn<(cmd: string, args?: Record<string, unknown>) => Promise<unknown>>(),
  listen: vi.fn(async () => () => {}),
  notifyFeedback: vi.fn<(...args: unknown[]) => Promise<void>>(async () => {}),
  launchHook: vi.fn(),
}));

vi.mock('@tauri-apps/api/core', () => ({ invoke: mocks.invoke }));
vi.mock('@tauri-apps/api/event', () => ({ listen: mocks.listen }));
vi.mock('../../src/features/desktop-pet/services/pet-menu-actions', async (orig) => ({
  ...(await orig<typeof import('../../src/features/desktop-pet/services/pet-menu-actions')>()),
  notifyPetPresetFeedback: (...args: unknown[]) => mocks.notifyFeedback(...args),
}));
vi.mock('../../src/features/multi-launch/services/preset-actions', () => ({
  executePresetLaunch: (...args: unknown[]) => mocks.launchHook(...args),
}));

import { usePetPresetRequest } from '../../src/app/usePetPresetRequest';
import { PET_PRESET_ACTION_EVENT } from '../../src/features/desktop-pet/services/pet-menu-actions';
import type { MultiPreset } from '../../src/features/multi-launch/model/preset-types';
import type { PresetActionContext } from '../../src/features/multi-launch/services/preset-actions';
import { executePetPresetRequest } from '../../src/features/multi-launch/services/pet-preset-executor';

const samplePreset: MultiPreset = {
  id: 'p1',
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
  ],
};

beforeEach(() => {
  localStorage.clear();
  mocks.invoke.mockReset();
  mocks.listen.mockReset().mockResolvedValue(() => {});
  mocks.notifyFeedback.mockReset().mockResolvedValue(undefined);
  mocks.launchHook.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('b95 pet-preset-executor 与 usePetPresetRequest 深度回调分支', () => {
  it('覆盖空选中探测、refreshMonitors 成功/非数组/失败、ctx 回调与执行异常分支', async () => {
    localStorage.setItem(
      'zaiji-multi-presets-v1',
      JSON.stringify({
        version: 1,
        activeId: 'p1',
        presets: [
          { ...samplePreset, id: 'p-empty', profiles: [] },
          { ...samplePreset, id: 'p1' },
        ],
      }),
    );
    mocks.invoke.mockImplementation(async (cmd) => {
      if (cmd === 'get_launch_workload') return false;
      if (cmd === 'instance_status') return null;
      return [];
    });
    const emptyClose = await executePetPresetRequest({
      action: 'close',
      presetId: 'p-empty',
      accounts: [],
      desktop: true,
      onProgress: vi.fn(),
    });
    expect(emptyClose.message).toContain('当前没有运行中的窗口');

    let monitorCalls = 0;
    mocks.invoke.mockImplementation(async (cmd) => {
      if (cmd === 'get_launch_workload') return false;
      if (cmd === 'instance_status') return null;
      if (cmd === 'list_layout_monitors') {
        monitorCalls += 1;
        if (monitorCalls === 1) return [{ id: 'm1', primary: true }];
        if (monitorCalls === 2) return 'not-array';
        throw new Error('monitor-fail');
      }
      return undefined;
    });
    mocks.launchHook.mockImplementation(async (_preset: MultiPreset, ctx: PresetActionContext) => {
      expect(await ctx.refreshMonitors()).toHaveLength(1);
      expect(await ctx.refreshMonitors()).toEqual([]);
      expect(await ctx.refreshMonitors()).toEqual([]);
      ctx.launching.begin(1);
      ctx.launching.update({ stage: 's' });
      ctx.launching.finish();
      ctx.setStates({ a: { pid: 1, running: true } });
      ctx.setStates((prev) => ({ ...prev, b: { pid: 2, running: true } }));
      ctx.setBusy('launch');
      ctx.setError((prev) => `${prev}执行报错`);
    });
    const startRes = await executePetPresetRequest({
      action: 'start',
      presetId: 'p1',
      accounts: [],
      desktop: true,
      onProgress: vi.fn(),
    });
    expect(startRes).toEqual({ level: 'error', message: '执行报错' });

    // usePetPresetRequest：反馈抛错静默忽略、动态执行抛错走 catch。
    mocks.notifyFeedback.mockRejectedValue(new Error('pet closed'));
    mocks.launchHook.mockRejectedValueOnce(new Error('boom'));
    const h = renderHook(() => usePetPresetRequest([], true));
    await act(async () => {
      window.dispatchEvent(
        new CustomEvent(PET_PRESET_ACTION_EVENT, { detail: { action: 'start', presetId: 'p1' } }),
      );
      for (let i = 0; i < 6; i += 1) await Promise.resolve();
    });
    expect(mocks.notifyFeedback).toHaveBeenCalledWith('error', expect.stringContaining('boom'));
    h.unmount();
  });
});
