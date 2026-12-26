/** @file 验证御魂整理卡片头部首领固有上移、等高属性区、副属性有效/歪四级对比类名及批量复核弹窗展示。 */
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DiscardBatchDialog } from '../../src/features/soul-discard/components/DiscardBatchDialog';
import { DiscardSoulCard } from '../../src/features/soul-discard/components/DiscardSoulCard';
import { defaultRulePresetsStore } from '../../src/features/soul-discard/model/rule-preset-builtins';
import type { RuleEvaluationRow } from '../../src/features/soul-discard/model/rule-preset-engine';
import type { AccountSnapshot } from '../../src/shared/types/account-types';

/** 构造单条副属性测试样本。@param attrKey 属性键。@param value 数值。@param upgradeCount 强化次数。@param isEffective 是否有效。@param isCore 是否核心。@returns 副属性明细。 */
const sub = (
  attrKey: string,
  value: number,
  upgradeCount: number,
  isEffective: boolean,
  isCore = false,
) => ({
  attrKey,
  value,
  totalCount: upgradeCount + 1,
  upgradeCount,
  isEffective,
  isCore,
  isForbidden: false,
});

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
        maxHpAdditionRate: 0.0553,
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
      sub('speedAdditionVal', 8.35, 2, true),
      sub('attackAdditionRate', 0.0254, 0, true, true),
      sub('attackAdditionVal', 21.84, 0, false),
      sub('maxHpAdditionRate', 0.0553, 1, false),
      sub('maxHpAdditionVal', 298.29, 2, false),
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

describe('DiscardSoulCard 头部固有上移与副属性有效/歪四级对比', () => {
  it('首领固有属性上移至头部副信息行，属性区保持纯净主+副排布并区分有效/歪强化四级对比类名', () => {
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

    // 头部含套装名、号位等级与上移后的首领固有香槟金胶囊，不混入主属性数值。
    const header = container.querySelector<HTMLElement>('header.discard-card-head')!;
    expect(within(header).getByRole('heading', { name: '土蜘蛛' })).toBeTruthy();
    expect(within(header).getByText('2号位 · +15')).toBeTruthy();
    expect(within(header).queryByText(/\+55%/)).toBeNull();

    const innatePill = within(header).getByLabelText('首领固有属性');
    expect(innatePill.classList.contains('discard-innate-pill')).toBe(true);
    expect(within(innatePill).getByText('固有')).toBeTruthy();
    expect(within(innatePill).getByText('暴击')).toBeTruthy();
    expect(within(innatePill).getByText('+8%')).toBeTruthy();

    // 强化胶囊与游戏内锁定状态位于同一状态行。
    const statusRow = screen.getByLabelText('强化与游戏状态');
    expect(within(statusRow).getByText(/3腿单瘸腿 · 有效强化 0\/4 次/)).toBeTruthy();
    expect(within(statusRow).getByText('游戏内已锁定')).toBeTruthy();

    // 属性区仅含主属性与副属性，不再被首领固有行顶开错位。
    const attrsPanel = screen.getByRole('region', { name: '御魂属性明细' });
    expect(within(attrsPanel).queryByLabelText('首领固有属性')).toBeNull();
    const mainRow = attrsPanel.querySelector<HTMLElement>('[data-attr-row="main"]')!;
    expect(within(mainRow).getByText('主')).toBeTruthy();
    expect(within(mainRow).getByText('攻击加成')).toBeTruthy();
    expect(within(mainRow).getByText('+55%')).toBeTruthy();

    const substatList = within(attrsPanel).getByRole('list', { name: '副属性明细' });
    const items = within(substatList).getAllByRole('listitem');
    expect(items).toHaveLength(5);
    expect(items[0]?.classList.contains('discard-substat-row--effective-hit')).toBe(true);
    expect(items[1]?.classList.contains('discard-substat-row--effective')).toBe(true);
    expect(items[1]?.classList.contains('discard-substat-row--effective-hit')).toBe(false);
    expect(items[2]?.classList.contains('discard-substat-row--wasted')).toBe(true);
    expect(items[2]?.classList.contains('discard-substat-row--wasted-warn')).toBe(false);
    expect(items[3]?.classList.contains('discard-substat-row--wasted-warn')).toBe(true);
    expect(items[3]?.classList.contains('discard-substat-row--wasted-danger')).toBe(false);
    expect(items[4]?.classList.contains('discard-substat-row--wasted-danger')).toBe(true);
    expect(within(substatList).getByText('攻击')).toBeTruthy();
    expect(within(substatList).getByText('生命')).toBeTruthy();
    expect(within(substatList).queryByText(/固定(?:攻击|防御|生命)/)).toBeNull();
    expect(within(substatList).getByText('有效 +2次')).toBeTruthy();
    expect(within(substatList).getByText('初始有效')).toBeTruthy();
    expect(within(substatList).getByText('歪')).toBeTruthy();
    expect(within(substatList).getByText('歪 +1次')).toBeTruthy();
    expect(within(substatList).getByText('歪 +2次')).toBeTruthy();
    expect(container.querySelector('.discard-card-flow')?.textContent).toContain('A1 攻暴输出');
  });

  it('普通非首领御魂头部不渲染固有属性胶囊，缺失主属性时稳妥显示占位符', () => {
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
    const { container } = render(
      <DiscardSoulCard
        row={row}
        selected={false}
        kept={false}
        onSelect={vi.fn()}
        onKeep={vi.fn()}
      />,
    );
    const header = container.querySelector<HTMLElement>('header.discard-card-head')!;
    const attrsPanel = screen.getByRole('region', { name: '御魂属性明细' });
    expect(within(header).queryByLabelText('首领固有属性')).toBeNull();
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
