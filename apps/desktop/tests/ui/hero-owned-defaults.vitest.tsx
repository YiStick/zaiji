/** @file 验证形态默认真正连接当前账号，换角色、快照和式神后正确更新。 */
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { AccountSnapshot } from '../../src/shared/types/account-types';
import type { AccountReadState } from '../../src/features/account-read/overview';
import { useHeroPanel } from '../../src/features/soul-calculator/hooks/useHeroPanel';
import { SoulCalculatorPage } from '../../src/features/soul-calculator/SoulCalculatorPage';
import { getChoiceTrigger, openChoiceMenu, selectChoiceOption } from './ui-test-helpers';

it('首次采用最高实例，手动星级限制等级，切换式神后按当前角色重新取默认', async () => {
  /** 须佐最高五星32级；桃花妖最高四星12级。 */
  const account: AccountSnapshot = {
    heroes: [
      { heroId: 389, star: 5, level: 30, awake: 0 },
      { heroId: 389, star: 5, level: 32, awake: 1 },
      { heroId: 200, star: 4, level: 12, awake: 0 },
    ],
  };
  const { result } = renderHook(() => useHeroPanel(account));
  expect(result.current.selection).toMatchObject({ star: 5, level: 32 });
  expect(result.current.source).toBe('owned');
  await waitFor(() => expect(result.current.loading).toBe(false));
  const fiveAttack = result.current.base.attack;
  act(() => result.current.select({ star: 6 }));
  expect(result.current.selection.level).toBe(35);
  await waitFor(() => expect(result.current.base.attack).toBe(3179.05));
  act(() => result.current.select({ level: 32 }));
  expect(result.current.selection.level).toBe(35);
  act(() => result.current.select({ name: '桃花妖' }));
  expect(result.current.selection).toMatchObject({ star: 4, level: 12, awake: 'unawakened' });
  act(() => result.current.select({ name: '须佐之男' }));
  expect(result.current.selection).toMatchObject({ star: 5, level: 32 });
  await waitFor(() => expect(result.current.base.attack).toBe(fiveAttack));
  act(() => result.current.select({ name: '少羽大天狗' }));
  expect(result.current.selection).toMatchObject({ star: 6, level: 40, awake: 'none' });
  expect(result.current.source).toBe('fallback');
});

it('切账号和读取更新快照采用新最高实例，加载期间的旧请求不能覆盖当前形态', async () => {
  /** 一个账号只有五星，另一个账号有六星；晚到数据先被连续切换覆盖。 */
  const first: AccountSnapshot = { name: '虚构甲', heroes: [{ heroId: 389, star: 5, level: 32 }] };
  const second: AccountSnapshot = {
    name: '虚构乙',
    heroes: [{ heroId: 389, star: 6, level: 38, awake: 1 }],
  };
  const { result, rerender } = renderHook(({ account }) => useHeroPanel(account), {
    initialProps: { account: first },
  });
  rerender({ account: second });
  expect(result.current.selection).toMatchObject({ star: 6, level: 38 });
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current.selection.level).toBe(38);
  rerender({ account: { ...second, heroes: [{ heroId: 389, star: 6, level: 40, awake: 1 }] } });
  expect(result.current.base.attack).toBe(4154);
  rerender({ account: { name: '未收录角色', heroes: [] } });
  expect(result.current.selection).toMatchObject({ star: 6, level: 40 });
  expect(result.current.source).toBe('fallback');
});

it('实际页面先显示持有的五星32级，升六星后只允许35至40，未持有式神回退六星40级', async () => {
  /** 页面账号只持有两只须佐，最高实例为五星32级。 */
  const account = {
    data: {
      name: '虚构默认角色',
      heroes: [
        { heroId: 389, star: 5, level: 30 },
        { heroId: '389', star: 5, level: 32, awake: 1 },
      ],
      souls: [],
    },
    snapshots: {},
    activePid: 1,
    historyView: false,
    selectAccount: vi.fn(),
  } as unknown as AccountReadState;
  render(<SoulCalculatorPage account={account} goToReading={vi.fn()} />);
  const panel = screen.getByRole('region', { name: '式神基础面板' });
  const star = getChoiceTrigger('星级', panel);
  const level = getChoiceTrigger('等级', panel);
  expect([star.textContent?.trim(), level.textContent?.trim()]).toEqual(['5 星', '32 级']);
  const levelList5 = openChoiceMenu(level);
  expect(
    within(levelList5)
      .getAllByRole('option')
      .map((option) => option.textContent?.trim()),
  ).toEqual(['30 级', '31 级', '32 级', '33 级', '34 级', '35 级']);
  fireEvent.click(level);
  selectChoiceOption(star, '6 星');
  expect(level.textContent?.trim()).toBe('35 级');
  const levelList6 = openChoiceMenu(level);
  expect(
    within(levelList6)
      .getAllByRole('option')
      .map((option) => option.textContent?.trim()),
  ).toEqual(['35 级', '36 级', '37 级', '38 级', '39 级', '40 级']);
  fireEvent.click(level);
  await waitFor(() =>
    expect((within(panel).getByLabelText('攻击') as HTMLInputElement).value).toBe('3179.05'),
  );
  selectChoiceOption('选择式神参考面板', /^少羽大天狗/, panel);
  expect([star.textContent?.trim(), level.textContent?.trim()]).toEqual(['6 星', '40 级']);
  expect(
    within(panel).getByText('当前角色未读取到该式神实例，默认采用六星 40 级官方面板。'),
  ).toBeTruthy();
});
