/** @file 批次 9 回归单测（二）：御魂分析雷达同口径复用与短板号位保留、非线性散件求解与轴标签不重叠定位。 */
import { describe, expect, it } from 'vitest';
import { computeRadarGeometry } from '../../src/features/soul-analysis/components/radar-chart-geometry';
import { extractRadarPveCache } from '../../src/features/soul-analysis/model/analysis-aggregation';
import { buildPveSoulIndex } from '../../src/features/soul-analysis/model/pve-bucket';
import { solvePveTask } from '../../src/features/soul-analysis/model/pve-task-solver';
import type {
  PveMatrixOptions,
  PveMatrixResult,
} from '../../src/features/soul-analysis/model/pve-types';
import { RADAR_REF_BASE } from '../../src/features/soul-analysis/model/radar-config';
import { analyzeAccountRadar } from '../../src/features/soul-analysis/model/radar-solver';
import type { SoulRecord } from '../../src/shared/types/account-types';

function makeSixSouls(suitId: number, prefix: string): SoulRecord[] {
  const mains = [
    'attackAdditionVal',
    'attackAdditionRate',
    'defenseAdditionVal',
    'attackAdditionRate',
    'maxHpAdditionVal',
    'critPowerAdditionVal',
  ];
  return [1, 2, 3, 4, 5, 6].map((pos) => ({
    uid: `${prefix}-${pos}`,
    suitId,
    equipId: (10 + pos) * 10000 + 6,
    strongLevel: 15,
    inPlan: false,
    baseAttrs: { [mains[pos - 1]]: pos === 6 ? 0.89 : pos === 2 || pos === 4 ? 0.55 : 100 },
    randomAttrs: {
      critRateAdditionVal: 0.16,
      critPowerAdditionVal: pos * 0.04,
      speedAdditionVal: 3,
    },
    randomAttrRolls: [
      ['critRateAdditionVal', 0.16],
      ['critPowerAdditionVal', pos * 0.04],
      ['speedAdditionVal', 3],
    ],
  })) as unknown as SoulRecord[];
}

describe('批次 9 御魂分析领域（H-21 / M-36 / L-17）回归验证', () => {
  it('H-21 & L-17 & M-36: 雷达拦截跨式神面板混用且保留 weakestSlot，108 顶点不重叠标签，散件满暴乘积精确求解', () => {
    const pieces = makeSixSouls(300030, 'ps');
    const defaultOpts: PveMatrixOptions = {
      heroId: '396',
      fullCritOnly: true,
      superStar: false,
      minSpeed: null,
      validInnateOnly: false,
      includeExtendedColumns: false,
      maxLevelOnly: true,
      sixStarOnly: true,
    };
    const susanooMatrix: PveMatrixResult = {
      heroId: '396',
      heroName: '须佐之男',
      basePanel: { ...RADAR_REF_BASE, attack: 3511 },
      metric: 'attackCritDamage',
      panelMode: 'total',
      canCrit: true,
      columns: [
        {
          id: 'any',
          suitId: null,
          name: '散件',
          shortName: '散',
          kind: 'scatter',
          isDefault: true,
          note: '',
        },
      ],
      rows: [
        {
          suitId: '300030',
          suitName: '破势',
          tier: 'T0',
          averageValue: 30000,
          qualifiedCount: 1,
          graduatedCount: 1,
          cells: [
            {
              suitId: '300030',
              suitName: '破势',
              columnId: 'any',
              columnName: '散',
              result: { value: 32000, pieces } as never,
            },
          ],
        },
      ],
      missingInnateCount: 0,
      totalElapsedMs: 1,
    };
    expect(extractRadarPveCache(susanooMatrix, defaultOpts)).toBeUndefined();
    const matchedMatrix: PveMatrixResult = { ...susanooMatrix, basePanel: { ...RADAR_REF_BASE } };
    const hint = extractRadarPveCache(matchedMatrix, defaultOpts);
    expect(hint?.bySuitId['300030']?.atkCdmg).toBe(32000);

    const radar = analyzeAccountRadar(pieces, { pveCache: hint });
    const poshi = radar.coreSuits.find((s) => s.suitId === '300030');
    expect(poshi?.axes.find((a) => a.axisId === 'atk_cdmg')?.weakestSlot).toBe(1);

    const geom = computeRadarGeometry(
      [
        { id: 'a', label: '极速', score: 108, status: 'ok', exceededTop: true },
        { id: 'b', label: '输出', score: 80, status: 'ok' },
        { id: 'c', label: '辅助', score: 80, status: 'ok' },
      ],
      undefined,
      false,
    )!;
    expect(geom.vertices[0].lbl.y).toBeLessThan(geom.vertices[0].pt.y - 10);

    const idx = buildPveSoulIndex(pieces, { maxLevelOnly: true, sixStarOnly: true });
    const scatterSolved = solvePveTask(idx, {
      basePanel: { ...RADAR_REF_BASE },
      recipe: { kind: 'scatter' },
      metric: 'attackCritDamage',
      panelMode: 'total',
      requireFullCrit: true,
      minSpeed: 120,
      validInnateOnly: false,
      qualifiedLine: 20000,
      graduatedLine: 25000,
    });
    expect(scatterSolved.pieces).toHaveLength(6);
    expect(scatterSolved.value).toBeGreaterThan(20000);
  });
});
