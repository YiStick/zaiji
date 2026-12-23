/** @file 验证契灵透明动画在可见与离屏状态下的播放策略。 */
import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HunlingArtwork } from '../../src/features/account-read/components/HunlingArtwork';

describe('契灵透明动画', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });
  it('接近可见区域才加载动态素材，离屏使用静态帧', () => {
    /** notify 保存观察器回调，模拟浏览器的可见状态变化。 */
    let notify: IntersectionObserverCallback | undefined;
    /** visibility 模拟窗口切到后台和重新显示。 */
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    vi.spyOn(window, 'matchMedia').mockReturnValue({
      matches: false,
      addEventListener() {},
      removeEventListener() {},
    } as unknown as MediaQueryList);
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(callback: IntersectionObserverCallback) {
          notify = callback;
        }
        observe() {
          return undefined;
        }
        disconnect() {
          return undefined;
        }
      },
    );
    render(<HunlingArtwork image="/assets/hunlings/103" shiny />);
    /** image 是卡片中的装饰性契灵图片。 */
    const image = screen.getByRole('presentation', { hidden: true });
    expect(image.getAttribute('src')).toContain('103-shiny-transparent.png');
    act(() =>
      notify?.([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver),
    );
    expect(image.getAttribute('src')).toContain('103-shiny-transparent.webp');
    visibility.mockReturnValue('hidden');
    act(() => document.dispatchEvent(new Event('visibilitychange')));
    expect(image.getAttribute('src')).toContain('103-shiny-transparent.png');
    visibility.mockReturnValue('visible');
    act(() => document.dispatchEvent(new Event('visibilitychange')));
    expect(image.getAttribute('src')).toContain('103-shiny-transparent.webp');
    act(() =>
      notify?.(
        [{ isIntersecting: false } as IntersectionObserverEntry],
        {} as IntersectionObserver,
      ),
    );
    expect(image.getAttribute('src')).toContain('103-shiny-transparent.png');
  });
});
