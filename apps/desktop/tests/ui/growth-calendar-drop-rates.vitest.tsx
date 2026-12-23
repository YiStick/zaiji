/** @file 验证御魂日历双页签、版本 B 目标速配、口径切换、预算试算、永生之海联动及 7 节说明弹窗。 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GrowthCalendarPage } from '../../src/features/growth-calendar/GrowthCalendarPage';
import * as dropRateCalc from '../../src/features/growth-calendar/model/drop-rate-calc';

/** 打开爆率与刷取建议页签并等待按需分片挂载完成。@returns 爆率页签按钮与面板元素。 */
async function openDropRatesTab() {
  const calendarTab = screen.getByRole('tab', { name: '每日御魂日历' });
  const ratesTab = screen.getByRole('tab', { name: '爆率与刷取建议' });
  expect(calendarTab.getAttribute('aria-selected')).toBe('true');
  expect(ratesTab.getAttribute('aria-selected')).toBe('false');
  fireEvent.click(ratesTab);
  await vi.dynamicImportSettled();
  expect(await screen.findByText('周常与限时优先（一档 & 二档上游）')).toBeTruthy();
  return { calendarTab, ratesTab };
}

describe('御魂日历 · 爆率与刷取建议（版本 B）', () => {
  afterEach(() => vi.restoreAllMocks());

  it('支持页签点击与键盘方向键切换，并完整响应 5 档目标速配与双口径切换', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-11-24T16:30:00Z'));
    render(<GrowthCalendarPage />);

    const { calendarTab, ratesTab } = await openDropRatesTab();
    /** 验证键盘 Home / End / ArrowLeft 切页签与修饰键忽略。 */
    fireEvent.keyDown(ratesTab, { key: 'ArrowLeft', ctrlKey: true });
    expect(ratesTab.getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(ratesTab, { key: 'Home' });
    expect(calendarTab.getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(calendarTab, { key: 'End' });
    expect(ratesTab.getAttribute('aria-selected')).toBe('true');

    /** 依次切换 5 档目标速配，核对策略横幅与卡片/魂本高亮态。 */
    const goalGroup = screen.getByRole('group', { name: '目标速配筛选' });
    fireEvent.click(within(goalGroup).getByRole('button', { name: '追散件一速' }));
    expect(screen.getByText('提速专项方案')).toBeTruthy();
    expect(
      document.querySelector('[data-priority-id="qi-ling"]')?.getAttribute('data-match-state'),
    ).toBe('recommended');
    expect(
      document.querySelector('[data-priority-id="liu-dao"]')?.getAttribute('data-match-state'),
    ).toBe('muted');
    expect(
      document.querySelector('[data-dungeon-group="hun-shi"]')?.getAttribute('data-match-state'),
    ).toBe('recommended');
    expect(
      document.querySelector('[data-dungeon-group="hun-tu"]')?.getAttribute('data-match-state'),
    ).toBe('muted');

    fireEvent.click(within(goalGroup).getByRole('button', { name: '综合攒六星' }));
    expect(screen.getByText('普通玩家最优解')).toBeTruthy();
    fireEvent.click(within(goalGroup).getByRole('button', { name: '周常精简清体' }));
    expect(screen.getByText('轻度 / 单刷友好')).toBeTruthy();
    fireEvent.click(within(goalGroup).getByRole('button', { name: '999 囤体取舍' }));
    expect(screen.getByText('周年庆前 3 个月')).toBeTruthy();
    fireEvent.click(within(goalGroup).getByRole('button', { name: '全览推荐' }));
    expect(screen.getByText('保一争二总原则')).toBeTruthy();

    /** 切换每百体产出与单六星体耗口径，核对基准横幅与卡片读数。 */
    expect(screen.getByText(/普通月活 300 = 3\.45–3\.57 六星 \/ 100 体/)).toBeTruthy();
    expect(screen.getByText('核正拆分：常态魂十 29.4 体')).toBeTruthy();
    const metricGroup = screen.getByRole('group', { name: '指标单位切换' });
    fireEvent.click(within(metricGroup).getByRole('button', { name: '体力 / 1 个六星' }));
    expect(screen.getByText(/普通月活 300 = 28–29 体 \/ 个六星/)).toBeTruthy();
    expect(screen.getAllByText('体/六星').length).toBeGreaterThan(0);
    fireEvent.click(within(metricGroup).getByRole('button', { name: '六星 / 100 体' }));
    expect(screen.getAllByText('六星/100体').length).toBeGreaterThan(0);
  });

  it('每周预算试算支持勾选实时重算与恢复默认，并支持永生之海跳回周一/周五日历', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-11-24T16:30:00Z'));
    render(<GrowthCalendarPage />);
    await openDropRatesTab();

    /** 默认四项周常预算为 2,160–2,260 体/周。 */
    expect(screen.getByTestId('dr-budget-total').textContent).toContain('2,160–2,260');
    expect(screen.getByTestId('dr-budget-six-stars').textContent).toBe('约 129+ 六星（不含真蛇）');

    /** 勾选附加项鸣契石与日蚀，并取消真蛇后核对实时汇总，再恢复默认。 */
    fireEvent.click(screen.getByRole('checkbox', { name: /\+ 10 鸣契石/ }));
    expect(screen.getByTestId('dr-budget-total').textContent).toContain('2,340–2,455');
    fireEvent.click(screen.getByRole('checkbox', { name: /真·八岐大蛇/ }));
    expect(screen.getByTestId('dr-budget-total').textContent).toContain('2,220–2,335');
    expect(screen.getByTestId('dr-budget-six-stars').textContent).toBe('约 129+ 六星');
    fireEvent.click(screen.getByRole('button', { name: '恢复默认' }));
    expect(screen.getByTestId('dr-budget-total').textContent).toContain('2,160–2,260');

    /** 点击永生之海卡片的「查看周一日历」，应切回每日御魂日历并选中周一（11月23日）。 */
    fireEvent.click(screen.getByRole('button', { name: '查看周一日历' }));
    expect(screen.getByRole('tab', { name: '每日御魂日历' }).getAttribute('aria-selected')).toBe(
      'true',
    );
    expect(screen.getByRole('heading', { name: '周一 · 11月23日' })).toBeTruthy();

    /** 切回爆率页签再点「查看周五日历」，应选中周五（11月27日）。 */
    fireEvent.click(screen.getByRole('tab', { name: '爆率与刷取建议' }));
    fireEvent.click(screen.getByRole('button', { name: '查看周五日历' }));
    expect(screen.getByRole('heading', { name: '周五 · 11月27日' })).toBeTruthy();
  });

  it('展示空相面灵气头像与真实出处直链，并能完整打开与关闭 7 节口径说明弹窗', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-11-24T16:30:00Z'));
    render(<GrowthCalendarPage />);
    await openDropRatesTab();

    /** 核对空相面灵气头像、B 站主页和两支核心原视频直链，以及头像加载失败兜底。 */
    const creditsRegion = screen.getByRole('region', { name: '数据支持与致谢' });
    const avatar = within(creditsRegion).getByRole('img', { name: '空相面灵气 头像' });
    expect(avatar).toBeTruthy();
    expect(avatar.getAttribute('width')).toBe('46');
    expect(avatar.getAttribute('height')).toBe('46');
    const links = within(creditsRegion).getAllByRole('link');
    const hrefs = links.map((link) => link.getAttribute('href'));
    expect(hrefs).toContain('https://space.bilibili.com/103379209');
    expect(hrefs).toContain('https://www.bilibili.com/video/BV1LYer6hEqj');
    expect(hrefs).toContain('https://www.bilibili.com/video/BV1ZJ4m1V7JK');

    /** 头像触发 onError 后平滑降级为首字徽章，不抛出异常。 */
    fireEvent.error(avatar);
    expect(within(creditsRegion).queryByRole('img', { name: '空相面灵气 头像' })).toBeNull();
    expect(within(creditsRegion).getByText('空')).toBeTruthy();

    /** 打开完整口径说明弹窗并核对全部 7 节标题与 5 支延伸复核视频，随后关闭弹窗。 */
    fireEvent.click(screen.getByRole('button', { name: '完整口径说明' }));
    const dialog = screen.getByRole('dialog', { name: '御魂刷取推荐说明' });
    expect(dialog).toBeTruthy();
    expect(within(dialog).getByText('先看目标，再分配体力')).toBeTruthy();
    expect(within(dialog).getByText('999 与普通月活 300 怎么取舍')).toBeTruthy();
    expect(within(dialog).getByText(/展开查看 5 支延伸复核视频/)).toBeTruthy();

    fireEvent.click(within(dialog).getByRole('button', { name: '关闭' }));
    expect(screen.queryByRole('dialog', { name: '御魂刷取推荐说明' })).toBeNull();

    /** 侧栏按钮同样可重新唤起口径说明弹窗。 */
    fireEvent.click(screen.getByRole('button', { name: '查看完整口径说明（7 节）' }));
    expect(screen.getByRole('dialog', { name: '御魂刷取推荐说明' })).toBeTruthy();
  });

  it('预算勾选、目标速配与口径切换严格隔离渲染，互不触发无关模块重算', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-11-24T16:30:00Z'));
    render(<GrowthCalendarPage />);
    await openDropRatesTab();

    /** 挂载完成后挂接纯函数间谍，验证交互期间各隔离边界零无效调用。 */
    const metricSpy = vi.spyOn(dropRateCalc, 'formatDropRateMetric');
    const barSpy = vi.spyOn(dropRateCalc, 'getDungeonBarPercent');
    const budgetSpy = vi.spyOn(dropRateCalc, 'calculateWeeklyBudget');

    /** 1. 勾选侧栏预算复选框：只重算侧栏预算，不重渲染左侧 7 张优先卡与 9 档魂本条形图。 */
    fireEvent.click(screen.getByRole('checkbox', { name: /\+ 10 鸣契石/ }));
    expect(budgetSpy).toHaveBeenCalledTimes(1);
    expect(metricSpy).toHaveBeenCalledTimes(0);
    expect(barSpy).toHaveBeenCalledTimes(0);

    /** 2. 切换目标速配：仅更新匹配态，不重渲染侧栏预算与 9 档魂本条形图内部轨道。 */
    budgetSpy.mockClear();
    fireEvent.click(
      within(screen.getByRole('group', { name: '目标速配筛选' })).getByRole('button', {
        name: '追散件一速',
      }),
    );
    expect(budgetSpy).toHaveBeenCalledTimes(0);
    expect(barSpy).toHaveBeenCalledTimes(0);

    /** 3. 切换指标口径：更新卡片与条形图读数，仍不触发侧栏预算重渲染。 */
    fireEvent.click(
      within(screen.getByRole('group', { name: '指标单位切换' })).getByRole('button', {
        name: '体力 / 1 个六星',
      }),
    );
    expect(budgetSpy).toHaveBeenCalledTimes(0);
    expect(metricSpy).toHaveBeenCalled();
    expect(barSpy).toHaveBeenCalled();
  });
});
