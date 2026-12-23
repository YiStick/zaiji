/** @file 验证原画壁纸的可见性、减少动态效果和卸载边界；真实动效另外验收。 */
import { act, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SceneBackground } from '../../src/app/components/SceneBackground';

/** reduced、change 分别模拟系统偏好和注册中的监听器。 */
let reduced = false;
let change: (() => void) | undefined;
beforeEach(() => {
  reduced = false;
  change = undefined;
  vi.spyOn(window, 'matchMedia').mockImplementation(() => ({
    get matches() {
      return reduced;
    },
    media: '(prefers-reduced-motion: reduce)',
    onchange: null,
    addEventListener: (_type: string, listener: EventListenerOrEventListenerObject | null) => {
      change = listener as () => void;
    },
    removeEventListener: () => {
      change = undefined;
    },
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => true,
  }));
  Object.defineProperty(document, 'hidden', { configurable: true, value: false });
});
afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(document, 'hidden');
});

it('完整原画配合独立装饰，不创建视频或变形画布，重渲染保持叶片节点', () => {
  /** container、rerender 提供初始结构和主题类重渲染观察；leaf 保存首个装饰节点。 */
  const { container, rerender } = render(<SceneBackground />);
  const leaf = container.querySelector('.scene-leaf');
  expect(container.querySelector('canvas, video')).toBeNull();
  expect(container.querySelector('.scene-artwork')).not.toBeNull();
  expect(container.querySelectorAll('.scene-mist')).toHaveLength(2);
  expect(container.firstElementChild?.getAttribute('aria-hidden')).toBe('true');
  rerender(<SceneBackground />);
  expect(container.querySelector('.scene-leaf')).toBe(leaf);
});

it('系统偏好和页面隐藏均能暂停，恢复可见后按偏好决定是否续播', () => {
  reduced = true;
  /** container 观察背景根节点的真实暂停状态。 */
  const { container } = render(<SceneBackground />);
  expect(container.firstElementChild?.getAttribute('data-paused')).toBe('true');
  act(() => {
    reduced = false;
    change?.();
  });
  expect(container.firstElementChild?.getAttribute('data-paused')).toBe('false');
  act(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    fireEvent(document, new Event('visibilitychange'));
  });
  expect(container.firstElementChild?.getAttribute('data-paused')).toBe('true');
  act(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    fireEvent(document, new Event('visibilitychange'));
  });
  expect(container.firstElementChild?.getAttribute('data-paused')).toBe('false');
});

it('卸载后移除系统偏好和可见性监听', () => {
  /** remove 用于确认页面可见性监听释放，unmount 模拟离开应用外壳。 */
  const remove = vi.spyOn(document, 'removeEventListener');
  const { unmount } = render(<SceneBackground />);
  expect(change).toBeDefined();
  unmount();
  expect(change).toBeUndefined();
  expect(remove).toHaveBeenCalledWith('visibilitychange', expect.any(Function));
});
