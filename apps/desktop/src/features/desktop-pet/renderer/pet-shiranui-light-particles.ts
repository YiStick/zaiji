/** @file 按原版时序绘制蝶舞中的远处灯影与下落细光。 */
import {
  AdditiveBlending,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  NormalBlending,
  PlaneGeometry,
  ShaderMaterial,
} from 'three';
import type { ShiranuiTextures } from './pet-shiranui-textures';
import { shiranuiLanternCue, shiranuiMoonCue } from './pet-shiranui-timeline';

/** 原版 book2_1 与 book2_5 中灯影、细光的起点、发射窗口、发射率与寿命。 */
const emitters = {
  lanternSprites: {
    cue: shiranuiLanternCue,
    length: 0.5,
    rate: 25,
    life: 1.8,
    lifeRange: 0.7,
    preEmit: true,
  },
  lightStreak: {
    cue: shiranuiMoonCue + 0.002,
    length: 4,
    rate: 15,
    life: 0.6,
    lifeRange: 0.6,
    preEmit: false,
  },
};

/** 顶点以固定发射样本和片段时间推导当前位置，拖动暂停与重播均可复现。 */
const vertexShader = `
  attribute vec4 particle;
  uniform float time;
  uniform float opacity;
  uniform float modelScale;
  uniform bool lantern;
  varying vec2 coordinate;
  varying vec4 lightColor;
  vec4 streakColor(float phase) {
    vec4 begin = vec4(255.0, 125.0, 108.0, 0.0) / 255.0;
    vec4 peak = vec4(255.0, 101.0, 84.0, 78.0) / 255.0;
    vec4 middle = vec4(255.0, 115.0, 84.0, 33.0) / 255.0;
    vec4 end = vec4(255.0, 86.0, 44.0, 0.0) / 255.0;
    if (phase < 0.1781) return mix(begin, peak, phase / 0.1781);
    if (phase < 0.5873) return mix(peak, middle, (phase - 0.1781) / 0.4092);
    return mix(middle, end, (phase - 0.5873) / 0.4127);
  }
  void main() {
    float age = time - particle.x;
    float phase = age / particle.y;
    coordinate = uv;
    lightColor = vec4(0.0);
    if (phase <= 0.0 || phase >= 1.0) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    float angle = particle.z * 2.39996323;
    float spread = fract(particle.z * 0.618034);
    float height = fract(particle.z * 0.414214);
    vec3 origin;
    vec2 size;
    if (lantern) {
      origin = vec3(22.0 * cos(angle) - 1.3 * age,
        -4.0 + height * 23.0 + 1.5 * age + age * age, -27.825428 + 6.0 * sin(angle));
      size = vec2(2.0 * mix(0.3, 0.7, spread) * mix(1.2, 2.0, phase));
      float alpha = min(1.0, min(phase / 0.2089, (1.0 - phase) / 0.2414));
      lightColor = vec4(1.0, 1.0, 1.0, alpha);
      vec2 tile = vec2(mod(particle.w, 2.0), 1.0 - floor(particle.w / 2.0));
      coordinate = (tile + mix(vec2(0.5 / 64.0), vec2(63.5 / 64.0), uv)) * 0.5;
    } else {
      float fall = (1.0 - exp(-0.5 * age)) / 0.5;
      origin = vec3(58.0 * (spread - 0.5),
        48.0 + height * 19.0 - mix(20.0, 50.0, fract(particle.z * 0.754878)) * fall,
        -32.0);
      size = mix(0.5, 1.0, height) * vec2(2.0 * mix(0.3, 0.1, phase), 40.0);
      lightColor = streakColor(phase);
    }
    lightColor.a *= opacity;
    vec4 view = modelViewMatrix * vec4(origin * modelScale, 1.0);
    view.xy += position.xy * size * modelScale;
    gl_Position = projectionMatrix * view;
  }
`;
/** 灯影取图集透明度，细光用原版灰度贴图作为加光强度。 */
const fragmentShader = `
  uniform sampler2D atlas;
  uniform bool lantern;
  varying vec2 coordinate;
  varying vec4 lightColor;
  void main() {
    vec4 texel = texture2D(atlas, coordinate);
    vec4 tint = sRGBTransferEOTF(lightColor);
    if (lantern) gl_FragColor = vec4(texel.rgb, texel.a * tint.a);
    else gl_FragColor = vec4(tint.rgb, texel.r * tint.a);
  }
`;

/** @param scale 当前角色比例。@param textures 场景共享的原版贴图。@returns 两个背景发射器。 */
export function createShiranuiLightParticles(scale: number, textures: ShiranuiTextures) {
  /** plane 仅提供实例共用的面片，粒子的出生信息在构造时一次上传。 */
  const group = new Group();
  const plane = new PlaneGeometry(1, 1);
  const layers = (Object.keys(emitters) as (keyof typeof emitters)[]).map((name) => {
    /** emitter 对应一条原版轨道，frames 每个粒子选用图集中的固定画格。 */
    const emitter = emitters[name];
    const lantern = name === 'lanternSprites';
    const count = Math.ceil(emitter.length * emitter.rate);
    const seeds = new Float32Array(count * 4);
    for (let index = 0; index < count; index++) {
      /** seed 使生命周期和分布在每次舞蹈回放时一致。 */
      const seed = (index + 1) * 0.732051;
      seeds.set(
        [
          (index + (emitter.preEmit ? 0 : 1)) / emitter.rate,
          emitter.life + emitter.lifeRange * (seed % 1),
          index + 1,
          (index * 3 + Math.floor(index / 4)) % 4,
        ],
        index * 4,
      );
    }
    const geometry = new InstancedBufferGeometry();
    geometry.setIndex(plane.index);
    geometry.setAttribute('position', plane.attributes.position);
    geometry.setAttribute('uv', plane.attributes.uv);
    geometry.setAttribute('particle', new InstancedBufferAttribute(seeds, 4));
    geometry.instanceCount = count;
    const material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: lantern ? NormalBlending : AdditiveBlending,
      uniforms: {
        atlas: { value: null },
        lantern: { value: lantern },
        time: { value: 0 },
        opacity: { value: 0 },
        modelScale: { value: scale },
      },
      vertexShader,
      fragmentShader,
    });
    const mesh = new Mesh(geometry, material);
    mesh.name = `shiranui-${name}`;
    mesh.frustumCulled = false;
    mesh.renderOrder = lantern ? 4 : -1;
    group.add(mesh);
    return { name, emitter, mesh, material };
  });
  return {
    group,
    /** @param time 蝶舞片段秒数。@param opacity 舞蹈画面的混合权重。@returns 无返回值。 */
    update(time: number, opacity: number): void {
      for (const { name, emitter, mesh, material } of layers) {
        /** age 是当前发射器的局部时钟，最后一粒可活到发射窗口结束之后。 */
        const age = time - emitter.cue;
        const atlas = textures.get(name);
        mesh.visible =
          Boolean(atlas) && age >= 0 && age < emitter.length + emitter.life + emitter.lifeRange;
        if (!mesh.visible) continue;
        material.uniforms.atlas.value = atlas;
        material.uniforms.time.value = age;
        material.uniforms.opacity.value = opacity;
      }
    },
    /** 释放实例几何与材质，贴图由舞蹈背景统一回收。@returns 无返回值。 */
    dispose(): void {
      for (const { mesh, material } of layers) {
        mesh.geometry.dispose();
        material.dispose();
      }
      group.clear();
    },
  };
}
