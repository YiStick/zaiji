/** @file 验证多显示器选择与预览拖动触发实际窗口移动。 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MultiLaunchPage } from '../../src/features/multi-launch/MultiLaunchPage';
import { snapWindow } from '../../src/features/multi-launch/model/snap-window';
import { initializeLayout } from './multi-layout-fixture';
import { getChoiceTrigger, waitForDialogClosed } from './ui-test-helpers';

/** 桌面桥接模拟，提供位于主屏左侧的副屏。 */
const bridge = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({
  invoke: (command: string, args?: unknown) =>
    command === 'list_multi_accounts' ? Promise.resolve([]) : bridge.invoke(command, args),
}));
vi.mock('@tauri-apps/plugin-dialog', () => ({ open: vi.fn() }));

describe('多显示器窗口排列', () => {
  beforeEach(() => initializeLayout(bridge));

  it('预览包含未运行的已勾选窗口时，排列使用相同的完整顺序', async () => {
    bridge.invoke.mockImplementation((command: string, args?: { id?: string }) => {
      if (command === 'list_layout_monitors')
        return Promise.resolve([
          {
            id: 'screen-main',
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
        ]);
      if (command === 'instance_status')
        return Promise.resolve({
          pid: args?.id?.startsWith('2222') ? 123 : null,
          running: Boolean(args?.id?.startsWith('2222')),
        });
      if (command === 'audio_status') return Promise.resolve({ error: null });
      return Promise.resolve(command === 'arrange_instances' ? 1 : true);
    });
    render(<MultiLaunchPage />);
    await waitFor(() =>
      expect(
        (screen.getByRole('button', { name: '排列勾选窗口' }) as HTMLButtonElement).disabled,
      ).toBe(false),
    );
    fireEvent.click(screen.getByRole('button', { name: '排列勾选窗口' }));
    await waitFor(() =>
      expect(bridge.invoke).toHaveBeenCalledWith(
        'arrange_instances',
        expect.objectContaining({
          windows: [
            expect.objectContaining({ id: '11111111-1111-4111-8111-111111111111' }),
            expect.objectContaining({ id: '22222222-2222-4222-8222-222222222222' }),
          ],
          activeIds: ['22222222-2222-4222-8222-222222222222'],
        }),
      ),
    );
  });

  it('预览采用运行窗口的实测可见尺寸，而非设定的外框尺寸', async () => {
    bridge.invoke.mockImplementation((command: string) => {
      if (command === 'list_layout_monitors')
        return Promise.resolve([
          {
            id: 'screen-main',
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
        ]);
      if (command === 'instance_status') return Promise.resolve({ pid: 123, running: true });
      if (command === 'list_instance_geometries')
        return Promise.resolve([
          {
            id: '11111111-1111-4111-8111-111111111111',
            left: 0,
            top: 0,
            width: 600,
            height: 340,
            client_width: 596,
            client_height: 300,
            border_left: 2,
            border_right: 2,
          },
          {
            id: '22222222-2222-4222-8222-222222222222',
            left: 650,
            top: 0,
            width: 600,
            height: 340,
            client_width: 596,
            client_height: 300,
            border_left: 2,
            border_right: 2,
          },
        ]);
      if (command === 'audio_status') return Promise.resolve({ error: null });
      return Promise.resolve(true);
    });
    render(<MultiLaunchPage />);
    const stage = await screen.findByRole('region', { name: '显示器窗口排列预览' });
    await waitFor(() => {
      const tiles = stage.querySelectorAll<HTMLElement>('button[data-tile-id]');
      expect(parseFloat(tiles[1]?.style.left ?? '0')).toBeCloseTo((652 / 3840) * 100, 2);
    });
    const tiles = stage.querySelectorAll<HTMLElement>('button[data-tile-id]');
    expect(parseFloat(tiles[0]?.style.width ?? '0')).toBeCloseTo((596 / 3840) * 100, 2);
    expect(stage.getAttribute('data-screen-width')).toBe('3840');
    expect(stage.querySelector('[data-actual-window]')).toBeNull();
    fireEvent.click(screen.getByLabelText('显示游戏实际位置'));
    const plannedTiles = stage.querySelectorAll<HTMLElement>('button[data-tile-id]');
    expect(parseFloat(plannedTiles[0]?.style.left ?? '0')).toBeCloseTo(0, 2);
    expect(parseFloat(plannedTiles[1]?.style.left ?? '0')).toBeCloseTo((596 / 3840) * 100, 2);
    expect(stage.querySelectorAll('[data-actual-window]')).toHaveLength(2);
    expect(screen.getAllByTitle(/ · 窗口运行中 · /)).toHaveLength(2);
  });

  it('靠近屏幕边缘或相邻窗口时吸附，距离太远时保持原位置', () => {
    const work = { width: 3840, height: 2088 };
    const first = { x: 0, y: 0, width: 1183, height: 711 };
    expect(snapWindow({ x: 1190, y: 8, width: 1183, height: 711 }, [first], work, 20, 20)).toEqual({
      x: 1183,
      y: 0,
    });
    expect(snapWindow({ x: 15, y: 1374, width: 1183, height: 711 }, [], work, 20, 20)).toEqual({
      x: 0,
      y: 1377,
    });
    expect(
      snapWindow({ x: 1400, y: 200, width: 1183, height: 711 }, [first], work, 20, 20),
    ).toEqual({ x: 1400, y: 200 });
    expect(
      snapWindow(
        { x: 1280, y: 0, width: 1284, height: 767, borderLeft: 2, borderRight: 2 },
        [{ x: 0, y: 0, width: 1284, height: 767, borderLeft: 2, borderRight: 2 }],
        work,
        20,
        20,
      ),
    ).toEqual({ x: 1280, y: 0 });
  });

  it('放大编辑使用同一布局并可关闭', async () => {
    render(<MultiLaunchPage />);
    await waitFor(() => expect(getChoiceTrigger('目标显示器').textContent).toContain('1 · 主屏'));
    fireEvent.click(screen.getByRole('button', { name: '放大编辑' }));
    expect(screen.getByRole('dialog', { name: '放大编辑排列' })).toBeTruthy();
    expect(screen.getAllByRole('region', { name: '显示器窗口排列预览' })).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: '完成' }));
    await waitForDialogClosed('dialog', '放大编辑排列');
  });
});
