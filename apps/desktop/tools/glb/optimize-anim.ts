/** @file 纯核心 glTF 2.0 动画轨道瘦身：静息轨道剔除、常量折叠、SLERP 抽稀与分级量化。 */
import { readAccessorTuples } from './binary.ts';
import { emitAnimChannel, type PendingTrack } from './emit-channel.ts';
import type { GlbPacker } from './packer.ts';
import {
  computeDescendantCounts,
  normalizeQuat,
  quatClose,
  resampleLinearTrack,
  vecClose,
} from './resample.ts';
import type {
  AnimOptimizeStats,
  GltfAnimChannel,
  GltfAnimSampler,
  GltfAnimation,
  GltfRoot,
} from './types.ts';

/** 旋转/位移/缩放常量判重、静息比对及线性抽稀高精度容差（保护头部缩放 5 位精度）。 */
const TOL = {
  rotation: { c: 1e-5, r: 1e-4, s: 5e-4 },
  translation: { c: 1e-5, r: 1e-4, s: 1e-4 },
  scale: { c: 1e-6, r: 1e-6, s: 1e-5 },
} as const;
/** 骨骼主干判定阈值（后代数 >= 16 的躯干/四肢枢纽受多层矩阵乘法放大，强制高精度模长约束）。 */
const TRUNK_DESCENDANTS = 16;
const TRUNK_QUAT_NORM_ERR = 1.5e-6;
const LEAF_QUAT_NORM_ERR = 5e-5;

/**
 * 批量优化全部动画片段，保证片段名、extras 与原始时长精确不变，且对已量化旋转轨道保持二次运行幂等。
 * @param gltf 源 glTF JSON。
 * @param bin 源 BIN 缓冲。
 * @param packer 目标紧凑打包器。
 * @returns 优化后动画列表与统计。
 */
export function optimizeAnimations(
  gltf: GltfRoot,
  bin: Buffer,
  packer: GlbPacker,
): { animations: GltfAnimation[]; stats: AnimOptimizeStats } {
  const nodes = gltf.nodes ?? [];
  const descendants = computeDescendantCounts(nodes);
  const normLimit = (idx?: number): number =>
    idx !== undefined && (descendants[idx] ?? 0) >= TRUNK_DESCENDANTS
      ? TRUNK_QUAT_NORM_ERR
      : LEAF_QUAT_NORM_ERR;
  const stats: AnimOptimizeStats = {
    originalChannels: 0,
    keptChannels: 0,
    prunedRestChannels: 0,
    collapsedConstantChannels: 0,
    originalKeyframes: 0,
    keptKeyframes: 0,
  };
  const animations: GltfAnimation[] = [];

  for (const anim of gltf.animations ?? []) {
    const outChannels: GltfAnimChannel[] = [];
    const outSamplers: GltfAnimSampler[] = [];
    let origMaxTime = 0;
    let keptMaxTime = -1;
    let anchor: PendingTrack | null = null;

    for (const ch of anim.channels) {
      stats.originalChannels += 1;
      const sampler = anim.samplers[ch.sampler];
      const interp = sampler.interpolation ?? 'LINEAR';
      const { values: timeRows } = readAccessorTuples(gltf, bin, sampler.input);
      let times = timeRows.map((row) => row[0]);
      const rawMeta = gltf.accessors?.[sampler.output];
      const isPreQuantizedRot =
        ch.target.path === 'rotation' &&
        interp !== 'CUBICSPLINE' &&
        rawMeta?.componentType === 5122 &&
        rawMeta.normalized === true;
      const { values: rawVals, acc: outAcc } = readAccessorTuples(
        gltf,
        bin,
        sampler.output,
        !isPreQuantizedRot,
      );
      stats.originalKeyframes += times.length;
      const clipEnd = times[times.length - 1] ?? 0;
      if (clipEnd > origMaxTime) origMaxTime = clipEnd;

      const path = ch.target.path;
      const node = ch.target.node !== undefined ? nodes[ch.target.node] : undefined;
      const maxQuatNormErr = normLimit(ch.target.node);
      let vals =
        !isPreQuantizedRot && path === 'rotation' && interp !== 'CUBICSPLINE'
          ? rawVals.map(normalizeQuat)
          : rawVals;

      const canOptimize =
        !isPreQuantizedRot &&
        node !== undefined &&
        !node.matrix &&
        interp !== 'CUBICSPLINE' &&
        (path === 'rotation' || path === 'translation' || path === 'scale') &&
        times.length > 0 &&
        vals.length === times.length;

      if (canOptimize) {
        const isQuat = path === 'rotation';
        const tol = TOL[path];
        let isConst = vals.every((v) =>
          isQuat ? quatClose(v, vals[0], tol.c) : vecClose(v, vals[0], tol.c),
        );
        if (!isConst && interp === 'LINEAR') {
          const resampled = resampleLinearTrack(times, vals, path, tol.s);
          const bPerVal = isQuat ? 8 : 12;
          if (resampled.times.length * (4 + bPerVal) + 120 < times.length * bPerVal) {
            times = resampled.times;
            vals = resampled.values;
            isConst = vals.every((v) =>
              isQuat ? quatClose(v, vals[0], tol.c) : vecClose(v, vals[0], tol.c),
            );
          }
        }
        if (isConst) {
          const first = vals[0];
          const fallback = isQuat ? [0, 0, 0, 1] : path === 'scale' ? [1, 1, 1] : [0, 0, 0];
          const rest = (node[path] as number[] | undefined) ?? fallback;
          const restNorm = isQuat ? normalizeQuat(rest) : rest;
          if (isQuat ? quatClose(first, restNorm, tol.r) : vecClose(first, restNorm, tol.r)) {
            stats.prunedRestChannels += 1;
            if (!anchor || clipEnd >= (anchor.times[anchor.times.length - 1] ?? 0)) {
              const tPair = times.length >= 2 ? [times[0], clipEnd] : [times[0]];
              anchor = {
                channel: ch,
                sampler,
                interpolation: interp,
                times: tPair,
                values: tPair.length === 2 ? [first, first] : [first],
                valueType: outAcc.type,
                maxQuatNormErr,
              };
            }
            continue;
          }
          stats.collapsedConstantChannels += 1;
          if (times.length >= 2) {
            times = [times[0], clipEnd];
            vals = [first, first];
          }
        }
      }
      stats.keptChannels += 1;
      stats.keptKeyframes += times.length;
      if (clipEnd > keptMaxTime) keptMaxTime = clipEnd;
      emitAnimChannel(packer, outChannels, outSamplers, {
        channel: ch,
        sampler,
        interpolation: interp,
        times,
        values: vals,
        valueType: outAcc.type,
        maxQuatNormErr,
        preQuantizedI16: isPreQuantizedRot,
      });
    }

    if ((outChannels.length === 0 || keptMaxTime < origMaxTime) && anchor) {
      stats.prunedRestChannels -= 1;
      stats.keptChannels += 1;
      stats.keptKeyframes += anchor.times.length;
      emitAnimChannel(packer, outChannels, outSamplers, anchor);
    }
    animations.push({ ...anim, channels: outChannels, samplers: outSamplers });
  }
  return { animations, stats };
}
