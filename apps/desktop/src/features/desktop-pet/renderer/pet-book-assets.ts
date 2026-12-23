/** @file 按当前角色加载原版书卷展示的附属模型，运行期动态解析协议地址并在关闭后回收迟到资源。 */
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { PetCharacterId } from '../model/pet-catalog';
import { resolvePetAssetUrl } from '../model/pet-model-url';
import { disposePetModel } from './pet-model-resources';

/** 书卷展示附属模型所属包及包内相对路径，不静态写入 `/assets/pets/`。 */
const assetSpecs = {
  lantern: { modelId: 'shiranui', relPath: 'backdrop/lantern.glb' },
  water: { modelId: 'shiranui', relPath: 'backdrop/water-flow.glb' },
  butterfly: { modelId: 'shiranui', relPath: 'butterfly/book2-butterfly.glb' },
  heart: { modelId: 'sp-huojinshen', relPath: 'heart/book2-heart.glb' },
} as const;

/** 不同书卷模型分别延迟加载。 */
export type PetBookAsset = keyof typeof assetSpecs;

/** 各角色实际引用的展示附属模型映射，未知动态角色默认无额外附属包。 */
const characterAssets: Readonly<Record<string, readonly PetBookAsset[]>> = {
  ootengu: [],
  shiranui: ['lantern', 'water', 'butterfly'],
  'sp-huojinshen': ['heart'],
};

/**
 * 创建角色专用展示资源加载器。
 * @param character 当前角色。
 * @param loaded 将有效资产交给渲染层。
 * @returns 预载与停止回调。
 */
export function createPetBookAssets(
  character: PetCharacterId,
  loaded: (kind: PetBookAsset, asset: GLTF) => void,
) {
  /** pending 合并重复请求，失败后可在下次播放重试。 */
  const pending = new Set<PetBookAsset>();
  const required = characterAssets[character] ?? [];
  let disposed = false;
  return {
    /** 只为当前角色请求对应资源，同一批模型共用解析器。@returns 无返回值。 */
    load(): void {
      if (disposed) return;
      /** requested 为尚未发起或需要重试的资产，loader 在本批中共享。 */
      const requested = required.filter((kind) => !pending.has(kind));
      if (!requested.length) return;
      const loader = import('three/addons/loaders/GLTFLoader.js').then(
        ({ GLTFLoader }) => new GLTFLoader(),
      );
      for (const kind of requested) {
        pending.add(kind);
        const spec = assetSpecs[kind];
        const url = resolvePetAssetUrl(spec.modelId, spec.relPath);
        void loader
          .then((parser) => (disposed ? undefined : parser.loadAsync(url)))
          .then((asset) => {
            if (!asset) return;
            if (disposed) disposePetModel(asset.scene);
            else loaded(kind, asset);
          })
          .catch(() => {
            pending.delete(kind);
          });
      }
    },
    /** 释放回调由实际渲染层持有；加载中的迟到模型在这里回收。@returns 无返回值。 */
    dispose(): void {
      disposed = true;
    },
  };
}
