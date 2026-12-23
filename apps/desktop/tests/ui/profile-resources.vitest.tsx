/** @file 验证档案卡使用盘点图标和积分对应的段位徽记，兼容未读取与零余额。 */
import { render, screen, waitFor } from '@testing-library/react';
import { expect, it } from 'vitest';
import { ProfileResources } from '../../src/features/account-read/components/ProfileResources';

it('四个字段都有图标，2200 分使用七段徽记', async () => {
  /** view 使用有积分、零余额和缺失余额的虚构快照。 */
  const view = render(
    <ProfileResources snapshot={{ pvpScore: 2200, items: [{ id: 900002, amount: 0 }] }} />,
  );
  /** rankImage 是图片语义节点，必须请求七段原图。 */
  const rankImage = screen.getByRole('img', { name: '七段' });
  expect(rankImage.tagName).toBe('IMG');
  expect(screen.getByText('2,200 分')).toBeTruthy();
  expect(screen.getByText('0')).toBeTruthy();
  expect(screen.getAllByText('未读取')).toHaveLength(2);
  await waitFor(() => {
    /** sources 按界面顺序列出三项资源在盘点中共用的图片路径。 */
    const sources = Array.from(view.container.querySelectorAll('img'), (icon) =>
      icon.getAttribute('src'),
    );
    expect(sources).toEqual([
      '/assets/duel-ranks/rank-7.png',
      '/assets/resources/medal.png',
      '/assets/resources/energy.png',
      '/assets/resources/jade.png',
    ]);
  });

  view.rerender(<ProfileResources snapshot={{ pvpScore: 2400 }} />);
  await waitFor(() =>
    expect(screen.getByRole('img', { name: '八段' }).getAttribute('src')).toBe(
      '/assets/duel-ranks/rank-8.png',
    ),
  );

  view.rerender(<ProfileResources snapshot={{}} />);
  expect(screen.getAllByText('未读取')).toHaveLength(4);
  expect(screen.queryByRole('img', { name: '八段' })).toBeNull();
  await waitFor(() =>
    expect(view.container.querySelector('dt img')?.getAttribute('src')).toBe(
      '/assets/duel-ranks/score.png',
    ),
  );
});
