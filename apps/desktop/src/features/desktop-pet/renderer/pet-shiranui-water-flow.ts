/** @file 用原版水面网格和两张噪声贴图回放蝶舞的流动波光。 */
import { DoubleSide, Group, Mesh, ShaderMaterial, Vector3, type Object3D } from 'three';
import type { ShiranuiTextures } from './pet-shiranui-textures';
import { sampleShiranuiTrack, shiranuiMoonCue, shiranuiWaterTilt } from './pet-shiranui-timeline';

/** book2_5.sfx 水面模型的出现时刻、寿命与 InputAlpha 曲线。 */
const start = shiranuiMoonCue + 1.1;
const lifetime = 0.8;
/** 桌面近景中使流动波光留在月面周围，控制线性合成亮度。 */
const flowStrength = 0.055;
const alpha = [
  [0, 0],
  [0.3145, 0.3456],
  [0.5645, 0.35],
  [1, 0.35],
] as const;
/** 原版 turbulence_model.fx 的双层偏移；保留纹理空间的源色，再进入线性合成。 */
const fragmentShader = `
  uniform sampler2D maskMap;
  uniform sampler2D noiseA;
  uniform sampler2D noiseB;
  uniform float age;
  uniform float opacity;
  uniform vec3 tint;
  varying vec2 coordinate;
  void main() {
    vec2 driftA = texture2D(noiseA, coordinate * 2.0 + vec2(0.8 * age, 0.0)).rg - 0.5;
    vec2 driftB = texture2D(noiseB, coordinate + vec2(0.6 * age, 0.0)).rg - 0.5;
    vec2 maskUV = coordinate * vec2(0.8, 1.0) - vec2(0.3, 0.0);
    vec4 wave = texture2D(maskMap, maskUV + 0.1 * (driftA + driftB));
    vec4 color = sRGBTransferEOTF(vec4(min(2.0 * tint * wave.rgb, 1.0), 1.0));
    gl_FragColor = vec4(color.rgb, min(2.0 * opacity * wave.a, 1.0));
  }
`;

/** @param scale 当前角色比例。@param textures 场景共享的水面贴图。@returns 水面节点及可重复回放接口。 */
export function createShiranuiWaterFlow(scale: number, textures: ShiranuiTextures) {
  /** group 以桌面水线显示原版 XZ 平面，多个回放共享源几何。 */
  const group = new Group();
  group.position.set(0, 0.16, -1.2 * scale);
  group.rotation.x = shiranuiWaterTilt;
  group.scale.setScalar(0.25 * scale);
  group.visible = false;
  /** uniforms 只存当前片段时钟与已经解码的共享纹理。 */
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    uniforms: {
      maskMap: { value: null },
      noiseA: { value: null },
      noiseB: { value: null },
      age: { value: 0 },
      opacity: { value: 0 },
      tint: { value: new Vector3(128 / 255, 121 / 255, 91 / 255) },
    },
    vertexShader: `
      varying vec2 coordinate;
      void main() {
        coordinate = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader,
  });
  return {
    group,
    /** @param source 原版 GLB 的水面网格。@returns 无返回值。 */
    setSource(source: Object3D): void {
      group.clear();
      source.traverse((node) => {
        if (!(node instanceof Mesh)) return;
        /** surface 只替换材质，直接复用源模型的 UV 与顶点。 */
        const surface = new Mesh(node.geometry, material);
        surface.name = 'shiranui-water-flow';
        surface.renderOrder = 2;
        group.add(surface);
      });
    },
    /** @param time 蝶舞片段秒数。@param opacity 本次舞蹈的混合权重。@returns 无返回值。 */
    update(time: number, opacity: number): void {
      /** age、progress 为原版模型轨道的时间和归一化进度。 */
      const age = time - start;
      const progress = age / lifetime;
      const mask = textures.get('mask');
      const noiseA = textures.get('noiseA');
      const noiseB = textures.get('noiseB');
      group.visible = opacity > 0 && age >= 0 && progress < 1 && Boolean(mask && noiseA && noiseB);
      if (!group.visible) return;
      /** 末尾留出两帧收束，避免固定取景中短波光硬切。 */
      const tail = Math.min(1, (1 - progress) / 0.08);
      material.uniforms.age.value = age;
      material.uniforms.opacity.value =
        opacity * flowStrength * tail * sampleShiranuiTrack(alpha, progress);
      material.uniforms.maskMap.value = mask;
      material.uniforms.noiseA.value = noiseA;
      material.uniforms.noiseB.value = noiseB;
    },
    /** 网格和贴图由场景统一释放。@returns 无返回值。 */
    dispose(): void {
      material.dispose();
      group.clear();
    },
  };
}
