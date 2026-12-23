/** @file 验证账号表格分页、未知星级保留及未读取数据的展示边界。 */
import { render, screen, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { DataTable } from '../../src/features/account-read/components/DataTable';
import { SoulGrid } from '../../src/features/account-read/components/SoulGrid';
import { buildAccountLists } from '../../src/features/account-read/model/account-lists';

it('未知星级位于其他页时仍保留列，当前页只展示对应记录', () => {
  /** rows 是两种结界卡，第二种含有无法识别星级的实例。 */
  const rows = [
    { id: 'known', name: '普通结界卡', star6: 2, total: 2 },
    { id: 'unknown', name: '待核实结界卡', unknownStar: 3, total: 3 },
  ];
  /** rerender 模拟翻页，表头应由完整筛选结果决定。 */
  const { rerender } = render(
    <DataTable tab="realm_cards" rows={rows} current={0} pageSize={1} unavailable={false} />,
  );
  expect(screen.getByRole('columnheader', { name: '星级未知' })).toBeTruthy();
  expect(screen.getByText('普通结界卡')).toBeTruthy();
  expect(screen.queryByText('待核实结界卡')).toBeNull();
  rerender(
    <DataTable tab="realm_cards" rows={rows} current={1} pageSize={1} unavailable={false} />,
  );
  expect(screen.getByRole('columnheader', { name: '星级未知' })).toBeTruthy();
  expect(screen.queryByText('普通结界卡')).toBeNull();
  expect(within(screen.getByRole('table')).getAllByText('3')).toHaveLength(2);
});

it('区分未读取与筛选结果为空，卡片分类保留空态而不生成表格', () => {
  /** rerender 模拟分类读取完成及切换到碎片卡片。 */
  const { rerender } = render(
    <DataTable tab="souls" rows={[]} current={0} pageSize={30} unavailable />,
  );
  expect(screen.getByText('数据尚未读取或读取失败，请重新读取账号。')).toBeTruthy();
  rerender(<DataTable tab="souls" rows={[]} current={0} pageSize={30} unavailable={false} />);
  expect(screen.getByText('没有找到符合条件的数据')).toBeTruthy();
  expect(screen.queryByText('数据尚未读取或读取失败，请重新读取账号。')).toBeNull();
  rerender(<DataTable tab="fragments" rows={[]} current={0} pageSize={12} unavailable={false} />);
  expect(screen.queryByRole('table')).toBeNull();
  expect(screen.getByText('没有找到符合条件的数据')).toBeTruthy();
});

it('御魂的未知属性、已读取空属性和零值仍分别表达', () => {
  /** rerender 模拟同一分类中已读取完整属性与缺失属性的快照。 */
  const { rerender } = render(
    <SoulGrid
      rows={
        buildAccountLists({
          souls: [
            {
              uid: 'soul',
              name: '测试御魂',
              equipId: 120006,
              baseAttrs: { speedAdditionVal: 0 },
              randomAttrs: {},
            },
          ],
        }).souls!
      }
    />,
  );
  expect(screen.getByText('+0')).toBeTruthy();
  expect(screen.getByText('无')).toBeTruthy();
  expect(screen.queryByText('未读取')).toBeNull();
  rerender(
    <SoulGrid
      rows={
        buildAccountLists({
          souls: [
            {
              uid: 'soul',
              name: '测试御魂',
              equipId: 120006,
              randomAttrs: { speedAdditionVal: 0 },
            },
          ],
        }).souls!
      }
    />,
  );
  expect(screen.getByText('未读取')).toBeTruthy();
  expect(screen.queryByText('无')).toBeNull();
  expect(screen.getByLabelText('强化次数未读取').textContent).toBe('—');
});
