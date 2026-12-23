/** @file 验证无档案用户的顶栏读取入口、页面跳转及首次读取后的角色选择状态。 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { App } from '../../src/app/App';
import { workbenchSnapshots } from '../workbench-fixtures';

/** bridge 的受控读取只生成匿名快照，不连接游戏。 */
const bridge = vi.hoisted(() => ({ invoke: vi.fn(), listen: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: bridge.invoke }));
vi.mock('@tauri-apps/api/event', () => ({ listen: bridge.listen }));

beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  localStorage.clear();
  bridge.listen.mockReset().mockResolvedValue(() => {});
  bridge.invoke.mockReset().mockImplementation(async (command: string) => {
    if (command === 'list_game_clients') return [{ pid: 11 }];
    if (command === 'read_batch_players')
      return [{ pid: 11, state: 'success', data: workbenchSnapshots[0] }];
    return [];
  });
});
afterEach(() => vi.unstubAllGlobals());

it('新用户顶栏显示读取按钮，跳转并完成首次读取后立即变为唯一角色切换器', async () => {
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: '工作台' }));
  await screen.findByRole('heading', { name: '工作台', level: 1 });
  /** header 范围避免与工作台内容区的同名读取提示混淆。 */
  const header = within(screen.getByRole('banner', { name: '应用顶栏' }));
  expect(screen.queryByRole('button', { name: '切换角色' })).toBeNull();
  fireEvent.click(header.getByRole('button', { name: '读取数据' }));
  expect(await screen.findByRole('heading', { name: '数据档案', level: 1 })).toBeTruthy();
  expect(bridge.invoke.mock.calls.some(([command]) => command === 'read_batch_players')).toBe(
    false,
  );
  fireEvent.click(screen.getByRole('button', { name: /检测游戏客户端/ }));
  await screen.findByText('阴阳师客户端 1');
  fireEvent.click(screen.getByRole('checkbox', { name: '全选' }));
  fireEvent.click(screen.getByRole('button', { name: '读取选中账号' }));
  await screen.findByText('读取完成 · 1 个已更新 · 0 个失败');
  fireEvent.click(screen.getByRole('button', { name: '关闭' }));
  await waitFor(() =>
    expect(header.getByRole('button', { name: '切换角色' }).textContent).toContain('回归角色甲'),
  );
  expect(header.queryByRole('button', { name: '读取数据' })).toBeNull();
  expect(screen.getAllByRole('button', { name: '切换角色' })).toHaveLength(1);
});
