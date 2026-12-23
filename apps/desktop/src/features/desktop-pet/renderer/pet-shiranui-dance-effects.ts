/** @file 组合一次蝶舞的月面、水纹、孔明灯和细光，供重播时交叠淡入淡出。 */
import { Group, type Camera, type Object3D } from 'three';
import { createShiranuiLanterns } from './pet-shiranui-lanterns';
import { createShiranuiLightParticles } from './pet-shiranui-light-particles';
import type { ShiranuiTextures } from './pet-shiranui-textures';
import { createShiranuiWaterEffects } from './pet-shiranui-water-effects';
import { createShiranuiWaterFlow } from './pet-shiranui-water-flow';

/** @param scale 当前角色比例。@param textures 两次回放共享的纹理。@returns 独立回放的可见状态和图层。 */
export function createShiranuiDanceEffects(scale: number, textures: ShiranuiTextures) {
  /** group 管理当前时间点的特效，源模型与贴图由舞蹈背景持有。 */
  const group = new Group();
  const water = createShiranuiWaterEffects(scale, textures);
  const flow = createShiranuiWaterFlow(scale, textures);
  const lights = createShiranuiLightParticles(scale, textures);
  let lanterns: ReturnType<typeof createShiranuiLanterns> | undefined;
  group.add(water.group, flow.group, lights.group);
  group.visible = false;
  const effect = {
    group,
    /** time 和 opacity 记录这一层上一帧实际绘制的时间和混合权重。 */
    time: 0,
    opacity: 0,
    /** @param source 游戏原版孔明灯模型。@returns 无返回值。 */
    setLantern(source: Object3D): void {
      lanterns?.dispose();
      lanterns = createShiranuiLanterns(source, scale);
      group.add(lanterns.group);
    },
    setWaterFlow: flow.setSource,
    /** @param camera 当前相机，供朝向镜头的光束使用。@returns 无返回值。 */
    draw(camera: Camera): void {
      group.visible = effect.opacity > 0;
      if (!group.visible) return;
      water.update(effect.time, effect.opacity, camera);
      flow.update(effect.time, effect.opacity);
      lights.update(effect.time, effect.opacity);
      lanterns?.update(effect.time, effect.opacity);
    },
    /** 释放本层独占材质与几何。@returns 无返回值。 */
    dispose(): void {
      lanterns?.dispose();
      lights.dispose();
      flow.dispose();
      water.dispose();
      group.clear();
    },
  };
  return effect;
}
