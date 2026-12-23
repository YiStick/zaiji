/** @file 实机截图 5 样本回归 + 78 套全覆盖与 P2 同主属性一致律数学不变量测试。 */
import { describe, expect, it } from 'vitest';
import type { AccountSnapshot, SoulRecord } from '../src/shared/types/account-types';
import { createBuiltinRulePresets } from '../src/features/soul-discard/model/rule-preset-builtins';
import { analyzeWithRulePreset } from '../src/features/soul-discard/model/rule-preset-engine';
import {
  ALL_SOUL_SET_NAMES,
  SOUL_EFFECTIVE_ATTR_SET,
} from '../src/features/soul-discard/model/rule-preset-types';
import { createCatalogRuleGroups } from '../src/features/soul-discard/model/soul-set-catalog-rules';

const CRIT = 'critRateAdditionVal';
const CDMG = 'critPowerAdditionVal';
const ATK_R = 'attackAdditionRate';
const HP_R = 'maxHpAdditionRate';
const DEF_R = 'defenseAdditionRate';
const SPD = 'speedAdditionVal';
const HIT = 'debuffEnhance';
const RES = 'debuffResist';
const DEF_F = 'defenseAdditionVal';
const HP_F = 'maxHpAdditionVal';
const ATK_F = 'attackAdditionVal';

const r = (k: string, n: number, v = 0.03): [string, number, number] => [k, v, n];

/** 构造 +15 六星测试御魂快照。 */
function snap(
  uid: string,
  suitId: number,
  slot: number,
  main: Record<string, number>,
  spec: [string, number, number][],
): AccountSnapshot {
  const rolls = spec.flatMap(([k, v, n]) =>
    Array.from({ length: n }, () => [k, v] as [string, number]),
  );
  const randomAttrs: Record<string, number> = {};
  for (const [k, v] of rolls) randomAttrs[k] = (randomAttrs[k] ?? 0) + v;
  const soul: SoulRecord = {
    uid,
    suitId,
    equipId: (10 + slot) * 10000 + 6,
    strongLevel: 15,
    inPlan: false,
    baseAttrs: main,
    randomAttrs,
    randomAttrRolls: rolls,
  };
  return { player: { name: '回归测试', level: 60 }, souls: [soul] } as unknown as AccountSnapshot;
}

describe('v2 实机 5 样本回归、78 套全覆盖与 P2 同主属性一致律', () => {
  const medium = createBuiltinRulePresets().find((p) => p.id === 'medium-balanced')!;

  it('78 套全量覆盖且所有非极限规则 100% 遵守 P2 同主属性一致律', () => {
    const groups = createCatalogRuleGroups();
    const covered = new Set(groups.flatMap((g) => g.setNames));
    for (const setName of ALL_SOUL_SET_NAMES) expect(covered.has(setName)).toBe(true);
    expect(covered.size).toBe(78);

    for (const group of groups) {
      expect(group.archetype).toBeTruthy();
      expect(group.ruleTier).toMatch(/^L[123]$/);
      expect(group.heroes?.length ?? 0).toBeGreaterThan(0);
      if (group.extremeSingleAttr) continue;
      const eff = new Set([...group.coreSubstats, ...group.generalSubstats]);
      for (const pair of group.slotMainPairs) {
        if (SOUL_EFFECTIVE_ATTR_SET.has(pair.main)) {
          expect(
            eff.has(pair.main),
            `${group.id} 违反 P2 同主属性一致律: ${pair.slot}:${pair.main}`,
          ).toBe(true);
        }
      }
    }
  });

  it('样本1：2号位生命破势3腿（暴击×3/固防×3/固生×1/速×1）命中 A4 生暴，有效强化 2/4 强烈弃置', () => {
    const s = snap('hp-poshi-2', 300030, 2, { [HP_R]: 0.55 }, [
      r(CRIT, 3, 0.0274),
      r(DEF_F, 3, 4.6),
      r(HP_F, 1, 102.05),
      r(SPD, 1, 2.85),
    ]);
    const row = analyzeWithRulePreset(s, medium).rows[0]!;
    expect(row.bestArchetype).toBe('A4');
    expect(row.status).toBe('candidate');
    expect(row.discardCategory).toBe('strong');
    expect([row.effectiveUpgrades, row.wastedUpgrades]).toEqual([2, 2]);
    expect(row.substats.filter((x) => x.isEffective).map((x) => x.attrKey)).toEqual([CRIT, SPD]);
  });

  it('样本2：4号位生命破势3腿（暴击×4/生加×2/速×1/命中×1）命中 A4 生暴，4/4 全中核心保留且命中无效', () => {
    const s = snap('hp-poshi-4', 300030, 4, { [HP_R]: 0.55 }, [
      r(CRIT, 4, 0.0276),
      r(HP_R, 2, 0.0252),
      r(SPD, 1, 2.82),
      r(HIT, 1, 0.0341),
    ]);
    const row = analyzeWithRulePreset(s, medium).rows[0]!;
    expect(row.bestArchetype).toBe('A4');
    expect(row.status).toBe('keep');
    expect([row.effectiveUpgrades, row.wastedUpgrades]).toEqual([4, 0]);
    expect(row.substats.filter((x) => x.isEffective).map((x) => x.attrKey)).toEqual([
      CRIT,
      HP_R,
      SPD,
    ]);
    expect(row.substats.find((x) => x.attrKey === HIT)?.isEffective).toBe(false);
  });

  it('样本3：4号位生命狂骨3腿（暴伤×2/暴击×3/速×2/抵抗×1）命中 A4 生暴，4/4 全中核心保留且抵抗无效', () => {
    const s = snap('hp-kuanggu-4', 300048, 4, { [HP_R]: 0.55 }, [
      r(CDMG, 2, 0.0363),
      r(CRIT, 3, 0.0262),
      r(SPD, 2, 2.81),
      r(RES, 1, 0.0359),
    ]);
    const row = analyzeWithRulePreset(s, medium).rows[0]!;
    expect(row.bestArchetype).toBe('A4');
    expect(row.status).toBe('keep');
    expect([row.effectiveUpgrades, row.wastedUpgrades]).toEqual([4, 0]);
    expect(row.substats.filter((x) => x.isEffective).map((x) => x.attrKey)).toEqual([
      CDMG,
      CRIT,
      SPD,
    ]);
    expect(row.substats.find((x) => x.attrKey === RES)?.isEffective).toBe(false);
  });

  it('样本4：6号位暴伤隐念3腿（暴击×1/抵抗×2/固防×3/生加×2）命中 A1 攻暴，仅暴击有效、0/4 强烈弃置', () => {
    const s = snap('cdmg-yinnian-6', 300086, 6, { [CDMG]: 0.89 }, [
      r(CRIT, 1, 0.0298),
      r(RES, 2, 0.03695),
      r(DEF_F, 3, 4.32),
      r(HP_R, 2, 0.02945),
    ]);
    const row = analyzeWithRulePreset(s, medium).rows[0]!;
    expect(row.bestArchetype).toBe('A1');
    expect(row.status).toBe('candidate');
    expect(row.discardCategory).toBe('strong');
    expect([row.effectiveUpgrades, row.wastedUpgrades]).toEqual([0, 4]);
    expect(row.substats.filter((x) => x.isEffective).map((x) => x.attrKey)).toEqual([CRIT]);
    expect(row.substats.find((x) => x.attrKey === RES)?.isEffective).toBe(false);
    expect(row.substats.find((x) => x.attrKey === DEF_F)?.isEffective).toBe(false);
    expect(row.substats.find((x) => x.attrKey === HP_R)?.isEffective).toBe(false);
  });

  it('样本5：4号位效果命中招财猫2腿（命中×3/攻%×2/固防×1/固生×1）命中 A9 速命，副命中有效(+2次)且强烈弃置', () => {
    const s = snap('hit-zhaocai-4', 300010, 4, { [HIT]: 0.55 }, [
      r(HIT, 3, 0.0358),
      r(ATK_R, 2, 0.028),
      r(DEF_F, 1, 4.5),
      r(HP_F, 1, 110),
    ]);
    const row = analyzeWithRulePreset(s, medium).rows[0]!;
    expect(row.bestArchetype).toBe('A9');
    expect(row.bestHeroes).toContain('SP阎魔');
    expect(row.status).toBe('candidate');
    expect(row.discardCategory).toBe('strong');
    expect([row.effectiveUpgrades, row.wastedUpgrades]).toEqual([2, 1]);
    expect(row.substats.find((x) => x.attrKey === HIT)).toMatchObject({
      isEffective: true,
      upgradeCount: 2,
    });
    expect(row.substats.find((x) => x.attrKey === ATK_R)?.isEffective).toBe(false);
  });

  it('特例与 L3 A14 兜底：日女巳时 4 命走 A14 双命中、地藏 6 暴走 A4 全位、2 防破势走 A5 防暴', () => {
    const rinv = snap('hit-rinv-4', 300013, 4, { [HIT]: 0.55 }, [
      r(HIT, 4, 0.036),
      r(SPD, 2, 2.8),
      r(ATK_F, 2, 27),
      r(HP_F, 1, 110),
    ]);
    const rinvRow = analyzeWithRulePreset(rinv, medium).rows[0]!;
    expect(rinvRow.bestArchetype).toBe('A14');
    expect(rinvRow.status).toBe('keep');
    expect(rinvRow.effectiveUpgrades).toBe(4);

    const defSoul = snap('def-poshi-2', 300030, 2, { [DEF_R]: 0.55 }, [
      r(CRIT, 3, 0.03),
      r(DEF_R, 3, 0.03),
      r(SPD, 1, 2.8),
      r(ATK_F, 2, 27),
    ]);
    const defRow = analyzeWithRulePreset(defSoul, medium).rows[0]!;
    expect(defRow.bestArchetype).toBe('A5');
    expect(defRow.status).toBe('keep');

    const dizang = snap('hp-dizang-6', 300003, 6, { [CRIT]: 0.55 }, [
      r(CDMG, 3, 0.036),
      r(HP_R, 3, 0.028),
      r(SPD, 1, 2.8),
      r(ATK_F, 2, 27),
    ]);
    const dizangRow = analyzeWithRulePreset(dizang, medium).rows[0]!;
    expect(dizangRow.bestArchetype).toBe('A4');
    expect(dizangRow.status).toBe('keep');
  });
});
