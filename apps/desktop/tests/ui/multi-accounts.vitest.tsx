/** @file 验证可选绑定、旧配置恢复、运行期间锁定及账号错误不会触发错误的常规启动。 */
import { startupOutcome } from '../helpers/startup-outcome';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import type { MultiAccount } from '../../src/features/multi-launch/model/multi-account-types';
import { MultiLaunchPage } from '../../src/features/multi-launch/MultiLaunchPage';
import { loadWindowConfig } from '../../src/features/multi-launch/services/window-config';
import { getChoiceTrigger, selectChoiceOption } from './ui-test-helpers';

/** 模拟实际桌面命令，档案列表和进程占用按测试修改。 */
const bridge = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: bridge.invoke }));
vi.mock('@tauri-apps/plugin-dialog', () => ({ open: vi.fn() }));
/** 稳定的窗口和档案标识，便于验证持久化绑定。 */
const windowId = '11111111-1111-4111-8111-111111111111';
const accountId = '22222222-2222-4222-8222-222222222222';
/** 每项测试使用独立的模拟档案和运行状态。 */
let accounts: MultiAccount[];
let running: boolean;

/** 保存一个旧版常规窗口或可选绑定窗口。
 * @param bound 是否包含账号标识。
 * @returns 无返回值。
 */
function saveWindow(bound = false): void {
  localStorage.setItem(
    'pinganchong-multi-v1',
    JSON.stringify({
      root: 'E:\\游戏',
      profiles: [
        {
          id: windowId,
          selected: true,
          title: '',
          width: 960,
          height: 540,
          x: 0,
          y: 0,
          ...(bound ? { accountId } : {}),
        },
      ],
    }),
  );
}

beforeEach(() => {
  localStorage.clear();
  accounts = [
    {
      id: accountId,
      label: '我的主号',
      role: { name: '主号角色', server_id: 1, short_id: 2 },
      running: false,
      window_id: null,
    },
  ];
  running = false;
  bridge.invoke.mockReset();
  bridge.invoke.mockImplementation(async (command: string, args?: Record<string, unknown>) => {
    if (command === 'list_multi_accounts') return accounts.map((item) => ({ ...item }));
    if (command === 'instance_status') return { pid: running ? 123 : null, running };
    if (command === 'list_layout_monitors' || command === 'list_instance_geometries') return [];
    if (command === 'audio_status') return { error: null };
    if (command === 'save_multi_account') {
      accounts.push({
        id: String(args?.id),
        label: String(args?.label),
        role: null,
        running: false,
        window_id: null,
      });
    }
    if (command === 'begin_multi_account_binding') {
      /** 新建绑定只创建待扫码记录，不视为已绑定角色。 */
      const input = args?.input as Record<string, unknown>;
      accounts.push({
        id: String(input.account_id),
        label: String(input.label),
        role: null,
        running: true,
        window_id: String(input.window_id),
        binding_window_id: String(input.window_id),
        binding_verified: false,
      });
      return { account_id: input.account_id, window_id: input.window_id, pid: 456 };
    }
    if (command === 'launch_instance') return 123;
    if (command === 'initialize_instance') return startupOutcome(960, 540);
    if (command === 'resize_instance') return { client_width: 960, client_height: 540 };
    return true;
  });
});

it('旧配置继续常规启动，账号参数为空', async () => {
  saveWindow();
  render(<MultiLaunchPage />);
  await screen.findByText('未运行');
  expect(screen.getByText('常规启动')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '启动窗口' }));
  await waitFor(() =>
    expect(bridge.invoke).toHaveBeenCalledWith('launch_instance', {
      root: 'E:\\游戏',
      id: windowId,
      highDpi: true,
      accountId: null,
      initialSize: { width: 960, height: 540 },
      priority: 'below-normal',
    }),
  );
});

it('绑定后持久化档案标识，重新打开页面仍使用同一档案', async () => {
  saveWindow();
  const view = render(<MultiLaunchPage />);
  fireEvent.click(screen.getByRole('button', { name: '窗口设置' }));
  await waitFor(() => expect(getChoiceTrigger('绑定账号')).toBeTruthy());
  selectChoiceOption('绑定账号', '我的主号');
  await waitFor(() => expect(loadWindowConfig().profiles[0].accountId).toBe(accountId));
  view.unmount();
  render(<MultiLaunchPage />);
  fireEvent.click(screen.getByRole('button', { name: '窗口设置' }));
  await waitFor(() => expect(getChoiceTrigger('绑定账号').textContent).toContain('我的主号'));
  fireEvent.click(screen.getByRole('button', { name: '关闭' }));
  fireEvent.click(screen.getByRole('button', { name: '启动窗口' }));
  await waitFor(() =>
    expect(bridge.invoke).toHaveBeenCalledWith(
      'launch_instance',
      expect.objectContaining({ accountId }),
    ),
  );
});

it('首次新建打开独立绑定窗口，不要求输入登录凭据', async () => {
  saveWindow();
  render(<MultiLaunchPage />);
  fireEvent.click(screen.getByRole('button', { name: '账号档案（可选）' }));
  await waitFor(() =>
    expect(
      (screen.getByRole('button', { name: '打开扫码绑定窗口' }) as HTMLButtonElement).disabled,
    ).toBe(false),
  );
  fireEvent.click(screen.getByRole('button', { name: '打开扫码绑定窗口' }));
  await waitFor(() =>
    expect(bridge.invoke).toHaveBeenCalledWith('begin_multi_account_binding', {
      input: expect.objectContaining({
        account_id: expect.stringMatching(/^[0-9a-f-]{36}$/i),
        label: '新账号',
        expected_role: null,
      }),
    }),
  );
  expect(await screen.findByText('正在绑定：新账号')).toBeTruthy();
  expect(screen.queryByLabelText(/密码/)).toBeNull();
});

it('运行中的常规窗口和绑定窗口都不能更换绑定', async () => {
  saveWindow();
  running = true;
  render(<MultiLaunchPage />);
  await waitFor(() => expect(screen.getByText('进程运行中')).toBeTruthy());
  fireEvent.click(screen.getByRole('button', { name: '窗口设置' }));
  expect(screen.queryByRole('button', { name: '绑定账号' })).toBeNull();
});

it('绑定档案缺失时保留标识，启动失败不会退回常规启动', async () => {
  saveWindow(true);
  accounts = [];
  bridge.invoke.mockImplementation(async (command: string) => {
    if (
      command === 'list_multi_accounts' ||
      command === 'list_layout_monitors' ||
      command === 'list_instance_geometries'
    )
      return [];
    if (command === 'instance_status') return { pid: null, running: false };
    if (command === 'launch_instance') throw new Error('绑定的账号档案不存在，请重新选择。');
    return true;
  });
  render(<MultiLaunchPage />);
  fireEvent.click(screen.getByRole('button', { name: '窗口设置' }));
  await waitFor(() => expect(getChoiceTrigger('绑定账号')).toBeTruthy());
  expect(screen.getByText(/请恢复原档案或重新选择/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '关闭' }));
  fireEvent.click(screen.getByRole('button', { name: '启动窗口' }));
  expect((await screen.findByRole('alert')).textContent).toContain('绑定的账号档案不存在');
  expect(bridge.invoke.mock.calls.filter((call) => call[0] === 'launch_instance')).toHaveLength(1);
  expect(loadWindowConfig().profiles[0].accountId).toBe(accountId);
});

it('解除绑定后恢复常规启动，同时保留账号档案', async () => {
  saveWindow(true);
  render(<MultiLaunchPage />);
  fireEvent.click(screen.getByRole('button', { name: '窗口设置' }));
  await waitFor(() => expect(getChoiceTrigger('绑定账号')).toBeTruthy());
  selectChoiceOption('绑定账号', '不绑定账号 · 常规多开');
  await waitFor(() => expect(loadWindowConfig().profiles[0].accountId).toBeUndefined());
  expect(accounts).toHaveLength(1);
  expect(bridge.invoke).not.toHaveBeenCalledWith('remove_multi_account', expect.anything());
});
