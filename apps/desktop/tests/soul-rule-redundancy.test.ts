/** @file 验证 P4 同款库存冗余自适应降级（同款 ≥N 件触发 3 命中降级，跨主属性/跨流派/跨固有/P1 极速互不误挤）。 */
import { describe, expect, it } from 'vitest';
import type { AccountSnapshot, SoulRecord } from '../src/shared/types/account-types';
import { createBuiltinRulePresets } from '../src/features/soul-discard/model/rule-preset-builtins';
import { analyzeWithRulePreset } from '../src/features/soul-discard/model/rule-preset-engine';

const CRIT = 'critRateAdditionVal';
const CDMG = 'critPowerAdditionVal';
const ATK_R = 'attackAdditionRate';
const HP_R = 'maxHpAdditionRate';
const SPD = 'speedAdditionVal';
const HIT = 'debuffEnhance';
const ATK_F = 'attackAdditionVal';
const DEF_F = 'defenseAdditionVal';
const HP_F = 'maxHpAdditionVal';
const r = (k: string, n: number, v = 0.03): [string, number, number] => [k, v, n];

function makeSoul(
  uid: string,
  suitId: number,
  slot: number,
  main: Record<string, number>,
  spec: [string, number, number][],
  extra: Partial<SoulRecord> = {},
): SoulRecord {
  const rolls = spec.flatMap(([k, v, n]) =>
    Array.from({ length: n }, () => [k, v] as [string, number]),
  );
  const randomAttrs: Record<string, number> = {};
  for (const [k, v] of rolls) randomAttrs[k] = (randomAttrs[k] ?? 0) + v;
  return {
    uid,
    suitId,
    equipId: (10 + slot) * 10000 + 6,
    strongLevel: 15,
    inPlan: false,
    baseAttrs: main,
    randomAttrs,
    randomAttrRolls: rolls,
    ...extra,
  };
}

function makeSnapshot(souls: SoulRecord[]): AccountSnapshot {
  return { player: { name: '冗余测试', level: 60 }, souls } as unknown as AccountSnapshot;
}

describe('P4 同款库存冗余自适应降级', () => {
  const medium = createBuiltinRulePresets().find((p) => p.id === 'medium-balanced')!;
  const m1 = { [ATK_F]: 486 };

  it('同款优秀件不足 3 个时保持保留，达到 3 个时仅降级同款 3 命中件，跨主属性/跨首领固有/P1 极速不误挤', () => {
    const excellentA1 = (uid: string) =>
      makeSoul(uid, 300030, 1, m1, [r(CRIT, 3), r(CDMG, 3), r(ATK_R, 1), r(DEF_F, 2, 5)]);
    const hit3Poshi = makeSoul('poshi-hit3', 300030, 1, m1, [
      r(CRIT, 2),
      r(CDMG, 3),
      r(ATK_F, 2, 27),
      r(DEF_F, 2, 5),
    ]);
    const hit3SpeedProtected = makeSoul('poshi-spd-p1', 300030, 1, m1, [
      r(SPD, 4, 3.9),
      r(ATK_F, 2, 27),
      r(DEF_F, 2, 5),
      r(HP_F, 1, 114),
    ]);
    const zcHit4 = makeSoul('zc-4hit-3', 300010, 4, { [HIT]: 0.55 }, [
      r(HIT, 3, 0.036),
      r(SPD, 2, 2.8),
      r(ATK_F, 2, 27),
      r(DEF_F, 2, 5),
    ]);
    const zcHp4 = (uid: string) =>
      makeSoul(uid, 300010, 4, { [HP_R]: 0.55 }, [
        r(HP_R, 3),
        r(SPD, 3, 2.8),
        r(ATK_F, 2, 27),
        r(DEF_F, 1, 5),
      ]);

    const belowRes = analyzeWithRulePreset(
      makeSnapshot([excellentA1('ex-1'), excellentA1('ex-2'), hit3Poshi]),
      medium,
    );
    expect(belowRes.rows.find((x) => x.uid === 'poshi-hit3')?.status).toBe('keep');

    const bossAtk = (uid: string) =>
      makeSoul(uid, 300052, 1, m1, [r(CRIT, 3), r(CDMG, 3), r(ATK_R, 1), r(DEF_F, 2, 5)], {
        singleAttr: 1,
      });
    const bossCritHit3 = makeSoul(
      'boss-crit-hit3',
      300052,
      1,
      m1,
      [r(CRIT, 2), r(CDMG, 3), r(ATK_F, 2, 27), r(DEF_F, 2, 5)],
      { singleAttr: 4 },
    );

    const fullSnap = makeSnapshot([
      excellentA1('ex-1'),
      excellentA1('ex-2'),
      excellentA1('ex-3'),
      hit3Poshi,
      hit3SpeedProtected,
      zcHp4('zh-1'),
      zcHp4('zh-2'),
      zcHp4('zh-3'),
      zcHit4,
      bossAtk('ba-1'),
      bossAtk('ba-2'),
      bossAtk('ba-3'),
      bossCritHit3,
    ]);

    const { rows, summary } = analyzeWithRulePreset(fullSnap, medium);
    const byId = new Map(rows.map((x) => [x.uid, x]));
    const downgraded = byId.get('poshi-hit3')!;
    expect(downgraded.status).toBe('candidate');
    expect(downgraded.discardCategory).toBe('redundancy');
    expect(downgraded.excellentSameKindCount).toBe(3);
    expect(downgraded.failReason).toContain('同款已有 3 个强化命中 ≥ 4 次');
    expect(summary.redundancyDiscardCount).toBe(1);
    expect(byId.get('poshi-spd-p1')?.status).toBe('keep');
    expect(byId.get('zc-4hit-3')?.status).toBe('keep');
    expect(byId.get('boss-crit-hit3')?.status).toBe('keep');
  });
});
