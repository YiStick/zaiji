/** @file 在蝶舞中按原版发射时间播放独立飞蝶模型及翅膀动作。 */
import {
  AnimationMixer,
  Group,
  Mesh,
  MeshBasicMaterial,
  Vector3,
  type AnimationAction,
  type Object3D,
} from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import type { PetPlayback } from './pet-animation';
import { disposePetModel } from './pet-model-resources';

/** 原版 fx_book3 标注及 book2_3.sfx 的发射配置。 */
const start = 0.90635997;
const emissionSeconds = 3;
const lifespan = 5;
const particlesPerSecond = 5;
/** 每个发射实例占用一个骨骼和播放游标。 */
interface Butterfly {
  /** 实际的原版单蝶模型。 */
  model: Object3D;
  /** 重复原版振翅片段。 */
  mixer: AnimationMixer;
  /** 原版片段对应的播放动作。 */
  action: AnimationAction;
  /** 舞台中固定的原版发射参数范围内的局部位置。 */
  offset: Vector3;
}

/** 构造原版飞蝶池。@param model 当前角色根节点。@param asset 原版单蝶模型与振翅轨道。@returns 可绘制的飞蝶群。 */
export function createPetBookButterflies(model: Object3D, asset: GLTF) {
  /** clip 为游戏引用的实际振翅动作，载入后使用原始循环长度。 */
  const clip = asset.animations[0];
  if (!clip) throw new Error('原版飞蝶缺少振翅动作');
  const group = new Group();
  /** instances 共用原版网格和贴图；每只飞蝶有独立的蒙皮骨骼。 */
  const instances: Butterfly[] = [];
  const materials = new Map<MeshBasicMaterial, MeshBasicMaterial>();
  for (let index = 0; index < emissionSeconds * particlesPerSecond; index++) {
    /** butterfly、mixer 与 action 保留单只蝴蝶的骨骼绑定。 */
    const butterfly = clone(asset.scene);
    const mixer = new AnimationMixer(butterfly);
    const action = mixer.clipAction(clip).play();
    /** angle、radius 对应 SFX 圆形体积内的离线可复验抽样。 */
    const angle = index * 2.399963229728653;
    const radius = 15 * Math.sqrt((index + 0.5) / (emissionSeconds * particlesPerSecond));
    const offset = new Vector3(
      Math.cos(angle) * radius,
      -4 + ((index * 7) % 15) + 0.5,
      Math.sin(angle) * radius + 5,
    );
    butterfly.rotation.y = angle;
    butterfly.traverse((node) => {
      if (!(node instanceof Mesh) || !(node.material instanceof MeshBasicMaterial)) return;
      /** source 是可供全部实例共享的原版材质。 */
      const source = node.material;
      if (!materials.has(source)) {
        const material = source.clone();
        material.transparent = true;
        material.depthWrite = false;
        materials.set(source, material);
      }
      node.material = materials.get(source)!;
      node.frustumCulled = false;
    });
    butterfly.visible = false;
    group.add(butterfly);
    instances.push({ model: butterfly, mixer, action, offset });
  }
  /** time、lastTime 接续淡出的原版翅膀姿势和发射时刻。 */
  let lastTime = -1;
  let outgoingTime = -1;
  let lastOpacity = 0;
  let outgoingOpacity = 0;
  let instance: number | undefined;
  return {
    group,
    /** @param playback 当前原版片段时间。@returns 原版飞蝶层的可见比例。 */
    update(playback: PetPlayback): number {
      if (playback.instance !== instance) {
        outgoingTime = lastTime;
        outgoingOpacity = lastOpacity;
      }
      instance = playback.instance;
      /** active、time 按同一播放实例推进，退出后沿骨骼混合比例消退。 */
      const active = playback.name === 'book2' && playback.time >= start;
      const time = active ? playback.time : outgoingTime;
      const weight = playback.weight ?? 1;
      const opacity = active
        ? Math.min(weight, (playback.time - start) * particlesPerSecond)
        : outgoingOpacity * (1 - weight);
      lastTime = opacity > 0 ? time : -1;
      lastOpacity = opacity;
      materials.forEach((material) => {
        material.opacity = opacity;
      });
      instances.forEach(({ model: butterfly, mixer, action, offset }, index) => {
        /** age 是单只飞蝶相对其原版发射时刻的年龄。 */
        const age = time - start - index / particlesPerSecond;
        butterfly.visible = opacity > 0 && age >= 0 && age < lifespan;
        if (!butterfly.visible) return;
        action.time = age % clip.duration;
        mixer.update(0);
        butterfly.position.copy(offset).applyMatrix4(model.matrixWorld);
        /** 原版模型比例 0.25 乘发射器 0–1 的尺度，离线按固定分布复验。 */
        butterfly.scale.setScalar(model.scale.x * 0.25 * ((index + 1) / instances.length));
      });
      return time >= start ? opacity : 0;
    },
    /** 回收实例骨骼，并且只释放一次共享网格及贴图。@returns 无返回值。 */
    dispose(): void {
      for (const { model: butterfly, mixer } of instances) {
        mixer.stopAllAction();
        mixer.uncacheRoot(butterfly);
        disposePetModel(butterfly, false);
      }
      materials.forEach((material) => material.dispose());
      disposePetModel(asset.scene);
      group.removeFromParent();
      group.clear();
    },
  };
}
