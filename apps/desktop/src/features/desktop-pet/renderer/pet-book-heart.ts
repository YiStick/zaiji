/** @file 按笼梦书卷的原版时间、挂点和比例曲线显示心脏网格。 */
import { Group, Mesh, MeshBasicMaterial, Vector3, type Object3D } from 'three';
import type { PetPlayback } from './pet-animation';
import { disposePetModel } from './pet-model-resources';

/** SFX 的 Model心脏 节点与父级 Dummy 缩放轨道。 */
const start = 5.507028;
const end = 6.807028;
const growth = [
  [0, 0.3],
  [0.130312, 0.864214],
  [0.382436, 1],
  [1, 1],
];
const pulse = [
  [0, 1],
  [0.130312, 1.2],
  [0.263456, 1],
  [0.373938, 1.2],
  [0.549575, 1],
  [0.643059, 1.2],
  [0.790368, 1],
  [0.878187, 1.2],
  [1, 1],
];
/** 收势前一轮的心脏脉冲。 */
const latePulse = [
  [0, 1],
  [0.501416, 1.1],
  [1, 1],
];

/** @param frames 原版比例关键帧。@param time 相对于轨道的秒数。@returns 当前比例。 */
function scaleAt(frames: readonly number[][], time: number): number {
  /** next 是右侧关键帧，上一帧与它定义当前插值区间。 */
  const next = frames.findIndex(([at]) => at > time);
  if (next < 0) return frames[frames.length - 1][1];
  if (next === 0) return frames[0][1];
  const [from, value] = frames[next - 1];
  const [to, target] = frames[next];
  return value + ((time - from) / (to - from)) * (target - value);
}

/** 建立独立心脏层。@param model 角色主模型根。@param asset 心脏的原版网格和颜色贴图。@returns 生命周期与播放控制。 */
export function createPetBookHeart(model: Object3D, asset: Object3D) {
  /** group 独立于鼠标采样，位置使用 GIM 与 SFX 的世界挂点。 */
  const group = new Group();
  const point = new Vector3();
  const materials = new Set<MeshBasicMaterial>();
  group.add(asset);
  group.visible = false;
  asset.traverse((node) => {
    if (node instanceof Mesh && node.material instanceof MeshBasicMaterial) {
      node.material.depthWrite = false;
      node.material.depthTest = false;
      materials.add(node.material);
    }
  });
  /** lastTime、lastOpacity 保留上帧实际显示状态，连续打断淡出时也从当前透明度退出。 */
  let lastTime = -1;
  let lastOpacity = 0;
  let outgoingTime = -1;
  let outgoingOpacity = 0;
  let instance: number | undefined;
  return {
    group,
    /** @param playback 当前片段时间。@returns 无返回值。 */
    update(playback: PetPlayback): void {
      if (playback.instance !== instance) {
        outgoingTime = lastTime;
        outgoingOpacity = lastOpacity;
      }
      instance = playback.instance;
      /** incoming 指动作已进入原版心脏时段。 */
      const incoming = playback.name === 'book2' && playback.time >= start && playback.time < end;
      const weight = playback.weight ?? 1;
      const time = incoming ? playback.time : outgoingTime;
      const opacity = incoming ? weight : outgoingOpacity * (1 - weight);
      group.visible = time >= start && time < end && opacity > 0;
      lastOpacity = group.visible ? opacity : 0;
      if (!group.visible) {
        lastTime = -1;
        return;
      }
      lastTime = time;
      /** age、close、beat 为生长、闭合与外层脉冲的原版相对时间。 */
      const age = time - start;
      const close = Math.max(0, Math.min(1, 1 - (time - 6.717481) / (0.441926 * 0.2)));
      const beat = scaleAt(latePulse, (time - 6.107028) / 0.5);
      point.set(3.99179, 14.41607, 5.02436).applyMatrix4(model.matrixWorld);
      group.position.copy(point);
      group.scale.setScalar(
        0.5 * 0.07 * model.scale.x * scaleAt(growth, age) * scaleAt(pulse, age) * beat * close,
      );
      materials.forEach((material) => {
        material.opacity = opacity;
      });
    },
    /** 释放心脏独占网格、材质和贴图。@returns 无返回值。 */
    dispose(): void {
      group.removeFromParent();
      disposePetModel(asset);
    },
  };
}
