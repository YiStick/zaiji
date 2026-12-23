/** @file 覆盖结界卡游戏方案排序、冲突检测与低效白烧摘要边界分支。 */
import { describe, expect, it } from 'vitest';
import type { GameSynthesisScheme } from '../src/features/realm-card-synthesis/model/game-synthesis-code';
import {
  describeGameSchemeSummary,
  detectGameSchemeOrderConflicts,
  schemeStructuralRank,
  templateSacrificeTier,
} from '../src/features/realm-card-synthesis/model/game-synthesis-order';
import { CARD_TYPE } from '../src/features/realm-card-synthesis/model/synthesis-card-types';
import { DEFAULT_SYNTHESIS_PREFERENCES } from '../src/features/realm-card-synthesis/model/synthesis-preferences';
import type { SynthesisPreferences } from '../src/features/realm-card-synthesis/model/synthesis-preferences';

/** 多 6 星且不留用 4 星的测试偏好。 */
const SIX_STAR_PREFS: SynthesisPreferences = {
  target: 'taiko',
  strategy: 'six-star',
  keepOther: true,
};

/** 构造同池指定星级三槽方案。@param name 方案名。@param stars 三槽星级。@param type 卡种。@returns 游戏方案。 */
function makeScheme(
  name: string,
  stars: readonly [1 | 2 | 3 | 4 | 5 | 6, 1 | 2 | 3 | 4 | 5 | 6, 1 | 2 | 3 | 4 | 5 | 6],
  type: number = CARD_TYPE.umbrella,
): GameSynthesisScheme {
  return {
    name,
    slots: [
      { star: stars[0], types: [type] },
      { star: stars[1], types: [type] },
      { star: stars[2], types: [type] },
    ],
  };
}

describe('结界卡游戏方案排序与冲突模型分支', () => {
  it('describeGameSchemeSummary 覆盖低效白烧三档星级、未分池洗卡/升星及太阴/非太阴池', () => {
    const sixIneff = describeGameSchemeSummary(
      makeScheme('六星白烧', [6, 5, 5], CARD_TYPE.taiyin),
      'taiyin',
    );
    expect(sixIneff.role).toBe('inefficient');
    expect(sixIneff.purposeDetail).toContain('6 星已达最高星');
    expect(sixIneff.expectation).not.toBeNull();

    const midIneff = describeGameSchemeSummary(makeScheme('五星白烧', [5, 5, 1]), 'variant');
    expect(midIneff.purposeDetail).toContain('平均星级不足以升星');

    const lowIneff = describeGameSchemeSummary(makeScheme('低星白烧', [3, 1, 1]), null);
    expect(lowIneff.purposeDetail).toContain('有效升 3/4 星配方');
    expect(lowIneff.expectation).toBeNull();

    const unpooledReroll = describeGameSchemeSummary(makeScheme('混池洗五', [5, 1, 1]), null);
    expect(unpooledReroll.purposeLabel).toBe('5 星洗卡（待分池）');
    expect(unpooledReroll.expectation).toBeNull();

    const unpooledUp = describeGameSchemeSummary(makeScheme('混池升六', [5, 4, 4]), null);
    expect(unpooledUp.purposeLabel).toContain('待分池');
  });

  it('schemeStructuralRank 与 templateSacrificeTier 覆盖多 6 星与多数量全档位分支', () => {
    expect(schemeStructuralRank('reroll', [6, 1, 1], SIX_STAR_PREFS)).toBe(10);
    expect(schemeStructuralRank('upgrade-6', [5, 4, 4], SIX_STAR_PREFS)).toBe(20);
    expect(schemeStructuralRank('upgrade-6', [4, 4, 4], SIX_STAR_PREFS)).toBe(25);
    expect(schemeStructuralRank('upgrade-5', [4, 3, 3], SIX_STAR_PREFS)).toBe(30);
    expect(schemeStructuralRank('reroll', [5, 1, 1], SIX_STAR_PREFS)).toBe(35);
    expect(schemeStructuralRank('reroll', [4, 1, 1], SIX_STAR_PREFS)).toBe(40);
    expect(schemeStructuralRank('upgrade-4', [3, 2, 2], SIX_STAR_PREFS)).toBe(50);
    expect(schemeStructuralRank('upgrade-3', [2, 1, 1], SIX_STAR_PREFS)).toBe(60);
    expect(schemeStructuralRank('inefficient', [3, 1, 1], SIX_STAR_PREFS)).toBe(90);

    expect(schemeStructuralRank('reroll', [4, 1, 1], DEFAULT_SYNTHESIS_PREFERENCES)).toBe(20);
    expect(schemeStructuralRank('upgrade-3', [2, 1, 1], DEFAULT_SYNTHESIS_PREFERENCES)).toBe(60);
    expect(schemeStructuralRank('inefficient', [3, 1, 1], DEFAULT_SYNTHESIS_PREFERENCES)).toBe(90);

    expect(templateSacrificeTier('reroll', 4, false, SIX_STAR_PREFS)).toBe(1);
    expect(templateSacrificeTier('reroll', 4, false, DEFAULT_SYNTHESIS_PREFERENCES)).toBeNull();
  });

  it('detectGameSchemeOrderConflicts 跳过不同材料池且忽略无效池', () => {
    const { conflicts } = detectGameSchemeOrderConflicts(
      [
        {
          index: 0,
          pool: 'taiyin',
          stars: [5, 4, 4],
          role: 'upgrade-6',
          action: 'standby',
          assignedOrder: null,
        },
        {
          index: 1,
          pool: 'variant',
          stars: [5, 1, 1],
          role: 'reroll',
          action: 'standby',
          assignedOrder: null,
        },
      ],
      DEFAULT_SYNTHESIS_PREFERENCES,
    );
    expect(conflicts).toHaveLength(0);
  });
});
