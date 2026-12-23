/** @file 验证真实粒子寿命、挂点独立运动与轨迹清理，避免重复爆发、穿帮长线和暂停漂移。 */
import { Mesh, Points, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { createPetEffectEvents } from '../src/features/desktop-pet/renderer/pet-effect-events';
import { createPetEmitter } from '../src/features/desktop-pet/renderer/pet-emitter';
import { createPetRibbons } from '../src/features/desktop-pet/renderer/pet-ribbons';

describe('不知火粒子与扇羽拖尾', () => {
  it('按原版标注只触发一次，重播同名动作重新触发，切换动作不补发旧事件', () => {
    /** events 跟随真实播放实例编号，而非另设定时器。 */
    const events = createPetEffectEvents();
    expect(events.read({ name: 'book2', time: 0.5, duration: 5.2, instance: 1 })).toHaveLength(0);
    expect(
      events.read({ name: 'book2', time: 1.02, duration: 5.2, instance: 1 }).map((cue) => cue.name),
    ).toEqual(['fx_book3', 'fx_book2']);
    expect(events.read({ name: 'book2', time: 1.02, duration: 5.2, instance: 1 })).toHaveLength(0);
    expect(events.read({ name: 'book2', time: 1.02, duration: 5.2, instance: 2 })).toHaveLength(2);
    expect(events.read({ name: 'idle', time: 1.5, duration: 2, instance: 3 })).toHaveLength(0);
    expect(
      events
        .read({ name: 'book', time: 0.1, duration: 4.4667, instance: 4 })
        .map((cue) => cue.name),
    ).toEqual(['fx_book1']);
    expect(events.read({ name: 'book', time: 0, duration: 4.4667, instance: 4 })).toHaveLength(0);
    expect(events.read({ name: 'book', time: 0.6, duration: 4.4667, instance: 4 })).toHaveLength(2);
  });

  it('粒子留在出生的世界空间，暂停完全稳定，连续发射受固定池容量限制', () => {
    /** emitter 具有真实 GPU 缓冲，不依赖 WebGL 上下文。 */
    const emitter = createPetEmitter();
    const origin = new Vector3(-3, 12, 0);
    emitter.emit(origin, 500);
    emitter.update(0.05, 0, origin, origin);
    const positions = emitter.points.geometry.getAttribute('position');
    const alpha = emitter.points.geometry.getAttribute('particleAlpha');
    expect(positions.count).toBe(96);
    expect(Math.max(...alpha.array)).toBeGreaterThan(0);
    const paused = Array.from(positions.array);
    emitter.update(0, 1, new Vector3(500, 500, 500), origin);
    expect(Array.from(positions.array)).toEqual(paused);
    emitter.update(0.05, 0, new Vector3(500, 500, 500), origin);
    expect(Math.max(...positions.array)).toBeLessThan(15);
    /** 过期后只允许低频新发射的粒子存活，旧的爆发不会常驻。 */
    for (let step = 0; step < 50; step++) emitter.update(0.05, 0, origin, origin);
    expect(Array.from(alpha.array).filter((value) => value > 0).length).toBeLessThan(8);
    const release = vi.spyOn(emitter.points.material, 'dispose');
    emitter.dispose();
    expect(release).toHaveBeenCalledOnce();
    expect(emitter.points).toBeInstanceOf(Points);
  });

  it('拖尾从挂点开始，静止后消散，换动作清空且暂停不再上传缓冲', () => {
    /** ribbons 两侧共享预算，但各自保存历史世界坐标。 */
    const ribbons = createPetRibbons();
    const point = new Vector3(5, 12, 2);
    ribbons.update(0.04, 1, point, point);
    const mesh = ribbons.group.children[0];
    expect(mesh).toBeInstanceOf(Mesh);
    if (!(mesh instanceof Mesh)) throw new Error('缺少真实拖尾网格');
    const positions = mesh.geometry.getAttribute('position');
    const opacity = mesh.geometry.getAttribute('ribbonAlpha');
    expect(positions.getX(38)).toBe(5);
    point.x += 1;
    ribbons.update(0.04, 1, point, point);
    const paused = Array.from(positions.array);
    ribbons.update(0, 1, new Vector3(100, 100, 100), point);
    expect(Array.from(positions.array)).toEqual(paused);
    for (let step = 0; step < 15; step++) ribbons.update(0.04, 1, point, point);
    expect(Math.max(...opacity.array)).toBe(0);
    point.x += 1;
    ribbons.update(0.04, 1, point, point);
    expect(Math.max(...opacity.array)).toBeGreaterThan(0);
    ribbons.reset();
    expect(Math.max(...opacity.array)).toBe(0);
    ribbons.dispose();
    expect(ribbons.group.children).toHaveLength(0);
  });
});
