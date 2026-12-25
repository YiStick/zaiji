/** @file 覆盖御魂计算器的方向套装组剪枝与快捷套装模式转换。 */
import { describe, expect, it } from 'vitest';
import type { SoulRecord } from '../src/shared/types/account-types';
import {
  buildSetRulesForMode,
  detectSetPresetMode,
  splitSetRulesForSearch,
} from '../src/features/soul-calculator/hooks/set-mode-helpers';
import {
  canStillSatisfySetGroups,
  isBossSuit,
  matchesSetRules,
  suitDirectionOf,
  suitIdsInDirection,
  summarizeActiveSets,
  twoPieceActivations,
} from '../src/features/soul-calculator/model/set-groups';

/** 构造六件指定套装编号的御魂列表。@param suitIds 六个套装编号。@returns 六件御魂。 */
function makeSix(suitIds: number[]): SoulRecord[] {
  return suitIds.map((suitId, idx) => ({
    uid: `sg-${idx + 1}`,
    suitId,
    equipId: 100006 + (idx + 1) * 10000,
    strongLevel: 15,
    inHero: false,
    inPlan: false,
    baseAttrs: { attackAdditionVal: 486 },
  }));
}

describe('soul-calculator 方向套装组与快捷模式', () => {
  it('set-groups 覆盖方向查询、两件套激活次数、汇总排序、四件方向匹配与剪枝失败分支', () => {
    expect(suitDirectionOf('300048')).toBe('攻击套');
    expect(suitDirectionOf('unknown-id')).toBeNull();
    expect(isBossSuit('300052')).toBe(true);
    expect(suitIdsInDirection('未知方向').size).toBe(0);
    expect(twoPieceActivations('300048', 1)).toBe(0);
    expect(twoPieceActivations('300052', 4)).toBe(1);
    expect(twoPieceActivations('unknown-id', 2)).toBe(0);
    expect(twoPieceActivations('300048', 6)).toBe(2);

    const pieces = makeSix([300048, 300048, 300048, 300048, 300052, 300052]);
    const summary = summarizeActiveSets(pieces);
    expect(summary.map((s) => s.suitId)).toEqual(['300048', '300052']);
    expect(summary[0].fourPieceActive).toBe(true);
    expect(summary[1].bossTwoPieceActive).toBe(true);

    expect(
      matchesSetRules(pieces, [{ id: '300048', count: 4 }], [{ direction: '首领御魂', count: 2 }]),
    ).toBe(true);
    expect(
      matchesSetRules(
        pieces,
        [],
        [
          { direction: '攻击套', count: 4 },
          { direction: '首领御魂', count: 2 },
        ],
      ),
    ).toBe(true);
    expect(matchesSetRules(pieces, [], [{ direction: '暴击套', count: 4 }])).toBe(false);
    expect(matchesSetRules(pieces, [], [{ direction: '暴击套', count: 2 }])).toBe(false);
    expect(matchesSetRules(pieces, [{ id: '300030', count: 4 }])).toBe(false);

    const chosen = [{ soul: pieces[0] }, { soul: pieces[4] }];
    expect(
      canStillSatisfySetGroups(
        chosen,
        2,
        [],
        [{ direction: '攻击套', count: 4 }],
        new Map([['攻击套', 2]]),
      ),
    ).toBe(false);
    expect(
      canStillSatisfySetGroups(
        chosen,
        2,
        [],
        [{ direction: '暴击套', count: 2 }],
        new Map([['暴击套', 1]]),
      ),
    ).toBe(false);
    expect(
      canStillSatisfySetGroups(
        chosen,
        4,
        [],
        [
          { direction: '攻击套', count: 4 },
          { direction: '首领御魂', count: 2 },
        ],
        new Map([
          ['攻击套', 4],
          ['首领御魂', 2],
        ]),
      ),
    ).toBe(true);
  });

  it('set-mode-helpers 覆盖五种快捷模式生成、具体首领两件套保态与 sets/setGroups 拆分', () => {
    const modes = ['four-two', 'four-attr2', 'four-boss2', 'two-two-two', 'scattered'] as const;
    for (const mode of modes) {
      const rules = buildSetRulesForMode(mode, [{ id: '300048', count: 4, direction: '攻击套' }]);
      expect(detectSetPresetMode(rules)).toBe(mode);
      expect(splitSetRulesForSearch(rules)).toBeDefined();
    }
    /** 选择具体首领御魂（如鬼灵歌伎/荒骷髅）后仍识别为 4+首领2，不回跳 4+2 指定。 */
    expect(
      detectSetPresetMode([
        { id: '300048', count: 4, direction: '暴击套', anyInDirection: false },
        { id: '300077', count: 2, direction: '首领御魂', anyInDirection: false },
      ]),
    ).toBe('four-boss2');
    expect(
      detectSetPresetMode([
        { id: '300030', count: 4, direction: '全部', anyInDirection: false },
        { id: '300052', count: 2, direction: '全部', anyInDirection: false },
      ]),
    ).toBe('four-boss2');
  });
});
