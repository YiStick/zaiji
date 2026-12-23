/** @file 验证主窗口一次性桌宠启动提示条交互与桌宠窗口 404 模型缺失自动关闭兜底。 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/app/App';
import { DesktopPet } from '../../src/features/desktop-pet/DesktopPet';
import {
  isMissingPetModelError,
  takePetStartupNotice,
} from '../../src/features/desktop-pet/services/pet-bridge';

/** 原生命令与事件替身，按命令名分发以便验证启动提示与自动关闭。 */
const native = vi.hoisted(() => ({
  invoke: vi.fn<(cmd: string, args?: Record<string, unknown>) => Promise<unknown>>(),
  listen: vi.fn(async () => () => {}),
  failReason: '',
}));
vi.mock('@tauri-apps/api/core', () => ({ invoke: native.invoke }));
vi.mock('@tauri-apps/api/event', () => ({ listen: native.listen }));
vi.mock('../../src/features/desktop-pet/renderer/pet-scene', () => ({
  /** 模拟 3D 场景加载触发 404 原始英文错误。@param _c 画布。@param _r 就绪。@param fail 错误回调。@returns 替身。 */
  createPetScene: vi.fn((_c: HTMLCanvasElement, _r: () => void, fail: (reason: string) => void) => {
    if (native.failReason) fail(native.failReason);
    return { pause: vi.fn(), play: vi.fn(), interact: vi.fn(), dispose: vi.fn() };
  }),
}));

describe('桌宠启动提示与 404 自动关闭兜底', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('zaiji-startup-page-v1', 'reading');
    native.invoke.mockReset();
    native.listen.mockClear();
    native.failReason = '';
  });
  afterEach(() => vi.unstubAllGlobals());

  it('takePetStartupNotice 在非桌面环境返回 null，在桌面端校验并裁剪有效提示文本', async () => {
    expect(await takePetStartupNotice()).toBeNull();
    vi.stubGlobal('__TAURI_INTERNALS__', {});
    native.invoke
      .mockResolvedValueOnce('  本地暂无可用式神模型，已自动关闭桌崽。  ')
      .mockResolvedValueOnce('   ')
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(123);
    expect(await takePetStartupNotice()).toBe('本地暂无可用式神模型，已自动关闭桌崽。');
    expect(await takePetStartupNotice()).toBeNull();
    expect(await takePetStartupNotice()).toBeNull();
    expect(await takePetStartupNotice()).toBeNull();
    expect(isMissingPetModelError('Error: fetch for http://petmodel.localhost/a.glb 404')).toBe(
      true,
    );
    expect(isMissingPetModelError('工作台不可用')).toBe(false);
  });

  it('主窗口收到一次性启动提示后展示提示条，点击「前往桌崽页」跳转并收起', async () => {
    vi.stubGlobal('__TAURI_INTERNALS__', {});
    const noticeText = '桌崽已升级为按需下载，本地暂无可用的式神模型，已自动关闭桌崽。';
    native.invoke.mockImplementation(async (cmd) => {
      if (cmd === 'take_pet_startup_notice') return noticeText;
      if (cmd === 'get_desktop_pet_enabled') return false;
      if (cmd === 'list_installed_pet_models') return [];
      if (cmd === 'get_pet_model_storage_dir')
        return { currentDir: 'C:\\default', defaultDir: 'C:\\default', isCustom: false };
      if (cmd === 'get_desktop_pet_character') return '';
      return undefined;
    });

    render(<App />);
    const banner = await screen.findByRole('status', { name: '桌崽提示' });
    expect(banner.textContent).toContain(noticeText);
    fireEvent.click(screen.getByRole('button', { name: '前往桌崽页' }));
    expect(await screen.findByRole('heading', { name: '桌崽', level: 1 })).toBeTruthy();
    expect(screen.queryByRole('status', { name: '桌崽提示' })).toBeNull();
  });

  it('主窗口点击「知道了」可直接收起一次性提示条且不跳转页面', async () => {
    vi.stubGlobal('__TAURI_INTERNALS__', {});
    native.invoke.mockImplementation(async (cmd) => {
      if (cmd === 'take_pet_startup_notice') return '已自动关闭桌崽，请前往桌崽页下载模型。';
      if (cmd === 'get_desktop_pet_enabled') return false;
      return undefined;
    });

    render(<App />);
    await screen.findByRole('status', { name: '桌崽提示' });
    fireEvent.click(screen.getByRole('button', { name: '知道了' }));
    expect(screen.queryByRole('status', { name: '桌崽提示' })).toBeNull();
    expect(await screen.findByRole('heading', { name: '数据档案', level: 1 })).toBeTruthy();
  });

  it('桌宠窗口遇到 404 模型缺失时自动调用关闭并仅显示友好中文提示，不露英文裸错', async () => {
    vi.stubGlobal('__TAURI_INTERNALS__', {});
    native.failReason =
      'Error: fetch for http://petmodel.localhost/ootengu/ootengu.glb responded with 404: Not Found';
    native.invoke.mockImplementation(async (cmd) => {
      if (cmd === 'get_desktop_pet_character') return 'ootengu';
      if (cmd === 'set_desktop_pet_enabled') return false;
      return undefined;
    });

    render(<DesktopPet />);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('当前桌崽模型数据缺失，已自动关闭桌崽');
    expect(alert.textContent).not.toMatch(/404|fetch|petmodel\.localhost/i);
    await waitFor(() =>
      expect(native.invoke).toHaveBeenCalledWith('set_desktop_pet_enabled', { enabled: false }),
    );
  });
});
