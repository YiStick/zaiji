/** @file 验证帮助页增量更新卡片交互（手动检查、增量节省展示、镜像保存、一键重启）及侧栏新版本徽标。 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Sidebar } from '../../src/app/components/Sidebar';
import { HelpPage } from '../../src/app/HelpPage';
import { resetAppUpdateStoreForTest } from '../../src/features/app-updater/store/app-update-store';

const tauriMocks = vi.hoisted(() => ({
  invoke: vi.fn(),
}));

vi.mock('@tauri-apps/api/core', () => ({
  invoke: (...args: unknown[]) => tauriMocks.invoke(...args),
  Channel: class {
    onmessage?: (event: unknown) => void;
  },
}));

describe('帮助页增量更新卡片与侧栏新版本提示', () => {
  beforeEach(() => {
    localStorage.clear();
    tauriMocks.invoke.mockReset();
    resetAppUpdateStoreForTest();
    Object.defineProperty(window, '__TAURI_INTERNALS__', { value: {}, configurable: true });
  });

  afterEach(() => {
    Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
  });

  it('在帮助页手动检查更新后展示增量体积节省，支持配置镜像、启动更新并显示重启按钮', async () => {
    tauriMocks.invoke.mockImplementation(async (cmd: string) => {
      if (cmd === 'get_app_version') return '0.1.0';
      if (cmd === 'check_app_update') {
        return {
          status: 'available',
          currentVersion: '0.1.0',
          latestVersion: '0.1.1',
          publishedAt: '2026-12-23T12:00:00Z',
          notes: '新增二进制增量差分更新',
          releaseTag: 'v0.1.1',
          mode: 'delta',
          deltaBytes: 4 * 1024 * 1024,
          fullBytes: 128 * 1024 * 1024,
          fallbackReason: null,
          canAutoApply: true,
          message: null,
        };
      }
      if (cmd === 'download_and_apply_update') {
        return {
          appliedMode: 'delta',
          targetVersion: '0.1.1',
          needsRestart: true,
          launchedInstaller: false,
          message: '增量更新已完成校验并写入，请立即重启客户端以启用新版本。',
        };
      }
      return undefined;
    });

    render(<HelpPage onOpenSection={vi.fn()} />);
    await waitFor(() => expect(screen.getByText('当前版本：v0.1.0')).toBeTruthy());

    fireEvent.click(screen.getByRole('button', { name: '检查更新' }));
    await waitFor(() => expect(screen.getByText('发现新版本 v0.1.1')).toBeTruthy());
    expect(screen.getByText(/节省约 97% 流量/)).toBeTruthy();
    expect(screen.getByText('新增二进制增量差分更新')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '镜像加速' }));
    const mirrorInput = screen.getByLabelText('更新镜像加速前缀');
    fireEvent.change(mirrorInput, { target: { value: 'https://ghproxy.net/' } });
    fireEvent.click(screen.getByRole('button', { name: '保存镜像' }));
    await waitFor(() => expect(screen.getByText('镜像加速设置已保存。')).toBeTruthy());

    fireEvent.click(screen.getByRole('button', { name: '立即增量更新' }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '立即重启完成更新' })).toBeTruthy(),
    );

    fireEvent.click(screen.getByRole('button', { name: '立即重启完成更新' }));
    await waitFor(() => expect(tauriMocks.invoke).toHaveBeenCalledWith('relaunch_after_update'));
  });

  it('侧栏在检测到新版本时在帮助导航项展示徽标，无更新时不显示', () => {
    const first = render(
      <Sidebar section="workbench" setSection={vi.fn()} hasUpdate updateVersion="0.1.1" />,
    );
    expect(screen.getByText('新版本')).toBeTruthy();
    first.unmount();

    render(<Sidebar section="workbench" setSection={vi.fn()} hasUpdate={false} />);
    expect(screen.queryByText('新版本')).toBeNull();
  });

  it('当后端识别增量更新已落盘待重启（ready-to-restart）时直接展示待重启徽标与立即重启按钮', async () => {
    tauriMocks.invoke.mockImplementation(async (cmd: string) => {
      if (cmd === 'get_app_version') return '0.1.9';
      if (cmd === 'check_app_update') {
        return {
          status: 'ready-to-restart',
          currentVersion: '0.1.9',
          latestVersion: '0.2.0',
          publishedAt: '2026-12-27T12:00:00Z',
          notes: '已落盘待重启',
          releaseTag: 'v0.2.0',
          mode: 'delta',
          deltaBytes: null,
          fullBytes: 120 * 1024 * 1024,
          fallbackReason: null,
          canAutoApply: false,
          message: '新版本增量更新已写入完成，请立即重启客户端以启用新版本。',
        };
      }
      return undefined;
    });

    render(<HelpPage onOpenSection={vi.fn()} />);
    await waitFor(() => expect(screen.getByText('当前版本：v0.1.9')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: '检查更新' }));
    await waitFor(() => expect(screen.getByText('v0.2.0 待重启生效')).toBeTruthy());
    const restartBtn = screen.getByRole('button', { name: '立即重启完成更新' });
    fireEvent.click(restartBtn);
    await waitFor(() => expect(tauriMocks.invoke).toHaveBeenCalledWith('relaunch_after_update'));
  });
});
