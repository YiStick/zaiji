/** @file 验证多开试验页的数量限制与必填项。 */
import { startupOutcome } from '../helpers/startup-outcome';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MultiLaunchPage } from '../../src/features/multi-launch/MultiLaunchPage';

/** 启动命令与状态查询的桌面桥接模拟。 */
const bridge = vi.hoisted(() => ({ invoke: vi.fn() }));
/** 模拟系统目录选择的结果。 */
const picker = vi.hoisted(() => ({ open: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({
  invoke: (command: string, args?: unknown) =>
    command === 'list_multi_accounts' ? Promise.resolve([]) : bridge.invoke(command, args),
}));
vi.mock('@tauri-apps/plugin-dialog', () => ({ open: picker.open }));
/** 保留旧逐窗流程的独立回归，不开放客户端实验入口。 */
vi.mock(
  '../../src/features/multi-launch/services/launch-experiments',
  async () => import('../helpers/legacy-launch-experiments'),
);

describe('多开试验页', () => {
  beforeEach(() => {
    localStorage.clear();
    bridge.invoke.mockReset();
    picker.open.mockReset();
    bridge.invoke.mockResolvedValue({ pid: null, running: false });
  });

  it('切换自定义排列后显示每个窗口的坐标输入', () => {
    render(<MultiLaunchPage />);
    /** settings 只展开第一个默认窗口，不同时撑开其他卡片。 */
    const settings = screen.getAllByRole('button', { name: '窗口设置' })[0];
    fireEvent.click(settings);
    expect(screen.queryByLabelText('横坐标（像素）')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '关闭' }));
    fireEvent.click(screen.getByRole('radio', { name: '自定义坐标' }));
    fireEvent.click(settings);
    expect(screen.getByLabelText('横坐标（像素）')).toBeTruthy();
    expect(screen.getByLabelText('纵坐标（像素）')).toBeTruthy();
  });

  it('批量启动只处理勾选窗口，并等待窗口出现', async () => {
    vi.useFakeTimers();
    localStorage.setItem(
      'pinganchong-launch-experiments-v1',
      JSON.stringify({ nativeCreation: false }),
    );
    try {
      localStorage.setItem(
        'pinganchong-multi-v1',
        JSON.stringify({
          root: 'E:\\游戏',
          profiles: [
            {
              id: '11111111-1111-4111-8111-111111111111',
              selected: true,
              title: '',
              width: 960,
              height: 540,
              x: 0,
              y: 0,
            },
            {
              id: '22222222-2222-4222-8222-222222222222',
              selected: false,
              title: '',
              width: 960,
              height: 540,
              x: 0,
              y: 0,
            },
          ],
        }),
      );
      bridge.invoke.mockImplementation((command: string) =>
        Promise.resolve(
          command === 'initialize_instance'
            ? startupOutcome(960, 540)
            : command === 'instance_status'
              ? { pid: null, running: false }
              : command === 'launch_instance'
                ? 123
                : true,
        ),
      );
      render(<MultiLaunchPage />);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });
      fireEvent.click(screen.getByRole('button', { name: '启动勾选窗口' }));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(4000);
      });
      expect(bridge.invoke.mock.calls.filter((call) => call[0] === 'launch_instance')).toHaveLength(
        1,
      );
      expect(bridge.invoke).toHaveBeenCalledWith(
        'initialize_instance',
        expect.objectContaining({
          input: expect.objectContaining({
            id: '11111111-1111-4111-8111-111111111111',
            width: 960,
            height: 540,
          }),
        }),
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it('批量关闭只强制结束勾选的运行窗口，并继续处理关闭失败', async () => {
    localStorage.setItem(
      'pinganchong-multi-v1',
      JSON.stringify({
        root: 'E:\\游戏',
        profiles: [
          {
            id: '11111111-1111-4111-8111-111111111111',
            selected: true,
            title: '',
            width: 1280,
            height: 720,
            x: 0,
            y: 0,
          },
          {
            id: '22222222-2222-4222-8222-222222222222',
            selected: true,
            title: '',
            width: 1280,
            height: 720,
            x: 0,
            y: 0,
          },
          {
            id: '33333333-3333-4333-8333-333333333333',
            selected: false,
            title: '',
            width: 1280,
            height: 720,
            x: 0,
            y: 0,
          },
        ],
      }),
    );
    bridge.invoke.mockImplementation((command: string, args: { id?: string }) => {
      if (command === 'instance_status') return Promise.resolve({ pid: 123, running: true });
      if (command === 'force_close_instance' && args.id?.startsWith('1111'))
        return Promise.reject('拒绝访问');
      return Promise.resolve(true);
    });
    render(<MultiLaunchPage />);
    await waitFor(() =>
      expect(
        (screen.getByRole('button', { name: '关闭勾选窗口' }) as HTMLButtonElement).disabled,
      ).toBe(false),
    );
    fireEvent.click(screen.getByRole('button', { name: '关闭勾选窗口' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('拒绝访问'));
    expect(bridge.invoke).toHaveBeenCalledWith('force_close_instance', {
      id: '22222222-2222-4222-8222-222222222222',
    });
    expect(bridge.invoke).not.toHaveBeenCalledWith('force_close_instance', {
      id: '33333333-3333-4333-8333-333333333333',
    });
    expect(bridge.invoke).not.toHaveBeenCalledWith('close_instance', expect.anything());
  });
});
