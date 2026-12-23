/** @file 板块三上半区：账号全局八维雷达图、练度画像标签与优势/短板 Top3 定位面板。 */
import { memo, useCallback, useMemo, useState } from 'react';
import { Button } from '@zaiji/ui';
import { formatDisplayNumber } from '../../../shared/number-format';
import type {
  AccountRadarReport,
  GlobalRadarAxisId,
  RadarAxisId,
  RadarHighlightItem,
} from '../model/radar-types';
import { RadarSvgChart } from './RadarSvgChart';
import { toRadarChartAxes } from './radar-chart-geometry';

/** 全局面板入参。 */
export interface RadarGlobalPanelProps {
  /** 账号完整御魂雷达报告。 */
  readonly report: AccountRadarReport;
  /** 是否开启 0~14 级胚子潜力虚线外圈。 */
  readonly showPotential: boolean;
  /** 切换潜力外圈显示状态。 */
  readonly onTogglePotential: () => void;
  /** 点击优势/短板条目定位到下方具体套装与雷达轴。 */
  readonly onLocateSuitAxis: (suitId: string, axisId: RadarAxisId) => void;
  /** 数值显示精度。 */
  readonly digits?: number;
}

/** 渲染单组 Top3 亮点/短板列表，确保优势与短板均带语义状态与可点击定位。 */
function renderHighlightList(
  items: readonly RadarHighlightItem[],
  tone: 'success' | 'danger',
  emptyText: string,
  onLocateSuitAxis: (suitId: string, axisId: RadarAxisId) => void,
) {
  if (items.length === 0) return <div className="sa-muted">{emptyText}</div>;
  return items.map((item) => (
    <Button
      key={`${item.suitId ?? 'global'}-${item.axisId}`}
      size="auto"
      variant="ghost"
      className="sa-radar-hl-btn"
      onClick={() => {
        if (item.suitId) onLocateSuitAxis(item.suitId, item.axisId as RadarAxisId);
      }}
    >
      <span>
        <strong>{item.suitName}</strong> · {item.axisLabel}
      </span>
      <span className={`sa-stamp sa-stamp--${tone} sa-num`}>
        {formatDisplayNumber(item.rawValue, 1)}
        {item.unit} · {item.score > 100 ? '100+' : formatDisplayNumber(item.score, 0)}分
      </span>
    </Button>
  ));
}

/**
 * 渲染账号全局八维能力雷达与优劣势诊断上半区。
 * @param props 雷达报告、潜力开关与定位回调。
 * @returns 上半区面板节点。
 */
export const RadarGlobalPanel = memo(function RadarGlobalPanel({
  report,
  showPotential,
  onTogglePotential,
  onLocateSuitAxis,
  digits = 2,
}: RadarGlobalPanelProps) {
  /** selectedGlobalId 追踪当前查看的全局顶点，默认选中散件极速。 */
  const [selectedGlobalId, setSelectedGlobalId] = useState<GlobalRadarAxisId>('raw_speed');
  const activeGlobal =
    report.globalAxes.find((axis) => axis.axisId === selectedGlobalId) ?? report.globalAxes[0];
  const chartAxes = useMemo(() => toRadarChartAxes(report.globalAxes), [report.globalAxes]);
  const handleSelectGlobal = useCallback((id: string) => {
    setSelectedGlobalId(id as GlobalRadarAxisId);
  }, []);

  return (
    <section className="sa-panel sa-radar-col">
      <div className="sa-toolbar-row">
        <div>
          <h3>账号全局八维能力雷达</h3>
          <div className="sa-muted">
            规则 {report.ruleVersion} · 六星 +15 成品{' '}
            <span className="sa-num">{report.sixStar15Count}</span> 件 · 0~14 级胚子{' '}
            <span className="sa-num">{report.embryo0to14Count}</span> 件
          </div>
        </div>
        <div className="sa-pill-row">
          {report.excludedAssistCount > 0 && (
            <span className="sa-stamp sa-stamp--info">
              已排除助势 {report.excludedAssistCount} 件
            </span>
          )}
          {report.missingRattrCount > 0 && (
            <span className="sa-stamp sa-stamp--warning">
              缺强化记录 {report.missingRattrCount} 件
            </span>
          )}
          <Button
            size="sm"
            variant={showPotential ? 'primary' : 'secondary'}
            onClick={onTogglePotential}
          >
            {showPotential ? '隐藏胚子潜力外圈' : '显示胚子潜力外圈'}
          </Button>
        </div>
      </div>

      <div className="sa-radar-global-grid">
        <div className="sa-radar-col">
          <RadarSvgChart
            axes={chartAxes}
            selectedAxisId={selectedGlobalId}
            showPotential={showPotential}
            onSelectAxis={handleSelectGlobal}
            ariaLabel="账号全局八维能力雷达图"
          />
          {activeGlobal && (
            <div className="sa-subcard sa-toolbar-row">
              <div>
                <strong>{activeGlobal.label}</strong>
                <div className="sa-muted">{activeGlobal.anchors.formulaNote}</div>
              </div>
              <div className="sa-num">
                {activeGlobal.status === 'ok' && activeGlobal.rawValue !== null ? (
                  <strong>
                    {formatDisplayNumber(activeGlobal.rawValue, digits)}
                    {activeGlobal.unit}
                  </strong>
                ) : (
                  <span className="sa-muted">{activeGlobal.statusReason ?? '暂不可评'}</span>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="sa-radar-col">
          <div className="sa-subcard sa-radar-col">
            <strong>账号练度画像</strong>
            <div className="sa-pill-row">
              {report.profileTags.map((tag) => (
                <span key={tag} className="sa-stamp sa-stamp--info">
                  {tag}
                </span>
              ))}
            </div>
          </div>

          <div className="sa-subcard sa-radar-hl-list">
            <strong>优势 Top3（点击定位下方套装）</strong>
            {renderHighlightList(
              report.strengths,
              'success',
              '暂无已成型的优势维度',
              onLocateSuitAxis,
            )}
          </div>

          <div className="sa-subcard sa-radar-hl-list">
            <strong>短板 Top3（已自动排除未成套与缺记录）</strong>
            {renderHighlightList(
              report.weaknesses,
              'danger',
              '暂无可归因的成型短板',
              onLocateSuitAxis,
            )}
          </div>
        </div>
      </div>
    </section>
  );
});
