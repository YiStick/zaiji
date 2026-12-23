/** @file 「御魂分析」主页面（2.0 dashboard 骨架）：0ms 读缓存、手动触发 Worker 计算与进度弹框。 */
import { useCallback, useEffect, useMemo } from 'react';
import { EmptyState, NoticeBanner } from '@zaiji/ui';
import { PageFrame } from '../../shared/components/PageFrame';
import { useNumberFormat } from '../../shared/hooks/useNumberFormat';
import { pageDefinitions } from '../../shared/page-definitions';
import { updateWorkloadState } from '../../shared/stores/workload-store';
import type { AccountReadState } from '../account-read/overview';
import { AnalysisHeaderBar } from './components/AnalysisHeaderBar';
import { AnalysisStartPrompt } from './components/AnalysisStartPrompt';
import type { SoulLibraryJumpTarget } from './components/LoadoutDetailDrawer';
import type { PveInspectPayload } from './components/pve-display-format';
import type { RadarInspectPayload } from './components/RadarSection';
import { SoulAnalysisModals } from './components/SoulAnalysisModals';
import { SoulAnalysisTabContent } from './components/SoulAnalysisTabContent';
import {
  adaptPveInspect,
  adaptRadarInspect,
  adaptSpeedInspect,
  applySoulLibraryJump,
} from './components/analysis-inspect-adapters';
import { useSoulAnalysis } from './hooks/useSoulAnalysis';
import type { SpeedSetResult } from './model/speed-types';
import './styles/soul-analysis.css';
import './styles/soul-analysis-dialogs.css';
import './styles/soul-analysis-20.css';

/** 御魂分析页面入参契约。 */
export interface SoulAnalysisPageProps {
  /** 应用共享账号快照与御魂库筛选控制器。 */
  readonly account: AccountReadState;
  /** 返回数据档案读取角色。 */
  readonly goToReading: () => void;
  /** 切换应用主菜单页（用于跳转御魂库或御魂计算）。 */
  readonly onOpenSection: (section: string) => void;
}

/** 渲染「御魂分析」主页面，按需从缓存恢复或手动触发后台全量分析。 */
export function SoulAnalysisPage({ account, goToReading, onOpenSection }: SoulAnalysisPageProps) {
  const snapshot = account.data;
  const hasSouls = Boolean(snapshot && Array.isArray(snapshot.souls) && snapshot.souls.length > 0);
  const { digits } = useNumberFormat();
  const state = useSoulAnalysis(snapshot);
  const { report, activeTab, busy, fromCache, error, progress } = state;
  const { openInspect, closeInspect, setUpgradeFilterOpen, setShareOpen, startAnalysis } = state;
  const offenseMode = state.speedModes.offenseMode;

  useEffect(() => {
    updateWorkloadState({ calculatingSouls: busy });
    return () => updateWorkloadState({ calculatingSouls: false });
  }, [busy]);

  /** 带套装与号位筛选跳至游戏资产御魂库并关闭当前弹框。 */
  const handleJumpToSouls = useCallback(
    (target: SoulLibraryJumpTarget): void => {
      closeInspect();
      setUpgradeFilterOpen(false);
      applySoulLibraryJump(account, target, onOpenSection);
    },
    [account, closeInspect, setUpgradeFilterOpen, onOpenSection],
  );

  /** 跳转至御魂计算页微调配装。 */
  const handleJumpToCalculator = useCallback((): void => {
    closeInspect();
    onOpenSection('soul-calculator');
  }, [closeInspect, onOpenSection]);

  const handleOpenUpgrade = useCallback(() => setUpgradeFilterOpen(true), [setUpgradeFilterOpen]);
  const handleCloseUpgrade = useCallback(() => setUpgradeFilterOpen(false), [setUpgradeFilterOpen]);
  const handleOpenShare = useCallback(() => setShareOpen(true), [setShareOpen]);
  const handleCloseShare = useCallback(() => setShareOpen(false), [setShareOpen]);
  const handleInspectSpeed = useCallback(
    (item: SpeedSetResult) => openInspect(adaptSpeedInspect(item, digits, offenseMode)),
    [openInspect, digits, offenseMode],
  );
  const handleInspectPve = useCallback(
    (payload: PveInspectPayload) => openInspect(adaptPveInspect(payload)),
    [openInspect],
  );
  const handleInspectRadar = useCallback(
    (payload: RadarInspectPayload) => openInspect(adaptRadarInspect(payload)),
    [openInspect],
  );
  const handleRecomputePve = useCallback(() => startAnalysis(), [startAnalysis]);
  const pveProgress = useMemo(
    () =>
      progress
        ? {
            phase: 'matrix' as const,
            completed: progress.completed,
            total: progress.total,
            currentLabel: progress.currentLabel,
          }
        : null,
    [progress],
  );

  return (
    <PageFrame
      page={pageDefinitions['soul-analysis']}
      skeleton="dashboard"
      headerVariant="integrated"
      className="soul-analysis-page"
    >
      {!hasSouls || !snapshot ? (
        <EmptyState
          icon="folder"
          title="还没有可分析的御魂数据"
          description="请先前往数据档案读取角色快照，再查看一速御魂、PVE 达标矩阵与御魂雷达。"
          actionLabel="前往数据档案读取"
          onAction={goToReading}
        />
      ) : (
        <div className="sa-root">
          {account.historyView && (
            <NoticeBanner tone="warning">
              正在分析历史快照，所有面板与胚子数据均对应本次读取时间。
            </NoticeBanner>
          )}

          <AnalysisHeaderBar
            activeTab={activeTab}
            onSelectTab={state.setActiveTab}
            hasReport={Boolean(report)}
            busy={busy}
            fromCache={fromCache}
            computedAt={report?.computedAt ?? null}
            isStale={state.isStale}
            onStartAnalysis={startAnalysis}
            upgradeCount={report?.globalUpgradeItems.length ?? 0}
            onOpenUpgrade={handleOpenUpgrade}
            onOpenShare={handleOpenShare}
            dataHealth={report?.dataHealth ?? null}
          />

          {error && (
            <NoticeBanner tone="danger" title="分析未完成：">
              {error}
            </NoticeBanner>
          )}

          {!report ? (
            <AnalysisStartPrompt
              cacheChecked={state.cacheChecked}
              busy={busy}
              onStart={startAnalysis}
            />
          ) : (
            <SoulAnalysisTabContent
              activeTab={activeTab}
              report={report}
              speedModes={state.speedModes}
              onSpeedModesChange={state.patchSpeedModes}
              matrixOptions={state.matrixOptions}
              onMatrixOptionsChange={state.setMatrixOptions}
              busy={busy}
              pveProgress={pveProgress}
              fromCache={fromCache}
              error={error}
              digits={digits}
              onRecomputePve={handleRecomputePve}
              onCancelAnalysis={state.cancelAnalysis}
              onInspectSpeed={handleInspectSpeed}
              onInspectPve={handleInspectPve}
              onInspectRadar={handleInspectRadar}
              onJumpToSouls={handleJumpToSouls}
            />
          )}

          <SoulAnalysisModals
            busy={busy}
            progress={progress}
            onCancelAnalysis={state.cancelAnalysis}
            accountName={snapshot.name}
            capturedAt={snapshot.captured_at}
            report={report}
            inspectTarget={state.inspectTarget}
            inspectAdvice={state.inspectAdvice}
            onCloseInspect={closeInspect}
            upgradeFilterOpen={state.upgradeFilterOpen}
            onCloseUpgrade={handleCloseUpgrade}
            shareOpen={state.shareOpen}
            onCloseShare={handleCloseShare}
            digits={digits}
            onJumpToSouls={handleJumpToSouls}
            onJumpToCalculator={handleJumpToCalculator}
          />
        </div>
      )}
    </PageFrame>
  );
}
