/** @file Three.js GLTFLoader 按需动态加载的二进制模型解析与支持竞态取消的异步加载器。 */
import type {
  Stage3DLoadedPayload,
  Stage3DModelLoader,
  Stage3DModelSpec,
} from "../types.ts";
import { disposeThreeSubtree } from "./dispose-three.ts";

/**
 * 按需懒加载 GLTFLoader 并将内存中的 GLB 二进制缓冲区解析为 Three.js 场景根与动作剪辑列表。
 * @param buffer 标准 glTF 2.0 二进制字节流。
 * @param resourcePath 可选外部纹理相对基准路径。
 * @returns 解析完成的根节点与骨骼动画剪辑。
 */
export async function parseGlbArrayBuffer(
  buffer: ArrayBuffer,
  resourcePath = "",
): Promise<Stage3DLoadedPayload> {
  const { GLTFLoader } =
    await import("three/examples/jsm/loaders/GLTFLoader.js");
  return new Promise<Stage3DLoadedPayload>((resolve, reject) => {
    const loader = new GLTFLoader();
    loader.parse(
      buffer,
      resourcePath,
      (gltf) => {
        resolve({
          root: gltf.scene,
          animations: gltf.animations ?? [],
        });
      },
      (err) => {
        reject(err instanceof Error ? err : new Error(String(err)));
      },
    );
  });
}

/**
 * 创建基于标准 fetch 的 GLB 模型加载器（支持角色 ID 到真实静态地址的重映射与解码后 AbortSignal 显存回收）。
 * @param urlOverrides 可选角色或皮肤 ID 对应的本地静态 URL 字典。
 * @returns Stage3DModelLoader 异步加载函数。
 */
export function createFetchGlbLoader(
  urlOverrides: Readonly<Record<string, string>> = {},
): Stage3DModelLoader {
  return async (
    spec: Stage3DModelSpec,
    signal: AbortSignal,
  ): Promise<Stage3DLoadedPayload> => {
    const resolvedUrl = urlOverrides[spec.id] ?? spec.glbUrl;
    const response = await fetch(resolvedUrl, { signal });
    if (!response.ok) {
      throw new Error(`加载 3D 模型失败 (${response.status}): ${resolvedUrl}`);
    }
    const buffer = await response.arrayBuffer();
    if (signal.aborted) {
      throw new DOMException("模型切模已取消", "AbortError");
    }
    const slashIdx = resolvedUrl.lastIndexOf("/");
    const baseDir = slashIdx >= 0 ? resolvedUrl.slice(0, slashIdx + 1) : "";
    const payload = await parseGlbArrayBuffer(buffer, baseDir);
    if (signal.aborted) {
      disposeThreeSubtree(payload.root);
      throw new DOMException("模型切模已取消", "AbortError");
    }
    return payload;
  };
}
