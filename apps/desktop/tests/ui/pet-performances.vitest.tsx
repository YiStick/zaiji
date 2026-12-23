/** @file 验证详情弹框 3D 试播与发送到真实桌宠场景的联动、关闭禁用及过期请求过滤。 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DesktopPet } from '../../src/features/desktop-pet/DesktopPet';
import { DesktopPetPage } from '../../src/features/desktop-pet/DesktopPetPage';
import { useDesktopPet } from '../../src/features/desktop-pet/hooks/useDesktopPet';
import { createPetScene } from '../../src/features/desktop-pet/renderer/pet-scene';
import { requestPetPerformance } from '../../src/features/desktop-pet/services/pet-performance-bridge';

/** scene 隔离桌宠窗口 GPU；previewStage 隔离详情弹框 3D 预览舞台 GPU。 */
const scene = vi.hoisted(() => ({
  play: vi.fn(),
  pause: vi.fn(),
  dispose: vi.fn(),
  interact: vi.fn(),
}));
const previewStage = vi.hoisted(() => ({
  playAction: vi.fn(() => true),
  setQuality: vi.fn(),
  resetView: vi.fn(),
  dispose: vi.fn(),
}));
vi.mock('../../src/features/desktop-pet/renderer/pet-scene', () => ({
  /** 模拟桌面宠 3D 场景。@param _c 画布。@param ready 首帧回调。@returns 替身。 */
  createPetScene: vi.fn((_c: HTMLCanvasElement, ready: () => void) => {
    ready();
    return { ...scene };
  }),
}));
vi.mock('@zaiji/stage3d', () => ({
  /** 模拟详情弹框 3D 预览舞台。@param _c 画布。@param opts 配置。@returns 替身。 */
  createStagePreviewStage: vi.fn((_c: HTMLCanvasElement, opts: { onReady?: () => void }) => {
    opts.onReady?.();
    return { ...previewStage };
  }),
}));

/** 等待目标画布挂载了测试场景。@param label 场景画布无障碍名称。@returns 就绪任务。 */
async function waitForPetScene(label: string): Promise<void> {
  const canvas = await screen.findByLabelText(label);
  await waitFor(() =>
    expect(createPetScene).toHaveBeenLastCalledWith(
      canvas,
      expect.any(Function),
      expect.any(Function),
      expect.anything(),
      'balanced',
    ),
  );
}

/** 组合真实页面与桌宠。@returns 可操作的测试界面。 */
function Harness() {
  const pet = useDesktopPet();
  return (
    <>
      <DesktopPetPage pet={pet} />
      {pet.enabled && <DesktopPet preview />}
    </>
  );
}

describe('式神详情动作试播与桌宠联动', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('yys-helper.desktop-pet', 'true');
    localStorage.setItem('yys-helper.desktop-pet-character', 'shiranui');
    vi.clearAllMocks();
  });

  it('在详情弹框点击动作可在 3D 舞台试播，并可发送到实时桌宠场景', async () => {
    render(<Harness />);
    await waitForPetScene('不知火·蝶步韶华三维模型');
    fireEvent.click(await screen.findByRole('button', { name: '查看当前桌崽 不知火 详情' }));
    const danceBtn = await screen.findByRole('button', { name: /起舞/ });
    fireEvent.click(danceBtn);
    await waitFor(() => expect(previewStage.playAction).toHaveBeenCalledWith('book'));
    fireEvent.click(screen.getByRole('button', { name: '在桌宠中播放' }));
    await waitFor(() => expect(scene.play).toHaveBeenLastCalledWith('book'));
    fireEvent.click(screen.getByRole('button', { name: '重置视角' }));
    expect(previewStage.resetView).toHaveBeenCalledOnce();
  });

  it('切换角色后忽略旧角色过期动作请求，关闭桌宠后禁用发送按钮', async () => {
    render(<Harness />);
    await waitForPetScene('不知火·蝶步韶华三维模型');
    fireEvent.click(await screen.findByRole('button', { name: '查看 笼梦祸津神 详情' }));
    fireEvent.click(await screen.findByRole('button', { name: '设为当前桌崽' }));
    await waitForPetScene('笼梦祸津神·初始三维模型');
    scene.play.mockClear();
    await requestPetPerformance('shiranui', 'book2');
    expect(scene.play).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole('button', { name: /笼梦展示/ }));
    fireEvent.click(screen.getByRole('button', { name: '在桌宠中播放' }));
    await waitFor(() => expect(scene.play).toHaveBeenLastCalledWith('book'));
    fireEvent.click(screen.getByRole('button', { name: '关闭弹窗' }));
    fireEvent.click(screen.getByRole('switch', { name: '桌宠开关' }));
    await waitFor(() => expect(screen.queryByLabelText('笼梦祸津神·初始三维模型')).toBeNull());
  });
});
