/** @file 验证玩家方案入口、页签、当前角色和完整御魂方案的历史兼容。 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { App } from '../../src/app/App';
import { saveArchive } from '../../src/features/account-read/services/archive-store';
import type { AccountSnapshot } from '../../src/shared/types/account-types';
import { presetSnapshot } from '../team-presets-fixture';
import { getChoiceTrigger, selectChoiceOption } from './ui-test-helpers';

/** 原生通信使用空结果替身，不启动客户端或连接游戏。 */
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(async () => []) }));

beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  localStorage.clear();
});
afterEach(() => vi.unstubAllGlobals());

/** 打开数据分析下的正式页面。@returns 等待实际页面标题渲染。 */
async function openPlayerPlans() {
  fireEvent.click(screen.getByRole('button', { name: '数据分析' }));
  fireEvent.click(screen.getByRole('button', { name: '玩家方案' }));
  return screen.findByRole('heading', { level: 1, name: '玩家方案' });
}

it('玩家方案默认打开队伍预设，两个页签都提供读取入口', async () => {
  render(<App />);
  await openPlayerPlans();
  expect(screen.getByRole('tabpanel', { name: '队伍预设' })).toBeTruthy();
  expect(screen.getByRole('heading', { name: '还没有读取账号' })).toBeTruthy();
  expect(screen.queryByText('此页面正在规划中，敬请期待。')).toBeNull();
  fireEvent.click(screen.getByRole('tab', { name: '御魂方案' }));
  expect(screen.getByRole('tabpanel', { name: '御魂方案' })).toBeTruthy();
  fireEvent.click(await screen.findByRole('button', { name: '前往数据档案' }));
  expect(await screen.findByRole('heading', { level: 1, name: '数据档案' })).toBeTruthy();
});

it('浏览未绑定方案并按实例匹配号位，切换角色后只显示该快照的配装', async () => {
  /** souls 同时覆盖实读次数、零次和缺少逐次记录的副属性。 */
  const souls = presetSnapshot.souls?.map((soul) => {
    if (soul.uid === 'bound-1') {
      return {
        ...soul,
        randomAttrs: { speedAdditionVal: 5, critRateAdditionVal: 0.03 },
        randomAttrRolls: [
          ['speedAdditionVal', 2.5],
          ['critRateAdditionVal', 0.03],
          ['speedAdditionVal', 2.5],
        ],
      };
    }
    if (soul.uid === 'bound-2') return { ...soul, randomAttrs: { speedAdditionVal: 2.5 } };
    return soul;
  });
  /** snapshots 分别模拟完整库、旧档案和已读取的空库。 */
  const snapshots: AccountSnapshot[] = [
    {
      ...presetSnapshot,
      name: '完整配装角色',
      captured_at: '2026-11-26T08:00:00Z',
      souls,
      soul_plans: [
        {
          index: 1,
          name: '秘闻用',
          uids: ['bound-2', 'bound-1', 'missing'],
          bindings: [{ heroUid: 'hero-a', teamId: 'team-a' }],
        },
        { index: 3, name: '备用配装', uids: ['current-1'], bindings: [] },
        { index: 4, name: '空', uids: [], bindings: [] },
      ],
      soul_plan_groups: [
        { id: 'daily', name: '日常配装', planIndices: [4, 1] },
        { id: 'spare', name: '备用分组', planIndices: [3] },
      ],
    },
    { ...presetSnapshot, name: '旧档角色', short_id: 2, captured_at: '2026-11-25T08:00:00Z' },
    {
      ...presetSnapshot,
      name: '空库角色',
      short_id: 3,
      captured_at: '2026-11-24T08:00:00Z',
      soul_plans: [],
    },
  ];
  for (const [index, snapshot] of snapshots.entries()) {
    await saveArchive({
      id: `player-plans-${index}`,
      accountKey: `1:${snapshot.short_id}`,
      savedAt: snapshot.captured_at ?? '',
      snapshot,
    });
  }
  render(<App />);
  await openPlayerPlans();
  await waitFor(() => expect(getChoiceTrigger('切换角色')).toBeTruthy());
  fireEvent.change(await screen.findByRole('searchbox', { name: '队伍名称' }), {
    target: { value: '魂十' },
  });
  fireEvent.keyDown(screen.getByRole('tab', { name: '队伍预设' }), { key: 'ArrowRight' });
  expect(document.activeElement).toBe(screen.getByRole('tab', { name: '御魂方案' }));
  /** firstDetail、firstSlot 和 secondSlot 分别定位方案及两种强化数据状态。 */
  const firstDetail = within(await screen.findByRole('article', { name: '御魂方案详情' }));
  const firstSlot = within(firstDetail.getByRole('region', { name: '1号位' }));
  const secondSlot = within(firstDetail.getByRole('region', { name: '2号位' }));
  expect(firstDetail.getByRole('heading', { name: '秘闻用' })).toBeTruthy();
  expect(firstSlot.getByText('+15')).toBeTruthy();
  expect(firstSlot.getByLabelText('强化 1 次').textContent).toBe('1 次');
  expect(firstSlot.getByLabelText('强化 0 次').textContent).toBe('0 次');
  expect(secondSlot.getByRole('group', { name: '强化次数未读取' })).toBeTruthy();
  expect(secondSlot.queryByText('—')).toBeNull();
  expect(screen.getByText('1 件方案御魂未在本次库存中找到。')).toBeTruthy();
  /** groupBar 为游戏原始分组，第一个分组的方案顺序与完整列表不同。 */
  const groupBar = screen.getByRole('group', { name: '游戏内御魂方案分组' });
  fireEvent.click(within(groupBar).getByRole('button', { name: /日常配装\s*2/ }));
  expect(screen.getByRole('heading', { name: '空' })).toBeTruthy();
  expect(screen.getAllByText('未配置')).toHaveLength(6);
  fireEvent.click(within(groupBar).getByRole('button', { name: /全部方案\s*3/ }));
  fireEvent.change(screen.getByRole('searchbox', { name: '查找方案' }), {
    target: { value: '备用' },
  });
  expect(screen.getByRole('heading', { name: '备用配装' })).toBeTruthy();
  expect(screen.getByText('未绑定队伍')).toBeTruthy();
  fireEvent.click(screen.getByRole('tab', { name: '队伍预设' }));
  expect(screen.getByDisplayValue('魂十')).toBeTruthy();
  fireEvent.click(screen.getByRole('tab', { name: '御魂方案' }));
  selectChoiceOption('切换角色', /旧档角色/);
  expect(await screen.findByText('这份快照没有保存游戏御魂方案')).toBeTruthy();
  expect(screen.queryByRole('article', { name: '御魂方案详情' })).toBeNull();
  expect(screen.queryByRole('heading', { name: '备用配装' })).toBeNull();
  selectChoiceOption('切换角色', /空库角色/);
  expect(await screen.findByRole('heading', { name: '暂无御魂方案' })).toBeTruthy();
});
