/** @file 补齐 PVE 批量求解、Pareto 剪枝与胚子主属性约束分支覆盖。 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SoulRecord } from '../src/shared/types/account-types';
import {
  resolveMatrixSuits,
  solvePveMatrix,
} from '../src/features/soul-analysis/model/pve-batch-solver';
import { buildPveSoulIndex } from '../src/features/soul-analysis/model/pve-bucket';
import {
  combinePairCandidate,
  createTaskProjection,
  paretoPruneCandidates,
  toSearchCandidate,
} from '../src/features/soul-analysis/model/pve-prune';
import type { PveMatrixOptions } from '../src/features/soul-analysis/model/pve-types';
import {
  deriveEmbryoAttrConstraints,
  formatMainAttrLabel,
  resolveUpgradeConstraints,
} from '../src/features/soul-analysis/model/upgrade-attr-rules';
import { blankPanel } from '../src/features/soul-calculator/model/config';

/** 构造六件 1~6 号位满级狂骨样本。@returns 六件六星满级御魂。 */
function sampleSix(): SoulRecord[] {
  return [1, 2, 3, 4, 5, 6].map((pos) => ({
    uid: `sp-${pos}`,
    suitId: 300048,
    name: '狂骨',
    equipId: 100006 + pos * 10000,
    strongLevel: 15,
    baseAttrs: pos === 2 ? { speedAdditionVal: 57 } : { maxHpAdditionRate: 0.55 },
    randomAttrs: {
      speedAdditionVal: 5.5,
      critRateAdditionVal: 0.14,
      critPowerAdditionVal: 0.22,
      maxHpAdditionRate: 0.12,
      defenseAdditionRate: 0.12,
      debuffResist: 0.14,
    },
  }));
}

const MATRIX_OPTS: PveMatrixOptions = {
  heroId: '361',
  fullCritOnly: false,
  superStar: false,
  minSpeed: null,
  validInnateOnly: false,
  includeExtendedColumns: false,
  maxLevelOnly: true,
  sixStarOnly: true,
  maxBranches: 32,
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('御魂分析与计算纯模型冲刺覆盖', () => {
  it('pve-batch-solver、pve-prune 与 upgrade-attr-rules 覆盖边界分支', () => {
    /** 覆盖重复套装跳过、未知套装跳过、新增额外套装与矩阵中途取消。 */
    const suits = resolveMatrixSuits(['300048', '999999', '300010']);
    expect(suits.some((s) => s.suitId === '300010')).toBe(true);
    const index = buildPveSoulIndex(sampleSix(), { maxLevelOnly: true, sixStarOnly: true });
    let ticks = 0;
    const partial = solvePveMatrix(index, MATRIX_OPTS, {
      shouldCancel: () => {
        ticks += 1;
        return ticks > 2;
      },
    });
    expect(partial.rows.length).toBeLessThan(suits.length);

    /** 覆盖 effectResist、hp、defense、critDamage、defenseCritDamage 投影与 1D 支配剪枝。 */
    const base = { ...blankPanel, attack: 3000, hp: 12000, defense: 450, speed: 118 };
    const slot1 = index.byPosition[1];
    const slot2 = index.byPosition[2];
    const pairs = [
      ['effectResist', 'effectResist'],
      ['hp', 'hpRate'],
      ['defense', 'defenseRate'],
      ['critDamage', 'critDamage'],
      ['defenseCritDamage', 'defenseRate'],
    ] as const;
    for (const [metric, bonusKey] of pairs) {
      const proj = createTaskProjection(metric, base, false, null);
      const c1 = toSearchCandidate(slot1[0], proj);
      const c2 = toSearchCandidate(slot2[0], proj);
      const combined = combinePairCandidate(c1, c2, bonusKey, 0.15, proj);
      expect(paretoPruneCandidates([combined, c1], proj).length).toBeGreaterThanOrEqual(1);
    }

    /** 覆盖 upgrade-attr-rules 未知主属性、速暴/纯暴/空焦点与 preferredMainAttrs 覆写。 */
    expect(formatMainAttrLabel(null)).toBe('未知主属性');
    expect(
      deriveEmbryoAttrConstraints(['speedAdditionVal', 'critRateAdditionVal']).allowedInnateAttrs,
    ).toBeDefined();
    expect(
      deriveEmbryoAttrConstraints(['critRateAdditionVal']).allowedMainAttrsBySlot[6],
    ).toBeDefined();
    expect(deriveEmbryoAttrConstraints([])).toEqual({ allowedMainAttrsBySlot: {} });
    const resolved = resolveUpgradeConstraints({
      targetId: 't1',
      targetLabel: '测试',
      pieces: [],
      focusKeys: ['critRateAdditionVal'],
      preferredMainAttrs: { 2: ['speedAdditionVal'] },
    });
    expect(resolved.allowedMainAttrsBySlot[2]).toEqual(['speedAdditionVal']);
  });
});
