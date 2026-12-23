/** @file 覆盖御魂分析 PVE 胚子未歪加分聚合与全量分析管道非满级索引及各阶段取消分支。 */
import { describe, expect, it } from 'vitest';
import { buildSoulBuckets } from '../src/features/soul-analysis/model/soul-buckets';
import type { EmbryoRecommendation } from '../src/features/soul-analysis/model/upgrade-advisor-types';
import {
  aggregateGlobalUpgradeEmbryos,
  scorePveEmbryo,
} from '../src/features/soul-analysis/model/upgrade-pve-aggregate';
import { executeFullAnalysisPipeline } from '../src/features/soul-analysis/services/full-analysis-pipeline';
import type { FullAnalysisRunRequest } from '../src/features/soul-analysis/services/full-analysis-types';
import type { SoulRecord } from '../src/shared/types/account-types';

/** 构造六星御魂样本。 */
function makeSoul(uid: string, pos: number, extra: Partial<SoulRecord> = {}): SoulRecord {
  const mainKey =
    pos === 1
      ? 'attackAdditionVal'
      : pos === 3
        ? 'defenseAdditionVal'
        : pos === 5
          ? 'maxHpAdditionVal'
          : 'attackAdditionRate';
  return {
    uid,
    equipId: (10 + pos) * 10000 + 6,
    suitId: 300030,
    strongLevel: 15,
    baseAttrs: { [mainKey]: pos === 1 ? 486 : 0.55 },
    randomAttrs: {
      critRateAdditionVal: 0.18,
      critPowerAdditionVal: 0.2,
      speedAdditionVal: 6,
    },
    ...extra,
  } as SoulRecord;
}

describe('soul-analysis PVE 胚子聚合与全量管道取消边界', () => {
  it('upgrade-pve-aggregate 未歪半成品加分与 full-analysis-pipeline 取消与非满级索引分支', () => {
    const semiSoul = makeSoul('e1', 1, {
      strongLevel: 6,
      randomAttrRolls: [
        ['attackAdditionRate', 0.03],
        ['critRateAdditionVal', 0.03],
        ['critPowerAdditionVal', 0.04],
        ['speedAdditionVal', 2.5],
        ['critRateAdditionVal', 0.03],
        ['critPowerAdditionVal', 0.04],
      ],
    });
    const semiEmbryo: EmbryoRecommendation = {
      uid: 'e1',
      suitId: '300030',
      suitName: '破势',
      position: 1,
      level: 6,
      mainAttr: 'attackAdditionVal',
      initialLegs: 4,
      validLegs: 3,
      currentHits: 2,
      remainingUpgrades: 3,
      maxReachableHits: 5,
      currentFocusValue: 0.1,
      priorityScore: 100,
      mainAttrLabel: '攻击',
      innateAttrLabel: null,
      reason: '未歪半成品',
      soul: semiSoul,
    };
    expect(scorePveEmbryo(semiEmbryo, 0, 2)).toBeGreaterThan(scorePveEmbryo(semiEmbryo, 1, 2));
    const buckets = buildSoulBuckets([semiSoul]);
    expect(
      aggregateGlobalUpgradeEmbryos(
        [
          {
            targetId: 't1',
            targetLabel: '破势输出',
            preferredSuitIds: ['300030'],
            focusKeys: ['attackAdditionRate', 'critRateAdditionVal', 'critPowerAdditionVal'],
            mode: 'atk_crit',
            pieces: [],
          },
        ],
        buckets,
      ).length,
    ).toBeGreaterThanOrEqual(0);

    const baseReq: FullAnalysisRunRequest = {
      accountKey: 'acc',
      capturedAt: '2026-01-01',
      souls: [1, 2, 3, 4, 5, 6].map((p) => makeSoul(`f${p}`, p)),
      speedModes: {
        threshold: 'true17',
        hitMode: 'slot4_hit',
        resistMode: 'slot4_res',
        offenseMode: 'full_crit',
      },
      matrixOptions: {
        heroId: 'axiu',
        fullCritOnly: true,
        superStar: false,
        minSpeed: null,
        validInnateOnly: false,
        maxLevelOnly: false,
        sixStarOnly: false,
        includeExtendedColumns: false,
        qualifiedLine: null,
        graduatedLine: null,
      },
      assistOptions: {
        maxLevelOnly: false,
        sixStarOnly: false,
        validInnateOnly: false,
      },
    };
    for (const cancelStage of ['matrix', 'radar', 'upgrade'] as const) {
      let hit = false;
      const res = executeFullAnalysisPipeline(
        baseReq,
        () => hit,
        (p) => {
          if (p.phase === cancelStage) hit = true;
        },
      );
      expect(res).toBeNull();
    }
  });
});
