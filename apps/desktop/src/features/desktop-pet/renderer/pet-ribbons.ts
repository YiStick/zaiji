/** @file 根据真实扇骨的世界轨迹生成两条短拖尾；历史顶点独立留在空间中并按寿命消散。 */
import {
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  ShaderMaterial,
  Vector3,
} from 'three';

/** 每侧最多保留二十个采样点；几何体和材质终身复用。 */
const samples = 20;
/** 原轨迹保留不到半秒，避免在桌面留下长线。 */
const lifetime = 0.48;

/** 创建一侧扇羽拖尾。@param tint 适配典藏服饰的轻柔颜色。@returns 可采样的拖尾控制器。 */
function createRibbon(tint: string) {
  /** history、birth 保存历史世界位置与出生时间；position、opacity 用于上传 GPU。 */
  const history = Array.from({ length: samples }, () => new Vector3());
  const birth = new Float64Array(samples).fill(-100);
  const position = new Float32BufferAttribute(new Float32Array(samples * 6), 3);
  const opacity = new Float32BufferAttribute(new Float32Array(samples * 2), 1);
  const coordinates = new Float32Array(samples * 4);
  const indices: number[] = [];
  for (let index = 0; index < samples; index++) {
    coordinates.set([index / (samples - 1), 0, index / (samples - 1), 1], index * 4);
    if (index < samples - 1) {
      indices.push(
        index * 2,
        index * 2 + 1,
        index * 2 + 2,
        index * 2 + 1,
        index * 2 + 3,
        index * 2 + 2,
      );
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', position);
  geometry.setAttribute('uv', new Float32BufferAttribute(coordinates, 2));
  geometry.setAttribute('ribbonAlpha', opacity);
  geometry.setIndex(indices);
  /** material 的软边按横向 UV 衰减，透明区域保持零 Alpha。 */
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: false,
    side: DoubleSide,
    uniforms: { tint: { value: new Color(tint) } },
    vertexShader: `
      attribute float ribbonAlpha;
      varying float opacity;
      varying vec2 coordinate;
      void main() {
        opacity = ribbonAlpha;
        coordinate = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 tint;
      varying float opacity;
      varying vec2 coordinate;
      void main() {
        float edge = pow(max(0.0, 1.0 - abs(coordinate.y * 2.0 - 1.0)), 1.5);
        gl_FragColor = vec4(tint, edge * opacity);
      }
    `,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  /** last 保存上次挂点；initialized 防止首次采样连接到世界原点。 */
  const last = new Vector3();
  let initialized = false;
  return {
    mesh,
    /** 清空旧轨迹，切换片段时不连接前后两套姿势。@returns 无返回值。 */
    reset(): void {
      birth.fill(-100);
      opacity.array.fill(0);
      opacity.needsUpdate = true;
      initialized = false;
    },
    /** @param time 未暂停累计秒数。@param strength 当前强度。@param origin 真实扇骨挂点。@returns 无返回值。 */
    update(time: number, strength: number, origin: Vector3): void {
      /** moved 避免静止模型持续堆叠同位置；teleported 避免跨屏拉线。 */
      const moved = initialized ? last.distanceToSquared(origin) : 0;
      const teleported = moved > 64;
      if (teleported) birth.fill(-100);
      if (!initialized || teleported) history.forEach((point) => point.copy(origin));
      if (!initialized || moved > 0.003) {
        for (let index = samples - 1; index > 0; index--) {
          history[index].copy(history[index - 1]);
          birth[index] = birth[index - 1];
        }
        history[0].copy(origin);
        birth[0] = strength > 0.2 ? time : -100;
        last.copy(origin);
        initialized = true;
      }
      for (let index = 0; index < samples; index++) {
        /** fade 随粒子自身寿命衰减；next 用于计算屏幕内轨迹的法线。 */
        const fade = Math.max(0, 1 - (time - birth[index]) / lifetime);
        const next = history[Math.min(index + 1, samples - 1)];
        const dx = next.x - history[index].x;
        const dy = next.y - history[index].y;
        const length = Math.max(Math.hypot(dx, dy), 0.001);
        const width = 0.42 * fade;
        position.setXYZ(
          index * 2,
          history[index].x - (dy / length) * width,
          history[index].y + (dx / length) * width,
          history[index].z + 0.4,
        );
        position.setXYZ(
          index * 2 + 1,
          history[index].x + (dy / length) * width,
          history[index].y - (dx / length) * width,
          history[index].z + 0.4,
        );
        opacity.setX(index * 2, fade * fade * 0.58);
        opacity.setX(index * 2 + 1, fade * fade * 0.58);
      }
      position.needsUpdate = true;
      opacity.needsUpdate = true;
    },
    dispose: () => {
      geometry.dispose();
      material.dispose();
    },
  };
}

/** 创建左右扇羽拖尾，暂停时不采样、不衰减。@returns 双侧拖尾控制器。 */
export function createPetRibbons() {
  /** left、right 各自拥有有限轨迹；time 只按未暂停秒数增加。 */
  const left = createRibbon('#ffe3b0');
  const right = createRibbon('#d5e8fa');
  const group = new Group();
  group.add(left.mesh, right.mesh);
  let time = 0;
  return {
    group,
    reset: () => {
      left.reset();
      right.reset();
    },
    /** @param delta 未暂停秒数。@param strength 当前动作强度。@param a 左侧挂点。@param b 右侧挂点。@returns 无返回值。 */
    update(delta: number, strength: number, a: Vector3, b: Vector3): void {
      if (delta <= 0) return;
      time += delta;
      left.update(time, strength, a);
      right.update(time, strength, b);
    },
    dispose: () => {
      left.dispose();
      right.dispose();
      group.clear();
    },
  };
}
