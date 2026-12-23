/** @file 纯内联 SVG 多边形雷达图组件：支持透明达标虚线、胚子潜力外圈、最多三套叠加与顶点点击。 */
import { memo, useCallback, useMemo } from 'react';
import type { KeyboardEvent } from 'react';
import type { RadarChartAxisItem, RadarOverlaySeries } from './radar-chart-geometry';
import { computeRadarGeometry, labelAnchor, RADAR_CX, RADAR_CY } from './radar-chart-geometry';
import '../styles/soul-analysis-radar-chart.css';

export type { RadarChartAxisItem, RadarOverlaySeries };

/** SVG 雷达图入参。 */
export interface RadarSvgChartProps {
  /** 雷达各顶点定义与当前刻度。 */
  readonly axes: readonly RadarChartAxisItem[];
  /** 可选多套装叠加系列（传入 ≥2 条时启用对比模式）。 */
  readonly overlays?: readonly RadarOverlaySeries[];
  /** 当前选中的顶点标识。 */
  readonly selectedAxisId?: string | null;
  /** 是否显示 0~14 级胚子潜力虚线外圈（仅单系列时展示）。 */
  readonly showPotential?: boolean;
  /** 点击或键盘激活顶点回调。 */
  readonly onSelectAxis?: (axisId: string) => void;
  /** 无障碍图标题。 */
  readonly ariaLabel?: string;
}

/**
 * 渲染纯内联 SVG 多边形雷达图，自动适配崽记三套主题色并缓存多边形几何坐标。
 * @param props 顶点数据、叠加系列与交互回调。
 * @returns 雷达图及图例节点。
 */
export const RadarSvgChart = memo(function RadarSvgChart({
  axes,
  overlays,
  selectedAxisId,
  showPotential = true,
  onSelectAxis,
  ariaLabel = '御魂能力雷达图',
}: RadarSvgChartProps) {
  const isCompare = Boolean(overlays && overlays.length >= 2);
  const geometry = useMemo(
    () => computeRadarGeometry(axes, overlays, showPotential),
    [axes, overlays, showPotential],
  );

  /** 处理键盘回车或空格选中顶点。 */
  const handleVertexKey = useCallback(
    (event: KeyboardEvent<SVGGElement>, axisId: string) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        onSelectAxis?.(axisId);
      }
    },
    [onSelectAxis],
  );

  if (!geometry) {
    return <div className="sa-muted">当前有效维度不足三项，请开启专家模式查看全维。</div>;
  }

  return (
    <div className="sa-radar-svg-wrap">
      <svg className="sa-radar-svg" viewBox="0 0 360 340" role="img" aria-label={ariaLabel}>
        {geometry.gridRings.map((ring) => (
          <polygon
            key={ring.level}
            className={ring.level === 60 ? 'sa-radar-pass-ring' : 'sa-radar-grid-ring'}
            points={ring.points}
          />
        ))}
        {geometry.spokes.map((spoke) => (
          <line
            key={`spoke-${spoke.id}`}
            className="sa-radar-spoke"
            x1={RADAR_CX}
            y1={RADAR_CY}
            x2={spoke.outer.x.toFixed(1)}
            y2={spoke.outer.y.toFixed(1)}
          />
        ))}
        {geometry.potentialPoints && (
          <polygon className="sa-radar-poly-potential" points={geometry.potentialPoints} />
        )}
        {geometry.overlayPolygons ? (
          geometry.overlayPolygons.map((poly) => (
            <polygon key={poly.id} className={`sa-radar-poly-${poly.idx}`} points={poly.points} />
          ))
        ) : (
          <polygon className="sa-radar-poly-0" points={geometry.basePoints} />
        )}
        {geometry.vertices.map(({ axis, pt, lbl }) => {
          const isMuted = axis.status !== 'ok';
          const isSelected = axis.id === selectedAxisId;
          let dotClass = 'sa-radar-vertex-dot';
          if (isMuted) dotClass = 'sa-radar-vertex-dot is-muted';
          else if (isSelected) dotClass = 'sa-radar-vertex-dot is-selected';
          let lblClass = 'sa-radar-vertex-label';
          if (isMuted) lblClass = 'sa-radar-vertex-label is-muted';
          else if (isSelected) lblClass = 'sa-radar-vertex-label is-selected';
          const suffix = axis.exceededTop ? ' 100+' : '';
          return (
            <g
              key={axis.id}
              className="sa-radar-vertex"
              role="button"
              tabIndex={0}
              aria-label={`${axis.label}${isMuted ? '（暂不可评）' : ''}`}
              onClick={() => onSelectAxis?.(axis.id)}
              onKeyDown={(event) => handleVertexKey(event, axis.id)}
            >
              <circle cx={pt.x} cy={pt.y} r={isSelected ? 5.5 : 4} className={dotClass} />
              <text
                x={lbl.x}
                y={lbl.y}
                textAnchor={labelAnchor(lbl.x)}
                dominantBaseline="middle"
                className={lblClass}
              >
                {axis.label}
                {suffix}
              </text>
            </g>
          );
        })}
      </svg>
      <div className="sa-radar-legend">
        {isCompare && overlays ? (
          overlays.slice(0, 3).map((series, idx) => (
            <span key={series.id}>
              <i className={`sa-radar-swatch sa-radar-swatch--${idx === 0 ? 'main' : `s${idx}`}`} />
              {series.name}
            </span>
          ))
        ) : (
          <>
            <span>
              <i className="sa-radar-swatch sa-radar-swatch--main" />
              当前 +15 成品
            </span>
            {showPotential && (
              <span>
                <i className="sa-radar-swatch sa-radar-swatch--potential" />
                0~14 级胚子潜力
              </span>
            )}
          </>
        )}
        <span>
          <i className="sa-radar-swatch sa-radar-swatch--pass" />
          达标线 (60)
        </span>
      </div>
    </div>
  );
});
