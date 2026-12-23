/** @file 覆盖结界卡游戏方案优化改写、处置建议文案与单条审计边界分支。 */
import { describe, expect, it } from 'vitest';
import { describeGameScheme } from '../src/features/realm-card-synthesis/model/game-synthesis-advice';
import { auditGameSynthesisScheme } from '../src/features/realm-card-synthesis/model/game-synthesis-audit';
import type { GameSynthesisScheme } from '../src/features/realm-card-synthesis/model/game-synthesis-code';
import { optimizeGameSynthesis } from '../src/features/realm-card-synthesis/model/game-synthesis-optimization';
import { CARD_TYPE } from '../src/features/realm-card-synthesis/model/synthesis-card-types';
import { buildSynthesisInventory } from '../src/features/realm-card-synthesis/model/synthesis-inventory';
import { buildSynthesisPlan } from '../src/features/realm-card-synthesis/model/synthesis-plan';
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

describe('结界卡游戏方案优化与审计分支', () => {
  it('optimizeGameSynthesis 与 advice 覆盖多候选排序、重复/低效/升 3 备用及 4 星洗卡剩余分支', () => {
    const stock = buildSynthesisInventory(
      [
        { uid: 'v6', itemId: 200016 },
        { uid: 'v5', itemId: 200015 },
        { uid: 'v1a', itemId: 200011 },
        { uid: 'v1b', itemId: 200011 },
        { uid: 'v1c', itemId: 200011 },
        { uid: 'v1d', itemId: 200011 },
      ],
      SIX_STAR_PREFS,
    )!;
    const plan = buildSynthesisPlan(stock, SIX_STAR_PREFS);
    const schemes: GameSynthesisScheme[] = [
      {
        name: '混池方案',
        slots: [
          { star: 5, types: [CARD_TYPE.taiyin] },
          { star: 1, types: [CARD_TYPE.umbrella] },
          { star: 1, types: [CARD_TYPE.umbrella] },
        ],
      },
      makeScheme('四星洗一', [4, 1, 1]),
      makeScheme('四星洗二', [4, 1, 1]),
      makeScheme('四星洗三', [4, 1, 1]),
      makeScheme('四星洗四', [4, 1, 1]),
      makeScheme('升三备用', [2, 1, 1]),
      makeScheme('低效方案', [6, 5, 5]),
    ];

    const opt = optimizeGameSynthesis(schemes, stock, plan);
    expect(opt.schemes[5].action).toBe('standby');
    expect(opt.schemes[5].reason).toContain('3 星升星胚胎');
    expect(opt.schemes[6].action).toBe('review');
    expect(
      opt.schemes.some((item) => item.action === 'remove' && item.reason.includes('重复')),
    ).toBe(true);

    const directIneff = describeGameScheme(
      {
        index: 0,
        scheme: makeScheme('直接低效', [6, 5, 5]),
        audit: { available: 0, pool: 'variant', issues: [] },
        recipe: '6-5-5',
        topStar: 6,
        sumStars: 16,
        lowMaterials: 0,
        sameStar: false,
        role: 'inefficient',
        duplicateOfIndex: null,
      },
      undefined,
      [],
      plan,
    );
    expect(directIneff.action).toBe('remove');
    expect(directIneff.reason).toContain('无法升星');

    const stockNo4 = buildSynthesisInventory(
      [
        { uid: 'v6', itemId: 200016 },
        { uid: 'v1a', itemId: 200011 },
        { uid: 'v1b', itemId: 200011 },
      ],
      DEFAULT_SYNTHESIS_PREFERENCES,
    )!;
    const optNo4 = optimizeGameSynthesis(
      [makeScheme('六星洗卡', [6, 1, 1]), makeScheme('四星洗卡', [4, 1, 1])],
      stockNo4,
      buildSynthesisPlan(stockNo4, DEFAULT_SYNTHESIS_PREFERENCES),
    );
    expect(optNo4.schemes[1].reason).toContain('多数量模式补齐低星');

    const stockHas4 = buildSynthesisInventory(
      [
        { uid: 'v6', itemId: 200016 },
        { uid: 'v1a', itemId: 200011 },
        { uid: 'v1b', itemId: 200011 },
        { uid: 'v4', itemId: 200014 },
      ],
      DEFAULT_SYNTHESIS_PREFERENCES,
    )!;
    const optHas4 = optimizeGameSynthesis(
      [makeScheme('六星洗卡', [6, 1, 1]), makeScheme('四星洗卡', [4, 1, 1])],
      stockHas4,
      buildSynthesisPlan(stockHas4, DEFAULT_SYNTHESIS_PREFERENCES),
    );
    expect(optHas4.schemes[1].reason).toContain('预计留有 1 张 4 星底卡');
  });

  it('auditGameSynthesisScheme 覆盖空槽位、未知卡种、低星低效告警及无库存可用次数估算', () => {
    const emptyAudit = auditGameSynthesisScheme(
      {
        name: '空槽方案',
        slots: [
          { star: 5, types: [] },
          { star: 1, types: [99] },
          { star: 1, types: [CARD_TYPE.umbrella] },
        ],
      },
      null,
    );
    expect(emptyAudit.available).toBeNull();
    expect(emptyAudit.issues.some((m) => m.includes('需要勾选卡种'))).toBe(true);
    expect(emptyAudit.issues.some((m) => m.includes('未识别的卡种'))).toBe(true);

    const stock = buildSynthesisInventory(
      [{ uid: 'v1', itemId: 200011 }],
      DEFAULT_SYNTHESIS_PREFERENCES,
    )!;
    const lowAudit = auditGameSynthesisScheme(
      makeScheme('三星低效', [3, 1, 1], CARD_TYPE.fish),
      stock,
    );
    expect(lowAudit.available).toBe(0);
    expect(lowAudit.issues.some((m) => m.includes('无法升至更高星级'))).toBe(true);
  });
});
