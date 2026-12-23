// @vitest-environment jsdom
/** @file 覆盖 WindowList 筛选分页、window-frames 装饰校验与 useLaunchActions 单窗/关闭分支。 */
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WindowList } from '../../src/features/multi-launch/components/WindowList';
import { useLaunchActions } from '../../src/features/multi-launch/hooks/useLaunchActions';
import {
  estimateMonitorFrame,
  framedProfiles,
  isWindowGeometry,
  rememberWindowFrames,
  windowFrameHints,
} from '../../src/features/multi-launch/model/window-frames';
import type { WindowProfile } from '../../src/features/multi-launch/model/window-types';
import { selectChoiceOption } from './ui-test-helpers';

const mocks = vi.hoisted(() => ({
  invoke: vi.fn<(cmd: string, args?: Record<string, unknown>) => Promise<unknown>>(),
  initializeSingleWindow: vi.fn(),
}));
vi.mock('@tauri-apps/api/core', () => ({
  invoke: mocks.invoke,
  Channel: class MockChannel {
    onmessage?: (value: unknown) => void;
  },
}));
vi.mock('../../src/features/multi-launch/services/initialize-single-window', () => ({
  initializeSingleWindow: (...args: unknown[]) => mocks.initializeSingleWindow(...args),
}));

const p1: WindowProfile = {
  id: '11111111-1111-4111-8111-111111111111',
  selected: true,
  title: '晴明大号',
  width: 960,
  height: 540,
  x: 0,
  y: 0,
};
const p2: WindowProfile = {
  id: '22222222-2222-4222-8222-222222222222',
  selected: false,
  title: '神乐小号',
  width: 960,
  height: 540,
  x: 0,
  y: 0,
};

describe('WindowList 搜索、状态筛选、新增与重置', () => {
  it('覆盖空列表、按名称/状态筛选、无匹配重置与新增边界', () => {
    const onAdd = vi.fn();
    const { rerender } = render(
      <WindowList
        profiles={[]}
        states={{}}
        busy={false}
        onAdd={onAdd}
        toolbar={<div>toolbar</div>}
        renderWindow={(p) => <div key={p.id}>{p.title}</div>}
      />,
    );
    expect(screen.getByText('添加第一个游戏窗口')).toBeTruthy();

    rerender(
      <WindowList
        profiles={[p1, p2]}
        states={{
          [p1.id]: { pid: 100, running: true },
          [p2.id]: { pid: null, running: false },
        }}
        busy={false}
        onAdd={onAdd}
        toolbar={<div>toolbar</div>}
        renderWindow={(p) => <div key={p.id}>{p.title}</div>}
      />,
    );

    fireEvent.change(screen.getByLabelText('查找窗口'), { target: { value: '不存在' } });
    expect(screen.getByText('没有匹配的窗口')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '显示全部窗口' }));
    expect(screen.getByText('晴明大号')).toBeTruthy();

    selectChoiceOption('运行状态', '运行中');
    expect(screen.queryByText('神乐小号')).toBeNull();
    selectChoiceOption('运行状态', '未运行');
    expect(screen.getByText('神乐小号')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('新增数量'), { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: '新增窗口' }));
    fireEvent.change(screen.getByLabelText('新增数量'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: '新增窗口' }));
    expect(onAdd).toHaveBeenCalledWith(2);
  });
});

describe('window-frames 几何校验与估算边界', () => {
  it('拒绝非法几何、记住同屏装饰并按分辨率估算标题栏', () => {
    const baseGeom = {
      id: p1.id,
      monitor_id: 'M1',
      left: 0,
      top: 0,
      width: 976,
      height: 579,
      client_width: 960,
      client_height: 540,
      border_left: 8,
      border_right: 8,
      border_top: 0,
      border_bottom: 8,
    };
    expect(isWindowGeometry(null)).toBe(false);
    expect(isWindowGeometry({ ...baseGeom, id: '' })).toBe(false);
    expect(isWindowGeometry({ ...baseGeom, monitor_id: 1 })).toBe(false);
    expect(isWindowGeometry({ ...baseGeom, border_left: 1.5 })).toBe(false);
    expect(isWindowGeometry({ ...baseGeom, client_width: 0 })).toBe(false);
    expect(isWindowGeometry({ ...baseGeom, width: 99999 })).toBe(false);
    expect(isWindowGeometry({ ...baseGeom, width: 900 })).toBe(false);
    expect(isWindowGeometry({ ...baseGeom, border_left: 16, border_right: 16 })).toBe(false);
    expect(isWindowGeometry({ ...baseGeom, border_top: 100, border_bottom: 100 })).toBe(false);
    expect(isWindowGeometry(baseGeom)).toBe(true);

    const frames = rememberWindowFrames([], [baseGeom]);
    const hints = windowFrameHints([p1, p2], frames, 'M1');
    expect(hints[p2.id]?.extraHeight).toBe(39);
    expect(estimateMonitorFrame({ screen_width: 3840, screen_height: 2160 }).extraHeight).toBe(48);
    expect(estimateMonitorFrame({ screen_width: 2560, screen_height: 1440 }).extraHeight).toBe(40);
    expect(framedProfiles([p1], {}, {}, undefined)[0]).toEqual(p1);
    expect(framedProfiles([p1], hints, {}, undefined)[0]?.width).toBe(976);
  });
});

describe('useLaunchActions 单窗启动与关闭分支', () => {
  beforeEach(() => {
    mocks.invoke.mockReset();
    mocks.initializeSingleWindow.mockReset();
  });

  it('覆盖未配目录、已在运行、更新重开、异常进程、尺寸/排列提示与关闭失败', async () => {
    const setError = vi.fn();
    const setMessage = vi.fn();
    const setBusy = vi.fn();
    const setStates = vi.fn();
    const makeOpts = (root: string, onWindowReady?: () => Promise<boolean>) => ({
      saved: { root, profiles: [p1, p2] },
      highDpi: true,
      sized: { current: {} },
      initializing: { current: new Set<string>() },
      setStates,
      setError,
      setBusy,
      setMessage,
      onWindowReady,
      accounts: [],
    });

    const { result: noRoot } = renderHook(() => useLaunchActions(makeOpts('')));
    await act(async () => noRoot.current.start(p1));
    expect(setError).toHaveBeenCalledWith('请选择游戏根目录。');

    const { result } = renderHook(() => useLaunchActions(makeOpts('D:\\YYS', async () => false)));
    mocks.invoke.mockResolvedValueOnce({ pid: 99, running: true });
    await act(async () => result.current.start(p1));
    expect(setMessage).toHaveBeenCalledWith('窗口已在运行，无需启动。');

    mocks.invoke
      .mockResolvedValueOnce({ pid: null, running: false })
      .mockResolvedValueOnce({ restartRequired: true });
    await act(async () => result.current.start(p2));
    expect(setMessage).toHaveBeenCalledWith(expect.stringContaining('游戏更新已完成'), true);

    mocks.invoke
      .mockResolvedValueOnce({ pid: null, running: false })
      .mockResolvedValueOnce('invalid-pid');
    await act(async () => result.current.start(p1));
    expect(setError).toHaveBeenCalledWith(expect.stringContaining('未获取到游戏进程'));

    mocks.invoke.mockResolvedValueOnce({ pid: null, running: false }).mockResolvedValueOnce(5001);
    mocks.initializeSingleWindow.mockResolvedValueOnce({
      visible: true,
      ready: false,
      error: 'size miss',
    });
    await act(async () => result.current.start(p1));
    expect(setMessage).toHaveBeenCalledWith('窗口已启动，自动排列未完成，请查看排列区域提示。');

    mocks.invoke.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('close err'));
    await act(async () => result.current.close([p1.id, p2.id], false));
    expect(setError).toHaveBeenCalledWith('1 个窗口关闭失败：Error: close err');
  });
});
