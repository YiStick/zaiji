/** @file PR-04D 回归测试：验证御魂分析切号首帧报告与抽屉零残影、未决缓存下开始再取消不卡死及空白报错兜底。 */
import { act, render, renderHook, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AccountSnapshot, SoulRecord } from '../../src/shared/types/account-types';
import { AnalysisUnavailableState } from '../../src/features/soul-analysis/components/AnalysisStartPrompt';
import { useSoulAnalysis } from '../../src/features/soul-analysis/hooks/useSoulAnalysis';
import {
  createDefaultPveAssistOptions,
  createDefaultPveMatrixOptions,
} from '../../src/features/soul-analysis/model/pve-options';
import { DEFAULT_SPEED_MODES } from '../../src/features/soul-analysis/model/speed-groups';
import type {
  FullAnalysisRunOutcome,
  FullSoulAnalysisSnapshot,
} from '../../src/features/soul-analysis/services/full-analysis-types';

const runnerMocks = vi.hoisted(() => ({
  loadCached: vi.fn<(accountKey: string) => Promise<FullSoulAnalysisSnapshot | null>>(),
  run: vi.fn<() => Promise<FullAnalysisRunOutcome | null>>(),
  cancel: vi.fn(),
  dispose: vi.fn(),
}));

vi.mock('../../src/features/soul-analysis/services/analysis-runner', () => ({
  createFullAnalysisRunner: () => runnerMocks,
}));

/** 构造标准六星 +15 测试御魂。 */
function makeSampleSoul(uid: string, suitId: string): SoulRecord {
  return {
    uid,
    suitId,
    equipId: 110006,
    strongLevel: 15,
    baseAttrs: { defenseAdditionVal: 100 },
    randomAttrs: { speedAdditionVal: 16 },
    randomAttrRolls: [['speedAdditionVal', 5]],
  };
}

/** 构造最小全板块分析缓存快照。 */
function makeAnalysisReport(accountKey: string, capturedAt: string): FullSoulAnalysisSnapshot {
  return {
    version: 7,
    accountKey,
    capturedAt,
    computedAt: 1_700_000_000_000,
    totalElapsedMs: 12,
    optionsSignature: 'sig',
    speedModes: DEFAULT_SPEED_MODES,
    matrixOptions: createDefaultPveMatrixOptions('389'),
    assistOptions: createDefaultPveAssistOptions(),
    dataHealth: {
      totalSouls: 1,
      sixStarMaxCount: 1,
      embryoCount: 0,
      excludedAssistCount: 0,
      excludedLowStarCount: 0,
      missingRollsCount: 0,
      missingInnateCount: 0,
      hasNotices: false,
    },
    speedReport: {} as FullSoulAnalysisSnapshot['speedReport'],
    pveResult: {} as FullSoulAnalysisSnapshot['pveResult'],
    radarReport: {} as FullSoulAnalysisSnapshot['radarReport'],
    globalUpgradeBuckets: {} as FullSoulAnalysisSnapshot['globalUpgradeBuckets'],
    globalUpgradeItems: [],
  };
}

describe('PR-04D 御魂分析切号首帧抽屉隔离、取消态与空白错误兜底', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('M-19: 打开详情抽屉与弹窗时切号，首帧同步清空 report、inspectTarget、inspectAdvice 与弹窗开关', async () => {
    const soulA = makeSampleSoul('u1', '300010');
    const accA: AccountSnapshot = {
      name: '账号甲',
      server_id: 10001,
      short_id: '111',
      captured_at: '2026-12-28T01:00:00Z',
      souls: [soulA],
    };
    let resolveAccB: ((val: FullSoulAnalysisSnapshot | null) => void) | null = null;
    runnerMocks.loadCached.mockImplementation((key) =>
      key === '10001:111'
        ? Promise.resolve(makeAnalysisReport('10001:111', '2026-12-28T01:00:00Z'))
        : new Promise((resolve) => {
            resolveAccB = resolve;
          }),
    );

    const frameLog: Array<{
      reportKey: string | null;
      inspectId: string | null;
      hasAdvice: boolean;
      upgradeOpen: boolean;
      shareOpen: boolean;
    }> = [];
    const { result, rerender } = renderHook(
      ({ snap }: { snap: AccountSnapshot | null }) => {
        const ctrl = useSoulAnalysis(snap);
        frameLog.push({
          reportKey: ctrl.report?.accountKey ?? null,
          inspectId: ctrl.inspectTarget?.title ?? null,
          hasAdvice: ctrl.inspectAdvice !== null,
          upgradeOpen: ctrl.upgradeFilterOpen,
          shareOpen: ctrl.shareOpen,
        });
        return ctrl;
      },
      { initialProps: { snap: accA as AccountSnapshot | null } },
    );

    await act(async () => {
      await Promise.resolve();
    });
    act(() => {
      result.current.openInspect({
        title: '账号甲散件一速',
        metricSummary: '测试抽屉',
        pieces: [soulA],
        upgradeInput: {
          targetId: 'scatter-1',
          targetLabel: '散件一速',
          pieces: [soulA],
          focusKeys: ['speedAdditionVal'],
          mode: 'speed',
        },
      });
      result.current.setUpgradeFilterOpen(true);
      result.current.setShareOpen(true);
    });
    expect(result.current.inspectTarget?.title).toBe('账号甲散件一速');
    expect(result.current.inspectAdvice).not.toBeNull();

    frameLog.length = 0;
    rerender({
      snap: {
        name: '账号乙',
        server_id: 10001,
        short_id: '222',
        captured_at: '2026-12-28T02:00:00Z',
        souls: [makeSampleSoul('u2', '300002')],
      },
    });
    expect(frameLog[0]).toEqual({
      reportKey: null,
      inspectId: null,
      hasAdvice: false,
      upgradeOpen: false,
      shareOpen: false,
    });
    expect(result.current.cacheChecked).toBe(false);

    // loadCached 未决期间点击「开始分析」再取消，cacheChecked 必须置为 true 绝不卡死
    runnerMocks.run.mockImplementation(() => new Promise(() => undefined));
    act(() => {
      result.current.startAnalysis();
    });
    expect(result.current.busy).toBe(true);
    act(() => {
      result.current.cancelAnalysis();
    });
    expect(result.current.busy).toBe(false);
    expect(result.current.cacheChecked).toBe(true);

    // 迟到的旧 loadCached 串号响应必须被忽略
    await act(async () => {
      resolveAccB?.(makeAnalysisReport('10001:111', '2026-12-28T01:00:00Z'));
      await Promise.resolve();
    });
    expect(result.current.report).toBeNull();
  });

  it('M-24: errors.souls 含纯空白串且残留旧 souls 数组时阻断缓存并展示未知读取异常', () => {
    const erroredSnap: AccountSnapshot = {
      name: '异常角色',
      server_id: 10001,
      short_id: '333',
      captured_at: '2026-12-28T03:00:00Z',
      souls: [makeSampleSoul('u3', '300010')],
      errors: { souls: '   ' },
    };
    const { result } = renderHook(() => useSoulAnalysis(erroredSnap));
    expect(result.current.report).toBeNull();
    expect(result.current.cacheChecked).toBe(true);
    expect(runnerMocks.loadCached).not.toHaveBeenCalled();

    render(<AnalysisUnavailableState snapshot={erroredSnap} goToReading={() => undefined} />);
    expect(screen.getByText('读取失败：未知读取异常')).toBeTruthy();
  });
});
