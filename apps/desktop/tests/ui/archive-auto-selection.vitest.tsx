/** @file 验证重启后从本地恢复角色并直接进入游戏资产。 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/app/App';
import { saveArchive } from '../../src/features/account-read/services/archive-store';

/** bridge 避免测试访问真实游戏客户端。 */
const bridge = vi.hoisted(() => ({ invoke: vi.fn(), listen: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: bridge.invoke }));
vi.mock('@tauri-apps/api/event', () => ({ listen: bridge.listen }));

describe('恢复快照后的默认角色', () => {
  beforeEach(() => {
    vi.stubGlobal('indexedDB', new IDBFactory());
    localStorage.clear();
    localStorage.setItem('zaiji-startup-page-v1', 'reading');
    bridge.invoke.mockReset();
    bridge.invoke.mockResolvedValue([]);
  });

  it('不需要重新读取，直接进入游戏资产并可切换角色', async () => {
    await saveArchive({
      id: 'old',
      accountKey: '1:1',
      savedAt: '2026-01-01T00:00:00Z',
      snapshot: {
        name: '旧角色',
        server_id: 1,
        short_id: 1,
        signTotal: 10,
        captured_at: '2026-01-01T00:00:00Z',
        heroes: [],
        souls: [],
        items: [],
        realm_cards: [],
      },
    });
    await saveArchive({
      id: 'new',
      accountKey: '1:2',
      savedAt: '2026-01-02T00:00:00Z',
      snapshot: {
        name: '新角色',
        server_id: 1,
        short_id: 2,
        signTotal: 20,
        captured_at: '2026-01-02T00:00:00Z',
        heroes: [],
        souls: [],
        items: [],
        realm_cards: [],
      },
    });
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: '数据分析' }));
    fireEvent.click(screen.getByRole('button', { name: '游戏资产' }));
    /** 等待惰性页面冷加载与档案恢复完成，核对顶栏唯一角色切换器及资产页签。 */
    const switcher = await screen.findByRole('button', { name: '切换角色' }, { timeout: 5000 });
    await waitFor(() => expect(switcher.textContent).toContain('新角色'));
    expect(await screen.findByRole('tab', { name: '资产盘点' })).toBeTruthy();
    expect(screen.queryByText('还没有读取游戏资产')).toBeNull();
    expect(screen.queryByText('20 天')).toBeNull();
    expect(
      within(screen.getByRole('banner', { name: '应用顶栏' })).getByRole('button', {
        name: '切换角色',
      }),
    ).toBe(switcher);
    expect(within(screen.getByRole('main')).queryByRole('button', { name: '切换角色' })).toBeNull();
    fireEvent.click(switcher);
    fireEvent.click(screen.getByRole('option', { name: /旧角色/ }));
    await waitFor(() => expect(switcher.textContent).toContain('旧角色'));
    expect(screen.queryByText('10 天')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '设置' }));
    /** 设置页属于非角色页面，顶栏隐藏角色切换器与读取状态，仅保留面包屑。 */
    expect(
      within(screen.getByRole('banner', { name: '应用顶栏' })).queryByRole('button', {
        name: '切换角色',
      }),
    ).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '数据档案' }));
    const restoredSwitcher = screen.getByRole('button', { name: '切换角色' });
    expect(screen.getAllByRole('button', { name: '切换角色' })).toHaveLength(1);
    expect(restoredSwitcher.textContent).toContain('旧角色');
    fireEvent.click(restoredSwitcher);
    fireEvent.click(screen.getByRole('option', { name: /新角色/ }));
    await waitFor(() => expect(restoredSwitcher.textContent).toContain('新角色'));
    expect(bridge.invoke.mock.calls.every(([command]) => command === 'list_multi_accounts')).toBe(
      true,
    );
  });

  it('复用同一角色已核对的原区服更新旧卡片，不重新读取游戏或修改历史身份', async () => {
    await saveArchive({
      id: 'role',
      accountKey: '10017:1',
      savedAt: '2026-01-01T00:00:00Z',
      snapshot: { name: '晴明测试', server_id: 10017, short_id: 1 },
    });
    /** 原生档案必须提供备注、运行状态及可空窗口，角色身份仍来自历史核对。 */
    bridge.invoke.mockResolvedValue([
      {
        id: 'bound',
        label: '已核对角色',
        running: false,
        window_id: null,
        role: { name: '晴明测试', server_id: 10017, short_id: 1, old_server_id: 10022 },
      },
    ]);
    render(<App />);
    expect(await screen.findByText('追月逐兔（相伴长情）')).toBeTruthy();
    expect(bridge.invoke.mock.calls.every(([command]) => command === 'list_multi_accounts')).toBe(
      true,
    );
  });
});
