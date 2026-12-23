/** @file 验证 18 位常规 PVE 辅助的核心公式口径（2+2+2 防御加成、纯速加成、2速4命命中、蚌精盾）。 */
import { describe, expect, it } from 'vitest';
import type { SoulRecord } from '../src/shared/types/account-types';
import { buildPveSoulIndex } from '../src/features/soul-analysis/model/pve-bucket';
import { createDefaultPveAssistOptions } from '../src/features/soul-analysis/model/pve-hero-stats';
import { solvePveAssists } from '../src/features/soul-analysis/model/pve-solver';

/** 构造六星 +15 测试御魂。 */
function makeSoul(
  uid: string,
  suitId: string,
  pos: number,
  baseAttrs: Record<string, number>,
  randomAttrs: Record<string, number>,
  singleAttr?: number | null,
): SoulRecord {
  return {
    uid,
    suitId,
    equipId: (10 + pos) * 10000 + 6,
    strongLevel: 15,
    baseAttrs,
    randomAttrs,
    singleAttr: singleAttr ?? null,
  };
}

describe('常规 PVE 辅助公式与口径验证', () => {
  it('精确计算不见岳 2+2+2 防御加成、卑弥呼散件速、伊邪那美 2速4命与祸津神蚌精盾', () => {
    const defSuits = ['300010', '300023', '300032'];
    const souls: SoulRecord[] = [];
    for (let i = 0; i < defSuits.length; i++) {
      const sub = { defenseAdditionRate: 0.16, defenseAdditionVal: 40, speedAdditionVal: 16 };
      souls.push(
        makeSoul(`def-${i}-a`, defSuits[i], i * 2 + 1, { defenseAdditionRate: 0.55 }, sub),
        makeSoul(`def-${i}-b`, defSuits[i], i * 2 + 2, { defenseAdditionRate: 0.55 }, sub),
      );
    }
    souls.push(
      makeSoul('spd-2', '300019', 2, { speedAdditionVal: 57 }, { speedAdditionVal: 17.2 }),
      makeSoul('yx-1', '300089', 1, { attackAdditionVal: 486 }, { debuffEnhance: 0.2 }),
      makeSoul('yx-2', '300089', 2, { speedAdditionVal: 57 }, { debuffEnhance: 0.2 }),
      makeSoul('yx-3', '300089', 3, { defenseAdditionVal: 104 }, { debuffEnhance: 0.2 }),
      makeSoul('yx-4', '300089', 4, { debuffEnhance: 0.55 }, { debuffEnhance: 0.16 }),
      makeSoul('yh-5', '300091', 5, { maxHpAdditionVal: 2052 }, { debuffEnhance: 0.2 }, 5),
      makeSoul('yh-6', '300091', 6, { maxHpAdditionRate: 0.55 }, { debuffEnhance: 0.2 }, 5),
    );
    const bjSub = {
      maxHpAdditionRate: 0.15,
      critRateAdditionVal: 0.18,
      critPowerAdditionVal: 0.16,
    };
    for (let pos = 1; pos <= 6; pos++) {
      const main: Record<string, number> =
        pos === 6 ? { critPowerAdditionVal: 0.89 } : { maxHpAdditionRate: 0.55 };
      souls.push(makeSoul(`bj-${pos}`, '300034', pos, main, bjSub));
    }

    const index = buildPveSoulIndex(souls, { maxLevelOnly: true, sixStarOnly: true });
    const cards = solvePveAssists(index, {
      ...createDefaultPveAssistOptions(),
      enabledPresetIds: ['bujianyu', 'beimihu', 'yixienamei', 'huojinshen'],
    });

    const bujianyu = cards.find((c) => c.presetId === 'bujianyu')!.plans[0].result;
    expect(bujianyu.panelMode).toBe('bonus');
    expect(bujianyu.value).toBeGreaterThan(2400);

    const beimihu = cards.find((c) => c.presetId === 'beimihu')!.plans[0].result;
    expect(beimihu.panelMode).toBe('bonus');
    expect(beimihu.value).toBeCloseTo(57 + 17.2 + 16 * 5, 5);

    const yixie = cards.find((c) => c.presetId === 'yixienamei')!.plans[0].result;
    expect(yixie.pieces).toHaveLength(6);
    expect(yixie.totalPanel.effectHit).toBeGreaterThan(2.0);

    const huojin = cards.find((c) => c.presetId === 'huojinshen')!.plans[0].result;
    expect(huojin.pieces).toHaveLength(6);
    expect(huojin.totalPanel.crit).toBeGreaterThanOrEqual(1);
    expect(huojin.value).toBeCloseTo(huojin.totalPanel.hp * huojin.totalPanel.critDamage, 5);
  });
});
