/** @file 验证式神筛选按钮只显示图鉴总数与当前持有总数。 */
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { FragmentFilters } from '../../src/features/account-read/components/FragmentFilters';

it('显示图鉴种类和持有实例，点击分类并保留碎片筛选', () => {
  /** onSelect 用于确认按钮传递所选分类。 */
  const onSelect = vi.fn();
  /** rerender 用于检查同一公共组件的碎片模式。 */
  const { rerender } = render(
    <FragmentFilters
      heroes
      category="全部"
      onSelect={onSelect}
      rows={[
        { rarity: 'SP', isCatalogEntry: true, count: 3 },
        { rarity: 'SP', isCatalogEntry: true, count: 0 },
      ]}
    />,
  );
  expect(screen.getByRole('button', { name: 'SP 图鉴 2 · 持有 3' })).toBeTruthy();
  expect(screen.queryByText(/收录/)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'SP 图鉴 2 · 持有 3' }));
  expect(onSelect).toHaveBeenCalledWith('SP');
  rerender(
    <FragmentFilters category="全部" onSelect={onSelect} rows={[{ rarity: 'SP', amount: 5 }]} />,
  );
  expect(screen.getByRole('button', { name: 'SP 5 片' })).toBeTruthy();
});
