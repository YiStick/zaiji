/** @file 覆盖御魂雷达全局/单套交互与分析检查适配器未覆盖分支。 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  adaptPveInspect,
  adaptRadarInspect,
  adaptSpeedInspect,
} from '../../src/features/soul-analysis/components/analysis-inspect-adapters';
import { RadarGlobalPanel } from '../../src/features/soul-analysis/components/RadarGlobalPanel';
import { RadarSection } from '../../src/features/soul-analysis/components/RadarSection';
import type {
  AccountRadarReport,
  RadarAxisResult,
  SuitRadarReport,
} from '../../src/features/soul-analysis/model/radar-types';
import type { SpeedSetResult } from '../../src/features/soul-analysis/model/speed-types';
import type { SoulRecord } from '../../src/shared/types/account-types';

/** 构造单个雷达轴样本。 */
function makeAxis(
  axisId: RadarAxisResult['axisId'],
  label: string,
  enabledByDefault = true,
  status: RadarAxisResult['status'] = 'ok',
): RadarAxisResult {
  return {
    axisId,
    label,
    enabledByDefault,
    anchors: { starter: 10, pass: 50, graduate: 80, top: 100, unit: '分', formulaNote: '测试' },
    weakestSlot: 1,
    highScoreCount: 2,
    embryos: [],
    status,
    rawValue: status === 'ok' ? 88 : null,
    unit: '分',
    score: status === 'ok' ? 85 : null,
    potentialScore: status === 'ok' ? 92 : null,
    potentialDelta: status === 'ok' ? 7 : 0,
    tier: status === 'ok' ? 'pass' : 'na',
    exceededTop: false,
    pieces: status === 'ok' ? [{ uid: 'p1', equipId: 110006, suitId: 300030 } as SoulRecord] : [],
  };
}

/** 构造套装雷达报告样本。 */
function makeSuit(suitId: string, suitName: string): SuitRadarReport {
  return {
    suitId,
    suitName,
    ecosystem: 'output',
    formed: true,
    missingSlots: [],
    overallProgress: 80,
    totalSixStar15: 12,
    missingRattrCount: 0,
    embryoCount: 3,
    singleStatKind: 'hp',
    defaultAxisIds: ['speed', 'atk_cdmg'],
    axes: [
      makeAxis('speed', '极速', true),
      makeAxis('atk_cdmg', '攻暴爆', true),
      makeAxis('pure_cdmg', '纯爆伤', false),
    ],
  };
}

describe('soul-analysis 雷达全局/分套交互与分析检查适配器分支', () => {
  it('RadarGlobalPanel 覆盖空优短板回退、排除助势/缺记录徽章与无 statusReason 兜底', () => {
    const report = {
      ruleVersion: 'v1',
      totalSouls: 25,
      sixStar15Count: 20,
      embryo0to14Count: 5,
      excludedAssistCount: 3,
      missingRattrCount: 2,
      missingSingleAttrCount: 0,
      profileTags: ['均衡'],
      strengths: [],
      weaknesses: [],
      globalAxes: [{ ...makeAxis('speed', '散件极速', true, 'unformed'), axisId: 'raw_speed' }],
      coreSuits: [],
      allOwnedSuits: [],
    } as unknown as AccountRadarReport;
    const onToggle = vi.fn();
    render(
      <RadarGlobalPanel
        report={report}
        showPotential={false}
        onTogglePotential={onToggle}
        onLocateSuitAxis={vi.fn()}
      />,
    );
    expect(screen.getByText('已排除助势 3 件')).toBeTruthy();
    expect(screen.getByText('缺强化记录 2 件')).toBeTruthy();
    expect(screen.getByText('暂不可评')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '显示胚子潜力外圈' }));
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it('RadarSection 覆盖定位专家轴、3 套叠加对比上限、无套装回退与检查适配器', () => {
    const suits = [
      makeSuit('300030', '破势'),
      makeSuit('300010', '招财猫'),
      makeSuit('300019', '火灵'),
      makeSuit('300022', '心眼'),
    ];
    const report = {
      ruleVersion: 'v1',
      totalSouls: 70,
      sixStar15Count: 60,
      embryo0to14Count: 10,
      excludedAssistCount: 0,
      missingRattrCount: 0,
      missingSingleAttrCount: 0,
      profileTags: ['输出'],
      strengths: [
        {
          suitId: '300030',
          suitName: '破势',
          axisId: 'pure_cdmg',
          axisLabel: '纯爆伤',
          rawValue: 280,
          unit: '%',
          score: 105,
          tier: 'exceed_top',
          summary: '顶配',
        },
      ],
      weaknesses: [
        {
          suitId: null,
          suitName: '全局',
          axisId: 'raw_speed',
          axisLabel: '散件极速',
          rawValue: 150,
          unit: '',
          score: 50,
          tier: 'starter',
          summary: '起步',
        },
      ],
      globalAxes: [{ ...makeAxis('speed', '散件极速', true, 'ok'), axisId: 'raw_speed' }],
      coreSuits: suits,
      allOwnedSuits: suits,
    } as unknown as AccountRadarReport;
    render(<RadarSection report={report} onInspectLoadout={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /破势.*纯爆伤/ }));
    fireEvent.click(screen.getByRole('button', { name: /全局.*散件极速/ }));
    screen
      .getAllByRole('button', { name: /对比/ })
      .slice(0, 4)
      .forEach((btn) => fireEvent.click(btn));
    const viewBtn = screen.queryByRole('button', { name: /查看六件|查看御魂/ });
    if (viewBtn) fireEvent.click(viewBtn);
    render(<RadarSection report={{ ...report, coreSuits: [], allOwnedSuits: [] }} />);
    expect(screen.getByText('当前快照暂无御魂数据。')).toBeTruthy();

    const speedItem = {
      id: 'offense-1',
      label: '攻速',
      category: 'offense',
      suitId: '300030',
      resolvedSuitId: '300030',
      resolvedSuitName: '破势',
      soulSpeed: 155,
      extraStatLabel: '暴击',
      extraStatValue: 100,
      note: null,
      weakestSlot: 2,
      pieces: [],
    } as unknown as SpeedSetResult;
    const pvePayload = {
      targetId: 't1',
      title: '破势',
      metricSummary: '28000',
      statusText: '达标',
      statusTone: 'success' as const,
      note: '',
      pieces: [],
      focusSuitId: null,
      focusKeys: ['attackAdditionRate'],
      targetMode: 'atk_crit' as const,
      mode: 'view' as const,
    };
    const radarPayload = {
      title: '全局',
      metricSummary: '155',
      statusText: '达标',
      statusTone: 'success' as const,
      note: '',
      pieces: [],
      suitId: '',
      axisId: 'speed' as const,
      weakestSlot: 1,
    };
    expect(adaptSpeedInspect(speedItem, 2, 'full_crit').upgradeInput?.mode).toBe('spd_atk_crit');
    expect(adaptPveInspect(pvePayload).upgradeInput?.preferredSuitIds).toBeUndefined();
    expect(adaptRadarInspect(radarPayload).upgradeInput?.preferredSuitIds).toBeUndefined();
  });
});
