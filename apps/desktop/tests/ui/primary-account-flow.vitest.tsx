/** @file 验证主玩号端到端体验：首次读取引导、卡片与顶栏联动、重启默认优先及删除回退。 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/app/App';
import { saveArchive } from '../../src/features/account-read/services/archive-store';
import { readPrimaryAccountKey } from '../../src/shared/preferences/primary-account-store';
import { workbenchSnapshots } from '../workbench-fixtures';

/** bridge 为测试替身，仅返回受控的匿名角色快照。 */
const bridge = vi.hoisted(() => ({ invoke: vi.fn(), listen: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: bridge.invoke }));
vi.mock('@tauri-apps/api/event', () => ({ listen: bridge.listen }));

describe('主玩号完整交互流程', () => {
  beforeEach(() => {
    vi.stubGlobal('indexedDB', new IDBFactory());
    localStorage.clear();
    localStorage.setItem('zaiji-startup-page-v1', 'reading');
    bridge.invoke.mockReset().mockResolvedValue([]);
    bridge.listen.mockReset().mockResolvedValue(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('新用户首次单角色读取后展示温和引导，一键设为主玩号后自动收起并同步顶栏', async () => {
    bridge.invoke.mockImplementation(async (command: string) => {
      if (command === 'list_game_clients') return [{ pid: 11 }];
      if (command === 'read_batch_players')
        return [{ pid: 11, state: 'success', data: workbenchSnapshots[0] }];
      return [];
    });
    render(<App />);
    const topbar = screen.getByRole('banner', { name: '应用顶栏' });
    /** 无角色时顶栏不提前展示主玩星标与更新数据按钮。 */
    expect(within(topbar).queryByRole('button', { name: /主玩号/ })).toBeNull();
    expect(within(topbar).queryByRole('button', { name: '更新当前角色数据' })).toBeNull();

    fireEvent.click(await screen.findByRole('button', { name: /检测游戏客户端/ }));
    await screen.findByText('阴阳师客户端 1');
    fireEvent.click(screen.getByRole('checkbox', { name: '全选' }));
    fireEvent.click(screen.getByRole('button', { name: '读取选中账号' }));
    await screen.findByText('读取完成 · 1 个已更新 · 0 个失败');
    fireEvent.click(screen.getByRole('button', { name: '关闭' }));

    /** 读取后尚未设主玩号：展示温和引导条及单账号快捷设为按钮。 */
    const guide = await screen.findByRole('complementary', { name: '主玩号设置引导' });
    fireEvent.click(within(guide).getByRole('button', { name: /将「回归角色甲」设为主玩号/ }));
    expect(screen.queryByRole('complementary', { name: '主玩号设置引导' })).toBeNull();
    expect(readPrimaryAccountKey()).toBe('1:101');
    expect(screen.getByRole('button', { name: '★ 主玩号' })).toBeTruthy();
    expect(
      within(topbar)
        .getByRole('button', { name: '已设为主玩号（点击取消）' })
        .getAttribute('aria-pressed'),
    ).toBe('true');
    expect(within(topbar).getByRole('button', { name: '切换角色' }).textContent).toContain(
      '[主玩] 回归角色甲',
    );
  });

  it('多账号切换唯一主玩号后置顶卡片与选项、重启优先选中主玩号、删除后自动清空回退', async () => {
    /** 角色乙读取时间更新，但稍后将角色甲设为主玩号以验证重启优先级。 */
    await saveArchive({
      id: 'role-a',
      accountKey: '1:101',
      savedAt: '2026-10-01T00:00:00Z',
      snapshot: { ...workbenchSnapshots[0], captured_at: '2026-10-01T00:00:00Z' },
    });
    await saveArchive({
      id: 'role-b',
      accountKey: '1:102',
      savedAt: '2026-10-05T00:00:00Z',
      snapshot: { ...workbenchSnapshots[1], captured_at: '2026-10-05T00:00:00Z' },
    });

    const { unmount } = render(<App />);
    const cardA = (await screen.findByRole('heading', { name: '回归角色甲' })).closest('article')!;
    /** 将较早读取的回归角色甲设为主玩号，其卡片置顶至首位且全局唯一。 */
    fireEvent.click(within(cardA).getByRole('button', { name: '设为主玩号' }));
    expect(readPrimaryAccountKey()).toBe('1:101');
    const rail = screen.getByRole('group', { name: '角色档案横向列表' });
    expect(within(rail).getAllByRole('heading', { level: 3 })[0].textContent).toBe('回归角色甲');
    expect(screen.getAllByRole('button', { name: '★ 主玩号' })).toHaveLength(1);

    /** 模拟重启客户端：即使角色乙更新更晚，启动默认仍优先选中主玩号回归角色甲。 */
    unmount();
    render(<App />);
    const topbar = screen.getByRole('banner', { name: '应用顶栏' });
    await waitFor(() =>
      expect(within(topbar).getByRole('button', { name: '切换角色' }).textContent).toContain(
        '[主玩] 回归角色甲',
      ),
    );

    /** 彻底删除主玩号档案后，自动清空主玩号配置并回退到剩余的回归角色乙。 */
    const restoredCardA = screen.getByRole('heading', { name: '回归角色甲' }).closest('article')!;
    fireEvent.click(within(restoredCardA).getByRole('button', { name: /更多档案操作/ }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '删除档案' }));
    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: '确认删除' }),
    );
    await waitFor(() => expect(screen.queryByRole('heading', { name: '回归角色甲' })).toBeNull());
    await waitFor(() => expect(readPrimaryAccountKey()).toBeNull());
    await waitFor(() =>
      expect(within(topbar).getByRole('button', { name: '切换角色' }).textContent).toContain(
        '回归角色乙',
      ),
    );
  });
});
