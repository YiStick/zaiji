/** @file 从真实页面回归六窗混合运行、全部关闭及重载后的占位和排列请求。 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { MultiLaunchPage } from '../../src/features/multi-launch/MultiLaunchPage';
import type { Geometry } from '../../src/features/multi-launch/model/layout-types';

/** 桌面替身仅核实测试内的状态，不创建或结束真实进程。 */
const bridge = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: bridge.invoke }));
vi.mock('@tauri-apps/plugin-dialog', () => ({ open: vi.fn() }));

it('未启动窗口补齐标题栏，全部关闭并重载后右列仍无空隙且文案保留客户区', async () => {
  vi.useFakeTimers();
  localStorage.clear();
  /** 配置复现三列两排，前两个窗口尚未启动。 */
  const profiles = Array.from({ length: 6 }, (_, index) => ({
    id: `${index + 1}`.repeat(8) + '-1111-4111-8111-111111111111',
    selected: true,
    title: `窗口 ${index + 1}`,
    width: 1280,
    height: 720,
    x: (index % 3) * 1280 - 2,
    y: 500 + Math.floor(index / 3) * 763,
  }));
  /** running 是替身中的实时进程集合，清空它模拟玩家关闭全部游戏。 */
  let running = new Set(profiles.slice(2).map((profile) => profile.id));
  localStorage.setItem('pinganchong-multi-v1', JSON.stringify({ root: 'E:\\游戏', profiles }));
  localStorage.setItem(
    'pinganchong-multi-layout-v1',
    JSON.stringify({ mode: 'custom', columns: 3, gap: 0, margin: 0 }),
  );
  bridge.invoke.mockReset();
  /** command 与 args 仅路由测试命令，返回模拟状态与物理几何，不调用系统。 */
  bridge.invoke.mockImplementation(async (command: string, args?: { id?: string }) => {
    if (command === 'list_multi_accounts') return [];
    if (command === 'audio_status') return { error: null };
    if (command === 'instance_status')
      return {
        pid: running.has(args?.id ?? '') ? 123 : null,
        running: running.has(args?.id ?? ''),
        recovered: true,
      };
    if (command === 'list_layout_monitors')
      return [
        {
          id: 'screen',
          primary: true,
          screen_left: 0,
          screen_top: 0,
          screen_width: 3840,
          screen_height: 2160,
          left: 0,
          top: 0,
          width: 3840,
          height: 2088,
        },
      ];
    if (command === 'list_instance_geometries')
      return profiles
        .filter((profile) => running.has(profile.id))
        .map((profile): Geometry => ({
          id: profile.id,
          monitor_id: 'screen',
          left: profile.x,
          top: profile.y,
          width: 1284,
          height: 767,
          client_width: 1280,
          client_height: 720,
          border_left: 2,
          border_right: 2,
          border_top: 2,
          border_bottom: 2,
        }));
    if (command === 'arrange_instances') return running.size;
    return true;
  });
  try {
    /** first 是首次挂载的真实页面，用于主动卸载后验证本机装饰缓存恢复。 */
    const first = render(<MultiLaunchPage />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    /** tiles 是当前预览的六个可见内容区瓦片（总高 767 剥离上下各 2px DWM 不可见边框后为 763 / 2088）；标签仍是用户设置的游戏画面。 */
    let tiles = screen
      .getByRole('region', { name: '显示器窗口排列预览' })
      .querySelectorAll<HTMLElement>('button[data-tile-id]');
    expect(tiles).toHaveLength(6);
    for (const tile of tiles) {
      expect(parseFloat(tile.style.height)).toBeCloseTo((763 / 2088) * 100, 2);
      expect(tile.style.boxSizing).toBe('border-box');
    }
    expect(screen.getAllByTitle(/窗口尺寸 1280 × 720（设定）/)).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: '排列勾选窗口' }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(bridge.invoke).toHaveBeenCalledWith(
      'arrange_instances',
      expect.objectContaining({
        windows: expect.arrayContaining([
          expect.objectContaining({ id: profiles[0].id, width: 1280, height: 720 }),
        ]),
        frameHints: expect.objectContaining({
          [profiles[0].id]: expect.objectContaining({ extraWidth: 4, extraHeight: 47 }),
        }),
      }),
    );
    running = new Set();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    expect(screen.getAllByTitle(/窗口尺寸 1280 × 720（设定）/)).toHaveLength(6);
    first.unmount();
    render(<MultiLaunchPage />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    tiles = screen
      .getByRole('region', { name: '显示器窗口排列预览' })
      .querySelectorAll<HTMLElement>('button[data-tile-id]');
    expect(tiles).toHaveLength(6);
    for (const tile of tiles) {
      expect(parseFloat(tile.style.height)).toBeCloseTo((763 / 2088) * 100, 2);
    }
    expect(parseFloat(tiles[5].style.top) - parseFloat(tiles[2].style.top)).toBeCloseTo(
      (763 / 2088) * 100,
      2,
    );
  } finally {
    vi.useRealTimers();
  }
});
