/** @file 覆盖御魂分析三板块详情抽屉载荷适配器与御魂库跨页跳转辅助函数。 */
import { describe, expect, it, vi } from 'vitest';
import type { AccountReadState } from '../src/features/account-read/overview';
import {
  adaptPveInspect,
  adaptRadarInspect,
  adaptSpeedInspect,
  applySoulLibraryJump,
} from '../src/features/soul-analysis/components/analysis-inspect-adapters';
import type { SpeedSetResult } from '../src/features/soul-analysis/model/speed-types';

describe('analysis-inspect-adapters 适配器与跨页跳转', () => {
  it('adaptSpeedInspect 覆盖命中、抵抗、满暴输出与未成套一速卡片适配', () => {
    const speedBase: SpeedSetResult = {
      id: 'hit-scatter',
      label: '命中散件',
      category: 'hit',
      suitId: null,
      status: 'ready',
      soulSpeed: 156.2,
      extraStatLabel: '命中',
      extraStatValue: 1.25,
      nextIntegerTarget: 157,
      gapToNextInteger: 0.8,
      weakestSlot: 4,
      resolvedSuitId: '300010',
      resolvedSuitName: '招财猫',
      pieces: [],
      note: '测试',
    };
    const hitTarget = adaptSpeedInspect(speedBase, 2);
    expect(hitTarget.upgradeInput?.mode).toBe('hit');
    expect(hitTarget.title).toContain('招财猫');

    const resTarget = adaptSpeedInspect(
      { ...speedBase, id: 'resist-scatter', category: 'resist' },
      2,
    );
    expect(resTarget.upgradeInput?.mode).toBe('resist');

    const offTarget = adaptSpeedInspect(
      {
        ...speedBase,
        id: 'off',
        category: 'offense',
        status: 'incomplete',
        soulSpeed: null,
        nextIntegerTarget: null,
        gapToNextInteger: null,
        resolvedSuitId: null,
        resolvedSuitName: null,
      },
      2,
      'full_crit',
    );
    expect(offTarget.upgradeInput?.mode).toBe('spd_atk_crit');
    expect(offTarget.statusTone).toBe('warning');
  });

  it('adaptPveInspect、adaptRadarInspect 与 applySoulLibraryJump 覆盖全字段映射', () => {
    const pveDefault = adaptPveInspect({
      targetId: 'p1',
      title: '狂骨荒骷髅',
      metricSummary: '26,000',
      statusText: '毕业',
      statusTone: 'success',
      pieces: [],
      focusSuitId: '300048',
      mode: 'view',
    });
    expect(pveDefault.upgradeInput?.focusKeys).toHaveLength(3);

    const pveCustom = adaptPveInspect({
      targetId: 'p2',
      title: '速命辅助',
      metricSummary: '150%',
      statusText: '达标',
      statusTone: 'info',
      pieces: [],
      focusKeys: ['debuffEnhance'],
      mode: 'upgrade',
    });
    expect(pveCustom.upgradeInput?.focusKeys).toEqual(['debuffEnhance']);

    const radar = adaptRadarInspect({
      suitId: '300048',
      axisId: 'spd_atk_crit',
      title: '狂骨',
      metricSummary: '100',
      statusText: '毕业',
      statusTone: 'success',
      note: '',
      weakestSlot: null,
      pieces: [],
    });
    expect(radar.upgradeInput?.mode).toBe('spd_atk_crit');
    expect(radar.upgradeInput?.preferredSuitIds).toEqual(['300048']);

    const account = {
      selectTab: vi.fn(),
      setSoulSuit: vi.fn(),
      setPosition: vi.fn(),
      setSoulLevel: vi.fn(),
    } as unknown as AccountReadState;
    const onOpenSection = vi.fn();
    applySoulLibraryJump(account, { suitId: '300048', position: 2, level: 15 }, onOpenSection);
    expect(account.selectTab).toHaveBeenCalledWith('souls');
    expect(account.setSoulSuit).toHaveBeenCalledWith('300048');
    expect(account.setPosition).toHaveBeenCalledWith('2号位');
    expect(account.setSoulLevel).toHaveBeenCalledWith('15');
    expect(onOpenSection).toHaveBeenCalledWith('game-assets');
  });
});
