/** @file 验证多显示器选择与交互画布拖动触发实际窗口移动。 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MultiLaunchPage } from '../../src/features/multi-launch/MultiLaunchPage';
import { initializeLayout } from './multi-layout-fixture';

/** 桌面桥接模拟，提供位于主屏左侧的副屏。 */
const bridge = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({
  invoke: (command: string, args?: unknown) =>
    command === 'list_multi_accounts' ? Promise.resolve([]) : bridge.invoke(command, args),
}));
vi.mock('@tauri-apps/plugin-dialog', () => ({ open: vi.fn() }));

describe('多显示器窗口排列', () => {
  beforeEach(() => initializeLayout(bridge));

  it('在网格预览中拖动会切换到自定义并移动选中的运行窗口', async () => {
    vi.stubGlobal('PointerEvent', MouseEvent);
    try {
      render(<MultiLaunchPage />);
      const stage = await screen.findByRole('region', { name: '显示器窗口排列预览' });
      const workArea = stage.querySelector('[data-monitor-work-area="true"]')!;
      vi.spyOn(workArea, 'getBoundingClientRect').mockReturnValue({
        left: 0,
        top: 0,
        width: 384,
        height: 208.8,
        right: 384,
        bottom: 208.8,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      });
      const tile = stage.querySelector('button[data-tile-id]');
      if (!tile) throw new Error('缺少窗口预览');
      Object.defineProperty(tile, 'setPointerCapture', { value: vi.fn() });
      fireEvent.pointerDown(tile, { clientX: 10, clientY: 10, pointerId: 1 });
      fireEvent.pointerMove(tile, { clientX: 60, clientY: 30, pointerId: 1 });
      fireEvent.pointerUp(tile, { clientX: 60, clientY: 30, pointerId: 1 });
      await waitFor(() =>
        expect(bridge.invoke).toHaveBeenCalledWith('move_instance', {
          id: '11111111-1111-4111-8111-111111111111',
          monitorId: 'screen-main',
          x: 500,
          y: 200,
          snapIds: ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222'],
        }),
      );
      expect((screen.getByRole('radio', { name: '自定义坐标' }) as HTMLInputElement).checked).toBe(
        true,
      );
      const saved = JSON.parse(localStorage.getItem('pinganchong-multi-v1') ?? '{}') as {
        profiles: Array<{ x: number; y: number }>;
      };
      expect(saved.profiles.map((profile) => [profile.x, profile.y])).toEqual([
        [500, 200],
        [640, 0],
      ]);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
