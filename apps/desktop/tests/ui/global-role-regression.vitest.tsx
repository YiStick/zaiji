/** @file 从正式应用导航回归四个资产页面和工作台，验证顶栏唯一入口及当前角色一致性。 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { App } from '../../src/app/App';
import { saveArchive } from '../../src/features/account-read/services/archive-store';
import { pageDefinitions } from '../../src/shared/page-definitions';
import { workbenchSnapshots } from '../workbench-fixtures';
import { getChoiceTrigger, selectChoiceOption } from './ui-test-helpers';

/** bridge 仅读取受控账号档案，不能访问真实游戏。 */
const bridge = vi.hoisted(() => ({ invoke: vi.fn(), listen: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: bridge.invoke }));
vi.mock('@tauri-apps/api/event', () => ({ listen: bridge.listen }));

/** 在独立隔离工作线程内并行预热 6 个真实惰性页面模块，避免测试中串行冷编译叠加 CI 覆盖率抖动触发查询超时。 */
beforeAll(async () => {
  await Promise.all([
    import('../../src/app/ReadingPage'),
    import('../../src/features/account-read/GameAssetsPage'),
    import('../../src/features/soul-calculator/SoulCalculatorPage'),
    import('../../src/features/soul-discard/SoulDiscardPage'),
    import('../../src/features/team-presets/PlayerPlansPage'),
    import('../../src/features/workbench/WorkbenchPage'),
  ]);
}, 60_000);

beforeEach(async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  localStorage.clear();
  localStorage.setItem('zaiji-startup-page-v1', 'reading');
  bridge.invoke.mockReset().mockResolvedValue([]);
  bridge.listen.mockReset().mockResolvedValue(() => {});
  for (const [index, snapshot] of workbenchSnapshots.entries()) {
    await saveArchive({
      id: `role-${index}`,
      accountKey: `1:${snapshot.short_id}`,
      savedAt: snapshot.captured_at ?? '',
      snapshot,
    });
  }
});
afterEach(() => vi.unstubAllGlobals());

/** 通过全局入口切换。@param name 匿名角色名。@returns 无；页面自己接收共享账号状态。 */
function switchRole(name: string): void {
  selectChoiceOption('切换角色', new RegExp(name));
}

it('游戏资产、御魂计算、御魂整理和队伍预设共用唯一顶栏入口，互相切换后数据一致', async () => {
  render(<App />);
  await screen.findByRole('button', { name: '切换角色' });
  const main = screen.getByRole('main');
  fireEvent.click(screen.getByRole('button', { name: '数据分析' }));
  for (const id of ['game-assets', 'soul-calculator', 'soul-discard', 'team-presets'] as const) {
    /** title 来自真实页面资料；frame 仅定位当前可见页面，排除常驻计算器。 */
    const title = pageDefinitions[id].title;
    fireEvent.click(screen.getByRole('button', { name: title }));
    const heading = await within(main).findByRole('heading', { name: title, level: 1 });
    const frame = heading.closest('.page-frame');
    if (!(frame instanceof HTMLElement)) throw new Error('页面未使用公共框架');
    expect(screen.getAllByRole('button', { name: '切换角色' })).toHaveLength(1);
    expect(within(frame).queryByRole('button', { name: '切换角色' })).toBeNull();
    expect(frame.querySelector('.account-strip')).toBeNull();
    expect(within(frame).queryByText('当前账号')).toBeNull();
    const topbar = screen.getByRole('banner', { name: '应用顶栏' });
    expect(getChoiceTrigger('切换角色', topbar)).toBeTruthy();
    switchRole('回归角色甲');
    expect(getChoiceTrigger('切换角色', topbar).textContent).toContain('回归角色甲');
    expect(within(frame).queryByText('10 天')).toBeNull();
    if (id === 'soul-discard') {
      expect(within(frame).getByRole('button', { name: '确认规则并分析' })).toBeTruthy();
    }
    switchRole('回归角色乙');
    expect(getChoiceTrigger('切换角色', topbar).textContent).toContain('回归角色乙');
    expect(within(frame).queryByText('20 天')).toBeNull();
  }
  fireEvent.click(screen.getByRole('button', { name: '工作台' }));
  await within(main).findByRole('heading', { name: '工作台', level: 1 });
  fireEvent.click(screen.getByRole('tab', { name: '寄养累计' }));
  switchRole('回归角色甲');
  expect(await within(screen.getByRole('tabpanel')).findByText('128')).toBeTruthy();
  switchRole('回归角色乙');
  expect(within(screen.getByRole('tabpanel')).getAllByText('0')).toHaveLength(2);
  /** 导航期间仅允许账号列表及工作台方案面板的只读状态查询，禁止触发账号读取、进程扫描或游戏启动。 */
  const allowedReadonlyCommands = new Set([
    'list_multi_accounts',
    'list_layout_monitors',
    'instance_status',
  ]);
  expect(
    bridge.invoke.mock.calls.every(
      ([command]) => typeof command === 'string' && allowedReadonlyCommands.has(command),
    ),
  ).toBe(true);
}, 45000);

it('历史快照切换到其他角色后退出历史模式，切回时使用最新档案', async () => {
  await saveArchive({
    id: 'history-a',
    accountKey: '1:101',
    savedAt: '2026-11-01T00:00:00Z',
    snapshot: { ...workbenchSnapshots[0], signTotal: 5, captured_at: '2026-11-01T00:00:00Z' },
  });
  render(<App />);
  /** card 是甲角色自己的档案，历史列表按新到旧排列。 */
  const card = (await screen.findByRole('heading', { name: '回归角色甲' })).closest('article');
  if (!(card instanceof HTMLElement)) throw new Error('缺少角色档案卡片');
  fireEvent.click(within(card).getByRole('button', { name: '历史 2 份' }));
  fireEvent.click(
    within(await screen.findByRole('dialog')).getAllByRole('button', {
      name: '查看',
    })[1],
  );
  await within(screen.getByRole('main')).findByText(/正在查看历史快照/);
  expect(
    within(screen.getByRole('banner', { name: '应用顶栏' })).getByText('正在查看历史快照'),
  ).toBeTruthy();
  switchRole('回归角色乙');
  await waitFor(() => expect(screen.queryByText('正在查看历史快照')).toBeNull());
  expect(
    getChoiceTrigger('切换角色', screen.getByRole('banner', { name: '应用顶栏' })).textContent,
  ).toContain('回归角色乙');
  switchRole('回归角色甲');
  await waitFor(() =>
    expect(
      getChoiceTrigger('切换角色', screen.getByRole('banner', { name: '应用顶栏' })).textContent,
    ).toContain('回归角色甲'),
  );
  expect(screen.queryByText('正在查看历史快照')).toBeNull();
});
