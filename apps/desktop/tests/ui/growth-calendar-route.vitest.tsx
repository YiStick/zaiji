/** @file 验证养成规划入口、北京今天、单日四副本公示和整周对照。 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { App } from '../../src/app/App';

/** 原生调用使用空结果替身，验证过程中不连接游戏客户端。 */
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(async () => []) }));

afterEach(() => vi.restoreAllMocks());

it('从养成规划打开日历并查询同一周各副本的掉落', async () => {
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-11-24T16:30:00Z'));
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: '养成规划' }));
  /** menu 是侧栏入口，页面标题与面包屑共用同一名称。 */
  const menu = screen.getByRole('button', { name: '御魂日历' });
  fireEvent.click(menu);
  expect(await screen.findByRole('heading', { name: '御魂日历', level: 1 })).toBeTruthy();
  expect(menu.getAttribute('aria-current')).toBe('page');
  /** breadcrumbs 的末项显示与页面标题一致的名称。 */
  const breadcrumbs = screen.getByRole('navigation', { name: '面包屑' });
  expect(within(breadcrumbs).getByText('御魂日历')).toBeTruthy();
  const wedBtn = screen.getByRole('button', { name: /周三.*今天/ });
  expect(wedBtn.getAttribute('aria-current')).toBe('date');
  expect(wedBtn.classList.contains('z-soul-week-day')).toBe(true);
  /** daily 按当前星期一次展示四张副本卡，掉落名称通过副本区块核对。 */
  const daily = screen.getByRole('region', { name: '周三 · 11月25日' });
  const names = ['八岐大蛇', '业原火', '永生之海', '日轮之陨'];
  expect(
    within(daily)
      .getAllByRole('heading', { level: 3 })
      .map((heading) => heading.textContent),
  ).toEqual(names);
  expect(screen.queryByRole('combobox', { name: '御魂副本' })).toBeNull();
  const orochi = within(within(daily).getByRole('region', { name: '八岐大蛇' }));
  expect(orochi.getByText('御神木')).toBeTruthy();
  expect(orochi.getByText('片叶之苇')).toBeTruthy();
  expect(
    within(within(daily).getByRole('region', { name: '业原火' })).getByText('薙魂'),
  ).toBeTruthy();
  expect(
    within(within(daily).getByRole('region', { name: '日轮之陨' })).getByText('奉海图'),
  ).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: /周六/ }));
  expect(within(screen.getByRole('region', { name: '八岐大蛇' })).getByText('夜啼石')).toBeTruthy();
  expect(within(screen.getByRole('region', { name: '永生之海' })).getByText('恶楼')).toBeTruthy();
  expect(
    within(screen.getByRole('region', { name: '永生之海' })).queryByText('海月火玉'),
  ).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '整周概览' }));
  /** weekRows 将七个自然日对照到同一组副本列，查看整周后仍保留所选日期。 */
  await vi.dynamicImportSettled();
  const weekRows = within(await screen.findByRole('table', { name: '四个副本的整周掉落' }));
  expect(weekRows.getAllByRole('columnheader').map((heading) => heading.textContent)).toEqual([
    '日期',
    ...names,
  ]);
  expect(weekRows.getAllByRole('rowheader')).toHaveLength(7);
  expect(weekRows.getByRole('row', { name: /周日/ }).textContent).toContain('海月火玉');
  fireEvent.click(screen.getByRole('button', { name: '整周概览' }));
  expect(screen.getByRole('heading', { name: '周六 · 11月28日' })).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: /周日/ }));
  expect(
    within(screen.getByRole('region', { name: '永生之海' })).getByText('海月火玉'),
  ).toBeTruthy();
  expect(within(screen.getByRole('region', { name: '日轮之陨' })).getByText('飞缘魔')).toBeTruthy();
});
