/** @file 按六种顺序逐个拖动三窗，验证最后加入的窗口会收尾整排并回写全部真实坐标。 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { MultiLaunchPage } from '../../src/features/multi-launch/MultiLaunchPage';
import type { Geometry } from '../../src/features/multi-launch/model/layout-types';
import { fitHorizontalEdges } from '../../src/features/multi-launch/model/window-edge-positions';
import {
  loadWindowConfig,
  storageKey,
} from '../../src/features/multi-launch/services/window-config';

/** 只模拟隔离的桌面桥接，不操作用户真实游戏。 */
const bridge = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: bridge.invoke }));
vi.mock('@tauri-apps/plugin-dialog', () => ({ open: vi.fn() }));
/** 业务标识、实测完整窗口及六种拖动顺序。 */
const ids = [1, 2, 3, 4].map((number) => `${number}`.repeat(8) + '-1111-4111-8111-111111111111');
const orders = [
  [0, 1, 2],
  [0, 2, 1],
  [1, 0, 2],
  [1, 2, 0],
  [2, 0, 1],
  [2, 1, 0],
];

it.each(orders.map((order) => ({ label: order.join('→'), order })))(
  '逐窗拖动顺序 $label 最终接缝一致',
  async ({ order }) => {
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
            y: 0,
          })),
        }),
      );
      localStorage.setItem(
        'pinganchong-multi-layout-v1',
        JSON.stringify({ mode: 'grid', columns: 3, gap: 0, margin: 0 }),
      );
      let geometry: Geometry[] = ids.map((id, index) => ({
        id,
        monitor_id: 'screen',
        left: [-2, 1278, 2558, -2][index],
        top: index < 3 ? 0 : 763,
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
        if (command === 'arrange_instances') return 4;
        if (command === 'move_instance') {
          geometry = geometry.map((item) =>
            item.id === args?.id ? { ...item, left: Number(args?.x), top: Number(args?.y) } : item,
          );
          // 与原生共用案例校验过的贴边函数模拟松手后校正，故意让前端依赖回传坐标更新配置。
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
      fireEvent.click(screen.getByRole('button', { name: '排列勾选窗口' }));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });
      fireEvent.click(screen.getByRole('radio', { name: '自定义坐标' }));
      const stage = screen.getByRole('region', { name: '显示器窗口排列预览' });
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
      for (const index of order) {
        const current = geometry[index];
        const tile = stage.querySelector(`button[data-tile-id="${ids[index]}"]`)!;
        Object.defineProperty(tile, 'setPointerCapture', { value: vi.fn(), configurable: true });
        fireEvent.pointerDown(tile, {
          clientX: current.left + 100,
          clientY: current.top + 100,
          pointerId: 1,
        });
        fireEvent.pointerMove(tile, {
          clientX: [0, 1280, 2558][index] + 100,
          clientY: 1423,
          pointerId: 1,
        });
        fireEvent.pointerUp(tile, { pointerId: 1 });
        await act(async () => {
          await vi.advanceTimersByTimeAsync(0);
        });
      }
      expect(geometry.slice(0, 3).map((item) => [item.left, item.top])).toEqual([
        [-2, 1323],
        [1278, 1323],
        [2558, 1323],
      ]);
      expect(
        loadWindowConfig()
          .profiles.slice(0, 3)
          .map((item) => [item.x, item.y]),
      ).toEqual([
        [-2, 1323],
        [1278, 1323],
        [2558, 1323],
      ]);
      expect(geometry[3]).toMatchObject({ left: -2, top: 763 });
      expect(geometry.every((item) => item.width === 1284 && item.height === 767)).toBe(true);
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  },
);
