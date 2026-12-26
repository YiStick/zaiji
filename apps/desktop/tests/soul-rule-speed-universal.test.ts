/** @file 验证全御魂速度恒有效不变量：1/3/5冷门固有首领、未勾速度的自定义规则、空流派回退与雷区显式禁速。 */
import { describe, expect, it } from 'vitest';
import { createBuiltinRulePresets } from '../src/features/soul-discard/model/rule-preset-builtins';
import { analyzeWithRulePreset } from '../src/features/soul-discard/model/rule-preset-engine';
import { evaluateSubstatsForKeys } from '../src/features/soul-discard/model/soul-substat-metrics';
import { KEYS, makeTestSnapshot, makeTestSoul, roll } from './soul-rule-fixture';

const { ATK_F, CDMG, DEF_F, HP_F, SPD, CRIT, ATK_R } = KEYS;

describe('全御魂速度强化永不判歪规则回归', () => {
  const medium = createBuiltinRulePresets().find((p) => p.id === 'medium-balanced')!;

  it('复现实机 1 号位鬼灵歌伎（固有效果抵抗 +8%、副速 +3次=11）：速度计为有效且不再判强烈弃置', () => {
    const gejiRes3 = makeTestSoul(
      'geji-1-res-spd3',
      300077,
      1,
      { [ATK_F]: 486 },
      [roll(ATK_F, 2, 22.81), roll(CDMG, 1, 0.0356), roll(HP_F, 2, 109.035), roll(SPD, 4, 2.75)],
      { singleAttr: 6, lock: true },
    );
    const gejiRes2 = makeTestSoul(
      'geji-1-res-spd2',
      300077,
      1,
      { [ATK_F]: 486 },
      [roll(ATK_F, 3, 22.8), roll(CDMG, 1, 0.035), roll(HP_F, 2, 109), roll(SPD, 3, 2.75)],
      { singleAttr: 6 },
    );
    const gejiRes1 = makeTestSoul(
      'geji-1-res-spd1',
      300077,
      1,
      { [ATK_F]: 486 },
      [roll(ATK_F, 4, 22.8), roll(CDMG, 1, 0.035), roll(HP_F, 2, 109), roll(SPD, 2, 2.75)],
      { singleAttr: 6 },
    );
    const snapshot = makeTestSnapshot([gejiRes3, gejiRes2, gejiRes1]);
    const byId = new Map(analyzeWithRulePreset(snapshot, medium).rows.map((r) => [r.uid, r]));

    const r3 = byId.get('geji-1-res-spd3')!;
    expect(r3.bestArchetype).toBe('A14');
    expect(r3.status).toBe('keep');
    expect([r3.effectiveUpgrades, r3.wastedUpgrades]).toEqual([3, 2]);
    expect(r3.substats.find((s) => s.attrKey === SPD)).toMatchObject({
      isEffective: true,
      upgradeCount: 3,
    });

    const r2 = byId.get('geji-1-res-spd2')!;
    expect([r2.status, r2.discardCategory, r2.effectiveUpgrades]).toEqual([
      'candidate',
      'moderate',
      2,
    ]);
    expect(r2.substats.find((s) => s.attrKey === SPD)?.isEffective).toBe(true);

    const r1 = byId.get('geji-1-res-spd1')!;
    expect([r1.status, r1.discardCategory, r1.effectiveUpgrades]).toEqual([
      'candidate',
      'strong',
      1,
    ]);
    expect(r1.substats.find((s) => s.attrKey === SPD)?.isEffective).toBe(true);
  });

  it('未勾选速度的自定义规则组与空流派回退均将速度计为有效；仅显式列入雷区时禁速', () => {
    const profile = {
      initialLegs: 4 as const,
      maxPossibleUpgrades: 5,
      totalEvents: 9,
      substats: [
        { attrKey: CRIT, value: 0.056, totalCount: 2, upgradeCount: 1 },
        { attrKey: SPD, value: 8.4, totalCount: 3, upgradeCount: 2 },
        { attrKey: ATK_F, value: 45, totalCount: 2, upgradeCount: 1 },
        { attrKey: DEF_F, value: 10, totalCount: 2, upgradeCount: 1 },
      ],
    };

    // 未勾选速度的常规规则组：速度仍算有效，有效强化 = 暴击1 + 速度2 = 3。
    const normalEval = evaluateSubstatsForKeys(profile, [CRIT], [ATK_R], []);
    expect([normalEval.effectiveUpgrades, normalEval.wastedUpgrades]).toEqual([3, 2]);
    expect(normalEval.details.find((d) => d.attrKey === SPD)?.isEffective).toBe(true);

    // 显式将速度设为雷区：尊重雷区配置。
    const forbiddenEval = evaluateSubstatsForKeys(profile, [CRIT], [ATK_R], [SPD]);
    expect(forbiddenEval.hasForbiddenUpgrade).toBe(true);
    expect(forbiddenEval.details.find((d) => d.attrKey === SPD)?.isEffective).toBe(false);
    expect([forbiddenEval.effectiveUpgrades, forbiddenEval.wastedUpgrades]).toEqual([1, 4]);

    // 空规则组回退：速度不判歪，且 effectiveUpgrades 与 substats 严格一致。
    const emptyPreset = { ...medium, groups: [] };
    const soul = makeTestSoul('empty-spd', 300048, 1, { [ATK_F]: 486 }, [
      roll(SPD, 3, 2.8),
      roll(ATK_F, 3, 25),
      roll(DEF_F, 2, 5),
      roll(HP_F, 1, 100),
    ]);
    const row = analyzeWithRulePreset(makeTestSnapshot([soul]), emptyPreset).rows[0]!;
    expect(row.bestGroupId).toBeNull();
    expect([row.effectiveUpgrades, row.wastedUpgrades]).toEqual([2, 3]);
    expect(row.substats.find((s) => s.attrKey === SPD)?.isEffective).toBe(true);
  });
});
