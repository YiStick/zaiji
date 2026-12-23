/** @file 板块三（御魂雷达）组装主视图：整合全局八维、单套装动态多维雷达、专家十一维与三套叠加对比。 */
import { useCallback, useMemo, useState } from 'react';
import { Button } from '@zaiji/ui';
import type { SoulRecord } from '../../../shared/types/account-types';
import type {
  AccountRadarReport,
  RadarAxisId,
  RadarAxisResult,
  SuitRadarReport,
} from '../model/radar-types';
import { buildRadarCompareOverlay } from '../model/radar-solver';
import type { RadarSoulJumpTarget } from './RadarAxisDetail';
import { RadarAxisDetail } from './RadarAxisDetail';
import { RadarGlobalPanel } from './RadarGlobalPanel';
import { RadarSuitList } from './RadarSuitList';
import { RadarSvgChart } from './RadarSvgChart';
import { buildRadarInspectPayload } from './analysis-format';
import type { RadarInspectPayload } from './analysis-format';
import { toRadarChartAxes } from './radar-chart-geometry';
import '../styles/soul-analysis-radar.css';

export type { RadarInspectPayload };

/** 板块三主视图入参。 */
export interface RadarSectionProps {
  /** 账号御魂雷达完整报告。 */
  readonly report: AccountRadarReport;
  /** 数值显示精度（默认 2 位）。 */
  readonly digits?: number;
  /** 跳转到御魂库筛选胚子或套装回调。 */
  readonly onJumpToSouls?: (target: RadarSoulJumpTarget) => void;
  /** 点击查看某雷达顶点对应六件配装回调。 */
  readonly onInspectLoadout?: (payload: RadarInspectPayload) => void;
}

/**
 * 渲染「御魂分析 · 御魂雷达」完整板块。
 * @param props 雷达报告、精度与跨页联动回调。
 * @returns 板块三界面节点。
 */
export function RadarSection({
  report,
  digits = 2,
  onJumpToSouls,
  onInspectLoadout,
}: RadarSectionProps) {
  const defaultSuit =
    report.coreSuits.find((s) => s.formed) ?? report.coreSuits[0] ?? report.allOwnedSuits[0];
  const [showPotential, setShowPotential] = useState(true);
  const [expertMode, setExpertMode] = useState(false);
  const [activeSuitId, setActiveSuitId] = useState(defaultSuit?.suitId ?? '300030');
  const [selectedAxisId, setSelectedAxisId] = useState<RadarAxisId>(
    defaultSuit?.defaultAxisIds[0] ?? 'atk_cdmg',
  );
  const [compareSuitIds, setCompareSuitIds] = useState<string[]>([]);

  const suitMap = useMemo(
    () => new Map([...report.coreSuits, ...report.allOwnedSuits].map((s) => [s.suitId, s])),
    [report],
  );
  const activeSuit = suitMap.get(activeSuitId) ?? defaultSuit;

  /** 切换当前查看套装并同步合法选中轴。 */
  const handleSelectSuit = useCallback(
    (suitId: string) => {
      setActiveSuitId(suitId);
      const next = suitMap.get(suitId);
      if (next && !expertMode) {
        setSelectedAxisId((prev) =>
          next.defaultAxisIds.includes(prev) ? prev : (next.defaultAxisIds[0] ?? 'speed'),
        );
      }
    },
    [suitMap, expertMode],
  );

  /** 从上半区优势/短板定位到指定套装与具体弱维。 */
  const handleLocateSuitAxis = useCallback(
    (suitId: string, axisId: RadarAxisId) => {
      setActiveSuitId(suitId);
      setSelectedAxisId(axisId);
      if (!suitMap.get(suitId)?.defaultAxisIds.includes(axisId)) setExpertMode(true);
    },
    [suitMap],
  );

  /** 勾选或取消叠加对比套装（上限 3 套）。 */
  const handleToggleCompare = useCallback((suitId: string) => {
    setCompareSuitIds((prev) => {
      if (prev.includes(suitId)) return prev.filter((id) => id !== suitId);
      if (prev.length >= 3) return prev;
      return [...prev, suitId];
    });
  }, []);

  const handleTogglePotential = useCallback(() => setShowPotential((prev) => !prev), []);
  const handleSelectAxis = useCallback((id: string) => setSelectedAxisId(id as RadarAxisId), []);
  const handleClearCompare = useCallback(() => setCompareSuitIds([]), []);
  const handleToggleExpert = useCallback(() => setExpertMode((prev) => !prev), []);

  const overlay = useMemo(
    () =>
      compareSuitIds.length >= 2
        ? buildRadarCompareOverlay(report, compareSuitIds, expertMode)
        : null,
    [report, compareSuitIds, expertMode],
  );
  const visibleAxes = useMemo(() => {
    if (!activeSuit) return [];
    if (overlay) {
      return overlay.axisIds
        .map((id) => activeSuit.axes.find((a) => a.axisId === id))
        .filter((x): x is RadarAxisResult => Boolean(x));
    }
    return activeSuit.axes.filter((a) => expertMode || a.enabledByDefault);
  }, [activeSuit, overlay, expertMode]);
  const chartAxes = useMemo(() => toRadarChartAxes(visibleAxes), [visibleAxes]);
  const chartOverlays = useMemo(
    () =>
      overlay?.series.map((s) => ({
        id: s.suitId,
        name: s.suitName,
        scores: overlay.axisIds.map((id) => s.axes[id]?.score ?? null),
      })),
    [overlay],
  );

  /** 组装回调载荷打开通用六件配装详情抽屉。 */
  const handleInspectPieces = useCallback(
    (s: SuitRadarReport, ax: RadarAxisResult, pieces: readonly SoulRecord[]) => {
      if (!onInspectLoadout) return;
      onInspectLoadout(buildRadarInspectPayload(s, ax, pieces, digits));
    },
    [onInspectLoadout, digits],
  );

  if (!activeSuit) return <section className="sa-panel sa-muted">当前快照暂无御魂数据。</section>;
  const activeAxis =
    visibleAxes.find((a) => a.axisId === selectedAxisId) ?? visibleAxes[0] ?? activeSuit.axes[0];

  return (
    <div className="sa-radar-root">
      <RadarGlobalPanel
        report={report}
        showPotential={showPotential}
        onTogglePotential={handleTogglePotential}
        onLocateSuitAxis={handleLocateSuitAxis}
        digits={digits}
      />
      <section className="sa-panel sa-radar-col">
        <div className="sa-toolbar-row">
          <div>
            <h3>分套装动态多维雷达 · {activeSuit.suitName}</h3>
            <div className="sa-muted">
              六星 +15 共 <span className="sa-num">{activeSuit.totalSixStar15}</span> 件 · 0~14
              级胚子 <span className="sa-num">{activeSuit.embryoCount}</span> 件
            </div>
          </div>
          <div className="sa-pill-row">
            {compareSuitIds.length > 0 && (
              <Button size="sm" variant="secondary" onClick={handleClearCompare}>
                清空对比 ({compareSuitIds.length})
              </Button>
            )}
            <Button
              size="sm"
              variant={expertMode ? 'primary' : 'secondary'}
              onClick={handleToggleExpert}
            >
              {expertMode ? '专家模式：全部 11 维' : '动态有效轴（切全 11 维）'}
            </Button>
          </div>
        </div>
        <div className="sa-radar-workbench">
          <RadarSuitList
            coreSuits={report.coreSuits}
            allOwnedSuits={report.allOwnedSuits}
            activeSuitId={activeSuit.suitId}
            compareSuitIds={compareSuitIds}
            onSelectSuit={handleSelectSuit}
            onToggleCompare={handleToggleCompare}
          />
          <RadarSvgChart
            axes={chartAxes}
            overlays={chartOverlays}
            selectedAxisId={activeAxis.axisId}
            showPotential={showPotential}
            onSelectAxis={handleSelectAxis}
            ariaLabel={`${activeSuit.suitName}多维雷达图`}
          />
          <RadarAxisDetail
            suit={activeSuit}
            axis={activeAxis}
            digits={digits}
            onInspectPieces={onInspectLoadout ? handleInspectPieces : undefined}
            onJumpToSouls={onJumpToSouls}
          />
        </div>
      </section>
    </div>
  );
}
