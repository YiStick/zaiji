/** @file 按蝶舞动作动态加载原版贴图，统一管理不同回放共享的纹理且不向安装包静态打包贴图。 */
import { RepeatWrapping, SRGBColorSpace, TextureLoader, type Texture } from 'three';
import { resolvePetAssetUrl } from '../model/pet-model-url';

/** 蝶步韶华背景贴图在模型包内的相对路径；水纹噪声按数据纹理读取。 */
const relPaths = {
  moon: 'backdrop/moon.png',
  light: 'backdrop/light.png',
  ripple: 'backdrop/ripple.png',
  mask: 'backdrop/flow-mask.png',
  noiseA: 'backdrop/flow-noise-a.png',
  noiseB: 'backdrop/flow-noise-b.png',
  lanternSprites: 'backdrop/lantern-sprites.png',
  lightStreak: 'backdrop/light-streak.png',
} as const;

/** @param changed 新贴图到达时请求重绘。@returns 供舞蹈图层读取的纹理与加载接口。 */
export function createShiranuiTextures(changed: () => void) {
  /** pending 合并加载请求，textures 只保存本场景已解码的贴图。 */
  const pending = new Set<keyof typeof relPaths>();
  const textures = new Map<keyof typeof relPaths, Texture>();
  let disposed = false;
  return {
    /** 加载当前角色使用的本机贴图，失败后可随下次展示重试。@returns 无返回值。 */
    load(): void {
      if (disposed) return;
      /** requested 只包含尚未加载或失败的贴图，重复播放直接复用。 */
      const requested = (Object.keys(relPaths) as (keyof typeof relPaths)[]).filter(
        (name) => !pending.has(name),
      );
      if (!requested.length) return;
      /** loader 为本批请求共用的贴图加载器。 */
      const loader = new TextureLoader();
      for (const name of requested) {
        pending.add(name);
        const url = resolvePetAssetUrl('shiranui', relPaths[name]);
        void loader.loadAsync(url).then(
          (texture) => {
            if (disposed) {
              texture.dispose();
              return;
            }
            if (name === 'mask' || name === 'noiseA' || name === 'noiseB') {
              texture.wrapS = RepeatWrapping;
              texture.wrapT = RepeatWrapping;
            } else {
              texture.colorSpace = SRGBColorSpace;
            }
            textures.set(name, texture);
            changed();
          },
          () => pending.delete(name),
        );
      }
    },
    /** @param name 贴图用途。@returns 已完成解码的贴图，加载中返回空。 */
    get(name: keyof typeof relPaths): Texture | null {
      return textures.get(name) ?? null;
    },
    /** 释放已加载及随后到达的纹理。@returns 无返回值。 */
    dispose(): void {
      disposed = true;
      textures.forEach((texture) => texture.dispose());
      textures.clear();
    },
  };
}

/** 舞蹈背景加载一次，各绘制层只读取贴图。 */
export type ShiranuiTextures = ReturnType<typeof createShiranuiTextures>;
