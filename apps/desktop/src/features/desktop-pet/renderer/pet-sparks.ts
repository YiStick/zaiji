/** @file 渲染低数量的星火或风中微光，使用 GPU 点精灵，不创建位图或全屏粒子。 */
import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Points,
  ShaderMaterial,
  type Vector3,
} from 'three';
import type { PetCharacterId } from '../model/pet-catalog';

/** 限制常驻粒子数量，展示时也不扩展到整个屏幕。 */
const sparkCount = 64;

/**
 * 创建共享渲染器中的微光层，坐标与人物处于相同世界空间。
 * @param character 当前形象，用于选择星火或风的配色。
 * @returns 粒子节点、更新与释放方法。
 */
export function createPetSparks(character: PetCharacterId) {
  /** position、size、alpha 是实际 GPU 属性；直接更新属性，避免修改构造时被复制的数组。 */
  const position = new Float32BufferAttribute(new Float32Array(sparkCount * 3), 3);
  const size = new Float32BufferAttribute(new Float32Array(sparkCount), 1);
  const alpha = new Float32BufferAttribute(new Float32Array(sparkCount), 1);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', position);
  geometry.setAttribute('sparkSize', size);
  geometry.setAttribute('sparkAlpha', alpha);
  /** material 的柔和径向渐变限制中心亮度，不执行后处理或强闪光。 */
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: false,
    uniforms: {
      tint: { value: new Color(character === 'shiranui' ? '#ffc478' : '#b9dcff') },
      pixelScale: { value: 1 },
    },
    vertexShader: `
      attribute float sparkSize;
      attribute float sparkAlpha;
      uniform float pixelScale;
      varying float opacity;
      void main() {
        opacity = sparkAlpha;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = sparkSize * pixelScale;
      }
    `,
    fragmentShader: `
      uniform vec3 tint;
      varying float opacity;
      void main() {
        float radius = length(gl_PointCoord - vec2(0.5)) * 2.0;
        float glow = pow(max(0.0, 1.0 - radius), 2.2);
        gl_FragColor = vec4(tint, glow * opacity);
      }
    `,
  });
  const points = new Points(geometry, material);
  points.frustumCulled = false;
  return {
    points,
    /** 保持微光的原有屏幕尺寸。@param scale 超采样校正倍率。@returns 无返回值。 */
    setPixelScale(scale: number): void {
      material.uniforms.pixelScale.value = scale;
    },
    /** 更新局部轨迹，手部锚点取自主模型骨骼。@param time 累计秒数。@param strength 展示强度。@param left 左侧锚点。@param right 右侧锚点。@returns 无返回值。 */
    update(time: number, strength: number, left: Vector3, right: Vector3): void {
      for (let index = 0; index < sparkCount; index++) {
        /** phase 控制单粒子生命；angle 与 radius 限制在人物周围。 */
        const phase = (time * 0.32 + index * 0.618) % 1;
        const angle = index * 2.4 + time * 0.6;
        const radius = 2 + (index % 9) * 0.9;
        const anchor = index % 2 ? left : right;
        position.setXYZ(
          index,
          anchor.x * 0.5 + Math.cos(angle) * radius,
          1 + phase * 23,
          anchor.z + Math.sin(angle) * 4,
        );
        size.setX(index, (2.5 + (index % 4)) * (0.6 + strength));
        alpha.setX(index, Math.sin(phase * Math.PI) * strength * 0.8);
      }
      position.needsUpdate = true;
      size.needsUpdate = true;
      alpha.needsUpdate = true;
    },
    dispose: () => {
      geometry.dispose();
      material.dispose();
    },
  };
}
