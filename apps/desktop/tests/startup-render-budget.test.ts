/** @file 验证静止桌宠按需绘制、隐藏停止和释放后迟到回调隔离。 */
import { createStageFrameLoop as createPetFrameLoop } from '@zaiji/stage3d/core';
import { afterEach, expect, it, vi } from 'vitest';
import { reuseSnapshot } from '../src/features/multi-launch/model/snapshot-equality';
import { saveWindowFrames } from '../src/features/multi-launch/services/window-frame-cache';

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

it('静态只绘制一帧，多次失效合并，动画、隐藏与卸载均能正确收尾', () => {
  /** callbacks模拟浏览器帧队列，animated控制动静切换，hidden模拟当前可见性。 */
  const callbacks = new Map<number, FrameRequestCallback>();
  let sequence = 0;
  let animated = false;
  let hidden = false;
  vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden);
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
    callbacks.set(++sequence, callback);
    return sequence;
  });
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id) => {
    callbacks.delete(id);
  });
  const draw = vi.fn();
  const loop = createPetFrameLoop(draw, () => animated);
  const frame = () => {
    const pending = [...callbacks];
    callbacks.clear();
    pending.forEach(([, callback]) => callback(1000 + sequence * 40));
  };
  frame();
  expect(draw).toHaveBeenCalledTimes(1);
  expect(callbacks.size).toBe(0);
  loop.invalidate();
  loop.invalidate();
  expect(callbacks.size).toBe(1);
  animated = true;
  frame();
  expect(callbacks.size).toBe(1);
  hidden = true;
  document.dispatchEvent(new Event('visibilitychange'));
  expect(callbacks.size).toBe(0);
  hidden = false;
  document.dispatchEvent(new Event('visibilitychange'));
  expect(callbacks.size).toBe(1);
  loop.dispose();
  loop.invalidate();
  expect(callbacks.size).toBe(0);
});

it('无变化快照保留原引用，外框缓存避免重复同步写入', () => {
  const previous = [{ id: 'fixture', running: true }];
  expect(reuseSnapshot(previous, [{ id: 'fixture', running: true }])).toBe(previous);
  expect(reuseSnapshot(previous, [{ id: 'fixture', running: false }])).not.toBe(previous);
  const write = vi.spyOn(Storage.prototype, 'setItem');
  saveWindowFrames([]);
  saveWindowFrames([]);
  expect(write).toHaveBeenCalledTimes(1);
});
