/** @file 验证所有模型共用的超采样预算、实际 MSAA 回退、跨屏监听和透明材质边界。 */
import {
  applyStageModelQuality as applyPetModelQuality,
  readStageMaterialQuality as readPetMaterialQuality,
  resolveStageRenderResolution as petRenderResolution,
  watchDevicePixelRatio as watchPetDeviceRatio,
} from '@zaiji/stage3d/core';
import { readFile } from 'node:fs/promises';
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, Texture, type WebGLRenderer } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { disposePetModel } from '../src/features/desktop-pet/renderer/pet-model-resources';

afterEach(() => vi.restoreAllMocks());

describe('所有桌宠共用渲染质量', () => {
  it('按默认均衡档与极致/超清档计算绘制分辨率，并限制极端尺寸和显卡边长', () => {
    expect(petRenderResolution(1, 364, 323, 8192)).toEqual({ pixelRatio: 1, particleScale: 1 });
    expect(petRenderResolution(1.5, 364, 323, 8192)).toEqual({
      pixelRatio: 1.5,
      particleScale: 1,
    });
    expect(petRenderResolution(1, 364, 323, 8192, 'ultra')).toEqual({
      pixelRatio: 2,
      particleScale: 2,
    });
    expect(petRenderResolution(1.5, 364, 323, 8192, 'ultra')).toEqual({
      pixelRatio: 3,
      particleScale: 2,
    });
    expect(petRenderResolution(2, 364, 323, 8192, 'ultra').pixelRatio).toBe(3);
    expect(petRenderResolution(Number.NaN, 0, 0, 8192, 'high').pixelRatio).toBe(1.5);
    /** limited 保障未来更大画布也不会无限增加 GPU 绘制预算。 */
    const limited = petRenderResolution(4, 1600, 900, 1024, 'high');
    expect(limited.pixelRatio * 1600).toBeLessThanOrEqual(1024);
    expect(limited.pixelRatio ** 2 * 1600 * 900).toBeLessThanOrEqual(1_200_000);
  });

  it('只有实际多重采样生效时启用透明覆盖，并按硬件上限过滤纹理', () => {
    /** renderer 只模拟硬件读数，不把请求参数等同于实际能力。 */
    const renderer = {
      capabilities: { getMaxAnisotropy: () => 4 },
      getContextAttributes: () => ({ antialias: true }),
      getContext: () => ({ SAMPLES: 32937, getParameter: () => 4 }),
    };
    expect(readPetMaterialQuality(renderer as unknown as WebGLRenderer)).toMatchObject({
      alphaToCoverage: true,
      anisotropy: 4,
    });
    renderer.getContext = () => ({ SAMPLES: 32937, getParameter: () => 0 });
    expect(readPetMaterialQuality(renderer as unknown as WebGLRenderer).alphaToCoverage).toBe(
      false,
    );
    renderer.getContextAttributes = () => ({ antialias: false });
    expect(readPetMaterialQuality(renderer as unknown as WebGLRenderer).alphaToCoverage).toBe(
      false,
    );
    expect(readPetMaterialQuality(renderer as unknown as WebGLRenderer, 4).alphaToCoverage).toBe(
      true,
    );
    expect(readPetMaterialQuality(renderer as unknown as WebGLRenderer, 0).alphaToCoverage).toBe(
      false,
    );
  });

  it('只平滑透明裁切材质，不改变普通半透明面、原始阈值和共享纹理归属', () => {
    /** cutout、blend、solid 覆盖三种材质，texture 同时被多个网格使用。 */
    const texture = new Texture();
    const cutout = new MeshBasicMaterial({ alphaTest: 0.35, map: texture });
    const blend = new MeshBasicMaterial({
      transparent: true,
      opacity: 0.4,
      alphaTest: 0.05,
      map: texture,
    });
    const solid = new MeshBasicMaterial();
    const root = new Group();
    root.add(new Mesh(new BoxGeometry(), [cutout, blend, solid]));
    root.add(new Mesh(new BoxGeometry(), cutout));
    const version = texture.version;
    applyPetModelQuality(root, { alphaToCoverage: true, anisotropy: 8 });
    expect(cutout.alphaToCoverage).toBe(true);
    expect(cutout.alphaTest).toBe(0.35);
    expect(cutout.premultipliedAlpha).toBe(true);
    expect(blend.alphaToCoverage).toBe(false);
    expect(blend.opacity).toBe(0.4);
    expect(solid.alphaToCoverage).toBe(false);
    expect(texture.anisotropy).toBe(8);
    expect(texture.version).toBe(version + 1);
    applyPetModelQuality(root, { alphaToCoverage: false, anisotropy: 8 });
    expect(cutout.alphaToCoverage).toBe(false);
    expect(texture.version).toBe(version + 1);
    disposePetModel(root);
  });

  it.each(['ootengu', 'shiranui', 'sp-huojinshen'])(
    '实际 %s 模型的全部裁切子网格统一生效，不改模型数量和网格',
    async (name) => {
      /** loader 只隔离纹理解码，其他网格、材质和骨骼来自正式 GLB。 */
      const bytes = await readFile(`public/assets/pets/${name}-3d/${name}.glb`);
      const loader = new GLTFLoader().register(() => ({
        name: 'quality-texture-placeholder',
        loadTexture: async () => new Texture(),
      }));
      const asset = await loader.parseAsync(new Uint8Array(bytes).buffer, '');
      const meshes: Mesh[] = [];
      asset.scene.traverse((node) => {
        if (node instanceof Mesh) meshes.push(node);
      });
      const geometries = meshes.map((mesh) => mesh.geometry);
      applyPetModelQuality(asset.scene, { alphaToCoverage: true, anisotropy: 8 });
      /** materials 汇总所有真实材质，验证不是仅为某个角色或某个子网格开启。 */
      const materials = meshes.flatMap((mesh) =>
        Array.isArray(mesh.material) ? mesh.material : [mesh.material],
      );
      expect(materials.length).toBeGreaterThan(1);
      expect(
        materials
          .filter((material) => material.alphaTest > 0 && !material.transparent)
          .every((material) => material.alphaToCoverage),
      ).toBe(true);
      expect(meshes.map((mesh) => mesh.geometry)).toEqual(geometries);
      disposePetModel(asset.scene);
    },
  );

  it('连续跨 DPI 显示器时重新绑定查询，关闭后移除最后一个监听', () => {
    /** listeners 模拟当前媒体查询监听；remove 检查旧监听被正确解绑。 */
    const listeners: Array<() => void> = [];
    const remove = vi.fn();
    vi.spyOn(window, 'matchMedia').mockImplementation(
      () =>
        ({
          addEventListener: (_type: string, listener: () => void) => listeners.push(listener),
          removeEventListener: remove,
        }) as unknown as MediaQueryList,
    );
    const changed = vi.fn();
    const stop = watchPetDeviceRatio(changed);
    listeners[0]();
    listeners[1]();
    expect(changed).toHaveBeenCalledTimes(2);
    expect(listeners).toHaveLength(3);
    stop();
    expect(remove).toHaveBeenCalledTimes(3);
  });
});
