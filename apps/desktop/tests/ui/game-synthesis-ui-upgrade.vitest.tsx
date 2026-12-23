/** @file 验证游戏内方案槽位角色推导、用途与预期结果展示、逆序抢料冲突提示与模拟公式说明。 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mapGameSlotsToRecipeData } from '../../src/features/realm-card-synthesis/components/game-synthesis-labels';
import { GameSynthesisMissingRecipes } from '../../src/features/realm-card-synthesis/components/GameSynthesisMissingRecipes';
import { GameSynthesisSchemeDetail } from '../../src/features/realm-card-synthesis/components/GameSynthesisSchemeDetail';
import { RealmCardSynthesisWorkspace } from '../../src/features/realm-card-synthesis/components/RealmCardSynthesisWorkspace';
import { SynthesisSimulationPanel } from '../../src/features/realm-card-synthesis/components/SynthesisSimulationPanel';
import { CARD_TYPE } from '../../src/features/realm-card-synthesis/model/synthesis-card-types';
import { buildSynthesisInventory } from '../../src/features/realm-card-synthesis/model/synthesis-inventory';
import { buildSynthesisPlan } from '../../src/features/realm-card-synthesis/model/synthesis-plan';
import { DEFAULT_SYNTHESIS_PREFERENCES } from '../../src/features/realm-card-synthesis/model/synthesis-preferences';
import { saveGameSynthesis } from '../../src/features/realm-card-synthesis/services/game-synthesis-storage';

afterEach(() => {
  localStorage.clear();
});

describe('结界卡游戏内方案 UI 升级与模拟公式同步', () => {
  it('mapGameSlotsToRecipeData 按星级推导底卡/垫卡/升星角色，不再硬编码垫卡', () => {
    const rerollSlots = mapGameSlotsToRecipeData(
      [
        { star: 6, types: [CARD_TYPE.umbrella] },
        { star: 1, types: [CARD_TYPE.umbrella] },
        { star: 1, types: [CARD_TYPE.umbrella] },
      ],
      null,
    );
    expect(rerollSlots.map((slot) => slot.role)).toEqual(['base', 'fodder', 'fodder']);

    const upgradeSlots = mapGameSlotsToRecipeData(
      [
        { star: 5, types: [CARD_TYPE.taiyin] },
        { star: 4, types: [CARD_TYPE.taiyin] },
        { star: 4, types: [CARD_TYPE.taiyin] },
      ],
      null,
    );
    expect(upgradeSlots.map((slot) => slot.role)).toEqual(['upgrade', 'upgrade', 'upgrade']);
  });

  it('顺序冲突收口至顶栏弹框，主视图清爽直出双栏且弹框跳转可关闭并定位目标方案', () => {
    /** 先排 5+4+4 太阴冲六，再排 5+1+1 太阴洗五，构成同池共享 5 星材料的逆序抢料冲突。 */
    const records = btoa(
      String.fromCharCode(0x15, 0x44, 0x02, 0x02, 0x02, 0x15, 0x11, 0x02, 0x02, 0x02),
    );
    const names = btoa(String.fromCharCode(...new TextEncoder().encode('太阴冲六&太阴洗五')));
    saveGameSynthesis('1:300', `${records}|${names}`);
    const stock = buildSynthesisInventory(
      [
        { uid: 't5a', itemId: 200005 },
        { uid: 't5b', itemId: 200005 },
        { uid: 't4a', itemId: 200004 },
        { uid: 't4b', itemId: 200004 },
        { uid: 't1a', itemId: 200001 },
        { uid: 't1b', itemId: 200001 },
      ],
      DEFAULT_SYNTHESIS_PREFERENCES,
    )!;
    const plan = buildSynthesisPlan(stock, DEFAULT_SYNTHESIS_PREFERENCES);

    render(
      <RealmCardSynthesisWorkspace
        role="1:300"
        snapshot={{ name: '晴明' }}
        inventory={stock}
        plan={plan}
        readError={false}
        preferences={DEFAULT_SYNTHESIS_PREFERENCES}
        onPreferencesChange={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('tab', { name: '游戏内方案' }));
    expect(screen.queryByRole('region', { name: '方案顺序冲突提示' })).toBeNull();
    expect(screen.getAllByText('建议调序').length).toBeGreaterThan(0);
    expect(screen.getByText('用途分类')).toBeTruthy();
    expect(screen.getByText('预期合成结果')).toBeTruthy();
    expect(screen.getByText(/调序建议：/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /顺序冲突\s*1/ }));
    const dialog = screen.getByRole('dialog', { name: '方案顺序冲突' });
    expect(within(dialog).getByText(/太阴符咒 · 5 星材料/)).toBeTruthy();
    expect(within(dialog).getByText(/第 1 条（太阴冲六）/)).toBeTruthy();
    expect(within(dialog).getByText(/第 2 条（太阴洗五）/)).toBeTruthy();

    fireEvent.click(within(dialog).getByRole('button', { name: '看第 2 条' }));
    expect(screen.queryByRole('dialog', { name: '方案顺序冲突' })).toBeNull();
    expect(screen.getByRole('heading', { name: '太阴洗五' })).toBeTruthy();
  });

  it('GameSynthesisSchemeDetail 混合池无库存时仍展示用途分类与混合池回退提示', () => {
    render(
      <GameSynthesisSchemeDetail
        scheme={{
          name: '混合方案',
          slots: [
            { star: 5, types: [CARD_TYPE.taiyin] },
            { star: 4, types: [CARD_TYPE.umbrella] },
            { star: 3, types: [CARD_TYPE.taiyin] },
          ],
        }}
        audit={{ pool: null, available: null, issues: ['三个槽位混用了太阴与非太阴'] }}
        advice={null}
        stock={null}
      />,
    );
    expect(screen.getByText('用途分类')).toBeTruthy();
    expect(screen.getByText('预期合成结果')).toBeTruthy();
    expect(screen.getByText(/混合了不同材料池/)).toBeTruthy();
  });

  it('GameSynthesisMissingRecipes 弹框展示卡片三槽、合成目的与预期结果，SynthesisSimulationPanel 同步新公式', () => {
    const stock = buildSynthesisInventory(
      [
        { uid: 'v6', itemId: 200016 },
        { uid: 'v1a', itemId: 200011 },
        { uid: 'v1b', itemId: 200011 },
      ],
      DEFAULT_SYNTHESIS_PREFERENCES,
    )!;
    const plan = buildSynthesisPlan(stock, DEFAULT_SYNTHESIS_PREFERENCES);
    render(
      <GameSynthesisMissingRecipes
        hasPlan
        stock={stock}
        target="taiko"
        onSelect={vi.fn()}
        onClose={vi.fn()}
        missing={[
          {
            order: 1,
            step: plan.steps[0],
            sourceIndex: null,
            targetSlots: [
              { star: 6, types: [CARD_TYPE.umbrella] },
              { star: 1, types: [CARD_TYPE.umbrella] },
              { star: 1, types: [CARD_TYPE.umbrella] },
            ],
            originallyMissing: true,
          },
        ]}
      />,
    );
    const dialog = screen.getByRole('dialog', { name: '缺失方案' });
    expect(within(dialog).getByRole('list', { name: '第 1 步建议槽位' })).toBeTruthy();
    expect(within(dialog).getByText('合成目的')).toBeTruthy();
    expect(within(dialog).getByText('预期结果')).toBeTruthy();
    expect(within(dialog).getByText(plan.steps[0].purposeDetail)).toBeTruthy();
    expect(within(dialog).getByText(plan.steps[0].expectation.summary)).toBeTruthy();
    expect(within(dialog).getByLabelText('可能命中留用卡')).toBeTruthy();

    render(
      <SynthesisSimulationPanel
        request={null}
        first={null}
        canTryUpgrade={false}
        tryUpgrade={false}
        onTryUpgrade={vi.fn()}
      />,
    );
    expect(screen.getByText(/平均星级取整 \+ 2（封顶 6 星）/)).toBeTruthy();
    expect(screen.getByText(/5 \+ 4 \+ 3/)).toBeTruthy();
  });
});
