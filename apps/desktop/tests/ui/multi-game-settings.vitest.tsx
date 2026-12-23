// @vitest-environment jsdom
/** @file 验证游戏内默认设置的三项默认勾选、登录动画反向映射、IPC 同步提示与失败回滚。 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameDefaultSettings } from '../../src/features/multi-launch/components/GameDefaultSettings';

/** 模拟桌面命令桥，不读写本机配置文件。 */
const bridge = vi.hoisted(() => ({
  invoke: vi.fn<(command: string, args?: Record<string, unknown>) => Promise<unknown>>(),
}));
vi.mock('@tauri-apps/api/core', () => ({ invoke: bridge.invoke }));

describe('GameDefaultSettings 游戏内默认设置', () => {
  beforeEach(() => {
    bridge.invoke.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('默认三项全勾选，并在非桌面预览模式下优雅降级且不调用 IPC', () => {
    render(<GameDefaultSettings root={'D:\\YYS'} />);
    const skipIntro = screen.getByRole('checkbox', { name: '跳过登录动画' }) as HTMLInputElement;
    const hdFont = screen.getByRole('checkbox', { name: '高清字体' }) as HTMLInputElement;
    const soulDetails = screen.getByRole('checkbox', { name: '御魂属性详情' }) as HTMLInputElement;

    expect(skipIntro.checked).toBe(true);
    expect(hdFont.checked).toBe(true);
    expect(soulDetails.checked).toBe(true);
    expect(bridge.invoke).not.toHaveBeenCalled();

    fireEvent.click(hdFont);
    expect(hdFont.checked).toBe(false);
    expect(bridge.invoke).not.toHaveBeenCalled();
  });

  it('读取后端配置、反向映射跳过登录动画并展示运行中窗口重启提示', async () => {
    vi.stubGlobal('__TAURI_INTERNALS__', {});
    bridge.invoke.mockImplementation(async (command: string, args?: Record<string, unknown>) => {
      if (command === 'get_game_settings') {
        return { loginAnimation: false, hdFont: true, soulAttributeDetails: true };
      }
      if (command === 'configure_game_settings') {
        return {
          settings: args?.settings,
          updatedInstances: 2,
          skippedRunningCount: 1,
        };
      }
      return null;
    });

    render(<GameDefaultSettings root={'D:\\YYS'} />);
    await waitFor(() => expect(bridge.invoke).toHaveBeenCalledWith('get_game_settings'));

    const skipIntro = screen.getByRole('checkbox', { name: '跳过登录动画' }) as HTMLInputElement;
    expect(skipIntro.checked).toBe(true);

    /** 取消勾选「跳过登录动画」应向后端发送 loginAnimation: true。 */
    fireEvent.click(skipIntro);
    await waitFor(() =>
      expect(bridge.invoke).toHaveBeenCalledWith('configure_game_settings', {
        settings: { loginAnimation: true, hdFont: true, soulAttributeDetails: true },
        root: 'D:\\YYS',
      }),
    );
    expect(skipIntro.checked).toBe(false);
    expect(screen.getByRole('status').textContent).toContain('已同步 2 个未运行窗口');
    expect(screen.getByRole('status').textContent).toContain('1 个运行中窗口需重启生效');
  });

  it('保存失败时回滚复选框状态并展示行内错误提示', async () => {
    vi.stubGlobal('__TAURI_INTERNALS__', {});
    bridge.invoke.mockImplementation(async (command: string) => {
      if (command === 'get_game_settings') {
        return { loginAnimation: false, hdFont: true, soulAttributeDetails: true };
      }
      if (command === 'configure_game_settings') {
        throw new Error('磁盘拒绝写入');
      }
      return null;
    });

    render(<GameDefaultSettings root={'D:\\YYS'} />);
    await waitFor(() => expect(bridge.invoke).toHaveBeenCalledWith('get_game_settings'));

    const soulDetails = screen.getByRole('checkbox', { name: '御魂属性详情' }) as HTMLInputElement;
    expect(soulDetails.checked).toBe(true);

    fireEvent.click(soulDetails);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('磁盘拒绝写入');
    expect(soulDetails.checked).toBe(true);
  });
});
