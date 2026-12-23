/** @file 复现整齐网格排列、切回自定义再拖动的完整操作链路，保持两侧接缝相同。 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { Geometry } from '../../src/features/multi-launch/model/layout-types';
import { fitHorizontalEdges } from '../../src/features/multi-launch/model/window-edge-positions';
import { MultiLaunchPage } from '../../src/features/multi-launch/MultiLaunchPage';
import {
  loadWindowConfig,
  storageKey,
} from '../../src/features/multi-launch/services/window-config';

/** 模拟桌面桥接，只变更隔离测试内的窗口矩形，不操作真实游戏。 */
const bridge = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: bridge.invoke }));
vi.mock('@tauri-apps/plugin-dialog', () => ({ open: vi.fn() }));
/** 四个窗口使用稳定业务编号，先放在原自定义位置，再模拟网格排列。 */
const ids = [1, 2, 3, 4].map((index) => `${index}`.repeat(8) + '-1111-4111-8111-111111111111');

it('网格排列后立即刷新实测位置，切回自定义拖动中间窗仍保持均匀接缝', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('PointerEvent', MouseEvent);
  localStorage.clear();
  try {
    localStorage.setItem(
      storageKey,
      JSON.stringify({
        root: 'E:\\游戏',
        profiles: ids.map((id, index) => ({
          id,
          selected: true,
          title: `窗口 ${index + 1}`,
          width: 1280,
          height: 720,
          x: (index % 3) * 1280,
          y: 1321,
        })),
      }),
    );
    localStorage.setItem(
      'pinganchong-multi-layout-v1',
      JSON.stringify({ mode: 'custom', columns: 3, gap: 0, margin: 0 }),
    );
    /** geometry 是后端实测状态；窗口宽高始终保持不变。 */
    let geometry: Geometry[] = ids.map((id, index) => ({
      id,
      monitor_id: 'screen',
      left: (index % 3) * 1280,
      top: 1321,
      width: 1284,
      height: 767,
      client_width: 1280,
      client_height: 720,
      border_left: 2,
      border_right: 2,
      border_top: 2,
      border_bottom: 2,
    }));
    bridge.invoke.mockReset();
    bridge.invoke.mockImplementation(async (command: string, args?: Record<string, unknown>) => {
      if (command === 'list_multi_accounts') return [];
      if (command === 'audio_status') return { error: null };
      if (command === 'instance_status') return { pid: 123, running: true, recovered: true };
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
      if (command === 'list_instance_geometries') return geometry.map((item) => ({ ...item }));
      if (command === 'arrange_instances') {
        if (args?.mode === 'grid')
          geometry = geometry.map((item, index) => ({
            ...item,
            left: [-2, 1278, 2558, -2][index],
            top: index < 3 ? 0 : 763,
          }));
        return 4;
      }
      if (command === 'move_instance') {
        geometry = geometry.map((item) =>
          item.id === args?.id ? { ...item, left: Number(args?.x), top: Number(args?.y) } : item,
        );
        const planned = fitHorizontalEdges(
          geometry.map((item) => ({
            id: item.id,
            x: item.left,
            y: item.top,
            width: item.width,
            height: item.height,
            borderLeft: 2,
            borderRight: 2,
            borderTop: 2,
            borderBottom: 2,
          })),
          { width: 3840 },
        );
        geometry = geometry.map((item, index) => ({
          ...item,
          left: planned[index].x,
          top: planned[index].y,
        }));
        return { moved: true, positions: planned.map(({ id, x, y }) => ({ id, x, y })) };
      }
      return true;
    });
    render(<MultiLaunchPage />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    fireEvent.click(screen.getByRole('radio', { name: '整齐网格' }));
    fireEvent.click(screen.getByRole('button', { name: '排列勾选窗口' }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    /** 不等待两秒轮询，成功排列后预览就应立即显示最新网格（可见内容区剥离 2px DWM 边框后无缝贴合）。 */
    const stage = screen.getByRole('region', { name: '显示器窗口排列预览' });
    const tiles = stage.querySelectorAll<HTMLElement>('button[data-tile-id]');
    expect(parseFloat(tiles[1]?.style.left ?? '0')).toBeCloseTo((1280 / 3840) * 100, 2);
    expect(parseFloat(tiles[1]?.style.top ?? '0')).toBeCloseTo((2 / 2088) * 100, 2);
    fireEvent.click(screen.getByRole('radio', { name: '自定义坐标' }));
    /** 一比一工作区坐标映射精确模拟横向偏移1px及纵向移动200px。 */
    const workArea = stage.querySelector('[data-monitor-work-area="true"]')!;
    vi.spyOn(workArea, 'getBoundingClientRect').mockReturnValue({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: 3840,
      bottom: 2088,
      width: 3840,
      height: 2088,
      toJSON: () => ({}),
    });
    const middle = stage.querySelectorAll('button[data-tile-id]')[1];
    Object.defineProperty(middle, 'setPointerCapture', { value: vi.fn() });
    fireEvent.pointerDown(middle, { clientX: 1300, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(middle, { clientX: 1301, clientY: 300, pointerId: 1 });
    fireEvent.pointerUp(middle, { clientX: 1301, clientY: 300, pointerId: 1 });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(bridge.invoke).toHaveBeenCalledWith('move_instance', {
      id: ids[1],
      monitorId: 'screen',
      x: 1278,
      y: 200,
      snapIds: ids,
    });
    expect(loadWindowConfig().profiles[1]).toMatchObject({ x: 1278, y: 200 });
    const movedTile = stage.querySelector<HTMLElement>(`button[data-tile-id="${ids[1]}"]`);
    expect(parseFloat(movedTile?.style.top ?? '0')).toBeCloseTo((202 / 2088) * 100, 2);
    const previewTiles = stage.querySelectorAll('button[data-tile-id]');
    expect(previewTiles[previewTiles.length - 1]?.getAttribute('data-tile-id')).toBe(ids[1]);
    expect(geometry[0].left).toBe(-2);
    expect(geometry[2].left).toBe(2558);
    expect(geometry.every((item) => item.width === 1284 && item.height === 767)).toBe(true);
    expect(screen.queryByText('当前尺寸无法贴齐同排接缝，请调整窗口尺寸或位置。')).toBeNull();
  } finally {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});
