/** @file 扇形/径向菜单几何算法：全套扇叶布局计算与零盲区极坐标命中检测。 */
import {
  describeAnnularSector,
  resolveAdaptiveFanArc,
} from "./fan-menu-arc.ts";
import type {
  FanBladeGeometry,
  FanLayoutResult,
  FanMenuItem,
  FanMenuSpread,
} from "./fan-menu-types.ts";

export { describeAnnularSector, resolveAdaptiveFanArc };
export type { FanBladeGeometry, FanLayoutResult, FanMenuItem, FanMenuSpread };

/** 扇面舞台边界矩形（兼容 DOMRect 最小子集）。 */
export interface FanStageRect {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
/** 扇叶间隙与外缘微移吸附的最大允许角距（度），覆盖全环 2.4° 缝隙同时避免折扇空白对侧误触。 */
const MAX_GAP_SNAP_DEG = 8;

/** 将任意角度差归一化到 (-180, 180] 区间。 */
function normalizeSignedDeg(deg: number): number {
  const wrapped = ((((deg + 180) % 360) + 360) % 360) - 180;
  return wrapped === -180 ? 180 : wrapped;
}

/** 计算全套扇叶切片路径、质心偏移与防越界视口中心坐标。 */
export function computeFanLayout(params: {
  readonly anchorPoint: { readonly x: number; readonly y: number };
  readonly viewportWidth: number;
  readonly viewportHeight: number;
  readonly count: number;
  readonly spread?: FanMenuSpread;
  readonly radiusPx?: number;
}): FanLayoutResult {
  const outerR = Math.max(88, params.radiusPx ?? 128);
  const innerR = 40;
  const diameterPx = outerR * 2 + 24;
  const half = diameterPx / 2;
  const vw = Math.max(diameterPx + 12, params.viewportWidth);
  const vh = Math.max(diameterPx + 12, params.viewportHeight);

  const centerX = Math.min(
    vw - half - 6,
    Math.max(half + 6, params.anchorPoint.x),
  );
  const centerY = Math.min(
    vh - half - 6,
    Math.max(half + 6, params.anchorPoint.y),
  );
  const n = Math.max(0, params.count);
  if (n === 0) {
    return {
      diameterPx,
      centerX,
      centerY,
      innerRadiusPx: innerR,
      outerRadiusPx: outerR,
      blades: [],
    };
  }

  const useRing = params.spread === "ring" || n >= 8;
  const nodeR = innerR + (outerR - innerR) * 0.56;
  const gapDeg = 2.4;

  const chordWidthFor = (sliceSpanDeg: number): number => {
    const halfRad = Math.min(
      Math.PI / 3,
      (sliceSpanDeg - gapDeg) * 0.5 * DEG_TO_RAD,
    );
    const chord = 2 * nodeR * Math.sin(Math.max(0.18, halfRad));
    return Math.max(54, Math.min(92, Math.floor(chord - 6)));
  };

  if (useRing) {
    const step = 360 / n;
    const maxWidthPx = chordWidthFor(step);
    const blades = Array.from({ length: n }, (_, idx) => {
      const midDeg = -90 + idx * step;
      const sDeg = midDeg - step / 2 + gapDeg / 2;
      const eDeg = midDeg + step / 2 - gapDeg / 2;
      return {
        startDeg: sDeg,
        endDeg: eDeg,
        midDeg,
        dx: Number((nodeR * Math.cos(midDeg * DEG_TO_RAD)).toFixed(2)),
        dy: Number((nodeR * Math.sin(midDeg * DEG_TO_RAD)).toFixed(2)),
        maxWidthPx,
        sectorPath: describeAnnularSector(
          half,
          half,
          innerR,
          outerR,
          sDeg,
          eDeg,
        ),
      };
    });
    return {
      diameterPx,
      centerX,
      centerY,
      innerRadiusPx: innerR,
      outerRadiusPx: outerR,
      blades,
    };
  }

  const { bisectorDeg, maxSpanDeg } = resolveAdaptiveFanArc(
    params.anchorPoint.x,
    params.anchorPoint.y,
    vw,
    vh,
    outerR + 40,
  );
  const totalSpan = n === 1 ? 48 : Math.min(maxSpanDeg, Math.max(84, n * 36));
  const sliceSpan = totalSpan / n;
  const maxWidthPx = chordWidthFor(sliceSpan);
  const arcStart = bisectorDeg - totalSpan / 2;

  const blades = Array.from({ length: n }, (_, idx) => {
    const sDeg = arcStart + idx * sliceSpan + gapDeg / 2;
    const eDeg = arcStart + (idx + 1) * sliceSpan - gapDeg / 2;
    const midDeg = (sDeg + eDeg) / 2;
    return {
      startDeg: sDeg,
      endDeg: eDeg,
      midDeg,
      dx: Number((nodeR * Math.cos(midDeg * DEG_TO_RAD)).toFixed(2)),
      dy: Number((nodeR * Math.sin(midDeg * DEG_TO_RAD)).toFixed(2)),
      maxWidthPx,
      sectorPath: describeAnnularSector(half, half, innerR, outerR, sDeg, eDeg),
    };
  });

  return {
    diameterPx,
    centerX,
    centerY,
    innerRadiusPx: innerR,
    outerRadiusPx: outerR,
    blades,
  };
}

/** 根据指针视口坐标进行极坐标扇叶命中检测（圆心/圆外返回 -1，扇叶缝隙吸附至最近扇叶）。 */
export function hitTestFanBlade(
  layout: FanLayoutResult,
  stageRect: FanStageRect,
  clientX: number,
  clientY: number,
): number {
  if (layout.blades.length === 0) return -1;

  const cx = stageRect.left + stageRect.width / 2;
  const cy = stageRect.top + stageRect.height / 2;
  const dx = clientX - cx;
  const dy = clientY - cy;
  const r = Math.hypot(dx, dy);

  if (r < layout.innerRadiusPx - 2 || r > layout.outerRadiusPx + 8) {
    return -1;
  }

  const angleDeg = Math.atan2(dy, dx) * RAD_TO_DEG;

  for (let i = 0; i < layout.blades.length; i += 1) {
    const blade = layout.blades[i]!;
    const span = blade.endDeg - blade.startDeg;
    const offset = (((angleDeg - blade.startDeg) % 360) + 360) % 360;
    if (offset <= span + 1e-6) return i;
  }

  let bestIdx = -1;
  let bestEdgeDist = Number.POSITIVE_INFINITY;
  let bestMidDist = Number.POSITIVE_INFINITY;

  for (let i = 0; i < layout.blades.length; i += 1) {
    const blade = layout.blades[i]!;
    const startDist = Math.abs(normalizeSignedDeg(angleDeg - blade.startDeg));
    const endDist = Math.abs(normalizeSignedDeg(angleDeg - blade.endDeg));
    const edgeDist = Math.min(startDist, endDist);
    const midDist = Math.abs(normalizeSignedDeg(angleDeg - blade.midDeg));

    if (
      edgeDist < bestEdgeDist - 1e-6 ||
      (Math.abs(edgeDist - bestEdgeDist) <= 1e-6 && midDist < bestMidDist)
    ) {
      bestEdgeDist = edgeDist;
      bestMidDist = midDist;
      bestIdx = i;
    }
  }

  return bestEdgeDist <= MAX_GAP_SNAP_DEG ? bestIdx : -1;
}
