/** @file 验证多角色批量读取、资产切换和本地档案恢复。 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { IDBFactory } from 'fake-indexeddb';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/app/App';
import { getChoiceTrigger, openChoiceMenu, selectChoiceOption } from './ui-test-helpers';

/** bridge 为测试环境的 Tauri 桥接替身，不访问真实游戏进程。 */
const bridge = vi.hoisted(() => ({ invoke: vi.fn(), listen: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: bridge.invoke }));
vi.mock('@tauri-apps/api/event', () => ({ listen: bridge.listen }));

/** 两个角色的独立测试快照，数值用于验证切换和持久化。 */
const snapshots = [
  {
    name: '测试角色甲',
    server_id: 10017,
    short_id: 1001,
    signTotal: 100,
    gracefulScore: 800,
    pvpScore: 1000,
    captured_at: '2026-10-01T00:00:00Z',
    heroes: [],
    souls: [
      { uid: 1, suitId: 300002, name: '测试套装甲', equipId: 110001, strongLevel: 15 },
      { uid: 2, suitId: 300003, name: '测试套装乙', equipId: 120001, strongLevel: 0 },
      {
        uid: 3,
        suitId: 300002,
        name: '测试套装甲',
        equipId: 120001,
        strongLevel: 0,
        baseAttrs: { speedAdditionVal: 57 },
      },
      { uid: 4, suitId: 300050, name: '土蜘蛛', equipId: 120001, strongLevel: 0 },
    ],
    items: [
      { id: 432001, amount: 4 },
      { id: 999999, amount: 0 },
    ],
    realm_cards: [],
  },
  {
    name: '测试角色乙',
    server_id: 10017,
    short_id: 1002,
    signTotal: 200,
    gracefulScore: 900,
    pvpScore: 1800,
    captured_at: '2026-10-02T00:00:00Z',
    heroes: [],
    souls: [],
    items: [],
    realm_cards: [],
  },
];

describe('账号读取和游戏资产', () => {
  /** 真实资产页的覆盖率转换在用例开始前完成，避免占用账号交互的等待预算。 */
  beforeAll(async () => {
    await import('../../src/features/account-read/GameAssetsPage');
  });

  beforeEach(() => {
    /** 为每项测试提供新的内存数据库及客户端列表。 */
    vi.stubGlobal('indexedDB', new IDBFactory());
    localStorage.clear();
    localStorage.setItem('zaiji-startup-page-v1', 'reading');
    bridge.invoke.mockReset();
    bridge.listen.mockReset().mockResolvedValue(vi.fn());
    bridge.invoke.mockImplementation(async (command: string) => {
      if (command === 'list_multi_accounts') return [];
      if (command === 'list_game_clients') return [{ pid: 10 }, { pid: 20 }];
      if (command === 'read_batch_players')
        return snapshots.map((data, index) => ({ pid: (index + 1) * 10, state: 'success', data }));
      throw new Error('未知测试命令');
    });
  });

  it('批量读取两个角色并切换对应的资产数据', async () => {
    render(<App />);
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: /检测游戏客户端/ }));
    /** connection 在检测、读取以及展示结果时始终是同一个弹框。 */
    const connection = within(await screen.findByRole('dialog', { name: '检测游戏客户端' }));
    await connection.findByText('阴阳师客户端 1');
    fireEvent.click(connection.getByRole('checkbox', { name: '全选' }));
    fireEvent.click(connection.getByRole('button', { name: '读取选中账号' }));
    await connection.findByText('读取完成 · 2 个已更新 · 0 个失败');
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    fireEvent.click(connection.getByRole('button', { name: '关闭' }));
    expect(screen.getAllByRole('button', { name: /查看游戏资产/ })).toHaveLength(2);
    /** secondCard 是第二个账号卡片，避免误操作第一个角色。 */
    const secondCard = screen.getByRole('heading', { name: '测试角色乙' }).closest('article');
    expect(secondCard).not.toBeNull();
    fireEvent.click(
      within(secondCard as HTMLElement).getByRole('button', { name: /查看游戏资产/ }),
    );
    await vi.dynamicImportSettled();
    const roleSwitcher = await screen.findByRole('button', { name: '切换角色' });
    expect(roleSwitcher.textContent).toContain('测试角色乙');
    fireEvent.click(roleSwitcher);
    fireEvent.click(screen.getByRole('option', { name: /测试角色甲/ }));
    expect(roleSwitcher.textContent).toContain('测试角色甲');
    fireEvent.click(screen.getByRole('tab', { name: '资产盘点' }));
    expect(screen.getByRole('region', { name: '资产盘点' })).toBeTruthy();
    expect(screen.queryByLabelText('筛选数据')).toBeNull();
    expect(screen.queryByRole('tab', { name: /其他资源/ })).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: /式神碎片/ }));
    expect(screen.queryByRole('region', { name: '资产盘点' })).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: /御魂/ }));
    expect(getChoiceTrigger('御魂位置筛选')).toBeTruthy();
    selectChoiceOption('御魂位置筛选', '2号位');
    const suitList = openChoiceMenu('御魂套装筛选');
    expect(
      within(suitList)
        .getByRole('option', { name: '测试套装甲' })
        .querySelector('img')
        ?.getAttribute('src'),
    ).toBe('/assets/souls/300002.png');
    fireEvent.click(within(suitList).getByRole('option', { name: '测试套装甲' }));
    selectChoiceOption('御魂强化等级筛选', '+15');
    expect(screen.getByText('没有找到符合条件的数据')).toBeTruthy();
    selectChoiceOption('御魂强化等级筛选', '+0');
    const soulCards = (): ReturnType<typeof within> =>
      within(screen.getByRole('group', { name: '御魂卡片列表' }));
    expect(soulCards().getByText('测试套装甲')).toBeTruthy();
    expect(soulCards().queryByText('测试套装乙')).toBeNull();
    selectChoiceOption('御魂套装属性筛选', /防御/);
    expect(soulCards().getByText('测试套装甲')).toBeTruthy();
    expect(soulCards().queryByText('测试套装乙')).toBeNull();
    selectChoiceOption('御魂套装属性筛选', '单件属性（首领御魂）');
    expect(soulCards().getByText('土蜘蛛')).toBeTruthy();
    /** 离开资产页后保留筛选条件；重新挂载只重算列表，不清除用户选择。 */
    fireEvent.change(screen.getByLabelText('筛选数据'), { target: { value: '土蜘蛛' } });
    fireEvent.click(screen.getByRole('button', { name: '设置' }));
    fireEvent.click(screen.getByRole('button', { name: '游戏资产' }));
    expect(((await screen.findByLabelText('筛选数据')) as HTMLInputElement).value).toBe('土蜘蛛');
    expect(getChoiceTrigger('御魂套装属性筛选').textContent).toContain('单件属性（首领御魂）');
    expect(soulCards().getByText('土蜘蛛')).toBeTruthy();
  });

  it('检测失败时显示错误，并允许再次检测', async () => {
    render(<App />);
    bridge.invoke.mockRejectedValueOnce(new Error('检测失败'));
    fireEvent.click(await screen.findByRole('button', { name: /检测游戏客户端/ }));
    /** dialog 保留检测失败以及重新检测后的有效客户端。 */
    const dialog = within(await screen.findByRole('dialog', { name: '检测游戏客户端' }));
    expect((await dialog.findByRole('alert')).textContent).toContain('检测失败');
    fireEvent.click(dialog.getByRole('button', { name: '重新检测' }));
    expect(await dialog.findByText('阴阳师客户端 1')).toBeTruthy();
  });

  it('未读取时可从游戏资产返回读取页，并切换本机主题', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: '数据分析' }));
    fireEvent.click(screen.getByRole('button', { name: '游戏资产' }));
    expect(await screen.findByText('还没有读取游戏资产')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '前往数据档案' }));
    expect(await screen.findByRole('heading', { name: '暂无角色档案' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /设置/ }));
    fireEvent.click(await screen.findByRole('button', { name: /梦山雪影/ }));
    expect(localStorage.getItem('yys-helper.theme')).toBe('fox');
    expect(document.querySelector('.app-shell')?.getAttribute('data-theme')).toBe('fox');
  });

  it('重启后恢复角色档案，历史查看与删除只影响选定角色', async () => {
    /** unmount 模拟退出，再渲染时沿用同一份本地数据库。 */
    const { unmount } = render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: /检测游戏客户端/ }));
    await screen.findByText('阴阳师客户端 1');
    fireEvent.click(screen.getByRole('checkbox', { name: '全选' }));
    fireEvent.click(screen.getByRole('button', { name: '读取选中账号' }));
    await screen.findByText('读取完成 · 2 个已更新 · 0 个失败');
    fireEvent.click(screen.getByRole('button', { name: '关闭' }));
    await waitFor(() =>
      expect(screen.getAllByRole('button', { name: '历史 1 份' })).toHaveLength(2),
    );
    unmount();
    render(<App />);
    expect(await screen.findByRole('heading', { name: '测试角色甲' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: '测试角色乙' })).toBeTruthy();
    /** card 限定角色甲的档案操作，避免影响角色乙。 */
    const card = screen
      .getByRole('heading', { name: '测试角色甲' })
      .closest('article') as HTMLElement;
    fireEvent.click(within(card).getByRole('button', { name: '历史 1 份' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '查看' }));
    expect(await within(screen.getByRole('main')).findByText(/正在查看历史快照/)).toBeTruthy();
    expect(
      within(screen.getByRole('banner', { name: '应用顶栏' })).getByText('正在查看历史快照'),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /数据档案/ }));
    /** restoredCard 选择恢复后相同角色的删除按钮。 */
    const restoredCard = screen.getByRole('heading', { name: '测试角色甲' }).closest('article')!;
    fireEvent.click(within(restoredCard).getByRole('button', { name: /更多档案操作/ }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '删除档案' }));
    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: '确认删除' }),
    );
    await waitFor(() => expect(screen.queryByRole('heading', { name: '测试角色甲' })).toBeNull());
    expect(screen.getByRole('heading', { name: '测试角色乙' })).toBeTruthy();
  });
});
