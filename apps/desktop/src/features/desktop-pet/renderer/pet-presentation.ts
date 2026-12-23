/** @file 在桌崽的鼠标采样之后合成展示背景、附属模型和粒子。 */
import type { StageRenderSurface } from '@zaiji/stage3d/core';
import type { Camera, Object3D, Scene, WebGLRenderer } from 'three';
import type { PetCharacter } from '../model/pet-catalog';
import type { PetPlayback } from './pet-animation';
import { createPetBookAssets } from './pet-book-assets';
import { createPetEffects } from './pet-effects';
import { disposePetModel } from './pet-model-resources';
import { createShiranuiBackdrop } from './pet-shiranui-backdrop';

/**
 * 管理主体模型就绪后使用的展示背景和特效。
 * @param character 当前形象。
 * @param canvas 同步展示状态的画布。
 * @param surface 主体和特效共用的绘制表面。
 * @param changed 附属资源就绪后的重绘请求。
 * @returns 展示资源的生命周期和合成接口。
 */
export function createPetPresentation(
  character: PetCharacter,
  canvas: HTMLCanvasElement,
  surface: StageRenderSurface,
  changed: () => void,
) {
  /** model 等待主体就绪；backdrop 在蝶步韶华首次跳舞时才建立透明舞蹈图层。 */
  let model: Object3D | undefined;
  let backdrop: ReturnType<typeof createShiranuiBackdrop> | undefined;
  /** effects 管理角色共用及专属粒子。 */
  let effects: ReturnType<typeof createPetEffects> | undefined;
  /** pixelScale 缓存首个 resize 到模型就绪之间的采样倍率。 */
  let pixelScale = 1;
  /** assets 管理迟到的附属 GLB，释放后不会交给旧场景。 */
  const assets = createPetBookAssets(character.id, (kind, asset) => {
    if (kind === 'lantern' && backdrop) backdrop.setLantern(asset.scene);
    else if (kind === 'water' && backdrop) backdrop.setWaterFlow(asset.scene);
    else if ((kind === 'butterfly' || kind === 'heart') && effects)
      effects.addBookEffect(kind, asset);
    else disposePetModel(asset.scene);
    changed();
  });
  return {
    /** @param readyModel 已就绪的原版模型。@returns 无返回值。 */
    attach(readyModel: Object3D): void {
      model = readyModel;
      effects = createPetEffects(readyModel, character);
      effects.setPixelScale(pixelScale);
    },
    /** 按当前动作准备专属资源。@param name 原版片段名。@returns 无返回值。 */
    prepare(name: string): void {
      if (!model || (name !== 'book' && name !== 'book2')) return;
      if (character.id === 'shiranui') backdrop ??= createShiranuiBackdrop(model, canvas, changed);
      if (name === 'book2') {
        backdrop?.load();
        assets.load();
      }
    },
    /** @param scale 点精灵相对画布的采样倍率。@returns 无返回值。 */
    resize(scale: number): void {
      pixelScale = scale;
      effects?.setPixelScale(scale);
    },
    /** @param scene 主体场景。@param camera 人物相机。@param renderer 共享渲染器。@param delta 未暂停秒数。@param playback 当前动作。@param modelRendered 主体模型是否已在命中采样阶段绘制过，默认 true。@returns 无返回值。 */
    draw(
      scene: Scene,
      camera: Camera,
      renderer: WebGLRenderer,
      delta: number,
      playback: PetPlayback,
      modelRendered = true,
    ): void {
      let staged = false;
      backdrop?.draw(
        playback,
        camera,
        (background) => {
          staged = true;
          surface.stage(scene, camera, background);
        },
        delta,
      );
      if (!modelRendered && !staged) {
        surface.model(scene, camera, false);
      }
      effects?.update(delta, playback);
      surface.effects(() => effects?.render(renderer, camera));
    },
    /** 系统减少动态效果时清除已退场的背景状态。@returns 无返回值。 */
    hide(): void {
      backdrop?.hide();
    },
    /** 回收背景、附属模型、粒子及迟到的加载结果。@returns 无返回值。 */
    dispose(): void {
      model = undefined;
      assets.dispose();
      effects?.dispose();
      backdrop?.dispose();
    },
  };
}
