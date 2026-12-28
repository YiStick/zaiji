// @vitest-environment jsdom
/** @file 验证 H-17 桌宠 2D 立绘回退模式 contain 包围盒穿透、首帧后致命失败切换 2D 与非致命缺动作保活。 */
import { createElement } from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PetModel } from '../src/features/desktop-pet/components/PetModel';
import {
  resolveFallbackHitRect,
  startPetPassthrough,
} from '../src/features/desktop-pet/services/pet-passthrough';

const native = vi.hoisted(() => ({
  invoke: vi.fn<(cmd: string, args?: Record<string, unknown>) => Promise<unknown>>(),
  isPetDesktop: vi.fn<() => boolean>(),
  sceneReady: undefined as (() => void) | undefined,
  sceneFail: undefined as ((reason: string) => void) | undefined,
  sceneDispose: vi.fn(),
}));
vi.mock('@tauri-apps/api/core', () => ({ invoke: native.invoke }));
vi.mock('../src/features/desktop-pet/services/pet-bridge', () => ({
  isPetDesktop: () => native.isPetDesktop(),
}));
vi.mock('../src/features/desktop-pet/services/pet-performance-bridge', () => ({
  watchPetPerformance: vi.fn(async () => () => {}),
}));
vi.mock('../src/features/desktop-pet/renderer/pet-scene', () => ({
  createPetScene: (_canvas: HTMLCanvasElement, ready: () => void, fail: (r: string) => void) => {
    native.sceneReady = ready;
    native.sceneFail = fail;
    return {
      hitTest: (_x: number, _y: number, reply: (v: boolean) => void) => reply(true),
      pause: vi.fn(),
      interact: vi.fn(),
      play: vi.fn(),
      setPrecision: vi.fn(),
      setTargetFps: vi.fn(),
      dispose: native.sceneDispose,
    };
  },
}));

/** 筛选原生穿透切换调用记录。 */
function passthroughCalls() {
  return native.invoke.mock.calls.filter((call) => call[0] === 'set_pet_passthrough');
}

describe('H-17 桌宠 2D 回退包围盒穿透、在途停止防锁死与 3D 运行期降级状态机', () => {
  beforeEach(() => {
    native.invoke.mockReset();
    native.isPetDesktop.mockReset().mockReturnValue(true);
    native.sceneReady = undefined;
    native.sceneFail = undefined;
    native.sceneDispose.mockReset();
  });
  afterEach(() => {
    vi.useRealTimers();
    document.body.replaceChildren();
  });

  it('2D 立绘回退模式（含未解码宽容器兜底与解码后 contain 框）维持两侧穿透，且停止瞬间自动复位在途穿透', async () => {
    vi.useFakeTimers();
    let pointer: { x: number; y: number; pressed: boolean; fullscreen?: boolean } = {
      x: 20,
      y: 160,
      pressed: false,
    };
    native.invoke.mockImplementation(async (command) =>
      command === 'get_pet_pointer' ? pointer : undefined,
    );

    const host = document.createElement('button');
    host.getBoundingClientRect = () => ({ left: 8, top: 0, right: 536, bottom: 323 }) as DOMRect;
    // 未解码前（无自然宽高）宽容器按居中收窄兜底，避免整窗阻断桌面点击。
    const preDecodeRect = resolveFallbackHitRect(host);
    expect(preDecodeRect.left).toBeGreaterThan(100);
    expect(preDecodeRect.right).toBeLessThan(444);

    const img = document.createElement('img');
    Object.defineProperty(img, 'naturalWidth', { value: 200 });
    Object.defineProperty(img, 'naturalHeight', { value: 323 });
    host.append(img);

    const rect = resolveFallbackHitRect(host);
    expect(Math.round(rect.left)).toBe(172);
    expect(Math.round(rect.right)).toBe(372);

    const onFullscreen = vi.fn();
    const stop = startPetPassthrough(host, null, vi.fn(), onFullscreen);
    await vi.advanceTimersByTimeAsync(1);
    expect(passthroughCalls().at(-1)).toEqual(['set_pet_passthrough', { ignore: true }]);

    pointer = { x: 272, y: 160, pressed: false };
    await vi.advanceTimersByTimeAsync(40);
    expect(passthroughCalls().at(-1)).toEqual(['set_pet_passthrough', { ignore: false }]);

    pointer = { x: 272, y: 160, pressed: false, fullscreen: true };
    await vi.advanceTimersByTimeAsync(40);
    expect(onFullscreen).toHaveBeenLastCalledWith(true);
    expect(passthroughCalls().at(-1)).toEqual(['set_pet_passthrough', { ignore: true }]);

    pointer = { x: 272, y: 160, pressed: false, fullscreen: false };
    await vi.advanceTimersByTimeAsync(500);
    let releaseInflight: (() => void) | undefined;
    native.invoke.mockImplementation((command, args) => {
      if (command === 'get_pet_pointer') return Promise.resolve({ x: 20, y: 160, pressed: false });
      if (
        command === 'set_pet_passthrough' &&
        (args as { ignore?: boolean })?.ignore === true &&
        !releaseInflight
      ) {
        return new Promise<void>((resolve) => {
          releaseInflight = resolve;
        });
      }
      return Promise.resolve(undefined);
    });
    await vi.advanceTimersByTimeAsync(40);
    stop();
    releaseInflight?.();
    await Promise.resolve();
    expect(passthroughCalls().at(-1)).toEqual(['set_pet_passthrough', { ignore: false }]);
  });

  it('PetModel 首帧就绪后缺少单个动作不销毁存活 3D 场景，发生致命 3D 绘制崩溃时销毁场景并切换显示 2D 立绘', async () => {
    native.isPetDesktop.mockReturnValue(false);
    const reportError = vi.fn();
    const view = render(createElement(PetModel, { paused: false, reaction: 0, reportError }));
    await waitFor(() => expect(native.sceneReady).toBeTypeOf('function'));

    act(() => {
      native.sceneReady?.();
    });
    expect(screen.queryByRole('img', { name: /静态立绘/ })).toBeNull();

    // 非致命缺动作：仅上报提示，绝不 dispose 存活 3D 场景，也不切入 2D 回退图。
    act(() => {
      native.sceneFail?.('当前模型缺少动作：special_dance');
    });
    expect(reportError).toHaveBeenCalledWith('当前模型缺少动作：special_dance');
    expect(native.sceneDispose).not.toHaveBeenCalled();
    expect(screen.queryByRole('img', { name: /静态立绘/ })).toBeNull();

    // 首帧后运行期致命 3D 绘制失败：立即 dispose 场景并复位 loaded=false，挂载 2D 回退立绘防空白死窗。
    act(() => {
      native.sceneFail?.('3D 绘制失败：WebGL context lost');
    });
    expect(native.sceneDispose).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('img', { name: /静态立绘/ })).toBeTruthy();
    view.unmount();
  });
});
