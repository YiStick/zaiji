/** @file 验证跨分页的勾选、运行和未知状态共同决定批量启动按钮边界。 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MultiLaunchPage } from '../../src/features/multi-launch/MultiLaunchPage';

/** 只模拟原生状态，不创建游戏进程。 */
const bridge = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: bridge.invoke }));
vi.mock('@tauri-apps/plugin-dialog', () => ({ open: vi.fn() }));

beforeEach(() => {
  localStorage.clear();
  bridge.invoke.mockReset();
  localStorage.setItem(
    'pinganchong-multi-v1',
    JSON.stringify({
      root: 'game',
      profiles: [1, 2, 3, 4].map((index) => ({
        id: `${index}1111111-1111-4111-8111-111111111111`,
        selected: true,
        title: '',
        width: 1280,
        height: 720,
        x: 0,
        y: 0,
      })),
    }),
  );
});
afterEach(() => {
  vi.useRealTimers();
});

/** 读取按钮真实 disabled 属性。@returns 当前批量启动按钮。 */
function startButton() {
  return screen.getByRole('button', { name: '启动勾选窗口' }) as HTMLButtonElement;
}

it('四个勾选窗口全部运行时置灰，外部退出一个后下次轮询恢复可用', async () => {
  vi.useFakeTimers();
  /** stopped 表示后续已退出的实例，初始全部运行。 */
  let stopped = '';
  bridge.invoke.mockImplementation(async (command: string, args?: { id?: string }) => {
    if (command === 'list_multi_accounts') return [];
    if (command === 'instance_status')
      return {
        pid: args?.id === stopped ? null : 12,
        running: args?.id !== stopped,
        recovered: true,
      };
    return true;
  });
  render(<MultiLaunchPage />);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
  expect(startButton().disabled).toBe(true);
  fireEvent.click(startButton());
  expect(bridge.invoke).not.toHaveBeenCalledWith('launch_instance', expect.anything());
  stopped = '21111111-1111-4111-8111-111111111111';
  await act(async () => {
    await vi.advanceTimersByTimeAsync(3000);
  });
  expect(startButton().disabled).toBe(false);
  expect(startButton().title).toContain('仅启动 1 个');
  fireEvent.click(screen.getByRole('button', { name: '取消全选' }));
  expect(startButton().disabled).toBe(true);
});

it('只有未勾选的窗口未运行时仍置灰，勾选该窗口后才启用', async () => {
  bridge.invoke.mockImplementation(async (command: string, args?: { id?: string }) => {
    if (command === 'list_multi_accounts') return [];
    if (command === 'instance_status')
      return {
        pid: args?.id?.startsWith('1') ? null : 12,
        running: !args?.id?.startsWith('1'),
        recovered: true,
      };
    return true;
  });
  render(<MultiLaunchPage />);
  await waitFor(() => expect(startButton().disabled).toBe(false));
  fireEvent.click(screen.getAllByRole('checkbox', { name: '参与批量操作' })[0]);
  expect(startButton().disabled).toBe(true);
  fireEvent.click(screen.getAllByRole('checkbox', { name: '参与批量操作' })[0]);
  expect(startButton().disabled).toBe(false);
});

it('状态查询失败的窗口不能被当作停止而启用启动按钮', async () => {
  bridge.invoke.mockImplementation(async (command: string) => {
    if (command === 'list_multi_accounts') return [];
    if (command === 'instance_status') throw new Error('状态暂不可用');
    return true;
  });
  render(<MultiLaunchPage />);
  expect(startButton().disabled).toBe(true);
  await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('状态暂不可用'));
  expect(startButton().disabled).toBe(true);
});
