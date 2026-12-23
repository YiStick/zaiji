/** @file 验证契灵筛选与排序、角色和种类的实际交互。 */
import { fireEvent, render, screen } from '@testing-library/react';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/app/App';
import { getChoiceTrigger, selectChoiceOption, selectPaginationSize } from './ui-test-helpers';

/** bridge 模拟游戏读取接口，仅返回测试契灵。 */
const bridge = vi.hoisted(() => ({ invoke: vi.fn(), listen: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: bridge.invoke }));
vi.mock('@tauri-apps/api/event', () => ({ listen: bridge.listen }));

describe('契灵筛选', () => {
  beforeEach(() => {
    vi.stubGlobal('indexedDB', new IDBFactory());
    localStorage.clear();
    localStorage.setItem('zaiji-startup-page-v1', 'reading');
    bridge.invoke.mockReset();
    bridge.listen.mockReset();
    bridge.listen.mockResolvedValue(vi.fn());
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
              heroes: [],
              souls: [],
              items: [],
              realm_cards: [],
              hunlings: [
                { uid: 'normal', id: 100, star: 3, lv: 20, shiny: false, mark_gid: 1, marks: [] },
                { uid: 'shiny', id: 103, star: 6, lv: 20, shiny: true, mark_gid: 1, marks: [] },
                { uid: 'other', id: 101, star: 6, lv: 0, shiny: true, mark_gid: 3, marks: [] },
                {
                  uid: 'unknown',
                  id: 107,
                  star: null,
                  lv: null,
                  shiny: null,
                  mark_gid: null,
                  marks: [],
                },
              ],
            },
          },
        ];
      throw new Error('未知测试命令');
    });
  });

  it('按品级、角色和类型组合筛选，并在切换分类后重置', async () => {
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: /检测游戏客户端/ }));
    await screen.findByText('阴阳师客户端 1');
    fireEvent.click(screen.getByRole('checkbox', { name: '全选' }));
    fireEvent.click(screen.getByRole('button', { name: '读取选中账号' }));
    await screen.findByText(/读取完成/);
    fireEvent.click(screen.getByRole('button', { name: '关闭' }));
    await screen.findByRole('button', { name: '历史 1 份' });
    fireEvent.click(screen.getByRole('button', { name: /查看游戏资产/ }));
    /** 等待首次资产模块加载完成，再核对筛选交互。 */
    await vi.dynamicImportSettled();
    fireEvent.click(await screen.findByRole('tab', { name: /契灵/ }));
    expect(document.querySelectorAll('.hunling-card')).toHaveLength(4);
    expect(document.querySelector('.hunling-card')?.textContent).toContain('小黑');
    selectChoiceOption('契灵品级筛选', '绮彩');
    expect(document.querySelectorAll('.hunling-card')).toHaveLength(2);
    selectChoiceOption('契灵阴阳师或英杰筛选', '晴明');
    selectChoiceOption('契灵种类筛选', '小黑');
    expect(document.querySelectorAll('.hunling-card')).toHaveLength(1);
    expect(document.querySelector('.hunling-card')?.textContent).toContain('小黑');
    selectChoiceOption('契灵品级筛选', '3星');
    expect(screen.getByText('没有找到符合条件的数据')).toBeTruthy();
    selectChoiceOption('契灵种类筛选', '镇墓兽');
    expect(document.querySelector('.hunling-card')?.textContent).toContain('镇墓兽');
    fireEvent.click(screen.getByRole('tab', { name: /御魂/ }));
    fireEvent.click(screen.getByRole('tab', { name: /契灵/ }));
    expect(document.querySelectorAll('.hunling-card')).toHaveLength(4);
    expect(getChoiceTrigger('契灵品级筛选').textContent).toContain('全部品级');
  });

  it('卡片分页支持 8、9、12 项，切换分类共享选择并重置页码', async () => {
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
              heroes: [],
              souls: [],
              items: [],
              realm_cards: [],
              hunlings: Array.from({ length: 25 }, (_, i) => ({
                uid: `${i}`,
                name: `测试契灵${i}`,
                id: 100,
                shiny: false,
                lv: 0,
                marks: [],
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
    await screen.findByRole('button', { name: '历史 1 份' });
    fireEvent.click(screen.getByRole('button', { name: /查看游戏资产/ }));
    fireEvent.click(await screen.findByRole('tab', { name: /契灵/ }));
    expect(document.querySelectorAll('.hunling-card')).toHaveLength(12);
    expect(screen.getByText('测试契灵0')).toBeTruthy();
    expect(screen.queryByText('测试契灵12')).toBeNull();
    expect(document.querySelector('.pagination')?.textContent).toContain('第 1 / 3 页');
    fireEvent.click(screen.getByRole('button', { name: '下一页' }));
    expect(document.querySelectorAll('.hunling-card')).toHaveLength(12);
    expect(screen.getByText('测试契灵12')).toBeTruthy();
    expect(screen.queryByText('测试契灵0')).toBeNull();
    selectPaginationSize(8);
    expect(document.querySelectorAll('.hunling-card')).toHaveLength(8);
    expect(document.querySelector('.pagination')?.textContent).toContain('第 1 / 4 页');
    fireEvent.click(screen.getByRole('tab', { name: '外观资产' }));
    expect(getChoiceTrigger('每页显示条数').textContent).toContain('8 项');
    expect(document.querySelectorAll('.appearance-card')).toHaveLength(8);
    fireEvent.click(screen.getByRole('button', { name: '下一页' }));
    selectPaginationSize(9);
    expect(document.querySelectorAll('.appearance-card')).toHaveLength(9);
    expect(document.querySelector('.appearance-pagination')?.textContent).toMatch(/第 1 \/ \d+ 页/);
    fireEvent.change(screen.getByLabelText('搜索外观'), { target: { value: '灭道殉神' } });
    expect(document.querySelectorAll('.appearance-card')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: '每页显示条数' })).toBeNull();
    expect(document.querySelector('.pagination')).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: /式神碎片/ }));
    expect(screen.queryByRole('button', { name: '每页显示条数' })).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: /契灵/ }));
    expect(getChoiceTrigger('每页显示条数').textContent).toContain('9 项');
    expect(document.querySelectorAll('.hunling-card')).toHaveLength(9);
    selectPaginationSize(12);
    expect(document.querySelectorAll('.hunling-card')).toHaveLength(12);
    fireEvent.click(screen.getByRole('button', { name: '下一页' }));
    fireEvent.click(screen.getByRole('button', { name: '下一页' }));
    expect(document.querySelectorAll('.hunling-card')).toHaveLength(1);
    expect(screen.getByText('测试契灵24')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('筛选数据'), { target: { value: '测试契灵1' } });
    expect(document.querySelectorAll('.hunling-card')).toHaveLength(11);
    expect(document.querySelector('.pagination')).toBeNull();
    fireEvent.change(screen.getByLabelText('筛选数据'), { target: { value: '' } });
    expect(document.querySelector('.pagination')?.textContent).toContain('第 1 / 3 页');
  });
});
