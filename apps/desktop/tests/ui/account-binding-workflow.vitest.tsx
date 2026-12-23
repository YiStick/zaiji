/** @file 验证历史角色预填、独立扫码窗口、核对成功提示和错误身份拒绝。 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { App } from '../../src/app/App';
import { MultiLaunchPage } from '../../src/features/multi-launch/MultiLaunchPage';
import type { MultiAccount } from '../../src/features/multi-launch/model/multi-account-types';
import { loadWindowConfig } from '../../src/features/multi-launch/services/window-config';
import type { RoleIdentity } from '../../src/shared/identity/role-identity';
import { selectChoiceOption, waitForDialogClosed } from './ui-test-helpers';

/** 本地桌面命令替身，登录界面由用户操作而非测试自动操作。 */
const bridge = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: bridge.invoke }));
vi.mock('@tauri-apps/plugin-dialog', () => ({ open: vi.fn() }));
/** 已读取角色模板和本轮模拟绑定档案。 */
const role: RoleIdentity = { name: '历史角色', server_id: 10017, short_id: 345 };
let accounts: MultiAccount[];

beforeEach(() => {
  accounts = [];
  localStorage.clear();
  localStorage.setItem('pinganchong-multi-v1', JSON.stringify({ root: 'E:\\游戏', profiles: [] }));
  bridge.invoke.mockReset();
  bridge.invoke.mockImplementation(async (command: string, args?: Record<string, unknown>) => {
    if (command === 'list_multi_accounts') return accounts.map((account) => ({ ...account }));
    if (command === 'list_layout_monitors' || command === 'list_instance_geometries') return [];
    if (command === 'audio_status') return { error: null };
    if (command === 'begin_multi_account_binding') {
      /** 只创建待核对状态；历史角色不代表独立窗口已经认证。 */
      const input = args?.input as {
        account_id: string;
        window_id: string;
        label: string;
        expected_role: RoleIdentity | null;
      };
      accounts.push({
        id: input.account_id,
        label: input.label,
        role: null,
        expected_role: input.expected_role,
        running: true,
        window_id: input.window_id,
        binding_window_id: input.window_id,
        binding_verified: false,
      });
      return { account_id: input.account_id, window_id: input.window_id, pid: 123 };
    }
    return true;
  });
});

/** 展开绑定区域并等待后端档案初次加载。
 * @param roles 可选历史角色。
 * @returns 已就绪的打开绑定按钮。
 */
async function setup(roles: RoleIdentity[] = []): Promise<HTMLElement> {
  render(<MultiLaunchPage knownRoles={roles} />);
  fireEvent.click(screen.getByRole('button', { name: '账号档案（可选）' }));
  const button = screen.getByRole('button', { name: '打开扫码绑定窗口' });
  await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false));
  return button;
}

it('已读取角色只预填核对信息，打开独立窗口后仍等待扫码', async () => {
  const button = await setup([role]);
  selectChoiceOption('绑定来源', '历史角色-相伴长情');
  fireEvent.click(button);
  await waitFor(() =>
    expect(bridge.invoke).toHaveBeenCalledWith('begin_multi_account_binding', {
      input: expect.objectContaining({
        expected_role: role,
        label: '历史角色-相伴长情',
        root: 'E:\\游戏',
        auto_label: true,
      }),
    }),
  );
  expect(await screen.findByText('正在绑定：历史角色-相伴长情')).toBeTruthy();
  expect(accounts[0].role).toBeNull();
  expect(loadWindowConfig().profiles).toHaveLength(0);
  expect(bridge.invoke.mock.calls.some((call) => call[0] === 'launch_instance')).toBe(false);
});

it('原生自动关闭完成后显示成功弹框，不要求用户点击完成绑定', async () => {
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: '多开窗口' }));
  fireEvent.click(await screen.findByRole('button', { name: '账号档案（可选）' }));
  const openBinding = screen.getByRole('button', { name: '打开扫码绑定窗口' });
  await waitFor(() => expect((openBinding as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(openBinding);
  await screen.findByText('正在绑定：新账号');
  /** 提示到达前关闭档案弹框并切走页面，后台绑定仍可完成。 */
  const accountsDialog = screen.getByRole('dialog', { name: '账号档案（可选）' });
  fireEvent.click(within(accountsDialog).getByRole('button', { name: '关闭' }));
  fireEvent.click(screen.getByRole('button', { name: '设置' }));
  accounts[0] = {
    ...accounts[0],
    label: '历史角色-相伴长情',
    role,
    binding_verified: true,
    binding_closed: true,
    binding_logged_in: true,
    running: false,
  };
  /** 触发一次真实列表刷新来模拟原生监听完成事件。 */
  /** 后台轮询刷新真实关闭状态，用户无需点击确认读取。 */
  const dialog = await screen.findByRole('dialog', { name: '账号绑定成功' }, { timeout: 4000 });
  expect(dialog.closest('details, [hidden]')).toBeNull();
  expect(screen.getByText(/专用绑定游戏窗口已自动关闭/)).toBeTruthy();
  expect(screen.queryByRole('button', { name: '我已进入庭院，完成绑定' })).toBeNull();
  expect(
    bridge.invoke.mock.calls.some(
      (call) => call[0] === 'force_close_instance' || call[0] === 'close_instance',
    ),
  ).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: '知道了' }));
  await waitForDialogClosed('dialog', '账号绑定成功');
  expect(screen.getByRole('heading', { name: '主题设置' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '多开窗口' }));
  fireEvent.click(screen.getByRole('button', { name: '新增窗口' }));
  expect(loadWindowConfig().profiles).toHaveLength(1);
});

it('身份不一致时展示原生后台错误，保留待绑定状态且不显示成功', async () => {
  fireEvent.click(await setup([role]));
  await screen.findByText('正在绑定：新账号');
  accounts[0].binding_error = '当前读取角色与预期角色不一致';
  expect((await screen.findByRole('alert', {}, { timeout: 4000 })).textContent).toContain(
    '角色不一致',
  );
  expect(accounts[0].binding_verified).toBe(false);
  expect(accounts[0].role).toBeNull();
  expect(screen.queryByText(/绑定完成：/)).toBeNull();
});

it('提前关闭的绑定记录提供继续入口，不影响普通窗口配置', async () => {
  accounts.push({
    id: '11111111-1111-4111-8111-111111111111',
    label: '待完成账号',
    role: null,
    expected_role: role,
    running: false,
    window_id: null,
    binding_window_id: '22222222-2222-4222-8222-222222222222',
    binding_verified: false,
  });
  await setup();
  expect(screen.getByText('待完成账号 · 绑定尚未完成')).toBeTruthy();
  expect(screen.getByRole('button', { name: '继续绑定' })).toBeTruthy();
  expect(loadWindowConfig().profiles).toHaveLength(0);
});
