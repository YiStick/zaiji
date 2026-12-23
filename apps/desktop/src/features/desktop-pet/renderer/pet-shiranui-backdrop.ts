/** @file 按蝶步韶华两段舞蹈的时钟合成水面倒影与蝶舞升灯。 */
import { Scene, type Camera, type Object3D } from 'three';
import type { PetPlayback } from './pet-animation';
import { disposePetModel } from './pet-model-resources';
import { createShiranuiDanceEffects } from './pet-shiranui-dance-effects';
import { createShiranuiReflection } from './pet-shiranui-reflection';
import { createShiranuiTextures } from './pet-shiranui-textures';

/** @param model 原版主体。@param canvas 用于报告背景状态。@param changed 附属贴图就绪后的重绘回调。@returns 舞蹈背景的回放与释放接口。 */
export function createShiranuiBackdrop(
  model: Object3D,
  canvas: HTMLCanvasElement,
  changed: () => void,
) {
  /** scene 只参与画面合成，reflection 复用已采样的主体姿势。 */
  const scene = new Scene();
  const reflection = createShiranuiReflection(model);
  /** 两层分别采样正在退场和刚进入的蝶舞，可共享同一组原版资产。 */
  const textures = createShiranuiTextures(changed);
  let incoming = createShiranuiDanceEffects(model.scale.x, textures);
  let outgoing = createShiranuiDanceEffects(model.scale.x, textures);
  let lanternSource: Object3D | undefined;
  let waterSource: Object3D | undefined;
  scene.add(reflection.group, incoming.group, outgoing.group);
  /** opacity、origin 为倒影的当前权重与过渡起点。 */
  let opacity = 0;
  let origin = 0;
  let previous: PetPlayback | undefined;
  /** dance 记住仍在淡出的动作名称；outgoingOrigin 为退场特效开始时的可见权重。 */
  let dance = '';
  let outgoingOrigin = 0;

  /** 清除已退出的背景状态。@returns 无返回值。 */
  function hide(): void {
    delete canvas.dataset.petStage;
    opacity = 0;
    origin = 0;
    incoming.opacity = 0;
    outgoing.opacity = 0;
    outgoingOrigin = 0;
    previous = undefined;
  }

  return {
    load: textures.load,
    /** @param source 蝶舞引用的原版灯模型。@returns 无返回值。 */
    setLantern(source: Object3D): void {
      incoming.setLantern(source);
      outgoing.setLantern(source);
      if (lanternSource) disposePetModel(lanternSource);
      lanternSource = source;
    },
    /** @param source 蝶舞引用的原版水面模型。@returns 无返回值。 */
    setWaterFlow(source: Object3D): void {
      incoming.setWaterFlow(source);
      outgoing.setWaterFlow(source);
      if (waterSource) disposePetModel(waterSource);
      waterSource = source;
    },
    /** @param playback 当前骨骼片段。@param camera 人物相机。@param render 在透明目标合成特效与主体。@param delta 未暂停秒数。@returns 无返回值。 */
    draw(playback: PetPlayback, camera: Camera, render: (scene: Scene) => void, delta = 0): void {
      if (
        playback.instance !== previous?.instance ||
        playback.name !== previous?.name ||
        playback.time < previous.time
      ) {
        origin = opacity;
        /** 保留仍占主要权重的舞蹈特效，快速重复点按时延续已经可见的一层。 */
        if (incoming.opacity >= outgoing.opacity) {
          const entering = outgoing;
          outgoing = incoming;
          incoming = entering;
        }
        outgoingOrigin = outgoing.opacity;
      }
      previous = playback;
      /** 两段舞蹈共享倒影，weight 为当前动作的混合比例。 */
      const active = playback.name === 'book' || playback.name === 'book2';
      const weight = playback.weight ?? 1;
      opacity = origin + (Number(active) - origin) * weight;
      if (opacity <= 0) {
        hide();
        return;
      }
      if (active) dance = playback.name;
      /** 旧舞蹈沿自身时钟继续收势，同名重播从零时刻生成新的一层。 */
      incoming.time = playback.time;
      incoming.opacity = playback.name === 'book2' ? weight : 0;
      outgoing.time += delta;
      outgoing.opacity = outgoingOrigin * (1 - weight);
      canvas.dataset.petStage = dance;
      reflection.update(opacity);
      incoming.draw(camera);
      outgoing.draw(camera);
      render(scene);
    },
    hide,
    /** 停止绘制并回收派生材质与独占资源。@returns 无返回值。 */
    dispose(): void {
      hide();
      incoming.dispose();
      outgoing.dispose();
      textures.dispose();
      if (lanternSource) disposePetModel(lanternSource);
      if (waterSource) disposePetModel(waterSource);
      reflection.dispose();
      scene.clear();
    },
  };
}
