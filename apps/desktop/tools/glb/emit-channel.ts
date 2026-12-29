/** @file 单条 glTF 2.0 动画通道写入器：支持已量化 INT16 旋转原样透传幂等及按模长分级量化。 */
import { packTypedBuffer } from './binary.ts';
import type { GlbPacker } from './packer.ts';
import { quantizeQuatTrackI16 } from './resample.ts';
import type { GltfAnimChannel, GltfAnimSampler } from './types.ts';

/** 待写入的动画通道载体（保留原通道与采样器扩展字段）。 */
export interface PendingTrack {
  /** 原始通道对象（保留 extras）。 */ channel: GltfAnimChannel;
  /** 原始采样器对象（保留 extras）。 */ sampler: GltfAnimSampler;
  /** 插值模式。 */ interpolation: string;
  /** 时间戳序列。 */ times: number[];
  /** 数值序列（若 preQuantizedI16 为真则存原始 int16 编码整数）。 */ values: number[][];
  /** Accessor 向量类型名。 */ valueType: string;
  /** 允许的旋转单位模长误差上限。 */ maxQuatNormErr: number;
  /** 是否为已优化过的 SIGNED_SHORT 归一化旋转轨道（原样透传保证重复运行严格幂等）。 */
  preQuantizedI16?: boolean;
}

/**
 * 将单条动画通道写入紧凑 Packer，并保留原通道与采样器扩展元数据。
 * @param packer 目标打包器。
 * @param channels 目标通道数组。
 * @param samplers 目标采样器数组。
 * @param track 待写入轨道载体。
 */
export function emitAnimChannel(
  packer: GlbPacker,
  channels: GltfAnimChannel[],
  samplers: GltfAnimSampler[],
  track: PendingTrack,
): void {
  const { channel, sampler, interpolation, times, values, valueType, maxQuatNormErr } = track;
  const timeMeta = times.length > 0 ? { min: [times[0]], max: [times[times.length - 1]] } : {};
  const tAcc = packer.addAccessor(
    'anim_time',
    undefined,
    packTypedBuffer(times, 5126),
    { componentType: 5126, count: times.length, type: 'SCALAR', ...timeMeta },
    'anim_t',
  );
  let vAcc: number;
  if (track.preQuantizedI16) {
    const rawI16: number[] = [];
    for (const row of values) for (const x of row) rawI16.push(x);
    vAcc = packer.addAccessor(
      'anim_rot_i16',
      undefined,
      packTypedBuffer(rawI16, 5122),
      { componentType: 5122, normalized: true, count: values.length, type: 'VEC4' },
      'anim_r',
    );
  } else {
    const q16 =
      channel.target.path === 'rotation' && interpolation !== 'CUBICSPLINE'
        ? quantizeQuatTrackI16(values, maxQuatNormErr)
        : null;
    if (q16) {
      vAcc = packer.addAccessor(
        'anim_rot_i16',
        undefined,
        packTypedBuffer(q16, 5122),
        { componentType: 5122, normalized: true, count: values.length, type: 'VEC4' },
        'anim_r',
      );
    } else {
      const flat: number[] = [];
      for (const row of values) for (const x of row) flat.push(x);
      vAcc = packer.addAccessor(
        'anim_vec',
        undefined,
        packTypedBuffer(flat, 5126),
        { componentType: 5126, count: values.length, type: valueType },
        'anim_v',
      );
    }
  }
  samplers.push({ ...sampler, input: tAcc, interpolation, output: vAcc });
  channels.push({ ...channel, sampler: samplers.length - 1 });
}
