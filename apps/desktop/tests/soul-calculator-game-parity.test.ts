/** @file 严测阴阳师游戏内精确面板、99.9% 满暴判定、额外属性与全部 15 项指标。 */
import { describe, expect, it } from 'vitest';
import type { SoulRecord } from '../src/shared/types/account-types';
import {
  calculatePanel,
  createPanelBonus,
  critPrecisionState,
  emptyBonus,
  formatCritPrecisionNote,
  isExactFullCrit,
} from '../src/features/soul-calculator/model/panel';
import { metricValue, searchSouls } from '../src/features/soul-calculator/model/search';
import type { Metric, SearchOptions } from '../src/features/soul-calculator/model/search-types';
import { recommendedMainAttrs } from '../src/features/soul-calculator/model/target-presets';

const base = {
  attack: 3300,
  hp: 11000,
  defense: 450,
  speed: 115,
  crit: 0.1,
  critDamage: 1.5,
  effectHit: 0.1,
  effectResist: 0.05,
};

/** 构造六星满级御魂测试夹具。@param uid 标识。@param pos 号位。@param suitId 套装。@param extra 可选覆盖。 */
function makeSoul(
  uid: string,
  pos: number,
  suitId: number,
  extra: Partial<SoulRecord> = {},
): SoulRecord {
  return {
    uid,
    equipId: (10 + pos) * 10000 + 6,
    suitId,
    strongLevel: 15,
    inHero: false,
    inPlan: false,
    baseAttrs: {},
    randomAttrs: {},
    ...extra,
  };
}

/** 构造默认搜索选项。@param overrides 覆盖项。 */
function makeOptions(overrides: Partial<SearchOptions> = {}): SearchOptions {
  return {
    base,
    extra: emptyBonus,
    metric: 'damage',
    constraints: [],
    sets: [],
    mainAttrs: {},
    maxLevel: true,
    sixStarOnly: true,
    limit: 100000,
    resultLimit: 15,
    ...overrides,
  };
}

describe('精确面板、99.9% 满暴判定与 15 项游戏内指标', () => {
  it('严格遵循游戏内基础面板+额外属性公式，保留精确浮点速度且不误判 99.9% 满暴', () => {
    const bonus = createPanelBonus({
      attackRate: 0.55,
      attack: 486 + 1200,
      hpRate: 0.15,
      defenseRate: 0.3,
      speed: 17.84,
      crit: 0.899,
      critDamage: 1.25,
      effectHit: 0.35,
      effectResist: 0.25,
    });
    const panel = calculatePanel(base, bonus);
    expect(panel.attack).toBeCloseTo(3300 * 1.55 + 1686, 6);
    expect(panel.hp).toBeCloseTo(11000 * 1.15, 6);
    expect(panel.defense).toBeCloseTo(450 * 1.3, 6);
    expect(panel.speed).toBeCloseTo(132.84, 6);
    expect(panel.crit).toBeCloseTo(0.999, 6);
    expect(isExactFullCrit(panel.crit)).toBe(false);
    expect(critPrecisionState(panel.crit)).toBe('near-full-white-hit');
    expect(formatCritPrecisionNote(panel.crit)).toContain('白字');
    expect(isExactFullCrit(0.9999999999999999)).toBe(true);
    expect(critPrecisionState(1)).toBe('full');
  });

  it('精确计算全部 15 项游戏内指标与主属性联动', () => {
    const panel = {
      attack: 8000,
      hp: 30000,
      defense: 1200,
      speed: 256.78,
      crit: 0.8,
      critDamage: 2.6,
      effectHit: 1.4,
      effectResist: 1.1,
    };
    expect(metricValue(panel, 'damage')).toBeCloseTo(8000 * 2.6);
    expect(metricValue(panel, 'hpDamage')).toBeCloseTo(30000 * 2.6);
    expect(metricValue(panel, 'defenseDamage')).toBeCloseTo(1200 * 2.6);
    expect(metricValue(panel, 'healing')).toBeCloseTo(30000 * 2.6);
    expect(metricValue(panel, 'shield')).toBeCloseTo(30000 * 2.6);
    expect(metricValue(panel, 'damageExpectation')).toBeCloseTo(8000 * (1 + 0.8 * 1.6));
    expect(metricValue({ ...panel, crit: 1.25 }, 'damageExpectation')).toBeCloseTo(8000 * 2.6);
    expect(metricValue(panel, 'hitPlusResist')).toBeCloseTo(2.5);
    expect(recommendedMainAttrs('hpDamage')[6]).toEqual([
      'critRateAdditionVal',
      'critPowerAdditionVal',
    ]);
    expect(recommendedMainAttrs('shield')[2]).toEqual(['maxHpAdditionRate']);
    expect(recommendedMainAttrs('hitPlusResist')[4]).toEqual(['debuffEnhance', 'debuffResist']);
  });

  it('伤害期望、生命输出、护盾量与命中+抵抗在单边/双边约束下与精确公式一致', () => {
    const souls = [1, 2, 3, 4, 5, 6].flatMap((pos) => [
      makeSoul(`a-${pos}`, pos, 300019, {
        randomAttrs: {
          critRateAdditionVal: 0.1,
          critPowerAdditionVal: 0.2,
          debuffEnhance: 0.15,
        },
      }),
      makeSoul(`b-${pos}`, pos, 300039, {
        randomAttrs: { attackAdditionRate: 0.15, debuffResist: 0.18, speedAdditionVal: 8 },
      }),
    ]);
    for (const metric of ['damageExpectation', 'hitPlusResist', 'shield', 'hpDamage'] as Metric[]) {
      const outcome = searchSouls(
        souls,
        makeOptions({
          metric,
          constraints: [
            { metric: 'speed', min: 120, max: 160 },
            { metric: 'attack', min: 3300, max: null },
          ],
        }),
      );
      expect(outcome.truncated).toBe(false);
      expect(outcome.result).not.toBeNull();
      expect(outcome.result!.value).toBeCloseTo(metricValue(outcome.result!.panel, metric), 8);
    }
  });
});
