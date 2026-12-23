/** @file 采样原版局部骨骼姿势，按通道混合可见姿势并保留场外隐藏跳变。 */
import {
  LinearInterpolant,
  PropertyBinding,
  Quaternion,
  type AnimationClip,
  type Interpolant,
  type KeyframeTrack,
  type Object3D,
} from 'three';

/** Three.js 的属性绑定在 bind 时设置数值读写方法。 */
interface PoseBinding extends PropertyBinding {
  /** @param target 接收当前属性的姿势缓冲区。@param offset 属性起点。@returns 无返回值。 */
  getValue(target: Float32Array, offset: number): void;
  /** @param source 要应用的姿势缓冲区。@param offset 属性起点。@returns 无返回值。 */
  setValue(source: Float32Array, offset: number): void;
}

/** 一个跨片段共享的骨骼变换通道。 */
interface PoseChannel {
  /** Three.js 通道绑定。 */
  binding: PoseBinding;
  /** 数值在整套姿势中的起点。 */
  offset: number;
  /** 通道包含的分量数。 */
  size: number;
  /** 旋转使用最短弧四元数插值。 */
  rotation: boolean;
  /** 位移通道才可能使用原版移出场景的方式隐藏。 */
  position: boolean;
}

/** 每段原版动作的独立采样器，不保存本帧显示姿势。 */
interface PoseTrack {
  /** 目标通道。 */
  channel: PoseChannel;
  /** 通过原版关键帧得到数值。 */
  interpolant: Interpolant;
}

/** 单帧变化超过这个距离的关节用于将部件移出舞台，保留切变。 */
const hiddenDistanceSquared = 64 ** 2;

/** 判断两个位置是否跨越场外隐藏距离。@param a 起始姿势。@param i 起点。@param b 结束姿势。@param j 终点。@returns 是否保留原版切变。 */
function hiddenJump(a: Float32Array, i: number, b: Float32Array, j: number): boolean {
  return (
    (a[i] - b[j]) ** 2 + (a[i + 1] - b[j + 1]) ** 2 + (a[i + 2] - b[j + 2]) ** 2 >
    hiddenDistanceSquared
  );
}

/** 在正常平移帧间沿用线性采样，场外隐藏在原关键帧边界直接切换。 */
class PetPositionInterpolant extends LinearInterpolant {
  /**
   * @param next 右侧关键帧索引。
   * @param start 左侧关键帧时间。
   * @param time 当前片段时间。
   * @param end 右侧关键帧时间。
   * @returns 当前局部位置。
   */
  override interpolate_(next: number, start: number, time: number, end: number): Float32Array {
    /** values 是 GLB 中未改写的逐帧局部位置。 */
    const values = this.sampleValues as Float32Array;
    return (
      hiddenJump(values, (next - 1) * 3, values, next * 3)
        ? this.copySampleValue_(next - 1)
        : super.interpolate_(next, start, time, end)
    ) as Float32Array;
  }
}

/** 建立一个模型的姿势采样器。@param root 动画轨道实际绑定的模型。@param clips 原版片段。@returns 姿势混合与释放接口。 */
export function createPetPoses(root: Object3D, clips: readonly AnimationClip[]) {
  /** channels 按轨道路径复用绑定；tracks 在对应动作首次播放时建立采样器。 */
  const channels = new Map<string, PoseChannel>();
  const tracks = new Map<AnimationClip, PoseTrack[]>();
  let length = 0;
  for (const clip of clips) {
    for (const track of clip.tracks) {
      if (channels.has(track.name)) continue;
      /** size、path 确定通道如何插值和绑定。 */
      const size = track.getValueSize();
      const path = PropertyBinding.parseTrackName(track.name);
      channels.set(track.name, {
        binding: new PropertyBinding(root, track.name, path) as PoseBinding,
        offset: length,
        size,
        rotation: track.ValueTypeName === 'quaternion',
        position: path.propertyName === 'position' && size === 3,
      });
      length += size;
    }
  }
  /** original 用于未驱动通道与释放；visible 是渲染实际看到的最近一帧。 */
  const original = new Float32Array(length);
  for (const channel of channels.values()) channel.binding.getValue(original, channel.offset);
  const visible = original.slice();
  const incoming = original.slice();
  const outgoing = original.slice();
  /** rotation、sourceRotation 复用四元数插值对象，不在逐骨骼绘制时分配。 */
  const rotation = new Quaternion();
  const sourceRotation = new Quaternion();

  /** 为轨道选择原插值器，只有原版三维平移增加场外跳变处理。@param track 原版轨道。@param channel 绑定通道。@returns 插值器。 */
  function createInterpolant(track: KeyframeTrack, channel: PoseChannel): Interpolant {
    if (channel.position && track.times.length > 1) {
      return new PetPositionInterpolant(track.times, track.values, channel.size);
    }
    /** source 保留 Three.js 动作轨道自己的四元数与其他数值插值规则。 */
    const source = track as KeyframeTrack & { createInterpolant: () => Interpolant };
    return source.createInterpolant();
  }

  /** 按原时间采样整套局部姿势。@param clip 目标动作。@param time 片段秒数。@param target 可复用姿势缓冲区。@returns 无返回值。 */
  function sample(clip: AnimationClip, time: number, target: Float32Array): void {
    /** cached 延迟创建，保留完整动作清单时只为实际播放的动作分配插值器。 */
    let cached = tracks.get(clip);
    if (!cached) {
      cached = clip.tracks.map((track) => {
        /** channel 由同一套原版轨道注册，路径一定存在。 */
        const channel = channels.get(track.name)!;
        return { channel, interpolant: createInterpolant(track, channel) };
      });
      tracks.set(clip, cached);
    }
    target.set(original);
    for (const { channel, interpolant } of cached) {
      target.set(interpolant.evaluate(time), channel.offset);
    }
  }

  /** 将整套局部姿势提交给实际模型。@param pose 已采样的姿势。@returns 无返回值。 */
  function apply(pose: Float32Array): void {
    for (const channel of channels.values()) channel.binding.setValue(pose, channel.offset);
  }

  return {
    /** 连续请求以已绘制姿势为起点，不再累积更早的动作。@returns 无返回值。 */
    freeze(): void {
      outgoing.set(visible);
    },
    /**
     * @param clip 新片段。
     * @param time 新片段时间。
     * @param weight 新片段占比。
     * @param previous 仍在播放的旧片段；缺省时沿用已冻结姿势。
     * @param previousTime 旧片段的采样时间。
     * @returns 无返回值。
     */
    draw(
      clip: AnimationClip,
      time: number,
      weight = 1,
      previous?: AnimationClip,
      previousTime = 0,
    ): void {
      sample(clip, time, incoming);
      if (previous) sample(previous, previousTime, outgoing);
      visible.set(incoming);
      if (weight < 1) {
        for (const channel of channels.values()) {
          /** offset、size 为当前通道在复用缓冲中的位置。 */
          const { offset, size } = channel;
          if (channel.position && hiddenJump(outgoing, offset, incoming, offset)) continue;
          if (channel.rotation) {
            rotation
              .fromArray(outgoing, offset)
              .slerp(sourceRotation.fromArray(incoming, offset), weight)
              .toArray(visible, offset);
            continue;
          }
          for (let index = offset; index < offset + size; index++) {
            visible[index] = outgoing[index] + (incoming[index] - outgoing[index]) * weight;
          }
        }
      }
      apply(visible);
    },
    /** 解除全部骨骼绑定并还原原始姿势。@returns 无返回值。 */
    dispose(): void {
      apply(original);
      for (const channel of channels.values()) channel.binding.unbind();
      tracks.clear();
    },
  };
}
