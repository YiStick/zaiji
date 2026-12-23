/** @file 覆盖结界卡方案码校验、库存解析、模拟边界、升星目录与槽位排序等模型分支。 */
import { describe, expect, it } from 'vitest';
import {
  decodeGameSynthesisCode,
  MAX_SYNTHESIS_CODE_LENGTH,
} from '../src/features/realm-card-synthesis/model/game-synthesis-code';
import {
  describeSimulationBounds,
  emptySimulationBounds,
  encloseSimulationBounds,
  mergeSimulationBounds,
} from '../src/features/realm-card-synthesis/model/simulation-bounds';
import { CARD_TYPE } from '../src/features/realm-card-synthesis/model/synthesis-card-types';
import { describeStepExpectation } from '../src/features/realm-card-synthesis/model/synthesis-expectation';
import { buildSynthesisInventory } from '../src/features/realm-card-synthesis/model/synthesis-inventory';
import { buildSynthesisPlan } from '../src/features/realm-card-synthesis/model/synthesis-plan';
import {
  DEFAULT_SYNTHESIS_PREFERENCES,
  keptStarFloor,
} from '../src/features/realm-card-synthesis/model/synthesis-preferences';
import {
  classifyStepPurpose,
  describeStepPurpose,
} from '../src/features/realm-card-synthesis/model/synthesis-purpose';
import { simulateSynthesis } from '../src/features/realm-card-synthesis/model/synthesis-simulation';
import {
  inferRecipeSlotRoles,
  maxRecipeTimes,
} from '../src/features/realm-card-synthesis/model/synthesis-upgrade-catalog';

describe('结界卡辅助模型与模拟边界分支', () => {
  it('decodeGameSynthesisCode 覆盖超长码、非法 Base64 与名称数量少于槽位记录的异常', () => {
    expect(() => decodeGameSynthesisCode('A'.repeat(MAX_SYNTHESIS_CODE_LENGTH + 1))).toThrow(
      /方案码过长/,
    );
    expect(() => decodeGameSynthesisCode('***invalid***|YWJj')).toThrow(/无法解析/);

    /** 两条槽位记录但只提供 1 个名称，触发 name === undefined 校验。 */
    const twoRecords = btoa(
      String.fromCharCode(0x15, 0x11, 0x04, 0x04, 0x04, 0x15, 0x11, 0x04, 0x04, 0x04),
    );
    const oneName = btoa('onlyone');
    expect(() => decodeGameSynthesisCode(`${twoRecords}|${oneName}`)).toThrow(
      /数量与槽位记录不一致/,
    );
  });

  it('buildSynthesisInventory 覆盖非数组、数字 uid、缺 itemId 与未核实卡种归类', () => {
    expect(buildSynthesisInventory('bad-input')).toBeNull();
    const stock = buildSynthesisInventory([
      { uid: 101, itemId: 200016 },
      { uid: 'no-item' },
      { uid: 'unknown-card', itemId: 999999 },
      { uid: 'special-card', itemId: 200076 },
      { uid: 'fish-1', itemId: 200021 },
      { uid: 'taiko-1', itemId: 200031 },
    ]);
    expect(stock).not.toBeNull();
    expect(stock!.unclassified).toBeGreaterThanOrEqual(1);
    expect(stock!.variant[6]).toBeGreaterThanOrEqual(1);
  });

  it('classifyStepPurpose、describeStepPurpose 与 describeStepExpectation 覆盖太阴/非太阴升 5 与升星文案', () => {
    expect(classifyStepPurpose('upgrade', 'variant', [4, 3, 2])).toBe('upgrade-variant-five');
    expect(classifyStepPurpose('upgrade', 'taiyin', [3, 3, 3])).toBe('upgrade-taiyin-five');

    const sameCopy = describeStepPurpose('upgrade-taiyin-five', [3, 3, 3]);
    expect(sameCopy.detail).toContain('同星升星');
    const crossCopy = describeStepPurpose('upgrade-taiyin-five', [4, 3, 2]);
    expect(crossCopy.detail).toContain('4+3+2');

    const taiyinExp = describeStepExpectation(
      'upgrade',
      'taiyin',
      [5, 4, 4],
      DEFAULT_SYNTHESIS_PREFERENCES,
      1,
    );
    expect(taiyinExp.summary).toContain('无保底变异');
    expect(taiyinExp.note).toContain('含太阴无保底变异');

    expect(
      keptStarFloor('taiko', { target: 'fish', strategy: 'six-star', keepOther: false }),
    ).toBeNull();
  });

  it('simulation-bounds、upgrade-catalog 与大库存模拟回退分支', () => {
    const target = emptySimulationBounds();
    const zero = emptySimulationBounds();
    mergeSimulationBounds(target, zero, { star: 4, type: CARD_TYPE.taiko }, true, true);
    mergeSimulationBounds(target, zero, { star: 6, type: CARD_TYPE.taiko }, true, false);
    mergeSimulationBounds(target, zero, { star: 3, type: CARD_TYPE.taiko }, true, false);
    mergeSimulationBounds(target, zero, { star: 6, type: CARD_TYPE.fish }, true, false);
    mergeSimulationBounds(target, zero, { star: 5, type: CARD_TYPE.fish }, true, false);
    mergeSimulationBounds(target, zero, { star: 4, type: CARD_TYPE.fish }, true, false);
    const bounds = describeSimulationBounds(target);
    expect(bounds.taiko4[1]).toBe(1);
    expect(bounds.fish5[1]).toBe(1);

    const enclosed = describeSimulationBounds(encloseSimulationBounds(10, 5, null, 5));
    expect(enclosed.taiko[1]).toBe(0);
    expect(enclosed.fish[1]).toBe(5);

    expect(maxRecipeTimes({ 1: 1, 2: 1, 3: 1, 4: 1, 5: 1, 6: 1 }, [])).toBe(0);
    expect(inferRecipeSlotRoles([4, 4, 4], 'variant-reroll')).toEqual([
      'fodder',
      'fodder',
      'fodder',
    ]);
    expect(inferRecipeSlotRoles([1, 6, 1], 'variant-reroll')).toEqual(['fodder', 'base', 'fodder']);

    /** 构造超过 640 手搜索深度的库存，快速触发 MAX_SEARCH_DEPTH 保守估算回退。 */
    const hugeCards = [
      ...Array.from({ length: 650 }, (_, i) => ({ uid: `v6-${i}`, itemId: 200016 })),
      ...Array.from({ length: 1300 }, (_, i) => ({ uid: `v1-${i}`, itemId: 200011 })),
    ];
    const hugeStock = buildSynthesisInventory(hugeCards, DEFAULT_SYNTHESIS_PREFERENCES)!;
    const hugePlan = buildSynthesisPlan(hugeStock, DEFAULT_SYNTHESIS_PREFERENCES);
    expect(hugePlan.steps.length).toBeGreaterThan(0);

    const sim = simulateSynthesis({
      stock: hugeStock,
      plan: hugePlan,
      tryUpgrade: false,
    });
    expect(sim.overall.times[1]).toBeGreaterThan(0);
    expect(sim.limited).toBe(true);
  });

  it('六星策略下剩余 5 星无法凑冲 6 时在两池均触发零散 5 星低星洗卡与槽位优先级排序', () => {
    const cards = [
      { uid: 'v5', itemId: 200015 },
      { uid: 'v1a', itemId: 200011 },
      { uid: 'v1b', itemId: 200021 },
      { uid: 'v1c', itemId: 200071 },
      { uid: 't5', itemId: 200005 },
      { uid: 't1a', itemId: 200001 },
      { uid: 't1b', itemId: 200001 },
    ];
    const prefs = { target: 'taiko' as const, strategy: 'six-star' as const, keepOther: true };
    const stock = buildSynthesisInventory(cards, prefs)!;
    const plan = buildSynthesisPlan(stock, prefs);
    expect(plan.steps.some((step) => step.pool === 'variant' && step.stars[0] === 5)).toBe(true);
    expect(plan.steps.some((step) => step.pool === 'taiyin' && step.stars[0] === 5)).toBe(true);
  });
});
