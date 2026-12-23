/** @file 验证蝶步韶华舞蹈的动作衔接、倒影绑定与独占资源释放。 */
import {
  Bone,
  BoxGeometry,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  Skeleton,
  SkinnedMesh,
  Texture,
  TextureLoader,
  Vector3,
  type PlaneGeometry,
  type Scene,
} from 'three';
import { describe, expect, it, vi } from 'vitest';
import { createShiranuiBackdrop } from '../src/features/desktop-pet/renderer/pet-shiranui-backdrop';
import { createShiranuiReflection } from '../src/features/desktop-pet/renderer/pet-shiranui-reflection';

describe('蝶步韶华式神录舞蹈背景', () => {
  it('两段舞蹈共用倒影，连续打断时保留图层直至淡出', () => {
    /** canvas 只提供场景状态数据，材质和骨骼仍由真实 Three 对象实现。 */
    const canvas = { dataset: {} } as HTMLCanvasElement;
    const backdrop = createShiranuiBackdrop(new Group(), canvas, vi.fn());
    const camera = new OrthographicCamera();
    const render = vi.fn<(scene: Scene) => void>();
    backdrop.draw(
      { name: 'book', time: 0.1, duration: 4.46, instance: 1, weight: 0.5 },
      camera,
      render,
    );
    expect(canvas.dataset.petStage).toBe('book');
    const danceLayer = render.mock.lastCall?.[0];
    expect(danceLayer?.background).toBeNull();
    backdrop.draw(
      { name: 'book2', time: 0, duration: 5.2, instance: 2, weight: 0 },
      camera,
      render,
    );
    expect(canvas.dataset.petStage).toBe('book2');
    expect(render).toHaveBeenLastCalledWith(danceLayer);
    backdrop.draw(
      { name: 'book2', time: 2.3, duration: 5.2, instance: 2, weight: 1 },
      camera,
      render,
    );
    expect(render).toHaveBeenLastCalledWith(danceLayer);
    backdrop.draw(
      { name: 'touch_head', time: 0.1, duration: 3.6, instance: 3, weight: 0.5 },
      camera,
      render,
    );
    expect(canvas.dataset.petStage).toBe('book2');
    backdrop.draw({ name: 'idle', time: 0, duration: 2, instance: 4, weight: 0 }, camera, render);
    expect(canvas.dataset.petStage).toBe('book2');
    backdrop.draw({ name: 'idle', time: 0.2, duration: 2, instance: 4, weight: 1 }, camera, render);
    expect(canvas.dataset.petStage).toBeUndefined();
    expect(render).toHaveBeenCalledTimes(5);
    backdrop.dispose();
  });

  it('蝶舞重播时旧水波继续消退，且同一张贴图只释放一次', async () => {
    /** texture 模拟已解码原图，load 仍走真实异步加载交接。 */
    const texture = new Texture<HTMLImageElement>();
    const dispose = vi.spyOn(texture, 'dispose');
    const load = vi.spyOn(TextureLoader.prototype, 'loadAsync').mockImplementation(async (path) => {
      return path.endsWith('/ripple.png') ? texture : new Texture<HTMLImageElement>();
    });
    const canvas = { dataset: {} } as HTMLCanvasElement;
    const backdrop = createShiranuiBackdrop(new Group(), canvas, vi.fn());
    const camera = new OrthographicCamera();
    const render = vi.fn<(scene: Scene) => void>();
    /** @param instance 本次蝶舞编号。@param time 片段秒数。@param weight 混合权重。@returns 当前实际可见的波纹。 */
    function draw(instance: number, time: number, weight: number) {
      backdrop.draw({ name: 'book2', time, duration: 5.2, instance, weight }, camera, render);
      const visible: Mesh<PlaneGeometry, MeshBasicMaterial>[] = [];
      render.mock.lastCall?.[0].traverseVisible((node) => {
        if (node.name === 'shiranui-ripple' && node instanceof Mesh) visible.push(node);
      });
      return visible;
    }
    try {
      backdrop.load();
      backdrop.load();
      await Promise.resolve();
      expect(load.mock.calls.filter(([path]) => path.endsWith('/ripple.png'))).toHaveLength(1);
      /** 两圈各有出生时间，第二圈会在发射窗口关闭后继续展开。 */
      const ripples = draw(1, 2.58, 1);
      expect(ripples).toHaveLength(2);
      expect(ripples[0].scale.x).toBeGreaterThan(ripples[1].scale.x);
      const before = ripples[1].material.opacity;
      expect(draw(2, 0, 0)).toEqual(ripples);
      expect(ripples[1].material.opacity).toBe(before);
      draw(2, 0.06, 0.5);
      expect(ripples[1].material.opacity).toBeCloseTo(before * 0.5);
      expect(draw(2, 0.12, 1)).toHaveLength(0);
      expect(draw(2, 2.9, 1)).toHaveLength(1);
      expect(draw(2, 3.22, 1)).toHaveLength(0);
    } finally {
      backdrop.dispose();
      load.mockRestore();
    }
    expect(dispose).toHaveBeenCalledOnce();
  });

  it('倒影共享已变换骨架，独立释放且保留人物网格与贴图', () => {
    /** model 使用非单位缩放与偏移，重现真实桌崽的置中和旋转。 */
    const model = new Group();
    model.position.set(2, 5, 3);
    model.scale.setScalar(1.15);
    model.rotation.y = 0.15;
    const geometry = new BoxGeometry();
    const texture = new Texture();
    const material = new MeshBasicMaterial({ map: texture });
    const mesh = new SkinnedMesh(geometry, material);
    const bone = new Bone();
    const skeleton = new Skeleton([bone]);
    mesh.bind(skeleton, new Matrix4());
    model.add(mesh, bone);
    model.updateMatrixWorld(true);
    /** mirror 为实际派生网格，更新世界矩阵后仍只镜像一次。 */
    const mirror = createShiranuiReflection(model);
    mirror.update(1);
    mirror.group.updateMatrixWorld(true);
    const reflected = mirror.group.children[0] as SkinnedMesh;
    expect(reflected.geometry).toBe(geometry);
    expect(reflected.skeleton).toBe(skeleton);
    const reflectedMaterial = reflected.material as MeshBasicMaterial;
    expect(reflectedMaterial.map).toBe(texture);
    expect(reflectedMaterial).not.toBe(material);
    const point = new Vector3(2, 5, 3).applyMatrix4(reflected.matrixWorld);
    expect(point.x).toBeCloseTo(2);
    expect(point.z).toBeCloseTo(3);
    expect(point.y).toBeLessThan(0);
    const disposeGeometry = vi.spyOn(geometry, 'dispose');
    const disposeTexture = vi.spyOn(texture, 'dispose');
    const disposeReflected = vi.spyOn(reflectedMaterial, 'dispose');
    mirror.dispose();
    expect(disposeGeometry).not.toHaveBeenCalled();
    expect(disposeTexture).not.toHaveBeenCalled();
    expect(disposeReflected).toHaveBeenCalledOnce();
    expect(mirror.group.children).toHaveLength(0);
    geometry.dispose();
    material.dispose();
    texture.dispose();
  });
});
