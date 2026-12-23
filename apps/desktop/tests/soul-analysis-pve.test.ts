/** @file 验证 PVE 输出矩阵预设、约束精确性、无损 Pareto 剪枝与分支截断标记。 */
import { describe, expect, it } from 'vitest';
import type { SoulRecord } from '../src/shared/types/account-types';
import { pveAssistPresets } from '../src/features/soul-analysis/model/pve-assist-presets';
import { buildPveSoulIndex } from '../src/features/soul-analysis/model/pve-bucket';
import {
  createDefaultPveMatrixOptions,
  resolveFixedHeroPanel,
} from '../src/features/soul-analysis/model/pve-hero-stats';
import {
  getActiveTwoPieceColumns,
  pveBenchmarkHeroes,
  pveOutputSuitPresets,
} from '../src/features/soul-analysis/model/pve-output-presets';
import { solvePveMatrix, solvePveTask } from '../src/features/soul-analysis/model/pve-solver';

/** 构造六星 +15 测试御魂。 */
function makeSoul(
  uid: string,
  suitId: string,
  pos: number,
  baseAttrs: Record<string, number>,
  randomAttrs: Record<string, number>,
  singleAttr?: number | null,
): SoulRecord {
  return {
    uid,
    suitId,
    equipId: (10 + pos) * 10000 + 6,
    strongLevel: 15,
    baseAttrs,
    randomAttrs,
    singleAttr: singleAttr ?? null,
  };
}

/** 生成指定套装的 6 件标准满暴输出胚件。 */
function makeDpsSet(prefix: string, suitId: string, singleAttr?: number | null): SoulRecord[] {
  const commonSub = { critRateAdditionVal: 0.14, critPowerAdditionVal: 0.16, speedAdditionVal: 6 };
  return [
    makeSoul(`${prefix}-1`, suitId, 1, { attackAdditionVal: 486 }, commonSub, singleAttr),
    makeSoul(`${prefix}-2`, suitId, 2, { attackAdditionRate: 0.55 }, commonSub, singleAttr),
    makeSoul(`${prefix}-3`, suitId, 3, { defenseAdditionVal: 104 }, commonSub, singleAttr),
    makeSoul(`${prefix}-4`, suitId, 4, { attackAdditionRate: 0.55 }, commonSub, singleAttr),
    makeSoul(`${prefix}-5`, suitId, 5, { maxHpAdditionVal: 2052 }, commonSub, singleAttr),
    makeSoul(
      `${prefix}-6`,
      suitId,
      6,
      { critPowerAdditionVal: 0.89 },
      { critRateAdditionVal: 0.18, attackAdditionRate: 0.11, speedAdditionVal: 5 },
      singleAttr,
    ),
  ];
}

describe('PVE 预设完整性与静态库绑定', () => {
  it('包含 13 套输出四件套（规范名片叶之苇）、4+3 列与 6 位标杆式神', () => {
    expect(pveOutputSuitPresets).toHaveLength(13);
    expect(pveOutputSuitPresets.find((s) => s.suitId === '300055')?.name).toBe('片叶之苇');
    expect(getActiveTwoPieceColumns(false)).toHaveLength(4);
    expect(getActiveTwoPieceColumns(true)).toHaveLength(7);
    expect(pveBenchmarkHeroes).toHaveLength(6);
    for (const hero of pveBenchmarkHeroes) {
      expect(resolveFixedHeroPanel(hero.id)?.hero.name).toBe(hero.name);
    }
  });

  it('包含完整 18 位常规辅助（8 核心 + 10 扩展），口径清晰且裸面板可用', () => {
    expect(pveAssistPresets).toHaveLength(18);
    expect(pveAssistPresets.filter((item) => item.group === 'core')).toHaveLength(8);
    expect(pveAssistPresets.filter((item) => item.group === 'extended')).toHaveLength(10);
    for (const preset of pveAssistPresets) {
      expect(resolveFixedHeroPanel(preset.heroId)?.hero.name).toBe(preset.heroName);
      for (const plan of preset.plans) {
        expect(['total', 'bonus']).toContain(plan.panelMode);
        expect(plan.graduatedLine).toBeGreaterThanOrEqual(plan.qualifiedLine);
      }
    }
  });
});

describe('PVE 输出矩阵、不可暴特例与剪枝截断', () => {
  it('精准求解须佐满暴攻×暴伤、超星、季不可暴特例、有效固有过滤并排除助势', () => {
    const souls: SoulRecord[] = [
      ...makeDpsSet('kg', '300048'),
      ...makeDpsSet('hk-atk', '300052', 1),
      makeSoul(
        'hk-def-god',
        '300052',
        6,
        { critPowerAdditionVal: 0.89 },
        { critRateAdditionVal: 0.2, attackAdditionRate: 0.2, critPowerAdditionVal: 0.3 },
        3,
      ),
      makeSoul(
        'hk-missing',
        '300052',
        1,
        { attackAdditionVal: 486 },
        { critPowerAdditionVal: 0.5 },
        null,
      ),
      makeSoul(
        'assist-shenzu',
        '300105',
        1,
        { attackAdditionVal: 9999 },
        { critPowerAdditionVal: 5 },
      ),
    ];
    const index = buildPveSoulIndex(souls, { maxLevelOnly: true, sixStarOnly: true });
    expect(index.totalMissingInnate).toBe(1);
    expect(index.bySuitAndPos.has('300105')).toBe(false);

    const opt = createDefaultPveMatrixOptions('389');
    const allCell = solvePveMatrix(index, opt).rows[0].cells[1].result;
    const validCell = solvePveMatrix(index, { ...opt, validInnateOnly: true }).rows[0].cells[1]
      .result;
    const ssCell = solvePveMatrix(index, { ...opt, superStar: true }).rows[0].cells[1].result;
    expect(allCell.pieces).toHaveLength(6);
    expect(allCell.totalPanel.crit).toBeGreaterThanOrEqual(1);
    expect(allCell.value).toBeGreaterThan(validCell.value);
    expect(ssCell.totalPanel.speed).toBeGreaterThanOrEqual(128);

    const noCrit = { attackAdditionRate: 0.2, critPowerAdditionVal: 0.25 };
    const jiSouls = [
      ...makeDpsSet('ji-kg', '300048').map((s) => ({ ...s, randomAttrs: noCrit })),
      ...makeDpsSet('ji-hk', '300052', 1).map((s) => ({ ...s, randomAttrs: noCrit })),
    ];
    const jiIdx = buildPveSoulIndex(jiSouls, { maxLevelOnly: true, sixStarOnly: true });
    const jiRes = solvePveMatrix(jiIdx, { ...opt, heroId: '392', fullCritOnly: true });
    expect(jiRes.canCrit).toBe(false);
    expect(jiRes.rows[0].cells[1].result.pieces).toHaveLength(6);
    expect(jiRes.rows[0].cells[1].result.totalPanel.crit).toBe(0);
  });

  it('无损 Pareto 剪枝求解精确，分支预算不足时准确标记 truncated', () => {
    const souls: SoulRecord[] = [];
    for (let pos = 1; pos <= 6; pos++) {
      for (let i = 0; i < 4; i++) {
        const main: Record<string, number> =
          pos === 6 ? { critPowerAdditionVal: 0.89 } : { attackAdditionRate: 0.55 };
        const sub = {
          attackAdditionRate: 0.03 * (i + 1),
          critRateAdditionVal: 0.05 * (5 - i),
          critPowerAdditionVal: 0.06 * ((i % 2) + 1),
        };
        souls.push(makeSoul(`kg-${pos}-${i}`, '300048', pos, main, sub));
        souls.push(makeSoul(`hk-${pos}-${i}`, '300052', pos, main, sub, 1));
      }
    }
    const index = buildPveSoulIndex(souls, { maxLevelOnly: true, sixStarOnly: true });
    const basePanel = resolveFixedHeroPanel('389')!.panel;
    const task = {
      basePanel,
      recipe: { kind: 'fourPlusTwo' as const, fourSuitId: '300048', twoSuitId: '300052' },
      metric: 'attackCritDamage' as const,
      panelMode: 'total' as const,
      requireFullCrit: true,
      minSpeed: null,
      validInnateOnly: false,
      qualifiedLine: 28000,
      graduatedLine: 30000,
    };
    const full = solvePveTask(index, task);
    const limited = solvePveTask(index, { ...task, maxBranches: 5 });
    expect(full.pieces).toHaveLength(6);
    expect(full.truncated).toBe(false);
    expect(limited.truncated).toBe(true);
  });
});
