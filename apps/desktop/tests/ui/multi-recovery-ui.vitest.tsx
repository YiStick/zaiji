/** @file 验证多开恢复提示横幅、恢复治理弹窗（认领/重挂/二次确认清理）及异常守卫防写盘。 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MultiRecoveryBanner } from '../../src/features/multi-launch/components/MultiRecoveryBanner';
import { MultiLaunchPage } from '../../src/features/multi-launch/MultiLaunchPage';
import { setConfigLossGuard } from '../../src/shared/preferences/client-settings';

const bridge = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: bridge.invoke }));
vi.mock('@tauri-apps/plugin-dialog', () => ({ open: vi.fn() }));

const windowUuid = '11111111-1111-4111-8111-111111111111';
const orphanRunningUuid = '22222222-2222-4222-8222-222222222222';
const orphanStoppedUuid = '33333333-3333-4333-8333-333333333333';

/** 构造正常空摘要与存在异常待恢复项的测试摘要。 */
function makeSummary(abnormal: boolean) {
  return {
    config_loss_guard: abnormal,
    restored_from_previous: [],
    restored_from_snapshot: abnormal,
    auto_claimed_windows: [],
    pending_claim_accounts: abnormal ? [orphanRunningUuid] : [],
    orphan_account_ids: abnormal ? [orphanRunningUuid, orphanStoppedUuid] : [],
    access_denied_pids: abnormal ? [9999] : [],
    conflicts: [],
    error: null,
  };
}

describe('多开恢复提示横幅与治理弹窗', () => {
  beforeEach(() => {
    localStorage.clear();
    bridge.invoke.mockReset();
    setConfigLossGuard(false);
  });

  afterEach(() => {
    setConfigLossGuard(false);
    localStorage.clear();
  });

  it('正常态下 MultiRecoveryBanner 返回 null 不渲染任何警告条', async () => {
    bridge.invoke.mockResolvedValueOnce(makeSummary(false));
    const { container } = render(
      <MultiRecoveryBanner gameRoot="" profiles={[]} onRefreshAccounts={async () => undefined} />,
    );
    await waitFor(() => expect(bridge.invoke).toHaveBeenCalledWith('get_recovery_summary'));
    expect(container.firstChild).toBeNull();
  });

  it('异常态渲染横幅，打开弹窗支持一键认领进程、一键重挂及未运行孤儿二次确认清理', async () => {
    const refreshAccounts = vi.fn(async () => undefined);
    bridge.invoke.mockImplementation(async (command: string) => {
      if (command === 'get_recovery_summary') return makeSummary(true);
      if (command === 'scan_claimable_processes') {
        return {
          claimed: [
            {
              process: { pid: 4321, created: 100, image: 'onmyoji.exe', window_id: windowUuid },
              account_id: orphanRunningUuid,
              mode: 'account',
              confidence: 'full_deterministic',
              profile_dir: 'C:\\data\\profile',
              instance_dir: 'C:\\data\\profile\\game',
            },
          ],
          conflicts: [],
          access_denied_pids: [9999],
          ignored_external_pids: [],
        };
      }
      if (command === 'list_orphan_accounts') {
        return [
          {
            account_id: orphanRunningUuid,
            has_profile_dir: true,
            has_game_dir: true,
            has_ready_marker: false,
            has_login_cache_hint: true,
            junction_count: 15,
            last_modified_ms: 1700000000000,
            running_process: {
              pid: 4321,
              created: 100,
              image: 'onmyoji.exe',
              window_id: windowUuid,
            },
          },
          {
            account_id: orphanStoppedUuid,
            has_profile_dir: true,
            has_game_dir: true,
            has_ready_marker: true,
            has_login_cache_hint: false,
            junction_count: 0,
            last_modified_ms: 1700000000000,
            running_process: null,
          },
        ];
      }
      if (command === 'claim_processes') {
        return [{ window_id: windowUuid, account_id: orphanRunningUuid, pid: 4321 }];
      }
      if (command === 'reattach_orphan_account') {
        return {
          account_id: orphanRunningUuid,
          window_id: windowUuid,
          running_pid: 4321,
          shell_repaired: null,
        };
      }
      return undefined;
    });

    render(
      <MultiRecoveryBanner
        gameRoot={'E:\\Game'}
        profiles={[]}
        onRefreshAccounts={refreshAccounts}
      />,
    );
    const openBtn = await screen.findByRole('button', { name: '查看与恢复' });
    fireEvent.click(openBtn);

    const dialog = await screen.findByRole('dialog', { name: '多开状态恢复与孤儿目录治理' });
    await within(dialog).findByText('PID 4321');
    expect(within(dialog).getByText('无权读取 PID：9999')).toBeTruthy();

    // 运行中孤儿的清理按钮必须禁用，未运行孤儿的清理按钮可点。
    const purgeButtons = within(dialog).getAllByRole('button', {
      name: '安全清理',
    }) as HTMLButtonElement[];
    expect(purgeButtons[0]?.disabled).toBe(true);
    expect(purgeButtons[1]?.disabled).toBe(false);

    // 点击一键认领全部并验证调用参数与账号刷新。
    fireEvent.click(within(dialog).getByRole('button', { name: '一键认领全部' }));
    await waitFor(() =>
      expect(bridge.invoke).toHaveBeenCalledWith('claim_processes', {
        requests: [{ pid: 4321, window_id: windowUuid }],
      }),
    );
    expect(refreshAccounts).toHaveBeenCalled();

    // 点击一键重挂。
    const reattachButtons = within(dialog).getAllByRole('button', { name: '一键重挂' });
    fireEvent.click(reattachButtons[0]);
    await waitFor(() =>
      expect(bridge.invoke).toHaveBeenCalledWith('reattach_orphan_account', {
        accountId: orphanRunningUuid,
        label: null,
        gameRoot: 'E:\\Game',
        windowId: windowUuid,
      }),
    );

    // 点击未运行孤儿的安全清理并完成二次确认。
    fireEvent.click(purgeButtons[1]);
    const confirmDialog = await screen.findByRole('alertdialog', {
      name: '确认安全清理孤儿账号目录？',
    });
    fireEvent.click(within(confirmDialog).getByRole('button', { name: '确认清理' }));
    await waitFor(() =>
      expect(bridge.invoke).toHaveBeenCalledWith('purge_orphan_account', {
        accountId: orphanStoppedUuid,
      }),
    );
  });

  it('异常丢失守卫激活时 MultiLaunchPage 不自动写入默认空白双窗到存储', async () => {
    setConfigLossGuard(true);
    bridge.invoke.mockImplementation(async (command: string) => {
      if (command === 'get_recovery_summary') return makeSummary(true);
      if (command === 'audio_status') return { error: null };
      if (command === 'list_multi_accounts' || command === 'list_layout_monitors') return [];
      return { pid: null, running: false };
    });

    render(<MultiLaunchPage />);
    await screen.findByText('多开恢复提醒');
    expect(localStorage.getItem('pinganchong-multi-v1')).toBeNull();
  });
});
