/** @file 验证速度输出（默认标杆：雪御前）8 项满暴高速攻×暴伤预设与严格大于速度门槛。 */
import { describe, expect, it } from 'vitest';
import type { SoulRecord } from '../src/shared/types/account-types';
import { resolveFixedHeroPanel } from '../src/features/soul-analysis/model/pve-hero-stats';
import {
  defaultSpeedDpsHeroId,
  pveSpeedDpsPresets,
  solvePveSpeedDps,
} from '../src/features/soul-analysis/model/pve-speed-dps';

/** 构造六星 +15 测试御魂。 */
function makeSpeedDpsSoul(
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

describe('速度输出（默认标杆：雪御前）', () => {
  it('绑定雪御前六星四十级裸面板并严格执行 >162 速门槛校验', () => {
    expect(defaultSpeedDpsHeroId).toBe('591');
    const hero = resolveFixedHeroPanel(defaultSpeedDpsHeroId);
    expect(hero?.hero.name).toBe('雪御前');
    expect(hero?.panel.speed).toBe(117);
    expect(pveSpeedDpsPresets).toHaveLength(8);
    expect(pveSpeedDpsPresets.some((p) => p.id === 'zhenge-185' && p.fourSuitId === '300036')).toBe(
      true,
    );
    expect(pveSpeedDpsPresets.some((p) => p.id === 'zhenge-155' && p.fourSuitId === '300036')).toBe(
      true,
    );

    const exact162: SoulRecord[] = [
      makeSpeedDpsSoul(
        'py-1',
        '300055',
        1,
        { attackAdditionVal: 486 },
        { critRateAdditionVal: 0.2, critPowerAdditionVal: 0.16, speedAdditionVal: 10 },
      ),
      makeSpeedDpsSoul(
        'py-2',
        '300055',
        2,
        { attackAdditionRate: 0.55 },
        { critRateAdditionVal: 0.2, critPowerAdditionVal: 0.16, speedAdditionVal: 10 },
      ),
      makeSpeedDpsSoul(
        'py-3',
        '300055',
        3,
        { defenseAdditionVal: 104 },
        { critRateAdditionVal: 0.2, critPowerAdditionVal: 0.16, speedAdditionVal: 10 },
      ),
      makeSpeedDpsSoul(
        'py-4',
        '300055',
        4,
        { attackAdditionRate: 0.55 },
        { critRateAdditionVal: 0.2, critPowerAdditionVal: 0.16, speedAdditionVal: 5 },
      ),
      makeSpeedDpsSoul(
        'gj-5',
        '300077',
        5,
        { maxHpAdditionVal: 2052 },
        { critRateAdditionVal: 0.12, critPowerAdditionVal: 0.16, speedAdditionVal: 5 },
        1,
      ),
      makeSpeedDpsSoul(
        'gj-6',
        '300077',
        6,
        { critPowerAdditionVal: 0.89 },
        { critRateAdditionVal: 0.12, attackAdditionRate: 0.12, speedAdditionVal: 5 },
        4,
      ),
    ];

    const opt = { validInnateOnly: false, maxLevelOnly: true, sixStarOnly: true };
    const exactRes = solvePveSpeedDps(exact162, opt);
    expect(exactRes.items.find((i) => i.preset.id === 'piange-162')!.result.tier).toBe('empty');
    expect(
      exactRes.items.find((i) => i.preset.id === 'piange-152')!.result.totalPanel.speed,
    ).toBeCloseTo(162, 5);

    const fastRes = solvePveSpeedDps(
      [
        ...exact162,
        makeSpeedDpsSoul(
          'py-1-fast',
          '300055',
          1,
          { attackAdditionVal: 486 },
          { critRateAdditionVal: 0.2, critPowerAdditionVal: 0.16, speedAdditionVal: 10.2 },
        ),
      ],
      opt,
    );
    const hit162 = fastRes.items.find((i) => i.preset.id === 'piange-162')!.result;
    expect(hit162.pieces).toHaveLength(6);
    expect(hit162.totalPanel.speed).toBeGreaterThan(162);
    expect(hit162.totalPanel.crit).toBeGreaterThanOrEqual(1);
  });

  it('严格执行针歌 >155 与 >185 速度门槛（针女4 + 鬼灵歌伎2）', () => {
    const baseZhenge: SoulRecord[] = [
      makeSpeedDpsSoul(
        'zn-1',
        '300036',
        1,
        { attackAdditionVal: 486 },
        { critRateAdditionVal: 0.2, critPowerAdditionVal: 0.16, speedAdditionVal: 6 },
      ),
      makeSpeedDpsSoul(
        'zn-2',
        '300036',
        2,
        { speedAdditionVal: 57 },
        { critRateAdditionVal: 0.2, critPowerAdditionVal: 0.16, speedAdditionVal: 3 },
      ),
      makeSpeedDpsSoul(
        'zn-3',
        '300036',
        3,
        { defenseAdditionVal: 104 },
        { critRateAdditionVal: 0.2, critPowerAdditionVal: 0.16, speedAdditionVal: 2 },
      ),
      makeSpeedDpsSoul(
        'zn-4',
        '300036',
        4,
        { attackAdditionRate: 0.55 },
        { critRateAdditionVal: 0.18, critPowerAdditionVal: 0.16 },
      ),
      makeSpeedDpsSoul(
        'gj-5',
        '300077',
        5,
        { maxHpAdditionVal: 2052 },
        { critRateAdditionVal: 0.12, critPowerAdditionVal: 0.16 },
        1,
      ),
      makeSpeedDpsSoul(
        'gj-6',
        '300077',
        6,
        { critPowerAdditionVal: 0.89 },
        { critRateAdditionVal: 0.12, attackAdditionRate: 0.12 },
        4,
      ),
    ];

    const opt = { validInnateOnly: false, maxLevelOnly: true, sixStarOnly: true };
    const exact185 = solvePveSpeedDps(baseZhenge, opt);
    expect(exact185.items.find((i) => i.preset.id === 'zhenge-185')!.result.tier).toBe('empty');
    expect(
      exact185.items.find((i) => i.preset.id === 'zhenge-155')!.result.totalPanel.speed,
    ).toBeCloseTo(185, 5);

    const over185 = solvePveSpeedDps(
      [
        ...baseZhenge,
        makeSpeedDpsSoul(
          'zn-1-fast',
          '300036',
          1,
          { attackAdditionVal: 486 },
          { critRateAdditionVal: 0.2, critPowerAdditionVal: 0.16, speedAdditionVal: 6.4 },
        ),
      ],
      opt,
    );
    const hit185 = over185.items.find((i) => i.preset.id === 'zhenge-185')!.result;
    expect(hit185.pieces).toHaveLength(6);
    expect(hit185.totalPanel.speed).toBeGreaterThan(185);
    expect(hit185.totalPanel.crit).toBeGreaterThanOrEqual(1);
  });
});
