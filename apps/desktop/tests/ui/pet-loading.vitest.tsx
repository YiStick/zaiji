/** @file 验证微光到三维首帧的交接、欢迎计时及关闭后忽略迟到就绪。 */
import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PetCompanion } from '../../src/features/desktop-pet/components/PetCompanion';
import { petCharacters } from '../../src/features/desktop-pet/model/pet-catalog';

/** gpu 控制首帧到达时机，其余使用真实 React 组件。 */
const gpu = vi.hoisted(() => ({
  create: vi.fn(),
  ready: () => {},
  dispose: vi.fn(),
  startPointer: vi.fn(),
  stopPointer: vi.fn(),
}));
vi.mock('../../src/features/desktop-pet/renderer/pet-scene', () => ({
  createPetScene: gpu.create,
}));
vi.mock('../../src/features/desktop-pet/services/pet-passthrough', () => ({
  resetPetPassthrough: vi.fn(),
  startPetPassthrough: gpu.startPointer,
}));

describe('桌宠唤醒过渡', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    gpu.startPointer.mockReturnValue(gpu.stopPointer);
    gpu.create.mockImplementation((_canvas: HTMLCanvasElement, ready: () => void) => {
      gpu.ready = ready;
      return { pause: vi.fn(), play: vi.fn(), dispose: gpu.dispose };
    });
  });
  afterEach(() => vi.useRealTimers());

  it('慢加载持续显示微光，首帧后淡入并从此时完整展示六秒欢迎语', async () => {
    /** view 挂载真实角色；canvas 观察首帧前后实际淡入类名。 */
    const view = render(
      <PetCompanion character={petCharacters.shiranui} onSelectCharacter={vi.fn()} preview />,
    );
    await waitFor(() => expect(gpu.create).toHaveBeenCalledOnce());
    vi.useFakeTimers();
    const canvas = screen.getByLabelText('不知火·蝶步韶华三维模型');
    expect(screen.getByText('正在唤醒…')).toBeDefined();
    expect(view.container.querySelector('img')).toBeNull();
    expect(gpu.startPointer).not.toHaveBeenCalled();
    expect(canvas.classList.contains('pet-model-loading')).toBe(true);
    await act(() => vi.advanceTimersByTimeAsync(10000));
    expect(screen.queryByText('我来了。按住我，就能带我换个位置。')).toBeNull();
    act(() => gpu.ready());
    expect(gpu.startPointer).toHaveBeenCalledOnce();
    expect(canvas.classList.contains('pet-model-loading')).toBe(false);
    expect(screen.getByText('正在唤醒…').parentElement?.getAttribute('aria-hidden')).toBe('true');
    await act(() => vi.advanceTimersByTimeAsync(5999));
    expect(screen.getByText('我来了。按住我，就能带我换个位置。')).toBeDefined();
    await act(() => vi.advanceTimersByTimeAsync(1));
    expect(screen.queryByText('我来了。按住我，就能带我换个位置。')).toBeNull();
    view.unmount();
    expect(gpu.stopPointer).toHaveBeenCalledOnce();
  });

  it('加载途中关闭后释放场景，迟到首帧不重新挂载或启动欢迎提示', async () => {
    /** view 在首帧尚未返回时卸载，模拟用户关闭桌宠。 */
    const view = render(
      <PetCompanion character={petCharacters.ootengu} onSelectCharacter={vi.fn()} preview />,
    );
    await waitFor(() => expect(gpu.create).toHaveBeenCalledOnce());
    view.unmount();
    act(() => gpu.ready());
    expect(gpu.dispose).toHaveBeenCalledOnce();
    expect(gpu.startPointer).not.toHaveBeenCalled();
    expect(view.container.childElementCount).toBe(0);
  });
});
