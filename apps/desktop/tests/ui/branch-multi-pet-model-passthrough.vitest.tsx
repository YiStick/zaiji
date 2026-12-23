/** @file 覆盖 PetModel 异步卸载竞态与 pet-passthrough 轮询互斥/异常/停止分支。 */
import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const invokeMock = vi.fn();
const isPetDesktopMock = vi.fn();
const watchPetPerformanceMock = vi.fn();
const createPetSceneMock = vi.fn();

vi.mock('@tauri-apps/api/core', () => ({
  invoke: (...args: unknown[]) => invokeMock(...args),
}));
vi.mock('../../src/features/desktop-pet/services/pet-bridge', () => ({
  isPetDesktop: () => isPetDesktopMock(),
}));
vi.mock('../../src/features/desktop-pet/services/pet-performance-bridge', () => ({
  watchPetPerformance: (...args: unknown[]) => watchPetPerformanceMock(...args),
}));
vi.mock('../../src/features/desktop-pet/renderer/pet-scene', () => ({
  createPetScene: (...args: unknown[]) => createPetSceneMock(...args),
}));

import { PetModel } from '../../src/features/desktop-pet/components/PetModel';
import { getPetCharacter } from '../../src/features/desktop-pet/model/pet-catalog';
import type { PetScene } from '../../src/features/desktop-pet/renderer/pet-scene';
import { startPetPassthrough } from '../../src/features/desktop-pet/services/pet-passthrough';

/** 创建可控延迟 Promise。@returns 控制器。 */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  vi.useFakeTimers();
  invokeMock.mockReset();
  isPetDesktopMock.mockReset().mockReturnValue(false);
  watchPetPerformanceMock.mockReset();
  createPetSceneMock.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('PetModel 分支覆盖', () => {
  it('覆盖动作监听卸载取消/失败上报、预入队动作首帧补播及 3D 初始化失败路径', async () => {
    const watchDef = deferred<() => void>();
    const stopSpy = vi.fn();
    let emitPerf: ((name: string) => void) | undefined;
    watchPetPerformanceMock.mockImplementationOnce((_id: string, cb: (n: string) => void) => {
      emitPerf = cb;
      return watchDef.promise;
    });
    const reportError = vi.fn();
    const first = render(<PetModel paused={false} reaction={0} reportError={reportError} />);
    first.unmount();
    await act(async () => {
      emitPerf?.('win');
      watchDef.resolve(stopSpy);
      await Promise.resolve();
    });
    expect(stopSpy).toHaveBeenCalledTimes(1);

    const playSpy = vi.fn();
    const disposeSpy = vi.fn();
    watchPetPerformanceMock.mockImplementationOnce((_id: string, cb: (n: string) => void) => {
      cb('book');
      return Promise.reject(new Error('perf-broken'));
    });
    createPetSceneMock.mockImplementationOnce((_c: unknown, onReady: () => void) => {
      onReady();
      return {
        play: playSpy,
        pause: vi.fn(),
        interact: vi.fn(),
        hitTest: vi.fn(),
        dispose: disposeSpy,
      };
    });
    const second = render(
      <PetModel
        paused={false}
        reaction={0}
        reportError={reportError}
        character={getPetCharacter('ootengu')}
      />,
    );
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(playSpy).toHaveBeenCalledWith('book');
    expect(reportError).toHaveBeenCalledWith(expect.stringContaining('动作监听失败'));
    second.unmount();

    watchPetPerformanceMock.mockResolvedValueOnce(vi.fn());
    createPetSceneMock.mockImplementationOnce(() => {
      throw new Error('no-webgl');
    });
    render(<PetModel paused={false} reaction={0} reportError={reportError} />);
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(reportError).toHaveBeenCalledWith(expect.stringContaining('3D 渲染不可用'));
  });
});

describe('startPetPassthrough 分支覆盖', () => {
  it('覆盖命中检测切换穿透失败、轮询异常、卸载中返回及卸载后不重排定时器', async () => {
    isPetDesktopMock.mockReturnValue(true);
    const canvas = document.createElement('canvas');
    canvas.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100 }) as DOMRect;
    const failed = vi.fn();
    const scene: PetScene = {
      pause: vi.fn(),
      interact: vi.fn(),
      play: vi.fn(),
      setPrecision: vi.fn(),
      dispose: vi.fn(),
      hitTest: (_x, _y, cb) => cb(false),
    };

    invokeMock.mockImplementation((cmd: string) => {
      if (cmd === 'get_pet_pointer') return Promise.resolve({ x: 50, y: 50, pressed: false });
      if (cmd === 'set_pet_passthrough') return Promise.reject(new Error('pass-fail'));
      return Promise.resolve();
    });
    const stop1 = startPetPassthrough(canvas, scene, failed);
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(failed).toHaveBeenCalledWith(expect.stringContaining('pass-fail'));
    stop1();

    const ptrDef = deferred<{ x: number; y: number; pressed: boolean }>();
    invokeMock.mockReset().mockReturnValueOnce(ptrDef.promise);
    const failed2 = vi.fn();
    const stop2 = startPetPassthrough(canvas, scene, failed2);
    stop2();
    ptrDef.resolve({ x: 10, y: 10, pressed: false });
    await Promise.resolve();
    expect(failed2).not.toHaveBeenCalled();

    const ptrErr = deferred<{ x: number; y: number; pressed: boolean }>();
    invokeMock.mockReset().mockReturnValueOnce(ptrErr.promise);
    const stop3 = startPetPassthrough(canvas, scene, failed2);
    stop3();
    ptrErr.reject(new Error('late-ptr-err'));
    await Promise.resolve();
    expect(failed2).not.toHaveBeenCalled();
  });
});
