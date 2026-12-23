/** @file 覆盖御魂计算器结果截断/缺失提示、配方件数与同方向任选、面板编辑恢复、式神头像/等级/觉醒与整队配速轴。 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CalculatorResult } from '../../src/features/soul-calculator/components/CalculatorResult';
import { PanelInputs } from '../../src/features/soul-calculator/components/PanelInputs';
import { RecipeInputs } from '../../src/features/soul-calculator/components/RecipeInputs';
import { TeamSpeedAxis } from '../../src/features/soul-calculator/components/TeamSpeedAxis';
import { createTeamMemberDraft } from '../../src/features/soul-calculator/hooks/team-draft';
import type { useHeroPanel } from '../../src/features/soul-calculator/hooks/useHeroPanel';
import { heroReferences } from '../../src/features/soul-calculator/model/hero-reference';
import type {
  Metric,
  SearchOutcome,
  SearchResult,
} from '../../src/features/soul-calculator/model/search-types';
import type { TeamSearchOutcome } from '../../src/features/soul-calculator/model/team-search';
import { commitNumberInput, openChoiceMenu, selectChoiceOption } from './ui-test-helpers';

const samplePanel = {
  attack: 3000,
  hp: 10000,
  defense: 400,
  speed: 110,
  crit: 0.1,
  critDamage: 1.5,
  effectHit: 0,
  effectResist: 0,
};

describe('soul-calculator UI 组件高密度未覆盖分支与回调', () => {
  it('CalculatorResult 覆盖截断有解/无解、仅属性缺失、旧单结果与未知指标回退', () => {
    const oneResult: SearchResult = { value: 12345, panel: samplePanel, pieces: [] };
    const { rerender } = render(
      <CalculatorResult
        outcome={{ checked: 10, incomplete: 2, truncated: true, result: null, results: [] }}
        metric={'unknownMetric' as Metric}
      />,
    );
    expect(screen.getByText('暂未找到符合条件的方案')).toBeTruthy();
    expect(screen.getByText(/达到搜索上限，尚未找到符合条件的方案/)).toBeTruthy();
    expect(screen.getByText(/2 件御魂因属性缺失未参与/)).toBeTruthy();

    rerender(
      <CalculatorResult
        outcome={{ checked: 10, incomplete: 1, truncated: false, result: null, results: [] }}
        metric="damage"
      />,
    );
    expect(screen.getByText(/仅完成已读取数据的搜索/)).toBeTruthy();

    rerender(
      <CalculatorResult
        outcome={
          { checked: 10, incomplete: 0, truncated: true, result: oneResult } as SearchOutcome
        }
        metric="damage"
      />,
    );
    expect(screen.getByText('当前找到的 1 套方案')).toBeTruthy();
    expect(screen.getByText(/达到搜索上限，仍有组合未检查；以下为已找到方案/)).toBeTruthy();
  });

  it('PanelInputs 与 HeroSelectors 覆盖报错态、已手动编辑恢复、头像失败回退、等级与觉醒切换', () => {
    const awakenHero = heroReferences.find((item) => item.canAwaken) ?? heroReferences[0];
    const edit = vi.fn();
    const select = vi.fn();
    const restore = vi.fn();
    const baseController = {
      base: samplePanel,
      edit,
      loading: false,
      edited: true,
      error: '',
      selection: { name: awakenHero.name, star: 6, level: 40, awake: 'awake' as const },
      select,
      restore,
      hero: awakenHero,
      source: 'fallback' as const,
    } as unknown as ReturnType<typeof useHeroPanel>;

    const { rerender } = render(<PanelInputs controller={baseController} />);
    expect(screen.getByText(/已手动调整裸面板/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '恢复官方面板' }));
    expect(restore).toHaveBeenCalledTimes(1);

    const avatar = screen.getByAltText(`${awakenHero.name}头像`);
    fireEvent.error(avatar);
    expect(screen.getByText(awakenHero.name.slice(0, 1))).toBeTruthy();

    commitNumberInput(screen.getByLabelText('攻击'), '3500');
    expect(edit).toHaveBeenCalled();

    selectChoiceOption('等级', '39 级');
    selectChoiceOption('觉醒状态', '未觉醒');
    expect(select).toHaveBeenCalledWith({ level: 39 });
    expect(select).toHaveBeenCalledWith({ awake: 'unawakened' });

    rerender(
      <PanelInputs
        controller={{
          ...baseController,
          error: '面板加载失败',
          edited: false,
          hero: undefined,
          selection: { name: '', star: 6, level: 40, awake: 'none' },
        }}
      />,
    );
    expect(screen.getByText('面板加载失败')).toBeTruthy();
  });

  it('RecipeInputs 与 TeamSpeedAxis 覆盖同方向任选、件数变更、已解终速展示与头像失败回退', () => {
    const setSets = vi.fn();
    render(
      <RecipeInputs
        sets={[
          { id: '', count: 4, direction: '暴击套', anyInDirection: true },
          { id: '300030', count: 2, direction: '全部', anyInDirection: false },
        ]}
        setSets={setSets}
        mainAttrs={{}}
        setMainAttrs={vi.fn()}
      />,
    );
    selectChoiceOption('套装 1 至少件数', '2件');
    expect(setSets).toHaveBeenCalled();
    const suitList = openChoiceMenu('套装 1');
    const anyOpt = within(suitList).queryByRole('option', { name: /同方向任选/ });
    if (anyOpt) fireEvent.click(anyOpt);

    selectChoiceOption('套装方向 1', '攻击套');

    const m1 = createTeamMemberDraft('s1', '千姬', 'speed');
    const m2 = {
      ...createTeamMemberDraft('s2', '未知角色', 'customMetric' as Metric),
      heroId: undefined,
    };
    const outcome = {
      allocation: {
        status: 'ok',
        selected: [{ profileId: 's1', panel: { ...samplePanel, speed: 278.5 }, pieces: [] }],
        reasons: [],
      },
      memberSummaries: [],
      usedResidualExpansion: false,
    } as unknown as TeamSearchOutcome;
    const onSelect = vi.fn();
    render(
      <TeamSpeedAxis
        members={[m1, m2]}
        activeMemberId="s1"
        onSelectMember={onSelect}
        outcome={outcome}
      />,
    );
    expect(screen.getByText(/终速/)).toBeTruthy();
    const img = screen.queryByAltText(`${m1.heroName}头像`);
    if (img) fireEvent.error(img);
    fireEvent.click(screen.getByRole('button', { name: /2速/ }));
    expect(onSelect).toHaveBeenCalledWith('s2');
  });
});
