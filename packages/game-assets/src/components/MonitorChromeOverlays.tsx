/** @file MonitorLayoutCanvas 装饰与辅助参考层：8×8 虚线背景网格、均分列参考虚线及显示器硬件外观壳体。 */
import type { ReactNode } from "react";

/** 工作区 8×8 等分虚线网格百分比刻度（7 条内部分割线）。 */
const GRID_TICKS = [12.5, 25, 37.5, 50, 62.5, 75, 87.5] as const;

/** 渲染工作区 8×8 柔和虚线背景网格（非缩放 1px 虚线，适配任意分辨率与 DPI）。 */
export function MonitorGridBackdrop() {
  return (
    <svg
      className="z-monitor-grid-overlay"
      aria-hidden="true"
      focusable="false"
    >
      {GRID_TICKS.map((pct) => (
        <line
          key={`v-${pct}`}
          x1={`${pct}%`}
          y1="0%"
          x2={`${pct}%`}
          y2="100%"
          stroke="currentColor"
          strokeWidth={1}
          strokeDasharray="3 3"
          vectorEffect="non-scaling-stroke"
        />
      ))}
      {GRID_TICKS.map((pct) => (
        <line
          key={`h-${pct}`}
          x1="0%"
          y1={`${pct}%`}
          x2="100%"
          y2={`${pct}%`}
          stroke="currentColor"
          strokeWidth={1}
          strokeDasharray="3 3"
          vectorEffect="non-scaling-stroke"
        />
      ))}
    </svg>
  );
}

/** 渲染工作区均分列参考虚线与底层列序水印（仅 guideColumns >= 2 时显示）。 */
export function MonitorGuideColumns({
  guideColumns,
}: {
  readonly guideColumns?: number;
}) {
  if (guideColumns == null || guideColumns <= 1) return null;
  const colWidthPct = 100 / guideColumns;
  return (
    <>
      {Array.from({ length: guideColumns }, (_, idx) => (
        <span
          key={`col-label-${idx + 1}`}
          className="z-monitor-guide-col-label z-num"
          aria-hidden="true"
          style={{
            left: `${idx * colWidthPct}%`,
            width: `${colWidthPct}%`,
          }}
        >
          列 {idx + 1}
        </span>
      ))}
      {Array.from({ length: guideColumns - 1 }, (_, idx) => (
        <div
          key={`guide-${idx + 1}`}
          className="z-monitor-guide-col"
          data-monitor-guide-col={idx + 1}
          aria-hidden="true"
          style={{ left: `${((idx + 1) / guideColumns) * 100}%` }}
        />
      ))}
    </>
  );
}

/** 可选包裹真实显示器外观外壳（窄边框与底座支架，内屏严守直角）。 */
export function MonitorHardwareShell({
  showBezel,
  children,
}: {
  readonly showBezel: boolean;
  readonly children: ReactNode;
}) {
  if (!showBezel) return <>{children}</>;
  return (
    <div className="z-monitor-hardware" data-monitor-hardware="true">
      <div className="z-monitor-bezel" data-monitor-bezel="true">
        {children}
      </div>
      <div
        className="z-monitor-stand"
        data-monitor-stand="true"
        aria-hidden="true"
      />
    </div>
  );
}
