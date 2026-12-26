/** @file SVG 雷达图纯几何坐标计算与轴数据结构转换辅助模块。 */
import type { RadarAxisStatus } from '../model/radar-types';

/** 雷达图单个顶点数据。 */
export interface RadarChartAxisItem {
  /** 顶点唯一标识、中文标签、当前实线刻度、潜力刻度、状态与超标杆标记。 */
  readonly id: string;
  readonly label: string;
  readonly score: number | null;
  readonly potentialScore?: number | null;
  readonly status: RadarAxisStatus;
  readonly exceededTop?: boolean;
}

/** 叠加对比多边形系列数据（最多 3 条）。 */
export interface RadarOverlaySeries {
  readonly id: string;
  readonly name: string;
  readonly scores: ReadonlyArray<number | null>;
}

/** 预计算完成的 SVG 雷达图几何路径与顶点坐标集合。 */
export interface RadarChartGeometry {
  readonly gridRings: ReadonlyArray<{ readonly level: number; readonly points: string }>;
  readonly spokes: ReadonlyArray<{ readonly id: string; readonly outer: { x: number; y: number } }>;
  readonly basePoints: string;
  readonly potentialPoints: string | null;
  readonly overlayPolygons: ReadonlyArray<{
    readonly id: string;
    readonly idx: number;
    readonly points: string;
  }> | null;
  readonly vertices: ReadonlyArray<{
    readonly axis: RadarChartAxisItem;
    readonly pt: { x: number; y: number };
    readonly lbl: { x: number; y: number };
  }>;
}

/** SVG 画布中心与最大半径配置（预留 108 刻度给超标杆 100+ 外凸表现）。 */
export const RADAR_CX = 180;
export const RADAR_CY = 170;
const MAX_R = 112;
const SCALE_CAP = 108;
const GRID_LEVELS = [25, 60, 85, 100] as const;

/** 计算指定顶点在未钳制比例刻度下的纯几何 SVG 极坐标（供外圈标签半径定位使用）。 */
function polarPointAtScale(
  index: number,
  total: number,
  scaleValue: number,
): { x: number; y: number } {
  const angle = -Math.PI / 2 + (index * 2 * Math.PI) / total;
  const radius = (scaleValue / SCALE_CAP) * MAX_R;
  return { x: RADAR_CX + Math.cos(angle) * radius, y: RADAR_CY + Math.sin(angle) * radius };
}

/** 计算指定顶点在给定数据刻度（钳制在 [0, SCALE_CAP]）下的 SVG 坐标。@param index 序号。@param total 总数。@param score 刻度。@returns 坐标点。 */
function polarPoint(index: number, total: number, score: number): { x: number; y: number } {
  return polarPointAtScale(index, total, Math.max(0, Math.min(SCALE_CAP, score)));
}

/** 将刻度数组拼接为 SVG polygon points 属性字符串。 */
function buildPolygonPoints(scores: ReadonlyArray<number | null>, total: number): string {
  return scores
    .map((score, idx) => {
      const pt = polarPoint(idx, total, score ?? 0);
      return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
    })
    .join(' ');
}

/** 根据标签位置决定文本水平对齐方式，避免左右截断。 */
export function labelAnchor(x: number): 'start' | 'middle' | 'end' {
  if (x > RADAR_CX + 14) return 'start';
  if (x < RADAR_CX - 14) return 'end';
  return 'middle';
}

/**
 * 一次性预计算雷达图的网格环、射线、多边形路径与顶点坐标，供 `RadarSvgChart` 缓存复用。
 * @param axes 顶点数组。
 * @param overlays 可选叠加对比系列。
 * @param showPotential 是否展示潜力虚线外圈。
 * @returns 几何坐标结构，有效维度不足 3 项时返回 null。
 */
export function computeRadarGeometry(
  axes: readonly RadarChartAxisItem[],
  overlays: readonly RadarOverlaySeries[] | undefined,
  showPotential: boolean,
): RadarChartGeometry | null {
  const count = axes.length;
  if (count < 3) return null;
  const isCompare = Boolean(overlays && overlays.length >= 2);
  const gridRings = GRID_LEVELS.map((level) => ({
    level,
    points: buildPolygonPoints(Array<number>(count).fill(level), count),
  }));
  const spokes = axes.map((axis, idx) => ({ id: axis.id, outer: polarPoint(idx, count, 100) }));
  const basePoints = buildPolygonPoints(
    axes.map((a) => a.score),
    count,
  );
  const hasPotentialLift =
    !isCompare &&
    showPotential &&
    axes.some((a) => a.score !== null && (a.potentialScore ?? a.score) > a.score);
  const potentialPoints = hasPotentialLift
    ? buildPolygonPoints(
        axes.map((a) => a.potentialScore ?? a.score),
        count,
      )
    : null;
  const overlayPolygons =
    isCompare && overlays
      ? overlays.slice(0, 3).map((series, idx) => ({
          id: series.id,
          idx,
          points: buildPolygonPoints(series.scores, count),
        }))
      : null;
  const vertices = axes.map((axis, idx) => ({
    axis,
    pt: polarPoint(idx, count, axis.score ?? 0),
    lbl: polarPointAtScale(idx, count, 121),
  }));
  return { gridRings, spokes, basePoints, potentialPoints, overlayPolygons, vertices };
}

/** 将全局轴或单套装轴列表映射为 `RadarSvgChart` 所需的精简顶点结构。 */
export function toRadarChartAxes<
  T extends {
    readonly axisId: string;
    readonly label: string;
    readonly score: number | null;
    readonly potentialScore: number | null;
    readonly status: RadarAxisStatus;
    readonly exceededTop: boolean;
  },
>(axes: readonly T[]): RadarChartAxisItem[] {
  return axes.map((axis) => ({
    id: axis.axisId,
    label: axis.label,
    score: axis.score,
    potentialScore: axis.potentialScore,
    status: axis.status,
    exceededTop: axis.exceededTop,
  }));
}
