/** @file 验证近半年（180 天内）博主方案码四大平台筛选、来源提取标签与原生 eN... 码内规则预览。 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { CreatorSchemes } from '../../src/features/soul-discard/components/CreatorSchemes';
import { selectChoiceOption } from './ui-test-helpers';

it('仅保留近 180 天已核验博主（抖音吊哥 + 方寒 + 夜笙，共 10 份），彻底移除超期旧码', () => {
  render(<CreatorSchemes />);
  expect(screen.getByRole('heading', { name: '博主方案码（近半年）' })).toBeTruthy();
  expect(screen.getAllByRole('article')).toHaveLength(10);
  expect(screen.queryByRole('button', { name: 'yys小虫子_对弈冥灯' })).toBeNull();
  expect(screen.queryByRole('button', { name: '姝酱的小本本' })).toBeNull();
  expect(screen.getByRole('button', { name: '抖音吊哥' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'yys方寒' })).toBeTruthy();
  expect(screen.getByRole('button', { name: '夜笙从小就很困' })).toBeTruthy();
});

it('支持 B站/微博/抖音/小红书 四大平台筛选与作者、分类、练度联合筛选', () => {
  render(<CreatorSchemes />);
  const platformGroup = screen.getByRole('group', { name: '按来源平台筛选' });
  fireEvent.click(within(platformGroup).getByRole('button', { name: 'B站' }));
  expect(screen.getAllByRole('article')).toHaveLength(2);
  expect(screen.getByText(/视频帧提取 00:01/)).toBeTruthy();
  expect(screen.getByText('置顶评论')).toBeTruthy();

  fireEvent.click(within(platformGroup).getByRole('button', { name: '微博' }));
  expect(screen.getAllByRole('article')).toHaveLength(6);
  selectChoiceOption('方案分类', '强化码');
  selectChoiceOption('适用练度', '中练度');
  expect(screen.getByRole('heading', { name: '强化码 · yys方寒 15.5' })).toBeTruthy();
  expect(screen.getByAltText('yys方寒中练度强化码二维码').getAttribute('src')).toBe(
    '/assets/soul-schemes/fang-3.png',
  );

  selectChoiceOption('方案分类', '全部分类');
  selectChoiceOption('适用练度', '全部练度');
  fireEvent.click(within(platformGroup).getByRole('button', { name: '抖音' }));
  expect(screen.getAllByRole('article')).toHaveLength(2);
  expect(screen.getByRole('heading', { name: '弃置码 · 抖音吊哥 视频版' })).toBeTruthy();
  expect(screen.getByRole('heading', { name: '强化码 · 抖音吊哥 视频版' })).toBeTruthy();

  fireEvent.click(within(platformGroup).getByRole('button', { name: '小红书' }));
  expect(screen.getByText(/当前平台或筛选条件下暂无近半年已核验方案/)).toBeTruthy();
});

it('点击「查看码内规则」可原生解压 eN... 载荷并展示完整中文规则目录', async () => {
  render(<CreatorSchemes />);
  fireEvent.click(screen.getByRole('button', { name: '夜笙从小就很困' }));
  selectChoiceOption('方案分类', '弃置码');
  const btn = await screen.findByRole('button', { name: /查看码内规则（共 1 条）/ });
  fireEvent.click(btn);
  const dialog = screen.getByRole('dialog', { name: /码内规则目录 · 夜笙从小就很困/ });
  expect(await within(dialog).findByText(/无差别弃置1-6星/)).toBeTruthy();
  fireEvent.click(within(dialog).getByRole('button', { name: '关闭' }));
  expect(screen.queryByRole('dialog')).toBeNull();
});
