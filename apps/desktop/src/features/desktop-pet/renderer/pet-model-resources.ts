/** @file 释放桌宠三维模型占用的几何体、材质、贴图和骨骼纹理（薄委托至 @zaiji/stage3d/core）。 */
import { disposeThreeSubtree } from '@zaiji/stage3d/core';
import type { Object3D } from 'three';

/**
 * 释放异步加载完成但已关闭的模型，或正常卸载后的 GPU 资源。
 * @param root 需要释放的模型根节点。
 * @param shared 是否同时释放共享网格、贴图及材质；克隆蒙皮仅释放自身骨骼纹理。
 * @returns 无返回值。
 */
export function disposePetModel(root: Object3D, shared = true): void {
  disposeThreeSubtree(root, shared);
}
