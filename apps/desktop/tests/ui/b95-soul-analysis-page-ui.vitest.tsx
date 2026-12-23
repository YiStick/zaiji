/** @file 覆盖 SoulAnalysisPage 历史快照提示、错误横幅及全部跨页/弹窗/PVE/雷达回调。 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { AccountReadState } from '../../src/features/account-read/overview';
import { SoulAnalysisPage } from '../../src/features/soul-analysis/SoulAnalysisPage';

const mocks = vi.hoisted(() => ({
  activeTab: 'pve' as 'speed' | 'pve' | 'radar',
  openInspect: vi.fn(),
  closeInspect: vi.fn(),
  setUpgradeFilterOpen: vi.fn(),
  setShareOpen: vi.fn(),
  startAnalysis: vi.fn(),
  cancelAnalysis: vi.fn(),
}));

vi.mock('../../src/features/soul-analysis/hooks/useSoulAnalysis', () => ({
  useSoulAnalysis: () => ({
    report: {
      computedAt: 1700000000000,
      speedReport: {},
      pveResult: {},
      radarReport: {},
      globalUpgradeItems: [],
      dataHealth: null,
    },
    activeTab: mocks.activeTab,
    setActiveTab: vi.fn(),
    busy: false,
    fromCache: true,
    isStale: false,
    cacheChecked: true,
    error: '后台分析异常',
    progress: {
      phase: 'matrix',
      completed: 1,
      total: 2,
      percent: 50,
      stageTitle: 'PVE',
      currentLabel: '运行中',
    },
    speedModes: { threshold: 17, hitMode: 'slot4', resistMode: 'slot4', offenseMode: 'full_crit' },
    patchSpeedModes: vi.fn(),
    matrixOptions: {},
    setMatrixOptions: vi.fn(),
    inspectTarget: null,
    inspectAdvice: null,
    upgradeFilterOpen: true,
    shareOpen: true,
    openInspect: mocks.openInspect,
    closeInspect: mocks.closeInspect,
    setUpgradeFilterOpen: mocks.setUpgradeFilterOpen,
    setShareOpen: mocks.setShareOpen,
    startAnalysis: mocks.startAnalysis,
    cancelAnalysis: mocks.cancelAnalysis,
  }),
}));

vi.mock('../../src/features/soul-analysis/components/PveSection', () => ({
  PveSection: ({
    onRecompute,
    onInspect,
  }: {
    onRecompute: () => void;
    onInspect: (p: unknown) => void;
  }) => (
    <div>
      <button type="button" onClick={onRecompute}>
        重算PVE
      </button>
      <button
        type="button"
        onClick={() =>
          onInspect({
            targetId: 'pve-1',
            title: '破势',
            metricSummary: '28000',
            statusText: '达标',
            statusTone: 'success',
            note: '',
            pieces: [],
            focusSuitId: '300030',
            focusKeys: ['attackAdditionRate'],
            targetMode: 'atk_crit',
            mode: 'view',
          })
        }
      >
        查PVE
      </button>
    </div>
  ),
}));

vi.mock('../../src/features/soul-analysis/components/RadarSection', () => ({
  RadarSection: ({ onInspectLoadout }: { onInspectLoadout: (p: unknown) => void }) => (
    <button
      type="button"
      onClick={() =>
        onInspectLoadout({
          suitId: '300030',
          suitName: '破势',
          axisId: 'speed',
          axisLabel: '极速',
          valueText: '155',
          statusText: '达标',
          statusTone: 'success',
          pieces: [],
          weakestSlot: 1,
          focusKeys: ['speedAdditionVal'],
          targetMode: 'speed',
        })
      }
    >
      查雷达
    </button>
  ),
}));

vi.mock('../../src/features/soul-analysis/components/SoulAnalysisModals', () => ({
  SoulAnalysisModals: ({
    onCloseUpgrade,
    onCloseShare,
    onJumpToCalculator,
  }: {
    onCloseUpgrade: () => void;
    onCloseShare: () => void;
    onJumpToCalculator: () => void;
  }) => (
    <div>
      <button type="button" onClick={onCloseUpgrade}>
        关提升
      </button>
      <button type="button" onClick={onCloseShare}>
        关分享
      </button>
      <button type="button" onClick={onJumpToCalculator}>
        去计算器
      </button>
    </div>
  ),
}));

describe('SoulAnalysisPage 历史快照提示、错误横幅与全回调覆盖', () => {
  it('覆盖 historyView、error 横幅及 PVE/雷达/弹窗/跳转计算器全部处理函数', () => {
    const onOpenSection = vi.fn();
    const account = {
      data: { name: '晴明', captured_at: '2026-01-01', souls: [{ uid: 's1' }] },
      historyView: true,
    } as unknown as AccountReadState;

    mocks.activeTab = 'pve';
    const { rerender } = render(
      <SoulAnalysisPage account={account} goToReading={vi.fn()} onOpenSection={onOpenSection} />,
    );
    expect(screen.getByText(/正在分析历史快照/)).toBeTruthy();
    expect(screen.getByRole('alert')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '重算PVE' }));
    fireEvent.click(screen.getByRole('button', { name: '查PVE' }));
    fireEvent.click(screen.getByRole('button', { name: '关提升' }));
    fireEvent.click(screen.getByRole('button', { name: '关分享' }));
    fireEvent.click(screen.getByRole('button', { name: '去计算器' }));
    expect(mocks.startAnalysis).toHaveBeenCalled();
    expect(mocks.openInspect).toHaveBeenCalledTimes(1);
    expect(mocks.setUpgradeFilterOpen).toHaveBeenCalledWith(false);
    expect(mocks.setShareOpen).toHaveBeenCalledWith(false);
    expect(mocks.closeInspect).toHaveBeenCalled();
    expect(onOpenSection).toHaveBeenCalledWith('soul-calculator');

    mocks.activeTab = 'radar';
    rerender(
      <SoulAnalysisPage account={account} goToReading={vi.fn()} onOpenSection={onOpenSection} />,
    );
    fireEvent.click(screen.getByRole('button', { name: '查雷达' }));
    expect(mocks.openInspect).toHaveBeenCalledTimes(2);
  });
});
