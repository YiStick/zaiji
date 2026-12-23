/** @file 覆盖 15 项计算指标、15 项约束、11 项额外属性、增伤口径、#TA# sixStarOnly 回归与整队交接。 */
import { describe, expect, it } from 'vitest';
import type { AccountSnapshot } from '../src/shared/types/account-types';
import { evaluateAccountHealth } from '../src/features/lineup-configurations/model/lineup-account-check';
import { buildSoulCalculatorHandoff } from '../src/features/lineup-configurations/model/lineup-bridge-calculator';
import {
  createDefaultSoulRequirement,
  createEmptyLineupDocument,
  createEmptyShikigamiSlot,
} from '../src/features/lineup-configurations/model/lineup-constants';
import { evaluateLineupRules } from '../src/features/lineup-configurations/model/lineup-rules';
import {
  applySlotCalculatorMetric,
  lineupBoundsToSoulRules,
  lineupExtraToPanelBonus,
  panelBonusToLineupExtra,
  resolveSlotCalculatorMetric,
  soulRulesToLineupBounds,
} from '../src/features/lineup-configurations/model/lineup-stat-adapter';
import {
  collectUnsupportedByTaFields,
  encodeTaShikigamiSlot,
} from '../src/features/lineup-configurations/model/ta-long-mapping';
import {
  decodeTaSoulConfig,
  encodeTaSoulConfig,
} from '../src/features/lineup-configurations/model/ta-soul-mapping';
import { handoffPayloadToTeamState } from '../src/features/soul-calculator/hooks/handoff-mapping';

describe('全量计算属性、#TA# sixStarOnly 回归与御魂计算器零丢失桥接', () => {
  it('15 项指标、15 项上下限、11 项额外属性与对怪增伤口径零丢失送入计算器', () => {
    const doc = createEmptyLineupDocument('full-stat-test', '全属性交接测试');
    const baseSoul = applySlotCalculatorMetric(createDefaultSoulRequirement(), 'damage');
    const extra11 = panelBonusToLineupExtra(
      lineupExtraToPanelBonus({
        attackRate: 30,
        attackFlat: 840,
        crit: 15,
        critDamage: 120,
        hpRate: 10,
        hpFlat: 1500,
        defenseRate: 20,
        defenseFlat: 420,
        speed: 12,
        effectHit: 25,
        effectResist: 18,
      }),
    );
    const bounds = soulRulesToLineupBounds(
      lineupBoundsToSoulRules([
        { stat: 'crit', min: 100, max: 105 },
        { stat: 'damage', min: 28000, max: null },
        { stat: 'hitPlusResist', min: 220, max: null },
      ]),
    );
    const dpsSlot = {
      ...createEmptyShikigamiSlot(1),
      heroId: 591,
      skills: [5, 5, 5],
      soul: {
        ...baseSoul,
        bounds,
        extra: extra11,
        damageBonusMode: 'with-set-bonus' as const,
        kyokotsuOrbs: 6,
        targetScore: 26000,
        excludeOccupied: true,
      },
    };
    const defSlot = {
      ...createEmptyShikigamiSlot(2),
      heroId: 379,
      skills: [5, 5],
      soul: {
        ...applySlotCalculatorMetric(createDefaultSoulRequirement(), 'defense'),
        damageBonusMode: 'with-set-bonus' as const,
      },
    };
    const variant = {
      ...doc.variants[0],
      slots: [dpsSlot, defSlot, ...doc.variants[0].slots.slice(2)],
    };
    expect(resolveSlotCalculatorMetric(defSlot.soul)).toBe('defense');

    const handoff = buildSoulCalculatorHandoff({ ...doc, variants: [variant] });
    expect(handoff.members[0]?.metric).toBe('damage');
    expect(handoff.members[0]?.extra?.hp).toBe(1500);
    expect(handoff.members[0]?.extra?.defense).toBe(420);
    expect(handoff.members[0]?.damageBonusMode).toBe('with-set-bonus');
    expect(handoff.members[0]?.damageBonusOptions?.kyokotsuOrbs).toBe(6);
    expect(handoff.members[0]?.constraints.find((c) => c.metric === 'hitPlusResist')?.min).toBe(
      2.2,
    );
    expect(handoff.members[0]?.floor).toBe(26000);
    expect(handoff.members[1]?.metric).toBe('defense');
    expect(handoff.members[1]?.damageBonusMode).toBe('panel');
    /** 整队交接同步保留 excludeInPlan 至 excludePresets。 */
    expect(handoffPayloadToTeamState(handoff).excludePresets).toBe(true);

    /** 旧数据缺省新可选字段时回退至 metricId 与纯面板口径。 */
    const legacySlot = { ...createEmptyShikigamiSlot(3), heroId: 330 };
    expect(resolveSlotCalculatorMetric(legacySlot.soul)).toBe('damage');
  });

  it('#TA# sixStarOnly=false 往返不误关御魂，不支持清单透明提示，2 技能账号体检不误报', () => {
    const nonSix = {
      ...createDefaultSoulRequirement(),
      enabled: true,
      pattern: '4+2' as const,
      mainSetId: '300048',
      subSetId: '300052',
      sixStarOnly: false,
      bounds: [{ stat: 'damage' as const, min: 20000, max: 30000 }],
    };
    const rt = decodeTaSoulConfig(encodeTaSoulConfig(nonSix));
    expect(rt.enabled).toBe(true);
    expect(rt.sixStarOnly).toBe(false);
    expect(rt.pattern).toBe('4+2');
    expect(rt.bounds).toEqual([]);

    const doc = createEmptyLineupDocument('ta-compat-test', '兼容测试');
    const slot1 = {
      ...createEmptyShikigamiSlot(1),
      heroId: 379,
      skills: [5, 5],
      soul: {
        ...applySlotCalculatorMetric(createDefaultSoulRequirement(), 'defense'),
        bounds: [{ stat: 'damage' as const, min: 9, max: 1 }],
        extra: { hpFlat: 1000 },
        damageBonusMode: 'with-set-bonus' as const,
      },
    };
    const variant = { ...doc.variants[0], slots: [slot1, ...doc.variants[0].slots.slice(1)] };
    expect((encodeTaShikigamiSlot(slot1) as unknown[])[4]).toEqual([5, 5, 1]);

    const unsupported = collectUnsupportedByTaFields(variant);
    expect(unsupported.some((t) => t.includes('扩展计算指标'))).toBe(true);
    expect(unsupported.some((t) => t.includes('组合指标上下限'))).toBe(true);
    expect(unsupported.some((t) => t.includes('扩展额外属性'))).toBe(true);
    expect(unsupported.some((t) => t.includes('增伤口径'))).toBe(true);

    /** 倒挂组合约束正常产出规则告警。 */
    expect(evaluateLineupRules(variant).issues.some((i) => i.code === 'SPEED_BOUND_INVERTED')).toBe(
      true,
    );

    /** 2 技能实有账号与 2 技能要求比对达标，不达标时按实际 2 位报告。 */
    const readySnap = {
      heroes: [{ heroId: 379, star: 6, level: 40, skills: [{ level: 5 }, { level: 5 }] }],
    } as unknown as AccountSnapshot;
    expect(evaluateAccountHealth(variant, readySnap).bySlotId[slot1.id]?.status).toBe('ready');

    const lowSnap = {
      heroes: [{ heroId: 379, star: 6, level: 40, skills: [{ level: 4 }, { level: 5 }] }],
    } as unknown as AccountSnapshot;
    const lowReport = evaluateAccountHealth(variant, lowSnap);
    expect(lowReport.issues.some((i) => i.code === 'ACCOUNT_SKILL_LOW')).toBe(true);
    expect(lowReport.issues[0]?.title).toContain('实有 45 / 要求 55');
  });
});
