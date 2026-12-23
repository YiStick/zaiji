/** @file 统一承载「御魂分析」页的进度弹框、配装详情抽屉、一键提升筛选与分享摘要弹窗。 */
import type { FullSoulAnalysisSnapshot } from '../services/full-analysis-types';
import type { FullAnalysisProgress } from '../services/full-analysis-types';
import type { InspectLoadoutTarget } from '../hooks/useSoulAnalysisTypes';
import type { UpgradeAdvice } from '../model/upgrade-advisor-types';
import { AnalysisProgressModal } from './AnalysisProgressModal';
import { GlobalUpgradeModal } from './GlobalUpgradeModal';
import type { SoulLibraryJumpTarget } from './LoadoutDetailDrawer';
import { LoadoutDetailDrawer } from './LoadoutDetailDrawer';
import { ShareSummaryModal } from './ShareSummaryModal';

/** 「御魂分析」弹窗组入参。 */
export interface SoulAnalysisModalsProps {
  /** 是否正在后台执行全板块分析及实时进度。 */
  readonly busy: boolean;
  readonly progress: FullAnalysisProgress | null;
  readonly onCancelAnalysis: () => void;
  /** 当前角色快照名称与采集时间（供分享摘要使用）。 */
  readonly accountName?: string | null;
  readonly capturedAt?: string | null;
  /** 最新完整分析报告快照。 */
  readonly report: FullSoulAnalysisSnapshot | null;
  /** 当前打开的配装详情载荷与对应短板诊断建议。 */
  readonly inspectTarget: InspectLoadoutTarget | null;
  readonly inspectAdvice: UpgradeAdvice | null;
  readonly onCloseInspect: () => void;
  /** 一键提升筛选与分享摘要弹窗开关。 */
  readonly upgradeFilterOpen: boolean;
  readonly onCloseUpgrade: () => void;
  readonly shareOpen: boolean;
  readonly onCloseShare: () => void;
  /** 数值显示精度与跨页跳转回调。 */
  readonly digits: number;
  readonly onJumpToSouls: (target: SoulLibraryJumpTarget) => void;
  readonly onJumpToCalculator: () => void;
}

/**
 * 集中挂载御魂分析页的四个模态弹窗，保持主页面职责清晰。
 * @param props 弹窗显隐、进度与回调集合。
 * @returns 弹窗节点集合。
 */
export function SoulAnalysisModals({
  busy,
  progress,
  onCancelAnalysis,
  accountName,
  capturedAt,
  report,
  inspectTarget,
  inspectAdvice,
  onCloseInspect,
  upgradeFilterOpen,
  onCloseUpgrade,
  shareOpen,
  onCloseShare,
  digits,
  onJumpToSouls,
  onJumpToCalculator,
}: SoulAnalysisModalsProps) {
  return (
    <>
      <AnalysisProgressModal open={busy} progress={progress} onCancel={onCancelAnalysis} />

      {inspectTarget && (
        <LoadoutDetailDrawer
          open
          title={inspectTarget.title}
          metricSummary={inspectTarget.metricSummary}
          statusText={inspectTarget.statusText}
          statusTone={inspectTarget.statusTone}
          note={inspectTarget.note}
          pieces={inspectTarget.pieces}
          advice={inspectAdvice}
          initialMode={inspectTarget.initialMode}
          digits={digits}
          onClose={onCloseInspect}
          onJumpToSouls={onJumpToSouls}
          onJumpToCalculator={onJumpToCalculator}
        />
      )}

      {upgradeFilterOpen && report && (
        <GlobalUpgradeModal
          open
          buckets={report.globalUpgradeBuckets}
          onClose={onCloseUpgrade}
          onJumpToSouls={onJumpToSouls}
        />
      )}

      {shareOpen && report && (
        <ShareSummaryModal
          open
          onClose={onCloseShare}
          accountName={accountName}
          capturedAt={capturedAt}
          speedReport={report.speedReport}
          pveResult={report.pveResult}
          radarReport={report.radarReport}
          digits={digits}
        />
      )}
    </>
  );
}
