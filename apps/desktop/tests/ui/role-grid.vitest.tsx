/** @file 验证阴阳师与英杰立绘卡片、技能和资产页面接入。 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/app/App';
import { RoleGrid } from '../../src/features/account-read/components/RoleGrid';

/** bridge 模拟游戏读取结果，避免测试访问真实游戏。 */
const bridge = vi.hoisted(() => ({ invoke: vi.fn(), listen: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: bridge.invoke }));
vi.mock('@tauri-apps/api/event', () => ({ listen: bridge.listen }));

describe('阴阳师与英杰卡片', () => {
  beforeEach(() => {
    vi.stubGlobal('indexedDB', new IDBFactory());
    localStorage.clear();
    localStorage.setItem('zaiji-startup-page-v1', 'reading');
    bridge.invoke.mockReset();
    bridge.listen.mockReset();
    bridge.listen.mockResolvedValue(vi.fn());
  });

  it('显示对应原始立绘、读取等级、御灵和可展开的技能', () => {
    render(
      <RoleGrid
        rows={[
          {
            heroId: 10,
            heroUid: 'a',
            name: '晴明',
            level: 60,
            spiritName: '神龙',
            spiritLevel: 40,
            skills: [{ skill_id: 1003, level: 5 }],
          },
          { heroId: 15, heroUid: 'b', name: '源赖光', skills: null },
        ]}
      />,
    );
    /** cards 为账号中的两个不同角色。 */
    const cards = screen.getAllByRole('article');
    expect(cards[0].querySelector('.role-card-art')?.getAttribute('src')).toBe(
      '/assets/roles/10.png',
    );
    expect(cards[0].textContent).toContain('阴阳师');
    expect(cards[0].textContent).toContain('60级');
    expect(cards[0].textContent).toContain('神龙');
    expect(cards[0].textContent).toContain('40级');
    fireEvent.focus(within(cards[0]).getByRole('button', { name: '基础术式，5级' }));
    expect(screen.getByRole('tooltip').textContent).toContain('基础术式');
    expect(cards[1].querySelector('.role-card-art')?.getAttribute('src')).toBe(
      '/assets/roles/15.png',
    );
    expect(cards[1].textContent).toContain('英杰');
    expect(cards[1].textContent).toContain('技能未读取');
    expect(cards[1].textContent).toContain('等级未读取');
  });

  it('源赖光技能 1505 正常显示无畏名称、图标与等级说明', () => {
    render(
      <RoleGrid
        rows={[
          {
            heroId: 15,
            heroUid: 'minamoto',
            name: '源赖光',
            level: 60,
            spiritName: '鬼兵部',
            spiritLevel: 40,
            skills: [{ skill_id: 1505, level: 4 }],
          },
        ]}
      />,
    );
    const button = screen.getByRole('button', { name: '无畏，4级' });
    expect(button.querySelector('img')?.getAttribute('src')).toBe(
      '/assets/skills/game-ef2d9057eb63d2a5c3bd3c82a50036d7a0924c0343339762dbe539e5fe4f3f85.png',
    );
    fireEvent.focus(button);
    expect(screen.getByRole('tooltip').textContent).toContain('每层使速度提升2%');
  });

  it('阴阳师和英杰分组排列，不遗漏未知类别', () => {
    render(
      <RoleGrid
        rows={[
          { heroId: 15, name: '源赖光', heroUid: 'a' },
          { heroId: 13, name: '源博雅', heroUid: 'b' },
          { heroId: 10, name: '晴明', heroUid: 'c' },
          { heroId: 16, name: '藤原道长', heroUid: 'd' },
          { heroId: 11, name: '神乐', heroUid: 'e' },
          { heroId: 12, name: '八百比丘尼', heroUid: 'f' },
          { heroId: 99, name: '未知角色', heroUid: 'g' },
        ]}
      />,
    );
    /** groups 为按角色类别排列的独立网格。 */
    const groups = document.querySelectorAll('.role-grid');
    expect(Array.from(groups, (group) => group.getAttribute('data-role-group'))).toEqual([
      'onmyoji',
      'champions',
      'other',
    ]);
    expect(groups[0].querySelectorAll('.role-card')).toHaveLength(4);
    expect(groups[1].querySelectorAll('.role-card')).toHaveLength(2);
    expect(groups[2].textContent).toContain('未知角色');
  });

  it('在游戏资产中使用卡片并按账号角色及御灵记录关联', async () => {
    bridge.invoke.mockImplementation(async (command: string) => {
      if (command === 'list_game_clients') return [{ pid: 10 }];
      if (command === 'read_batch_players')
        return [
          {
            pid: 10,
            state: 'success',
            data: {
              name: '测试角色',
              server_id: 10017,
              short_id: 1001,
              souls: [],
              items: [],
              realm_cards: [],
              heroes: [
                {
                  heroId: 10,
                  heroUid: 'hero',
                  name: '晴明',
                  level: 60,
                  skills: [{ skill_id: 1003, level: 5 }],
                },
                { heroId: 900, name: '神龙', level: 40 },
              ],
            },
          },
        ];
      throw new Error('未知测试命令');
    });
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: /检测游戏客户端/ }));
    await screen.findByText('阴阳师客户端 1');
    fireEvent.click(screen.getByRole('checkbox', { name: '全选' }));
    fireEvent.click(screen.getByRole('button', { name: '读取选中账号' }));
    await screen.findByText(/读取完成/);
    fireEvent.click(screen.getByRole('button', { name: '关闭' }));
    fireEvent.click(screen.getByRole('button', { name: /查看游戏资产/ }));
    /** 首次按需导入包含参考资料，先等模块到达再验证角色卡片。 */
    await vi.dynamicImportSettled();
    fireEvent.click(await screen.findByRole('tab', { name: /阴阳师\/英杰/ }));
    expect(document.querySelectorAll('.role-card')).toHaveLength(1);
    expect(document.querySelector('.role-card')?.textContent).toContain('神龙');
    expect(document.querySelector('.role-card')?.textContent).toContain('40级');
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByLabelText('每页卡片数量')).toBeNull();
    expect(screen.queryByRole('button', { name: '下一页' })).toBeNull();
  });

  it('角色分类不分页，超过其他卡片页大小时也显示全部实例', async () => {
    bridge.invoke.mockImplementation(async (command: string) => {
      if (command === 'list_game_clients') return [{ pid: 10 }];
      if (command === 'read_batch_players')
        return [
          {
            pid: 10,
            state: 'success',
            data: {
              name: '测试角色',
              server_id: 10017,
              short_id: 1001,
              souls: [],
              items: [],
              realm_cards: [],
              heroes: Array.from({ length: 13 }, (_, index) => ({
                heroId: 10,
                heroUid: `role-${index}`,
                name: '晴明',
                skills: [],
              })),
            },
          },
        ];
      throw new Error('未知测试命令');
    });
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: /检测游戏客户端/ }));
    await screen.findByText('阴阳师客户端 1');
    fireEvent.click(screen.getByRole('checkbox', { name: '全选' }));
    fireEvent.click(screen.getByRole('button', { name: '读取选中账号' }));
    await screen.findByText(/读取完成/);
    fireEvent.click(screen.getByRole('button', { name: '关闭' }));
    fireEvent.click(screen.getByRole('button', { name: /查看游戏资产/ }));
    fireEvent.click(await screen.findByRole('tab', { name: /阴阳师\/英杰/ }));
    expect(document.querySelectorAll('.role-card')).toHaveLength(13);
    expect(screen.queryByLabelText('每页卡片数量')).toBeNull();
    expect(screen.queryByRole('button', { name: '下一页' })).toBeNull();
  });
});
