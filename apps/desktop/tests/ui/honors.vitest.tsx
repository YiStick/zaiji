/** @file 验证成就范围和徽章持有、未知状态。 */
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { HonorsPanel } from '../../src/features/account-read/components/HonorsPanel';

it('只展示指定成就并保留奖励', () => {
  /** 三条成就分别覆盖指定范围和排除范围。 */
  const achievements = [
    {
      id: 235,
      name: '非酋·初级',
      finished: true,
      claimed: true,
      rewards: [{ id: 900002, name: '勾玉', amount: 1000 }],
    },
    { id: 31004, name: '秘闻副本·制霸', finished: false, claimed: false, rewards: [] },
    { id: 1, name: '故事剧情', finished: true, claimed: true, rewards: [] },
  ];
  render(<HonorsPanel data={{ achievements }} />);
  expect(screen.getByText('非酋·初级')).toBeTruthy();
  expect(screen.getByText('秘闻副本·制霸')).toBeTruthy();
  expect(screen.queryByText('故事剧情')).toBeNull();
  expect(screen.getByText('勾玉')).toBeTruthy();
  expect(screen.getByText('× 1,000')).toBeTruthy();
  expect(screen.queryByText('共 2 条 · 第 1 / 1 页')).toBeNull();
  expect(screen.queryByRole('region', { name: '秘闻副本皮肤' })).toBeNull();
});

it('按账号徽章判断持有并保留未知状态', () => {
  /** 使用目录中的已持有徽章验证状态与样式。 */
  const { rerender } = render(<HonorsPanel data={{ badges: [{ id: 900401 }] }} />);
  fireEvent.click(screen.getByRole('button', { name: /徽章/ }));
  expect(
    screen.getByText('初级结界师').closest('article')?.classList.contains('badge-unheld'),
  ).toBe(false);
  fireEvent.change(screen.getByLabelText('搜索成就或徽章'), { target: { value: '中级结界师' } });
  expect(
    screen.getByText('中级结界师').closest('article')?.classList.contains('badge-unheld'),
  ).toBe(true);
  rerender(<HonorsPanel data={{}} />);
  expect(screen.getByText('中级结界师').closest('article')?.textContent).toContain('状态未读取');
});

it('应援只显示已获得的条目，其他未获得徽章仍可查询', () => {
  /** 同一账号有一个应援，其他场次的应援不应出现。 */
  const { rerender } = render(
    <HonorsPanel data={{ badges: [{ id: 950026, supportId: '279' }] }} />,
  );
  fireEvent.click(screen.getByRole('button', { name: /徽章/ }));
  fireEvent.change(screen.getByLabelText('搜索成就或徽章'), { target: { value: '应援' } });
  expect(screen.getByText('应援·中级')).toBeTruthy();
  expect(screen.queryByText('应援·高级')).toBeNull();
  expect(screen.getByAltText('应援式神：花鸟卷')).toBeTruthy();
  rerender(<HonorsPanel data={{}} />);
  expect(screen.queryByText('应援·中级')).toBeNull();
  fireEvent.change(screen.getByLabelText('搜索成就或徽章'), { target: { value: '中级结界师' } });
  expect(screen.getByText('中级结界师').closest('article')?.textContent).toContain('状态未读取');
});
