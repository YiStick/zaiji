// @vitest-environment jsdom
/** @file 覆盖 usePresetRuntime 运行控制器与 preset-store 仓库增删改查边界。 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { usePresetRuntime } from '../../src/features/multi-launch/hooks/usePresetRuntime';
import type { LayoutMonitor } from '../../src/features/multi-launch/model/layout-types';
import type { MultiPreset } from '../../src/features/multi-launch/model/preset-types';
import {
  createPreset,
  deletePreset,
  duplicatePreset,
  renamePreset,
  selectPreset,
  writeSharedGameRoot,
} from '../../src/features/multi-launch/services/preset-store';

const mocks = vi.hoisted(() => ({
  invoke: vi.fn<(cmd: string, args?: Record<string, unknown>) => Promise<unknown>>(),
  launchBatch: vi.fn(),
}));
vi.mock('@tauri-apps/api/core', () => ({ invoke: mocks.invoke }));
vi.mock('@tauri-apps/api/event', () => ({ listen: vi.fn(async () => () => {}) }));
vi.mock('../../src/features/multi-launch/services/batch-launch', () => ({
  launchBatch: (...args: unknown[]) => mocks.launchBatch(...args),
}));

const monitorPrimary: LayoutMonitor = {
  id: '\\\\.\\DISPLAY1',
  primary: true,
  screen_left: 0,
  screen_top: 0,
  screen_width: 1920,
  screen_height: 1080,
  left: 0,
  top: 0,
  width: 1920,
  height: 1040,
};
const profile1 = {
  id: '11111111-1111-4111-8111-111111111111',
  selected: true,
  title: '大号',
  width: 960,
  height: 540,
  x: 0,
  y: 0,
};
const profile2 = {
  id: '22222222-2222-4222-8222-222222222222',
  selected: true,
  title: '小号',
  width: 960,
  height: 540,
  x: 960,
  y: 0,
};
const basePreset: MultiPreset = {
  id: 'preset-main',
  name: '魂土双开',
  pinned: true,
  updatedAt: 100,
  monitorId: '',
  layout: { mode: 'grid', columns: 2, gap: 4, margin: 4 },
  profiles: [profile1, profile2],
};

describe('usePresetRuntime 轮询、自动标题与启停编排', () => {
  beforeEach(() => {
    localStorage.clear();
    mocks.invoke.mockReset();
    mocks.launchBatch.mockReset();
    writeSharedGameRoot('D:\\Onmyoji');
  });

  it('轮询运行态同步自动标题，覆盖 launchPreset / arrangePreset / closePreset / dismissMessage', async () => {
    mocks.invoke.mockImplementation(async (cmd, args) => {
      if (cmd === 'list_layout_monitors') return [monitorPrimary];
      if (cmd === 'instance_status') {
        if (args?.id === profile1.id) return { pid: 88, running: true };
        throw new Error('query failed');
      }
      if (cmd === 'set_instance_title') return true;
      if (cmd === 'arrange_instances') return 1;
      if (cmd === 'force_close_instance') return undefined;
      return undefined;
    });
    mocks.launchBatch.mockResolvedValue(undefined);

    const { result } = renderHook(() => usePresetRuntime([basePreset]));
    await waitFor(() => expect(result.current.states[profile1.id]?.running).toBe(true));
    expect(mocks.invoke).toHaveBeenCalledWith(
      'set_instance_title',
      expect.objectContaining({ id: profile1.id }),
    );

    await act(async () => {
      await result.current.launchPreset(basePreset);
    });
    expect(mocks.launchBatch).toHaveBeenCalledOnce();

    await act(async () => {
      expect(await result.current.arrangePreset(basePreset)).toBe(true);
    });
    expect(result.current.message).toContain('已按「魂土双开」排列 1 个窗口');

    act(() => result.current.dismissMessage());
    expect(result.current.message).toBe('');

    await act(async () => {
      await result.current.closePreset(basePreset, true);
    });
    expect(mocks.invoke).toHaveBeenCalledWith('force_close_instance', { id: profile1.id });
    expect(result.current.message).toBe('已关闭「魂土双开」的 1 个窗口。');
  });

  it('dismissMessage 在轮询期间保持引用稳定，关闭无运行窗与全失败均输出清晰提示', async () => {
    mocks.invoke.mockImplementation(async (cmd, args) => {
      if (cmd === 'list_layout_monitors') return [monitorPrimary];
      if (cmd === 'instance_status') return { pid: null, running: false };
      if (cmd === 'force_close_instance') throw new Error(`deny ${String(args?.id)}`);
      return undefined;
    });
    const { result, rerender } = renderHook(() => usePresetRuntime([basePreset]));
    await waitFor(() => expect(result.current.states[profile1.id]?.running).toBe(false));
    /** firstDismiss 记录首次渲染回调引用，验证重渲染后保持同一引用。 */
    const firstDismiss = result.current.dismissMessage;
    rerender();
    expect(result.current.dismissMessage).toBe(firstDismiss);

    await act(async () => {
      await result.current.closePreset(basePreset, true);
    });
    expect(result.current.message).toBe('「魂土双开」当前没有运行中的窗口。');
    expect(result.current.error).toBe('');

    mocks.invoke.mockImplementation(async (cmd, args) => {
      if (cmd === 'list_layout_monitors') return [monitorPrimary];
      if (cmd === 'instance_status') return { pid: 88, running: args?.id === profile1.id };
      if (cmd === 'set_instance_title') return true;
      if (cmd === 'force_close_instance') throw new Error('permission denied');
      return undefined;
    });
    const { result: failResult } = renderHook(() => usePresetRuntime([basePreset]));
    await waitFor(() => expect(failResult.current.states[profile1.id]?.running).toBe(true));
    await act(async () => {
      await failResult.current.closePreset(basePreset, true);
    });
    expect(failResult.current.message).toBe('「魂土双开」未能关闭窗口，请查看错误详情。');
    expect(failResult.current.error).toBe('1 个窗口关闭失败：Error: permission denied');
  });
});

describe('preset-store 异常校验与边界保护', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('覆盖空名称拦截、复制不存在方案返回空及至少保留 1 套保护', () => {
    expect(() => createPreset({ name: '   ' })).toThrow('请输入方案名称');
    expect(duplicatePreset('non-existent')).toBeNull();
    expect(deletePreset('preset-default')).toBe(false);
    const created = createPreset({ name: '超鬼王', description: '双开' });
    expect(() => renamePreset(created.id, '   ')).toThrow('请输入方案名称');
    renamePreset(created.id, '超鬼王2', '');
    selectPreset('missing');
    expect(deletePreset('missing')).toBe(false);
    expect(deletePreset(created.id)).toBe(true);
  });
});
