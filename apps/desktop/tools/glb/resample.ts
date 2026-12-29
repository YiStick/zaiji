/** @file 动画线性关键帧保真抽稀（SLERP + 跳变双界保护）与四元数分级 INT16 量化工具。 */

/** 原始单帧位移跳变锚定阈值平方（16² 严于桌宠 PetPositionInterpolant 的 64²）。 */
const HIDDEN_JUMP_GUARD_SQ = 16 ** 2;
/** 抽稀后相邻平滑位移帧最大跨度平方（48² 留余量严于 64²，防止平滑长距离移动误触发隐藏切变）。 */
const MAX_SMOOTH_SPAN_SQ = 48 ** 2;

/** 归一化四元数；已是单精度单位长度（|len-1| < 1e-6）时原样返回，避免重复除法引入 1-ULP 漂移。 */
export function normalizeQuat(q: readonly number[]): number[] {
  const len = Math.hypot(q[0], q[1], q[2], q[3]);
  if (Math.abs(len - 1) < 1e-6) return [q[0], q[1], q[2], q[3]];
  const scale = len || 1;
  return [q[0] / scale, q[1] / scale, q[2] / scale, q[3] / scale];
}

/**
 * 将单位四元数量化为 glTF 2.0 SIGNED_SHORT（[-32767, 32767]），在 {-1, 0, +1}⁴ 邻域内优先选取
 * 满足 maxNormErr 且方向点积最大的格点；若无格点达标则退取模长误差最小者供调用方判定回退 FLOAT32。
 * @param q 已归一化单位四元数。
 * @param maxNormErr 目标单位模长误差上限。
 * @returns 4 个 int16 量化整数及实际模长误差 `| ||q16|| - 1 |`。
 */
export function quantizeUnitQuatI16(
  q: readonly number[],
  maxNormErr = 1.5e-6,
): { q16: [number, number, number, number]; normErr: number } {
  const r = q.map((v) => Math.max(-32767, Math.min(32767, Math.round(v * 32767))));
  let bestOk: [number, number, number, number] | null = null;
  let bestOkDot = -1;
  let bestOkNorm = Number.POSITIVE_INFINITY;
  let fallback: [number, number, number, number] = [r[0], r[1], r[2], r[3]];
  let minNorm = Number.POSITIVE_INFINITY;
  for (let d0 = -1; d0 <= 1; d0++) {
    const c0 = r[0] + d0;
    if (c0 < -32767 || c0 > 32767) continue;
    for (let d1 = -1; d1 <= 1; d1++) {
      const c1 = r[1] + d1;
      if (c1 < -32767 || c1 > 32767) continue;
      for (let d2 = -1; d2 <= 1; d2++) {
        const c2 = r[2] + d2;
        if (c2 < -32767 || c2 > 32767) continue;
        for (let d3 = -1; d3 <= 1; d3++) {
          const c3 = r[3] + d3;
          if (c3 < -32767 || c3 > 32767) continue;
          const len = Math.hypot(c0, c1, c2, c3) / 32767;
          const normErr = Math.abs(len - 1);
          if (normErr < minNorm) {
            minNorm = normErr;
            fallback = [c0, c1, c2, c3];
          }
          if (normErr <= maxNormErr) {
            const dot =
              Math.abs(c0 * q[0] + c1 * q[1] + c2 * q[2] + c3 * q[3]) / (len * 32767 || 1);
            if (
              dot > bestOkDot + 1e-12 ||
              (Math.abs(dot - bestOkDot) <= 1e-12 && normErr < bestOkNorm)
            ) {
              bestOkDot = dot;
              bestOkNorm = normErr;
              bestOk = [c0, c1, c2, c3];
            }
          }
        }
      }
    }
  }
  return bestOk ? { q16: bestOk, normErr: bestOkNorm } : { q16: fallback, normErr: minNorm };
}

/**
 * 批量量化整条旋转轨道为 INT16；若任一关键帧超出模长上限则返回 null 回退 FLOAT32。
 * @param values 单位四元数序列。
 * @param maxNormErr 允许的最大单位模长误差。
 * @returns 扁平 int16 数组或 null。
 */
export function quantizeQuatTrackI16(
  values: readonly number[][],
  maxNormErr: number,
): number[] | null {
  const out: number[] = [];
  for (const q of values) {
    const { q16, normErr } = quantizeUnitQuatI16(q, maxNormErr);
    if (normErr > maxNormErr) return null;
    out.push(q16[0], q16[1], q16[2], q16[3]);
  }
  return out;
}

/**
 * 计算每个节点在骨骼层级中的后代总数（带环保护）；主干节点后代多，需保留更严模长精度。
 * @param nodes glTF 节点数组。
 * @returns 与 nodes 等长的后代计数数组。
 */
export function computeDescendantCounts(nodes: readonly { children?: number[] }[]): number[] {
  const counts = new Array<number>(nodes.length).fill(-1);
  const visiting = new Uint8Array(nodes.length);
  const dfs = (index: number): number => {
    if (index < 0 || index >= nodes.length) return 0;
    if (counts[index] >= 0) return counts[index];
    if (visiting[index]) return 0;
    visiting[index] = 1;
    let total = 0;
    for (const child of nodes[index].children ?? []) total += 1 + dfs(child);
    visiting[index] = 0;
    counts[index] = total;
    return total;
  };
  for (let i = 0; i < nodes.length; i++) dfs(i);
  return counts;
}

/** 判断两个单位四元数 3D 旋转夹角是否在 tol 弧度内（cos(θ/2) ≈ 1 - θ²/8，兼容 q 与 -q）。 */
export function quatClose(a: readonly number[], b: readonly number[], tol: number): boolean {
  const dot = Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]);
  return dot >= 1 - tol * tol * 0.125;
}

/** 判断两个向量各分量最大差值是否在 tol 以内。 */
export function vecClose(a: readonly number[], b: readonly number[], tol: number): boolean {
  for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > tol) return false;
  return true;
}

/** 计算最短弧球面线性插值（SLERP）与目标四元数的夹角误差（弧度），与 glTF 2.0 / Three.js 播放完全一致。 */
function slerpAngleError(
  v0: readonly number[],
  v1: readonly number[],
  u: number,
  vi: readonly number[],
): number {
  const dot01 = Math.min(
    1,
    Math.max(-1, v0[0] * v1[0] + v0[1] * v1[1] + v0[2] * v1[2] + v0[3] * v1[3]),
  );
  const omega = Math.acos(Math.abs(dot01));
  let s0 = 1 - u;
  let s1 = u;
  if (omega > 1e-4) {
    const sinO = Math.sin(omega);
    s0 = Math.sin((1 - u) * omega) / sinO;
    s1 = Math.sin(u * omega) / sinO;
  }
  const [x, y, z, w] = [
    s0 * v0[0] + s1 * v1[0],
    s0 * v0[1] + s1 * v1[1],
    s0 * v0[2] + s1 * v1[2],
    s0 * v0[3] + s1 * v1[3],
  ];
  const norm = Math.hypot(x, y, z, w) || 1;
  const dot = Math.min(1, Math.abs((x * vi[0] + y * vi[1] + z * vi[2] + w * vi[3]) / norm));
  return 2 * Math.acos(dot);
}

/**
 * 线性轨道关键帧保真抽稀（RDP）；旋转用 SLERP 测误差，位移同时锚定原跳变边界并限制平滑段跨度 <= 48。
 * @param times 递增时间戳序列。
 * @param values 关键帧向量序列。
 * @param path 目标属性路径。
 * @param tol 允许最大偏差。
 * @returns 抽稀后的时间与数值对。
 */
export function resampleLinearTrack(
  times: readonly number[],
  values: readonly number[][],
  path: string,
  tol: number,
): { times: number[]; values: number[][] } {
  const n = times.length;
  if (n <= 2) return { times: [...times], values: values.map((v) => [...v]) };
  const isQuat = path === 'rotation';
  const keep = new Uint8Array(n);
  keep[0] = 1;
  keep[n - 1] = 1;
  const pins = [0];
  if (path === 'translation') {
    for (let i = 1; i < n; i++) {
      const [a, b] = [values[i - 1], values[i]];
      if ((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2 > HIDDEN_JUMP_GUARD_SQ) {
        keep[i - 1] = 1;
        keep[i] = 1;
        if (pins[pins.length - 1] !== i - 1) pins.push(i - 1);
        pins.push(i);
      }
    }
  }
  if (pins[pins.length - 1] !== n - 1) pins.push(n - 1);
  const stack: [number, number][] = [];
  for (let p = 0; p + 1 < pins.length; p++)
    if (pins[p + 1] - pins[p] > 1) stack.push([pins[p], pins[p + 1]]);
  while (stack.length > 0) {
    const [lo, hi] = stack.pop()!;
    if (hi - lo <= 1) continue;
    const t0 = times[lo];
    const dt = times[hi] - t0;
    const v0 = values[lo];
    let v1 = values[hi];
    if (isQuat && v0[0] * v1[0] + v0[1] * v1[1] + v0[2] * v1[2] + v0[3] * v1[3] < 0) {
      v1 = [-v1[0], -v1[1], -v1[2], -v1[3]];
    }
    let worstErr = 0;
    let worstIdx = -1;
    for (let i = lo + 1; i < hi; i++) {
      const u = dt > 0 ? (times[i] - t0) / dt : 0;
      const vi = values[i];
      let err = 0;
      if (isQuat) {
        err = slerpAngleError(v0, v1, u, vi);
      } else {
        for (let c = 0; c < vi.length; c++)
          err = Math.max(err, Math.abs(v0[c] + u * (v1[c] - v0[c]) - vi[c]));
      }
      if (err > worstErr) {
        worstErr = err;
        worstIdx = i;
      }
    }
    const overSpan =
      path === 'translation' &&
      (v0[0] - v1[0]) ** 2 + (v0[1] - v1[1]) ** 2 + (v0[2] - v1[2]) ** 2 > MAX_SMOOTH_SPAN_SQ;
    const split =
      worstErr > tol && worstIdx > 0 ? worstIdx : overSpan ? Math.floor((lo + hi) / 2) : -1;
    if (split > lo && split < hi) {
      keep[split] = 1;
      stack.push([lo, split], [split, hi]);
    }
  }
  const outTimes: number[] = [];
  const outValues: number[][] = [];
  for (let i = 0; i < n; i++) if (keep[i]) (outTimes.push(times[i]), outValues.push(values[i]));
  return { times: outTimes, values: outValues };
}
