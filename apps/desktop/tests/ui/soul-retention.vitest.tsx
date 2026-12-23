/** @file 验证三色分层卡片（强烈/一般/轻度同款冗余）、5 列指标概览、4 枚严重度页签与代表式神搜索。 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { FullLevelReview } from '../../src/features/soul-discard/components/FullLevelReview';
import { defaultRulePresetsStore } from '../../src/features/soul-discard/model/rule-preset-builtins';
import { DEFAULT_RULE_PRESET_ID } from '../../src/features/soul-discard/model/rule-preset-types';
import { discardSnapshot, discardSoul } from '../soul-discard-fixture';
import { selectChoiceOption } from './ui-test-helpers';

/** 构造含 3 件优秀、1 件轻度同款冗余(中3次)、1 件一般建议(满4腿中2次)与 1 件强烈建议(2腿未全中)的快照。 */
function mixedSeveritySnapshot() {
  const base = discardSnapshot();
  const excellent = (idx: number) => ({
    ...discardSoul(idx),
    randomAttrs: {
      critRateAdditionVal: 0.11,
      critPowerAdditionVal: 0.08,
      attackAdditionRate: 0.03,
      defenseAdditionVal: 15,
    },
    randomAttrRolls: [
      ['critRateAdditionVal', 1],
      ['critPowerAdditionVal', 1],
      ['attackAdditionRate', 1],
      ['defenseAdditionVal', 1],
      ['critRateAdditionVal', 1],
      ['critRateAdditionVal', 1],
      ['critRateAdditionVal', 1],
      ['critPowerAdditionVal', 1],
      ['defenseAdditionVal', 1],
    ],
  });
  const redundancyPiece = {
    ...discardSoul(10),
    randomAttrs: {
      critRateAdditionVal: 0.08,
      critPowerAdditionVal: 0.08,
      speedAdditionVal: 2.5,
      defenseAdditionVal: 28,
    },
    randomAttrRolls: [
      ['critRateAdditionVal', 1],
      ['critPowerAdditionVal', 1],
      ['speedAdditionVal', 1],
      ['defenseAdditionVal', 1],
      ['critRateAdditionVal', 1],
      ['critRateAdditionVal', 1],
      ['critPowerAdditionVal', 1],
      ['defenseAdditionVal', 1],
      ['defenseAdditionVal', 1],
    ],
  };
  const moderatePiece = {
    ...discardSoul(11),
    randomAttrs: {
      critRateAdditionVal: 0.08,
      defenseAdditionVal: 32,
      maxHpAdditionVal: 320,
      attackAdditionVal: 54,
    },
    randomAttrRolls: [
      ['critRateAdditionVal', 1],
      ['defenseAdditionVal', 1],
      ['maxHpAdditionVal', 1],
      ['attackAdditionVal', 1],
      ['critRateAdditionVal', 1],
      ['critRateAdditionVal', 1],
      ['defenseAdditionVal', 1],
      ['maxHpAdditionVal', 1],
      ['attackAdditionVal', 1],
    ],
  };
  const strongPiece = {
    ...discardSoul(12),
    randomAttrs: {
      critPowerAdditionVal: 0.08,
      defenseAdditionVal: 40,
      maxHpAdditionVal: 300,
      attackAdditionVal: 60,
    },
    randomAttrRolls: [
      ['critPowerAdditionVal', 1],
      ['defenseAdditionVal', 1],
      ['critPowerAdditionVal', 1],
      ['defenseAdditionVal', 1],
      ['maxHpAdditionVal', 1],
      ['attackAdditionVal', 1],
      ['defenseAdditionVal', 1],
    ],
  };
  return {
    ...base,
    souls: [excellent(0), excellent(1), excellent(2), redundancyPiece, moderatePiece, strongPiece],
  };
}

it('清晰分色展示强烈/一般/轻度（同款冗余）三档卡片，支持独立页签、底子、有效强化与代表式神筛选', () => {
  const preset = defaultRulePresetsStore().presets.find((p) => p.id === DEFAULT_RULE_PRESET_ID)!;
  render(
    <FullLevelReview snapshot={mixedSeveritySnapshot()} preset={preset} goToReading={vi.fn()} />,
  );
  fireEvent.click(screen.getByRole('button', { name: '确认规则并分析' }));
  expect(screen.getAllByRole('article')).toHaveLength(3);

  /** 验证轻度建议弃置（同款冗余）页签与卡片徽标。 */
  fireEvent.click(screen.getByRole('button', { name: /轻度建议弃置（同款冗余） 1/ }));
  const redCards = screen.getAllByRole('article');
  expect(redCards).toHaveLength(1);
  expect(within(redCards[0]).getByText('轻度建议弃置 · 同款冗余')).toBeTruthy();
  expect(within(redCards[0]).getByText('满4腿 · 有效强化 3/5 次')).toBeTruthy();
  expect(within(redCards[0]).getByText('[有效 +2次]')).toBeTruthy();
  expect(within(redCards[0]).getByText('[初始有效]')).toBeTruthy();
  expect(within(redCards[0]).getByText(/同款已有 3 个强化命中 ≥ 4 次/)).toBeTruthy();

  /** 验证一般建议弃置（满 4 腿中 2 次）页签与暖琥珀卡片徽标。 */
  fireEvent.click(screen.getByRole('button', { name: /一般建议弃置 1/ }));
  const modCards = screen.getAllByRole('article');
  expect(modCards).toHaveLength(1);
  expect(within(modCards[0]).getByText('一般建议弃置')).toBeTruthy();
  expect(within(modCards[0]).getByText('满4腿 · 有效强化 2/5 次')).toBeTruthy();

  /** 验证强烈建议弃置（2 腿双瘸腿未全中）页签与深红卡片徽标。 */
  fireEvent.click(screen.getByRole('button', { name: /强烈建议弃置 1/ }));
  const strongCards = screen.getAllByRole('article');
  expect(strongCards).toHaveLength(1);
  expect(within(strongCards[0]).getByText('强烈建议弃置')).toBeTruthy();
  expect(within(strongCards[0]).getByText('2腿双瘸腿 · 有效强化 1/3 次')).toBeTruthy();
  expect(within(strongCards[0]).getByText('[有效 +1次]')).toBeTruthy();
  expect(within(strongCards[0]).getByText('[歪 +2次]')).toBeTruthy();

  /** 验证全部候选、底子下拉、有效强化次数、排序与代表式神联合检索。 */
  fireEvent.click(screen.getByRole('button', { name: /全部候选 3/ }));
  selectChoiceOption('初始底子', '2腿双瘸腿');
  expect(screen.getAllByRole('article')).toHaveLength(1);
  selectChoiceOption('初始底子', '全部底子');
  selectChoiceOption('有效强化', '3 次');
  expect(screen.getAllByRole('article')).toHaveLength(1);
  selectChoiceOption('有效强化', '全部次数');
  selectChoiceOption('排序方式', '副速度从高到低');
  fireEvent.change(screen.getByLabelText('搜索套装 / 主属性 / 式神'), {
    target: { value: '须佐' },
  });
  expect(screen.getAllByRole('article')).toHaveLength(3);
  fireEvent.change(screen.getByLabelText('搜索套装 / 主属性 / 式神'), {
    target: { value: '不存在的式神' },
  });
  expect(screen.queryByRole('article')).toBeNull();

  expect(screen.queryByRole('button', { name: '查看博主方案码（近半年）' })).toBeNull();
  expect(screen.queryByText(/未强化胚子想批量弃置/)).toBeNull();
});
