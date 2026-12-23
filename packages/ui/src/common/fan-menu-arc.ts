/** @file 扇形菜单圆弧与避障计算工具：环形扇面 SVG 路径与视口八向自适应扇弧角推导。 */

const DEG_TO_RAD = Math.PI / 180;

/** 生成环形扇面（Annular Sector）SVG Path 字符串（0° 指向右侧，顺时针递增）。 */
export function describeAnnularSector(
  cx: number,
  cy: number,
  innerR: number,
  outerR: number,
  startDeg: number,
  endDeg: number,
): string {
  const sweep = Math.max(4, Math.min(358, endDeg - startDeg));
  const actualEnd = startDeg + sweep;
  const largeArc = sweep > 180 ? 1 : 0;
  const r0 = startDeg * DEG_TO_RAD;
  const r1 = actualEnd * DEG_TO_RAD;

  const ox0 = cx + outerR * Math.cos(r0);
  const oy0 = cy + outerR * Math.sin(r0);
  const ox1 = cx + outerR * Math.cos(r1);
  const oy1 = cy + outerR * Math.sin(r1);
  const ix1 = cx + innerR * Math.cos(r1);
  const iy1 = cy + innerR * Math.sin(r1);
  const ix0 = cx + innerR * Math.cos(r0);
  const iy0 = cy + innerR * Math.sin(r0);

  return [
    `M ${ox0.toFixed(2)} ${oy0.toFixed(2)}`,
    `A ${outerR} ${outerR} 0 ${largeArc} 1 ${ox1.toFixed(2)} ${oy1.toFixed(2)}`,
    `L ${ix1.toFixed(2)} ${iy1.toFixed(2)}`,
    `A ${innerR} ${innerR} 0 ${largeArc} 0 ${ix0.toFixed(2)} ${iy0.toFixed(2)}`,
    "Z",
  ].join(" ");
}

/** 根据锚点距视口四边余量自动推导折扇中心朝向与最大张角。 */
export function resolveAdaptiveFanArc(
  x: number,
  y: number,
  vw: number,
  vh: number,
  safeMargin: number,
): { readonly bisectorDeg: number; readonly maxSpanDeg: number } {
  const nearLeft = x < safeMargin;
  const nearRight = vw - x < safeMargin;
  const nearTop = y < safeMargin;
  const nearBottom = vh - y < safeMargin;

  if (nearTop && nearLeft) return { bisectorDeg: 45, maxSpanDeg: 96 };
  if (nearTop && nearRight) return { bisectorDeg: 135, maxSpanDeg: 96 };
  if (nearBottom && nearLeft) return { bisectorDeg: -45, maxSpanDeg: 96 };
  if (nearBottom && nearRight) return { bisectorDeg: -135, maxSpanDeg: 96 };
  if (nearTop) return { bisectorDeg: 90, maxSpanDeg: 170 };
  if (nearLeft) return { bisectorDeg: 0, maxSpanDeg: 165 };
  if (nearRight) return { bisectorDeg: 180, maxSpanDeg: 165 };
  return { bisectorDeg: -90, maxSpanDeg: 196 };
}
