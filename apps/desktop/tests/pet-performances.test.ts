/** @file 验证手动动作按角色校验、原生定向发送以及网页取消订阅。 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  requestPetPerformance,
  watchPetPerformance,
} from '../src/features/desktop-pet/services/pet-performance-bridge';

/** native 只替换系统事件传输，不替换动作校验。 */
const native = vi.hoisted(() => ({ emitTo: vi.fn(async () => {}) }));
vi.mock('@tauri-apps/api/event', () => ({ emitTo: native.emitTo }));

describe('手动动作请求', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('网页只播放当前角色提供的动作，拒绝过期角色和未知请求，取消后不再接收', async () => {
    /** play 是实际桌宠接收器；stop 用于移除本次监听。 */
    const play = vi.fn();
    const stop = await watchPetPerformance('shiranui', play);
    await requestPetPerformance('shiranui', 'book');
    window.dispatchEvent(
      new CustomEvent('desktop-pet-performance', {
        detail: { character: 'ootengu', action: 'win' },
      }),
    );
    window.dispatchEvent(
      new CustomEvent('desktop-pet-performance', {
        detail: { character: 'shiranui', action: 'unknown' },
      }),
    );
    window.dispatchEvent(new CustomEvent('desktop-pet-performance', { detail: null }));
    expect(play).toHaveBeenCalledExactlyOnceWith('book');
    await expect(requestPetPerformance('ootengu', 'book2')).rejects.toThrow('不支持');
    stop();
    await requestPetPerformance('shiranui', 'book2');
    expect(play).toHaveBeenCalledOnce();
  });

  it('原生请求只发送到独立桌宠窗口，传输失败向调用方反馈', async () => {
    vi.stubGlobal('__TAURI_INTERNALS__', {});
    await requestPetPerformance('shiranui', 'book2');
    expect(native.emitTo).toHaveBeenCalledWith('desktop-pet', 'desktop-pet-performance', {
      character: 'shiranui',
      action: 'book2',
    });
    native.emitTo.mockRejectedValueOnce(new Error('窗口不可用'));
    await expect(requestPetPerformance('shiranui', 'book')).rejects.toThrow('窗口不可用');
  });
});
