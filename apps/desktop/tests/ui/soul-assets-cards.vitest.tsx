/** @file 验证游戏资产御魂使用公共卡片，保留分页、筛选、数字精度和未读取空态。 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { useAccountRead } from '../../src/features/account-read/hooks/useAccountRead';
import { useAccountLists } from '../../src/features/account-read/hooks/useAccountLists';
import { DataPanel } from '../../src/features/account-read/components/DataPanel';
import { setNumberDigits } from '../../src/shared/preferences/number-digits';
import type { AccountSnapshot } from '../../src/shared/types/account-types';
import { soulCardSnapshot } from '../soul-card-fixture';
import { selectChoiceOption, selectPaginationSize } from './ui-test-helpers';

/** 只隔离游戏读取与档案，筛选和分页使用正式控制器。 */
vi.mock('../../src/features/account-read/hooks/useBatchAccounts', () => ({
  useBatchAccounts: () => ({ selectLatest: vi.fn(), viewHistory: vi.fn(), read: vi.fn() }),
}));
/** snapshot 固定输入，控件状态、转换、分页与页面均使用正式实现。 */
const snapshot = soulCardSnapshot();

/** 挂载真实资产面板。@param props 可替换已读取与未知快照。@returns 使用真实筛选及分页的页面。 */
function AssetCardsHarness({ data = snapshot }: { readonly data?: AccountSnapshot }) {
  const account = useAccountRead();
  const view = useAccountLists({ ...account, data });
  return <DataPanel {...view} data={data} />;
}

beforeEach(() => {
  localStorage.clear();
  setNumberDigits(4);
});

it('默认十二张、下一页三张，数量切换重置分页，御魂分类不再显示表格', () => {
  render(<AssetCardsHarness />);
  fireEvent.click(screen.getByRole('tab', { name: /御魂/ }));
  expect(screen.queryByRole('table')).toBeNull();
  expect(screen.getAllByRole('article')).toHaveLength(12);
  fireEvent.click(screen.getByRole('button', { name: '下一页' }));
  expect(screen.getAllByRole('article')).toHaveLength(3);
  for (const size of [8, 9, 12]) {
    selectPaginationSize(size);
    expect(screen.getAllByRole('article')).toHaveLength(size);
    expect((screen.getByRole('button', { name: '上一页' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
  }
});

it('套装关键词、属性与号位筛选继续生效，精度变化只改变显示，固定属性独立可辨', () => {
  render(<AssetCardsHarness />);
  fireEvent.click(screen.getByRole('tab', { name: /御魂/ }));
  fireEvent.change(screen.getByLabelText('筛选数据'), { target: { value: '土蜘蛛' } });
  expect(screen.getAllByRole('article')).toHaveLength(3);
  expect(screen.getAllByRole('group', { name: '固定属性' })).toHaveLength(3);
  selectChoiceOption('最大小数位', '2 位');
  const first = screen.getAllByRole('article')[0];
  expect(within(first).getByText('+1.64')).toBeTruthy();
  expect(snapshot.souls![1].randomAttrs!.speedAdditionVal).toBe(1.64321);
  selectChoiceOption('御魂位置筛选', '5号位');
  expect(screen.queryByRole('article')).toBeNull();
  expect(screen.getByText('没有找到符合条件的数据')).toBeTruthy();
  selectChoiceOption('御魂位置筛选', '2号位');
  fireEvent.change(screen.getByLabelText('筛选数据'), { target: { value: '' } });
  selectChoiceOption('御魂套装属性筛选', '单件属性（首领御魂）');
  expect(screen.getAllByRole('article')).toHaveLength(7);
  expect(screen.queryByRole('table')).toBeNull();
});

it('未读取和已读取空库存分别反馈，不因卡片化混淆状态', () => {
  const view = render(<AssetCardsHarness data={{ souls: null }} />);
  fireEvent.click(screen.getByRole('tab', { name: /御魂/ }));
  expect(screen.getByText('数据尚未读取或读取失败，请重新读取账号。')).toBeTruthy();
  view.rerender(<AssetCardsHarness data={{ souls: [] }} />);
  expect(screen.getByText('没有找到符合条件的数据')).toBeTruthy();
  expect(screen.queryByRole('table')).toBeNull();
});
