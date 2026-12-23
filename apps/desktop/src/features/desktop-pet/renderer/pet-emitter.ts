/** @file 使用固定粒子池补充舞蹈星火；粒子在出生锚点独立运动、淡出回收，不在骨骼移动时瞬移。 */
import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Points,
  ShaderMaterial,
  Vector3,
} from 'three';

/** 限制同时存活的粒子，不因长时间待机或连续点击增加 GPU 对象。 */
const capacity = 96;

/** 为每个序号产生稳定的零到一采样，不依赖系统随机数或帧率。@param seed 粒子序号。@returns 零到一的数值。 */
function noise(seed: number): number {
  /** value 为确定性的低成本采样。 */
  const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return value - Math.floor(value);
}

/** 创建低数量的星火发射器，使用透明混合以兼容浅色桌面。@returns 节点、帧更新、发射与释放接口。 */
export function createPetEmitter() {
  /** position、alpha、size 是实际上传的属性；velocity、age、life 是固定容量的 CPU 状态。 */
  const position = new Float32BufferAttribute(new Float32Array(capacity * 3), 3);
  const alpha = new Float32BufferAttribute(new Float32Array(capacity), 1);
  const size = new Float32BufferAttribute(new Float32Array(capacity), 1);
  const velocity = Array.from({ length: capacity }, () => new Vector3());
  const age = new Float32Array(capacity);
  const life = new Float32Array(capacity);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', position);
  geometry.setAttribute('particleAlpha', alpha);
  geometry.setAttribute('particleSize', size);
  /** material 将柔光与细小星芒画在一个点精灵内，不使用后处理或额外画布。 */
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: false,
    uniforms: { tint: { value: new Color('#f4c479') }, pixelScale: { value: 1 } },
    vertexShader: `
      attribute float particleAlpha;
      attribute float particleSize;
      uniform float pixelScale;
      varying float opacity;
      void main() {
        opacity = particleAlpha;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = particleSize * pixelScale;
      }
    `,
    fragmentShader: `
      uniform vec3 tint;
      varying float opacity;
      void main() {
        vec2 p = abs(gl_PointCoord - vec2(0.5)) * 2.0;
        float core = pow(max(0.0, 1.0 - length(p)), 2.0);
        float star = pow(max(0.0, 1.0 - p.x * p.y * 24.0), 3.0);
        star *= pow(max(0.0, 1.0 - max(p.x, p.y)), 1.5);
        gl_FragColor = vec4(tint, max(core, star * 0.55) * opacity);
      }
    `,
  });
  const points = new Points(geometry, material);
  points.frustumCulled = false;
  /** cursor 回收最早占用的槽；serial 改变每批轨迹；remainder 保存跨帧发射小数；sizeDirty 避免无发射时上传尺寸。 */
  let cursor = 0;
  let serial = 1;
  let remainder = 0;
  let sizeDirty = false;

  /** 在真实挂点附近发射，散开速度与寿命均受固定上限约束。@param origin 出生世界坐标。@param count 发射数量。@param burst 是否为标注触发的散开。@returns 无返回值。 */
  function emit(origin: Vector3, count: number, burst = true): void {
    for (let item = 0; item < Math.min(count, capacity); item++) {
      /** slot 是复用槽位；angle、spread、vertical 控制局部散开，不铺满窗口。 */
      const slot = cursor++ % capacity;
      const angle = noise(serial++) * Math.PI * 2;
      const spread = burst ? 2 + noise(serial++) * 5 : 0.5;
      const vertical = burst ? noise(serial++) * 7 - 2 : 1 + noise(serial++) * 2;
      position.setXYZ(slot, origin.x, origin.y, origin.z + 1);
      velocity[slot].set(Math.cos(angle) * spread, vertical, Math.sin(angle) * spread * 0.35);
      age[slot] = 0;
      life[slot] = 0.9 + noise(serial++) * 1.3;
      size.setX(slot, 5 + noise(serial++) * 7);
      alpha.setX(slot, 0);
      sizeDirty = true;
    }
  }

  return {
    points,
    emit,
    /** 保持星火的原有屏幕尺寸。@param scale 超采样校正倍率。@returns 无返回值。 */
    setPixelScale(scale: number): void {
      material.uniforms.pixelScale.value = scale;
    },
    /** 更新存活粒子并持续低量发射，delta 为零时严格保持暂停画面。@param delta 未暂停秒数。@param strength 展示强度。@param left 左扇挂点。@param right 右扇挂点。@returns 无返回值。 */
    update(delta: number, strength: number, left: Vector3, right: Vector3): void {
      if (delta <= 0) return;
      remainder += delta * (2 + strength * 18);
      /** count 不随帧率改变；交替从两侧真实挂点出生。 */
      const count = Math.floor(remainder);
      remainder -= count;
      for (let item = 0; item < count; item++) emit(cursor % 2 ? left : right, 1, false);
      for (let slot = 0; slot < capacity; slot++) {
        if (life[slot] <= 0) continue;
        age[slot] += delta;
        /** progress 同时决定淡入淡出，过期槽不再运动或产生残影。 */
        const progress = age[slot] / life[slot];
        if (progress >= 1) {
          life[slot] = 0;
          alpha.setX(slot, 0);
          continue;
        }
        velocity[slot].multiplyScalar(Math.exp(-delta * 0.8));
        velocity[slot].y += delta * 0.7;
        position.setXYZ(
          slot,
          position.getX(slot) + velocity[slot].x * delta,
          position.getY(slot) + velocity[slot].y * delta,
          position.getZ(slot) + velocity[slot].z * delta,
        );
        alpha.setX(slot, Math.min(1, progress * 8) * Math.pow(1 - progress, 1.4) * 0.9);
      }
      position.needsUpdate = true;
      alpha.needsUpdate = true;
      if (sizeDirty) {
        size.needsUpdate = true;
        sizeDirty = false;
      }
    },
    dispose: () => {
      geometry.dispose();
      material.dispose();
    },
  };
}
