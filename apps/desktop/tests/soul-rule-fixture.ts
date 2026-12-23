/** @file 御魂规则引擎纯逻辑单测共用样本构造辅助函数。 */
import type { AccountSnapshot, SoulRecord } from '../src/shared/types/account-types';

/** 常用属性键常量简写。 */
export const KEYS = {
  CRIT: 'critRateAdditionVal',
  CDMG: 'critPowerAdditionVal',
  ATK_R: 'attackAdditionRate',
  HP_R: 'maxHpAdditionRate',
  DEF_R: 'defenseAdditionRate',
  SPD: 'speedAdditionVal',
  HIT: 'debuffEnhance',
  RES: 'debuffResist',
  ATK_F: 'attackAdditionVal',
  DEF_F: 'defenseAdditionVal',
  HP_F: 'maxHpAdditionVal',
} as const;

/** 构造单项副属性强化事件简写。 */
export const roll = (k: string, n: number, v = 0.03): [string, number, number] => [k, v, n];

/** 构造 +15 六星测试御魂（严格携带原始 randomAttrRolls）。 */
export function makeTestSoul(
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

/** 构造最小测试角色快照。 */
export function makeTestSnapshot(souls: SoulRecord[]): AccountSnapshot {
  return { player: { name: '测试阴阳师', level: 60 }, souls } as unknown as AccountSnapshot;
}

/** 构造三档练度对比的 2 腿/3 腿/4 腿标准样本集。 */
export function makeTierDiffSnapshot(): AccountSnapshot {
  const m1 = { [KEYS.ATK_F]: 486 };
  const s = (uid: string, spec: [string, number, number][]) =>
    makeTestSoul(uid, 300030, 1, m1, spec);
  return makeTestSnapshot([
    s('l2-full', [
      roll(KEYS.CRIT, 2),
      roll(KEYS.CDMG, 3),
      roll(KEYS.ATK_F, 1, 27),
      roll(KEYS.DEF_F, 1, 5),
    ]),
    s('l3-full', [
      roll(KEYS.CRIT, 3),
      roll(KEYS.CDMG, 3),
      roll(KEYS.ATK_F, 1, 27),
      roll(KEYS.DEF_F, 1, 5),
    ]),
    s('l3-hit3', [
      roll(KEYS.CRIT, 2),
      roll(KEYS.CDMG, 3),
      roll(KEYS.ATK_F, 2, 27),
      roll(KEYS.DEF_F, 1, 5),
    ]),
    s('l4-hit4', [
      roll(KEYS.CRIT, 3),
      roll(KEYS.CDMG, 3),
      roll(KEYS.ATK_R, 1),
      roll(KEYS.DEF_F, 2, 5),
    ]),
  ]);
}

/** 构造 P0/P1/三档筛选与批次复核共用的综合快照。 */
export function makeFilterReviewSnapshot(): AccountSnapshot {
  const m1 = { [KEYS.ATK_F]: 486 };
  const ex: [string, number, number][] = [
    roll(KEYS.CRIT, 3),
    roll(KEYS.CDMG, 3),
    roll(KEYS.ATK_R, 1),
    roll(KEYS.DEF_F, 2, 5),
  ];
  const spd5: [string, number, number][] = [
    roll(KEYS.SPD, 5, 2.95),
    roll(KEYS.ATK_F, 2, 27),
    roll(KEYS.DEF_F, 1, 5),
    roll(KEYS.HP_F, 1, 114),
  ];
  return makeTestSnapshot([
    makeTestSoul('ex-1', 300030, 1, m1, ex),
    makeTestSoul('ex-2', 300030, 1, m1, ex),
    makeTestSoul('ex-3', 300030, 1, m1, ex),
    makeTestSoul('red-3', 300030, 1, m1, [
      roll(KEYS.CRIT, 2),
      roll(KEYS.CDMG, 3),
      roll(KEYS.ATK_F, 2, 27),
      roll(KEYS.DEF_F, 2, 5),
    ]),
    makeTestSoul('flat-0', 300030, 1, m1, [
      roll(KEYS.DEF_F, 5, 5),
      roll(KEYS.ATK_F, 2, 27),
      roll(KEYS.HP_F, 1, 114),
      roll(KEYS.CRIT, 1),
    ]),
    makeTestSoul('mod-2', 300030, 1, m1, [
      roll(KEYS.SPD, 3, 2.8),
      roll(KEYS.ATK_F, 3, 27),
      roll(KEYS.DEF_F, 2, 5),
      roll(KEYS.HP_F, 1, 114),
    ]),
    makeTestSoul('cdmg-4up', 300030, 1, m1, [
      roll(KEYS.CDMG, 5),
      roll(KEYS.ATK_F, 2, 27),
      roll(KEYS.DEF_F, 1, 5),
      roll(KEYS.HP_F, 1, 114),
    ]),
    makeTestSoul('spd-head', 300010, 2, { [KEYS.SPD]: 57 }, spd5),
    makeTestSoul('spd-tail', 300010, 4, { [KEYS.HIT]: 0.55 }, spd5),
    makeTestSoul('assist-1', 300100, 1, m1, [
      roll(KEYS.CRIT, 3),
      roll(KEYS.CDMG, 3),
      roll(KEYS.ATK_F, 2, 27),
      roll(KEYS.DEF_F, 1, 5),
    ]),
    makeTestSoul('in-plan', 300030, 1, m1, [], { inPlan: true }),
  ]);
}

/** 构造狂骨6攻、蚌精2速/4命、招财6暴、海月2防/1号、片叶4命/1号实机回归样本快照。 */
export function makeRealCaseSnapshot(): AccountSnapshot {
  const m1 = { [KEYS.ATK_F]: 486 };
  const s = makeTestSoul;
  return makeTestSnapshot([
    s('kg-6atk', 300048, 6, { [KEYS.ATK_R]: 0.55 }, [
      roll(KEYS.ATK_F, 3, 27),
      roll(KEYS.CRIT, 4),
      roll(KEYS.SPD, 1, 2.8),
      roll(KEYS.DEF_F, 1, 5),
    ]),
    s('bj-2spd', 300034, 2, { [KEYS.SPD]: 57 }, [
      roll(KEYS.HIT, 3, 0.036),
      roll(KEYS.HP_F, 4, 114),
      roll(KEYS.ATK_F, 1, 27),
      roll(KEYS.DEF_F, 1, 5),
    ]),
    s('zc-6crit', 300010, 6, { [KEYS.CRIT]: 0.55 }, [
      roll(KEYS.CDMG, 4, 0.036),
      roll(KEYS.ATK_F, 1, 27),
      roll(KEYS.DEF_F, 1, 5),
      roll(KEYS.HP_F, 1, 114),
    ]),
    s('hy-def-bad', 300083, 2, { [KEYS.DEF_R]: 0.55 }, [
      roll(KEYS.CDMG, 3, 0.036),
      roll(KEYS.ATK_F, 2, 27),
      roll(KEYS.HP_R, 3),
      roll(KEYS.DEF_F, 1, 5),
    ]),
    s('hy-def-keep', 300083, 2, { [KEYS.DEF_R]: 0.55 }, [
      roll(KEYS.CRIT, 3),
      roll(KEYS.CDMG, 2),
      roll(KEYS.DEF_R, 1),
      roll(KEYS.ATK_F, 3, 27),
    ]),
    s('hy-slot1', 300083, 1, m1, [
      roll(KEYS.CRIT, 2),
      roll(KEYS.DEF_R, 3),
      roll(KEYS.DEF_F, 3, 5),
      roll(KEYS.HP_F, 1, 114),
    ]),
    s('py-4hit', 300055, 4, { [KEYS.HIT]: 0.55 }, [
      roll(KEYS.CRIT, 3),
      roll(KEYS.CDMG, 2),
      roll(KEYS.ATK_F, 2, 27),
      roll(KEYS.DEF_F, 2, 5),
    ]),
    s('py-slot1', 300055, 1, m1, [
      roll(KEYS.CRIT, 2),
      roll(KEYS.HIT, 3, 0.036),
      roll(KEYS.DEF_F, 3, 5),
      roll(KEYS.HP_F, 1, 114),
    ]),
    s('bj-4hit-res', 300034, 4, { [KEYS.HIT]: 0.55 }, [
      roll(KEYS.RES, 2, 0.036),
      roll(KEYS.HP_F, 3, 114),
      roll(KEYS.ATK_F, 1, 27),
      roll(KEYS.DEF_F, 1, 5),
    ]),
  ]);
}
