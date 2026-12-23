/** @file 验证结界卡游戏方案建议文案决策与模拟器保守估计空库存边界。 */
import { describe, expect, it } from 'vitest';
import { describeGameScheme } from '../src/features/realm-card-synthesis/model/game-synthesis-advice';
import type { IndexedGameScheme } from '../src/features/realm-card-synthesis/model/game-synthesis-advice';
import { buildSynthesisPlan } from '../src/features/realm-card-synthesis/model/synthesis-plan';
import { estimateSynthesis } from '../src/features/realm-card-synthesis/model/synthesis-simulation';

describe('game-synthesis-advice 与 synthesis-simulation 边界', () => {
  it('覆盖 describeGameScheme 的备用/移除原因与 estimateSynthesis 空计划边界', () => {
    const stock = {
      taiyin: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 },
      variant: { 1: 2, 2: 0, 3: 0, 4: 1, 5: 0, 6: 1 },
      keptTaiko: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 },
      keptFish: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 },
      unclassified: 0,
      total: 4,
    };
    const planSix = buildSynthesisPlan(stock, {
      target: 'taiko',
      strategy: 'six-star',
      keepOther: true,
    });
    const makeIndexed = (
      stars: readonly [number, number, number],
      pool: 'variant' | 'taiyin',
    ): IndexedGameScheme => ({
      index: 0,
      scheme: {
        name: '方案',
        slots: [
          { star: stars[0] as 1, types: [2] },
          { star: stars[1] as 1, types: [2] },
          { star: stars[2] as 1, types: [2] },
        ],
      },
      audit: { available: 0, pool, issues: [] },
      recipe: [...stars].sort().join(''),
      topStar: Math.max(...stars),
      sumStars: stars[0] + stars[1] + stars[2],
      lowMaterials: stars.filter((s) => s < 4).length,
      sameStar: stars[0] === stars[1] && stars[1] === stars[2],
    });
    const steps = planSix.steps.map((step, i) => ({
      order: i + 1,
      step,
      sourceIndex: 0,
      targetSlots: null,
      originallyMissing: false,
    }));

    expect(
      describeGameScheme(makeIndexed([4, 4, 4], 'variant'), undefined, steps, planSix).action,
    ).toBe('standby');
    expect(
      describeGameScheme(makeIndexed([2, 2, 2], 'variant'), undefined, steps, planSix).action,
    ).toBe('standby');
    expect(
      describeGameScheme(
        { ...makeIndexed([6, 1, 1], 'variant'), duplicateOfIndex: 0 },
        undefined,
        steps,
        planSix,
      ).action,
    ).toBe('remove');
    expect(
      describeGameScheme(makeIndexed([6, 1, 1], 'taiyin'), undefined, steps, planSix).action,
    ).toBe('standby');

    const planQty = buildSynthesisPlan(stock, {
      target: 'taiko',
      strategy: 'quantity',
      keepOther: true,
    });
    const qtySteps = planQty.steps.map((step, i) => ({
      order: i + 1,
      step,
      sourceIndex: 0,
      targetSlots: null,
      originallyMissing: false,
    }));
    expect(
      describeGameScheme(makeIndexed([4, 1, 2], 'variant'), undefined, qtySteps, planQty).action,
    ).toBe('standby');

    const emptyPlan = buildSynthesisPlan(
      {
        ...stock,
        variant: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 },
        total: 0,
      },
      { target: 'taiko', strategy: 'quantity', keepOther: true },
    );
    const est = estimateSynthesis({
      stock: { taiyin: emptyPlan.remaining.taiyin, variant: emptyPlan.remaining.variant },
      plan: emptyPlan,
      tryUpgrade: false,
    });
    expect(est.limited).toBe(true);
    expect(est.overall.times).toEqual([0, 0]);
  });
});
