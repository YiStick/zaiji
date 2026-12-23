/** @file 验证真正透明像素和画布空白不接收鼠标，兼容高 DPI 与左下原点。 */
import type { WebGLRenderer } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { createPetAlphaHit } from '../src/features/desktop-pet/renderer/pet-alpha-hit';

describe('模型像素命中', () => {
  it('只按最终 Alpha 判断，内部羽翼空隙穿透，高 DPI 坐标不偏移', () => {
    /** canvas 模拟三倍超采样；alpha 代表当前绘制像素的透明度。 */
    const canvas = document.createElement('canvas');
    Object.defineProperties(canvas, { clientWidth: { value: 100 }, clientHeight: { value: 200 } });
    let alpha = 0;
    /** readPixels 保留真实 WebGL 参数顺序，回填当次像素。 */
    const readPixels = vi.fn(
      (
        _x: number,
        _y: number,
        _w: number,
        _h: number,
        _format: number,
        _type: number,
        data: Uint8Array,
      ) => {
        data[3] = alpha;
      },
    );
    const context = {
      drawingBufferWidth: 300,
      drawingBufferHeight: 600,
      RGBA: 6408,
      UNSIGNED_BYTE: 5121,
      readPixels,
    };
    const renderer = { getContext: () => context } as unknown as WebGLRenderer;
    const hit = createPetAlphaHit(canvas, renderer);
    const reply = vi.fn();
    hit.request(25, 50, reply);
    hit.sample();
    expect(reply).toHaveBeenLastCalledWith(false);
    expect(readPixels).toHaveBeenLastCalledWith(75, 449, 1, 1, 6408, 5121, expect.any(Uint8Array));
    alpha = 255;
    hit.request(25, 50, reply);
    hit.sample();
    expect(reply).toHaveBeenLastCalledWith(true);
    hit.request(100, 50, reply);
    hit.sample();
    expect(reply).toHaveBeenLastCalledWith(false);
    expect(readPixels).toHaveBeenCalledTimes(2);
    hit.sample();
    expect(readPixels).toHaveBeenCalledTimes(2);
  });
});
