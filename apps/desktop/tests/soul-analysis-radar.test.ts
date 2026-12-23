/** @file 验证御魂雷达配置、分段归一化、胚子可达手数、主属性/固有过滤、异常态隔离与三套对比。 */
import { describe, expect, it } from 'vitest';
import type {
  AccountRadarReport,
  RadarAxisId,
} from '../src/features/soul-analysis/model/radar-types';
import {
  ALL_SINGLE_SUIT_AXES,
  RADAR_CORE_SUIT_IDS,
  SINGLE_SUIT_ANCHORS,
  resolveSingleStatKind,
  resolveSuitEcosystem,
} from '../src/features/soul-analysis/model/radar-config';
import {
  normalizeByAnchors,
  prepareRadarInventory,
} from '../src/features/soul-analysis/model/radar-metrics';
import {
  evaluateEmbryoReachability,
  findAxisEmbryos,
} from '../src/features/soul-analysis/model/radar-embryo';
import {
  analyzeAccountRadar,
  buildRadarCompareOverlay,
} from '../src/features/soul-analysis/model/radar-solver';
import {
  fullOutputSet,
  makeRadarAxisEmbryoSamples,
  makeRadarSoul as soul,
  outAttrs,
} from './soul-analysis-embryo-fixtures';

/** 查询报告中指定套装指定轴结果。 */
function axisOf(rep: AccountRadarReport, suitId: string, axisId: RadarAxisId) {
  return rep.coreSuits.find((s) => s.suitId === suitId)?.axes.find((a) => a.axisId === axisId);
}

describe('御魂雷达配置与透明归一化', () => {
  it('按起步25/达标60/毕业85/顶配100精确映射并支持超标杆100+', () => {
    const a = SINGLE_SUIT_ANCHORS.speed;
    expect([0, a.starter, a.pass, a.graduate].map((v) => normalizeByAnchors(v, a).score)).toEqual([
      0, 25, 60, 85,
    ]);
    expect(normalizeByAnchors(a.top, a)).toEqual({ score: 100, tier: 'top', exceededTop: false });
    const over = normalizeByAnchors(a.top + 3, a);
    expect([over.exceededTop, over.tier, over.score > 100]).toEqual([true, 'exceed_top', true]);
  });

  it('生态与单维方向正确分类，核心列表含 18 套主流套装', () => {
    expect([RADAR_CORE_SUIT_IDS.length, ALL_SINGLE_SUIT_AXES.length]).toEqual([18, 11]);
    expect(['片叶之苇', '招财猫', '元兴寺', '返魂香'].map(resolveSuitEcosystem)).toEqual([
      'output',
      'speed_support',
      'control',
      'counter_defense',
    ]);
    expect(['元兴寺', '返魂香', '招财猫', '地藏像'].map(resolveSingleStatKind)).toEqual([
      'effectHit',
      'effectResist',
      'defense',
      'hp',
    ]);
  });
});

describe('0~14 级胚子可达手数、2/4/6 主属性与首领固有严格校验', () => {
  it('满四条无核心词条不可新增核心，14 级仍保留 1 次强化机会', () => {
    const jR = {
      defenseAdditionVal: 5,
      maxHpAdditionVal: 114,
      debuffEnhance: 0.04,
      debuffResist: 0.04,
    };
    const jC = { defenseAdditionVal: 1, maxHpAdditionVal: 1, debuffEnhance: 1, debuffResist: 1 };
    const inv = prepareRadarInventory([
      soul(['e0', 300030, 1, 0], { attackAdditionVal: 81 }, jR, jC),
      soul(
        ['e14', 300030, 1, 14],
        { attackAdditionVal: 450 },
        outAttrs(13.5),
        outAttrs(5, 1, 1, 1),
      ),
    ]);
    expect(evaluateEmbryoReachability(inv.embryos[0], ['speedAdditionVal'])?.maxReachableHits).toBe(
      0,
    );
    expect(evaluateEmbryoReachability(inv.embryos[1], ['speedAdditionVal'])).toEqual({
      validLegs: 1,
      currentHits: 4,
      remainingRolls: 1,
      maxReachableHits: 5,
      maxTotalEvents: 6,
    });
  });

  it('攻暴/防暴/纯爆伤雷达胚子绝不推荐 6 号生命加成或歪固有首领，并附中文主/固有文案', () => {
    const { tzHp, tzDef, tzOk, psCrit, psHp } = makeRadarAxisEmbryoSamples();
    const atkRes = findAxisEmbryos([tzHp, tzDef, tzOk, psCrit, psHp], 'atk_cdmg', 'hp');
    expect(atkRes.map((e) => e.uid).sort()).toEqual(['ps-crit', 'tz-ok']);
    expect(atkRes.find((e) => e.uid === 'tz-ok')).toMatchObject({
      mainAttrLabel: '暴击伤害 +14%',
      innateAttrLabel: '攻击加成 +8%',
      validLegs: 3,
      currentHits: 0,
      maxReachableHits: 5,
      keyAttrSummary: '初始 3 有效腿 · 强化 0/5 手（最多可中 5 手）',
    });
    expect(atkRes.find((e) => e.uid === 'ps-crit')).toMatchObject({
      mainAttrLabel: '暴击 +10%',
      innateAttrLabel: null,
    });
    expect(findAxisEmbryos([tzOk, tzDef], 'def_cdmg', 'defense').map((e) => e.uid)).toEqual([
      'tz-def',
    ]);
    expect(findAxisEmbryos([tzOk, psCrit, psHp], 'pure_cdmg', 'hp').map((e) => e.uid)).toEqual([
      'tz-ok',
    ]);
  });
});

describe('账号全局八维、单套装动态求解、异常隔离与三套对比', () => {
  it('排除助势、隔离未成套与缺rattr，输出潜力外圈并过滤 6 号位生命加成胚子', () => {
    const poshi = fullOutputSet('ps', 300030, 15.2);
    const zcBase = (s: number): Record<string, number> => {
      if (s === 2) return { speedAdditionVal: 57 };
      if (s === 4) return { debuffEnhance: 0.55 };
      return { maxHpAdditionVal: 2052 };
    };
    const zcR = { speedAdditionVal: 16.2, defenseAdditionRate: 0.06 };
    const zc = [1, 2, 3, 4, 5, 6].map((s) => soul([`zc-${s}`, 300010, s, 15], zcBase(s), zcR));
    const assist = soul(
      ['as', 300105, 1, 15],
      { attackAdditionVal: 486 },
      { speedAdditionVal: 18 },
    );
    const missBoss = soul(
      ['bm', 300052, 5, 15],
      { maxHpAdditionVal: 2052 },
      { critRateAdditionVal: 0.1 },
    );
    const embOk = soul(
      ['emb', 300030, 3, 3],
      { defenseAdditionVal: 30 },
      outAttrs(5.8),
      outAttrs(2, 1, 1, 1),
    );
    const embBad6 = soul(
      ['emb-hp6', 300030, 6, 0],
      { maxHpAdditionRate: 0.1 },
      outAttrs(2.8),
      outAttrs(1, 1, 1, 1),
    );
    const rep = analyzeAccountRadar([...poshi, ...zc, assist, missBoss, embOk, embBad6]);
    expect([rep.excludedAssistCount, rep.missingSingleAttrCount, rep.globalAxes.length]).toEqual([
      1, 1, 8,
    ]);
    expect(rep.strengths.length).toBeGreaterThan(0);
    const atkAx = axisOf(rep, '300030', 'atk_cdmg');
    expect([atkAx?.status, (atkAx?.rawValue ?? 0) > 24000, atkAx?.pieces.length]).toEqual([
      'ok',
      true,
      6,
    ]);
    expect(atkAx?.embryos.map((e) => e.uid)).toEqual(['emb']);
    expect((atkAx?.potentialScore ?? 0) >= (atkAx?.score ?? 0)).toBe(true);
    expect(axisOf(rep, '300010', 'thickness')?.status).toBe('insufficient');
    expect(rep.weaknesses.every((w) => !(w.suitId === '300010' && w.axisId === 'thickness'))).toBe(
      true,
    );
    const unformed = rep.coreSuits.find((s) => s.suitId === '300048');
    expect([unformed?.formed, axisOf(rep, '300048', 'atk_cdmg')?.status]).toEqual([
      false,
      'unformed',
    ]);
    expect(
      buildRadarCompareOverlay(rep, ['300030', '300010', '300048', '300022']).suitIds,
    ).toHaveLength(3);
    expect(buildRadarCompareOverlay(rep, ['300030', '300010'], true).axisIds).toHaveLength(11);
  });

  it('支持复用外部 PVE 面板缓存跳过重复求解', () => {
    const poshi = fullOutputSet('ps2', 300030, 12);
    const rep = analyzeAccountRadar(poshi, {
      pveCache: { bySuitId: { '300030': { atkCdmg: 30888.5, pieces: poshi } } },
    });
    const atkAx = axisOf(rep, '300030', 'atk_cdmg');
    expect([atkAx?.rawValue, atkAx?.tier]).toEqual([30888.5, 'graduate']);
  });
});
