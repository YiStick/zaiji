/** @file 验证正式工作台不加载示例数据、完整清单、角色隔离和重启恢复。 */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { WorkbenchPage } from '../../src/features/workbench/WorkbenchPage';
import { WorkbenchTasks } from '../../src/features/workbench/components/WorkbenchTasks';
import type { VersionActivity } from '../../src/shared/types/workbench-types';
import { workbenchSnapshots } from '../workbench-fixtures';

beforeEach(() => vi.stubGlobal('indexedDB', new IDBFactory()));
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('逢魔说明随当天日期更新，保留原任务编号和手动勾选', () => {
  /** view 用日期属性更新验证展示接线，不替换首领规则。 */
  const view = render(
    <WorkbenchTasks
      period="daily"
      checked={['fengmo']}
      disabled={false}
      recordReady
      today="2026-11-14"
      onToggle={vi.fn()}
    />,
  );
  expect(screen.getByText('17:00 后 · 胧车')).toBeTruthy();
  view.rerender(
    <WorkbenchTasks
      period="daily"
      checked={['fengmo']}
      disabled={false}
      recordReady
      today="2026-11-15"
      onToggle={vi.fn()}
    />,
  );
  expect(screen.getByText('17:00 后 · 夜荒魂')).toBeTruthy();
  expect((screen.getByRole('checkbox', { name: '逢魔之时' }) as HTMLInputElement).checked).toBe(
    true,
  );
});

it('无角色时展示读取提示，清单完整但不可写，不显示示例资源', () => {
  /** onReading 验证空状态的导航，不自动访问游戏。 */
  const onReading = vi.fn();
  render(<WorkbenchPage snapshot={null} onReading={onReading} />);
  expect(screen.getByRole('tab', { name: '每日任务' }).getAttribute('aria-selected')).toBe('true');
  expect(screen.getAllByRole('checkbox')).toHaveLength(16);
  expect(screen.getByRole('checkbox', { name: '年兽与石距' })).toBeTruthy();
  expect(
    screen
      .getAllByRole('checkbox')
      .slice(1, 5)
      .map((item) => item.getAttribute('aria-label')),
  ).toEqual(['结界寄养', '地域鬼王', '年兽与石距', '金币与经验妖怪']);
  expect(screen.getByRole('checkbox', { name: '亲友协战50次' })).toBeTruthy();
  expect(screen.getAllByRole('checkbox')[5].getAttribute('aria-label')).toBe('大神每日签到');
  expect(screen.queryByRole('progressbar')).toBeNull();
  expect((screen.getByRole('checkbox', { name: '结界寄养' }) as HTMLInputElement).disabled).toBe(
    true,
  );
  expect(screen.queryByText('示例数据')).toBeNull();
  expect(screen.queryByRole('button', { name: /收起清单|展开清单/ })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '读取数据' }));
  expect(onReading).toHaveBeenCalledOnce();
});

it('勾选按角色独立保存，切换和卸载后可以恢复，资源也跟随当前角色', async () => {
  /** view 在同一个组件实例切换角色，覆盖正式顶栏传入新快照的行为。 */
  const view = render(<WorkbenchPage snapshot={workbenchSnapshots[0]} onReading={vi.fn()} />);
  await waitFor(() =>
    expect((screen.getByRole('checkbox', { name: '结界寄养' }) as HTMLInputElement).disabled).toBe(
      false,
    ),
  );
  fireEvent.click(screen.getByRole('checkbox', { name: '结界寄养' }));
  await screen.findByRole('tab', { name: '每日任务 1/15' });
  fireEvent.click(screen.getByRole('tab', { name: '寄养累计' }));
  expect(screen.getByText('128')).toBeTruthy();
  expect(screen.getByText('64')).toBeTruthy();
  expect(within(screen.getByRole('tabpanel')).getByText(/读取于/)).toBeTruthy();
  expect(screen.queryByText('示例数据')).toBeNull();
  view.rerender(<WorkbenchPage snapshot={workbenchSnapshots[1]} onReading={vi.fn()} />);
  expect(within(screen.getByRole('tabpanel')).getAllByText('0')).toHaveLength(2);
  expect(screen.queryByText('128')).toBeNull();
  fireEvent.click(await screen.findByRole('tab', { name: '每日任务 0/15' }));
  await waitFor(() =>
    expect((screen.getByRole('checkbox', { name: '结界寄养' }) as HTMLInputElement).disabled).toBe(
      false,
    ),
  );
  expect((screen.getByRole('checkbox', { name: '结界寄养' }) as HTMLInputElement).checked).toBe(
    false,
  );
  view.unmount();
  render(<WorkbenchPage snapshot={workbenchSnapshots[0]} onReading={vi.fn()} />);
  await screen.findByRole('tab', { name: '每日任务 1/15' });
  expect((screen.getByRole('checkbox', { name: '结界寄养' }) as HTMLInputElement).checked).toBe(
    true,
  );
  fireEvent.click(screen.getByRole('tab', { name: '每周任务 0/10' }));
  expect(screen.getAllByRole('checkbox')).toHaveLength(11);
  expect(screen.getAllByRole('checkbox')[4].getAttribute('aria-label')).toBe('御魂与御灵券兑换');
  expect(screen.getAllByRole('checkbox').at(-1)?.getAttribute('aria-label')).toBe('魅力商店');
  expect(screen.getByRole('checkbox', { name: '永生之海翻倍奖励' })).toBeTruthy();
  expect(screen.getByRole('checkbox', { name: '真蛇2次' })).toBeTruthy();
});

it('旧档案和分类失败分别提示重新读取，完整空日历才显示无活动', async () => {
  /** view 保留同一身份，只替换读取协议字段，不能误用上次成功资源。 */
  const view = render(
    <WorkbenchPage snapshot={{ server_id: 1, short_id: 101 }} onReading={vi.fn()} />,
  );
  fireEvent.click(screen.getByRole('tab', { name: '寄养累计' }));
  expect(within(screen.getByRole('tabpanel')).getAllByText('未读取')).toHaveLength(2);
  view.rerender(
    <WorkbenchPage
      snapshot={{
        server_id: 1,
        short_id: 101,
        errors: { unclaimed_foster_reward: 'failed', activity_calendar: 'failed' },
      }}
      onReading={vi.fn()}
    />,
  );
  expect(screen.getAllByText('读取失败')).toHaveLength(2);
  expect(screen.getByRole('alert').textContent).toContain('寄养累计读取失败');
  fireEvent.click(screen.getByRole('tab', { name: '版本活动' }));
  expect((await screen.findByRole('alert')).textContent).toContain('活动时间读取失败');
  view.rerender(<WorkbenchPage snapshot={workbenchSnapshots[0]} onReading={vi.fn()} />);
  expect(await screen.findByText(/这段时间没有该分类的活动/)).toBeTruthy();
});

it('到达北京时间截止时刻后移除活动、旧详情和分类计数', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-11-11T09:59:59Z'));
  /** todayEvent 在北京时间 18:00 截止；expired 和 upcoming 仍与默认日期轴相交。 */
  const todayEvent: VersionActivity = {
    id: 'today',
    title: '今日限时活动',
    category: '精彩活动',
    start: '2026-11-11',
    end: '2026-11-11',
    startTime: '08:00',
    endTime: '18:00',
  };
  const expired: VersionActivity = {
    ...todayEvent,
    id: 'expired',
    title: '昨日活动',
    category: '版本活动',
    start: '2026-11-10',
    end: '2026-11-10',
  };
  const upcoming: VersionActivity = {
    ...todayEvent,
    id: 'upcoming',
    title: '明日活动',
    category: '外观上架',
    start: '2026-11-12',
    end: '2026-11-13',
  };
  /** view、panel、filters、overview 分别定位正式页、日历、分类和概览，沿用同一时钟。 */
  const view = render(
    <WorkbenchPage
      snapshot={{ activity_calendar: [expired, todayEvent, upcoming] }}
      onReading={vi.fn()}
    />,
  );
  fireEvent.click(screen.getByRole('tab', { name: '版本活动 2' }));
  await act(() => vi.dynamicImportSettled());
  const panel = within(screen.getByRole('tabpanel'));
  const filters = within(panel.getByRole('group', { name: '活动分类' }));
  const overview = within(screen.getByRole('region', { name: '任务概览' }));
  expect(panel.queryByRole('button', { name: '查看昨日活动详情' })).toBeNull();
  expect(filters.queryByRole('button', { name: /版本活动/ })).toBeNull();
  expect(panel.getByRole('button', { name: '查看明日活动详情' })).toBeTruthy();
  fireEvent.click(filters.getByRole('button', { name: /精彩活动\s*1/ }));
  expect(panel.getByRole('heading', { name: '今日限时活动' })).toBeTruthy();
  expect(panel.getByText('活动今日结束').textContent).toBe('1 项活动今日结束');
  expect(overview.getByText('进行中活动').nextElementSibling?.textContent).toBe('1 项');

  act(() => vi.advanceTimersByTime(1000));
  expect(screen.getByRole('tab', { name: '版本活动 1' })).toBeTruthy();
  expect(panel.queryByText('今日限时活动')).toBeNull();
  expect(filters.queryByRole('button', { name: /精彩活动/ })).toBeNull();
  expect(filters.getByRole('button', { name: /全部\s*1/ }).getAttribute('aria-pressed')).toBe(
    'true',
  );
  expect(panel.getByText('活动今日结束').textContent).toBe('0 项活动今日结束');
  expect(overview.getByText('进行中活动').nextElementSibling?.textContent).toBe('0 项');
  expect(panel.getByRole('heading', { name: '明日活动' })).toBeTruthy();

  fireEvent.click(panel.getByRole('button', { name: '上一周' }));
  expect(panel.queryByRole('button', { name: '查看昨日活动详情' })).toBeNull();
  expect(panel.queryByRole('button', { name: '查看今日限时活动详情' })).toBeNull();
  view.rerender(
    <WorkbenchPage snapshot={{ activity_calendar: [expired, todayEvent] }} onReading={vi.fn()} />,
  );
  expect(screen.getByRole('tab', { name: '版本活动 0' })).toBeTruthy();
  expect(panel.getByText(/这段时间没有该分类的活动/)).toBeTruthy();
  expect(panel.queryByRole('region', { name: '活动时间详情' })).toBeNull();
});
