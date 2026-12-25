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

it('成就按「待领奖 → 未完成 → 已完成」及固定阶梯序稳定排序', () => {
  /** 故意打乱输入顺序（复现游戏内字典遍历乱序），验证排序稳定性。 */
  const achievements = [
    { id: 31004, name: '秘闻副本·制霸', finished: true, claimed: true, rewards: [] },
    {
      id: 239,
      name: '非洲·大阴阳师',
      finished: false,
      claimed: false,
      current: 0,
      total: 500,
      rewards: [],
    },
    { id: 237, name: '非酋·高级', finished: true, claimed: true, rewards: [] },
    {
      id: 238,
      name: '非洲·阴阳师',
      finished: false,
      claimed: false,
      current: 0,
      total: 400,
      rewards: [],
    },
    { id: 236, name: '非酋·中级', finished: true, claimed: false, rewards: [] },
    { id: 235, name: '非酋·初级', finished: true, claimed: true, rewards: [] },
  ];
  render(<HonorsPanel data={{ achievements }} />);
  const titles = Array.from(
    document.querySelectorAll('.honor-achievement-title strong'),
    (node) => node.textContent,
  );
  expect(titles).toEqual([
    '非酋·中级',
    '非洲·阴阳师',
    '非洲·大阴阳师',
    '非酋·初级',
    '非酋·高级',
    '秘闻副本·制霸',
  ]);
});

it('未完成成就将进度条独立包裹于奖励上方，并为奖励图标提供统一外框', () => {
  const achievements = [
    {
      id: 238,
      name: '非洲·阴阳师',
      description: '连续400次召唤没有SSR',
      finished: false,
      claimed: false,
      current: 120,
      total: 400,
      points: 10,
      rewards: [
        { id: 900002, name: '勾玉', amount: 4000 },
        { id: 411, name: '契约书·御行达摩', amount: 5 },
      ],
    },
  ];
  render(<HonorsPanel data={{ achievements }} />);
  const card = screen.getByRole('article');
  const progressWrap = card.querySelector('.honor-achievement-progress');
  const rewardList = card.querySelector('.honor-reward-list');
  expect(progressWrap).toBeTruthy();
  expect(rewardList).toBeTruthy();
  expect(progressWrap?.querySelector('[role="progressbar"]')).toBeTruthy();
  expect(
    Boolean(
      progressWrap &&
      rewardList &&
      progressWrap.compareDocumentPosition(rewardList) & Node.DOCUMENT_POSITION_FOLLOWING,
    ),
  ).toBe(true);
  expect(card.querySelectorAll('.honor-reward-icon img')).toHaveLength(2);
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
