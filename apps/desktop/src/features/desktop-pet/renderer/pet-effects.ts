/** @file 组合舞蹈飞蝶与微光，独立绘制在模型命中采样之后，保证特效不接收鼠标。 */
import { Scene, Vector3, type Camera, type Object3D, type WebGLRenderer } from 'three';
import type { PetCharacter } from '../model/pet-catalog';
import type { PetPlayback } from './pet-animation';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { PetBookAsset } from './pet-book-assets';
import { createPetBookButterflies } from './pet-book-butterflies';
import { createPetBookHeart } from './pet-book-heart';
import { createPetButterflies } from './pet-butterflies';
import { createPetEffectEvents } from './pet-effect-events';
import { petEffectStrength } from './pet-effect-timing';
import { createPetEmitter } from './pet-emitter';
import { createPetRibbons } from './pet-ribbons';
import { createPetSparks } from './pet-sparks';

/** 与主场景共享渲染器和相机的透明特效层。 */
interface PetEffects {
  /** 校正超采样后的点精灵屏幕尺寸，参数为相对于旧绘制比例的倍率。 */
  setPixelScale: (scale: number) => void;
  /** 按未暂停秒数和当前原版片段时间推进。 */
  update: (delta: number, playback: PetPlayback) => void;
  /** 保留主体深度并叠加特效，不清除模型画面。 */
  render: (renderer: WebGLRenderer, camera: Camera) => void;
  /** 加入当前角色书卷引用的独立附属模型。 */
  addBookEffect: (kind: Extract<PetBookAsset, 'butterfly' | 'heart'>, asset: GLTF) => void;
  /** 释放专属几何体和材质。 */
  dispose: () => void;
}

/** 创建当前角色的低开销特效层。@param model 原版主模型。@param character 形象资料。@returns 特效控制器。 */
export function createPetEffects(model: Object3D, character: PetCharacter): PetEffects {
  /** layer 独立于被采样的主场景；sparks 固定为六十四个微光点。 */
  const layer = new Scene();
  const sparks = createPetSparks(character.id);
  const butterflies = character.id === 'shiranui' ? createPetButterflies(model) : undefined;
  /** 发射器与拖尾仅用于不知火；大天狗保留当前轻量风中微光。 */
  const emitter = character.id === 'shiranui' ? createPetEmitter() : undefined;
  const ribbons = character.id === 'shiranui' ? createPetRibbons() : undefined;
  /** bookButterflies、heart 加入原版展示独立附属模型。 */
  let bookButterflies: ReturnType<typeof createPetBookButterflies> | undefined;
  let heart: ReturnType<typeof createPetBookHeart> | undefined;
  const events = createPetEffectEvents();
  layer.add(sparks.points);
  if (butterflies) layer.add(butterflies.group);
  if (emitter) layer.add(emitter.points);
  if (ribbons) layer.add(ribbons.group);
  /** 原版典藏特效挂接扇骨 117 / 139；其他模型回退到真实手部。 */
  const left =
    model.getObjectByName(character.id === 'shiranui' ? 'biped_bone117' : 'bip01_l_hand') ?? model;
  const right =
    model.getObjectByName(character.id === 'shiranui' ? 'biped_bone139' : 'bip01_r_hand') ?? model;
  const leftPoint = new Vector3();
  const rightPoint = new Vector3();
  const center = new Vector3();
  let elapsed = 0;
  /** previous 标记播放实例变化；切换时以上一帧可见强度为起点。 */
  let previous: PetPlayback | undefined;
  let strength = 0.12;
  let outgoingStrength = strength;
  return {
    addBookEffect: (kind, asset) => {
      if (kind === 'butterfly') {
        bookButterflies = createPetBookButterflies(model, asset);
        layer.add(bookButterflies.group);
      } else {
        heart = createPetBookHeart(model, asset.scene);
        layer.add(heart.group);
      }
    },
    setPixelScale: (scale) => {
      sparks.setPixelScale(scale);
      emitter?.setPixelScale(scale);
    },
    update: (delta, playback) => {
      elapsed += delta;
      /** 不知火使用原版 GIM 的 MatrixToBone 平移；挂点随真实骨骼缩放旋转。 */
      if (character.id === 'shiranui') {
        leftPoint.set(1.0355, 0.1699, 0.0142).applyMatrix4(left.matrixWorld);
        rightPoint.set(0.0637, -0.1104, -0.0043).applyMatrix4(right.matrixWorld);
      } else {
        left.getWorldPosition(leftPoint);
        right.getWorldPosition(rightPoint);
      }
      center.copy(leftPoint).add(rightPoint).multiplyScalar(0.5);
      /** target 使用原版展示标注的起止时刻，其他轨迹属于桌宠适配。 */
      const target = petEffectStrength(playback);
      if (
        previous?.instance !== playback.instance ||
        previous?.name !== playback.name ||
        playback.time < (previous?.time ?? 0)
      )
        outgoingStrength = strength;
      previous = playback;
      strength = outgoingStrength + (target - outgoingStrength) * (playback.weight ?? 1);
      heart?.update(playback);
      /** butterflyWeight 使独立原版飞蝶与常驻蝶饰连续接续。 */
      const butterflyWeight = bookButterflies?.update(playback) ?? 0;
      for (const cue of events.read(playback)) {
        emitter?.emit(leftPoint, Math.ceil(cue.amount / 2));
        emitter?.emit(rightPoint, Math.floor(cue.amount / 2));
      }
      sparks.update(elapsed, strength, leftPoint, rightPoint);
      butterflies?.update(elapsed, strength, center, 1 - butterflyWeight);
      emitter?.update(delta, strength, leftPoint, rightPoint);
      ribbons?.update(delta, strength, leftPoint, rightPoint);
    },
    render: (renderer, camera) => {
      /** autoClear 保留调用前设置，确保后续帧仍能透明清屏。 */
      const autoClear = renderer.autoClear;
      renderer.autoClear = false;
      try {
        renderer.render(layer, camera);
      } finally {
        renderer.autoClear = autoClear;
      }
    },
    dispose: () => {
      sparks.dispose();
      butterflies?.dispose();
      emitter?.dispose();
      ribbons?.dispose();
      bookButterflies?.dispose();
      heart?.dispose();
      layer.clear();
    },
  };
}
