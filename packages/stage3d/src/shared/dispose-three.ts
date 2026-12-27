/** @file Three.js 对象树深度显存释放工具（含骨骼纹理、几何体、材质数组与 ImageBitmap 回收）。 */
import { SkinnedMesh, Texture, type Material, type Object3D } from "three";

/** 释放单张纹理并关闭已解码的 CPU 侧 ImageBitmap。 */
function disposeTextureDeep(tex: Texture): void {
  const bitmap: unknown = tex.source?.data;
  if (typeof ImageBitmap !== "undefined" && bitmap instanceof ImageBitmap) {
    bitmap.close();
  }
  tex.dispose();
}

/** 释放单个材质及其挂载的全部纹理槽位（含 ShaderMaterial uniforms 纹理）。 */
export function disposeMaterialDeep(material: Material): void {
  for (const val of Object.values(material)) {
    if (val instanceof Texture) {
      disposeTextureDeep(val);
    }
  }
  const uniforms = (
    material as unknown as { uniforms?: Record<string, { value?: unknown }> }
  ).uniforms;
  if (uniforms) {
    for (const uniform of Object.values(uniforms)) {
      if (uniform?.value instanceof Texture) {
        disposeTextureDeep(uniform.value);
      }
    }
  }
  material.dispose();
}

/** 统计结果便于单测与诊断日志核验 GPU 资源回收数量。 */
export interface DisposeStats {
  geometries: number;
  materials: number;
}

/** 已执行共享显存深度释放的根节点标记键，防止外部缓存误复用已销毁模型。 */
export const DISPOSED_ROOT_MARK = "__zaijiDisposed" as const;

/** 判断指定 Three.js 根节点是否已被深度释放。 */
export function isDisposedThreeRoot(root: Object3D): boolean {
  return root.userData?.[DISPOSED_ROOT_MARK] === true;
}

/**
 * 递归遍历并彻底释放 Three.js 子树中的骨骼纹理、几何体、材质与贴图显存。
 * @param root 待释放的根节点。
 * @param shared 是否同时释放共享网格、材质与贴图；为 false 时仅释放克隆蒙皮骨骼纹理。
 * @returns 释放的几何体与材质计数。
 */
export function disposeThreeSubtree(
  root: Object3D,
  shared = true,
): DisposeStats {
  const stats: DisposeStats = { geometries: 0, materials: 0 };
  const seenGeometries = new Set<unknown>();
  const seenMaterials = new Set<Material>();

  root.traverse((node) => {
    if (node instanceof SkinnedMesh && node.skeleton) {
      node.skeleton.dispose();
    }
    if (!shared) return;
    const meshLike = node as unknown as {
      geometry?: { dispose: () => void };
      material?: Material | Material[];
    };
    if (meshLike.geometry && !seenGeometries.has(meshLike.geometry)) {
      seenGeometries.add(meshLike.geometry);
      meshLike.geometry.dispose();
      stats.geometries += 1;
    }
    const mats = Array.isArray(meshLike.material)
      ? meshLike.material
      : meshLike.material
        ? [meshLike.material]
        : [];
    for (const mat of mats) {
      if (mat && !seenMaterials.has(mat)) {
        seenMaterials.add(mat);
        disposeMaterialDeep(mat);
        stats.materials += 1;
      }
    }
  });

  if (shared) {
    root.userData[DISPOSED_ROOT_MARK] = true;
    root.removeFromParent();
    root.clear();
  }
  return stats;
}
