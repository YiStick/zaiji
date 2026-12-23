/** @file MonitorLayoutCanvas 四向等比任务栏与系统保留带：按真实物理占比绘制且绝不反侵入工作区。 */
import type { CSSProperties } from "react";
import type { MonitorWorkArea } from "./monitor-layout-types.ts";

/** 系统任务栏或保留带停靠方向。 */
export type TaskbarEdge = "top" | "bottom" | "left" | "right";

/** 单条按真实显示器比例计算的任务栏保留带几何描述。 */
export interface TaskbarBandGeometry {
  /** 停靠方向（顶部、底部、左侧或右侧）。 */
  readonly edge: TaskbarEdge;
  /** 该侧系统保留的物理/逻辑像素厚度。 */
  readonly px: number;
  /** 该侧在整块显示器画布中的百分比厚度。 */
  readonly sizePct: number;
  /** 垂直保留带（左/右）避让顶部保留带的百分比起点。 */
  readonly topPct: number;
  /** 垂直保留带（左/右）避让底部保留带的百分比终点。 */
  readonly bottomPct: number;
}

/** 停靠方向中文名称映射。 */
const TASKBAR_EDGE_LABEL: Record<TaskbarEdge, string> = {
  top: "顶部",
  bottom: "底部",
  left: "左侧",
  right: "右侧",
};

/** 将百分比保留 3 位小数，消除浮点尾差。 */
function roundBandPct(value: number): number {
  return Number(value.toFixed(3));
}

/** 校验正数屏幕维度，非法或非正时回退至工作区外边界。 */
function resolvePositiveSpan(
  value: number | undefined,
  fallback: number,
): number {
  return value !== undefined && Number.isFinite(value) && value > 0
    ? value
    : fallback;
}

/** 独立计算四向（顶部/底部/左侧/右侧）任务栏保留带的真实等比几何，各带与工作区严格互斥。
 * @param screenWidth 显示器完整宽度（像素），缺省时回退至工作区右边界。
 * @param screenHeight 显示器完整高度（像素）。
 * @param workArea 相对显示器左上角的可用工作区矩形。
 * @returns 所有非零保留带数组（支持上下或左右同时存在）。
 */
export function resolveTaskbarBands(
  screenWidth: number | undefined,
  screenHeight: number,
  workArea: MonitorWorkArea,
): TaskbarBandGeometry[] {
  const safeW = resolvePositiveSpan(screenWidth, workArea.x + workArea.width);
  const safeH = resolvePositiveSpan(screenHeight, workArea.y + workArea.height);
  if (safeW <= 0 || safeH <= 0) return [];
  const topPx = Math.max(0, workArea.y);
  const bottomPx = Math.max(0, safeH - (workArea.y + workArea.height));
  const leftPx = Math.max(0, workArea.x);
  const rightPx = Math.max(0, safeW - (workArea.x + workArea.width));
  const topPct = roundBandPct((topPx / safeH) * 100);
  const bottomPct = roundBandPct((bottomPx / safeH) * 100);
  const bands: TaskbarBandGeometry[] = [];
  if (topPx > 0) {
    bands.push({
      edge: "top",
      px: topPx,
      sizePct: topPct,
      topPct: 0,
      bottomPct: 0,
    });
  }
  if (bottomPx > 0) {
    bands.push({
      edge: "bottom",
      px: bottomPx,
      sizePct: bottomPct,
      topPct: 0,
      bottomPct: 0,
    });
  }
  if (leftPx > 0) {
    bands.push({
      edge: "left",
      px: leftPx,
      sizePct: roundBandPct((leftPx / safeW) * 100),
      topPct,
      bottomPct,
    });
  }
  if (rightPx > 0) {
    bands.push({
      edge: "right",
      px: rightPx,
      sizePct: roundBandPct((rightPx / safeW) * 100),
      topPct,
      bottomPct,
    });
  }
  return bands;
}

/** 汇总四向任务栏保留带为顶栏可读摘要（如「任务栏避让 底部 72px」），无保留带时返回空串。 */
export function formatTaskbarReservedSummary(
  screenWidth: number | undefined,
  screenHeight: number,
  workArea: MonitorWorkArea,
): string {
  const bands = resolveTaskbarBands(screenWidth, screenHeight, workArea);
  if (bands.length === 0) return "";
  const parts = bands.map(
    (band) => `${TASKBAR_EDGE_LABEL[band.edge]} ${band.px}px`,
  );
  return `任务栏避让 ${parts.join(" · ")}`;
}

/** 根据保留带方向与真实占比生成绝对定位内联样式（零最小高度撑破）。 */
function buildBandStyle(band: TaskbarBandGeometry): CSSProperties {
  if (band.edge === "top") {
    return { top: 0, height: `${band.sizePct}%` };
  }
  if (band.edge === "bottom") {
    return { bottom: 0, height: `${band.sizePct}%` };
  }
  return {
    top: `${band.topPct}%`,
    bottom: `${band.bottomPct}%`,
    width: `${band.sizePct}%`,
    ...(band.edge === "left" ? { left: 0 } : { right: 0 }),
  };
}

/** 渲染真实比例 Windows 任务栏安全避让区标注带（支持顶部、底部、左侧、右侧及多边并存）。 */
export function MonitorTaskbarBand({
  screenWidth,
  screenHeight,
  workArea,
  compact,
}: {
  /** 可选显示器完整宽度（像素），传入后支持左/右停靠任务栏计算。 */
  readonly screenWidth?: number;
  /** 显示器完整高度（像素）。 */
  readonly screenHeight: number;
  /** 相对显示器左上角的可用工作区矩形。 */
  readonly workArea: MonitorWorkArea;
  /** 是否使用紧凑文案。 */
  readonly compact: boolean;
}) {
  const bands = resolveTaskbarBands(screenWidth, screenHeight, workArea);
  if (bands.length === 0) return null;
  return (
    <>
      {bands.map((band) => {
        const label = compact
          ? `任务栏避让区（${band.px}px）`
          : `Windows 任务栏安全避让区（${band.px}px）`;
        const fullLabel = `${TASKBAR_EDGE_LABEL[band.edge]}${label}`;
        return (
          <div
            key={`taskbar-${band.edge}`}
            className="z-monitor-taskbar-band z-num"
            data-taskbar-band="true"
            data-taskbar-edge={band.edge}
            data-taskbar-px={band.px}
            title={fullLabel}
            aria-label={fullLabel}
            style={buildBandStyle(band)}
          >
            <span className="z-monitor-taskbar-band-label">{label}</span>
          </div>
        );
      })}
    </>
  );
}
