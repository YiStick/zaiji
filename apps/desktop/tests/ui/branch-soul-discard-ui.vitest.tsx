/** @file 补齐御魂整理候选卡与整批复核弹框的全部条件分支覆盖。 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AccountSnapshot, SoulRecord } from '../../src/shared/types/account-types';
import { DiscardBatchDialog } from '../../src/features/soul-discard/components/DiscardBatchDialog';
import { DiscardSoulCard } from '../../src/features/soul-discard/components/DiscardSoulCard';
import { createBuiltinRulePresets } from '../../src/features/soul-discard/model/rule-preset-builtins';
import type { RuleEvaluationRow } from '../../src/features/soul-discard/model/rule-preset-engine';

/** 构造最简规则评估行。@param patch 覆写字段。@returns 评估行。 */
function mkRow(patch: Partial<RuleEvaluationRow>): RuleEvaluationRow {
  const soul: SoulRecord = {
    uid: 'u-card',
    suitId: 0,
    name: '未知',
    equipId: 110006,
    strongLevel: 15,
    inPlan: false,
    baseAttrs: {},
    randomAttrs: {},
  };
  return {
    uid: 'u-card',
    soul,
    order: 1,
    setName: '未知御魂',
    suitId: 0,
    position: null,
    mainAttr: null,
    innateAttr: null,
    status: 'keep',
    severity: null,
    discardCategory: null,
    initialLegs: 3,
    maxPossibleUpgrades: null,
    effectiveUpgrades: null,
    wastedUpgrades: null,
    effectiveScore: null,
    substats: [
      {
        attrKey: 'customKey',
        value: 12,
        totalCount: 2,
        upgradeCount: 1,
        isEffective: false,
        isCore: false,
        isForbidden: false,
      },
    ],
    bestGroupId: null,
    bestGroupName: null,
    bestArchetype: null,
    bestArchetypeName: null,
    bestHeroes: [],
    failReason: null,
    matchedGroupIds: [],
    protectionReason: null,
    excellentSameKindCount: 0,
    betterSameKindCount: 0,
    reasons: [],
    ...patch,
  } as RuleEvaluationRow;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('DiscardSoulCard 与 DiscardBatchDialog 分支覆盖', () => {
  it('覆盖保留/未知腿数/无流派/复核失败、空剪贴板异常与缺失项跳过分支', async () => {
    const onSelect = vi.fn();
    const onKeep = vi.fn();
    const { rerender, unmount: unmountCard } = render(
      <DiscardSoulCard
        row={mkRow({})}
        selected={false}
        kept={false}
        onSelect={onSelect}
        onKeep={onKeep}
      />,
    );
    expect(screen.getByText('规则保留')).toBeTruthy();
    expect(screen.getByText(/3腿单瘸腿/)).toBeTruthy();
    expect(screen.getByText(/无匹配流派/)).toBeTruthy();
    expect(screen.getByText(/已达保留线/)).toBeTruthy();

    rerender(
      <DiscardSoulCard
        row={mkRow({
          initialLegs: null,
          bestArchetype: 'A1',
          bestHeroes: ['须佐之男'],
          status: 'candidate',
          discardCategory: 'moderate',
          mainAttr: 'unknownMain',
        })}
        selected
        kept
        onSelect={onSelect}
        onKeep={onKeep}
      />,
    );
    expect(screen.getByText('手动保留')).toBeTruthy();
    expect(screen.getByText(/腿数未知/)).toBeTruthy();
    expect(screen.getByRole('button', { name: '取消保留' })).toBeTruthy();
    unmountCard();

    const preset = createBuiltinRulePresets()[0];
    const row = mkRow({ uid: 'r-1', status: 'candidate', discardCategory: 'strong' });
    const { unmount } = render(
      <DiscardBatchDialog
        snapshot={{ souls: [] } as unknown as AccountSnapshot}
        rows={[row]}
        selected={['r-1', 'missing-uid']}
        preset={preset}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByText(/未识别/)).toBeTruthy();
    expect(screen.getByText(/本批尚未通过复核/)).toBeTruthy();
    unmount();

    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
    const readySoul: SoulRecord = {
      uid: 'ok-1',
      suitId: 300048,
      name: '狂骨',
      equipId: 110006,
      strongLevel: 15,
      inHero: false,
      inPlan: false,
      baseAttrs: { attackAdditionVal: 486 },
      randomAttrs: {
        speedAdditionVal: 5.5,
        critRateAdditionVal: 0.08,
        critPowerAdditionVal: 0.04,
        defenseAdditionVal: 45,
      },
      randomAttrRolls: [
        ['speedAdditionVal', 2.7],
        ['critRateAdditionVal', 0.027],
        ['critPowerAdditionVal', 0.04],
        ['defenseAdditionVal', 15],
        ['speedAdditionVal', 2.8],
        ['critRateAdditionVal', 0.026],
        ['critRateAdditionVal', 0.027],
        ['defenseAdditionVal', 15],
        ['defenseAdditionVal', 15],
      ],
    };
    render(
      <DiscardBatchDialog
        snapshot={{ souls: [readySoul] } as unknown as AccountSnapshot}
        rows={[
          mkRow({ uid: 'ok-1', soul: readySoul, status: 'candidate', discardCategory: 'strong' }),
        ]}
        selected={['ok-1']}
        preset={{ ...preset, groups: [] }}
        onClose={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: /复制/ }));
    await waitFor(() => expect(screen.getByText(/复制失败/)).toBeTruthy());
  });
});
