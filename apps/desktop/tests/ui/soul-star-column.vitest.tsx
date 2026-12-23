/** @file 卡片化后继续验证旧快照星级与强化独立、分页切换及特殊编号的未知边界。 */
import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { SoulGrid } from '../../src/features/account-read/components/SoulGrid';
import { buildAccountLists } from '../../src/features/account-read/model/account-lists';
import { soulStar } from '../../src/features/souls/souls';

it('旧快照六星未强化、五星已强化，卡片翻页继续保留真实星级', () => {
  const rows = buildAccountLists({
    souls: [
      { uid: 'six', name: '未强化六星', equipId: 120006, strongLevel: 0 },
      { uid: 'five', name: '已强化五星', equipId: 130005, strongLevel: 15 },
    ],
  }).souls!;
  const view = render(<SoulGrid rows={rows.slice(0, 1)} />);
  expect(screen.getByLabelText('星级 6 星')).toBeTruthy();
  expect(screen.getByLabelText('强化等级 +0')).toBeTruthy();
  view.rerender(<SoulGrid rows={rows.slice(1)} />);
  expect(screen.getByLabelText('星级 5 星')).toBeTruthy();
  expect(screen.getByLabelText('强化等级 +15')).toBeTruthy();
});

it('特殊、缺失及扩展编号仍显示星级未读取，不根据强化等级或末位补猜', () => {
  const rows = buildAccountLists({
    souls: [
      { uid: 'special', equipId: 180005, strongLevel: 15 },
      { uid: 'missing', strongLevel: 15 },
      { uid: 'extended', equipId: 120106, strongLevel: 15 },
    ],
  }).souls!;
  render(<SoulGrid rows={rows} />);
  expect(screen.getAllByLabelText('星级未读取')).toHaveLength(3);
  expect(screen.queryByLabelText('星级 6 星')).toBeNull();
  for (const invalid of [null, undefined, '120006', NaN, Infinity, 120006.5, 120000, 120007]) {
    expect(soulStar(invalid)).toBeNull();
  }
});
