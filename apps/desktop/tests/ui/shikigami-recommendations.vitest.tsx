/** @file 验证式神推荐页在无账号、组合筛选、详情弹框及关联账号缺失/练度对比下的核心交互。 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ShikigamiRecommendationsPage } from '../../src/features/shikigami-recommendations/ShikigamiRecommendationsPage';
import { buildShikigamiRecommendations } from '../../src/features/shikigami-recommendations/model/recommendation-stats';
import type { AccountSnapshot } from '../../src/shared/types/account-types';
import { getChoiceTrigger, selectChoiceOption } from './ui-test-helpers';

/** 构造包含达标、待培养与其余未拥有式神的最小账号快照样本。@returns 测试用账号快照。 */
function createSampleSnapshot(): AccountSnapshot {
  /** topItems 取离线推荐榜前两位核心式神，其余式神自然落入 unowned 缺失态。 */
  const topItems = buildShikigamiRecommendations(null);
  const readyHero = topItems[0];
  const upgradeHero = topItems[1];
  return {
    name: '晴明测试号',
    short_id: '888001',
    server_id: 1,
    level: 60,
    heroes: [
      {
        heroId: Number(readyHero.heroId),
        heroUid: 'uid-ready-1',
        name: readyHero.name,
        star: 6,
        level: 40,
        skills: [
          { id: 1, level: 5 },
          { id: 2, level: 5 },
          { id: 3, level: 5 },
        ],
      },
      {
        heroId: Number(upgradeHero.heroId),
        heroUid: 'uid-upgrade-1',
        name: upgradeHero.name,
        star: 4,
        level: 25,
        skills: [
          { id: 1, level: 1 },
          { id: 2, level: 1 },
          { id: 3, level: 1 },
        ],
      },
    ],
  };
}

describe('式神推荐页交互与账号练度对比', () => {
  it('未读取账号时完整展示总览、上线时间与分页，复用顶栏提示且绝不误标当前缺失', () => {
    render(<ShikigamiRecommendationsPage snapshot={null} />);

    expect(screen.getByRole('heading', { name: '式神推荐', level: 1 })).toBeTruthy();
    expect(screen.getByText(/基于 130 套已标注成员的推荐阵容统计/)).toBeTruthy();
    expect(screen.getByText(/通过右上角顶栏切换或读取角色/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: '前往读取账号' })).toBeNull();
    expect(screen.queryByRole('button', { name: '读取账号对比练度' })).toBeNull();
    expect(screen.queryByText('当前缺失')).toBeNull();

    /** 未关联账号时，账号练度筛选下拉必须禁用；默认排序文案反映同梯队时间倒序。 */
    const ownershipTrigger = getChoiceTrigger('按账号练度筛选');
    expect(ownershipTrigger.disabled).toBe(true);
    expect(getChoiceTrigger('排序方式').textContent).toContain('推荐梯队（同级时间倒序）');

    /** 默认按每页 12 张分页展示推荐卡片，并能翻到下一页。 */
    const grid = screen.getByRole('region', { name: '推荐式神列表' });
    const cards = within(grid).getAllByRole('article');
    expect(cards).toHaveLength(12);
    expect(cards[0].getAttribute('data-ownership')).toBe('unlinked');
    expect(cards[0].textContent).toContain('上线 ');
    /** 品级徽标改用 @zaiji/game-assets RarityBadge，不再出现手写胶囊类名。 */
    expect(cards[0].querySelector('.z-rarity-emblem')).not.toBeNull();
    expect(cards[0].querySelector('.shikigami-rec-rarity')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '下一页' }));
    expect(screen.getByRole('navigation', { name: '分页导航' }).textContent).toMatch(/第 2 \/ /);
  });

  it('支持按梯队、场景、稀有度、关键词筛选并在无结果时一键清空', () => {
    render(<ShikigamiRecommendationsPage snapshot={null} />);

    const tierGroup = screen.getByRole('group', { name: '养成优先级梯队' });
    fireEvent.click(within(tierGroup).getByRole('button', { name: /核心必养/ }));
    expect(screen.getByText(/共匹配 13 \/ 80 位式神/)).toBeTruthy();

    selectChoiceOption('按稀有度筛选', 'R');
    const searchInput = screen.getByPlaceholderText(/输入式神名/);
    fireEvent.change(searchInput, { target: { value: '不存在的式神关键词xyz' } });
    expect(screen.getByText('暂无匹配的推荐式神')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '清空全部筛选' }));
    expect(screen.getByText(/共匹配 80 \/ 80 位式神/)).toBeTruthy();
  });

  it('点击详情与阵容打开弹框，可就地展开阵容说明并跳转到阵容推荐页', () => {
    /** onOpenSection 验证弹框底部「前往阵容推荐页」跳转。 */
    const onOpenSection = vi.fn();
    render(<ShikigamiRecommendationsPage snapshot={null} onOpenSection={onOpenSection} />);

    const firstDetailButton = screen.getAllByRole('button', { name: '详情与阵容' })[0];
    fireEvent.click(firstDetailButton);

    const dialog = screen.getByRole('dialog');
    expect(dialog.querySelector('.z-rarity-emblem')).not.toBeNull();
    expect(dialog.querySelector('.shikigami-rec-rarity')).toBeNull();
    expect(within(dialog).getByText('技能等级与养成建议')).toBeTruthy();
    expect(within(dialog).getByText(/适配阵容来源/)).toBeTruthy();

    const expandButton = within(dialog).getAllByRole('button', { name: '展开配置' })[0];
    fireEvent.click(expandButton);
    expect(within(dialog).getByText(/阵容构成：/)).toBeTruthy();

    fireEvent.click(within(dialog).getByRole('button', { name: '前往阵容推荐页' }));
    expect(onOpenSection).toHaveBeenCalledWith('lineup-recommendations');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('关联账号快照后显著标记缺失式神与详情缺失状态，并支持按账号状态筛选与切回重置', () => {
    /** snapshot 仅持有前两位核心式神，第 3 位起应显著标记为当前缺失。 */
    const snapshot = createSampleSnapshot();
    const view = render(<ShikigamiRecommendationsPage snapshot={snapshot} />);

    expect(screen.getByText('核心必养式神达标进度')).toBeTruthy();
    const ownershipTrigger = getChoiceTrigger('按账号练度筛选');
    expect(ownershipTrigger.disabled).toBe(false);

    /** 第 3 张卡片对应未拥有式神，应带有 unowned 属性与醒目「当前缺失」徽章。 */
    const grid = screen.getByRole('region', { name: '推荐式神列表' });
    const cards = within(grid).getAllByRole('article');
    expect(cards[2].getAttribute('data-ownership')).toBe('unowned');
    expect(within(cards[2]).getByText('当前缺失')).toBeTruthy();
    expect(within(cards[2]).getByText('当前缺失 · 未拥有')).toBeTruthy();

    /** 打开缺失式神详情弹框，确认展示「当前账号未拥有」醒目标记。 */
    fireEvent.click(within(cards[2]).getByRole('button', { name: '详情与阵容' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('当前账号未拥有')).toBeTruthy();
    expect(within(dialog).getByText('当前账号未拥有该式神')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: '关闭' }));

    /** 筛选「已达标」仅命中 1 位，切回无账号快照时自动回退为全量 80 位。 */
    selectChoiceOption(ownershipTrigger, '已达标');
    expect(screen.getByText(/共匹配 1 \/ 80 位式神/)).toBeTruthy();
    view.rerender(<ShikigamiRecommendationsPage snapshot={null} />);
    expect(screen.getByText(/共匹配 80 \/ 80 位式神/)).toBeTruthy();
    expect(screen.queryByText('当前缺失')).toBeNull();
  });
});
