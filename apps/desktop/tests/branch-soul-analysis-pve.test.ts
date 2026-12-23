/** @file 补齐 PVE 升级请求分类、分享战报兜底、固定式神面板解码与线性精确求解分支覆盖。 */
import { describe, expect, it } from 'vitest';
import type { SoulRecord } from '../src/shared/types/account-types';
import { buildPveSoulIndex } from '../src/features/soul-analysis/model/pve-bucket';
import {
  decodeSoulPanelBonus,
  evaluatePvePieces,
  extractPveMetricValue,
  judgePveTier,
  resolveFixedHeroPanel,
} from '../src/features/soul-analysis/model/pve-hero-stats';
import { solveLinearPve } from '../src/features/soul-analysis/model/pve-linear-solver';
import { createTaskProjection } from '../src/features/soul-analysis/model/pve-prune';
import type { PveBatchResult } from '../src/features/soul-analysis/model/pve-types';
import type { AccountRadarReport } from '../src/features/soul-analysis/model/radar-types';
import { buildShareSummaryText } from '../src/features/soul-analysis/model/share-summary-text';
import type { SpeedAnalysisReport } from '../src/features/soul-analysis/model/speed-types';
import {
  buildPveUpgradeRequests,
  resolveAssistMainOverrides,
  resolvePveFocusKeys,
  resolvePveUpgradeMode,
} from '../src/features/soul-analysis/model/upgrade-categorized';
import { blankPanel } from '../src/features/soul-calculator/model/config';

/** 构造六星满级 PVE 御魂。@param pos 号位。@param suitId 套装编号。@param uid 标识。@returns 御魂样本。 */
function pveSoul(pos: number, suitId: number, uid: string): SoulRecord {
  return {
    uid,
    suitId,
    name: '测试套',
    equipId: 100006 + pos * 10000,
    strongLevel: 15,
    baseAttrs: { attackAdditionRate: 0.55 },
    randomAttrs: { attackAdditionRate: 0.12, maxHpAdditionRate: 0.12, speedAdditionVal: 5 },
  };
}

describe('soul-analysis PVE 分类、分享战报、解码与线性求解分支覆盖', () => {
  it('upgrade-categorized 与 share-summary-text 覆盖抵抗/生命/空结果与战报缺省兜底分支', () => {
    expect(resolvePveFocusKeys('effectResist', false, false)).toContain('debuffResist');
    expect(resolvePveUpgradeMode('hp', true, false)).toBe('hp_crit');
    expect(resolvePveUpgradeMode('hp', false, false)).toBe('hp');
    expect(resolvePveUpgradeMode('attack', true, true)).toBe('spd_atk_crit');
    expect(resolveAssistMainOverrides(null, true)).toBeUndefined();
    expect(buildPveUpgradeRequests(null)).toEqual([]);

    const qRes = {
      tier: 'qualified',
      qualifiedLine: 18000,
      graduatedLine: 25000,
      value: 20000,
      pieces: [],
    };
    const mockPve = {
      matrix: {
        heroId: '361',
        heroName: '阿修罗',
        metric: 'attackCritDamage',
        canCrit: true,
        columns: [{ id: 'c0', name: '散', suitId: null }],
        rows: [
          {
            suitId: '300048',
            suitName: '狂骨',
            cells: [{ columnId: 'c0', columnName: '散', suitName: '狂骨', result: qRes }],
          },
        ],
      },
      speedDps: {
        heroName: '雪御前',
        items: [
          {
            preset: { id: 'sd', label: '狂散', fourSuitId: '300048', twoSuitId: null },
            result: qRes,
          },
        ],
      },
      assists: [
        {
          heroId: '999',
          heroName: '辅助',
          plans: [
            {
              planId: 'unknown',
              label: '自定义',
              recipe: { kind: 'fourPlusTwo', fourSuitId: '300010', twoSuitId: null },
              result: { ...qRes, metric: 'hp', totalPanel: { ...blankPanel, crit: 1 } },
            },
          ],
        },
      ],
    } as unknown as PveBatchResult;
    expect(buildPveUpgradeRequests(mockPve)).toHaveLength(3);

    const emptySpeed = {
      allItems: [],
      diagnostics: { sixStarMaxCount: 0, embryoCount: 0 },
      overview: {
        fullSpeedCount: 0,
        true17Count: 0,
        fake17Count: 0,
        true16Count: 0,
        headTailByThreshold: { true17: { heads: [], hitTails: [], resistTails: [] } },
      },
    } as unknown as SpeedAnalysisReport;
    const emptyRadar = {
      profileTags: [],
      strengths: [],
      weaknesses: [],
    } as unknown as AccountRadarReport;
    const txt = buildShareSummaryText({
      accountName: ' ',
      capturedAt: null,
      speedReport: emptySpeed,
      pveResult: null,
      radarReport: emptyRadar,
    });
    expect(txt).toContain('当前角色');
    expect(txt).toContain('尚未运行 PVE 批量计算');
    expect(txt).toContain('优势 Top3：暂无');
    expect(
      buildShareSummaryText({
        speedReport: emptySpeed,
        pveResult: { matrix: { heroName: '阿修罗', rows: [] } } as unknown as PveBatchResult,
        radarReport: emptyRadar,
      }),
    ).toContain('最高：—');
  });

  it('pve-hero-stats 与 pve-linear-solver 覆盖非法面板/防御暴伤指标与四+二精确求解分支', () => {
    expect(resolveFixedHeroPanel('no-such-999')).toBeNull();
    expect(decodeSoulPanelBonus({ uid: 'no-attr' } as SoulRecord)).toBeNull();
    expect(decodeSoulPanelBonus(pveSoul(1, 300048, 'null-in'), null)).toBeNull();
    expect(
      decodeSoulPanelBonus({
        ...pveSoul(1, 300048, 'nan-sub'),
        randomAttrs: { attackAdditionRate: Number.NaN },
      }),
    ).toBeNull();

    const base = { ...blankPanel, attack: 3000, hp: 12000, defense: 500, critDamage: 2.0 };
    expect(extractPveMetricValue(base, blankPanel, 'defenseCritDamage', 'total')).toBe(1000);
    expect(judgePveTier(Number.NaN, 100, 200, true)).toBe('empty');
    expect(judgePveTier(150, 100, 200, false)).toBe('empty');
    expect(
      evaluatePvePieces(
        [{ ...pveSoul(1, 300048, 'ns'), suitId: undefined, equipId: undefined }],
        base,
      ).sortedPieces,
    ).toHaveLength(1);

    const souls = [
      pveSoul(1, 300048, 'k1'),
      pveSoul(3, 300048, 'k3'),
      pveSoul(4, 300048, 'k4'),
      pveSoul(5, 300048, 'k5'),
      pveSoul(6, 300048, 'k6'),
      pveSoul(2, 300030, 'p2'),
      pveSoul(6, 300030, 'p6'),
      pveSoul(1, 300022, 'x1'),
      pveSoul(2, 300022, 'x2'),
    ];
    const index = buildPveSoulIndex(souls, { maxLevelOnly: true, sixStarOnly: true });
    const atkProj = createTaskProjection('attack', base, false, null);
    expect(
      solveLinearPve(
        index,
        { kind: 'fourPlusTwo', fourSuitId: '300048', twoSuitId: '300022' },
        atkProj,
        undefined,
        false,
      ).items,
    ).toHaveLength(6);
    expect(
      solveLinearPve(
        index,
        { kind: 'fourPlusTwo', fourSuitId: '300048', twoSuitId: null },
        atkProj,
        undefined,
        false,
      ).items,
    ).toHaveLength(6);
    const spdProj = createTaskProjection('speed', base, false, null);
    expect(
      solveLinearPve(
        index,
        { kind: 'fourPlusTwo', fourSuitId: '300048', twoSuitId: null },
        spdProj,
        undefined,
        false,
      ).items,
    ).toHaveLength(6);
  });
});
