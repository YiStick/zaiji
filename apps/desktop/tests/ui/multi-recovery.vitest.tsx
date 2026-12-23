/** @file 验证重启恢复运行状态时不重复启动、不覆盖现有游戏尺寸和位置。 */
import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { MultiLaunchPage } from '../../src/features/multi-launch/MultiLaunchPage';
import { selectChoiceOption } from './ui-test-helpers';

/** 桌面桥接仅返回已恢复的游戏，不创建真实进程。 */
const bridge = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: bridge.invoke }));
vi.mock('@tauri-apps/plugin-dialog', () => ({ open: vi.fn() }));
/** 同一配置同时验证绑定与未绑定恢复，ID 不依赖角色或窗口标题。 */
const windowId = '11111111-1111-4111-8111-111111111111';

beforeEach(() => {
  localStorage.clear();
  bridge.invoke.mockReset();
  bridge.invoke.mockImplementation(async (command: string) => {
    if (command === 'instance_status') return { pid: 123, running: true, recovered: true };
    if (
      command === 'list_multi_accounts' ||
      command === 'list_layout_monitors' ||
      command === 'list_instance_geometries'
    )
      return [];
    if (command === 'audio_status') return { error: null };
    return true;
  });
});

it.each([false, true])('恢复可选绑定=%s 的旧窗口并保持当前布局', async (bound) => {
  localStorage.setItem(
    'pinganchong-multi-v1',
    JSON.stringify({
      root: 'E:\\游戏',
      profiles: [
        {
          id: windowId,
          selected: true,
          title: '原窗口',
          width: 1280,
          height: 720,
          x: 80,
          y: 60,
          ...(bound ? { accountId: '22222222-2222-4222-8222-222222222222' } : {}),
        },
      ],
    }),
  );
  render(<MultiLaunchPage />);
  await waitFor(() =>
    expect(
      (screen.getByRole('button', { name: '关闭勾选窗口' }) as HTMLButtonElement).disabled,
    ).toBe(false),
  );
  expect(screen.getByText('进程运行中')).toBeTruthy();
  expect((screen.getByRole('button', { name: '删除窗口' }) as HTMLButtonElement).disabled).toBe(
    true,
  );
  await waitFor(() =>
    expect(bridge.invoke).toHaveBeenCalledWith('list_instance_geometries', { ids: [windowId] }),
  );
  expect(bridge.invoke).not.toHaveBeenCalledWith('launch_instance', expect.anything());
  expect(bridge.invoke).not.toHaveBeenCalledWith('resize_instance', expect.anything());
  expect(bridge.invoke).not.toHaveBeenCalledWith('arrange_instances', expect.anything());
});

it('恢复失败明确报告，保留未知状态而非显示未运行', async () => {
  localStorage.setItem(
    'pinganchong-multi-v1',
    JSON.stringify({
      root: '',
      profiles: [{ id: windowId, selected: true, title: '', width: 1280, height: 720, x: 0, y: 0 }],
    }),
  );
  bridge.invoke.mockImplementation(async (command: string) => {
    if (command === 'instance_status') throw new Error('窗口进程记录损坏');
    if (command === 'audio_status') return { error: null };
    return [];
  });
  render(<MultiLaunchPage />);
  expect((await screen.findByRole('alert')).textContent).toContain('窗口进程记录损坏');
  expect(screen.queryByText('未运行', { selector: '.multi-state' })).toBeNull();
});

it('重启后按实际显示器和负坐标恢复预览，保留原排列方案', async () => {
  localStorage.setItem(
    'pinganchong-multi-v1',
    JSON.stringify({
      root: 'E:\\游戏',
      profiles: [
        { id: windowId, selected: true, title: '原窗口', width: 1280, height: 720, x: 0, y: 0 },
      ],
    }),
  );
  bridge.invoke.mockImplementation(async (command: string) => {
    if (command === 'instance_status') return { pid: 123, running: true, recovered: true };
    if (command === 'list_layout_monitors')
      return [
        {
          id: 'main',
          primary: true,
          screen_left: 0,
          screen_top: 0,
          screen_width: 1920,
          screen_height: 1080,
          left: 0,
          top: 0,
          width: 1920,
          height: 1040,
        },
        {
          id: 'left',
          primary: false,
          screen_left: -1920,
          screen_top: -1080,
          screen_width: 1920,
          screen_height: 1080,
          left: -1880,
          top: -1040,
          width: 1880,
          height: 1040,
        },
      ];
    if (command === 'list_instance_geometries')
      return [
        {
          id: windowId,
          monitor_id: 'left',
          left: -1800,
          top: -920,
          width: 642,
          height: 400,
          client_width: 640,
          client_height: 360,
          border_left: 1,
          border_right: 1,
        },
      ];
    if (command === 'audio_status') return { error: null };
    return [];
  });
  render(<MultiLaunchPage />);
  await screen.findByText('另有 1 个运行窗口位于其他显示器，可切换目标显示器查看。');
  const preview = screen.getByRole('region', { name: '显示器窗口排列预览' });
  expect(preview.querySelector('button[data-tile-id]')).toBeNull();
  selectChoiceOption('目标显示器', /2 · 1920×1080/);
  const actual = preview.querySelector<HTMLElement>('button[data-tile-id]');
  expect(parseFloat(actual?.style.left ?? '0')).toBeCloseTo((81 / 1880) * 100, 2);
  expect(parseFloat(actual?.style.top ?? '0')).toBeCloseTo((120 / 1040) * 100, 2);
  expect(parseFloat(actual?.style.width ?? '0')).toBeCloseTo((640 / 1880) * 100, 2);
  expect((screen.getByRole('radio', { name: '整齐网格' }) as HTMLInputElement).checked).toBe(true);
  expect(bridge.invoke).not.toHaveBeenCalledWith('resize_instance', expect.anything());
  expect(bridge.invoke).not.toHaveBeenCalledWith('move_instance', expect.anything());
  expect(bridge.invoke).not.toHaveBeenCalledWith('arrange_instances', expect.anything());
});
