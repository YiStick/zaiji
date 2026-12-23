// @vitest-environment jsdom
/** @file 覆盖 useMultiLaunch 与 useWindowLayout 的配置变更、目录校验、排列/调整/移动异常分支。 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useMultiLaunch } from '../../src/features/multi-launch/hooks/useMultiLaunch';
import { useWindowLayout } from '../../src/features/multi-launch/hooks/useWindowLayout';
import type { LayoutMonitor } from '../../src/features/multi-launch/model/layout-types';

const mocks = vi.hoisted(() => ({
  invoke: vi.fn<(cmd: string, args?: Record<string, unknown>) => Promise<unknown>>(),
  openDialog: vi.fn(),
}));
vi.mock('@tauri-apps/api/core', () => ({ invoke: mocks.invoke }));
vi.mock('@tauri-apps/api/event', () => ({ listen: vi.fn(async () => () => {}) }));
vi.mock('@tauri-apps/plugin-dialog', () => ({
  open: (...args: unknown[]) => mocks.openDialog(...args),
}));

const monitor: LayoutMonitor = {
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

describe('useMultiLaunch 窗口增删改、绑定校验与目录选择', () => {
  beforeEach(() => {
    localStorage.clear();
    mocks.invoke.mockReset();
    mocks.openDialog.mockReset();
    mocks.invoke.mockImplementation(async (cmd) => {
      if (cmd === 'instance_status') return { pid: null, running: false };
      return undefined;
    });
  });

  it('覆盖新增数量校验、账号重复绑定拦截、坐标更新、勾选与目录验证', async () => {
    const { result } = renderHook(() => useMultiLaunch());
    const [first, second] = result.current.saved.profiles;
    await waitFor(() => expect(result.current.states[first.id]?.running).toBe(false));

    act(() => result.current.add(0));
    expect(result.current.error).toBe('新增数量请输入 1 到 50。');

    act(() => result.current.add(1));
    expect(result.current.saved.profiles).toHaveLength(3);

    const accId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    act(() => result.current.update(first.id, { accountId: accId }));
    expect(result.current.saved.profiles[0]?.accountId).toBe(accId);

    act(() => result.current.update(second.id, { accountId: accId }));
    expect(result.current.error).toBe('该账号已绑定其他窗口，请先解除原绑定。');

    act(() => {
      result.current.updatePositions([{ id: first.id, x: 120, y: 80 }]);
      result.current.select(first.id, false);
      result.current.select(null, true);
      result.current.setHighDpi(false);
      result.current.dismissMessage();
    });
    expect(result.current.saved.profiles[0]).toMatchObject({ x: 120, y: 80, selected: true });

    const thirdId = result.current.saved.profiles[2].id;
    act(() => result.current.remove(thirdId));
    expect(result.current.saved.profiles).toHaveLength(2);

    mocks.openDialog.mockResolvedValueOnce(null);
    await act(async () => {
      await result.current.chooseRoot();
    });
    expect(result.current.saved.root).toBe('');

    mocks.openDialog.mockResolvedValueOnce('D:\\Onmyoji');
    await act(async () => {
      await result.current.chooseRoot();
    });
    expect(mocks.invoke).toHaveBeenCalledWith('validate_game_root', { root: 'D:\\Onmyoji' });
    expect(result.current.saved.root).toBe('D:\\Onmyoji');

    await act(async () => {
      await result.current.close([], true);
    });
    expect(result.current.message).toBe('当前没有运行中的窗口。');

    mocks.invoke.mockRejectedValueOnce(new Error('kill blocked'));
    await act(async () => {
      await result.current.close([first.id], true);
    });
    expect(result.current.message).toBe('未能关闭窗口，请查看错误详情。');
    expect(result.current.error).toBe('1 个窗口关闭失败：Error: kill blocked');
  });
});

describe('useWindowLayout 排列模式、单窗调整尺寸与手动移动异常分支', () => {
  beforeEach(() => {
    localStorage.clear();
    mocks.invoke.mockReset();
  });

  it('覆盖无可用显示器报错、custom/cascade 排列、resize 空结果与 move 成功/失败', async () => {
    mocks.invoke.mockImplementation(async (cmd) => {
      if (cmd === 'list_layout_monitors') return [];
      return undefined;
    });
    const { result: noScreen } = renderHook(() => useWindowLayout());
    await waitFor(() => expect(noScreen.current.screens.monitors).toEqual([]));
    await act(async () => {
      expect(await noScreen.current.arrange([], [])).toBe(false);
      expect(await noScreen.current.move('id', 0, 0, [])).toEqual({ moved: false, positions: [] });
    });
    expect(noScreen.current.message).toContain('请先选择可用显示器');

    mocks.invoke.mockImplementation(async (cmd) => {
      if (cmd === 'list_layout_monitors') return [monitor];
      if (cmd === 'arrange_instances') return 2;
      if (cmd === 'resize_instance') return null;
      if (cmd === 'move_instance') return { moved: true, positions: [] };
      return undefined;
    });
    const { result } = renderHook(() => useWindowLayout());
    await waitFor(() => expect(result.current.screens.monitor?.id).toBe(monitor.id));

    const profile = {
      id: '11111111-1111-4111-8111-111111111111',
      selected: true,
      title: '1',
      width: 960,
      height: 540,
      x: 0,
      y: 0,
    };
    act(() => result.current.setLayout({ mode: 'custom', columns: 2, gap: 10, margin: 10 }));
    await act(async () => {
      expect(await result.current.arrange([profile], [profile])).toBe(true);
    });
    expect(result.current.message).toBe('已排列 2 个窗口。');

    act(() => result.current.setLayout((prev) => ({ ...prev, mode: 'cascade' })));
    await act(async () => {
      await result.current.resize(profile);
    });
    expect(result.current.message).toBe('窗口尚未出现，请稍后重试。');

    await act(async () => {
      const outcome = await result.current.move(profile.id, 10, 20, []);
      expect(outcome.moved).toBe(true);
    });
    expect(result.current.message).toBe('窗口位置和相邻接缝已更新。');

    mocks.invoke
      .mockRejectedValueOnce(new Error('resize boom'))
      .mockRejectedValueOnce(new Error('move boom'));
    await act(async () => {
      await result.current.resize(profile);
    });
    expect(result.current.message).toContain('调整失败');
    await act(async () => {
      const outcome = await result.current.move(profile.id, 10, 20, []);
      expect(outcome.moved).toBe(false);
    });
    expect(result.current.message).toContain('移动失败');
  });
});
