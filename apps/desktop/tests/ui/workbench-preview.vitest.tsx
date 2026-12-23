/** @file 验证工作台默认视图、标签隐藏语义、状态保留与公共角色入口，不连接游戏。 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { rewardsForActivity } from '../../src/features/workbench/model/activity-rewards';
import { WorkbenchPreview } from '../preview-harness/workbench/WorkbenchPreview';
import { getChoiceTrigger, selectChoiceOption } from './ui-test-helpers';

/** 保存测试环境原有滚动接口，避免给其他测试遗留模拟方法。 */
const originalScrollTo = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollTo');

beforeEach(() => {
  /** 隐藏日历仍保持挂载，只模拟其浏览器尺寸和滚动接口。 */
  vi.stubGlobal(
    'ResizeObserver',
    class {
      /** 观察接口不模拟布局像素。 */
      observe() {}
      /** 测试退出时可正常释放观察。 */
      disconnect() {}
    },
  );
  Object.defineProperty(HTMLElement.prototype, 'scrollTo', { configurable: true, value: vi.fn() });
});

afterEach(() => {
  vi.unstubAllGlobals();
  if (originalScrollTo) Object.defineProperty(HTMLElement.prototype, 'scrollTo', originalScrollTo);
  else Reflect.deleteProperty(HTMLElement.prototype, 'scrollTo');
});

it('首次打开默认每日任务，其他卡片不占据可访问树，角色入口在顶栏', () => {
  render(<WorkbenchPreview />);
  expect(screen.getByRole('tab', { name: '每日任务 4/15' }).getAttribute('aria-selected')).toBe(
    'true',
  );
  expect(screen.getAllByRole('tabpanel')).toHaveLength(1);
  expect(screen.getByRole('heading', { name: '每日任务' })).toBeTruthy();
  expect(screen.queryByRole('heading', { name: '每周任务' })).toBeNull();
  expect(screen.queryByRole('heading', { name: '版本活动日历' })).toBeNull();
  expect(screen.queryByRole('heading', { name: '寄养累计' })).toBeNull();
  expect(screen.getAllByRole('tab').at(-1)?.textContent?.trim()).toBe('寄养累计');
  expect(
    getChoiceTrigger('切换角色', screen.getByRole('banner', { name: '应用顶栏' })),
  ).toBeTruthy();
  expect(within(screen.getByRole('main')).queryByRole('button', { name: '切换角色' })).toBeNull();
});

it('键盘切换四个标签，回来后保留勾选及筛选状态', async () => {
  render(<WorkbenchPreview />);
  fireEvent.keyDown(screen.getByRole('tab', { name: '每日任务 4/15' }), { key: 'ArrowRight' });
  fireEvent.click(screen.getByRole('checkbox', { name: '勋章商店' }));
  fireEvent.click(screen.getByRole('checkbox', { name: '仅看未完成' }));
  expect(screen.queryByRole('checkbox', { name: '勋章商店' })).toBeNull();
  fireEvent.keyDown(screen.getByRole('tab', { name: '每周任务 4/10' }), { key: 'End' });
  expect(screen.getByRole('heading', { name: '寄养累计' })).toBeTruthy();
  fireEvent.keyDown(screen.getByRole('tab', { name: '寄养累计' }), { key: 'ArrowLeft' });
  const calendarHeading = await screen.findByRole(
    'heading',
    { name: '版本活动日历' },
    { timeout: 5000 },
  );
  expect(calendarHeading).toBeTruthy();
  expect(screen.queryByRole('checkbox', { name: '仅看未完成' })).toBeNull();
  fireEvent.keyDown(screen.getByRole('tab', { name: '版本活动 9' }), { key: 'ArrowLeft' });
  expect((screen.getByRole('checkbox', { name: '仅看未完成' }) as HTMLInputElement).checked).toBe(
    true,
  );
  fireEvent.click(screen.getByRole('checkbox', { name: '仅看未完成' }));
  expect((screen.getByRole('checkbox', { name: '勋章商店' }) as HTMLInputElement).checked).toBe(
    true,
  );
  expect(screen.getAllByRole('tabpanel')).toHaveLength(1);
});

it('两日活动显示名称，悬停与点击都能查看当期御魂收益', async () => {
  render(<WorkbenchPreview />);
  fireEvent.click(screen.getByRole('tab', { name: '版本活动 9' }));
  /** panel 当前是版本活动，先检查没有核实资料的场景，再翻到周末御魂自选。 */
  const panel = within(screen.getByRole('tabpanel', { name: '版本活动 9' }));
  const eventButton = await panel.findByRole(
    'button',
    { name: '查看飞羽凌云详情' },
    { timeout: 5000 },
  );
  fireEvent.mouseEnter(eventButton);
  expect(screen.getByRole('tooltip').textContent).toContain('暂无已核实的奖励信息');
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(screen.queryByRole('tooltip')).toBeNull();
  fireEvent.click(panel.getByRole('button', { name: '下一周' }));
  fireEvent.click(panel.getByRole('button', { name: '下一周' }));

  /** bar 占用真实的两列日期，页面文字使用完整名称。 */
  const bar = panel.getByRole('button', { name: /^御魂自选，/ });
  expect(within(bar).getByText('御魂自选')).toBeTruthy();
  expect(bar.style.gridColumn).toMatch(/\/ span 2$/);
  fireEvent.mouseEnter(bar);
  /** tooltip 和 details 都展示相同收益，公告链接保留在可操作的详情中。 */
  const tooltip = screen.getByRole('tooltip');
  expect(tooltip.textContent).toContain('每天前 120 次');
  expect(bar.getAttribute('aria-describedby')).toBe(tooltip.id);
  fireEvent.mouseLeave(bar);
  expect(screen.queryByRole('tooltip')).toBeNull();
  fireEvent.click(bar);
  const details = within(panel.getByRole('region', { name: '活动时间详情' }));
  expect(details.getByText(/自选 4 种掉落御魂/)).toBeTruthy();
  expect(details.getByRole('link', { name: /11 月 25 日维护公告/ })).toBeTruthy();
  expect(rewardsForActivity({ title: '御魂自选', start: '2026-10-21' })).toBeUndefined();
});

it('寄养累计按角色展示，未读取不显示为零，切回后恢复当前角色的数值', () => {
  render(<WorkbenchPreview />);
  fireEvent.click(screen.getByRole('tab', { name: '寄养累计' }));
  /** panel 只定位当前可见面板，避免隐藏清单中的资源名称干扰断言。 */
  const panel = within(screen.getByRole('tabpanel', { name: '寄养累计' }));
  expect(panel.getByText('示例数据')).toBeTruthy();
  expect(panel.getByText('1,288')).toBeTruthy();
  expect(panel.getByText('624')).toBeTruthy();
  selectChoiceOption('切换角色', /晴川 · 示例副号/);
  expect(panel.getAllByText('0')).toHaveLength(2);
  expect(panel.queryByText('1,288')).toBeNull();
  selectChoiceOption('切换角色', /初雪 · 示例新号/);
  expect(panel.getAllByText('未读取')).toHaveLength(2);
  expect(panel.queryByText('0')).toBeNull();
  selectChoiceOption('切换角色', /朝月 · 示例主号/);
  expect(panel.getByText('1,288')).toBeTruthy();
  expect(screen.getByRole('tab', { name: '寄养累计' }).getAttribute('aria-selected')).toBe('true');
});

it('通过公共顶栏切换角色后，任务进度隔离并可恢复', () => {
  render(<WorkbenchPreview />);
  fireEvent.click(screen.getByRole('checkbox', { name: '结界寄养' }));
  expect(screen.getByRole('tab', { name: '每日任务 5/15' })).toBeTruthy();
  selectChoiceOption('切换角色', /初雪 · 示例新号/);
  expect(screen.getByRole('tab', { name: '每日任务 0/15' })).toBeTruthy();
  expect((screen.getByRole('checkbox', { name: '结界寄养' }) as HTMLInputElement).checked).toBe(
    false,
  );
  selectChoiceOption('切换角色', /朝月 · 示例主号/);
  expect(screen.getByRole('tab', { name: '每日任务 5/15' })).toBeTruthy();
  expect((screen.getByRole('checkbox', { name: '结界寄养' }) as HTMLInputElement).checked).toBe(
    true,
  );
});
