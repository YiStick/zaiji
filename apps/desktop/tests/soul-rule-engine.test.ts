/** @file 验证 v2 满级规则引擎的三档弃置分级、新仲裁优先级、暴击套 4 命 A2 与 6 攻/2 速/6 暴实机回归。 */
import { describe, expect, it } from 'vitest';
import { createBuiltinRulePresets } from '../src/features/soul-discard/model/rule-preset-builtins';
import {
  analyzeWithRulePreset,
  reviewRuleBatch,
} from '../src/features/soul-discard/model/rule-preset-engine';
import {
  defaultRuleDiscardFilters,
  filterRuleRows,
  ruleFilterError,
  type RuleDiscardFilters,
} from '../src/features/soul-discard/model/rule-preset-filter';
import { extractSoulRollProfile } from '../src/features/soul-discard/model/soul-substat-metrics';
import {
  KEYS,
  makeFilterReviewSnapshot,
  makeRealCaseSnapshot,
  makeTierDiffSnapshot,
} from './soul-rule-fixture';

const { CRIT, CDMG, HIT, RES } = KEYS;

describe('v2 满级规则引擎：三档练度、三档弃置分级、实机回归与筛选', () => {
  const builtins = createBuiltinRulePresets();
  const high = builtins.find((p) => p.id === 'high-strict')!;
  const medium = builtins.find((p) => p.id === 'medium-balanced')!;
  const low = builtins.find((p) => p.id === 'low-novice')!;

  it('精准区分高/中/低三档练度与满中瘸腿降为 moderate 的分级差异', () => {
    const snapshot = makeTierDiffSnapshot();
    const p2 = extractSoulRollProfile(snapshot.souls![0]!)!;
    expect([p2.initialLegs, p2.maxPossibleUpgrades]).toEqual([2, 3]);
    const pick = (p: typeof high, id: string) =>
      analyzeWithRulePreset(snapshot, p).rows.find((x) => x.uid === id);
    expect(pick(high, 'l2-full')?.discardCategory).toBe('moderate');
    expect(pick(high, 'l3-full')?.discardCategory).toBe('moderate');
    expect(pick(high, 'l4-hit4')?.status).toBe('keep');
    expect(pick(medium, 'l2-full')?.discardCategory).toBe('moderate');
    expect(pick(medium, 'l3-full')?.status).toBe('keep');
    expect(pick(medium, 'l3-hit3')?.discardCategory).toBe('moderate');
    expect(pick(low, 'l2-full')?.status).toBe('keep');
    expect(pick(low, 'l3-hit3')?.status).toBe('keep');
  });

  it('实机回归：狂骨 6 攻、蚌精 2 速、招财 6 暴、海月 2 防与片叶之苇 4 命 A2 / 1 号 A1 边界', () => {
    const byId = new Map(
      analyzeWithRulePreset(makeRealCaseSnapshot(), medium).rows.map((x) => [x.uid, x]),
    );

    const kg = byId.get('kg-6atk')!;
    expect([kg.bestArchetype, kg.effectiveUpgrades, kg.status]).toEqual(['A1', 3, 'keep']);
    expect(kg.substats.find((x) => x.attrKey === CRIT)?.isEffective).toBe(true);

    const bj = byId.get('bj-2spd')!;
    expect([bj.bestArchetype, bj.effectiveUpgrades, bj.discardCategory]).toEqual([
      'A9',
      2,
      'moderate',
    ]);
    expect(bj.substats.find((x) => x.attrKey === HIT)?.isEffective).toBe(true);

    const zc = byId.get('zc-6crit')!;
    expect(['A1', 'A4', 'A5']).toContain(zc.bestArchetype);
    expect([zc.effectiveUpgrades, zc.discardCategory]).toEqual([3, 'moderate']);
    expect(zc.failReason).toContain('2腿');
    expect(zc.failReason).toContain('3/3');

    const hyBad = byId.get('hy-def-bad')!;
    expect([hyBad.bestArchetype, hyBad.effectiveUpgrades, hyBad.discardCategory]).toEqual([
      'A5',
      2,
      'moderate',
    ]);
    expect(hyBad.bestHeroes).toContain('泷');
    expect(byId.get('hy-def-keep')?.status).toBe('keep');
    expect([byId.get('hy-slot1')?.bestArchetype, byId.get('hy-slot1')?.discardCategory]).toEqual([
      'A1',
      'strong',
    ]);

    const pyHit = byId.get('py-4hit')!;
    expect([pyHit.bestArchetype, pyHit.effectiveUpgrades, pyHit.status]).toEqual(['A2', 3, 'keep']);
    expect(pyHit.bestHeroes).toContain('雪童子');
    expect(pyHit.substats.find((x) => x.attrKey === CRIT)?.isEffective).toBe(true);
    expect(pyHit.substats.find((x) => x.attrKey === CDMG)?.isEffective).toBe(true);

    const py1 = byId.get('py-slot1')!;
    expect([py1.bestArchetype, py1.effectiveUpgrades, py1.discardCategory]).toEqual([
      'A1',
      1,
      'strong',
    ]);
    expect(py1.substats.find((x) => x.attrKey === HIT)?.isEffective).toBe(false);

    const bjRes = byId.get('bj-4hit-res')!;
    expect([bjRes.bestArchetype, bjRes.effectiveUpgrades, bjRes.discardCategory]).toEqual([
      'A9',
      0,
      'strong',
    ]);
    expect(bjRes.substats.find((x) => x.attrKey === RES)?.isEffective).toBe(false);
  });

  it('P0 助势、P1 极值保护、三档独立筛选排序（strong → moderate → redundancy）与批次复核', () => {
    const snapshot = makeFilterReviewSnapshot();
    const { rows, summary } = analyzeWithRulePreset(snapshot, medium);
    const byId = new Map(rows.map((x) => [x.uid, x]));
    expect([
      summary.strongDiscardCount,
      summary.moderateDiscardCount,
      summary.redundancyDiscardCount,
      summary.skippedInPlan,
    ]).toEqual([1, 1, 1, 1]);
    expect(byId.get('cdmg-4up')?.protectionReason).toContain('单属性极限');
    expect(byId.get('spd-head')?.protectionReason).toContain('速度头');
    expect(byId.get('spd-tail')?.protectionReason).toContain('命/抗尾');
    expect(byId.get('assist-1')?.status).toBe('protected');

    const withAssist = {
      ...medium,
      upgradePolicy: { ...medium.upgradePolicy, includeAssist: true },
    };
    expect(
      analyzeWithRulePreset(snapshot, withAssist).rows.find((x) => x.uid === 'assist-1')?.status,
    ).toBe('keep');
    expect([
      reviewRuleBatch(snapshot, rows, ['flat-0', 'mod-2', 'red-3'], medium).ready,
      reviewRuleBatch(snapshot, rows, ['cdmg-4up'], medium).ready,
      reviewRuleBatch(snapshot, rows, [], medium).ready,
    ]).toEqual([true, false, false]);
    const badUp = '8' as unknown as RuleDiscardFilters['effectiveUpgrades'];
    expect(ruleFilterError({ ...defaultRuleDiscardFilters, position: '9' })).toBeTruthy();
    expect(
      ruleFilterError({ ...defaultRuleDiscardFilters, effectiveUpgrades: badUp }),
    ).toBeTruthy();

    const uids = (patch: Partial<RuleDiscardFilters>) =>
      filterRuleRows(rows, { ...defaultRuleDiscardFilters, ...patch }).map((x) => x.uid);
    expect([
      uids({ sort: 'severity' }),
      uids({ severity: 'strong' }),
      uids({ severity: 'moderate' }),
      uids({ severity: 'redundancy' }),
    ]).toEqual([['flat-0', 'mod-2', 'red-3'], ['flat-0'], ['mod-2'], ['red-3']]);
    expect([
      uids({ sort: 'speed-desc' })[0],
      uids({ sort: 'upgrades-asc' }),
      uids({ sort: 'upgrades-desc' }),
    ]).toEqual(['mod-2', ['flat-0', 'mod-2', 'red-3'], ['red-3', 'mod-2', 'flat-0']]);
    expect(
      uids({
        effectiveUpgrades: '0',
        position: '1',
        initialLegs: '4',
        archetype: 'A1',
        query: '茨林',
      }),
    ).toEqual(['flat-0']);
  });
});
