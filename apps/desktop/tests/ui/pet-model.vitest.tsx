/** @file 验证 React 与三维场景之间的暂停同步、触摸触发和卸载释放。 */
import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PetModel } from '../../src/features/desktop-pet/components/PetModel';
import { petCharacters } from '../../src/features/desktop-pet/model/pet-catalog';

/** scene 仅替换 GPU 场景，workload 模拟多开启动负载状态，检查组件对生命周期接口的实际调用。 */
const scene = vi.hoisted(() => ({
  create: vi.fn(),
  pause: vi.fn(),
  interact: vi.fn(),
  setTargetFps: vi.fn(),
  dispose: vi.fn(),
  launching: false,
}));
vi.mock('../../src/features/desktop-pet/renderer/pet-scene', () => ({
  createPetScene: scene.create,
}));
vi.mock('../../src/shared/hooks/useLaunchWorkload', () => ({
  useLaunchWorkload: () => scene.launching,
}));

describe('三维画布组件', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    scene.launching = false;
    scene.create.mockImplementation((_canvas: HTMLCanvasElement, ready: () => void) => {
      ready();
      return {
        pause: scene.pause,
        interact: scene.interact,
        setTargetFps: scene.setTargetFps,
        dispose: scene.dispose,
      };
    });
  });

  it('加载后切换暂停和触摸状态，卸载后释放独立场景', async () => {
    /** view 与 failed 分别控制界面属性和错误反馈。 */
    const failed = vi.fn();
    const view = render(<PetModel paused={false} reaction={0} reportError={failed} />);
    await waitFor(() => expect(scene.create).toHaveBeenCalledOnce());
    expect(screen.queryByAltText('正在加载 UR 大天狗三维模型')).toBeNull();
    view.rerender(<PetModel paused reaction={1} reportError={failed} />);
    expect(scene.pause).toHaveBeenLastCalledWith(true);
    expect(scene.interact).toHaveBeenCalledOnce();
    view.unmount();
    expect(scene.dispose).toHaveBeenCalledOnce();
  });

  it('模型加载错误会传递给桌宠，结束唤醒并明确回退默认不知火静态立绘', async () => {
    scene.create.mockImplementation(
      (_canvas: HTMLCanvasElement, _ready: () => void, failed: (reason: string) => void) => {
        failed('3D 模型加载失败');
        return { pause: scene.pause, interact: scene.interact, dispose: scene.dispose };
      },
    );
    /** failed 是主桌宠显示错误信息的回调。 */
    const failed = vi.fn();
    render(<PetModel paused={false} reaction={0} reportError={failed} />);
    await waitFor(() => expect(failed).toHaveBeenCalledWith('3D 模型加载失败'));
    expect(screen.getByAltText('不知火静态立绘（三维模型暂不可用）')).toBeDefined();
    expect(screen.queryByText('正在唤醒…')?.parentElement?.getAttribute('aria-hidden')).toBe(
      'true',
    );
  });

  it('形象切换时释放旧场景，只向新场景传入目标角色配置', async () => {
    /** view 管理带形象 key 的组件，failed 为共用错误回调。 */
    const failed = vi.fn();
    const view = render(
      <PetModel
        key="ootengu"
        character={petCharacters.ootengu}
        paused={false}
        reaction={0}
        reportError={failed}
      />,
    );
    await waitFor(() => expect(scene.create).toHaveBeenCalledOnce());
    view.rerender(
      <PetModel
        key="shiranui"
        character={petCharacters.shiranui}
        paused={false}
        reaction={0}
        reportError={failed}
      />,
    );
    await waitFor(() => expect(scene.create).toHaveBeenCalledTimes(2));
    expect(scene.dispose).toHaveBeenCalledOnce();
    expect(scene.create.mock.calls[1]?.[3]).toBe(petCharacters.shiranui);
    expect(screen.getByLabelText('不知火·蝶步韶华三维模型')).toBeDefined();
    view.unmount();
    expect(scene.dispose).toHaveBeenCalledTimes(2);
  });

  it('多开启动期间不暂停定格桌崽，改为 20fps 降帧待机并在结束后恢复原生满帧', async () => {
    const failed = vi.fn();
    scene.launching = true;
    const view = render(<PetModel paused={false} reaction={0} reportError={failed} />);
    await waitFor(() => expect(scene.create).toHaveBeenCalledOnce());
    expect(scene.pause).not.toHaveBeenCalledWith(true);
    expect(scene.pause).toHaveBeenLastCalledWith(false);
    expect(scene.setTargetFps).toHaveBeenLastCalledWith(20);

    scene.launching = false;
    view.rerender(<PetModel paused={false} reaction={0} reportError={failed} />);
    expect(scene.pause).not.toHaveBeenCalledWith(true);
    expect(scene.setTargetFps).toHaveBeenLastCalledWith(null);

    scene.launching = true;
    view.rerender(<PetModel paused={false} reaction={0} reportError={failed} />);
    expect(scene.pause).not.toHaveBeenCalledWith(true);
    expect(scene.setTargetFps).toHaveBeenLastCalledWith(20);

    view.rerender(<PetModel paused reaction={0} reportError={failed} />);
    expect(scene.pause).toHaveBeenLastCalledWith(true);
    view.unmount();
  });
});
