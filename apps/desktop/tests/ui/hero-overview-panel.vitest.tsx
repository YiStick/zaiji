/** @file 核验新版式神总览页签 UI：顶部统计交互、鬼武达摩条件显示、预警卡片与上线倒序卡片网格。 */
import { useState } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { HeroOverviewPanel } from '../../src/features/account-read/components/HeroOverviewPanel';
import { buildAccountLists } from '../../src/features/account-read/model/account-lists';
import type { AccountSnapshot } from '../../src/shared/types/account-types';

const sampleSnapshot: AccountSnapshot = {
  signTotal: 1680,
  collected_hero_ids: [611, 607, 602, 330, 294],
  heroes: [
    {
      heroId: 611,
      name: '大天狗·高天铁羽',
      skills: [
        { skill_id: 1, level: 1 },
        { skill_id: 2, level: 1 },
        { skill_id: 3, level: 1 },
      ],
    },
    {
      heroId: 611,
      name: '大天狗·高天铁羽',
      skills: [
        { skill_id: 1, level: 1 },
        { skill_id: 2, level: 1 },
        { skill_id: 3, level: 1 },
      ],
    },
    {
      heroId: 602,
      name: '天火命铃彦姬',
      skills: [
        { skill_id: 1, level: 5 },
        { skill_id: 2, level: 5 },
        { skill_id: 3, level: 5 },
      ],
    },
    {
      heroId: 330,
      name: '不知火',
      skills: [
        { skill_id: 1, level: 5 },
        { skill_id: 2, level: 5 },
        { skill_id: 3, level: 5 },
      ],
    },
    { heroId: 411, name: '御行达摩' },
    { heroId: 499, name: '鬼武达摩', star: 5, guiwuSignDays: 42 },
  ],
};

function OverviewHarness({ snapshot }: { readonly snapshot: AccountSnapshot }) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('全部');
  const lists = buildAccountLists(snapshot);
  return (
    <HeroOverviewPanel
      data={snapshot}
      heroRows={lists.heroes}
      query={query}
      onQueryChange={setQuery}
      category={category}
      onCategoryChange={setCategory}
    />
  );
}

describe('HeroOverviewPanel', () => {
  it('渲染顶部统计、鬼武达摩、已分解/未收录预警与卡片网格，且不展示满技能进度或黑蛋消耗', () => {
    render(<OverviewHarness snapshot={sampleSnapshot} />);

    // 顶部统计含 7 类图鉴与 5 项达摩（签到 >= 1500 天显示鬼武达摩星级），并复用原版 RarityBadge 品级色
    const statsRegion = screen.getByRole('region', { name: '式神与达摩统计' });
    expect(statsRegion.querySelectorAll('.z-rarity-emblem').length).toBe(6);
    expect(within(statsRegion).getByText('御行达摩')).toBeTruthy();
    expect(within(statsRegion).getByText('鬼武达摩星级')).toBeTruthy();
    expect(within(statsRegion).getByText('5★')).toBeTruthy();
    expect(within(statsRegion).getByText('本轮 42/365天')).toBeTruthy();
    expect(within(statsRegion).getByText('奉为达摩')).toBeTruthy();
    expect(within(statsRegion).getByText('大吉达摩')).toBeTruthy();
    expect(within(statsRegion).getByText('招福达摩')).toBeTruthy();

    // 不存在满技能进度与黑蛋消耗文案
    expect(screen.queryByText(/满技能进度/)).toBeNull();
    expect(screen.queryByText(/预估已用/)).toBeNull();

    // 已分解与未收录预警卡
    const decomposed = screen.getByRole('region', { name: '检测到被分解的式神' });
    expect(within(decomposed).getByText('共 2 只')).toBeTruthy();
    expect(within(decomposed).getByText(/百羽凤凰火/)).toBeTruthy();
    expect(within(decomposed).getByText(/奴良陆生/)).toBeTruthy();

    const uncollected = screen.getByRole('region', { name: '图鉴未收录' });
    expect(within(uncollected).getByText(/^缺 \d+ 只$/)).toBeTruthy();

    // 卡片内容核验
    const urSection = screen.getByRole('region', { name: 'UR 式神' });
    expect(within(urSection).getByText('大天狗·高天铁羽')).toBeTruthy();
    expect(within(urSection).getByText('×2')).toBeTruthy();
    expect(within(urSection).getByText('1/1/1')).toBeTruthy();

    // 点击顶部 SP 统计卡筛选下方分组，再点击恢复
    const spButton = within(statsRegion).getByRole('button', { name: /^SP/ });
    fireEvent.click(spButton);
    expect(spButton.getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByRole('region', { name: 'UR 式神' })).toBeNull();
    expect(screen.getByRole('region', { name: 'SP 式神' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '清空筛选' }));
    expect(screen.getByRole('region', { name: 'UR 式神' })).toBeTruthy();
  });

  it('签到低于 1500 天时不展示鬼武达摩，搜索可实时过滤式神', () => {
    render(<OverviewHarness snapshot={{ ...sampleSnapshot, signTotal: 1200 }} />);
    expect(screen.queryByText('鬼武达摩星级')).toBeNull();

    fireEvent.change(screen.getByLabelText('筛选数据'), { target: { value: '不知火' } });
    expect(screen.getByRole('region', { name: 'SSR 式神' })).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'SP 式神' })).toBeNull();
  });
});
