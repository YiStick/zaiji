/** @file 验证特效更新真实 GPU 属性、遵守原版展示时序并释放独占资源。 */
import type { Scene } from 'three';
import { Group, OrthographicCamera, Vector3, type Camera, type WebGLRenderer } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { petCharacters } from '../src/features/desktop-pet/model/pet-catalog';
import { petEffectStrength } from '../src/features/desktop-pet/renderer/pet-effect-timing';
import { createPetEffects } from '../src/features/desktop-pet/renderer/pet-effects';
import { createPetSparks } from '../src/features/desktop-pet/renderer/pet-sparks';

describe('桌宠展示特效', () => {
  it('更新的是上传到 GPU 的实际缓冲，相同时间保持相同画面且展示结束会减弱', () => {
    /** sparks 使用真实 Three.js 几何体；left、right 模拟真实骨骼提供的位置。 */
    const sparks = createPetSparks('shiranui');
    const left = new Vector3(-3, 12, 0);
    const right = new Vector3(3, 12, 0);
    sparks.update(1.8, 1, left, right);
    /** position、alpha 为实际上传属性，snapshot 检查暂停后的轨迹稳定性。 */
    const position = sparks.points.geometry.getAttribute('position');
    const alpha = sparks.points.geometry.getAttribute('sparkAlpha');
    const snapshot = Array.from(position.array);
    expect(position.count).toBe(64);
    expect(position.getY(10)).toBeGreaterThan(1);
    expect(Math.max(...alpha.array)).toBeGreaterThan(0.6);
    sparks.update(1.8, 1, left, right);
    expect(Array.from(position.array)).toEqual(snapshot);
    sparks.update(1.8, 0.12, left, right);
    expect(Math.max(...alpha.array)).toBeLessThan(0.1);
    sparks.dispose();
  });

  it('原版舞蹈触发前保持微光，在触发后增强，片段结束前淡出', () => {
    expect(petEffectStrength({ name: 'book', time: 0.3, duration: 4.4667 })).toBe(0.12);
    expect(petEffectStrength({ name: 'book', time: 1.8, duration: 4.4667 })).toBe(1);
    expect(petEffectStrength({ name: 'book', time: 4.2, duration: 4.4667 })).toBe(0.12);
    expect(petEffectStrength({ name: 'book2', time: 0.7, duration: 5.2 })).toBe(0.12);
    expect(petEffectStrength({ name: 'book2', time: 2, duration: 5.2 })).toBe(1);
    expect(petEffectStrength({ name: 'idle', time: 1, duration: 2 })).toBe(0.12);
  });

  it('特效叠加不清除主体，绘制失败也恢复渲染器状态，卸载后释放独占资源', () => {
    /** effect 不依赖真实 GPU；renderer 记录绘制时的清屏策略。 */
    const effect = createPetEffects(new Group(), petCharacters.ootengu);
    const renderer = { autoClear: true, render: vi.fn<(scene: Scene, camera: Camera) => void>() };
    const camera = new OrthographicCamera();
    renderer.render.mockImplementation(() => {
      expect(renderer.autoClear).toBe(false);
    });
    effect.update(0.1, { name: 'win', time: 1, duration: 3 });
    effect.render(renderer as unknown as WebGLRenderer, camera);
    expect(renderer.autoClear).toBe(true);
    /** layer 是实际传入的独立场景，不包含主模型。 */
    const layer = renderer.render.mock.calls[0][0];
    expect(layer.children).toHaveLength(1);
    renderer.render.mockImplementation(() => {
      throw new Error('模拟 GPU 失败');
    });
    expect(() => effect.render(renderer as unknown as WebGLRenderer, camera)).toThrow(
      '模拟 GPU 失败',
    );
    expect(renderer.autoClear).toBe(true);
    effect.dispose();
    expect(layer.children).toHaveLength(0);
  });
});
