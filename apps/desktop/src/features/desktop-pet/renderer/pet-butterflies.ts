/** @file 以原版典藏蝶饰的网格和贴图生成轻量飞蝶，变形与轨迹属于桌宠适配。 */
import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  SkinnedMesh,
  Vector3,
  type Object3D,
} from 'three';

/**
 * 从原版蝶饰中提取已核对的单蝶连通部件，避免把整串衣饰复制成飞蝶。
 * @param indices 已核对 hudie 子网格的原始索引。
 * @returns 完整单蝶的八个原版三角形索引。
 */
function butterflyPart(indices: ArrayLike<number>): number[] {
  /** vertices 从原版网格的六十号顶点扩展同一连通部件；changed 控制扩展结束。 */
  const vertices = new Set([60]);
  let changed = true;
  while (changed) {
    changed = false;
    for (let face = 0; face < indices.length; face += 3) {
      /** triangle 是当前原始三角形，不按坐标或颜色猜测部件。 */
      const triangle = [indices[face], indices[face + 1], indices[face + 2]];
      if (!triangle.some((vertex) => vertices.has(vertex))) continue;
      triangle.forEach((vertex) => {
        if (!vertices.has(vertex)) {
          vertices.add(vertex);
          changed = true;
        }
      });
    }
  }
  /** part 只保留同一单蝶部件，其他原版衣饰仍由主模型播放。 */
  const part: number[] = [];
  for (let face = 0; face < indices.length; face += 3) {
    if (vertices.has(indices[face])) part.push(indices[face], indices[face + 1], indices[face + 2]);
  }
  return part;
}

/** 飞蝶层控制器，材质贴图与主体共享但不接管其释放。 */
interface PetButterflies {
  /** 独立特效层中的飞蝶群。 */
  group: Group;
  /** 参数为累计秒数、展示强度、中心点和过渡可见比例。 */
  update: (time: number, strength: number, center: Vector3, visibility?: number) => void;
  /** 释放自建几何体与材质，保留主体纹理。 */
  dispose: () => void;
}

/**
 * 复制已核对的蝶饰子网格，只提取其实际索引覆盖的顶点。
 * @param root 已加载的典藏角色模型。
 * @returns 飞蝶群；其他角色或不匹配资源返回空值。
 */
export function createPetButterflies(root: Object3D): PetButterflies | undefined {
  /** source 是 GIM 第一子网格 hudie：256 个三角形，共用身体原图集。 */
  let source: SkinnedMesh | undefined;
  root.traverse((node) => {
    if (
      node instanceof SkinnedMesh &&
      node.geometry.index?.count === 768 &&
      node.material instanceof MeshBasicMaterial &&
      node.material.name === 's1_buzhihuo'
    )
      source = node;
  });
  if (!source || !(source.material instanceof MeshBasicMaterial)) return undefined;
  /** materialSource 在闭包中保留经过收窄的原版蝶饰材质。 */
  const materialSource = source.material;
  /** indices、uv、point 读取原版几何体，不复制整个五万顶点缓冲。 */
  const indices = source.geometry.index;
  const uv = source.geometry.getAttribute('uv');
  const point = new Vector3();
  if (!indices || !uv) return undefined;
  /** part 为经源网格检查的单蝶，不复制整串蝶饰。 */
  const part = butterflyPart(indices.array);
  if (part.length !== 24) return undefined;
  const positions = new Float32Array(part.length * 3);
  const coordinates = new Float32Array(part.length * 2);
  for (let vertex = 0; vertex < part.length; vertex++) {
    /** original 为源模型实际顶点索引，保留原 UV 和蝶饰轮廓。 */
    const original = part[vertex];
    source.getVertexPosition(original, point).toArray(positions, vertex * 3);
    coordinates[vertex * 2] = uv.getX(original);
    coordinates[vertex * 2 + 1] = uv.getY(original);
  }
  /** geometry 仅包含蝶饰，归一到约两个世界单位宽度。 */
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(coordinates, 2));
  geometry.computeBoundingBox();
  if (!geometry.boundingBox) {
    geometry.dispose();
    return undefined;
  }
  const center = geometry.boundingBox.getCenter(new Vector3());
  const size = geometry.boundingBox.getSize(new Vector3());
  geometry.translate(-center.x, -center.y, -center.z);
  /** scale 保持蝶饰原始长宽比例，避免按屏幕宽高拉伸。 */
  const scale = 2.2 / Math.max(size.x, size.y, size.z);
  geometry.scale(scale, scale, scale);
  /** base 保存归一后的原坐标；attribute 用于共用的轻微振翅形变。 */
  const attribute = geometry.getAttribute('position');
  const base = new Float32Array(attribute.array);
  /** group 汇总独立飞蝶，butterflies 共用几何体但分别控制透明度。 */
  const group = new Group();
  const butterflies = Array.from({ length: 8 }, () => {
    /** material 只克隆材质参数，原图集继续与主体共享。 */
    const material = materialSource.clone();
    material.transparent = true;
    /** 飞蝶使用常规半透明混合，不继承主体的透明裁切覆盖采样。 */
    material.alphaToCoverage = false;
    material.depthWrite = false;
    material.depthTest = false;
    material.alphaTest = 0.05;
    material.side = DoubleSide;
    const mesh = new Mesh(geometry, material);
    group.add(mesh);
    return mesh;
  });
  return {
    group,
    update: (time, strength, origin, visibility = 1) => {
      group.visible = visibility > 0;
      for (let vertex = 0; vertex < attribute.count; vertex++) {
        attribute.setZ(
          vertex,
          base[vertex * 3 + 2] + Math.abs(base[vertex * 3]) * Math.sin(time * 17) * 0.65,
        );
      }
      attribute.needsUpdate = true;
      butterflies.forEach((mesh, index) => {
        /** 待机只保留两只小蝶，舞蹈时其余蝶影随强度淡入。 */
        mesh.visible = index < 2 || strength > 0.16;
        /** angle、radius 形成围绕人物而非铺满桌面的疏朗轨迹。 */
        const angle = time * (0.65 + index * 0.025) + index * 2.4;
        const radius = 7 + index * 0.9;
        mesh.position.set(
          origin.x + Math.cos(angle) * radius,
          index < 2
            ? origin.y + Math.sin(angle * 1.7) * 2
            : 3 + index * 2.4 + Math.sin(angle * 1.7),
          origin.z + 2 + Math.sin(angle) * 4,
        );
        mesh.rotation.set(
          Math.sin(angle) * 0.2,
          Math.sin(time * 2 + index) * 0.6,
          Math.sin(angle) * 0.3,
        );
        mesh.scale.setScalar((0.8 + (index % 3) * 0.2) * (0.6 + strength * 0.4));
        /** opacity 保留待机和表演各自的强度，再乘当前特效层的过渡比例。 */
        const opacity =
          index < 2 ? 0.32 + strength * 0.45 : Math.min(0.9, Math.max(0, strength - 0.12) * 0.95);
        mesh.material.opacity = opacity * visibility;
      });
    },
    dispose: () => {
      geometry.dispose();
      butterflies.forEach((mesh) => mesh.material.dispose());
      group.clear();
    },
  };
}
