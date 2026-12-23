/** @file 验证真实 Three.js 动作结束后的连续轮换、触摸插入与骨骼释放。 */
import { AnimationClip, Group, NumberKeyframeTrack, VectorKeyframeTrack } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { nextPetAction } from '../src/features/desktop-pet/model/pet-actions';
import { petCharacters } from '../src/features/desktop-pet/model/pet-catalog';
import { createPetAnimation } from '../src/features/desktop-pet/renderer/pet-animation';

/** 创建短片段，检查真实骨骼通道与边界。@param name 动作名。@returns 验证片段。 */
function clip(name: string): AnimationClip {
  return new AnimationClip(name, 0.2, [new NumberKeyframeTrack('.position[x]', [0, 0.2], [0, 1])]);
}

describe('桌宠骨骼动作循环', () => {
  it('完成片段后自动轮换，触摸完成后恢复日常循环', () => {
    /** root、report 和 player 为真实模型根、动作记录和混合器控制器。 */
    const root = new Group();
    const report = vi.fn();
    const player = createPetAnimation(
      root,
      ['idle', 'idle2', 'watch', 'win', 'touch_head'].map(clip),
      report,
    );
    for (let frame = 0; frame < 50; frame++) player.update(0.04);
    expect(report.mock.calls.flat()).toEqual(
      expect.arrayContaining(['idle', 'idle2', 'watch', 'win']),
    );
    player.interact();
    expect(report).toHaveBeenLastCalledWith('touch_head');
    for (let frame = 0; frame < 10; frame++) player.update(0.04);
    expect(report.mock.calls.at(-1)?.[0]).not.toBe('touch_head');
    player.dispose();
    /** previous 为释放前的回调次数，释放后不再轮换。 */
    const previous = report.mock.calls.length;
    player.update(5);
    expect(report).toHaveBeenCalledTimes(previous);
  });

  it('只使用实际存在的动作，并拒绝没有待机片段的模型', () => {
    expect(nextPetAction(['idle'], 4)).toBe('idle');
    expect(nextPetAction([], 0)).toBeUndefined();
    expect(() => createPetAnimation(new Group(), [clip('walk')], () => {})).toThrow('待机');
  });

  it('不知火循环日常动作，不自动进入战斗二态，点击后仍回到日常', () => {
    /** report 记录实际混合器结束事件触发的动作；player 使用典藏专用顺序。 */
    const report = vi.fn();
    const player = createPetAnimation(
      new Group(),
      ['idle', 'idle2', 'watch', 'win', 'touch_head', 'book', 'book2'].map(clip),
      report,
      petCharacters.shiranui.idleSequence,
      petCharacters.shiranui.interactions,
    );
    for (let frame = 0; frame < 60; frame++) player.update(0.04);
    expect(report.mock.calls.flat()).toEqual(
      expect.arrayContaining(['idle', 'watch', 'win', 'book', 'book2']),
    );
    expect(report.mock.calls.flat()).not.toContain('idle2');
    player.interact();
    expect(report).toHaveBeenLastCalledWith('touch_head');
    for (let frame = 0; frame < 6; frame++) player.update(0.04);
    expect(report).toHaveBeenLastCalledWith('idle');
    expect(nextPetAction(['idle'], 0, [])).toBe('idle');
    player.dispose();
  });

  it('三只桌崽在连续点按和同名重播时都从屏幕当前姿势接续', () => {
    for (const character of Object.values(petCharacters)) {
      /** root 和 player 保留已采样的实际位置；三段片段用于构造明显不同的动作姿势。 */
      const root = new Group();
      const actions = [
        new AnimationClip('idle', 2, [new NumberKeyframeTrack('.position[x]', [0], [0])]),
        new AnimationClip('book', 2, [new NumberKeyframeTrack('.position[x]', [0, 2], [4, 8])]),
        new AnimationClip('pose', 2, [new NumberKeyframeTrack('.position[x]', [0], [10])]),
      ];
      const player = createPetAnimation(root, actions, () => {}, ['idle'], [], character.id);
      player.play('book');
      player.update(0.05);
      /** first 保存淡入到一半的真实位置；连续点按不重置其权重。 */
      const first = root.position.x;
      expect(first).toBeGreaterThan(0);
      expect(first).toBeLessThan(4);
      player.play('pose');
      expect(root.position.x).toBe(first);
      player.update(0.001);
      expect(root.position.x).toBeCloseTo(first, 2);
      player.play('book');
      player.update(0.2);
      expect(root.position.x).toBeCloseTo(4.4, 5);
      /** previous 区分第二次播放同名动作与延续旧片段。 */
      const previous = player.state();
      player.play('book');
      expect(root.position.x).toBeCloseTo(4.4, 5);
      expect(player.state().instance).toBeGreaterThan(previous.instance ?? 0);
      player.update(0.2);
      expect(root.position.x).toBeCloseTo(4.4, 5);
      player.dispose();
    }
  });

  it('按原版的动作对时长收束，并保留越过片段尾部的时间', () => {
    /** root 为同一套轨道的真实绑定对象；idle、book 的动作差异可直接量化。 */
    const root = new Group();
    const actions = [
      new AnimationClip('idle', 1, [new NumberKeyframeTrack('.position[x]', [0], [0])]),
      new AnimationClip('book', 0.5, [new NumberKeyframeTrack('.position[x]', [0], [8])]),
    ];
    const player = createPetAnimation(root, actions, () => {}, ['idle'], [], 'shiranui');
    player.play('book');
    player.update(0.12);
    expect(root.position.x).toBe(8);
    expect(player.transitioning()).toBe(false);
    player.update(0.44);
    expect(player.state().name).toBe('idle');
    expect(player.state().time).toBeCloseTo(0.06, 8);
    expect(root.position.x).toBeCloseTo(4, 5);
    player.update(0.06);
    expect(root.position.x).toBe(0);
    player.dispose();
  });

  it('原版场外隐藏在关键帧边界切换，混合中不会将隐藏物拖过画面', () => {
    /** root 模拟可见骨骼；prop 模拟原版通过场外位移隐藏的网格关节。 */
    const root = new Group();
    const prop = new Group();
    prop.name = 'prop';
    root.add(prop);
    const actions = [
      new AnimationClip('idle', 1, [new VectorKeyframeTrack('prop.position', [0], [0, 0, 0])]),
      new AnimationClip('pose', 1, [
        new VectorKeyframeTrack('prop.position', [0, 0.5, 1], [0, -900, 0, 0, 8, 0, 0, 9, 0]),
      ]),
    ];
    const player = createPetAnimation(root, actions, () => {});
    player.play('pose');
    player.update(0.06);
    expect(prop.position.y).toBe(-900);
    player.update(0.43);
    expect(prop.position.y).toBe(-900);
    player.update(0.02);
    expect(prop.position.y).toBeCloseTo(8.02, 5);
    player.dispose();
  });
});
