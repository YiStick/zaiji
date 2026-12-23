/** @file 验证账号自动标题、删除窗口二次确认及运行状态对应的尺寸操作。 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import type { WindowProfile } from '../../src/features/multi-launch/model/window-types';
import { MultiLaunchPage } from '../../src/features/multi-launch/MultiLaunchPage';
import {
  loadWindowConfig,
  storageKey,
} from '../../src/features/multi-launch/services/window-config';
import { getChoiceTrigger, selectChoiceOption, waitForDialogClosed } from './ui-test-helpers';

/** 模拟桌面命令，不操作真实游戏进程和本地登录数据。 */
const bridge = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: bridge.invoke }));
vi.mock('@tauri-apps/plugin-dialog', () => ({ open: vi.fn() }));
/** 用稳定身份验证原区服标题，不依赖历史备注中的合区名称。 */
const windowId = '11111111-1111-4111-8111-111111111111';
const accountId = '22222222-2222-4222-8222-222222222222';
let running: boolean;

/** 保存一个旧版默认标题窗口，可绑定也可保持常规多开。
 * @param bound 是否已绑定账号。
 * @returns 无返回值。
 */
function saveWindow(bound: boolean): void {
  /** 旧版写入的序号标题需要兼容账号自动命名。 */
  const profile: WindowProfile = {
    id: windowId,
    selected: true,
    title: '阴阳师 01',
    width: 1280,
    height: 720,
    x: 0,
    y: 0,
    ...(bound ? { accountId } : {}),
  };
  localStorage.setItem(storageKey, JSON.stringify({ root: 'E:\\游戏', profiles: [profile] }));
}

beforeEach(() => {
  localStorage.clear();
  running = false;
  bridge.invoke.mockReset();
  bridge.invoke.mockImplementation(async (command: string) => {
    if (command === 'list_multi_accounts')
      return [
        {
          id: accountId,
          label: '朝日初生-追月逐兔',
          running: false,
          window_id: null,
          role: { name: '朝日初生', server_id: 10017, old_server_id: 10022, short_id: 123 },
        },
      ];
    if (command === 'instance_status') return { pid: running ? 123 : null, running };
    if (command === 'list_layout_monitors' || command === 'list_instance_geometries') return [];
    if (command === 'audio_status') return { error: null };
    if (command === 'resize_instance') return { client_width: 1280, client_height: 720 };
    return true;
  });
});

it('首次打开有两个已勾选的常规窗口，主动清空后仍为空', () => {
  /** first 使用空存储打开实际多开页，检查默认配置已保存。 */
  const first = render(<MultiLaunchPage />);
  expect(screen.getAllByText('常规启动')).toHaveLength(2);
  /** defaults 保留不同的窗口标识，且未绑定任何账号。 */
  const defaults = loadWindowConfig().profiles;
  expect(
    defaults.map(({ selected, accountId, width, height }) => ({
      selected,
      accountId,
      width,
      height,
    })),
  ).toEqual(
    Array.from({ length: 2 }, () => ({
      selected: true,
      accountId: undefined,
      width: 1280,
      height: 720,
    })),
  );
  expect(new Set(defaults.map(({ id }) => id)).size).toBe(2);
  expect(bridge.invoke).not.toHaveBeenCalledWith('launch_instance', expect.anything());
  first.unmount();
  localStorage.setItem(storageKey, JSON.stringify({ root: '', profiles: [] }));
  render(<MultiLaunchPage />);
  expect(screen.queryByRole('button', { name: '启动窗口' })).toBeNull();
});

it('旧绑定卡片、标题输入和实际游戏窗口使用同一原区服标题', async () => {
  saveWindow(true);
  running = true;
  render(<MultiLaunchPage />);
  expect(await screen.findByRole('heading', { name: '朝日初生-追月逐兔' })).toBeTruthy();
  expect(screen.queryByLabelText('自定义窗口标题')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '窗口设置' }));
  expect((screen.getByLabelText('自定义窗口标题') as HTMLInputElement).placeholder).toBe(
    '朝日初生-追月逐兔',
  );
  await waitFor(() =>
    expect(bridge.invoke).toHaveBeenCalledWith('set_instance_title', {
      id: windowId,
      title: '朝日初生-追月逐兔',
    }),
  );
  expect((screen.getByRole('button', { name: '删除窗口' }) as HTMLButtonElement).disabled).toBe(
    true,
  );
  expect(screen.getByText('请先关闭窗口再删除')).toBeTruthy();
});

it('选择账号后自动填标题，用户仍可修改为自定义名称', async () => {
  saveWindow(false);
  render(<MultiLaunchPage />);
  fireEvent.click(screen.getByRole('button', { name: '窗口设置' }));
  await waitFor(() => expect(getChoiceTrigger('绑定账号')).toBeTruthy());
  selectChoiceOption('绑定账号', '朝日初生-追月逐兔');
  expect((screen.getByLabelText('自定义窗口标题') as HTMLInputElement).placeholder).toBe(
    '朝日初生-追月逐兔',
  );
  fireEvent.change(screen.getByLabelText('自定义窗口标题'), { target: { value: '主号日常' } });
  fireEvent.click(screen.getByRole('button', { name: '保存' }));
  expect(screen.getByRole('heading', { name: '主号日常' })).toBeTruthy();
  expect(loadWindowConfig().profiles[0].title).toBe('主号日常');
});

it('右上角删除窗口必须二次确认，取消不删除且确认只移除窗口配置', async () => {
  saveWindow(true);
  render(<MultiLaunchPage />);
  const remove = screen.getByRole('button', { name: '删除窗口' }) as HTMLButtonElement;
  await waitFor(() => expect(remove.disabled).toBe(false));
  expect(remove.closest('.multi-card-heading')).toBeTruthy();
  fireEvent.click(remove);
  expect(screen.getByRole('alertdialog', { name: '删除窗口？' })).toBeTruthy();
  expect(loadWindowConfig().profiles).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: '取消' }));
  await waitForDialogClosed('alertdialog', '删除窗口？');
  expect(loadWindowConfig().profiles).toHaveLength(1);
  fireEvent.click(remove);
  fireEvent.click(screen.getByRole('button', { name: '确认' }));
  await waitFor(() => expect(loadWindowConfig().profiles).toHaveLength(0));
  expect(bridge.invoke).not.toHaveBeenCalledWith('remove_multi_account', expect.anything());
});

it('未启动时提供保存并解释自动应用尺寸，运行后显示可用的保存并调整尺寸按钮', async () => {
  saveWindow(false);
  const view = render(<MultiLaunchPage />);
  fireEvent.click(screen.getByRole('button', { name: '窗口设置' }));
  expect(screen.getByText(/启动窗口时自动应用以上宽高/)).toBeTruthy();
  expect(screen.getByRole('button', { name: '保存' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: '保存并调整窗口尺寸' })).toBeNull();
  view.unmount();
  running = true;
  render(<MultiLaunchPage />);
  fireEvent.click(screen.getByRole('button', { name: '窗口设置' }));
  const resize = (await screen.findByRole('button', {
    name: '保存并调整窗口尺寸',
  })) as HTMLButtonElement;
  expect(resize.disabled).toBe(false);
  fireEvent.click(resize);
  await waitFor(() =>
    expect(bridge.invoke).toHaveBeenCalledWith('resize_instance', {
      id: windowId,
      width: 1280,
      height: 720,
    }),
  );
});
