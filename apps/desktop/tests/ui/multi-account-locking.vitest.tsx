/** @file 验证可选绑定、旧配置恢复、运行期间锁定及账号错误不会触发错误的常规启动。 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import type { MultiAccount } from '../../src/features/multi-launch/model/multi-account-types';
import { MultiLaunchPage } from '../../src/features/multi-launch/MultiLaunchPage';
import { loadWindowConfig } from '../../src/features/multi-launch/services/window-config';
import { getChoiceTrigger, openChoiceMenu } from './ui-test-helpers';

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
    if (command === 'resize_instance') return { client_width: 960, client_height: 540 };
    return true;
  });
});

it('其他窗口已绑定的账号不再出现在本窗口可选列表', async () => {
  saveWindow();
  /** 增加已经绑定主号的第二个窗口。 */
  const saved = loadWindowConfig();
  saved.profiles.push({
    ...saved.profiles[0],
    id: '33333333-3333-4333-8333-333333333333',
    accountId,
  });
  localStorage.setItem('pinganchong-multi-v1', JSON.stringify(saved));
  render(<MultiLaunchPage />);
  fireEvent.click(screen.getAllByRole('button', { name: '窗口设置' })[0]);
  await waitFor(() => expect(getChoiceTrigger('绑定账号')).toBeTruthy());
  const listbox = openChoiceMenu('绑定账号');
  expect(within(listbox).queryByRole('option', { name: '我的主号' })).toBeNull();
});

it('损坏的绑定不会被恢复成常规窗口', () => {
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
          accountId: '../bad',
        },
      ],
    }),
  );
  expect(loadWindowConfig().profiles).toHaveLength(0);
});
