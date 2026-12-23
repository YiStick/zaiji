/** @file 「去提升」单套短板诊断、属性约束推导与一键提升筛选聚合单元测试。 */
import { describe, expect, it } from 'vitest';
import { buildSoulBuckets } from '../src/features/soul-analysis/model/soul-buckets';
import { diagnoseLoadoutUpgrade } from '../src/features/soul-analysis/model/upgrade-advisor';
import { deriveEmbryoAttrConstraints } from '../src/features/soul-analysis/model/upgrade-attr-rules';
import { aggregateGlobalUpgradeEmbryos } from '../src/features/soul-analysis/model/upgrade-pve-aggregate';
import { makeKgtSlot6RegressionFixture } from './soul-analysis-embryo-fixtures';
import { makeUpgradeTestFixture } from './soul-analysis-speed-fixtures';

describe('去提升单套诊断与一键提升筛选聚合', () => {
  it('定位短板槽位、筛选 0~14 级高潜胚子并按杠杆倍数聚合排序', () => {
    const { pieces, embryo } = makeUpgradeTestFixture();
    const buckets = buildSoulBuckets([...pieces, embryo]);
    const focusKeys = ['critRateAdditionVal', 'critPowerAdditionVal', 'attackAdditionRate'];
    const baseReq = { pieces, focusKeys, preferredSuitIds: ['300048'] };
    const advice = diagnoseLoadoutUpgrade(
      { ...baseReq, targetId: 'kg-huang', targetLabel: '狂骨·荒骷髅' },
      buckets,
    );
    expect(advice.weakestSlots).toContain(3);
    expect(advice.embryos.map((e) => e.uid)).toContain('kg-e3');
    expect(advice.embryos[0]).toMatchObject({
      mainAttrLabel: '防御 +104',
      innateAttrLabel: null,
      validLegs: 3,
      currentHits: 0,
      maxReachableHits: 5,
    });
    expect(advice.embryos[0].reason).toBe('4腿 +0 · 初始 3 有效腿 · 强化 0/5 手（最多可中 5 手）');
    expect(advice.slotAttributions.find((s) => s.position === 3)).toMatchObject({
      currentValidLegs: 3,
      currentUpgradeHits: 0,
    });
    expect(advice.dropHints[0].summary).toContain('魂土悲鸣');
    const global = aggregateGlobalUpgradeEmbryos(
      [
        { ...baseReq, targetId: 'kg-huang', targetLabel: '狂骨·荒骷髅' },
        { ...baseReq, targetId: 'kg-tu', targetLabel: '狂骨·土蜘蛛' },
      ],
      buckets,
    );
    expect(global[0]).toMatchObject({ leverageCount: 2, embryo: { uid: 'kg-e3' } });
  });

  it('攻暴输出去提升严校 6 号主属性与首领固有，绝不推荐生命/防御/歪固有土蜘蛛', () => {
    const { pieces, badEmbryos, goodEmbryos } = makeKgtSlot6RegressionFixture();
    const focusKeys = ['critRateAdditionVal', 'critPowerAdditionVal', 'attackAdditionRate'];
    const req = { targetId: 'kg-tz', targetLabel: '狂骨·土蜘蛛', pieces, focusKeys };
    const emptyAdvice = diagnoseLoadoutUpgrade(req, buildSoulBuckets([...pieces, ...badEmbryos]));
    expect(emptyAdvice.embryos).toEqual([]);
    expect(emptyAdvice.summary).toContain(
      '仓库暂无主属性对口的 0~14 级高潜胚子（建议刷本或金蛇皮）',
    );
    const allBuckets = buildSoulBuckets([...pieces, ...badEmbryos, ...goodEmbryos]);
    const advice = diagnoseLoadoutUpgrade(req, allBuckets);
    expect(advice.embryos.map((e) => e.uid).sort()).toEqual(['tz-ok-cdmg', 'tz-ok-crit']);
    expect(advice.embryos.find((e) => e.uid === 'tz-ok-cdmg')).toMatchObject({
      mainAttrLabel: '暴击伤害 +14%',
      innateAttrLabel: '攻击加成 +8%',
    });
    expect(advice.embryos.find((e) => e.uid === 'tz-ok-crit')).toMatchObject({
      mainAttrLabel: '暴击 +10%',
      innateAttrLabel: '暴击 +8%',
    });
    const custom = diagnoseLoadoutUpgrade(
      {
        ...req,
        allowedMainAttrsBySlot: { 6: ['maxHpAdditionRate'] },
        allowedInnateAttrs: ['attackAdditionRate'],
      },
      buildSoulBuckets([...pieces, ...badEmbryos]),
    );
    expect(custom.embryos.map((e) => e.uid)).toEqual(['tz-hp']);
  });

  it('自动推导纯攻、防暴、生暴盾、纯爆伤、极速与速命/速抗的默认 2/4/6 与固有约束', () => {
    const atk = deriveEmbryoAttrConstraints(['attackAdditionRate']);
    const def = deriveEmbryoAttrConstraints(['defenseAdditionRate', 'critRateAdditionVal']);
    const hp = deriveEmbryoAttrConstraints(['maxHpAdditionRate', 'critPowerAdditionVal']);
    const cd = deriveEmbryoAttrConstraints(['critPowerAdditionVal']);
    const hit = deriveEmbryoAttrConstraints(['speedAdditionVal', 'debuffEnhance']);
    const res = deriveEmbryoAttrConstraints(['speedAdditionVal', 'debuffResist']);
    expect(atk.allowedMainAttrsBySlot[6]).toEqual(['attackAdditionRate']);
    expect(def.allowedInnateAttrs).toEqual(['defenseAdditionRate', 'critRateAdditionVal']);
    expect(hp.allowedMainAttrsBySlot[6]).toEqual(['critRateAdditionVal', 'critPowerAdditionVal']);
    expect(cd.allowedMainAttrsBySlot).toEqual({ 6: ['critPowerAdditionVal'] });
    expect(hit.allowedMainAttrsBySlot).toEqual({ 2: ['speedAdditionVal'], 4: ['debuffEnhance'] });
    expect(res.allowedMainAttrsBySlot).toEqual({ 2: ['speedAdditionVal'], 4: ['debuffResist'] });
  });
});
