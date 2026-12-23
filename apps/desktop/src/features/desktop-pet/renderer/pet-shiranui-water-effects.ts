/** @file 回放蝶舞原版月面、光束和连续水波。 */
import {
  AdditiveBlending,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  type Camera,
  type Texture,
} from 'three';
import type { ShiranuiTextures } from './pet-shiranui-textures';
import {
  createShiranuiColorTrack,
  sampleShiranuiTrack,
  shiranuiMoonCue,
  shiranuiWaterTilt,
} from './pet-shiranui-timeline';

/** book2_5.sfx 的月面、光束、波纹起始与时长，单位秒。 */
const moonLifetime = 5;
const lightLifetime = 6;
const rippleStart = 1.1;
const rippleEmission = 0.6;
const rippleRate = 3;
/** 月面中心仍透出桌面，贴图自身的透明度负责边缘过渡。 */
const moonStrength = 0.6;
/** 桌面线性混合中的光束亮度按游戏暗场的边缘微光校正。 */
const lightStrength = 0.1;
/** 保留月面纹理，降低固定近景下波纹覆盖倒影的强度。 */
const rippleStrength = 0.37;
/** 每圈使用原版 0.5–0.8 秒随机范围内的固定寿命和初始相位。 */
const rippleSamples = [
  { lifetime: 0.62, phase: 0.72 },
  { lifetime: 0.76, phase: 2.9 },
];
/** 月面及光束在首秒展开，超过一秒保持最大比例。 */
const moonGrowth = [
  [0, 0],
  [0.1508, 0.7875],
  [1, 1],
] as const;
const lightGrowth = [
  [0, 0],
  [0.1543, 3.15],
  [0.3994, 3.75],
  [1, 4],
] as const;
/** 原版归一化时间、透明度及色调，发射器的颜色以单粒子时钟计。 */
const moonColor = createShiranuiColorTrack([
  [0, 0, 255, 186, 167],
  [0.2997, 255, 255, 207, 211],
  [0.7825, 255, 255, 207, 211],
  [1, 0, 255, 186, 167],
]);
const lightColor = createShiranuiColorTrack([
  [0, 0, 255, 183, 121],
  [0.0976, 26, 255, 184, 143],
  [0.5753, 26, 255, 167, 136],
  [0.6756, 26, 255, 158, 144],
  [1, 0, 255, 161, 99],
]);
const rippleColor = createShiranuiColorTrack([
  [0, 108, 255, 210, 33],
  [0.6522, 131, 255, 227, 22],
  [1, 0, 255, 136, 0],
]);

/** @param material 当前图层材质。@param texture 已加载的原版贴图。@returns 无返回值。 */
function setTexture(material: MeshBasicMaterial, texture: Texture): void {
  if (material.map === texture) return;
  material.map = texture;
  material.needsUpdate = true;
}

/** @param scale 当前角色比例。@param textures 两次舞蹈共享的原版贴图。@returns 贴图层及生命周期。 */
export function createShiranuiWaterEffects(scale: number, textures: ShiranuiTextures) {
  /** geometry 供月面、光束与两次波纹共用。 */
  const group = new Group();
  const geometry = new PlaneGeometry(1, 1);
  const moon = new Mesh(
    geometry,
    new MeshBasicMaterial({
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
    }),
  );
  const light = new Mesh(
    geometry,
    new MeshBasicMaterial({
      transparent: true,
      depthWrite: false,
    }),
  );
  /** 波纹发射窗口只用于出生时刻，发出后按各自寿命播放。 */
  const ripples = Array.from({ length: Math.ceil(rippleEmission * rippleRate) }, () => {
    const ripple = new Mesh(
      geometry,
      new MeshBasicMaterial({
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        blending: AdditiveBlending,
      }),
    );
    ripple.name = 'shiranui-ripple';
    ripple.position.set(0, 0.23, -1.2 * scale);
    ripple.renderOrder = 3;
    return ripple;
  });
  moon.name = 'shiranui-moon';
  moon.position.set(0, 0.18, -1.2 * scale);
  moon.rotation.x = shiranuiWaterTilt - Math.PI / 2;
  light.name = 'shiranui-light';
  light.position.set(14 * scale, 26 * scale, -35);
  light.renderOrder = -1;
  /** parts 只销毁自身材质，共用贴图由舞蹈背景统一回收。 */
  const parts = [moon, light, ...ripples];
  group.add(...parts);
  return {
    group,
    /** @param time 蝶舞片段秒数。@param opacity 本次舞蹈的混合权重。@param camera 当前人物相机。@returns 无返回值。 */
    update(time: number, opacity: number, camera: Camera): void {
      /** age 为 book2_5.sfx 局部时钟。 */
      const age = time - shiranuiMoonCue;
      const moonTexture = textures.get('moon');
      moon.visible = Boolean(moonTexture) && age >= 0 && age < moonLifetime;
      if (moonTexture && moon.visible) {
        setTexture(moon.material, moonTexture);
        /** size 为原版直径与首秒展开轨道的乘积。 */
        const size = 12 * scale * sampleShiranuiTrack(moonGrowth, age);
        moon.scale.set(size, size, 1);
        moonColor(moon.material, age / moonLifetime, opacity * moonStrength);
      }
      /** 光束的桌面宽高保留式神录边缘的微光，首秒按原版 X 轨道变化。 */
      const lightTexture = textures.get('light');
      light.visible = Boolean(lightTexture) && age >= 0 && age < lightLifetime;
      if (lightTexture && light.visible) {
        setTexture(light.material, lightTexture);
        light.quaternion.copy(camera.quaternion);
        light.scale.set(12 * scale * sampleShiranuiTrack(lightGrowth, age), 30 * scale, 1);
        lightColor(light.material, age / lightLifetime, opacity * lightStrength);
      }
      const rippleTexture = textures.get('ripple');
      ripples.forEach((ripple, index) => {
        /** phase 随每圈自己的出生时间和寿命推进。 */
        const sample = rippleSamples[index];
        const phase = (age - rippleStart - index / rippleRate) / sample.lifetime;
        ripple.visible = Boolean(rippleTexture) && phase > 0 && phase < 1;
        if (!rippleTexture || !ripple.visible) return;
        setTexture(ripple.material, rippleTexture);
        ripple.scale.setScalar(20 * scale * phase);
        ripple.rotation.set(
          shiranuiWaterTilt - Math.PI / 2,
          0,
          sample.phase + (phase * sample.lifetime * Math.PI) / 2,
        );
        rippleColor(ripple.material, phase, opacity * rippleStrength);
      });
    },
    /** 释放本次回放的平面与材质。@returns 无返回值。 */
    dispose(): void {
      for (const part of parts) part.material.dispose();
      geometry.dispose();
      group.clear();
    },
  };
}
