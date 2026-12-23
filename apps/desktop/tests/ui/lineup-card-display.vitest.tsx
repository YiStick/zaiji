/** @file 验证推荐卡片、详情共享策略、达摩图标与原作者/整理者外链署名的显示。 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { LineupRecommendationsPage } from '../../src/features/lineup-recommendations/LineupRecommendationsPage';

it('顶部显示妖术而非角色类别，自由成员在卡片和详情均用达摩图标且整理者支持外链直达', () => {
  render(<LineupRecommendationsPage />);
  /** card 选择第一个同名方案，不把成员子 article 误当阵容卡。 */
  const card = screen.getAllByRole('article', { name: '魂十 9S' })[0];
  expect(within(card).getAllByText('妖术')).toHaveLength(6);
  expect(within(card).queryByText('自由位置')).toBeNull();
  expect(
    within(card)
      .getAllByRole('img', { name: '任意式神头像' })
      .every((image) => image.getAttribute('src') === '/assets/shikigami/412.png'),
  ).toBe(true);
  expect(within(card).getByText('原作者：未注明')).toBeTruthy();

  /** 整理者含已核实合集视频外链，点击以安全新窗口打开。 */
  const curatorLink = within(card).getByRole('link', { name: '大肾2023' });
  expect(curatorLink.getAttribute('href')).toBe('https://www.bilibili.com/video/BV1nGn86uEMW/');
  expect(curatorLink.getAttribute('target')).toBe('_blank');
  expect(curatorLink.getAttribute('rel')).toBe('noopener noreferrer');

  fireEvent.click(within(card).getByRole('button', { name: '配置详情' }));
  /** dialog 只检查当前打开的详情摘要与署名，不混入背后列表。 */
  const dialog = screen.getByRole('dialog');
  const summaryGroup = within(dialog).getByRole('group', { name: '阵容成员' });
  expect(within(summaryGroup).getAllByRole('img', { name: '任意式神头像' })).toHaveLength(2);
  expect(within(dialog).getByText('原作者：未注明')).toBeTruthy();
  expect(within(dialog).getByRole('link', { name: '大肾2023' }).getAttribute('href')).toBe(
    'https://www.bilibili.com/video/BV1nGn86uEMW/',
  );
});

it('已署名阵容在卡片和详情中都显示原作者可点击外链', () => {
  render(<LineupRecommendationsPage />);
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: '魂王20-21S' } });
  const card = screen.getByRole('article', { name: /魂王20-21S/ });
  const authorLink = within(card).getByRole('link', { name: 'TheresaTheEterna' });
  expect(authorLink.getAttribute('href')).toBe('https://www.bilibili.com/video/BV1me1TzwE83/');
  expect(authorLink.getAttribute('target')).toBe('_blank');

  fireEvent.click(within(card).getByRole('button', { name: '配置详情' }));
  const dialog = screen.getByRole('dialog');
  expect(within(dialog).getByRole('link', { name: 'TheresaTheEterna' }).getAttribute('href')).toBe(
    'https://www.bilibili.com/video/BV1me1TzwE83/',
  );
});
