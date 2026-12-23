/** @file 将固定四加二配方的剪枝结果与完整枚举对照。 */
import { expect, it } from 'vitest';
import type { PanelBonus } from '../src/features/soul-calculator/model/panel';
import { calculatePanel, emptyBonus } from '../src/features/soul-calculator/model/panel';
import type { Metric, SearchOptions } from '../src/features/soul-calculator/model/search';
import { metricValue, searchSouls, soulBonus } from '../src/features/soul-calculator/model/search';
import type { SoulRecord } from '../src/shared/types/account-types';

/** 每个位置有两个破势和一个荒骷髅，兼顾暴击与攻击、暴伤取舍。 */
const slots: SoulRecord[][] = Array.from({ length: 6 }, (_, position) =>
  [0, 1, 2].map((index) => ({
    uid: `${position}-${index}`,
    equipId: (position + 11) * 10000 + 6,
    strongLevel: 15,
    suitId: index === 2 ? 300052 : 300030,
    singleAttr: index === 2 ? 4 : null,
    baseAttrs: { attackAdditionVal: 10 * (index + 1) },
    randomAttrs: {
      attackAdditionRate: (position + index) * 0.01,
      critRateAdditionVal: (index + 1) * 0.04,
      critPowerAdditionVal: (3 - index) * 0.08,
      speedAdditionVal: position + index,
    },
  })),
);
/** 用于完整枚举的裸面板。 */
const base = {
  attack: 2000,
  hp: 10000,
  defense: 400,
  speed: 100,
  crit: 0.1,
  critDamage: 1.5,
  effectHit: 0,
  effectResist: 0,
};

/**
 * 独立遍历全部配装并计算破势两件套，作为剪枝对照。
 * @param options 搜索参数。
 * @returns 符合条件的最大目标值，找不到时为空。
 */
function exhaustive(options: SearchOptions): number | null {
  let best: number | null = null;
  /**
   * 按位置依次枚举，不使用剪枝。
   * @param chosen 已选御魂。
   * @returns 无返回值。
   */
  function visit(chosen: SoulRecord[]): void {
    if (chosen.length < 6) {
      for (const soul of slots[chosen.length]) visit([...chosen, soul]);
      return;
    }
    if (chosen.filter((soul) => soul.suitId === 300030).length !== 4) return;
    const bonus: PanelBonus = { ...options.extra, crit: options.extra.crit + 0.15 };
    for (const soul of chosen)
      for (const key of Object.keys(bonus) as (keyof PanelBonus)[])
        bonus[key] += soulBonus(soul)![key];
    const panel = calculatePanel(base, bonus);
    if (
      options.constraints.some(
        (rule) =>
          (rule.min != null && metricValue(panel, rule.metric) < rule.min) ||
          (rule.max != null && metricValue(panel, rule.metric) > rule.max),
      )
    )
      return;
    const value = metricValue(panel, options.metric);
    if (best == null || value > best) best = value;
  }
  visit([]);
  return best;
}

it('不同目标、上下限与负额外属性下，与完整枚举结果一致', () => {
  const metrics: Metric[] = ['damage', 'healing', 'attack', 'speed', 'crit', 'critDamage'];
  for (const metric of metrics)
    for (const extraAttack of [0, -5]) {
      const options: SearchOptions = {
        base,
        extra: { ...emptyBonus, attack: extraAttack },
        metric,
        constraints: [
          { metric: 'crit', min: 0.65, max: 0.85 },
          { metric: 'speed', min: 110, max: 130 },
        ],
        sets: [
          { id: '300030', count: 4 },
          { id: '300052', count: 2 },
        ],
        mainAttrs: {},
        maxLevel: true,
        limit: 100000,
      };
      const expected = exhaustive(options);
      const result = searchSouls(slots.flat(), options);
      expect(result.truncated).toBe(false);
      expect(result.result?.value ?? null).toBeCloseTo(expected!, 8);
      expect(result.result?.pieces.map((piece) => Math.floor(piece.equipId! / 10000))).toEqual([
        11, 12, 13, 14, 15, 16,
      ]);
    }
});
