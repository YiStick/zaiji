/** @file 验证御魂整理卡片头部防断字、主/首领固有/副属性统一区块、固有独立高亮及批量复核弹窗固有展示。 */
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DiscardBatchDialog } from '../../src/features/soul-discard/components/DiscardBatchDialog';
import { DiscardSoulCard } from '../../src/features/soul-discard/components/DiscardSoulCard';
import { defaultRulePresetsStore } from '../../src/features/soul-discard/model/rule-preset-builtins';
import type { RuleEvaluationRow } from '../../src/features/soul-discard/model/rule-preset-engine';
import type { AccountSnapshot } from '../../src/shared/types/account-types';

/** 构造 +15 御魂整理行样本。@param patch 覆盖字段。@returns 评估行。 */
function makeRow(patch: Partial<RuleEvaluationRow>): RuleEvaluationRow {
  return {
    uid: 's-1',
    order: 1,
    setName: '土蜘蛛',
    suitId: 300050,
    position: 2,
    mainAttr: 'attackAdditionRate',
    innateAttr: { key: 'critRateAdditionVal', value: 0.08, text: '暴击 +8%' },
    soul: {
      uid: 's-1',
      suitId: 300050,
      equipId: 2,
      lock: true,
      baseAttrs: { attackAdditionRate: 0.55 },
      randomAttrs: {
        attackAdditionRate: 0.0254,
        attackAdditionVal: 21.84,
        maxHpAdditionRate: 0.0803,
        maxHpAdditionVal: 298.29,
      },
    },
    status: 'candidate',
    severity: 'strong',
    discardCategory: 'strong',
    initialLegs: 3,
    maxPossibleUpgrades: 4,
    effectiveUpgrades: 0,
    wastedUpgrades: 4,
    effectiveScore: 0,
    substats: [
      {
        attrKey: 'attackAdditionRate',
        value: 0.0254,
        totalCount: 1,
        upgradeCount: 0,
        isEffective: true,
        isCore: true,
        isForbidden: false,
      },
      {
        attrKey: 'attackAdditionVal',
        value: 21.84,
        totalCount: 1,
        upgradeCount: 0,
        isEffective: false,
        isCore: false,
        isForbidden: false,
      },
      {
        attrKey: 'maxHpAdditionRate',
        value: 0.0803,
        totalCount: 3,
        upgradeCount: 2,
        isEffective: false,
        isCore: false,
        isForbidden: false,
      },
      {
        attrKey: 'maxHpAdditionVal',
        value: 298.29,
        totalCount: 3,
        upgradeCount: 2,
        isEffective: false,
        isCore: false,
        isForbidden: false,
      },
    ],
    bestGroupId: 'g1',
    bestGroupName: 'A1 攻暴输出',
    bestArchetype: 'A1',
    bestArchetypeName: '攻暴输出',
    bestHeroes: ['紧那罗', 'SP大蛇'],
    failReason: '3腿单瘸腿未全中',
    matchedGroupIds: ['g1'],
    protectionReason: null,
    excellentSameKindCount: 0,
    betterSameKindCount: 0,
    reasons: [],
    scoreIssue: null,
    ...patch,
  };
}

describe('DiscardSoulCard 统一属性区块与首领固有高亮', () => {
  it('首领御魂将主属性、暖金高亮固有属性与副属性收在统一属性区内，头部清爽不塞属性', () => {
    const row = makeRow({});
    const { container } = render(
      <DiscardSoulCard
        row={row}
        selected={false}
        kept={false}
        onSelect={vi.fn()}
        onKeep={vi.fn()}
      />,
    );

    // 头部仅含套装名与号位等级，不再塞主属性或固有属性文本。
    const header = container.querySelector<HTMLElement>('header.discard-card-head')!;
    expect(within(header).getByRole('heading', { name: '土蜘蛛' })).toBeTruthy();
    expect(within(header).getByText('2号位 · +15')).toBeTruthy();
    expect(within(header).queryByText(/\+55%/)).toBeNull();
    expect(within(header).queryByText(/固有/)).toBeNull();

    // 强化胶囊与游戏内锁定状态位于同一状态行。
    const statusRow = screen.getByLabelText('强化与游戏状态');
    expect(within(statusRow).getByText(/3腿单瘸腿 · 有效强化 0\/4 次/)).toBeTruthy();
    expect(within(statusRow).getByText('游戏内已锁定')).toBeTruthy();

    // 主属性、首领固有属性与 4 条副属性全部位于统一属性区（aria-label="御魂属性明细"）。
    const attrsPanel = screen.getByRole('region', { name: '御魂属性明细' });
    const mainRow = attrsPanel.querySelector<HTMLElement>('[data-attr-row="main"]')!;
    expect(within(mainRow).getByText('主')).toBeTruthy();
    expect(within(mainRow).getByText('攻击加成')).toBeTruthy();
    expect(within(mainRow).getByText('+55%')).toBeTruthy();

    const innateRow = within(attrsPanel).getByLabelText('首领固有属性');
    expect(innateRow.classList.contains('discard-innate-row')).toBe(true);
    expect(within(innateRow).getByText('固有')).toBeTruthy();
    expect(within(innateRow).getByText('暴击')).toBeTruthy();
    expect(within(innateRow).getByText('+8%')).toBeTruthy();

    const substatList = within(attrsPanel).getByRole('list', { name: '副属性明细' });
    expect(within(substatList).getAllByRole('listitem')).toHaveLength(4);
    expect(within(substatList).getByText('初始有效')).toBeTruthy();
    expect(within(substatList).getByText('歪')).toBeTruthy();
    expect(within(substatList).getAllByText('歪 +2次')).toHaveLength(2);
    expect(container.querySelector('.discard-card-flow')?.textContent).toContain('A1 攻暴输出');
  });

  it('普通非首领御魂不渲染固有属性高亮行，缺失主属性时稳妥显示占位符', () => {
    const row = makeRow({
      uid: 's-2',
      setName: '珍珠',
      suitId: 300032,
      position: 1,
      mainAttr: 'attackAdditionVal',
      innateAttr: null,
      soul: {
        uid: 's-2',
        suitId: 300032,
        equipId: 1,
        baseAttrs: {},
        randomAttrs: {},
      },
    });
    render(
      <DiscardSoulCard
        row={row}
        selected={false}
        kept={false}
        onSelect={vi.fn()}
        onKeep={vi.fn()}
      />,
    );
    const attrsPanel = screen.getByRole('region', { name: '御魂属性明细' });
    expect(within(attrsPanel).queryByLabelText('首领固有属性')).toBeNull();
    expect(within(attrsPanel).getByText('—')).toBeTruthy();
  });

  it('批量复核弹窗同步展示主属性与首领固有高亮标签', () => {
    const bossRow = makeRow({ uid: 'boss-1' });
    const preset = defaultRulePresetsStore().presets[0];
    const snapshot: AccountSnapshot = { name: '晴明', heroes: [], souls: [bossRow.soul] };
    render(
      <DiscardBatchDialog
        snapshot={snapshot}
        rows={[bossRow]}
        selected={['boss-1']}
        preset={preset}
        onClose={vi.fn()}
      />,
    );
    const list = screen.getByRole('list', { name: '本批御魂列表' });
    expect(within(list).getByText(/攻击加成/)).toBeTruthy();
    expect(within(list).getByText('固有 暴击 +8%')).toBeTruthy();
  });
});
