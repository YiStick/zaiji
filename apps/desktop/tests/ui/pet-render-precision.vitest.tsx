/** @file 验证渲染精度控件交互、问号提示文案、独立桌宠实时热同步与默认首选不知火 · 蝶步韶华。 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PetRenderPrecisionControl } from '../../src/features/desktop-pet/components/PetRenderPrecisionControl';
import { DesktopPet } from '../../src/features/desktop-pet/DesktopPet';
import { DesktopPetPage } from '../../src/features/desktop-pet/DesktopPetPage';
import { useDesktopPet } from '../../src/features/desktop-pet/hooks/useDesktopPet';

/** 隔离 Tauri IPC、跨窗口事件及 WebGL 场景，验证完整交互链路。 */
const native = vi.hoisted(() => ({
  invoke: vi.fn<(cmd: string, args?: Record<string, unknown>) => Promise<unknown>>(),
  listeners: new Map<string, Set<(event: { payload: unknown }) => void>>(),
  createScene: vi.fn(),
  setPrecision: vi.fn(),
  disposeScene: vi.fn(),
}));
vi.mock('@tauri-apps/api/core', () => ({ invoke: native.invoke }));
vi.mock('@tauri-apps/api/event', () => ({
  listen: vi.fn(async (eventName: string, handler: (event: { payload: unknown }) => void) => {
    const set = native.listeners.get(eventName) ?? new Set();
    set.add(handler);
    native.listeners.set(eventName, set);
    return () => {
      set.delete(handler);
    };
  }),
}));
vi.mock('../../src/features/desktop-pet/renderer/pet-scene', () => ({
  createPetScene: native.createScene,
}));

/** 包装真实桌宠开关与桌崽主页面。@returns 测试视图。 */
function PageHarness() {
  const pet = useDesktopPet();
  return <DesktopPetPage pet={pet} />;
}

describe('桌崽渲染精度控件、跨窗热同步与默认不知火模型', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    native.listeners.clear();
    native.createScene.mockImplementation((_canvas: HTMLCanvasElement, ready: () => void) => {
      ready();
      return {
        hitTest: vi.fn(),
        pause: vi.fn(),
        interact: vi.fn(),
        play: vi.fn(),
        setPrecision: native.setPrecision,
        dispose: native.disposeScene,
      };
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('PetRenderPrecisionControl 默认选中均衡档，点击节能/超清/极致触发回调且问号提示展示 4 档说明', () => {
    const onChange = vi.fn();
    render(<PetRenderPrecisionControl value="balanced" onChange={onChange} />);
    const group = screen.getByRole('radiogroup', { name: '桌崽渲染精度' });
    expect(within(group).getByRole('radio', { name: '均衡' }).getAttribute('aria-checked')).toBe(
      'true',
    );
    fireEvent.click(within(group).getByRole('radio', { name: '节能' }));
    fireEvent.click(within(group).getByRole('radio', { name: '超清' }));
    fireEvent.click(within(group).getByRole('radio', { name: '极致' }));
    expect(onChange.mock.calls).toEqual([['eco'], ['high'], ['ultra']]);

    fireEvent.click(screen.getByRole('button', { name: '查看桌崽渲染精度说明' }));
    const tooltip = screen.getByRole('tooltip');
    expect(tooltip.textContent).toContain('节能（节能清润）');
    expect(tooltip.textContent).toContain('均衡（均衡高清 · 默认）');
    expect(tooltip.textContent).toContain('超清（超清原画）');
    expect(tooltip.textContent).toContain('极致（极致臻彩）');
    expect(tooltip.textContent).toContain('切换后立即对桌崽与图鉴预览热生效');
  });

  it('桌面端在桌崽页切换节能/极致档会调用 IPC 保存，并在独立桌宠窗口热切换而不重建场景', async () => {
    vi.stubGlobal('__TAURI_INTERNALS__', {});
    native.invoke.mockImplementation(async (cmd, args) => {
      if (cmd === 'get_desktop_pet_render_precision') return 'balanced';
      if (cmd === 'set_desktop_pet_render_precision') {
        const next = args?.precision;
        native.listeners
          .get('desktop-pet-render-precision-changed')
          ?.forEach((fn) => fn({ payload: next }));
        return next;
      }
      if (cmd === 'get_desktop_pet_character') return 'shiranui';
      if (cmd === 'get_desktop_pet_enabled') return true;
      if (cmd === 'list_installed_pet_models') return [];
      if (cmd === 'get_pet_model_storage_dir')
        return { currentDir: 'C:\\default', defaultDir: 'C:\\default', isCustom: false };
      return undefined;
    });

    render(
      <>
        <PageHarness />
        <DesktopPet />
      </>,
    );
    await waitFor(() => expect(native.createScene).toHaveBeenCalledOnce());
    const group = screen.getByRole('radiogroup', { name: '桌崽渲染精度' });
    fireEvent.click(within(group).getByRole('radio', { name: '节能' }));
    await waitFor(() =>
      expect(native.invoke).toHaveBeenCalledWith('set_desktop_pet_render_precision', {
        precision: 'eco',
      }),
    );
    await waitFor(() => expect(native.setPrecision).toHaveBeenCalledWith('eco'));

    fireEvent.click(within(group).getByRole('radio', { name: '极致' }));
    await waitFor(() =>
      expect(native.invoke).toHaveBeenCalledWith('set_desktop_pet_render_precision', {
        precision: 'ultra',
      }),
    );
    await waitFor(() => expect(native.setPrecision).toHaveBeenCalledWith('ultra'));
    expect(native.createScene).toHaveBeenCalledOnce();
    expect(native.disposeScene).not.toHaveBeenCalled();
  });

  it('未保存形象时开启桌宠优先选用不知火 · 蝶步韶华（shiranui）而非列表首位模型', async () => {
    vi.stubGlobal('__TAURI_INTERNALS__', {});
    native.invoke.mockImplementation(async (cmd, args) => {
      if (cmd === 'get_desktop_pet_render_precision') return 'balanced';
      if (cmd === 'get_desktop_pet_character') return '';
      if (cmd === 'set_desktop_pet_character') return args?.character ?? '';
      if (cmd === 'get_desktop_pet_enabled') return false;
      if (cmd === 'set_desktop_pet_enabled') return true;
      if (cmd === 'get_pet_model_storage_dir')
        return { currentDir: 'C:\\default', defaultDir: 'C:\\default', isCustom: false };
      if (cmd === 'list_installed_pet_models') {
        return [
          {
            id: 'ootengu',
            version: '1.0.0',
            sizeBytes: 18_500_000,
            sha256: '',
            source: 'local-dev',
            installedAt: '2026-01-01T00:00:00Z',
          },
          {
            id: 'shiranui',
            version: '1.0.0',
            sizeBytes: 16_000_000,
            sha256: '',
            source: 'builtin',
            installedAt: '2026-01-01T00:00:00Z',
          },
        ];
      }
      return undefined;
    });

    render(<PageHarness />);
    await screen.findByText('已下载 2');
    const toggle = screen.getByRole('switch', { name: '桌宠开关' });
    await waitFor(() => expect(toggle.matches(':disabled')).toBe(false));
    fireEvent.click(toggle);
    await waitFor(() =>
      expect(native.invoke).toHaveBeenCalledWith('set_desktop_pet_character', {
        character: 'shiranui',
      }),
    );
    expect(await screen.findByRole('button', { name: '查看当前桌崽 不知火 详情' })).toBeTruthy();
  });
});
