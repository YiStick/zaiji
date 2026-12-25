/** @file 覆盖御魂计算顶栏结果参照胶囊摘要构造纯函数全分支。 */
import { describe, expect, it } from 'vitest';
import { blankPanel } from '../src/features/soul-calculator/model/config';
import { buildTopbarResultSummary } from '../src/features/soul-calculator/model/topbar-summary';

const fmt = (value: number): string => String(Math.round(value * 100) / 100);

describe('buildTopbarResultSummary 顶栏结果参照胶囊摘要', () => {
  it('覆盖单人模式空态、计算中无缓存、有结果/百分比/已变更与无达标方案分支', () => {
    expect(
      buildTopbarResultSummary({
        mode: 'single',
        singleLast: null,
        singleBusy: false,
        singleChanged: false,
        singleHeroName: '',
        teamOutcome: null,
        teamBusy: false,
        teamTitle: '整队',
        formatNumber: fmt,
      }),
    ).toBeNull();

    expect(
      buildTopbarResultSummary({
        mode: 'single',
        singleLast: null,
        singleBusy: true,
        singleChanged: false,
        singleHeroName: '',
        teamOutcome: null,
        teamBusy: false,
        teamTitle: '整队',
        formatNumber: fmt,
      }),
    ).toEqual({ label: '单式神精算', busy: true, actionLabel: '查看计算进度' });

    expect(
      buildTopbarResultSummary({
        mode: 'single',
        singleLast: {
          version: 1,
          computedAt: '',
          accountLabel: '号',
          heroLabel: '阿修罗',
          metric: 'critDamage',
          signature: 's',
          conditions: [],
          outcome: {
            result: { pieces: [], panel: blankPanel, value: 2.85 },
            checked: 10,
            truncated: false,
            incomplete: 0,
          },
        },
        singleBusy: false,
        singleChanged: true,
        singleHeroName: '阿修罗',
        teamOutcome: null,
        teamBusy: false,
        teamTitle: '整队',
        formatNumber: fmt,
      }),
    ).toEqual({
      label: '阿修罗',
      metricText: '暴击伤害 285%',
      stale: true,
      busy: false,
      actionLabel: '查看上次结果',
    });

    expect(
      buildTopbarResultSummary({
        mode: 'single',
        singleLast: {
          version: 1,
          computedAt: '',
          accountLabel: '号',
          heroLabel: '阿修罗',
          metric: 'unknown' as never,
          signature: 's',
          conditions: [],
          outcome: { result: null, results: [], checked: 0, truncated: false, incomplete: 0 },
        },
        singleBusy: true,
        singleChanged: false,
        singleHeroName: '阿修罗',
        teamOutcome: null,
        teamBusy: false,
        teamTitle: '整队',
        formatNumber: fmt,
      }),
    ).toEqual({
      label: '阿修罗',
      metricText: '暂无达标方案',
      stale: false,
      busy: true,
      actionLabel: '查看计算进度',
    });
  });

  it('覆盖整队模式空态、计算中无结果、零冲突有解与无解分支', () => {
    expect(
      buildTopbarResultSummary({
        mode: 'team',
        singleLast: null,
        singleBusy: false,
        singleChanged: false,
        singleHeroName: '',
        teamOutcome: null,
        teamBusy: false,
        teamTitle: '魂王',
        formatNumber: fmt,
      }),
    ).toBeNull();

    expect(
      buildTopbarResultSummary({
        mode: 'team',
        singleLast: null,
        singleBusy: false,
        singleChanged: false,
        singleHeroName: '',
        teamOutcome: null,
        teamBusy: true,
        teamTitle: '魂王',
        formatNumber: fmt,
      }),
    ).toEqual({ label: '魂王', busy: true, actionLabel: '查看计算进度' });

    expect(
      buildTopbarResultSummary({
        mode: 'team',
        singleLast: null,
        singleBusy: false,
        singleChanged: false,
        singleHeroName: '',
        teamOutcome: {
          allocation: {
            status: 'no-solution-in-pools',
            scope: 'candidate-pools',
            visited: 1,
            truncated: false,
            reasons: [],
            rejected: 0,
            limitedPools: 0,
            unboundedTasks: [],
            selected: [],
          },
          memberSummaries: [],
          usedResidualExpansion: false,
        },
        teamBusy: false,
        teamTitle: '魂王',
        formatNumber: fmt,
      }),
    ).toEqual({
      label: '魂王',
      metricText: '暂未找到解',
      busy: false,
      actionLabel: '查看整队结果',
    });
  });
});
