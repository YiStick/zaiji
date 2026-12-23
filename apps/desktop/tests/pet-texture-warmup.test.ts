/** @file 验证贴图预热分批执行、共享去重，以及关闭后不再上传 GPU。 */
import { warmStageTextures as warmPetTextures } from '@zaiji/stage3d/core';
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, Texture, type WebGLRenderer } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';

/** 创建共享两张贴图的多网格。@returns 模型、纹理与 GPU 上传观察点。 */
function fixture() {
  /** root 为模型；map、alphaMap 是被多个网格共享的贴图。 */
  const root = new Group();
  const map = new Texture();
  const alphaMap = new Texture();
  const material = new MeshBasicMaterial({ map, alphaMap });
  const geometry = new BoxGeometry();
  root.add(new Mesh(geometry, material), new Mesh(geometry, [material, material]));
  const initTexture = vi.fn();
  const renderer = { initTexture } as unknown as WebGLRenderer;
  return { root, map, alphaMap, initTexture, renderer };
}

describe('桌宠首帧贴图预热', () => {
  afterEach(() => vi.useRealTimers());

  it('每张贴图只上传一次，上传之间让出任务且不降低贴图质量', async () => {
    vi.useFakeTimers();
    /** asset 是含共享贴图的实际模型，pending 为预热完成结果。 */
    const asset = fixture();
    const pending = warmPetTextures(asset.root, asset.renderer, () => false);
    expect(asset.initTexture).not.toHaveBeenCalled();
    vi.advanceTimersToNextTimer();
    await Promise.resolve();
    expect(asset.initTexture.mock.calls).toEqual([[asset.map]]);
    await vi.runAllTimersAsync();
    expect(await pending).toBe(true);
    expect(asset.initTexture.mock.calls).toEqual([[asset.map], [asset.alphaMap]]);
    expect(asset.map.minFilter).toBe(asset.alphaMap.minFilter);
  });

  it('等待下一批期间关闭场景，剩余贴图不再访问已释放的渲染器', async () => {
    vi.useFakeTimers();
    /** cancelled 模拟场景关闭，asset 的第二张贴图不得再上传。 */
    let cancelled = false;
    const asset = fixture();
    const pending = warmPetTextures(asset.root, asset.renderer, () => cancelled);
    vi.advanceTimersToNextTimer();
    await Promise.resolve();
    cancelled = true;
    await vi.runAllTimersAsync();
    expect(await pending).toBe(false);
    expect(asset.initTexture).toHaveBeenCalledOnce();
  });
});
